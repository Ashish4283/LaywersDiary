/* Find a lawyer: public profiles at /@handle, a search across chambers, and reviews by each lawyer's own clients.
 *
 * Rules (India: Bar Council of India Rules, Part VI, Ch. II, r. 36 allows an advocate's website to give name, contact
 * details, enrolment, qualifications and areas of practice; it forbids soliciting and self-praise). So everywhere:
 *   - a profile is opt-in: the lawyer writes it and publishes it, factual fields only;
 *   - results are sorted by how well they match the search (practice area, city, court, language), never by "best";
 *     ties are broken by a shuffle that changes daily, so nobody sits on top by name or by paying; there are no paid boosts;
 *   - in the US and UK a visitor may also sort by rating (there, truthful client reviews are ordinary marketing);
 *   - only a client the chamber itself added, with a case handled by that lawyer, can review the lawyer: one review per
 *     client per lawyer for life, which the client may edit at any time. Reviews are shown as "Verified client", without
 *     the client's name, since being someone's client is itself confidential.
 * Stored in the platform database so the search spans chambers. Only chambers whose subscription is active are listed. */
import crypto from 'node:crypto';
import { secret } from './secrets.js';

const RESERVED = new Set(['admin', 'administrator', 'lawsap', 'support', 'help', 'api', 'www', 'mail', 'root', 'lawyers', 'lawyer', 'search', 'home', 'login',
  'register', 'account', 'about', 'terms', 'privacy', 'security', 'billing', 'official', 'staff', 'team', 'null', 'undefined']);
export const HANDLE_RE = /^[a-z0-9](?:[a-z0-9._]{1,28})[a-z0-9]$/;
const cleanHandle = (h) => String(h || '').trim().replace(/^@/, '').toLowerCase();
const s = (x, n) => String(x ?? '').trim().slice(0, n);
const list = (x, n = 12) => (Array.isArray(x) ? x : String(x || '').split(','))
  .map((v) => String(v).trim().replace(/\s+/g, ' ').slice(0, 60)).filter(Boolean).slice(0, n).join(', ');

export async function ensureDirectory(ppool) {
  await ppool.query(`CREATE TABLE IF NOT EXISTS profiles (
    id INT AUTO_INCREMENT PRIMARY KEY, tenant_id INT NOT NULL, user_id INT NOT NULL, handle VARCHAR(30) NOT NULL,
    name VARCHAR(120) NOT NULL, headline VARCHAR(160) DEFAULT NULL, bio TEXT, areas VARCHAR(800) DEFAULT NULL, city VARCHAR(80) DEFAULT NULL,
    state VARCHAR(80) DEFAULT NULL, courts VARCHAR(800) DEFAULT NULL, languages VARCHAR(300) DEFAULT NULL, since_year SMALLINT DEFAULT NULL,
    enrolment VARCHAR(80) DEFAULT NULL, bar VARCHAR(160) DEFAULT NULL, qualifications VARCHAR(300) DEFAULT NULL, firm VARCHAR(160) DEFAULT NULL,
    contact_email VARCHAR(190) DEFAULT NULL, contact_phone VARCHAR(30) DEFAULT NULL, address VARCHAR(300) DEFAULT NULL,
    published TINYINT NOT NULL DEFAULT 0, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_handle (handle), UNIQUE KEY uq_user (tenant_id, user_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await ppool.query(`CREATE TABLE IF NOT EXISTS reviews (
    id INT AUTO_INCREMENT PRIMARY KEY, tenant_id INT NOT NULL, lawyer_uid INT NOT NULL, client_uid INT NOT NULL,
    stars TINYINT NOT NULL, body TEXT, hidden TINYINT NOT NULL DEFAULT 0, edits INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_once (tenant_id, lawyer_uid, client_uid), INDEX ix_lawyer (tenant_id, lawyer_uid)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await ppool.query(`CREATE TABLE IF NOT EXISTS enquiries (
    id INT AUTO_INCREMENT PRIMARY KEY, tenant_id INT NOT NULL, lawyer_uid INT NOT NULL, name VARCHAR(120) NOT NULL, email VARCHAR(190) DEFAULT NULL,
    phone VARCHAR(30) DEFAULT NULL, city VARCHAR(80) DEFAULT NULL, message TEXT NOT NULL, ip VARCHAR(64) DEFAULT NULL, seen TINYINT NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX ix_lawyer (tenant_id, lawyer_uid)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  const [cols] = await ppool.query("SELECT COLUMN_NAME c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'profiles'");
  if (!cols.some((x) => x.c === 'photo')) await ppool.query('ALTER TABLE profiles ADD COLUMN photo MEDIUMBLOB DEFAULT NULL, ADD COLUMN photo_at TIMESTAMP NULL DEFAULT NULL');
}

function suggestHandle(name) {
  const base = String(name || '').toLowerCase().normalize('NFKD').replace(/\b(adv|advocate|mr|mrs|ms|dr|esq|kc|qc)\b\.?/g, ' ')
    .replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '').slice(0, 24);
  return base.length >= 3 ? base : `lawyer.${base || 'x'}`;
}

// everyday words -> the practice areas lawyers list
const SYN = {
  divorce: ['family', 'matrimonial'], custody: ['family', 'child'], maintenance: ['family'], alimony: ['family'], marriage: ['family', 'matrimonial'], dowry: ['family', 'criminal'],
  husband: ['family'], wife: ['family'], child: ['family'], adoption: ['family'], will: ['succession', 'probate', 'estate'], inheritance: ['succession', 'property', 'estate'],
  landlord: ['property', 'tenancy', 'rent'], tenant: ['property', 'tenancy', 'rent'], deposit: ['tenancy', 'property'], eviction: ['tenancy', 'property'], rent: ['tenancy', 'property'],
  land: ['property', 'revenue'], house: ['property'], flat: ['property', 'rera', 'consumer'], builder: ['rera', 'property', 'consumer'], plot: ['property'],
  cheque: ['cheque', 'criminal', 'banking'], bounce: ['cheque'], loan: ['banking', 'recovery'], bank: ['banking'], debt: ['recovery', 'insolvency', 'banking'],
  bail: ['criminal'], fir: ['criminal'], police: ['criminal'], arrest: ['criminal'], theft: ['criminal'], fraud: ['criminal', 'cyber'], cheat: ['criminal'], assault: ['criminal'],
  job: ['employment', 'labour'], fired: ['employment', 'labour'], salary: ['employment', 'labour'], boss: ['employment'], dismissal: ['employment', 'labour'], harassment: ['employment', 'criminal'],
  accident: ['accident', 'motor', 'injury'], injury: ['injury', 'accident'], insurance: ['insurance', 'consumer'], refund: ['consumer'], product: ['consumer'],
  company: ['corporate', 'company'], startup: ['corporate', 'company'], shares: ['corporate'], partner: ['partnership', 'corporate'], contract: ['contract', 'commercial'],
  business: ['commercial', 'corporate'], trademark: ['ip', 'trademark'], brand: ['ip', 'trademark'], copyright: ['ip', 'copyright'], patent: ['ip', 'patent'],
  tax: ['tax', 'gst'], gst: ['tax', 'gst'], visa: ['immigration'], immigration: ['immigration'], ngo: ['ngo', 'trust', 'society'], trust: ['trust'], society: ['society'],
  online: ['cyber'], hacked: ['cyber'], scam: ['cyber', 'criminal'],
};

export function mountDirectory(app, d) {
  const { ppool, pool, auth, wrap, bad, curTenant, REGION, limited, audit } = d;
  const LAWYERS = ['senior', 'partner', 'junior'];
  const ratingSortAllowed = REGION.id !== 'india';

  async function freeHandle(h, tenant, uid) {
    if (!HANDLE_RE.test(h) || RESERVED.has(h) || h.includes('..')) return false;
    const [[r]] = await ppool.query('SELECT tenant_id, user_id FROM profiles WHERE handle = ?', [h]);
    return !r || (r.tenant_id === tenant && r.user_id === uid);
  }
  async function stats(tenant, uids) {
    if (!uids.length) return {};
    const [rows] = await ppool.query(`SELECT lawyer_uid, COUNT(*) n, AVG(stars) avg FROM reviews WHERE tenant_id = ? AND hidden = 0 AND lawyer_uid IN (?) GROUP BY lawyer_uid`, [tenant, uids]);
    return Object.fromEntries(rows.map((r) => [r.lawyer_uid, { n: Number(r.n), avg: Math.round(Number(r.avg) * 10) / 10 }]));
  }

  /* ---------------- the lawyer's own profile ---------------- */
  app.get('/api/directory/me', auth(...LAWYERS), wrap(async (req, res) => {
    const u = req.user, tenant = curTenant();
    const [[p]] = await ppool.query('SELECT * FROM profiles WHERE tenant_id = ? AND user_id = ?', [tenant, u.id]);
    const [rv] = await ppool.query('SELECT stars, body, created_at, updated_at FROM reviews WHERE tenant_id = ? AND lawyer_uid = ? AND hidden = 0 ORDER BY updated_at DESC LIMIT 50', [tenant, u.id]);
    let suggest = null;
    if (!p) { suggest = suggestHandle(u.name); for (let i = 2; !(await freeHandle(suggest, tenant, u.id)) && i < 50; i += 1) suggest = `${suggestHandle(u.name).slice(0, 24)}${i}`; }
    const st = (await stats(tenant, [u.id]))[u.id] || { n: 0, avg: null };
    const [enq] = p ? await ppool.query('SELECT id, name, email, phone, city, message, seen, created_at FROM enquiries WHERE tenant_id = ? AND lawyer_uid = ? ORDER BY id DESC LIMIT 50', [tenant, u.id]) : [[]];
    if (p) { p.has_photo = Boolean(p.photo); delete p.photo; }
    res.json({ enquiries: enq, profile: p || null, suggest, defaults: { name: u.name, contact_email: u.email || '', contact_phone: u.phone || '' }, reviews: rv, stats: st, region: REGION.id });
  }));
  app.get('/api/directory/handle/:h', auth(...LAWYERS), wrap(async (req, res) => {
    const h = cleanHandle(req.params.h);
    res.json({ handle: h, valid: HANDLE_RE.test(h) && !RESERVED.has(h) && !h.includes('..'), free: await freeHandle(h, curTenant(), req.user.id) });
  }));
  app.put('/api/directory/me', auth(...LAWYERS), wrap(async (req, res) => {
    const u = req.user, tenant = curTenant(), b = req.body || {};
    if (limited(`dir:${tenant}:${u.id}`, 30, 60 * 60_000)) return bad(res, 'tooMany', 429);
    const handle = cleanHandle(b.handle);
    if (!HANDLE_RE.test(handle) || RESERVED.has(handle) || handle.includes('..')) return bad(res, 'handleInvalid');
    if (!(await freeHandle(handle, tenant, u.id))) return bad(res, 'handleTaken', 409);
    const name = s(b.name, 120) || u.name;
    const year = Number(b.since_year);
    const email = s(b.contact_email, 190);
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return bad(res, 'badEmail');
    const v = { handle, name, headline: s(b.headline, 160) || null, bio: s(b.bio, 3000) || null, areas: list(b.areas) || null, city: s(b.city, 80) || null,
      state: s(b.state, 80) || null, courts: list(b.courts) || null, languages: list(b.languages, 8) || null,
      since_year: year >= 1950 && year <= new Date().getFullYear() ? year : null, enrolment: s(b.enrolment, 80) || null, bar: s(b.bar, 160) || null,
      qualifications: s(b.qualifications, 300) || null, firm: s(b.firm, 160) || null, contact_email: email || null, contact_phone: s(b.contact_phone, 30) || null,
      address: s(b.address, 300) || null, published: b.published ? 1 : 0 };
    if (v.published && !(v.areas && v.city)) return bad(res, 'profileIncomplete');
    const cols = Object.keys(v);
    await ppool.query(`INSERT INTO profiles (tenant_id, user_id, ${cols.join(', ')}) VALUES (?, ?, ${cols.map(() => '?').join(', ')})
      ON DUPLICATE KEY UPDATE ${cols.map((c) => `${c} = VALUES(${c})`).join(', ')}`, [tenant, u.id, ...cols.map((c) => v[c])]);
    await audit(u.id, v.published ? 'profile.publish' : 'profile.save', `@${handle}`);
    res.json({ ok: true, handle, published: Boolean(v.published) });
  }));

  app.put('/api/directory/photo', auth(...LAWYERS), wrap(async (req, res) => {
    const m = String(req.body?.data || '').match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
    const buf = m ? Buffer.from(m[1], 'base64') : null;
    if (req.body?.data !== null && (!buf || buf.length > 250_000 || buf[0] !== 0xff || buf[1] !== 0xd8)) return bad(res, 'photoBad');
    const [r] = await ppool.query('UPDATE profiles SET photo = ?, photo_at = NOW() WHERE tenant_id = ? AND user_id = ?', [buf, curTenant(), req.user.id]);
    if (!r.affectedRows) return bad(res, 'profileFirst');
    res.json({ ok: true });
  }));
  app.post('/api/directory/enquiries/seen', auth(...LAWYERS), wrap(async (req, res) => {
    await ppool.query('UPDATE enquiries SET seen = 1 WHERE tenant_id = ? AND lawyer_uid = ?', [curTenant(), req.user.id]);
    res.json({ ok: true });
  }));

  /* ---------------- reviews by the chamber's own clients ---------------- */
  // the lawyers this client may review: those handling one of the client's cases in this chamber
  async function myLawyers(u) {
    const [rows] = await pool.query(`SELECT DISTINCT l.id, l.name FROM cases c JOIN users l ON l.id = c.lawyer_id
      WHERE c.client_id = ? AND l.role IN ('senior','partner','junior') ORDER BY l.name`, [u.id]);
    return rows;
  }
  app.get('/api/reviews/mine', auth('client'), wrap(async (req, res) => {
    const tenant = curTenant(), ls = await myLawyers(req.user);
    const ids = ls.map((l) => l.id);
    const [mine] = ids.length ? await ppool.query('SELECT lawyer_uid, stars, body, created_at, updated_at FROM reviews WHERE tenant_id = ? AND client_uid = ? AND lawyer_uid IN (?)', [tenant, req.user.id, ids]) : [[]];
    const [pr] = ids.length ? await ppool.query('SELECT user_id, handle, published FROM profiles WHERE tenant_id = ? AND user_id IN (?)', [tenant, ids]) : [[]];
    const R = Object.fromEntries(mine.map((r) => [r.lawyer_uid, r])), P = Object.fromEntries(pr.map((p) => [p.user_id, p]));
    res.json({ lawyers: ls.map((l) => ({ id: l.id, name: l.name, handle: P[l.id] && P[l.id].published ? P[l.id].handle : null, review: R[l.id] || null })) });
  }));
  app.put('/api/reviews/:lawyer', auth('client'), wrap(async (req, res) => {
    const u = req.user, tenant = curTenant(), lid = Number(req.params.lawyer), b = req.body || {};
    if (limited(`rev:${tenant}:${u.id}`, 20, 60 * 60_000)) return bad(res, 'tooMany', 429);
    if (!(await myLawyers(u)).some((l) => l.id === lid)) return bad(res, 'reviewNotAllowed', 403);
    const stars = Number(b.stars);
    if (!(Number.isInteger(stars) && stars >= 1 && stars <= 5)) return bad(res, 'missingFields');
    const body = s(b.body, 1500) || null;
    // one review per client per lawyer, for life: a second one edits the first
    await ppool.query(`INSERT INTO reviews (tenant_id, lawyer_uid, client_uid, stars, body) VALUES (?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE stars = VALUES(stars), body = VALUES(body), edits = edits + 1`, [tenant, lid, u.id, stars, body]);
    await audit(u.id, 'review.save', `lawyer ${lid}: ${stars}`);
    res.json({ ok: true });
  }));

  /* ---------------- public: search and profile ---------------- */
  const PUBLIC_COLS = 'p.tenant_id, p.user_id, p.handle, p.name, p.headline, p.areas, p.city, p.state, p.courts, p.languages, p.since_year, p.firm';
  const LIVE = "p.published = 1 AND a.status = 'active' AND (a.paid_until IS NULL OR a.paid_until >= CURDATE())";
  const day = () => new Date().toISOString().slice(0, 10);
  const tie = (h) => crypto.createHash('sha256').update(`${day()}:${h}`).digest().readUInt32BE(0);
  const words = (x) => String(x || '').toLowerCase().split(/[^a-z0-9ऀ-ॿ]+/).filter((w) => w.length > 1);

  app.get('/api/public/lawyers', wrap(async (req, res) => {
    if (limited(`pub:${req.ip}`, 120, 60_000)) return bad(res, 'tooMany', 429);
    res.json(await find(req.query));
  }));
  async function find(query) {
    const q = s(query.q, 100), area = s(query.area, 60), city = s(query.city, 60), court = s(query.court, 80), lang = s(query.lang, 30);
    const where = [LIVE], args = [];
    const like = (col, v) => { where.push(`${col} LIKE ?`); args.push(`%${v.replace(/[%_]/g, '')}%`); };
    if (area) like('p.areas', area);
    if (city) { where.push('(p.city LIKE ? OR p.state LIKE ?)'); args.push(`%${city.replace(/[%_]/g, '')}%`, `%${city.replace(/[%_]/g, '')}%`); }
    if (court) like('p.courts', court);
    if (lang) like('p.languages', lang);
    const years = Number(query.years);
    if (years > 0) { where.push('p.since_year IS NOT NULL AND p.since_year <= ?'); args.push(new Date().getFullYear() - years); }
    const [rows] = await ppool.query(`SELECT ${PUBLIC_COLS}, p.bio, p.enrolment IS NOT NULL AND p.enrolment <> '' enrolled, p.photo IS NOT NULL has_photo FROM profiles p JOIN accounts a ON a.tenant_id = p.tenant_id WHERE ${where.join(' AND ')} LIMIT 2000`, args);
    const qw = [...new Set(words(q).flatMap((w) => [w, ...(SYN[w] || [])]))];
    const scored = rows.map((r) => {
      let score = 0;
      for (const w of qw) {
        if (words(r.areas).includes(w)) score += 5;
        if (words(r.headline).includes(w)) score += 3;
        if (words(r.courts).includes(w)) score += 3;
        if (words(`${r.city} ${r.state}`).includes(w)) score += 3;
        if (words(r.languages).includes(w)) score += 2;
        if (words(r.name).includes(w) || r.handle.includes(w)) score += 2;
        if (words(r.bio).includes(w)) score += 1;
      }
      return { r, score };
    }).filter((x) => !qw.length || x.score > 0);
    // review counts for every chamber in the result
    const byT = new Map();
    for (const { r } of scored) { if (!byT.has(r.tenant_id)) byT.set(r.tenant_id, []); byT.get(r.tenant_id).push(r.user_id); }
    const ST = {};
    for (const [t, uids] of byT) { const st = await stats(t, uids); for (const [k, v] of Object.entries(st)) ST[`${t}:${k}`] = v; }
    const facet = (key) => { const m = new Map(); for (const { r } of scored) for (const v of String(r[key] || '').split(',').map((x) => x.trim()).filter(Boolean)) { const k = v.toLowerCase(); const e = m.get(k) || { v, n: 0 }; e.n += 1; m.set(k, e); } return [...m.values()].sort((a, b) => b.n - a.n).slice(0, 12); };
    const facets = { areas: facet('areas'), cities: facet('city'), languages: facet('languages'), courts: facet('courts') };
    const sort = ratingSortAllowed && query.sort === 'rating' ? 'rating' : 'relevance';
    scored.sort((a, b) => {
      if (sort === 'rating') {
        const ra = ST[`${a.r.tenant_id}:${a.r.user_id}`], rb = ST[`${b.r.tenant_id}:${b.r.user_id}`];
        const d = (rb ? rb.avg : 0) - (ra ? ra.avg : 0);
        if (d) return d;
      }
      return (b.score - a.score) || (tie(a.r.handle) - tie(b.r.handle));
    });
    const page = Math.max(0, Number(query.page) || 0);
    return ({ facets, total: scored.length, sort, sorts: ratingSortAllowed ? ['relevance', 'rating'] : ['relevance'],
      lawyers: scored.slice(page * 20, page * 20 + 20).map(({ r }) => {
        const { tenant_id: t, user_id: uid, bio, ...pub } = r;
        return { ...pub, enrolled: Boolean(pub.enrolled), has_photo: Boolean(pub.has_photo), reviews: ST[`${t}:${uid}`] || { n: 0, avg: null } };
      }) });
  }

  /* ---------------- the Find-a-lawyer assistant (Qwen) ----------------
   * Talks with a visitor, works out the practice area and place, then shows the lawyers whose profiles match (in search
   * order, never "the best"), and helps write the enquiry. It gives general orientation only, never legal advice. */
  // Default: the Qwen already running on this server under Ollama (shared with the Creative4AI chatbot). No key, no cost.
  // QWEN_BASE / QWEN_MODEL (and the QWEN_API_KEY secret) point it at a hosted Qwen instead.
  const QBASE = (process.env.QWEN_BASE || 'http://127.0.0.1:11434/v1').replace(/\/$/, '');
  const QMODEL = process.env.QWEN_MODEL || 'qwen2.5:0.5b';
  const QLOCAL = /127\.0\.0\.1|localhost/.test(QBASE);
  const KEEP_ALIVE = process.env.QWEN_KEEP_ALIVE || '90s'; // unload soon after: the server's memory is shared
  const assistantOn = () => QLOCAL || Boolean(secret('QWEN_API_KEY'));
  const COUNTRY = { india: 'India', us: 'the United States', uk: 'the United Kingdom' }[REGION.id] || 'India';
  const EMERG = REGION.id === 'india' ? 'call 112 (women helpline 181); free legal aid: NALSA helpline 15100' : REGION.id === 'uk' ? 'call 999' : 'call 911';
  // a small model: short, plain instructions; the matching itself is done in code
  const GUIDE = `You are LawSap Guide, a friendly helper on a "find a lawyer" website in ${COUNTRY}.
Reply in 2 or 3 short sentences, in the same language as the person.
Say what kind of lawyer usually handles their problem and which papers to keep ready.
Do not give legal advice. Do not mention phone numbers. Do not say any lawyer is best, top or recommended.`;
  const DANGER = /\b(danger|threat|beat|beating|hit me|attack|kill|suicide|abuse|violence|unsafe|kidnap|rape)\b/i;
  const BAD = /\b(best|top[- ]rated|number one|no\.? ?1|leading|recommend(ed)?|guarantee[sd]?|will win)\b/i;
  const LABEL = [[/divorce|marriage|custody|maintenance|alimony|family|matrimonial|domestic/i, 'a family lawyer'], [/cheque|bounce/i, 'a lawyer who handles cheque bounce cases'],
    [/bail|fir|police|arrest|theft|assault|criminal|cheat|fraud/i, 'a criminal lawyer'], [/landlord|tenant|rent|evict|deposit/i, 'a property and tenancy lawyer'],
    [/property|land|plot|house|flat|partition|title|registry/i, 'a property lawyer'], [/builder|rera/i, 'a real estate (RERA) lawyer'], [/consumer|refund|defect|product|insurance/i, 'a consumer lawyer'],
    [/job|salary|fired|dismiss|employ|labou?r|gratuity|harass/i, 'an employment lawyer'], [/company|startup|business|contract|partner|shares/i, 'a business lawyer'],
    [/trademark|copyright|patent|brand/i, 'an intellectual property lawyer'], [/tax|gst/i, 'a tax lawyer'], [/will|inherit|succession|probate|estate/i, 'a wills and succession lawyer'],
    [/visa|immigration|green card/i, 'an immigration lawyer'], [/accident|injury/i, 'an accident claims lawyer'], [/online|cyber|hack|scam/i, 'a cyber crime lawyer']];
  async function knownPlaces() {
    const [rows] = await ppool.query(`SELECT DISTINCT p.city, p.state FROM profiles p JOIN accounts a ON a.tenant_id = p.tenant_id WHERE ${LIVE}`);
    return [...new Set(rows.flatMap((r) => [r.city, r.state]).filter(Boolean))];
  }
  async function qwen(msgs) {
    const key = secret('QWEN_API_KEY') || 'ollama';
    const sys = [{ role: 'system', content: GUIDE }, ...msgs];
    if (QLOCAL) { // Ollama's own endpoint honours keep_alive (its /v1 endpoint ignores it)
      const r = await fetch(`${QBASE.replace(/\/v1$/, '')}/api/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: QMODEL, messages: sys, stream: false, keep_alive: KEEP_ALIVE, options: { temperature: 0.3, num_predict: 200 } }), signal: AbortSignal.timeout(45_000) });
      if (!r.ok) throw new Error(`ollama ${r.status}`);
      return String((await r.json()).message?.content || '').trim();
    }
    const r = await fetch(`${QBASE}/chat/completions`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: QMODEL, messages: sys, temperature: 0.3, max_tokens: 300 }), signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw new Error(`qwen ${r.status}`);
    return String((await r.json()).choices?.[0]?.message?.content || '').trim();
  }
  app.get('/api/public/assistant', (req, res) => res.json({ on: assistantOn() }));
  app.post('/api/public/assistant', wrap(async (req, res) => {
    if (!assistantOn()) return bad(res, 'assistantOff', 503);
    if (limited(`asst:${req.ip}`, 40, 60 * 60_000) || limited('asst:all', 3000, 24 * 60 * 60_000)) return bad(res, 'tooMany', 429);
    const msgs = (Array.isArray(req.body?.messages) ? req.body.messages : []).slice(-8)
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant')).map((m) => ({ role: m.role, content: s(m.content, 1500) })).filter((m) => m.content);
    if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return bad(res, 'missingFields');
    const said = msgs.filter((m) => m.role === 'user').map((m) => m.content).join(' ');
    // what kind of matter, and where: worked out here, not by the model
    const kind = (LABEL.find(([re]) => re.test(said)) || [])[1] || null;
    const places = await knownPlaces();
    const low = said.toLowerCase();
    const city = places.filter((pl) => new RegExp(`\\b${pl.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(low)).sort((x, y) => y.length - x.length)[0] || '';
    let lawyers = [], search = null;
    if (kind) {
      search = { q: said.slice(0, 100), city };
      let r = await find({ q: said.slice(0, 300), city });
      if (!r.total && city) r = await find({ q: said.slice(0, 300) });
      lawyers = r.lawyers.slice(0, 4);
    }
    let reply = '';
    try { reply = (await qwen(msgs)).replace(/\*\*/g, '').slice(0, 700); } catch (e) { console.error('[assistant]', e.message); }
    if (!reply || BAD.test(reply)) {
      reply = kind ? `This is usually handled by ${kind}. Keep any papers you have ready (notices, agreements, receipts, orders) to show them.` : 'Tell me a little more: what happened, and in which city?';
    }
    reply = reply.replace(/[^.!?\n]*\b(112|181|15100|999|911|helpline)\b[^.!?\n]*[.!?]?/gi, '').trim() || reply;
    if (DANGER.test(said)) reply = `If you are in danger right now, ${EMERG}.\n\n${reply}`;
    if (kind && !city) reply += places.length ? '\n\nWhich city are you in?' : '';
    if (kind && !lawyers.length) reply += '\n\nNo lawyer on LawSap matches this yet. Try the search above with fewer words.';
    const enquiry = kind ? `Hello, I am looking for help with this: ${said.slice(0, 400)}${city ? ` I am in ${city}.` : ''} Please let me know if you can take this up and how to proceed.` : null;
    res.json({ reply, search, enquiry, lawyers });
  }));

  app.get('/api/public/photo/:handle', wrap(async (req, res) => {
    const [[p]] = await ppool.query(`SELECT p.photo FROM profiles p JOIN accounts a ON a.tenant_id = p.tenant_id WHERE p.handle = ? AND ${LIVE}`, [cleanHandle(req.params.handle)]);
    if (!p || !p.photo) return res.status(404).end();
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' }).send(p.photo);
  }));
  app.post('/api/public/lawyers/:handle/enquiry', wrap(async (req, res) => {
    if (limited(`enq:${req.ip}`, 5, 60 * 60_000)) return bad(res, 'tooMany', 429);
    const b = req.body || {};
    if (b.website) return res.json({ ok: true }); // a field people never see: filled only by bots
    const [[p]] = await ppool.query(`SELECT p.tenant_id, p.user_id FROM profiles p JOIN accounts a ON a.tenant_id = p.tenant_id WHERE p.handle = ? AND ${LIVE}`, [cleanHandle(req.params.handle)]);
    if (!p) return bad(res, 'notFound', 404);
    const name = s(b.name, 120), email = s(b.email, 190), phone = s(b.phone, 30), message = s(b.message, 3000);
    if (!name || message.length < 10 || (!email && !phone)) return bad(res, 'missingFields');
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return bad(res, 'badEmail');
    if (!b.consent) return bad(res, 'missingFields');
    await ppool.query('INSERT INTO enquiries (tenant_id, lawyer_uid, name, email, phone, city, message, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [p.tenant_id, p.user_id, name, email || null, phone || null, s(b.city, 80) || null, message, String(req.ip || '').slice(0, 64)]);
    res.json({ ok: true });
  }));

  app.get('/api/public/lawyers/:handle', wrap(async (req, res) => {
    if (limited(`pub:${req.ip}`, 120, 60_000)) return bad(res, 'tooMany', 429);
    const h = cleanHandle(req.params.handle);
    const [[p]] = await ppool.query(`SELECT p.*, a.chamber FROM profiles p JOIN accounts a ON a.tenant_id = p.tenant_id WHERE p.handle = ? AND ${LIVE}`, [h]);
    if (!p) return bad(res, 'notFound', 404);
    const [rv] = await ppool.query('SELECT stars, body, created_at, updated_at, edits FROM reviews WHERE tenant_id = ? AND lawyer_uid = ? AND hidden = 0 ORDER BY updated_at DESC LIMIT 100', [p.tenant_id, p.user_id]);
    const st = (await stats(p.tenant_id, [p.user_id]))[p.user_id] || { n: 0, avg: null };
    const dist = [5, 4, 3, 2, 1].map((n) => ({ stars: n, n: rv.filter((r) => r.stars === n).length }));
    const { tenant_id: t, user_id: uid, published, created_at: c, photo, id, ...pub } = p;
    pub.has_photo = Boolean(photo);
    res.json({ profile: { ...pub, firm: p.firm || p.chamber, chamber: undefined }, reviews: rv.map((r) => ({ ...r, edited: r.edits > 0, edits: undefined })), stats: st, dist, region: REGION.id });
  }));
}
