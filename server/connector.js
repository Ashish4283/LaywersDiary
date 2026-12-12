/*
 * The LawSap connector: lets a chamber member use LawSap from their own AI app (Claude; ChatGPT Business/Enterprise;
 * the Gemini app where Google allows it) through the Model Context Protocol. The member signs in with their LawSap
 * email and password (OAuth 2.1 with PKCE); the AI app then gets a token for that one person in that one chamber.
 *
 * Every tool calls LawSap's own API as that person, so the same rules apply as in the app: which cases they may see,
 * their plan, the subscription, the audit trail. Approval of a draft is never done here: a person approves in LawSap.
 *
 * Endpoints (production portals only): /mcp, /oauth/register, /oauth/authorize, /oauth/token,
 * /.well-known/oauth-protected-resource, /.well-known/oauth-authorization-server
 */
import crypto from 'node:crypto';
import express from 'express';
import { ppool, tenantCookie } from './platform.js';
import { tenantCtx, tenantPool, audit } from './db.js';
import { checkBase } from './ai.js';

const T = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
const TABLES = [
  `CREATE TABLE IF NOT EXISTS oauth_clients (client_id VARCHAR(255) PRIMARY KEY, name VARCHAR(200) DEFAULT NULL, redirect_uris TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP) ${T}`,
  `CREATE TABLE IF NOT EXISTS oauth_codes (code_hash CHAR(64) PRIMARY KEY, client_id VARCHAR(255) NOT NULL, redirect_uri TEXT NOT NULL, challenge VARCHAR(128) NOT NULL,
    tenant_id INT NOT NULL, user_id INT NOT NULL, expires_at DATETIME NOT NULL, used TINYINT NOT NULL DEFAULT 0) ${T}`,
  `CREATE TABLE IF NOT EXISTS oauth_tokens (token_hash CHAR(64) PRIMARY KEY, kind VARCHAR(8) NOT NULL, client_id VARCHAR(255) NOT NULL,
    tenant_id INT NOT NULL, user_id INT NOT NULL, expires_at DATETIME NOT NULL, revoked TINYINT NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, last_used TIMESTAMP NULL DEFAULT NULL, INDEX ix_user (tenant_id, user_id)) ${T}`,
];
const hash = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const rand = () => crypto.randomBytes(32).toString('base64url');
const b64url = (buf) => Buffer.from(buf).toString('base64url');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ACCESS_TTL = 3600, REFRESH_TTL = 30 * 86400;
const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

export async function ensureConnector() { for (const s of TABLES) await ppool.query(s); }

export function mountConnector(app, { PORT, limited }) {
  const BASE = String(process.env.APP_URL || '').replace(/\/+$/, '');
  const form = express.urlencoded({ extended: false, limit: '20kb' });
  const json = express.json({ limit: '400kb' });

  /* ------------------------------------------------------------ discovery --- */
  const resourceMeta = (req, res) => res.json({ resource: `${BASE}/mcp`, authorization_servers: [BASE], scopes_supported: ['lawsap', 'offline_access'],
    bearer_methods_supported: ['header'], resource_name: 'LawSap' });
  app.get(['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp'], resourceMeta);
  app.get(['/.well-known/oauth-authorization-server', '/.well-known/oauth-authorization-server/mcp', '/.well-known/openid-configuration'], (req, res) => res.json({
    issuer: BASE, authorization_endpoint: `${BASE}/oauth/authorize`, token_endpoint: `${BASE}/oauth/token`, registration_endpoint: `${BASE}/oauth/register`,
    response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'], scopes_supported: ['lawsap', 'offline_access'],
    client_id_metadata_document_supported: true,
  }));

  /* -------------------------------------------------------------- clients --- */
  const goodRedirect = (u) => { try { const x = new URL(u); return x.protocol === 'https:' || (x.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(x.hostname)); } catch { return false; } };
  app.post('/oauth/register', json, async (req, res) => {
    if (limited(`oauth-reg:${req.ip}`, 30, 60 * 60_000)) return res.status(429).json({ error: 'slow_down' });
    const uris = Array.isArray(req.body?.redirect_uris) ? req.body.redirect_uris.map(String).slice(0, 10) : [];
    if (!uris.length || !uris.every(goodRedirect)) return res.status(400).json({ error: 'invalid_redirect_uri' });
    const id = `lawsap-${rand().slice(0, 24)}`, name = String(req.body?.client_name || 'AI app').slice(0, 200);
    await ppool.query('INSERT INTO oauth_clients (client_id, name, redirect_uris) VALUES (?, ?, ?)', [id, name, JSON.stringify(uris)]);
    res.status(201).json({ client_id: id, client_name: name, redirect_uris: uris, token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], client_id_issued_at: Math.floor(Date.now() / 1000) });
  });
  // a client is one registered here, or (Client ID Metadata Document) an https address whose JSON lists its redirect addresses
  async function client(id) {
    const [[c]] = await ppool.query('SELECT * FROM oauth_clients WHERE client_id = ?', [String(id || '').slice(0, 255)]);
    if (c) return { id: c.client_id, name: c.name, redirect_uris: JSON.parse(c.redirect_uris) };
    if (!/^https:\/\//.test(String(id || '')) || await checkBase(id)) return null;
    try {
      const r = await fetch(id, { redirect: 'error', signal: AbortSignal.timeout(8000), headers: { Accept: 'application/json' } });
      if (!r.ok) return null;
      const m = await r.json();
      if (m.client_id !== id || !Array.isArray(m.redirect_uris)) return null;
      return { id, name: String(m.client_name || new URL(id).hostname).slice(0, 200), redirect_uris: m.redirect_uris.map(String).filter(goodRedirect) };
    } catch { return null; }
  }

  /* ------------------------------------------------------------ sign in --- */
  const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><link rel="stylesheet" href="/site.css?v=4"><style>body{display:grid;place-items:center;min-height:100vh;margin:0;background:#f6f3ec;font-family:system-ui,sans-serif}
.box{background:#fff;max-width:420px;width:92%;padding:28px;border-radius:14px;box-shadow:0 6px 30px rgba(20,37,74,.12)}h1{font-size:20px;color:#14254a;margin:0 0 6px}
label{display:block;margin:12px 0 4px;font-size:14px}input{width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:8px;font-size:15px;box-sizing:border-box}
button{margin-top:16px;width:100%;padding:11px;background:#14254a;color:#fff;border:0;border-radius:8px;font-size:15px;cursor:pointer}.muted{color:#64748b;font-size:13px}
.err{color:#b91c1c;font-size:14px}ul{padding-left:18px;font-size:13px;color:#334155}</style></head><body><div class="box">${body}</div></body></html>`;
  const params = (q) => ({ client_id: String(q.client_id || ''), redirect_uri: String(q.redirect_uri || ''), state: String(q.state || ''),
    code_challenge: String(q.code_challenge || ''), code_challenge_method: String(q.code_challenge_method || ''), response_type: String(q.response_type || '') });
  async function checkAuthorize(p) {
    if (p.response_type !== 'code') return 'Only the authorization code flow is supported.';
    if (p.code_challenge_method !== 'S256' || !/^[A-Za-z0-9_-]{43,128}$/.test(p.code_challenge)) return 'This app must use PKCE (S256).';
    const c = await client(p.client_id);
    if (!c) return 'Unknown app.';
    if (!c.redirect_uris.includes(p.redirect_uri)) return 'This return address is not registered for the app.';
    return c;
  }
  const loginForm = (p, c, err = '') => page('Connect to LawSap', `<h1>Connect ${esc(c.name)} to LawSap</h1>
    <p class="muted">${esc(c.name)} (${esc(new URL(p.redirect_uri).hostname)}) asks to use LawSap as you. Sign in to allow it.</p>
    <ul><li>It can see the cases and documents you can see, and the law library.</li><li>It can save drafts and run LawSap's checks. Everything it does is in the audit trail under your name.</li>
    <li>It cannot approve a draft: you approve in LawSap.</li><li>Client information you open goes into that AI app's account: use it only where your duty of confidentiality allows.</li></ul>
    ${err ? `<p class="err">${esc(err)}</p>` : ''}
    <form method="post" action="/oauth/authorize">${Object.entries(p).map(([k, v]) => `<input type="hidden" name="${k}" value="${esc(v)}">`).join('')}
    <label>Email<input name="email" type="email" autocomplete="username" required></label><label>Password<input name="password" type="password" autocomplete="current-password" required></label>
    <button>Allow and connect</button></form><p class="muted">You can disconnect it at any time in LawSap, Profile.</p>`);
  app.get('/oauth/authorize', async (req, res) => {
    const p = params(req.query), c = await checkAuthorize(p);
    if (typeof c === 'string') return res.status(400).send(page('LawSap', `<h1>Cannot connect</h1><p class="err">${esc(c)}</p>`));
    res.set('Cache-Control', 'no-store').set('X-Frame-Options', 'DENY').send(loginForm(p, c));
  });
  app.post('/oauth/authorize', form, async (req, res) => {
    const p = params(req.body || {}), c = await checkAuthorize(p);
    if (typeof c === 'string') return res.status(400).send(page('LawSap', `<h1>Cannot connect</h1><p class="err">${esc(c)}</p>`));
    // the app's own sign-in, with its own limits and checks: it answers with the chamber cookie that names chamber and person
    const r = await fetch(`http://127.0.0.1:${PORT}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Diary': '1', 'X-Forwarded-For': req.ip },
      body: JSON.stringify({ email: req.body.email, password: req.body.password }) });
    const ten = r.ok ? r.headers.getSetCookie().map((x) => x.split(';')[0]).find((x) => x.startsWith('ld_t=')) : null;
    const who = ten ? readTen(ten) : null;
    if (!who) return res.status(401).set('X-Frame-Options', 'DENY').send(loginForm(p, c, r.status === 429 ? 'Too many attempts. Try again in a few minutes.' : 'Wrong email or password.'));
    const code = rand();
    await ppool.query('INSERT INTO oauth_codes (code_hash, client_id, redirect_uri, challenge, tenant_id, user_id, expires_at) VALUES (?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))',
      [hash(code), c.id, p.redirect_uri, p.code_challenge, who.tenant, who.uid]);
    await inChamber(who, () => audit(who.uid, 'connector.connect', c.name));
    const to = new URL(p.redirect_uri);
    to.searchParams.set('code', code);
    if (p.state) to.searchParams.set('state', p.state);
    to.searchParams.set('iss', BASE);
    res.redirect(302, to.toString());
  });

  /* -------------------------------------------------------------- tokens --- */
  async function issue(clientId, tenant, uid) {
    const access = rand(), refresh = rand();
    await ppool.query(`INSERT INTO oauth_tokens (token_hash, kind, client_id, tenant_id, user_id, expires_at) VALUES
      (?, 'access', ?, ?, ?, DATE_ADD(NOW(), INTERVAL ${ACCESS_TTL} SECOND)), (?, 'refresh', ?, ?, ?, DATE_ADD(NOW(), INTERVAL ${REFRESH_TTL} SECOND))`,
    [hash(access), clientId, tenant, uid, hash(refresh), clientId, tenant, uid]);
    return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_TTL, refresh_token: refresh, scope: 'lawsap offline_access' };
  }
  app.post('/oauth/token', form, json, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const b = req.body || {};
    let clientId = String(b.client_id || '');
    const basic = /^Basic\s+(.+)$/i.exec(req.get('authorization') || '');
    if (basic) clientId = decodeURIComponent(Buffer.from(basic[1], 'base64').toString().split(':')[0]);
    if (limited(`oauth-token:${req.ip}`, 120, 10 * 60_000)) return res.status(429).json({ error: 'slow_down' });
    if (b.grant_type === 'authorization_code') {
      const [[c]] = await ppool.query('SELECT * FROM oauth_codes WHERE code_hash = ?', [hash(b.code || '')]);
      if (!c || c.used || new Date(c.expires_at) < new Date() || c.client_id !== clientId || c.redirect_uri !== String(b.redirect_uri || '')) return res.status(400).json({ error: 'invalid_grant' });
      if (b64url(crypto.createHash('sha256').update(String(b.code_verifier || '')).digest()) !== c.challenge) return res.status(400).json({ error: 'invalid_grant', error_description: 'PKCE check failed' });
      const [u] = await ppool.query('UPDATE oauth_codes SET used = 1 WHERE code_hash = ? AND used = 0', [c.code_hash]);
      if (!u.affectedRows) return res.status(400).json({ error: 'invalid_grant' });
      return res.json(await issue(c.client_id, c.tenant_id, c.user_id));
    }
    if (b.grant_type === 'refresh_token') {
      const [[t]] = await ppool.query("SELECT * FROM oauth_tokens WHERE token_hash = ? AND kind = 'refresh'", [hash(b.refresh_token || '')]);
      if (!t || t.revoked || new Date(t.expires_at) < new Date() || (clientId && t.client_id !== clientId)) return res.status(400).json({ error: 'invalid_grant' });
      await ppool.query('UPDATE oauth_tokens SET revoked = 1 WHERE token_hash = ?', [t.token_hash]);   // one use: a new pair each time
      return res.json(await issue(t.client_id, t.tenant_id, t.user_id));
    }
    res.status(400).json({ error: 'unsupported_grant_type' });
  });

  /* ---------------------------------------------------------- the MCP server --- */
  const unauth = (res) => res.status(401).set('WWW-Authenticate', `Bearer resource_metadata="${BASE}/.well-known/oauth-protected-resource"`).json({ error: 'invalid_token' });
  async function bearer(req) {
    const m = /^Bearer\s+(\S+)$/i.exec(req.get('authorization') || '');
    if (!m) return null;
    const [[t]] = await ppool.query("SELECT * FROM oauth_tokens WHERE token_hash = ? AND kind = 'access' AND revoked = 0 AND expires_at > NOW()", [hash(m[1])]);
    if (!t) return null;
    ppool.query('UPDATE oauth_tokens SET last_used = NOW() WHERE token_hash = ?', [t.token_hash]).catch(() => {});
    return { tenant: t.tenant_id, uid: t.user_id, client: t.client_id };
  }
  app.get('/mcp', (req, res) => res.status(405).set('Allow', 'POST').end());
  app.delete('/mcp', (req, res) => res.status(405).set('Allow', 'POST').end());
  app.post('/mcp', json, async (req, res) => {
    const who = await bearer(req);
    if (!who) return unauth(res);
    if (limited(`mcp:${who.tenant}:${who.uid}`, 600, 60 * 60_000)) return res.status(429).json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Too many requests' } });
    const one = async (m) => {
      if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return { jsonrpc: '2.0', id: m?.id ?? null, error: { code: -32600, message: 'Invalid request' } };
      if (m.id === undefined) return null;   // a notification
      try { return { jsonrpc: '2.0', id: m.id, result: await handle(who, m.method, m.params || {}) }; } catch (e) {
        return { jsonrpc: '2.0', id: m.id, error: { code: e.rpc || -32603, message: String(e.message).slice(0, 300) } };
      }
    };
    const out = Array.isArray(req.body) ? (await Promise.all(req.body.map(one))).filter(Boolean) : await one(req.body);
    if (!out || (Array.isArray(out) && !out.length)) return res.status(202).end();
    res.json(out);
  });

  async function handle(who, method, p) {
    if (method === 'initialize') {
      return { protocolVersion: PROTOCOLS.includes(p.protocolVersion) ? p.protocolVersion : PROTOCOLS[0], capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'lawsap', title: 'LawSap', version: '1.0.0' },
        instructions: 'LawSap is the diary and case file of a law chamber. Use it to read the cases, documents and law library the signed-in person may see, and to save drafts into a case. '
          + 'Before saving a draft, run lawsap_check_draft and report what it finds. Never invent facts, sections or judgments: take facts from the case and its documents, and leave [______] where a fact is missing. '
          + 'Drafts saved here are not final until an advocate approves them in LawSap.' };
    }
    if (method === 'ping') return {};
    if (method === 'tools/list') return { tools: TOOLS.map(({ run, ...t }) => t) };
    if (method === 'tools/call') {
      const tool = TOOLS.find((t) => t.name === p.name);
      if (!tool) { const e = new Error(`Unknown tool ${p.name}`); e.rpc = -32602; throw e; }
      try {
        const data = await tool.run(who, p.arguments || {});
        return { content: [{ type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data, null, 1) }] };
      } catch (e) { return { isError: true, content: [{ type: 'text', text: e.message }] }; }
    }
    const e = new Error(`Method not found: ${method}`); e.rpc = -32601; throw e;
  }

  /* -------------------------------------------- calling LawSap as the person --- */
  async function api(who, method, path, body) {
    const cookie = tenantCookie(who.tenant, 600, who.uid).split(';')[0];
    const r = await fetch(`http://127.0.0.1:${PORT}${path}`, { method, headers: { Cookie: cookie, 'X-Diary': '1', 'X-LawSap-Via': 'connector', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.message && j.message !== j.error ? j.message : ({ notFound: 'Not found, or you may not see it.', plan: 'Your plan does not include this.', plan2: 'This needs Pro 2.', plan3: 'This needs Pro 3.', subscription: 'The chamber\'s subscription has ended.', forbidden: 'You may not do this.' }[j.error] || j.error || `HTTP ${r.status}`));
    return j;
  }
  const inChamber = (who, fn) => tenantCtx.run({ tenant: who.tenant, pool: tenantPool(who.tenant), uid: who.uid }, fn);
  const textOf = (html) => String(html || '').replace(/<\/(p|div|h\d|li|tr)>/gi, '\n').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\n{3,}/g, '\n\n').trim();
  const htmlOf = (text) => String(text || '').split(/\n/).map((l) => `<p>${esc(l) || '&nbsp;'}</p>`).join('');
  const id = (v) => { const n = Number(v); if (!Number.isInteger(n) || n <= 0) throw new Error('A number is needed.'); return n; };
  const link = (path) => `${BASE}/${path}`;

  const RO = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
  const TOOLS = [
    { name: 'lawsap_list_cases', title: 'List cases', annotations: RO,
      description: 'The cases the signed-in person may see: number, court, parties, stage, next hearing. Optional search text filters by number, party or court.',
      inputSchema: { type: 'object', properties: { search: { type: 'string', description: 'Words to look for in the case number, parties or court' } }, additionalProperties: false },
      async run(who, a) {
        const r = await api(who, 'GET', '/api/cases');
        const q = String(a.search || '').toLowerCase();
        return (r.cases || []).filter((c) => !q || [c.case_no, c.petitioner, c.respondent, c.court].join(' ').toLowerCase().includes(q)).slice(0, 100)
          .map((c) => ({ case_id: c.id, case_no: c.case_no, court: c.court, petitioner: c.petitioner, respondent: c.respondent, stage: c.stage, status: c.status, next_hearing: c.next_date, lawyer: c.lawyer_name }));
      } },
    { name: 'lawsap_get_case', title: 'Open a case', annotations: RO,
      description: 'Everything on one case: details, hearings with outcomes, and the list of documents (use lawsap_read_document for a document\'s text).',
      inputSchema: { type: 'object', properties: { case_id: { type: 'integer' } }, required: ['case_id'], additionalProperties: false },
      async run(who, a) {
        const r = await api(who, 'GET', `/api/cases/${id(a.case_id)}`);
        const c = r.case || {};
        return { case: { case_id: c.id, case_no: c.case_no, court: c.court, case_type: c.case_type, petitioner: c.petitioner, respondent: c.respondent, stage: c.stage, status: c.status, notes: c.notes, filed_on: c.filed_on },
          hearings: (r.hearings || []).map((h) => ({ date: h.hearing_date, purpose: h.purpose, status: h.status, outcome: h.outcome, next: h.next_date })),
          documents: (r.documents || []).map((d) => ({ document_id: d.id, title: d.title, date: d.doc_date, pages: d.pages, has_text: Boolean(d.has_ocr ?? d.ocr ?? true) })),
          open_in_lawsap: link(`#/case/${c.id}`) };
      } },
    { name: 'lawsap_read_document', title: 'Read a document', annotations: RO,
      description: 'The text of a document in a case (scanned papers are read by LawSap\'s text recognition). Only documents of cases the person may see.',
      inputSchema: { type: 'object', properties: { case_id: { type: 'integer' }, document_id: { type: 'integer' } }, required: ['case_id', 'document_id'], additionalProperties: false },
      async run(who, a) {
        const r = await api(who, 'GET', `/api/cases/${id(a.case_id)}`);   // the person may see this case
        if (!(r.documents || []).some((d) => d.id === id(a.document_id))) throw new Error('That document is not in this case, or you may not see it.');
        const [[d]] = await inChamber(who, () => tenantPool(who.tenant).query('SELECT title, doc_date, pages, ocr FROM documents WHERE id = ? AND case_id = ?', [id(a.document_id), id(a.case_id)]));
        if (!d) throw new Error('Not found.');
        await inChamber(who, () => audit(who.uid, 'connector.read', d.title, id(a.case_id)));
        return d.ocr ? `${d.title}${d.doc_date ? ` (${d.doc_date})` : ''}\n\n${String(d.ocr).slice(0, 120_000)}` : `${d.title}: no text is stored for this document (an image or a file that was not scanned in LawSap). Open it in LawSap.`;
      } },
    { name: 'lawsap_search_law', title: 'Search the law library', annotations: RO,
      description: 'Search the chamber\'s law library (for India: BNS, BNSS, BSA, CPC, CrPC, Evidence Act, Limitation Act and more) by words or a citation such as "Order 39 Rule 1 CPC" or "section 318 BNS". Use it to confirm every provision before citing it.',
      inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'], additionalProperties: false },
      async run(who, a) {
        const r = await api(who, 'GET', `/api/library/search?q=${encodeURIComponent(String(a.query).slice(0, 200))}`);
        return (r.results || []).slice(0, 15).map((x) => ({ id: x.id, act: x.actShort, cite: x.cite, title: x.title, snippet: x.snippet }));
      } },
    { name: 'lawsap_get_provision', title: 'Read a provision', annotations: RO,
      description: 'The full text of one section, order/rule or article, by the id that lawsap_search_law returns.',
      inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false },
      async run(who, a) { const r = await api(who, 'GET', `/api/library/item/${encodeURIComponent(String(a.id).slice(0, 60))}`); delete r.templates; return r; } },
    { name: 'lawsap_list_drafts', title: 'List drafts', annotations: RO,
      description: 'Drafts saved in LawSap, optionally for one case, with their status (draft, checked, approved).',
      inputSchema: { type: 'object', properties: { case_id: { type: 'integer' } }, additionalProperties: false },
      async run(who, a) {
        const r = await api(who, 'GET', `/api/drafts${a.case_id ? `?case=${id(a.case_id)}` : ''}`);
        return (r.drafts || []).map((d) => ({ draft_id: d.id, case_id: d.case_id, case_no: d.case_no, title: d.title, status: d.status, updated: d.updated_at }));
      } },
    { name: 'lawsap_get_draft', title: 'Read a draft', annotations: RO,
      description: 'The text of a saved draft and the result of its last check.',
      inputSchema: { type: 'object', properties: { draft_id: { type: 'integer' } }, required: ['draft_id'], additionalProperties: false },
      async run(who, a) {
        const { draft: d } = await api(who, 'GET', `/api/drafts/${id(a.draft_id)}`);
        return { draft_id: d.id, case_id: d.case_id, title: d.title, status: d.status, approved_by: d.approved_by_name,
          text: d.body ? textOf(d.body) : '(This draft is built from a LawSap template and has not been edited by hand: open it in LawSap to see the text.)',
          last_check: d.check && d.check.own ? d.check.own.findings : null, open_in_lawsap: link(`#/draft/${d.id}`) };
      } },
    { name: 'lawsap_check_draft', title: 'Check a draft', annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      description: 'Run LawSap\'s own checks on a saved draft: case number and parties against the case record, every section/order/article against the law library, judgments cited, blanks left, dates and amounts. Report every point to the user. Fix points marked error before saving again.',
      inputSchema: { type: 'object', properties: { draft_id: { type: 'integer' } }, required: ['draft_id'], additionalProperties: false },
      async run(who, a) {
        const { draft: d } = await api(who, 'GET', `/api/drafts/${id(a.draft_id)}`);
        if (!d.body) throw new Error('This draft is built from a template: check it in LawSap.');
        const r = await api(who, 'POST', `/api/drafts/${d.id}/check`, { text: textOf(d.body) });
        return { status: r.status, counts: r.check.own.counts, findings: r.check.own.findings, note: 'An advocate must still approve the draft in LawSap.', open_in_lawsap: link(`#/draft/${d.id}`) };
      } },
    { name: 'lawsap_save_draft', title: 'Save a draft to a case', annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      description: 'Save draft text into a case in LawSap (a new draft, or replace the text of an existing one with draft_id). Plain text; each line becomes a paragraph. A saved draft is not approved: changing an approved draft withdraws its approval.',
      inputSchema: { type: 'object', properties: { case_id: { type: 'integer' }, title: { type: 'string' }, text: { type: 'string' }, draft_id: { type: 'integer', description: 'To replace the text of a draft already saved' } },
        required: ['case_id', 'title', 'text'], additionalProperties: false },
      async run(who, a) {
        const text = String(a.text || '').slice(0, 300_000), title = String(a.title || '').slice(0, 240);
        if (!text.trim() || !title.trim()) throw new Error('A title and the text are needed.');
        let draftId;
        if (a.draft_id) { await api(who, 'PATCH', `/api/drafts/${id(a.draft_id)}`, { title, body: htmlOf(text) }); draftId = id(a.draft_id); }
        else draftId = (await api(who, 'POST', '/api/drafts', { case_id: id(a.case_id), template: 'general', lang: /[ऀ-ॿ]/.test(text) ? 'hi' : 'en', title, fields: {}, body: htmlOf(text) })).id;
        await inChamber(who, () => audit(who.uid, 'connector.save', `${title} (draft ${draftId}, from an AI app)`, id(a.case_id)));
        return { ok: true, draft_id: draftId, status: 'draft', next: 'Run lawsap_check_draft, then the advocate approves it in LawSap.', open_in_lawsap: link(`#/draft/${draftId}`) };
      } },
  ];

  // the person's own connections, to see and disconnect them in Profile
  return {
    async connections(tenant, uid) {
      const [r] = await ppool.query(`SELECT t.client_id, COALESCE(c.name, t.client_id) name, MIN(t.created_at) since, MAX(t.last_used) last_used FROM oauth_tokens t
        LEFT JOIN oauth_clients c ON c.client_id = t.client_id WHERE t.tenant_id = ? AND t.user_id = ? AND t.revoked = 0 AND t.expires_at > NOW() GROUP BY t.client_id, c.name`, [tenant, uid]);
      return r;
    },
    async disconnect(tenant, uid, clientId) {
      await ppool.query('UPDATE oauth_tokens SET revoked = 1 WHERE tenant_id = ? AND user_id = ? AND client_id = ?', [tenant, uid, String(clientId).slice(0, 255)]);
    },
  };
}

// the chamber cookie value names chamber and person (see platform.js tenantCookie / readTenant)
import { readTenant } from './platform.js';
function readTen(cookie) { return readTenant({ headers: { cookie } }); }
