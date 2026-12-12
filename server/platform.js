/**
 * The production platform (PLATFORM=on): registration, subscription and payment, the sign-in directory,
 * chamber provisioning, export and permanent deletion. Each paying chamber gets its own database
 * (see db.js) and its own uploads folder.
 *
 * Nobody uses the application without a paid month: a registration waits for its first payment, the payment
 * is checked by a platform administrator (UPI / bank transfer reference), and only then is the chamber's
 * database created. When the paid period ends (after a short grace period) the chamber can still sign in,
 * export everything and delete its data, and nothing else, until it renews.
 *
 * Platform tables live in their own database (PLATFORM_DB, default ld_platform).
 */
import { REGION, REGISTRATION_OPEN, regionInfo } from './region.js';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import mysql from 'mysql2/promise';
import QRCode from 'qrcode';
import express from 'express';
import { tenantCtx, tenantPool, tenantDb, closeTenantPool, inTenant, ensureSchema, ALL_TABLES, setSetting } from './db.js';
import { docInfo } from './legal.js';
import { ensureSecrets, secret, listSecrets, validate as validSecret, saveSecret, clearSecret, isSecretName } from './secrets.js';
import { writeZip } from './spot.js';
import { hashPassword, verifyPassword, signSession, readSession, parseCookies, str, todayIST, addDays } from './util.js';

const PDB = process.env.PLATFORM_DB || 'ld_platform';
const T = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
export const ppool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost', port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER, password: process.env.DB_PASS,
  database: PDB, waitForConnections: true, connectionLimit: 4, dateStrings: true, charset: 'utf8mb4',
});

// what a registering advocate accepts, in this order (all fingerprinted at the moment of acceptance)
export const REG_DOCS = ['terms', 'dpa-india', 'privacy', 'subprocessors'];
export const PLANS_SOLD = ['pro', 'pro2', 'pro3'];
const GRACE_DAYS = Number(process.env.GRACE_DAYS || 3);
const ACCT = 'ld_acct', TEN = 'ld_t';
// prices and tax wording start from the country's defaults; the administrator changes them in /admin
const REGION_DEFAULTS = {
  india: { price_pro: '999', price_pro2: '1499', price_pro3: '2499', currency: 'INR', gst_note: 'Prices are per chamber per month, in rupees, exclusive of GST.' },
  us: { price_pro: '29', price_pro2: '49', price_pro3: '79', currency: 'USD', gst_note: 'Prices are per firm per month, in US dollars. Sales tax is added where it applies.' },
  uk: { price_pro: '25', price_pro2: '39', price_pro3: '65', currency: 'GBP', gst_note: 'Prices are per firm per month, in pounds sterling, exclusive of VAT.' },
};
const DEFAULTS = {
  ...REGION_DEFAULTS[REGION.id],
  upi_vpa: '', upi_name: '', bank_details: '', support_email: '', demo_url: 'https://law.creative4ai.com',
};

const TABLES = [
  `CREATE TABLE IF NOT EXISTS accounts (
    id INT AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(190) NOT NULL, name VARCHAR(120) NOT NULL, phone VARCHAR(20) DEFAULT NULL, password_hash VARCHAR(200) NOT NULL,
    chamber VARCHAR(160) NOT NULL, city VARCHAR(80) DEFAULT NULL, state VARCHAR(80) DEFAULT NULL,
    enrolment VARCHAR(60) DEFAULT NULL, bar_council VARCHAR(120) DEFAULT NULL,
    plan VARCHAR(10) NOT NULL DEFAULT 'pro',
    status VARCHAR(12) NOT NULL DEFAULT 'pending',
    is_admin TINYINT NOT NULL DEFAULT 0,
    tenant_id INT DEFAULT NULL,
    paid_until DATE DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, activated_at TIMESTAMP NULL DEFAULT NULL, deleted_at TIMESTAMP NULL DEFAULT NULL,
    UNIQUE KEY uq_email (email)
  ) ${T}`,
  // one row per chamber database
  `CREATE TABLE IF NOT EXISTS tenants (
    id INT AUTO_INCREMENT PRIMARY KEY, account_id INT NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, dropped_at TIMESTAMP NULL DEFAULT NULL
  ) ${T}`,
  // who signs in where: every chamber member's email, unique across the platform
  `CREATE TABLE IF NOT EXISTS logins (email VARCHAR(190) NOT NULL PRIMARY KEY, tenant_id INT NOT NULL) ${T}`,
  `CREATE TABLE IF NOT EXISTS payments (
    id INT AUTO_INCREMENT PRIMARY KEY, account_id INT NOT NULL, plan VARCHAR(10) NOT NULL, months INT NOT NULL DEFAULT 1,
    amount BIGINT NOT NULL, method VARCHAR(12) NOT NULL, reference VARCHAR(120) NOT NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'submitted', note VARCHAR(300) DEFAULT NULL,
    period_from DATE DEFAULT NULL, period_to DATE DEFAULT NULL,
    payer_name VARCHAR(120) DEFAULT NULL, payer_email VARCHAR(190) DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, decided_at TIMESTAMP NULL DEFAULT NULL, decided_by INT DEFAULT NULL,
    UNIQUE KEY uq_ref (method, reference)
  ) ${T}`,
  // proof of the contract: who accepted which exact text, when and from where (kept after deletion, see Terms s.17)
  `CREATE TABLE IF NOT EXISTS acceptances (
    id INT AUTO_INCREMENT PRIMARY KEY, account_id INT NOT NULL, email VARCHAR(190) NOT NULL, name VARCHAR(120) NOT NULL,
    doc VARCHAR(30) NOT NULL, version VARCHAR(40) NOT NULL, sha256 CHAR(64) NOT NULL, declarations TEXT DEFAULT NULL,
    ip VARCHAR(64) DEFAULT NULL, user_agent VARCHAR(300) DEFAULT NULL, accepted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ${T}`,
  `CREATE TABLE IF NOT EXISTS deletions (
    id INT AUTO_INCREMENT PRIMARY KEY, account_id INT NOT NULL, chamber VARCHAR(160) NOT NULL, tenant_id INT DEFAULT NULL,
    requested_by VARCHAR(190) NOT NULL, ip VARCHAR(64) DEFAULT NULL, tables_dropped INT DEFAULT NULL, files_removed INT DEFAULT NULL,
    done_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ${T}`,
  `CREATE TABLE IF NOT EXISTS psettings (k VARCHAR(40) PRIMARY KEY, v TEXT) ${T}`,
  `CREATE TABLE IF NOT EXISTS plog (
    id INT AUTO_INCREMENT PRIMARY KEY, account_id INT DEFAULT NULL, action VARCHAR(40) NOT NULL, detail VARCHAR(300) DEFAULT NULL,
    ip VARCHAR(64) DEFAULT NULL, at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ${T}`,
  // who heads the chamber: an advocate, a legal consultant, or a manager acting for the chamber or firm
  // each chamber's own email address on this portal's domain (local part only, e.g. sharma-associates)
  "ALTER TABLE tenants ADD COLUMN IF NOT EXISTS mail_local VARCHAR(60) DEFAULT NULL",
  "ALTER TABLE tenants ADD UNIQUE INDEX IF NOT EXISTS uq_mail_local (mail_local)",
  "ALTER TABLE accounts ADD COLUMN IF NOT EXISTS head_type VARCHAR(12) NOT NULL DEFAULT 'advocate'",
  // every AI call of every chamber: who, which case, which model, tokens and what it cost LawSap (source 'included')
  // or nothing (source 'own': the chamber's own key, recorded for the chamber's own report)
  `CREATE TABLE IF NOT EXISTS ai_spend (
    id INT AUTO_INCREMENT PRIMARY KEY, tenant_id INT NOT NULL, user_id INT NOT NULL, user_name VARCHAR(120) DEFAULT NULL, case_id INT DEFAULT NULL,
    kind VARCHAR(12) NOT NULL, source VARCHAR(10) NOT NULL, model VARCHAR(120) NOT NULL,
    tokens_in INT NOT NULL DEFAULT 0, tokens_out INT NOT NULL DEFAULT 0, cost_micro BIGINT NOT NULL DEFAULT 0,
    month CHAR(7) NOT NULL, day DATE NOT NULL, at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX ix_tm (tenant_id, month), INDEX ix_month (month)
  ) ${T}`,
];

/* ------------------------------------------------------------ AI usage --- */
export async function recordAiSpend(x) {
  const day = todayIST();
  await ppool.query(`INSERT INTO ai_spend (tenant_id, user_id, user_name, case_id, kind, source, model, tokens_in, tokens_out, cost_micro, month, day)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [x.tenant, x.user_id, x.user_name || null, x.case_id || null, x.kind, x.source, String(x.model).slice(0, 120),
    x.input || 0, x.output || 0, x.cost || 0, day.slice(0, 7), day]);
}
/** included tokens used this month by the chamber, and today by this person */
export async function aiIncludedUsed(tenant, userId) {
  const day = todayIST();
  const [[r]] = await ppool.query(`SELECT COALESCE(SUM(tokens_in + tokens_out), 0) month_used,
    COALESCE(SUM(CASE WHEN user_id = ? AND day = ? THEN tokens_in + tokens_out END), 0) day_used
    FROM ai_spend WHERE tenant_id = ? AND month = ? AND source = 'included'`, [userId, day, tenant, day.slice(0, 7)]);
  return { month: Number(r.month_used), day: Number(r.day_used) };
}
/** the chamber's own report: this month, by person and by source */
export async function aiReport(tenant) {
  const month = todayIST().slice(0, 7);
  const [people] = await ppool.query(`SELECT user_id, MAX(user_name) name, source, COUNT(*) uses, SUM(tokens_in + tokens_out) tokens
    FROM ai_spend WHERE tenant_id = ? AND month = ? GROUP BY user_id, source ORDER BY tokens DESC`, [tenant, month]);
  const [recent] = await ppool.query(`SELECT user_id, user_name, case_id, kind, source, model, tokens_in, tokens_out, at FROM ai_spend
    WHERE tenant_id = ? ORDER BY id DESC LIMIT 30`, [tenant]);
  return { month, people, recent };
}
// the head of chamber need not be an advocate; only an advocate gives an enrolment number and Bar Council
export const HEAD_TYPES = ['advocate', 'consultant', 'manager'];
const HEAD_TITLE = { advocate: 'Head of chamber', consultant: 'Head of chamber (legal consultant)', manager: 'Chamber manager' };

export async function ensurePlatform() {
  for (const sql of TABLES) await ppool.query(sql);
  await ensureSecrets(ppool);
}

/* ---------------------------------------------------------- chamber email addresses --- */
// Each chamber sends from <name>@<MAIL_DOMAIN> (lawsap.in, lawsap.com or lawsap.online). The portal writes the list of
// addresses and where mail to them goes (the head of chamber) to <state dir>/mail-aliases; the root job
// lawsap-mail-sync loads it into the mail server. The portal itself never touches the mail server.
const MAIL_DOMAIN = process.env.MAIL_DOMAIN || '';
const RESERVED = new Set(['mailer', 'postmaster', 'admin', 'administrator', 'support', 'info', 'billing', 'noreply', 'no-reply', 'abuse', 'security', 'root', 'hostmaster', 'webmaster', 'lawsap', 'help', 'sales', 'legal']);
const slugify = (x) => String(x || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/g, '') || 'chamber';
async function freeLocal(name) {
  const base = slugify(name.replace(/\b(chambers?|advocates?|associates|law offices?|llp|ltd)\b/gi, '').trim() || name);
  for (let i = 1; i < 500; i += 1) {
    const cand = i === 1 ? base : `${base.slice(0, 26)}-${i}`;
    if (RESERVED.has(cand)) continue;
    const [[x]] = await ppool.query('SELECT id FROM tenants WHERE mail_local = ?', [cand]);
    if (!x) return cand;
  }
  return `chamber-${crypto.randomBytes(3).toString('hex')}`;
}
export const chamberEmail = (local) => (local && MAIL_DOMAIN ? `${local}@${MAIL_DOMAIN}` : null);
/** give every live chamber an address (new ones, and any made before addresses existed), and write the list */
export async function syncMailAliases(uploadBase) {
  if (!MAIL_DOMAIN || !uploadBase) return 0;
  const [rows] = await ppool.query(`SELECT t.id, t.mail_local, a.email, a.chamber FROM tenants t JOIN accounts a ON a.id = t.account_id
    WHERE t.dropped_at IS NULL AND a.status = 'active' ORDER BY t.id`);
  for (const r of rows) {
    if (!r.mail_local) { r.mail_local = await freeLocal(r.chamber); await ppool.query('UPDATE tenants SET mail_local = ? WHERE id = ?', [r.mail_local, r.id]); }
    await inTenant(r.id, () => setSetting('chamber_email', chamberEmail(r.mail_local))).catch(() => {});
  }
  const file = path.join(path.dirname(uploadBase), 'mail-aliases');
  const text = rows.filter((r) => /^[^\s@]+@[^\s@]+$/.test(r.email)).map((r) => `${r.mail_local}@${MAIL_DOMAIN}: ${r.email}`).join('\n');
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, text ? `${text}\n` : '');
  fs.renameSync(tmp, file);
  return rows.length;
}
export async function psettings() {
  const [rows] = await ppool.query('SELECT k, v FROM psettings');
  return { ...DEFAULTS, ...Object.fromEntries(rows.map((r) => [r.k, r.v])) };
}
const plog = (accountId, action, detail, ip) => ppool.query('INSERT INTO plog (account_id, action, detail, ip) VALUES (?, ?, ?, ?)',
  [accountId || null, action, detail ? String(detail).slice(0, 300) : null, ip ? String(ip).slice(0, 64) : null]).catch(() => {});

export const tenantUploads = (base, id) => path.join(base, `t${Number(id)}`);
const goodEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const rupeesToPaise = (v) => { const n = Math.round(Number(String(v).replace(/[^\d.]/g, '')) * 100); return Number.isFinite(n) && n > 0 ? n : 0; };

/** The chamber's subscription, for the gate and the banner. */
export async function subscription(tenantId) {
  const [[a]] = await ppool.query("SELECT id, plan, status, paid_until, chamber FROM accounts WHERE tenant_id = ? AND status <> 'deleted'", [tenantId]);
  if (!a) return { ok: false, state: 'missing' };
  const today = todayIST();
  const left = a.paid_until ? Math.round((Date.parse(a.paid_until) - Date.parse(today)) / 86400000) : -999;
  const ok = a.status === 'active' && left >= -GRACE_DAYS;
  return { ok, state: !ok ? 'expired' : left < 0 ? 'grace' : left <= 5 ? 'ending' : 'active', paid_until: a.paid_until, days_left: left, grace_days: GRACE_DAYS, plan: a.plan, account_id: a.id };
}

/** Everything a chamber has, as one zip: every table as JSON, and every uploaded file. */
async function chamberZip(res, tenantId, uploadBase, chamber) {
  const entries = [];
  await inTenant(tenantId, async () => {
    const { pool } = tenantCtx.getStore();
    for (const t of ALL_TABLES) {
      const [rows] = await pool.query(`SELECT * FROM ${t}`);
      // passwords and sealed AI keys never leave the server, not even in the chamber's own export
      const clean = rows.map((r) => { const o = { ...r }; delete o.password_hash; delete o.key_sealed; return o; });
      entries.push({ name: `data/${t}.json`, data: Buffer.from(JSON.stringify(clean, null, 1)) });
    }
  });
  const dir = tenantUploads(uploadBase, tenantId);
  const walk = (d, rel = '') => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory()
    ? (e.name === 'tmp' ? [] : walk(path.join(d, e.name), `${rel}${e.name}/`)) : [{ name: `files/${rel}${e.name}`, data: () => fs.readFileSync(path.join(d, e.name)) }])) : []);
  entries.push(...walk(dir));
  entries.push({ name: 'README.txt', data: Buffer.from(`Export of ${chamber} from LawSap, ${new Date().toISOString()}.\n`
    + 'data/*.json: every table of the chamber (passwords and AI keys are not included).\nfiles/: every uploaded or generated file, in folders by case number.\n') });
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="lawyers-diary-export-${todayIST()}.zip"`);
  await writeZip(res, entries);
  res.end();
}

export function mountPlatform(app, d) {
  const { wrap, bad, UPLOAD_BASE, setSessionFor, limited, csrf } = d;
  const ttl = 12 * 3600;
  const setAcct = (res, id) => res.append('Set-Cookie', `${ACCT}=${signSession(id, ttl)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${ttl}`);
  const clearAcct = (res) => res.append('Set-Cookie', `${ACCT}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`);
  async function account(req) {
    const id = readSession(parseCookies(req.headers.cookie)[ACCT]);
    if (!id) return null;
    const [[a]] = await ppool.query("SELECT * FROM accounts WHERE id = ? AND status <> 'deleted'", [id]);
    return a || null;
  }
  const acctAuth = (admin = false) => wrap(async (req, res, next) => {
    const a = await account(req);
    if (!a) return bad(res, 'signin', 401);
    if (admin && !a.is_admin) return bad(res, 'forbidden', 403);
    if (req.method !== 'GET' && req.get('x-diary') !== '1') return bad(res, 'forbidden', 403);
    req.acct = a;
    next();
  });
  const pubAcct = (a) => ({ id: a.id, email: a.email, name: a.name, phone: a.phone, chamber: a.chamber, city: a.city, state: a.state,
    enrolment: a.enrolment, bar_council: a.bar_council, head_type: a.head_type, plan: a.plan, status: a.status, paid_until: a.paid_until, is_admin: Boolean(a.is_admin), active: Boolean(a.tenant_id) });
  const price = (s, plan) => Number(s[`price_${plan}`] || 0);

  // the public page: plans, prices, how to pay, the documents to accept
  app.get('/api/platform/info', wrap(async (req, res) => {
    const s = await psettings();
    res.json({ plans: PLANS_SOLD.map((p) => ({ id: p, price: price(s, p) })), currency: s.currency, gst_note: s.gst_note, demo_url: s.demo_url,
      support_email: s.support_email, docs: REG_DOCS.map((id) => docInfo(id)), grace_days: GRACE_DAYS, region: regionInfo() });
  }));

  // registration: an advocate (or firm) with a chamber; nothing is usable until the first month is paid
  app.post('/api/platform/register', csrf, wrap(async (req, res) => {
    if (!REGISTRATION_OPEN) return bad(res, 'registrationClosed', 403);
    if (limited(`reg:${req.ip}`, Number(process.env.REG_LIMIT) || 8, 60 * 60_000)) return bad(res, 'tooMany', 429);
    const b = req.body || {};
    const email = str(b.email, 190).toLowerCase(), name = str(b.name, 120), chamber = str(b.chamber, 160), password = String(b.password || '');
    const phone = String(b.phone || '').replace(/\D/g, '').slice(-10);
    const head = HEAD_TYPES.includes(b.head_type) ? b.head_type : 'advocate', adv = head === 'advocate';
    if (name.length < 2 || !goodEmail(email) || !chamber || (adv && (!str(b.enrolment, 60) || !str(b.bar_council, 120)))) return bad(res, 'missingFields');
    if (password.length < 10 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) return bad(res, 'weakPassword10');
    if (phone.length !== 10) return bad(res, 'badPhone');
    if (!PLANS_SOLD.includes(b.plan)) return bad(res, 'missingFields');
    // every declaration ticked, and the exact texts shown are the texts served now
    const decl = b.declarations || {};
    // "identity": the advocate's enrolment declaration, or the non-advocate's declaration that they will not hold anyone out as one
    if (!['identity', 'authority', 'terms', 'ratings', 'fiduciary', 'noguarantee'].every((k) => decl[k] === true)) return bad(res, 'legalConfirm');
    const docs = REG_DOCS.map(docInfo);
    if (docs.some((x) => (b.seen || {})[x.id] !== x.sha256)) return bad(res, 'legalChanged', 409);
    const [[dup]] = await ppool.query('SELECT (SELECT COUNT(*) FROM accounts WHERE email = ?) + (SELECT COUNT(*) FROM logins WHERE email = ?) n', [email, email]);
    if (Number(dup.n)) return bad(res, 'taken', 409);
    const [r] = await ppool.query(`INSERT INTO accounts (email, name, phone, password_hash, chamber, city, state, enrolment, bar_council, plan, head_type)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [email, name, phone, hashPassword(password), chamber, str(b.city, 80) || null, str(b.state, 80) || null,
      adv ? str(b.enrolment, 60) : null, adv ? str(b.bar_council, 120) : null, b.plan, head]);
    for (const x of docs) {
      await ppool.query('INSERT INTO acceptances (account_id, email, name, doc, version, sha256, declarations, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [r.insertId, email, name, x.id, x.version, x.sha256, JSON.stringify({ ...decl, head_type: head }), String(req.ip || '').slice(0, 64), String(req.get('user-agent') || '').slice(0, 300)]);
    }
    await plog(r.insertId, 'register', `${chamber} (${b.plan})`, req.ip);
    setAcct(res, r.insertId);
    res.json({ ok: true });
  }));

  app.post('/api/platform/login', csrf, wrap(async (req, res) => {
    if (limited(`plogin:${req.ip}`, 20, 10 * 60_000)) return bad(res, 'tooMany', 429);
    const email = str(req.body?.email, 190).toLowerCase();
    const [[a]] = await ppool.query("SELECT * FROM accounts WHERE email = ? AND status <> 'deleted'", [email]);
    if (!a || !verifyPassword(String(req.body?.password || ''), a.password_hash)) return bad(res, 'badLogin', 401);
    setAcct(res, a.id);
    await plog(a.id, 'login', null, req.ip);
    res.json({ ok: true });
  }));
  app.post('/api/platform/logout', csrf, (req, res) => { clearAcct(res); res.json({ ok: true }); });

  app.get('/api/platform/me', acctAuth(), wrap(async (req, res) => {
    const a = req.acct, s = await psettings();
    const [pays] = await ppool.query('SELECT id, plan, months, amount, method, reference, status, note, period_from, period_to, created_at FROM payments WHERE account_id = ? AND status NOT IN (\'checkout\', \'failed\') ORDER BY id DESC', [a.id]);
    res.json({ account: pubAcct(a), subscription: a.tenant_id ? await subscription(a.tenant_id) : null, payments: pays,
      pay: { card: stripeOn(), currency: REGION_DEFAULTS[REGION.id].currency, upi_vpa: REGION.id === 'india' ? s.upi_vpa : '', upi_name: s.upi_name, bank_details: s.bank_details, amount: price(s, a.plan), plans: PLANS_SOLD.map((p) => ({ id: p, price: price(s, p) })), gst_note: s.gst_note },
      support_email: s.support_email });
  }));

  // a UPI QR code for the amount due (any UPI app can scan it)
  app.get('/api/platform/upi', acctAuth(), wrap(async (req, res) => {
    const s = await psettings();
    const plan = PLANS_SOLD.includes(req.query.plan) ? req.query.plan : req.acct.plan;
    const months = Math.min(12, Math.max(1, Number(req.query.months) || 1));
    const amount = price(s, plan) * months;
    if (!s.upi_vpa) return res.json({ amount, qr: null, link: null });
    const link = `upi://pay?pa=${encodeURIComponent(s.upi_vpa)}&pn=${encodeURIComponent(s.upi_name || 'Creative4AI')}&am=${amount}.00&cu=INR&tn=${encodeURIComponent(`LawSap ${plan} A${req.acct.id}`)}`;
    res.json({ amount, link, qr: await QRCode.toDataURL(link, { margin: 1, width: 260 }) });
  }));

  // a payment made by UPI or bank transfer, with its reference (UTR); checked by an administrator
  app.post('/api/platform/payments', acctAuth(), wrap(async (req, res) => {
    const a = req.acct, b = req.body || {}, s = await psettings();
    if (limited(`pay:${a.id}`, 10, 60 * 60_000)) return bad(res, 'tooMany', 429);
    const plan = PLANS_SOLD.includes(b.plan) ? b.plan : a.plan;
    const months = Math.min(12, Math.max(1, Number(b.months) || 1));
    const reference = str(b.reference, 120).replace(/\s+/g, '');
    const method = ['upi', 'bank'].includes(b.method) ? b.method : 'upi';
    if (reference.length < 6) return bad(res, 'missingFields');
    const [[open]] = await ppool.query("SELECT id FROM payments WHERE account_id = ? AND status = 'submitted'", [a.id]);
    if (open) return bad(res, 'paymentPending', 409);
    try {
      await ppool.query('INSERT INTO payments (account_id, plan, months, amount, method, reference, payer_name, payer_email) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [a.id, plan, months, price(s, plan) * months * 100, method, reference, a.name, a.email]);
    } catch (e) { if (e.code === 'ER_DUP_ENTRY') return bad(res, 'refUsed', 409); throw e; }
    await plog(a.id, 'payment.submit', `${method} ${reference} ${plan} x${months}`, req.ip);
    res.json({ ok: true });
  }));

  // the chamber's complete export (also while the subscription has run out)
  app.get('/api/platform/export', acctAuth(), wrap(async (req, res) => {
    const a = req.acct;
    if (!a.tenant_id) return bad(res, 'notFound', 404);
    if (limited(`export:${a.id}`, 6, 60 * 60_000)) return bad(res, 'tooMany', 429);
    await plog(a.id, 'export', null, req.ip);
    await chamberZip(res, a.tenant_id, UPLOAD_BASE, a.chamber);
  }));

  /*
   * Permanent deletion, by the account holder: the chamber's database is dropped and its files removed, the sign-in
   * directory entries go, and the account keeps only what the law or the contract requires (Terms s.17): payment
   * records for tax law, and the record of what was accepted. Needs the password and the chamber's name typed out.
   */
  app.post('/api/platform/delete', acctAuth(), wrap(async (req, res) => {
    const a = req.acct, b = req.body || {};
    if (a.is_admin) return bad(res, 'forbidden', 403);
    if (!verifyPassword(String(b.password || ''), a.password_hash)) return bad(res, 'badPassword', 401);
    if (str(b.confirm, 200).trim().toLowerCase() !== a.chamber.trim().toLowerCase()) return bad(res, 'confirmName');
    let tables = 0, files = 0;
    if (a.tenant_id) {
      const id = a.tenant_id;
      await closeTenantPool(id);
      const [[{ n }]] = await ppool.query('SELECT COUNT(*) n FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?', [tenantDb(id)]);
      tables = Number(n);
      await ppool.query(`DROP DATABASE IF EXISTS \`${tenantDb(id)}\``);
      const dir = tenantUploads(UPLOAD_BASE, id);
      const count = (x) => (fs.existsSync(x) ? fs.readdirSync(x, { withFileTypes: true }).reduce((s, e) => s + (e.isDirectory() ? count(path.join(x, e.name)) : 1), 0) : 0);
      files = count(dir);
      fs.rmSync(dir, { recursive: true, force: true });
      await ppool.query('DELETE FROM logins WHERE tenant_id = ?', [id]);
      await ppool.query('UPDATE tenants SET dropped_at = NOW() WHERE id = ?', [id]);
    }
    await ppool.query('INSERT INTO deletions (account_id, chamber, tenant_id, requested_by, ip, tables_dropped, files_removed) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [a.id, a.chamber, a.tenant_id, a.email, String(req.ip || '').slice(0, 64), tables, files]);
    // the account itself: the sign-in is destroyed; the email stays only as the key of the retained payment and acceptance records
    await ppool.query(`UPDATE accounts SET status = 'deleted', deleted_at = NOW(), password_hash = '!', phone = NULL, city = NULL, state = NULL,
      tenant_id = NULL, email = CONCAT('deleted-', id, '-', email) WHERE id = ?`, [a.id]);
    await plog(a.id, 'delete', `${a.chamber}: ${tables} tables, ${files} files`, req.ip);
    await syncMailAliases(UPLOAD_BASE).catch((e) => console.warn('[diary] mail aliases:', e.message));
    clearAcct(res);
    res.append('Set-Cookie', 'ld_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0');
    res.append('Set-Cookie', `${TEN}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`);
    res.json({ ok: true, tables, files });
  }));

  /* ---------------------------------------------------------- administration --- */
  app.get('/api/platform/admin', acctAuth(true), wrap(async (req, res) => {
    const [accounts] = await ppool.query(`SELECT id, email, name, phone, chamber, city, state, enrolment, bar_council, head_type, plan, status, tenant_id, paid_until, created_at, activated_at
      FROM accounts WHERE is_admin = 0 ORDER BY status = 'deleted', created_at DESC LIMIT 1000`);
    const [payments] = await ppool.query(`SELECT p.*, a.chamber, a.email FROM payments p JOIN accounts a ON a.id = p.account_id ORDER BY p.status = 'submitted' DESC, p.id DESC LIMIT 1000`);
    res.json({ accounts, payments, settings: await psettings() });
  }));
  // what AI costs LawSap, against what chambers paid, month by month and chamber by chamber
  app.get('/api/platform/admin/ai', acctAuth(true), wrap(async (req, res) => {
    const month = /^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : todayIST().slice(0, 7);
    const [chambers] = await ppool.query(`SELECT s.tenant_id, a.chamber, a.plan, SUM(s.source = 'included') uses, SUM(s.source = 'own') own_uses,
      SUM(CASE WHEN s.source = 'included' THEN s.tokens_in + s.tokens_out ELSE 0 END) tokens, SUM(s.cost_micro) cost_micro
      FROM ai_spend s LEFT JOIN accounts a ON a.tenant_id = s.tenant_id WHERE s.month = ? GROUP BY s.tenant_id, a.chamber, a.plan ORDER BY cost_micro DESC`, [month]);
    const [months] = await ppool.query(`SELECT month, SUM(cost_micro) cost_micro, SUM(CASE WHEN source = 'included' THEN tokens_in + tokens_out ELSE 0 END) tokens
      FROM ai_spend GROUP BY month ORDER BY month DESC LIMIT 12`);
    const [revenue] = await ppool.query(`SELECT DATE_FORMAT(decided_at, '%Y-%m') month, SUM(amount) amount FROM payments WHERE status = 'verified' GROUP BY month ORDER BY month DESC LIMIT 12`);
    res.json({ month, chambers, months, revenue, allowance: Number(process.env.LAWSAP_AI_MONTH_TOKENS) || 500_000, keySet: Boolean(secret('LAWSAP_AI_KEY')),
      model: process.env.LAWSAP_AI_MODEL || 'claude-sonnet-5-5' });
  }));
  /* Secrets page: write-only. Every change needs the administrator's password again, and is recorded. */
  const pwFails = new Map(); // account id -> [times of wrong passwords]
  async function reauth(req, res) {
    const now = Date.now(), recent = (pwFails.get(req.acct.id) || []).filter((x) => now - x < 15 * 60_000);
    if (recent.length >= 5) { bad(res, 'tooMany', 429); return false; }
    const [[a]] = await ppool.query('SELECT password_hash FROM accounts WHERE id = ? AND is_admin = 1', [req.acct.id]);
    if (!a || !verifyPassword(String(req.body?.password || ''), a.password_hash)) {
      recent.push(now); pwFails.set(req.acct.id, recent);
      await plog(req.acct.id, 'admin.secret.badpw', null, req.ip);
      bad(res, 'badPassword', 401); return false;
    }
    pwFails.delete(req.acct.id);
    return true;
  }
  // does the key work? Asked of the service itself; the answer is shown, it does not block saving
  async function tryKey(name, v) {
    try {
      if (name === 'STRIPE_SECRET_KEY') {
        const r = await fetch(`${STRIPE_API}/v1/balance`, { headers: { Authorization: `Bearer ${v}` }, signal: AbortSignal.timeout(10_000) });
        return { ok: r.ok, mode: v.includes('_live_') ? 'live' : 'test' };
      }
      if (name === 'LAWSAP_AI_KEY') {
        const r = await fetch(`${(process.env.LAWSAP_AI_BASE || 'https://api.anthropic.com').replace(/\/v1\/?$/, '')}/v1/models`, { headers: { 'x-api-key': v, 'anthropic-version': '2023-06-01' }, signal: AbortSignal.timeout(10_000) });
        return { ok: r.ok };
      }
      if (name === 'QWEN_API_KEY') {
        const r = await fetch(`${(process.env.QWEN_BASE || 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1').replace(/\/$/, '')}/models`, { headers: { Authorization: `Bearer ${v}` }, signal: AbortSignal.timeout(10_000) });
        return { ok: r.ok };
      }
    } catch { return { ok: false }; }
    return null;
  }
  app.get('/api/platform/admin/secrets', acctAuth(true), wrap(async (req, res) => {
    const list = listSecrets();
    const ids = [...new Set(list.map((x) => x.updated_by).filter(Boolean))];
    const [who] = ids.length ? await ppool.query('SELECT id, name FROM accounts WHERE id IN (?)', [ids]) : [[]];
    const nm = Object.fromEntries(who.map((w) => [w.id, w.name]));
    const [log] = await ppool.query("SELECT l.action, l.detail, l.ip, l.at created_at, a.name FROM plog l LEFT JOIN accounts a ON a.id = l.account_id WHERE l.action LIKE 'admin.secret.%' ORDER BY l.id DESC LIMIT 20");
    res.json({ secrets: list.map((x) => ({ ...x, updated_by: nm[x.updated_by] || null })), webhook: process.env.APP_URL ? `${process.env.APP_URL}/api/platform/stripe/webhook` : null,
      stripe: stripeOn(), ai: Boolean(secret('LAWSAP_AI_KEY')), log });
  }));
  app.put('/api/platform/admin/secrets/:name', acctAuth(true), wrap(async (req, res) => {
    const name = String(req.params.name);
    if (!isSecretName(name)) return bad(res, 'notFound', 404);
    const err = validSecret(name, req.body?.value);
    if (err) return bad(res, err);
    if (!(await reauth(req, res))) return;
    const v = String(req.body.value).trim();
    const test = await tryKey(name, v);
    await saveSecret(name, v, req.acct.id);
    await plog(req.acct.id, 'admin.secret.set', `${name} …${v.slice(-4)}${test ? (test.ok ? ' (accepted by the service)' : ' (NOT accepted by the service)') : ''}`, req.ip);
    res.json({ ok: true, test });
  }));
  app.delete('/api/platform/admin/secrets/:name', acctAuth(true), wrap(async (req, res) => {
    const name = String(req.params.name);
    if (!isSecretName(name)) return bad(res, 'notFound', 404);
    if (!(await reauth(req, res))) return;
    await clearSecret(name);
    await plog(req.acct.id, 'admin.secret.clear', name, req.ip);
    res.json({ ok: true });
  }));
  app.put('/api/platform/admin/settings', acctAuth(true), wrap(async (req, res) => {
    for (const k of Object.keys(DEFAULTS)) {
      if (req.body?.[k] === undefined) continue;
      const v = str(req.body[k], 1000);
      if (k.startsWith('price_') && !(Number(v) > 0)) return bad(res, 'missingFields');
      await ppool.query('INSERT INTO psettings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [k, v]);
    }
    await plog(req.acct.id, 'admin.settings', null, req.ip);
    res.json({ ok: true, settings: await psettings() });
  }));
  // verify: the money has arrived. A first payment creates the chamber; a renewal extends it.
  app.post('/api/platform/admin/payments/:id(\\d+)', acctAuth(true), wrap(async (req, res) => {
    const decision = req.body?.decision;
    if (!['verify', 'reject'].includes(decision)) return bad(res, 'missingFields');
    const [[p]] = await ppool.query("SELECT * FROM payments WHERE id = ? AND status = 'submitted'", [Number(req.params.id)]);
    if (!p) return bad(res, 'notFound', 404);
    const [[a]] = await ppool.query("SELECT * FROM accounts WHERE id = ? AND status <> 'deleted'", [p.account_id]);
    if (!a) return bad(res, 'notFound', 404);
    if (decision === 'reject') {
      await ppool.query("UPDATE payments SET status = 'rejected', note = ?, decided_at = NOW(), decided_by = ? WHERE id = ?", [str(req.body?.note, 300) || null, req.acct.id, p.id]);
      await plog(req.acct.id, 'admin.reject', `payment ${p.id}`, req.ip);
      return res.json({ ok: true });
    }
    const r = await activate(p, a, req.acct.id);
    await plog(req.acct.id, 'admin.verify', `payment ${p.id}: ${a.chamber} until ${r.to}`, req.ip);
    res.json({ ok: true, paid_until: r.to, tenant_id: r.tenantId });
  }));
  // a payment that has arrived: the chamber is created (first payment) or extended, at once
  async function activate(p, a, decidedBy) {
    const today = todayIST();
    const from = a.paid_until && a.paid_until >= today ? addDays(a.paid_until, 1) : today;
    const to = (() => { const x = new Date(`${from}T00:00:00Z`); x.setUTCMonth(x.getUTCMonth() + p.months); x.setUTCDate(x.getUTCDate() - 1); return x.toISOString().slice(0, 10); })();
    let tenantId = a.tenant_id;
    if (!tenantId) tenantId = await provision(a, p.plan);
    else await inTenant(tenantId, () => setSetting('plan', p.plan));
    await ppool.query("UPDATE accounts SET status = 'active', plan = ?, paid_until = ?, tenant_id = ?, activated_at = COALESCE(activated_at, NOW()) WHERE id = ?", [p.plan, to, tenantId, a.id]);
    await ppool.query("UPDATE payments SET status = 'verified', period_from = ?, period_to = ?, decided_at = NOW(), decided_by = ? WHERE id = ?", [from, to, decidedBy, p.id]);
    await syncMailAliases(UPLOAD_BASE).catch((e) => console.warn('[diary] mail aliases:', e.message));
    return { to, tenantId };
  }

  /* ------------------------------------------------------------ Stripe (cards) --- */
  // Stripe's own checkout page takes the card; Stripe then tells us (signed webhook) and the chamber is active at once.
  // Keys from the administrator's Secrets page (or the env file): STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET. Without them, card payment is not offered.
  const stripeOn = () => Boolean(secret('STRIPE_SECRET_KEY') && secret('STRIPE_WEBHOOK_SECRET') && process.env.APP_URL);
  const STRIPE_API = process.env.STRIPE_API_BASE || 'https://api.stripe.com';
  async function stripe(path, form) {
    const body = new URLSearchParams();
    const add = (k, v) => { if (v && typeof v === 'object') for (const [kk, vv] of Object.entries(v)) add(`${k}[${kk}]`, vv); else if (v !== undefined && v !== null) body.append(k, String(v)); };
    for (const [k, v] of Object.entries(form)) add(k, v);
    const r = await fetch(`${STRIPE_API}${path}`, { method: 'POST', headers: { Authorization: `Bearer ${secret('STRIPE_SECRET_KEY')}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body, signal: AbortSignal.timeout(20_000) });
    const j = await r.json();
    if (!r.ok) { const e = new Error(j.error?.message || `Stripe ${r.status}`); e.status = r.status; throw e; }
    return j;
  }
  app.post('/api/platform/stripe/checkout', acctAuth(), wrap(async (req, res) => {
    if (!stripeOn()) return bad(res, 'cardsOff', 404);
    const a = req.acct, b = req.body || {}, s = await psettings();
    if (limited(`stripe:${a.id}`, 20, 60 * 60_000)) return bad(res, 'tooMany', 429);
    const plan = PLANS_SOLD.includes(b.plan) ? b.plan : a.plan;
    const months = [1, 3, 6, 12].includes(Number(b.months)) ? Number(b.months) : 1;
    const amount = price(s, plan) * months * 100;
    const [ins] = await ppool.query("INSERT INTO payments (account_id, plan, months, amount, method, reference, status, payer_name, payer_email) VALUES (?, ?, ?, ?, 'card', ?, 'checkout', ?, ?)",
      [a.id, plan, months, amount, `pending-${crypto.randomBytes(8).toString('hex')}`, a.name, a.email]);
    const base = String(process.env.APP_URL).replace(/\/+$/, '');
    let ses;
    try {
      ses = await stripe('/v1/checkout/sessions', {
        mode: 'payment', client_reference_id: ins.insertId, customer_email: a.email, success_url: `${base}/account?paid=1`, cancel_url: `${base}/account`,
        'line_items[0][quantity]': 1,
        'line_items[0][price_data][currency]': REGION_DEFAULTS[REGION.id].currency.toLowerCase(),
        'line_items[0][price_data][unit_amount]': amount,
        'line_items[0][price_data][product_data][name]': `LawSap ${plan === 'pro' ? 'Pro' : plan === 'pro2' ? 'Pro 2' : 'Pro 3'}, ${months} month${months > 1 ? 's' : ''}`,
        'line_items[0][price_data][product_data][description]': `${a.chamber}. ${s.gst_note || ''}`.slice(0, 300),
        metadata: { payment_id: ins.insertId, account_id: a.id, plan, months, portal: REGION.id },
        payment_intent_data: { metadata: { payment_id: ins.insertId, account_id: a.id } },
      });
    } catch (e) {
      await ppool.query("UPDATE payments SET status = 'failed', note = ? WHERE id = ?", [String(e.message).slice(0, 300), ins.insertId]);
      return bad(res, 'cardFailed', 502, e.message);
    }
    await ppool.query('UPDATE payments SET reference = ? WHERE id = ?', [ses.id, ins.insertId]);
    await plog(a.id, 'stripe.checkout', `${plan} x${months} ${ses.id}`, req.ip);
    res.json({ url: ses.url });
  }));
  // Stripe's webhook: the raw body is needed to check the signature (index.js leaves this path unparsed)
  app.post('/api/platform/stripe/webhook', express.raw({ type: '*/*', limit: '1mb' }), async (req, res) => {
    if (!stripeOn()) return res.status(404).end();
    const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
    const sig = Object.fromEntries(String(req.get('stripe-signature') || '').split(',').map((x) => x.split('=')).filter((x) => x.length === 2).map(([k, v]) => [k, v]));
    const v1s = String(req.get('stripe-signature') || '').split(',').filter((x) => x.startsWith('v1=')).map((x) => x.slice(3));
    const t = Number(sig.t);
    const want = crypto.createHmac('sha256', secret('STRIPE_WEBHOOK_SECRET')).update(`${t}.${raw}`).digest('hex');
    const good = t && Math.abs(Date.now() / 1000 - t) < 300 && v1s.some((v) => v.length === want.length && crypto.timingSafeEqual(Buffer.from(v), Buffer.from(want)));
    if (!good) return res.status(400).send('bad signature');
    let ev;
    try { ev = JSON.parse(raw); } catch { return res.status(400).end(); }
    try {
      if (['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(ev.type)) {
        const ses = ev.data.object;
        if (ses.payment_status === 'paid') {
          const [[p]] = await ppool.query("SELECT * FROM payments WHERE id = ? AND reference = ? AND method = 'card'", [Number(ses.client_reference_id), ses.id]);
          if (p && p.status === 'checkout' && Number(ses.amount_total) === Number(p.amount)) {
            const [lock] = await ppool.query("UPDATE payments SET status = 'submitted' WHERE id = ? AND status = 'checkout'", [p.id]);   // only once
            if (lock.affectedRows) {
              const [[a]] = await ppool.query("SELECT * FROM accounts WHERE id = ? AND status <> 'deleted'", [p.account_id]);
              if (a) {
                const r = await activate(p, a, null);
                await ppool.query('UPDATE payments SET note = ? WHERE id = ?', [`Stripe ${ses.payment_intent || ''}`.slice(0, 300), p.id]);
                await plog(a.id, 'stripe.paid', `payment ${p.id}: ${a.chamber} until ${r.to}`, null);
              }
            }
          } else if (p && p.status === 'checkout') {
            await ppool.query("UPDATE payments SET status = 'submitted', note = 'Card amount differs: check in Stripe' WHERE id = ?", [p.id]);
          }
        }
      } else if (ev.type === 'checkout.session.expired' || ev.type === 'checkout.session.async_payment_failed') {
        await ppool.query("UPDATE payments SET status = 'failed' WHERE reference = ? AND status = 'checkout'", [ev.data.object.id]);
      }
      res.json({ received: true });
    } catch (e) { console.error('[diary] stripe webhook:', e); res.status(500).end(); }
  });
  // an administrator may suspend an account (Terms s.15) and restore it
  app.post('/api/platform/admin/accounts/:id(\\d+)', acctAuth(true), wrap(async (req, res) => {
    const st = req.body?.status;
    if (!['active', 'suspended'].includes(st)) return bad(res, 'missingFields');
    const [r] = await ppool.query("UPDATE accounts SET status = ? WHERE id = ? AND is_admin = 0 AND tenant_id IS NOT NULL AND status IN ('active','suspended')", [st, Number(req.params.id)]);
    if (!r.affectedRows) return bad(res, 'notFound', 404);
    await syncMailAliases(UPLOAD_BASE).catch(() => {});
    await plog(req.acct.id, `admin.${st}`, `account ${req.params.id}`, req.ip);
    res.json({ ok: true });
  }));

  // the new chamber's own database, its schema, and its head of chamber (same email and password as the registration)
  async function provision(a, plan) {
    const [t] = await ppool.query('INSERT INTO tenants (account_id) VALUES (?)', [a.id]);
    const id = t.insertId;
    await ppool.query(`CREATE DATABASE IF NOT EXISTS \`${tenantDb(id)}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await inTenant(id, async () => {
      await ensureSchema();
      const { pool } = tenantCtx.getStore();
      await pool.query(`INSERT INTO users (role, name, title, email, phone, password_hash, color, lang, profile) VALUES ('senior', ?, ?, ?, ?, ?, '#14254a', 'en', ?)`,
        [a.name, HEAD_TITLE[a.head_type] || HEAD_TITLE.advocate, a.email, a.phone, a.password_hash, JSON.stringify({ enrolment: a.enrolment, head_type: a.head_type || 'advocate' })]);
      await setSetting('chamber_name', a.chamber);
      if (a.city) await setSetting('city', a.city);
      if (a.state) await setSetting('state', a.state);
      await setSetting('plan', plan);
      await setSetting('legal_region', REGION.id === 'uk' ? 'europe' : REGION.id);
      await setSetting('timezone', REGION.tz);
      const [acc] = await ppool.query('SELECT doc, version, sha256, ip, user_agent, accepted_at FROM acceptances WHERE account_id = ? ORDER BY id', [a.id]);
      for (const x of acc) {
        await pool.query('INSERT INTO legal_acceptances (user_id, region, doc, version, sha256, ip, user_agent, accepted_at) VALUES (1, ?, ?, ?, ?, ?, ?, ?)',
          [REGION.id === 'uk' ? 'europe' : REGION.id, x.doc, x.version, x.sha256, x.ip, x.user_agent, x.accepted_at]);
      }
    });
    fs.mkdirSync(tenantUploads(UPLOAD_BASE, id), { recursive: true });
    await ppool.query('INSERT INTO logins (email, tenant_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE tenant_id = VALUES(tenant_id)', [a.email, id]);
    return id;
  }

  return { setAcct };
}

/* ------------------------------------------ what the diary itself needs from here --- */
// the chamber cookie names the chamber AND the user it was issued to, so a sign-in from one chamber can never be paired
// with another chamber's cookie (one signed number: chamber x 10^7 + user)
const BIND = 10_000_000;
export const tenantCookie = (id, ttl, uid) => `${TEN}=${signSession(Number(id) * BIND + Number(uid), ttl)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${ttl}`;
export function readTenant(req) {
  const v = readSession(parseCookies(req.headers.cookie)[TEN]);
  return v ? { tenant: Math.floor(v / BIND), uid: v % BIND } : null;
}
export async function loginTenant(email) {
  const [[r]] = await ppool.query('SELECT l.tenant_id FROM logins l JOIN accounts a ON a.tenant_id = l.tenant_id WHERE l.email = ? AND a.status IN (\'active\',\'suspended\')', [email]);
  return r ? r.tenant_id : null;
}
export async function emailTaken(email) {
  const [[r]] = await ppool.query('SELECT (SELECT COUNT(*) FROM accounts WHERE email = ?) + (SELECT COUNT(*) FROM logins WHERE email = ?) n', [email, email]);
  return Number(r.n) > 0;
}
export const addLogin = (email, tenantId) => ppool.query('INSERT INTO logins (email, tenant_id) VALUES (?, ?)', [email, tenantId]);
export const accountOfTenant = async (tenantId) => (await ppool.query("SELECT id FROM accounts WHERE tenant_id = ? AND status <> 'deleted'", [tenantId]))[0][0] || null;
export async function activeTenants() {
  const [rows] = await ppool.query("SELECT tenant_id FROM accounts WHERE status = 'active' AND tenant_id IS NOT NULL");
  return rows.map((r) => r.tenant_id);
}
export { crypto };
