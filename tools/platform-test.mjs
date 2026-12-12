// Production-platform check (PLATFORM=on): register, pay, admin verifies, the chamber is created, two chambers stay apart,
// the subscription locks the diary when it runs out, export, and permanent deletion.
// Needs an administrator made first:  ADMIN_PASSWORD=... node server/make-admin.js admin@example.com
// Run:  ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD=... node tools/platform-test.mjs http://127.0.0.1:4199
const BASE = process.argv[2] || 'http://127.0.0.1:4199';
let passed = 0, failed = 0;
const ok = (cond, msg) => { if (cond) passed++; else failed++; console.log(`${cond ? '  ok  ' : '  FAIL'} ${msg}`); };
function session() {
  const jar = new Map();
  const f = async (method, path, body, raw = false) => {
    const headers = { 'X-Diary': '1' };
    if (jar.size) headers.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    if (body !== undefined && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
    const r = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body) });
    for (const set of r.headers.getSetCookie()) { const [nv] = set.split(';'); const i = nv.indexOf('='); const k = nv.slice(0, i), v = nv.slice(i + 1); if (v) jar.set(k, v); else jar.delete(k); }
    if (raw) return { status: r.status, buf: Buffer.from(await r.arrayBuffer()), type: r.headers.get('content-type') };
    const data = (r.headers.get('content-type') || '').includes('json') ? await r.json() : await r.text();
    return { status: r.status, data };
  };
  f.jar = jar;
  return f;
}
const n = Date.now().toString().slice(-6);
const info = (await session()('GET', '/api/platform/info')).data;
ok(info.plans.length === 3 && info.docs.length === 4, 'public info: 3 plans, 4 documents to accept');
const seen = Object.fromEntries(info.docs.map((d) => [d.id, d.sha256]));
const decl = { identity: true, authority: true, terms: true, ratings: true, fiduciary: true, noguarantee: true };
const reg = (s, who, extra = {}) => s('POST', '/api/platform/register', { chamber: `${who} Chambers ${n}`, city: 'Raipur', state: 'Chhattisgarh', plan: 'pro2', name: `Adv. ${who}`,
  enrolment: `CG/${n}/2015`, bar_council: 'State Bar Council of Chhattisgarh', email: `${who.toLowerCase()}${n}@example.com`, phone: `9${n}111`.slice(0, 10), password: 'Strong-pass-123', declarations: decl, seen, ...extra });

const A = session(), B = session(), admin = session(), anon = session();
ok((await reg(anon, 'X', { declarations: { ...decl, ratings: false } })).data.error === 'legalConfirm', 'registration refused without the ratings consent');
ok((await reg(anon, 'X', { seen: { ...seen, terms: 'x' } })).data.error === 'legalChanged', 'registration refused if the terms shown are not the current text');
ok((await reg(anon, 'X', { password: 'short' })).data.error === 'weakPassword10', 'weak password refused');
ok((await reg(A, 'Alpha')).status === 200, 'Alpha registers');
ok((await reg(anon, 'X', { head_type: 'advocate', enrolment: '' })).data.error === 'missingFields', 'an advocate must give an enrolment number');
const cons = await reg(session(), 'Consult', { head_type: 'consultant', enrolment: '', bar_council: '' });
ok(cons.status === 200, 'a legal consultant registers without an enrolment number');
ok((await reg(B, 'Beta', { phone: `8${n}222`.slice(0, 10) })).status === 200, 'Beta registers');
ok((await reg(anon, 'Alpha')).data.error === 'taken', 'same email cannot register twice');
let me = (await A('GET', '/api/platform/me')).data;
ok(me.account.status === 'pending' && !me.account.active, 'Alpha waits for payment, no chamber yet');
// no use of the diary before paying
ok((await anon('POST', '/api/auth/login', { email: `alpha${n}@example.com`, password: 'Strong-pass-123' })).status === 401, 'cannot sign in to the diary before paying');

// admin and prices
ok((await admin('POST', '/api/platform/login', { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD })).status === 200, 'administrator signs in');
ok((await A('GET', '/api/platform/admin')).status === 403, 'a chamber cannot open administration');
ok((await admin('PUT', '/api/platform/admin/settings', { upi_vpa: 'creative4ai@upi', upi_name: 'Creative4AI', price_pro2: '1499' })).status === 200, 'admin sets UPI and price');
const upi = (await A('GET', '/api/platform/upi?plan=pro2&months=1')).data;
ok(upi.amount === 1499 && upi.qr && upi.qr.startsWith('data:image/png') && upi.link.includes('am=1499.00'), 'UPI QR for ₹1499');

// payment
ok((await A('POST', '/api/platform/payments', { plan: 'pro2', months: 1, method: 'upi', reference: `UTR${n}A1` })).status === 200, 'Alpha submits UPI reference');
ok((await A('POST', '/api/platform/payments', { plan: 'pro2', months: 1, method: 'upi', reference: `UTR${n}A2` })).data.error === 'paymentPending', 'only one payment waiting at a time');
ok((await B('POST', '/api/platform/payments', { plan: 'pro2', months: 1, method: 'upi', reference: `UTR${n}A1` })).data.error === 'refUsed', 'a reference cannot be reused by another chamber');
ok((await B('POST', '/api/platform/payments', { plan: 'pro', months: 3, method: 'bank', reference: `UTR${n}B1` })).status === 200, 'Beta pays by bank for 3 months');
const pend = (await admin('GET', '/api/platform/admin')).data.payments.filter((p) => p.status === 'submitted');
const pa = pend.find((p) => p.reference === `UTR${n}A1`), pb = pend.find((p) => p.reference === `UTR${n}B1`);
ok(pa && pb && pb.amount === 99900 * 3, 'admin sees both payments with the right amounts');
const va = await admin('POST', `/api/platform/admin/payments/${pa.id}`, { decision: 'verify' });
ok(va.status === 200 && va.data.tenant_id, `Alpha verified: chamber database created (t${va.data.tenant_id})`);
ok((await admin('POST', `/api/platform/admin/payments/${pb.id}`, { decision: 'verify' })).status === 200, 'Beta verified');
me = (await A('GET', '/api/platform/me')).data;
ok(me.account.status === 'active' && me.subscription.ok, `Alpha active until ${me.account.paid_until}`);

// the diary itself
const a = session(), b = session();
ok((await a('POST', '/api/auth/login', { email: `alpha${n}@example.com`, password: 'Strong-pass-123' })).status === 200, 'Alpha signs in to the diary with the registration password');
ok((await b('POST', '/api/auth/login', { email: `beta${n}@example.com`, password: 'Strong-pass-123' })).status === 200, 'Beta signs in');
const am = (await a('GET', '/api/me')).data;
ok(am.user.role === 'senior' && am.chamber.name === `Alpha Chambers ${n}` && am.plan === 'pro2' && am.subscription.ok, 'Alpha is head of their own chamber, plan Pro 2');
ok((await b('GET', '/api/me')).data.plan === 'pro', 'Beta is on Pro');
const lg = (await a('GET', '/api/legal')).data;
ok(lg.complete && lg.docs.every((d) => !d.required || d.current), 'the agreements accepted at registration carry into the chamber (no second acceptance)');
const ca = await a('POST', '/api/cases', { case_no: `CS ${n}/2026`, court: 'Civil Judge, Raipur', petitioner: 'Secret Client A', respondent: 'Opponent', case_type: 'Civil suit', lawyer_id: am.user.id });
ok(ca.status === 200, 'Alpha adds a case');
const fd = new FormData(); fd.append('file', new Blob(['%PDF-1.4 private alpha document'], { type: 'application/pdf' }), 'alpha.pdf'); fd.append('title', 'Plaint');
const up = await a('POST', `/api/cases/${ca.data.id}/documents`, fd);
ok(up.status === 200, `Alpha uploads a document (${up.status} ${JSON.stringify(up.data).slice(0, 80)})`);
const bc = (await b('GET', '/api/cases')).data.cases;
ok(Array.isArray(bc) && bc.length === 0, 'Beta sees none of Alpha\'s cases (separate databases)');
ok((await b('GET', `/api/cases/${ca.data.id}`)).status === 404, 'Beta cannot open Alpha\'s case by number');
// cookies from one chamber cannot be mixed with another's
const forged = session(); forged.jar.set('ld_t', a.jar.get('ld_t').replace(/^\d+/, (x) => String(Number(x) + 10_000_000)));
ok((await forged('GET', '/api/me')).status === 401, 'an altered chamber cookie (pointing at another chamber) is refused');
const onlyOld = session(); onlyOld.jar.set('ld_session', a.jar.get('ld_session'));
ok((await onlyOld('GET', '/api/me')).status === 401, 'the old-style session cookie alone gives no access in production');
const tm = await a('POST', '/api/team', { role: 'clerk', name: 'Alpha Clerk', email: `clerk${n}@example.com`, password: 'Clerk-pass-123' });
ok(tm.status === 200, 'Alpha adds a clerk');
ok((await b('POST', '/api/team', { role: 'clerk', name: 'Dup', email: `clerk${n}@example.com`, password: 'Clerk-pass-123' })).data.error === 'taken', 'the clerk\'s email cannot be reused by another chamber');
const c = session();
ok((await c('POST', '/api/auth/login', { email: `clerk${n}@example.com`, password: 'Clerk-pass-123' })).status === 200 && (await c('GET', '/api/cases')).data.cases.length === 1, 'the clerk signs in to Alpha and sees Alpha\'s case');
ok((await anon('POST', '/api/auth/otp/send', { phone: '9000000002' })).data.error === 'noSms', 'no mobile-code sign-in in production');
ok((await a('POST', '/api/services', { kind: 'rti', title: 'Test RTI', details: { filed_on: '2026-12-01' } })).status === 200, 'services work in a chamber');
// email from the chamber's own address (the server runs with MAIL_DOMAIN and MAIL_TRANSPORT=json for this test)
const am2 = (await a('GET', '/api/me')).data;
if (am2.chamber.email) {
  ok(/^alpha-\d+@/.test(am2.chamber.email), `Alpha's chamber has its own address (${am2.chamber.email})`);
  ok((await b('GET', '/api/me')).data.chamber.email !== am2.chamber.email, 'Beta has a different address');
  const rc = (await a('GET', `/api/email/recipients?case=${ca.data.id}`)).data;
  ok(rc.from.address === am2.chamber.email && rc.team.some((p) => p.email === `clerk${n}@example.com`), 'the email window offers the chamber address and the clerk');
  const docId = up.data.id || up.data.document?.id;
  const sent = await a('POST', '/api/email/send', { case_id: ca.data.id, documents: [docId], users: rc.team.map((p) => p.id), extra: ['outside.counsel@example.org'], subject: 'Plaint for review', message: 'Please review.' });
  ok(sent.status === 200 && sent.data.to.length === 2, `Alpha emails the plaint to the clerk and an outside address (${sent.status} ${JSON.stringify(sent.data).slice(0, 90)})`);
  const lg2 = (await a('GET', `/api/email/log?case=${ca.data.id}`)).data.emails;
  ok(lg2.length === 1 && lg2[0].status === 'sent' && lg2[0].files[0].sha256.length === 64 && lg2[0].recipients.length === 2 && lg2[0].from_addr === am2.chamber.email, 'the email is recorded: sender, recipients, file fingerprint');
  ok((await c('GET', `/api/email/log?case=${ca.data.id}`)).data.emails.length === 1, 'the clerk sees the record on the case');
  ok((await a('POST', '/api/email/send', { case_id: ca.data.id, documents: [docId], extra: ['not-an-address'] })).data.error === 'emailBadAddress', 'a bad address is refused');
  ok((await a('POST', '/api/email/send', { case_id: ca.data.id, documents: [docId] })).data.error === 'emailNoRecipients', 'an email needs a recipient');
  ok((await b('POST', '/api/email/send', { case_id: ca.data.id, documents: [docId], extra: ['x@example.org'] })).status === 404, 'Beta cannot email Alpha\'s documents');
  if (process.env.MAIL_ALIASES_FILE) {
    const fs = await import('node:fs');
    const lines = fs.readFileSync(process.env.MAIL_ALIASES_FILE, 'utf8');
    ok(lines.includes(`${am2.chamber.email}: alpha${n}@example.com`), 'the mail server list forwards Alpha\'s address to the head of chamber');
  }
}

// a draft is checked against the case record and the law library, and approved by an advocate on its exact text
const dr = await a('POST', '/api/drafts', { case_id: ca.data.id, template: 'general', lang: 'en', title: 'Reply', fields: {}, body: '<p>x</p>' });
ok(dr.status === 200, 'Alpha saves a draft');
const bad1 = `CS ${n}/2026. Secret Client A versus Opponent. Under Section 9999 of BNS and Order 39 Rule 1 CPC. Relied on AIR 2019 SC 1. Name [______].`;
const ck1 = await a('POST', `/api/drafts/${dr.data.id}/check`, { text: bad1 });
const codes = ck1.data.check.own.findings.map((x) => x.code);
ok(ck1.status === 200 && codes.includes('noCite') && codes.includes('judgment') && codes.includes('blanks') && !codes.includes('party') && !codes.includes('caseNo'),
  `the check finds the false section, the judgment and the blank (${codes.join(', ')})`);
ok((await a('POST', `/api/drafts/${dr.data.id}/approve`, { text: bad1, accept: true })).data.error === 'draftHasErrors', 'a draft with an error cannot be approved');
const good = `CS ${n}/2026. Secret Client A versus Opponent. Under Order 39 Rule 1 CPC and Section 151 of the Code of Civil Procedure. Name [______].`;
ok((await a('POST', `/api/drafts/${dr.data.id}/approve`, { text: good, accept: true })).data.error === 'draftCheckFirst', 'text that was not checked cannot be approved');
await a('POST', `/api/drafts/${dr.data.id}/check`, { text: good });
ok((await a('POST', `/api/drafts/${dr.data.id}/approve`, { text: good })).data.error === 'draftAcceptWarnings', 'the blank must be accepted on purpose');
ok((await c('POST', `/api/drafts/${dr.data.id}/approve`, { text: good, accept: true })).status === 403, 'a clerk cannot approve');
const apv = await a('POST', `/api/drafts/${dr.data.id}/approve`, { text: good, accept: true });
ok(apv.status === 200 && (await a('GET', `/api/drafts/${dr.data.id}`)).data.draft.status === 'approved', 'the advocate approves it');
const ch = await a('PATCH', `/api/drafts/${dr.data.id}`, { body: '<p>changed</p>' });
ok(ch.data.status === 'draft' && (await a('GET', `/api/drafts/${dr.data.id}`)).data.draft.status === 'draft', 'changing the draft withdraws the approval');
ok((await b('POST', `/api/drafts/${dr.data.id}/check`, { text: good })).status === 404, 'Beta cannot check Alpha\'s draft');
const ckOld = await a('POST', `/api/drafts/${dr.data.id}/check`, { text: `${good}\nThe workman raised a dispute under the Industrial Disputes Act, 1947.` });
ok(ckOld.data.check.own.findings.some((x) => x.code === 'replaced' && /Industrial Relations Code/.test(x.text)), 'check flags a replaced law (Industrial Disputes Act → IR Code)');
const lm = await a('GET', '/api/lawmap');
ok(lm.status === 200 && lm.data.subjects.some((x) => x.id === 'labour') && lm.data.subjects.some((x) => x.id === 'societies') && !JSON.stringify(lm.data).includes('"words"'), 'law by subject: India subjects, no internals');
await a('POST', `/api/drafts/${dr.data.id}/check`, { text: good });

// Claude included in Pro 3 (the server runs with LAWSAP_AI_KEY=test-key, LAWSAP_AI_BASE pointing at the fake below,
// and LAWSAP_AI_MONTH_TOKENS=5000; the fake answers every request with 1,500 + 500 tokens)
if (process.env.AI_MOCK_PORT) {
  const http = await import('node:http');
  const calls = [];
  const fake = http.createServer((req, res) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => {
    calls.push({ key: req.headers['x-api-key'], body: JSON.parse(b || '{}') });
    res.setHeader('Content-Type', 'application/json');
    const verify = String(JSON.parse(b || '{}').system || '').startsWith('You check');
    res.end(JSON.stringify({ content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: verify ? 'MEDIUM | Secret Client A | The relief asked is not stated | not in record' : 'It is most respectfully submitted that [______].' }], usage: { input_tokens: 1500, output_tokens: 500 } }));
  }); }).listen(Number(process.env.AI_MOCK_PORT), '127.0.0.1');
  const ask = (s) => s('POST', '/api/ai/draft', { case_id: ca.data.id, action: 'write', instruction: 'Write the opening paragraph' });
  ok((await a('GET', '/api/ai')).data.included.on === false && (await ask(a)).status === 402, 'on Pro 2 there is no included AI');
  ok((await A('POST', '/api/platform/payments', { plan: 'pro3', months: 1, method: 'upi', reference: `UTR${n}A3` })).status === 200, 'Alpha pays for Pro 3');
  const p3 = (await admin('GET', '/api/platform/admin')).data.payments.find((p) => p.reference === `UTR${n}A3`);
  ok(p3 && p3.amount === 249900, `Pro 3 costs ₹2,499 (${p3 && p3.amount})`);
  await admin('POST', `/api/platform/admin/payments/${p3.id}`, { decision: 'verify' });
  const ai0 = (await a('GET', '/api/ai')).data.included;
  ok(ai0.on && ai0.month_used === 0 && ai0.month_limit === 5000, 'the moment payment is verified, Claude is ready with the full allowance');
  const d1 = await ask(a);
  ok(d1.status === 200 && d1.data.source === 'included' && d1.data.tokens === 2000 && d1.data.text.includes('respectfully'), `a draft with the included Claude (${d1.status} ${JSON.stringify(d1.data).slice(0, 80)})`);
  ok(calls.length === 1 && calls[0].key === 'test-key' && calls[0].body.model === 'claude-sonnet-5-5' && calls[0].body.output_config?.effort === 'low', 'sent with LawSap\'s key, Sonnet 5.5, low effort');
  const ac1 = await a('POST', `/api/drafts/${dr.data.id}/aicheck`, { text: good });
  ok(ac1.status === 200 && ac1.data.check.ai.findings.length === 1 && ac1.data.check.ai.findings[0].level === 'warn' && calls[1].body.system.startsWith('You check'),
    `a second AI checks the draft and lists one point (${ac1.status} ${JSON.stringify(ac1.data).slice(0, 80)})`);
  ok((await ask(c)).status === 200, 'the clerk drafts too (2,000 x 3 = 6,000 tokens, now over 5,000)');
  const d3 = await ask(a);
  ok(d3.status === 429 && d3.data.error === 'aiMonthUsed' && calls.length === 3, 'the next request is refused before calling Claude: allowance used');
  const us = (await a('GET', '/api/ai/usage')).data;
  ok(us.people.length === 2 && us.included.month_used === 6000, 'the head sees use by person (2 people, 6,000 tokens)');
  ok((await c('GET', '/api/ai/usage')).data.people.length === 1, 'the clerk sees only their own use');
  const ac = (await admin('GET', '/api/platform/admin/ai')).data;
  const mine = ac.chambers.find((x) => (x.chamber || '').startsWith('Alpha Chambers'));
  ok(mine && Number(mine.tokens) === 6000 && Number(mine.cost_micro) === 3 * (1500 * 2 + 500 * 10), `admin sees the cost: ${mine && mine.cost_micro} millionths of a dollar`);
  ok((await A('GET', '/api/platform/admin/ai')).status === 403, 'a chamber cannot see the AI cost page');
  ok((await b('GET', '/api/ai')).data.included.on === false, 'Beta (Pro) has no included AI');
  ok((await a('POST', `/api/drafts/${dr.data.id}/aicheck`, { text: good })).data.error === 'aiMonthUsed', 'the AI second check counts against the same allowance');
  fake.close();
}

// the LawSap connector for AI apps: discovery, app registration, sign-in with PKCE, tokens, and tools acting as the person
if (process.env.CONNECTOR_TEST) {
  const crypto = await import('node:crypto');
  const pr = await (await fetch(`${BASE}/.well-known/oauth-protected-resource`)).json();
  const as = await (await fetch(`${BASE}/.well-known/oauth-authorization-server`)).json();
  ok(pr.resource.endsWith('/mcp') && as.code_challenge_methods_supported.includes('S256') && as.registration_endpoint, 'connector discovery documents');
  const noTok = await fetch(`${BASE}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) });
  ok(noTok.status === 401 && (noTok.headers.get('www-authenticate') || '').includes('resource_metadata'), 'without a token the connector asks the app to sign in');
  const redirect = 'https://claude.ai/api/mcp/auth_callback';
  const reg = await (await fetch(`${BASE}/oauth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_name: 'Claude', redirect_uris: [redirect] }) })).json();
  ok(/^lawsap-/.test(reg.client_id), 'an AI app registers itself');
  const verifier = crypto.randomBytes(40).toString('base64url'), challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const q = { response_type: 'code', client_id: reg.client_id, redirect_uri: redirect, state: 'st1', code_challenge: challenge, code_challenge_method: 'S256' };
  ok((await fetch(`${BASE}/oauth/authorize?${new URLSearchParams({ ...q, redirect_uri: 'https://evil.example/cb' })}`)).status === 400, 'an unregistered return address is refused');
  const pg = await fetch(`${BASE}/oauth/authorize?${new URLSearchParams(q)}`);
  ok(pg.status === 200 && (await pg.text()).includes('cannot approve a draft'), 'the sign-in page says what the app may do');
  const wrong = await fetch(`${BASE}/oauth/authorize`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...q, email: `alpha${n}@example.com`, password: 'nope-nope' }) });
  ok(wrong.status === 401, 'a wrong password gives no code');
  const yes = await fetch(`${BASE}/oauth/authorize`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...q, email: `alpha${n}@example.com`, password: 'Strong-pass-123' }) });
  const loc = new URL(yes.headers.get('location') || 'https://x/');
  ok(yes.status === 302 && loc.origin + loc.pathname === redirect && loc.searchParams.get('state') === 'st1' && loc.searchParams.get('code'), 'signing in sends the app back with a code');
  const tok = (b) => fetch(`${BASE}/oauth/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(b) });
  const code = loc.searchParams.get('code');
  ok((await tok({ grant_type: 'authorization_code', code, client_id: reg.client_id, redirect_uri: redirect, code_verifier: 'x'.repeat(50) })).status === 400, 'a wrong PKCE verifier is refused');
  const t1 = await (await tok({ grant_type: 'authorization_code', code, client_id: reg.client_id, redirect_uri: redirect, code_verifier: verifier })).json();
  ok(Boolean(t1.access_token), 'a failed PKCE attempt does not use up the code');
  const yes2 = await fetch(`${BASE}/oauth/authorize`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...q, email: `alpha${n}@example.com`, password: 'Strong-pass-123' }) });
  const code2 = new URL(yes2.headers.get('location')).searchParams.get('code');
  const t2 = await (await tok({ grant_type: 'authorization_code', code: code2, client_id: reg.client_id, redirect_uri: redirect, code_verifier: verifier })).json();
  ok(t2.access_token && t2.refresh_token, 'the code becomes a token');
  ok((await tok({ grant_type: 'authorization_code', code: code2, client_id: reg.client_id, redirect_uri: redirect, code_verifier: verifier })).status === 400, 'a code cannot be used twice');
  const mcp = (body, token = t2.access_token) => fetch(`${BASE}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }).then((r) => r.json());
  const init = await mcp({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
  ok(init.result.protocolVersion === '2025-06-18' && init.result.capabilities.tools, 'the connector starts a session');
  const tl = await mcp({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  ok(tl.result.tools.length === 9 && tl.result.tools.every((x) => x.inputSchema), `the connector offers ${tl.result.tools.length} tools`);
  const call = async (name, args) => { const r = await mcp({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name, arguments: args } }); return { err: r.result.isError, data: (() => { try { return JSON.parse(r.result.content[0].text); } catch { return r.result.content[0].text; } })() }; };
  const lc = await call('lawsap_list_cases', {});
  ok(!lc.err && lc.data.some((x) => x.case_no === `CS ${n}/2026`), 'the AI app lists Alpha\'s cases');
  const sv = await call('lawsap_save_draft', { case_id: ca.data.id, title: 'Reply from Claude', text: `CS ${n}/2026\nSecret Client A versus Opponent\nUnder Section 9999 of BNS.` });
  ok(!sv.err && sv.data.draft_id, `the AI app saves a draft to the case (${JSON.stringify(sv.data).slice(0, 80)})`);
  const cd = await call('lawsap_check_draft', { draft_id: sv.data.draft_id });
  ok(!cd.err && cd.data.findings.some((x) => x.code === 'noCite'), 'and LawSap\'s check catches the false section');
  ok((await call('lawsap_get_case', { case_id: 999999 })).err, 'a case the person cannot see is refused');
  const conns = (await a('GET', '/api/connector')).data;
  ok(conns.on && conns.connections.length === 1 && conns.connections[0].name === 'Claude', 'Alpha sees the connected app in Profile');
  const rf = await (await tok({ grant_type: 'refresh_token', refresh_token: t2.refresh_token, client_id: reg.client_id })).json();
  ok(rf.access_token && (await tok({ grant_type: 'refresh_token', refresh_token: t2.refresh_token, client_id: reg.client_id })).status === 400, 'a refresh token gives a new pair, once');
  await a('DELETE', `/api/connector/${encodeURIComponent(reg.client_id)}`);
  const after = await fetch(`${BASE}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${rf.access_token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
  ok(after.status === 401, 'after disconnecting, the app\'s token no longer works');
}

// Stripe: card checkout, then Stripe's signed webhook activates the chamber at once (server runs with STRIPE_API_BASE at a fake)
if (process.env.STRIPE_TEST) {
  const http = await import('node:http'), crypto = await import('node:crypto');
  const seen = [];
  const fake = http.createServer((req, res) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => {
    seen.push({ path: req.url, auth: req.headers.authorization, body: new URLSearchParams(b) });
    res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ id: `cs_test_${n}_${seen.length}`, url: `https://checkout.stripe.com/c/pay/cs_test_${n}_${seen.length}` }));
  }); }).listen(4197, '127.0.0.1');
  const G = session();
  ok((await reg(G, 'Gamma', { phone: `7${n}333`.slice(0, 10) })).status === 200, 'Gamma registers');
  const gm = (await G('GET', '/api/platform/me')).data;
  ok(gm.pay.card === true, 'card payment is offered');
  const co = await G('POST', '/api/platform/stripe/checkout', { plan: 'pro3', months: 3 });
  const sent = seen[0] && seen[0].body;
  ok(co.status === 200 && co.data.url.startsWith('https://checkout.stripe.com/') && seen[0].auth === 'Bearer sk_test_x' && sent.get('line_items[0][price_data][unit_amount]') === String(249900 * 3) && sent.get('line_items[0][price_data][currency]') === 'inr',
    `Stripe checkout for Pro 3 x 3 = ₹7,497 (${co.status} ${JSON.stringify(co.data).slice(0, 160)})`);
  const pid = sent.get('client_reference_id');
  const hook = (ev, secret = 'whsec_test') => { const raw = JSON.stringify(ev), t = Math.floor(Date.now() / 1000);
    const sig = crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex');
    return fetch(`${BASE}/api/platform/stripe/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': `t=${t},v1=${sig}` }, body: raw }); };
  const paid = { type: 'checkout.session.completed', data: { object: { id: `cs_test_${n}_1`, client_reference_id: pid, payment_status: 'paid', amount_total: 249900 * 3, payment_intent: 'pi_1' } } };
  ok((await hook(paid, 'whsec_wrong')).status === 400, 'a webhook with a wrong signature is refused');
  ok((await G('GET', '/api/platform/me')).data.account.status === 'pending', 'nothing happens without a true signature');
  ok((await hook(paid)).status === 200, 'Stripe\'s signed webhook is accepted');
  const g2 = (await G('GET', '/api/platform/me')).data;
  ok(g2.account.status === 'active' && g2.account.plan === 'pro3' && g2.payments[0].status === 'verified' && g2.payments[0].method === 'card', 'Gamma is active on Pro 3 the moment Stripe confirms');
  const until = g2.account.paid_until;
  await hook(paid);
  ok((await G('GET', '/api/platform/me')).data.account.paid_until === until, 'the same webhook twice does not add months twice');
  const gl = session();
  ok((await gl('POST', '/api/auth/login', { email: `gamma${n}@example.com`, password: 'Strong-pass-123' })).status === 200 && (await gl('GET', '/api/me')).data.plan === 'pro3', 'Gamma signs in to its new chamber on Pro 3');
  const co2 = await G('POST', '/api/platform/stripe/checkout', { plan: 'pro3', months: 1 });
  const pid2 = seen[1].body.get('client_reference_id');
  await hook({ type: 'checkout.session.completed', data: { object: { id: `cs_test_${n}_2`, client_reference_id: pid2, payment_status: 'paid', amount_total: 100, payment_intent: 'pi_2' } } });
  ok(co2.status === 200 && (await G('GET', '/api/platform/me')).data.account.paid_until === until, 'a webhook with the wrong amount does not extend the subscription (left for the admin)');
  fake.close();
}

// export
const z = await A('GET', '/api/platform/export', undefined, true);
ok(z.status === 200 && z.type === 'application/zip' && z.buf.includes(Buffer.from('data/cases.json')) && z.buf.includes(Buffer.from('Secret Client A')) && z.buf.includes(Buffer.from('private alpha document')), `export zip has the data and the file (${z.buf.length} bytes)`);
ok(!z.buf.includes(Buffer.from('scrypt$')), 'export has no password hashes');

// (expiry is checked separately: the runner moves Beta's paid date into the past, see platform-expiry check)

// deletion
ok((await A('POST', '/api/platform/delete', { confirm: 'wrong', password: 'Strong-pass-123' })).data.error === 'confirmName', 'deletion needs the chamber name');
ok((await A('POST', '/api/platform/delete', { confirm: `Alpha Chambers ${n}`, password: 'nope' })).data.error === 'badPassword', 'deletion needs the password');
const del = await A('POST', '/api/platform/delete', { confirm: `alpha chambers ${n}`, password: 'Strong-pass-123' });
ok(del.status === 200 && del.data.tables >= 25 && del.data.files >= 1, `Alpha deleted: ${del.data.tables} tables, ${del.data.files} files`);
ok((await a('GET', '/api/cases')).status >= 401, 'Alpha\'s old diary session no longer works');
ok((await session()('POST', '/api/auth/login', { email: `alpha${n}@example.com`, password: 'Strong-pass-123' })).status === 401, 'Alpha can no longer sign in');
ok((await session()('POST', '/api/auth/login', { email: `clerk${n}@example.com`, password: 'Clerk-pass-123' })).status === 401, 'Alpha\'s clerk can no longer sign in');
ok((await session()('POST', '/api/platform/login', { email: `alpha${n}@example.com`, password: 'Strong-pass-123' })).status === 401, 'Alpha\'s account sign-in is gone');
ok((await b('GET', '/api/cases')).status === 200, 'Beta is unaffected');
ok((await reg(session(), 'Alpha')).status === 200, 'the email is free to register again');
console.log(`\n${passed} passed, ${failed} failed`);
console.log(`BETA_EMAIL=beta${n}@example.com`);
process.exit(failed ? 1 : 0);
