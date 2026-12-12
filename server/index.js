/**
 * LawSap - API (demo).
 *
 * Who sees what:
 *   senior / partner   the whole chamber; dashboard; reassign cases; run the demo controls
 *   clerk              the whole chamber's dates and documents
 *   junior             only the cases assigned to them
 *   client             only their own cases: hearings, shared documents, messages; must accept
 *                      the privacy notice (DPDP) before seeing anything
 *
 * A hearing is stored once. The calendar and the case page are two views of the
 * same row, so a date changed in either place is the date everywhere.
 */
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { pool, ensureSchema, audit, getSettings, setSetting, PLATFORM, tenantCtx, tenantPool, inTenant } from './db.js';
import { mountPlatform, ensurePlatform, subscription, tenantCookie, readTenant, loginTenant, emailTaken, addLogin, activeTenants, tenantUploads, ppool, syncMailAliases, recordAiSpend, aiIncludedUsed, aiReport } from './platform.js';
import * as lib from './library.js';
import { buildPdf, enqueue, sha256, ocrAvailable, queueLength } from './scan.js';
import { paperBook, stampedCopy, markText, mergeable } from './bundle.js';
import { spotReport, writeZip } from './spot.js';
import { photoInfo } from './exif.js';
import { PROVIDERS, sealKey, openKey, checkBase, listModels, complete, INCLUDED, includedKey, includedCfg, costMicro } from './ai.js';
import { mountBilling } from './billing.js';
import { mountLegal } from './legal.js';
import { mountServices } from './services.js';
import { TEMPLATES, CATEGORIES, templatesFor } from './templates.js';
import { OFFICES, OFFICE_GROUPS, COPY_WANTED, COPY_PURPOSE } from './offices.js';
import { draftingContext, bestFreeDays } from './drafting.js';
import { seedDemo, isEmpty, DEMO_LOGINS, CONSENT_VERSION, DEMO_PASSWORD } from './seed.js';
import { notify, runReminders, startReminderClock, nextCourtDay, vapidPublicKey, sendPush, latestConsent, leadIds, deskIds, awayConflicts, M } from './notify.js';
import { zone } from './util.js';
import { mountMailout } from './mailout.js';
import { checkDraft, VERIFY_SYSTEM, parseVerify } from './draftcheck.js';
import { promptBlock, lawMapFor } from './lawmap.js';
import { ensureDirectory, mountDirectory } from './directory.js';
import { mountConnector, ensureConnector } from './connector.js';
import { intlList, buildIntl } from './templates-intl.js';
import { REGION, regionInfo, validZone } from './region.js';
import { todayIST, addDays, daysBetween, weekday, isDate, isTime, str, verifyPassword, hashPassword, signSession, readSession, parseCookies, PURPOSES, STAGES } from './util.js';

const PORT = Number(process.env.PORT || 4100);
const UPLOAD_DIR = process.env.UPLOAD_DIR || '/var/lib/lawyers-diary/uploads';
// production: each chamber's files in a folder of its own (deleted with the chamber); otherwise the one folder
const UP = () => {
  if (!PLATFORM) return UPLOAD_DIR;
  const t = (tenantCtx.getStore() || {}).tenant;
  if (!t) throw new Error('no chamber context for files');
  return tenantUploads(UPLOAD_DIR, t);
};
const DEMO = process.env.DEMO_MODE !== 'off';
const COOKIE = 'ld_session';
const SESSION_TTL = 12 * 3600;
const STAFF = ['senior', 'partner', 'junior', 'clerk'];
const LEADS = ['senior', 'partner'];
const ADVOCATES = ['senior', 'partner', 'junior'];
// Spot photographs can be given to anyone: the chamber, a client, or someone added by name and mobile number only.
// That last kind of person has the internal role 'detective' (never shown as a title); they sign in with their mobile
// number and reach only Detective (the captures assigned to them, and their own), notifications and their own profile.
const SPOT_ROLES = [...STAFF, 'detective', 'client'];
const DETECTIVE_OK = /^\/api\/(me(\/export|\/request)?|notifications(\/read)?|push\/(subscribe|test)|feedback|spots(\/.*)?|copies(\/.*)?|services(\/.*)?|documents\/\d+(\/verify)?)$/;
// certified copy applications: the chamber, and a detective who fetches copies for a capture or on their own
const COPY_ROLES = [...STAFF, 'detective'];
const RESULTS = ['won', 'lost', 'settled', 'withdrawn', 'other'];   // how a disposed case ended for our client
const AWAY_KINDS = ['outstation', 'leave', 'other'];

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback');
// JSON bodies: small, except a spot report, which may carry pictures of Hindi text drawn by the browser
const jsonSmall = express.json({ limit: '200kb' }), jsonReport = express.json({ limit: '6mb' });
// Stripe's webhook keeps its raw body (its signature is checked on the exact bytes)
app.use((req, res, next) => (req.path === '/api/platform/stripe/webhook' ? next() : (/^\/api\/spots\/\d+\/report$/.test(req.path) ? jsonReport : jsonSmall)(req, res, next)));
app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
// each chamber's own time zone decides "today" and when reminders go out (cached for a minute)
zone.def = REGION.tz;
const tzCache = new Map();
let singleTz = null;
const chamberTz = async () => { const s = await getSettings(); return validZone(s.timezone) ? s.timezone : REGION.tz; };
async function loadTz(t, fresh = false) {
  const c = tzCache.get(t);
  if (!fresh && c && Date.now() - c.at < 60_000) return;
  tzCache.set(t, { tz: await inTenant(t, chamberTz).catch(() => REGION.tz), at: Date.now() });
}
zone.get = () => { const st = tenantCtx.getStore(); return st && st.tenant ? (tzCache.get(st.tenant) || {}).tz : singleTz; };
if (PLATFORM) app.use('/api', (req, res, next) => {
  const t = readTenant(req);
  req.ctx = t ? { tenant: t.tenant, pool: tenantPool(t.tenant), uid: t.uid } : null;
  if (!t) return next();
  loadTz(t.tenant).then(() => next(), next);
});

const wrap = (fn) => (req, res, next) => {
  const go = () => Promise.resolve(fn(req, res, next)).catch(next);
  return PLATFORM && req.ctx ? tenantCtx.run(req.ctx, go) : go();
};
const bad = (res, code, status = 422, message = code) => res.status(status).json({ error: code, message });
const parse = (s, d = {}) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

/* ---------------------------------------------------------------- session --- */
const setSession = (res, uid) => res.append('Set-Cookie',
  `${COOKIE}=${signSession(uid, SESSION_TTL)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL}`);
const clearSession = (res) => res.append('Set-Cookie', `${COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`);

async function currentUser(req) {
  // production: one signed cookie carries the chamber and the user together, so they cannot be mixed and matched
  const uid = PLATFORM ? (req.ctx && req.ctx.uid) : readSession(parseCookies(req.headers.cookie)[COOKIE]);
  if (!uid) return null;
  // a cookie from a chamber that has since been deleted: simply signed out
  const [[u]] = await pool.query('SELECT * FROM users WHERE id = ? AND active = 1', [uid]).catch((e) => { if (e.code === 'ER_BAD_DB_ERROR') return [[null]]; throw e; });
  return u || null;
}
// What a client may use before accepting the current privacy notice (DPDP): their own profile and data rights.
const CONSENT_FREE = new Set(['/api/me', '/api/consent', '/api/me/export', '/api/me/request']);

/** Signed in, optionally with one of these roles. Writes must carry X-Diary: 1 (a cross-site form cannot). */
const auth = (...roles) => wrap(async (req, res, next) => {
  const u = await currentUser(req);
  if (!u) return bad(res, 'signin', 401);
  if (roles.length && !roles.includes(u.role)) return bad(res, 'forbidden', 403);
  if (req.method !== 'GET' && req.get('x-diary') !== '1') return bad(res, 'forbidden', 403);
  if (u.role === 'detective' && !DETECTIVE_OK.test(req.path)) return bad(res, 'forbidden', 403);
  if (PLATFORM && !SUB_FREE.has(req.path)) {
    const sub = await subCached(req.ctx.tenant);
    if (!sub.ok) return bad(res, 'subscription', 402);
  }
  if (u.role === 'client' && !CONSENT_FREE.has(req.path)) {
    const c = await latestConsent(u.id);
    if (!c || c.version !== CONSENT_VERSION || !c.docs) return bad(res, 'consent', 403);
  }
  u.prefs = parse(u.prefs);
  req.user = u;
  next();
});
const csrf = (req, res, next) => (req.get('x-diary') === '1' ? next() : bad(res, 'forbidden', 403));
const SUB_FREE = new Set(['/api/me', '/api/me/export', '/api/me/request', '/api/me/password']);
const subCache = new Map();
async function subCached(t) {
  const c = subCache.get(t);
  if (c && c.at > Date.now() - 30_000) return c.v;
  const v = await subscription(t);
  subCache.set(t, { at: Date.now(), v });
  return v;
}

const hits = new Map();
function limited(key, max, ms) {
  const now = Date.now();
  const list = (hits.get(key) || []).filter((t) => now - t < ms);
  list.push(now);
  hits.set(key, list);
  return list.length > max;
}

const pub = (u) => ({ id: u.id, name: u.name, title: u.title, role: u.role, billing: u.role === 'senior' || u.role === 'clerk' || Boolean(u.billing), email: u.email, phone: u.phone, color: u.color, lang: u.lang,
  prefs: parse(u.prefs), profile: parse(u.profile) });

/* ------------------------------------------------------------------ plans --- */
// The free E-Diary covers the diary itself; the law library and drafting are the paid plan ("pro");
// paper-to-PDF scanning and the document index are "Pro 2" (which includes everything in Pro);
// AI drafting with the advocate's own AI key is "Pro 3" (which includes everything in Pro 2).
const PLANS = ['free', 'pro', 'pro2', 'pro3'];
const atLeast = (plan, min) => PLANS.indexOf(plan) >= PLANS.indexOf(min);
const pro = wrap(async (req, res, next) => {
  if (!atLeast((await getSettings()).plan, 'pro')) return bad(res, 'plan', 402);
  next();
});
const pro2 = wrap(async (req, res, next) => {
  if (!atLeast((await getSettings()).plan, 'pro2')) return bad(res, 'plan2', 402);
  next();
});
const pro3 = wrap(async (req, res, next) => {
  if (!atLeast((await getSettings()).plan, 'pro3')) return bad(res, 'plan3', 402);
  next();
});

/* ------------------------------------------------------------ case access --- */
const canSee = (u, c) => LEADS.includes(u.role) || u.role === 'clerk'
  || (u.role === 'junior' && c.lawyer_id === u.id) || (u.role === 'client' && c.client_id === u.id);
const canEdit = (u, c) => u.role !== 'client' && canSee(u, c);

function caseQuery(today) {
  return [`SELECT c.*, l.name AS lawyer_name, l.color AS lawyer_color, cl.name AS client_name, cl.phone AS client_phone, cl.email AS client_email,
    (SELECT MIN(h.hearing_date) FROM hearings h WHERE h.case_id = c.id AND h.status = 'scheduled' AND h.hearing_date >= ?) AS next_date,
    (SELECT COUNT(*) FROM hearings h WHERE h.case_id = c.id AND h.status = 'scheduled' AND h.hearing_date < ?) AS missed
    FROM cases c JOIN users l ON l.id = c.lawyer_id LEFT JOIN users cl ON cl.id = c.client_id`, [today, today]];
}
function scope(u, where, params) {
  if (u.role === 'junior') { where.push('c.lawyer_id = ?'); params.push(u.id); }
  if (u.role === 'client') { where.push('c.client_id = ?'); params.push(u.id); }
}
async function loadCase(u, id) {
  const [sql, params] = caseQuery(todayIST());
  const [[c]] = await pool.query(`${sql} WHERE c.id = ?`, [...params, Number(id) || 0]);
  return c && canSee(u, c) ? c : null;
}

/* -------------------------------------------------------------- away days --- */
async function awayIn(from, to, userIds = null) {
  const [rows] = await pool.query(`SELECT a.*, u.name, u.color, c.case_no, cb.name AS created_by_name FROM away a JOIN users u ON u.id = a.user_id
    LEFT JOIN cases c ON c.id = a.case_id LEFT JOIN users cb ON cb.id = a.created_by
    WHERE a.from_date <= ? AND a.to_date >= ?${userIds ? ' AND a.user_id IN (?)' : ''} ORDER BY a.from_date, u.name`,
  userIds ? [to, from, userIds] : [to, from]);
  return rows;
}
// Everyone in the chamber sees who is away (free/busy); the matter and note only the people who manage it.
function awayView(u, a) {
  const full = a.user_id === u.id || a.created_by === u.id || LEADS.includes(u.role) || u.role === 'clerk';
  return { id: a.id, user_id: a.user_id, name: a.name, color: a.color, from_date: a.from_date, to_date: a.to_date, kind: a.kind, place: a.place,
    case_id: full ? a.case_id : null, case_no: full ? a.case_no : null, note: full ? a.note : null, created_by_name: a.created_by_name, can_remove: full };
}
/** Is this advocate away on that date (for some other matter)? Tells the desk once, so a proxy can be arranged. */
async function awayWarning(c, h) {
  const [[a]] = await pool.query(`SELECT a.*, u.name FROM away a JOIN users u ON u.id = a.user_id
    WHERE a.user_id = ? AND ? BETWEEN a.from_date AND a.to_date AND (a.case_id IS NULL OR a.case_id <> ?) LIMIT 1`, [c.lawyer_id, h.hearing_date, c.id]);
  if (!a) return null;
  const day = { ...a, from_date: h.hearing_date, to_date: h.hearing_date };
  await notify(await deskIds(), (lang) => M.awayConflict(lang, a.name, day, [{ ...h, case_no: c.case_no, court: c.court }]),
    { kind: 'proxy', link: `#/calendar/${h.hearing_date}`, dedupe: `away-hearing:${h.id}:${h.hearing_date}` });
  return { name: a.name, kind: a.kind, place: a.place, date: h.hearing_date };
}

/* ------------------------------------------------------------------- meta --- */
app.get('/api/meta', wrap(async (req, res) => {
  const out = { purposes: PURPOSES, stages: STAGES, consentVersion: CONSENT_VERSION, demo: DEMO, platform: PLATFORM };
  // a real (not demo) diary with no head of chamber yet: the sign-in page offers "Set up your chamber"
  if (!DEMO) out.setup = await needsSetup();
  if (DEMO) {
    const [rows] = await pool.query('SELECT name, title, role, phone FROM users WHERE name IN (?)', [Object.values(DEMO_LOGINS)]);
    out.demoLogins = Object.entries(DEMO_LOGINS).map(([as, name]) => ({ as, ...rows.find((r) => r.name === name) }));
    out.demoPassword = DEMO_PASSWORD;
  }
  res.json(out);
}));

/* ------------------------------------------------------------------- auth --- */
const needsSetup = async () => !DEMO && !PLATFORM && !(await pool.query("SELECT 1 FROM users WHERE role = 'senior' AND active = 1 LIMIT 1"))[0].length;
const goodEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const STAFF_COLORS = ['#0f766e', '#b45309', '#7c3aed', '#be123c', '#1d4ed8', '#4d7c0f', '#a21caf'];

// The first account of a real diary: the head of chamber. Allowed once, only while no head of chamber exists.
app.post('/api/auth/setup', csrf, wrap(async (req, res) => {
  if (limited(`setup:${req.ip}`, 10, 60 * 60_000)) return bad(res, 'tooMany', 429);
  if (!(await needsSetup())) return bad(res, 'forbidden', 403);
  const b = req.body || {};
  const name = str(b.name, 120), email = str(b.email, 190).toLowerCase(), password = String(b.password || '');
  const chamber = str(b.chamber_name, 160), city = str(b.city, 80), phone = normPhone(b.phone);
  if (name.length < 2 || !goodEmail(email) || !chamber) return bad(res, 'missingFields');
  if (password.length < 8) return bad(res, 'weakPassword');
  if (b.phone && phone.length !== 10) return bad(res, 'badPhone');
  const [r] = await pool.query(`INSERT INTO users (role, name, title, email, phone, password_hash, color, lang) VALUES ('senior', ?, 'Head of chamber', ?, ?, ?, '#14254a', ?)`,
    [name, email, phone || null, hashPassword(password), b.lang === 'hi' ? 'hi' : 'en']);
  await setSetting('chamber_name', chamber);
  if (city) await setSetting('city', city);
  setSession(res, r.insertId);
  await audit(r.insertId, 'setup', chamber);
  res.json({ ok: true });
}));
app.post('/api/auth/login', csrf, wrap(async (req, res) => {
  if (limited(`login:${req.ip}`, 20, 10 * 60_000)) return bad(res, 'tooMany', 429);
  const email = str(req.body?.email, 190).toLowerCase();
  let t = null;
  if (PLATFORM) {
    t = await loginTenant(email);
    if (!t) return bad(res, 'badLogin', 401);
    req.ctx = { tenant: t, pool: tenantPool(t) };
  }
  // clients sign in only once their chamber has given them access (a password set through "Client access")
  const find = () => pool.query("SELECT * FROM users WHERE email = ? AND active = 1 AND (role <> 'client' OR password_hash IS NOT NULL)", [email]);
  const [[u]] = PLATFORM ? await tenantCtx.run(req.ctx, find) : await find();
  if (!u || !verifyPassword(String(req.body?.password || ''), u.password_hash)) return bad(res, 'badLogin', 401);
  setSession(res, u.id);
  if (PLATFORM) {
    res.append('Set-Cookie', tenantCookie(t, SESSION_TTL, u.id));
    // the head of chamber also reaches the subscription page (renewal, export, deletion) without signing in again
    const [[acct]] = await ppool.query("SELECT id FROM accounts WHERE email = ? AND tenant_id = ? AND status <> 'deleted'", [email, t]);
    if (acct) plat.setAcct(res, acct.id);
  }
  await audit(u.id, 'login', 'password');
  res.json({ ok: true });
}));

app.post('/api/auth/demo', csrf, wrap(async (req, res) => {
  const name = DEMO && DEMO_LOGINS[req.body?.as];
  if (!name) return bad(res, 'forbidden', 403);
  const [[u]] = await pool.query('SELECT id FROM users WHERE name = ? LIMIT 1', [name]);
  if (!u) return bad(res, 'forbidden', 403);
  setSession(res, u.id);
  await audit(u.id, 'login', 'demo');
  res.json({ ok: true });
}));

// Clients sign in with a one-time code to their mobile. In the demo the code is shown on screen (no SMS is sent).
const otps = new Map();
const normPhone = (p) => String(p || '').replace(/\D/g, '').slice(-10);
app.post('/api/auth/otp/send', csrf, wrap(async (req, res) => {
  if (!DEMO) return bad(res, 'noSms', 403);
  const phone = normPhone(req.body?.phone);
  if (phone.length !== 10) return bad(res, 'badPhone');
  if (limited(`otp:${phone}`, 5, 60 * 60_000) || limited(`otp-ip:${req.ip}`, 20, 60 * 60_000)) return bad(res, 'tooMany', 429);
  const [[u]] = await pool.query("SELECT id FROM users WHERE phone = ? AND role IN ('client', 'detective') AND active = 1", [phone]);
  if (!u) return bad(res, 'noClient', 404);
  const code = String(crypto.randomInt(100000, 1000000));
  otps.set(phone, { hash: sha(code), exp: Date.now() + 5 * 60_000, tries: 0, uid: u.id });
  res.json({ sent: true, demoCode: DEMO ? code : undefined });
}));
app.post('/api/auth/otp/verify', csrf, wrap(async (req, res) => {
  if (!DEMO) return bad(res, 'noSms', 403);
  const phone = normPhone(req.body?.phone);
  const e = otps.get(phone);
  if (!e || e.exp < Date.now()) return bad(res, 'codeExpired', 401);
  e.tries += 1;
  if (e.tries > 5) { otps.delete(phone); return bad(res, 'tooMany', 429); }
  if (sha(String(req.body?.code || '').trim()) !== e.hash) return bad(res, 'badCode', 401);
  otps.delete(phone);
  setSession(res, e.uid);
  await audit(e.uid, 'login', 'otp');
  res.json({ ok: true });
}));

app.post('/api/auth/logout', csrf, (req, res) => {
  clearSession(res);
  if (PLATFORM) { res.append('Set-Cookie', 'ld_t=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0'); res.append('Set-Cookie', 'ld_acct=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0'); }
  res.json({ ok: true });
});

/* --------------------------------------------------------------------- me --- */
// the chamber's time zone (heads of chamber and partners), from the zones of this portal's country
app.put('/api/chamber/timezone', auth(...LEADS), wrap(async (req, res) => {
  const tz = String(req.body?.timezone || '');
  if (!validZone(tz)) return bad(res, 'badTimezone');
  await setSetting('timezone', tz);
  if (PLATFORM) await loadTz(req.ctx.tenant, true); else singleTz = tz;
  await audit(req.user.id, 'chamber.timezone', tz);
  res.json({ ok: true, timezone: tz, today: todayIST() });
}));
app.get('/api/region', (req, res) => res.json(regionInfo()));

app.get('/api/me', auth(), wrap(async (req, res) => {
  const u = req.user;
  const [[{ unread }]] = await pool.query('SELECT COUNT(*) unread FROM notifications WHERE user_id = ? AND read_at IS NULL', [u.id]);
  const consent = u.role === 'client' ? await latestConsent(u.id) : null;
  const s = await getSettings();
  const out = {
    user: pub(u), today: todayIST(), nextCourtDay: nextCourtDay(todayIST()), unread, consent,
    needsConsent: u.role === 'client' && (!consent || consent.version !== CONSENT_VERSION || !consent.docs),
    vapidKey: vapidPublicKey(), demo: DEMO, plan: s.plan, chamber: { name: s.chamber_name, email: s.chamber_email || null, timezone: validZone(s.timezone) ? s.timezone : REGION.tz },
    region: regionInfo(),
    subscription: PLATFORM && STAFF.includes(u.role) ? await subCached(req.ctx.tenant) : null,
  };
  if (STAFF.includes(u.role)) {
    [out.lawyers] = await pool.query(`SELECT id, name, title, role, color FROM users WHERE role IN ('senior','partner','junior') AND active = 1
      ORDER BY FIELD(role, 'senior', 'partner', 'junior'), name`);
  }
  // a client, or someone added only to take photographs, sees Detective while a photo job is assigned to them
  if (!STAFF.includes(u.role)) [[{ jobs: out.jobs }]] = await pool.query('SELECT (SELECT COUNT(*) FROM spot_sets WHERE assigned_to = ?) + (SELECT COUNT(*) FROM service_jobs WHERE assigned_to = ?) jobs', [u.id, u.id]);
  res.json(out);
}));

app.patch('/api/me', auth(), wrap(async (req, res) => {
  const u = req.user;
  if (['en', 'hi'].includes(req.body?.lang)) await pool.query('UPDATE users SET lang = ? WHERE id = ?', [req.body.lang, u.id]);
  if (req.body?.prefs && typeof req.body.prefs === 'object') {
    const p = { ...u.prefs };
    for (const k of ['email', 'push', 'sms', 'whatsapp']) if (typeof req.body.prefs[k] === 'boolean') p[k] = req.body.prefs[k];
    if (['system', 'light', 'dark'].includes(req.body.prefs.theme)) p.theme = req.body.prefs.theme;
    await pool.query('UPDATE users SET prefs = ? WHERE id = ?', [JSON.stringify(p), u.id]);
  }
  res.json({ ok: true });
}));

// change one's own password (the chamber signs in with email and password)
app.post('/api/me/password', auth(...STAFF), wrap(async (req, res) => {
  if (limited(`pw:${req.user.id}`, 10, 60 * 60_000)) return bad(res, 'tooMany', 429);
  const b = req.body || {};
  if (req.user.password_hash && !verifyPassword(String(b.current || ''), req.user.password_hash)) return bad(res, 'badPassword', 401);
  if (String(b.password || '').length < 8) return bad(res, 'weakPassword');
  await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [hashPassword(String(b.password)), req.user.id]);
  await audit(req.user.id, 'password', '');
  res.json({ ok: true });
}));

/* ------------------------------------------------------------------- team --- */
// The head of chamber adds partners, juniors and clerks; each signs in with their own email and password.
const TEAM_ROLES = ['partner', 'junior', 'clerk'];
app.get('/api/team', auth(...LEADS), wrap(async (req, res) => {
  const [rows] = await pool.query(`SELECT id, role, name, title, email, phone, color, active, billing FROM users WHERE role IN ('senior','partner','junior','clerk')
    ORDER BY active DESC, FIELD(role, 'senior', 'partner', 'junior', 'clerk'), name`);
  res.json({ team: rows });
}));
/* Client access: the chamber lets its own client sign in (client portal, documents, reviews). Shown once, to share with the client. */
async function myClient(u, id) {
  const [[c]] = await pool.query(`SELECT u.id, u.name, u.email, u.password_hash IS NOT NULL has_access FROM users u WHERE u.id = ? AND u.role = 'client'
    AND EXISTS (SELECT 1 FROM cases c WHERE c.client_id = u.id ${u.role === 'junior' ? 'AND c.lawyer_id = ?' : ''})`, u.role === 'junior' ? [Number(id), u.id] : [Number(id)]);
  return c || null;
}
app.get('/api/clients/:id(\\d+)/access', auth('senior', 'partner', 'junior'), wrap(async (req, res) => {
  const c = await myClient(req.user, req.params.id);
  if (!c) return bad(res, 'notFound', 404);
  res.json({ name: c.name, email: c.email, access: Boolean(c.has_access) });
}));
app.post('/api/clients/:id(\\d+)/access', auth('senior', 'partner', 'junior'), wrap(async (req, res) => {
  const u = req.user, c = await myClient(u, req.params.id);
  if (!c) return bad(res, 'notFound', 404);
  const email = (str(req.body?.email, 190) || c.email || '').toLowerCase();
  if (!goodEmail(email)) return bad(res, 'badEmail');
  const [[dup]] = await pool.query('SELECT id FROM users WHERE email = ? AND id <> ?', [email, c.id]);
  if (dup) return bad(res, 'taken', 409);
  if (PLATFORM) {
    const t = await loginTenant(email);
    if (t && t !== req.ctx.tenant) return bad(res, 'taken', 409);
    if (!t) await addLogin(email, req.ctx.tenant);
  }
  const password = crypto.randomBytes(9).toString('base64').replace(/[+/=]/g, '').slice(0, 10) + '-' + crypto.randomInt(10, 99);
  await pool.query('UPDATE users SET email = ?, password_hash = ? WHERE id = ?', [email, hashPassword(password), c.id]);
  await audit(u.id, 'client.access', `${c.name} <${email}>`);
  res.json({ ok: true, email, password, url: process.env.APP_URL || '' });
}));
app.delete('/api/clients/:id(\\d+)/access', auth('senior', 'partner', 'junior'), wrap(async (req, res) => {
  const c = await myClient(req.user, req.params.id);
  if (!c) return bad(res, 'notFound', 404);
  await pool.query('UPDATE users SET password_hash = NULL WHERE id = ?', [c.id]);
  await audit(req.user.id, 'client.access.revoke', c.name);
  res.json({ ok: true });
}));

app.post('/api/team', auth('senior'), wrap(async (req, res) => {
  const b = req.body || {};
  const name = str(b.name, 120), email = str(b.email, 190).toLowerCase(), phone = normPhone(b.phone), password = String(b.password || '');
  if (!TEAM_ROLES.includes(b.role) || name.length < 2 || !goodEmail(email)) return bad(res, 'missingFields');
  if (password.length < 8) return bad(res, 'weakPassword');
  if (b.phone && phone.length !== 10) return bad(res, 'badPhone');
  const [[dup]] = await pool.query('SELECT id FROM users WHERE email = ? OR (? <> \'\' AND phone = ?)', [email, phone, phone]);
  if (dup || (PLATFORM && await emailTaken(email))) return bad(res, 'taken', 409);
  const [[{ n }]] = await pool.query('SELECT COUNT(*) n FROM users');
  const title = str(b.title, 120) || { partner: 'Partner', junior: 'Associate advocate', clerk: 'Clerk' }[b.role];
  const [r] = await pool.query('INSERT INTO users (role, name, title, email, phone, password_hash, color, lang) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [b.role, name, title, email, phone || null, hashPassword(password), STAFF_COLORS[n % STAFF_COLORS.length], b.lang === 'hi' ? 'hi' : 'en']);
  if (PLATFORM) await addLogin(email, req.ctx.tenant);
  await audit(req.user.id, 'user.add', `${name} (${b.role})`);
  res.json({ ok: true, id: r.insertId });
}));
app.post('/api/team/:id(\\d+)', auth('senior'), wrap(async (req, res) => {
  const b = req.body || {};
  const [[m]] = await pool.query("SELECT id, name, role FROM users WHERE id = ? AND role IN ('partner','junior','clerk')", [Number(req.params.id)]);
  if (!m) return bad(res, 'notFound', 404);
  if (typeof b.active === 'boolean') await pool.query('UPDATE users SET active = ? WHERE id = ?', [b.active ? 1 : 0, m.id]);
  if (b.password !== undefined) {
    if (String(b.password).length < 8) return bad(res, 'weakPassword');
    await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [hashPassword(String(b.password)), m.id]);
  }
  await audit(req.user.id, 'user.edit', m.name);
  res.json({ ok: true });
}));

/* ---------------------------------------------------- privacy / DPDP (clients) --- */
app.post('/api/consent', auth('client'), wrap(async (req, res) => {
  const b = req.body || {};
  const purposes = { docs: b.docs === true, email: b.email === true, push: b.push === true, sms: b.sms === true, whatsapp: b.whatsapp === true };
  await pool.query('INSERT INTO consents (user_id, version, purposes, ip) VALUES (?, ?, ?, ?)', [req.user.id, CONSENT_VERSION, JSON.stringify(purposes), req.ip]);
  await audit(req.user.id, purposes.docs ? 'consent.given' : 'consent.withdrawn', Object.keys(purposes).filter((k) => purposes[k]).join(',') || 'none');
  res.json({ ok: true, consent: await latestConsent(req.user.id) });
}));

app.get('/api/me/export', auth(), wrap(async (req, res) => {
  const u = req.user;
  const [consents] = await pool.query('SELECT version, purposes, created_at FROM consents WHERE user_id = ? ORDER BY id', [u.id]);
  const out = { exported_at: new Date().toISOString(), profile: pub(u), consents: consents.map((c) => ({ ...c, purposes: parse(c.purposes) })) };
  if (u.role === 'client') {
    const [cases] = await pool.query('SELECT id, case_no, case_type, court, petitioner, respondent, status, filed_on FROM cases WHERE client_id = ?', [u.id]);
    const ids = cases.map((c) => c.id);
    out.cases = cases;
    if (ids.length) {
      [out.hearings] = await pool.query('SELECT case_id, hearing_date, hearing_time, purpose, status, outcome FROM hearings WHERE case_id IN (?) ORDER BY hearing_date', [ids]);
      [out.documents] = await pool.query('SELECT case_id, title, file_name, created_at FROM documents WHERE case_id IN (?) AND (shared = 1 OR uploaded_by = ?)', [ids, u.id]);
      [out.messages] = await pool.query('SELECT case_id, body, created_at FROM messages WHERE user_id = ?', [u.id]);
    }
  }
  await audit(u.id, 'data.export');
  res.set('Content-Disposition', `attachment; filename="my-data-${todayIST()}.json"`);
  res.type('application/json').send(JSON.stringify(out, null, 2));
}));

app.post('/api/me/request', auth(), wrap(async (req, res) => {
  const kind = ['correction', 'deletion', 'access', 'grievance'].includes(req.body?.kind) ? req.body.kind : null;
  if (!kind) return bad(res, 'badRequest');
  await pool.query('INSERT INTO data_requests (user_id, kind, note) VALUES (?, ?, ?)', [req.user.id, kind, str(req.body?.note, 2000) || null]);
  await notify(await leadIds(), (lang) => M.dataRequest(lang, req.user.name, kind), { kind: 'request', link: '#/dashboard' });
  await audit(req.user.id, 'data.request', kind);
  res.json({ ok: true });
}));

app.post('/api/feedback', auth(), wrap(async (req, res) => {
  const score = Number(req.body?.score);
  if (!(score >= 1 && score <= 5)) return bad(res, 'badRequest');
  await pool.query('INSERT INTO feedback (user_id, score, comment) VALUES (?, ?, ?)', [req.user.id, Math.round(score), str(req.body?.comment, 1000) || null]);
  res.json({ ok: true });
}));

/* ------------------------------------------------------------------ cases --- */
app.get('/api/clients', auth(...STAFF), wrap(async (req, res) => {
  const [rows] = await pool.query("SELECT id, name, phone FROM users WHERE role = 'client' AND active = 1 ORDER BY name");
  res.json({ clients: rows });
}));

app.get('/api/cases', auth(), wrap(async (req, res) => {
  const [sql, params] = caseQuery(todayIST());
  const where = [];
  scope(req.user, where, params);
  const q = str(req.query.q, 80);
  if (q) {
    where.push('(c.case_no LIKE ? OR c.cnr LIKE ? OR c.petitioner LIKE ? OR c.respondent LIKE ? OR c.court LIKE ? OR cl.name LIKE ? OR c.case_type LIKE ?)');
    params.push(...Array(7).fill(`%${q}%`));
  }
  if (Number(req.query.lawyer) && req.user.role !== 'client') { where.push('c.lawyer_id = ?'); params.push(Number(req.query.lawyer)); }
  if (req.query.court) { where.push('c.court = ?'); params.push(str(req.query.court, 160)); }
  if (STAGES[req.query.stage]) { where.push('c.stage = ?'); params.push(req.query.stage); }
  const status = ['active', 'disposed', 'all'].includes(req.query.status) ? req.query.status : 'active';
  if (status !== 'all') { where.push('c.status = ?'); params.push(status); }
  const [rows] = await pool.query(`${sql}${where.length ? ` WHERE ${where.join(' AND ')}` : ''}
    ORDER BY c.status = 'disposed', next_date IS NULL, next_date, c.case_no LIMIT 300`, params);
  const [courts] = await pool.query('SELECT DISTINCT court FROM cases ORDER BY court');
  res.json({ cases: rows.map((c) => (req.user.role === 'client' ? { ...c, notes: undefined } : c)), courts: courts.map((r) => r.court) });
}));

app.get('/api/cases/:id', auth(), wrap(async (req, res) => {
  const u = req.user;
  const c = await loadCase(u, req.params.id);
  if (!c) return bad(res, 'notFound', 404);
  const client = u.role === 'client';
  const [hearings] = await pool.query(`SELECT h.*, ub.name AS updated_by_name FROM hearings h LEFT JOIN users ub ON ub.id = h.updated_by
    WHERE h.case_id = ? AND h.status <> 'cancelled' ORDER BY h.hearing_date DESC, h.id DESC`, [c.id]);
  const [documents] = await pool.query(`SELECT d.id, d.hearing_id, d.title, d.file_name, d.mime, d.size, d.shared, d.created_at, d.uploaded_by,
    d.folder, d.seq, d.doc_date, d.pages, d.source, d.sha256, d.exhibit, d.status, d.meta,
    up.name AS uploaded_by_name, up.role AS uploaded_by_role, h.hearing_date FROM documents d
    LEFT JOIN users up ON up.id = d.uploaded_by LEFT JOIN hearings h ON h.id = d.hearing_id
    WHERE d.case_id = ? ${client ? 'AND (d.shared = 1 OR d.uploaded_by = ?)' : ''} ORDER BY d.created_at DESC`, client ? [c.id, u.id] : [c.id]);
  for (const d of documents) d.meta = docMeta(d.meta);
  const [messages] = await pool.query(`SELECT m.id, m.body, m.created_at, m.user_id, us.name, us.role FROM messages m JOIN users us ON us.id = m.user_id
    WHERE m.case_id = ? ORDER BY m.created_at, m.id`, [c.id]);
  const out = { case: { ...c, notes: client ? undefined : c.notes }, hearings, documents, messages };
  if (!client) {
    [out.deadlines] = await pool.query('SELECT * FROM deadlines WHERE case_id = ? ORDER BY done_at IS NOT NULL, due_date', [c.id]);
    [out.handovers] = await pool.query(`SELECT ho.*, f.name AS from_name, t.name AS to_name, b.name AS by_name FROM handovers ho
      LEFT JOIN users f ON f.id = ho.from_id JOIN users t ON t.id = ho.to_id LEFT JOIN users b ON b.id = ho.by_id
      WHERE ho.case_id = ? ORDER BY ho.created_at DESC`, [c.id]);
    [out.activity] = await pool.query(`SELECT a.action, a.target, a.created_at, us.name FROM audit a LEFT JOIN users us ON us.id = a.user_id
      WHERE a.case_id = ? ORDER BY a.id DESC LIMIT 30`, [c.id]);
    out.clientConsent = c.client_id ? await latestConsent(c.client_id) : null;
    out.away = (await awayIn(todayIST(), addDays(todayIST(), 120), [c.lawyer_id])).map((a) => awayView(u, a));
    if (c.client_id) {
      const [[cp]] = await pool.query('SELECT profile FROM users WHERE id = ?', [c.client_id]);
      out.clientProfile = parse(cp?.profile);
    }
  } else {
    await audit(u.id, 'case.view', c.case_no, c.id);
  }
  res.json(out);
}));

app.post('/api/cases', auth(...STAFF), wrap(async (req, res) => {
  const u = req.user, b = req.body || {};
  const f = {
    case_no: str(b.case_no, 60), cnr: str(b.cnr, 20) || null, case_type: str(b.case_type, 100), court: str(b.court, 160),
    court_hall: str(b.court_hall, 80) || null, petitioner: str(b.petitioner, 200), respondent: str(b.respondent, 200),
    client_side: ['petitioner', 'respondent'].includes(b.client_side) ? b.client_side : 'petitioner',
    opposing_counsel: str(b.opposing_counsel, 160) || null, stage: STAGES[b.stage] ? b.stage : 'admission',
    filed_on: isDate(b.filed_on) ? b.filed_on : todayIST(),
  };
  if (!f.case_no || !f.case_type || !f.court || !f.petitioner || !f.respondent) return bad(res, 'missingFields');
  let lawyerId = u.role === 'junior' ? u.id : Number(b.lawyer_id);
  const [[lw]] = await pool.query("SELECT id FROM users WHERE id = ? AND role IN ('senior','partner','junior') AND active = 1", [lawyerId || 0]);
  if (!lw) return bad(res, 'missingFields');
  let clientId = Number(b.client_id) || null;
  if (!clientId && b.new_client?.name) {
    const phone = normPhone(b.new_client.phone);
    if (phone.length !== 10) return bad(res, 'badPhone');
    const [[exists]] = await pool.query('SELECT id, role FROM users WHERE phone = ?', [phone]);
    if (exists) {
      clientId = exists.id;
      // someone first added only for a photo job becomes a client (who can still be given photo jobs)
      if (exists.role === 'detective') await pool.query("UPDATE users SET role = 'client' WHERE id = ?", [exists.id]);
    } else {
      const [r] = await pool.query("INSERT INTO users (role, name, title, phone, email, lang) VALUES ('client', ?, 'Client', ?, ?, ?)",
        [str(b.new_client.name, 120), phone, str(b.new_client.email, 190) || null, b.new_client.lang === 'hi' ? 'hi' : 'en']);
      clientId = r.insertId;
    }
  }
  const [r] = await pool.query(`INSERT INTO cases (case_no, cnr, case_type, court, court_hall, petitioner, respondent, client_id, client_side,
    opposing_counsel, lawyer_id, stage, filed_on) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  [f.case_no, f.cnr, f.case_type, f.court, f.court_hall, f.petitioner, f.respondent, clientId, f.client_side, f.opposing_counsel, lawyerId, f.stage, f.filed_on]);
  if (isDate(b.first_hearing?.date)) {
    await pool.query("INSERT INTO hearings (case_id, hearing_date, hearing_time, purpose, court_hall, status, updated_by) VALUES (?, ?, ?, ?, ?, 'scheduled', ?)",
      [r.insertId, b.first_hearing.date, isTime(b.first_hearing.time) ? b.first_hearing.time : null,
        PURPOSES[b.first_hearing.purpose] ? b.first_hearing.purpose : 'admission', f.court_hall, u.id]);
  }
  await audit(u.id, 'case.create', f.case_no, r.insertId);
  if (lawyerId !== u.id) {
    const c = await loadCase(u, r.insertId);
    await notify([lawyerId], (lang) => M.assigned(lang, c, u.name, null), { kind: 'assigned', link: `#/case/${c.id}` });
  }
  res.json({ ok: true, id: r.insertId });
}));

app.patch('/api/cases/:id', auth(...STAFF), wrap(async (req, res) => {
  const u = req.user, b = req.body || {};
  const c = await loadCase(u, req.params.id);
  if (!c || !canEdit(u, c)) return bad(res, 'notFound', 404);
  const sets = [], vals = [];
  const put = (col, v) => { sets.push(`${col} = ?`); vals.push(v); };
  if (STAGES[b.stage]) { put('stage', b.stage); if (b.stage === 'disposed') put('status', 'disposed'); }
  if (['active', 'disposed'].includes(b.status)) put('status', b.status);
  if (b.stage === 'disposed' || b.status === 'disposed') put('disposed_on', todayIST());
  else if (b.status === 'active') put('disposed_on', null);
  if (b.result === '' || b.result === null) put('result', null); else if (RESULTS.includes(b.result)) put('result', b.result);
  for (const [k, max] of [['court_hall', 80], ['opposing_counsel', 160], ['cnr', 20], ['case_type', 100], ['court', 160],
    // drafting details
    ['judge', 120], ['judge_hi', 160], ['court_place', 120], ['court_place_hi', 120], ['heading', 300], ['heading_hi', 300],
    ['pet_label', 60], ['resp_label', 60], ['pet_detail', 1000], ['resp_detail', 1000], ['property', 2000], ['property_hi', 2000], ['relief', 300]]) {
    if (typeof b[k] === 'string') put(k, str(b[k], max) || null);
  }
  if (typeof b.notes === 'string') put('notes', str(b.notes, 5000) || null);
  if (sets.length) {
    await pool.query(`UPDATE cases SET ${sets.join(', ')} WHERE id = ?`, [...vals, c.id]);
    await audit(u.id, 'case.update', sets.map((s) => s.split(' ')[0]).join(','), c.id);
  }
  // reassignment (chamber head / colleague only) with a handover note
  if (b.lawyer_id && Number(b.lawyer_id) !== c.lawyer_id) {
    if (!LEADS.includes(u.role)) return bad(res, 'forbidden', 403);
    const [[to]] = await pool.query("SELECT id, name FROM users WHERE id = ? AND role IN ('senior','partner','junior') AND active = 1", [Number(b.lawyer_id)]);
    if (!to) return bad(res, 'missingFields');
    const note = str(b.handover_note, 1000) || null;
    await pool.query('UPDATE cases SET lawyer_id = ? WHERE id = ?', [to.id, c.id]);
    await pool.query('INSERT INTO handovers (case_id, from_id, to_id, by_id, note) VALUES (?, ?, ?, ?, ?)', [c.id, c.lawyer_id, to.id, u.id, note]);
    await audit(u.id, 'case.reassign', `${c.lawyer_name} → ${to.name}`, c.id);
    await notify([to.id], (lang) => M.assigned(lang, c, c.lawyer_name, note), { kind: 'assigned', link: `#/case/${c.id}` });
    if (c.lawyer_id !== u.id) await notify([c.lawyer_id], (lang) => M.unassigned(lang, c, to.name), { kind: 'assigned', link: `#/case/${c.id}` });
  }
  res.json({ ok: true });
}));

/* --------------------------------------------------------------- hearings --- */
app.get('/api/hearings', auth(), wrap(async (req, res) => {
  const u = req.user;
  const from = isDate(req.query.from) ? req.query.from : todayIST();
  let to = isDate(req.query.to) ? req.query.to : addDays(from, 6);
  if (daysBetween(from, to) > 62) to = addDays(from, 62);
  const where = ['h.hearing_date BETWEEN ? AND ?', "h.status <> 'cancelled'"], params = [from, to];
  scope(u, where, params);
  const ids = String(req.query.lawyers || '').split(',').map(Number).filter(Boolean);
  if (ids.length && u.role !== 'client' && u.role !== 'junior') { where.push('c.lawyer_id IN (?)'); params.push(ids); }
  const [rows] = await pool.query(`SELECT h.id, h.case_id, h.hearing_date, h.hearing_time, h.purpose, COALESCE(h.court_hall, c.court_hall) AS court_hall,
      h.vc_link, h.status, h.outcome, c.case_no, c.case_type, c.petitioner, c.respondent, c.court, c.lawyer_id, c.stage,
      l.name AS lawyer_name, l.color AS lawyer_color, cl.name AS client_name
    FROM hearings h JOIN cases c ON c.id = h.case_id JOIN users l ON l.id = c.lawyer_id LEFT JOIN users cl ON cl.id = c.client_id
    WHERE ${where.join(' AND ')}
    ORDER BY h.hearing_date, h.hearing_time IS NULL, h.hearing_time, c.court, c.case_no LIMIT 2000`, params);
  // who is away in this range: a junior sees their own days, the desk sees everyone (or the advocates picked)
  let away = [];
  if (STAFF.includes(u.role)) {
    const who = u.role === 'junior' ? [u.id] : ids.length ? ids : null;
    away = (await awayIn(from, to, who)).map((a) => awayView(u, a));
  }
  res.json({ hearings: rows, away, today: todayIST() });
}));

async function loadHearing(u, id) {
  const [[h]] = await pool.query('SELECT * FROM hearings WHERE id = ?', [Number(id) || 0]);
  if (!h) return {};
  const c = await loadCase(u, h.case_id);
  return c ? { h, c } : {};
}
const merged = (h, c) => ({ ...h, case_no: c.case_no, petitioner: c.petitioner, respondent: c.respondent, court: c.court,
  court_hall: h.court_hall || c.court_hall, lawyer_name: c.lawyer_name });

app.post('/api/hearings', auth(...STAFF), wrap(async (req, res) => {
  const u = req.user, b = req.body || {};
  const c = await loadCase(u, b.case_id);
  if (!c || !canEdit(u, c)) return bad(res, 'notFound', 404);
  if (!isDate(b.date)) return bad(res, 'badDate');
  const h = { case_id: c.id, hearing_date: b.date, hearing_time: isTime(b.time) ? b.time : null, purpose: PURPOSES[b.purpose] ? b.purpose : 'arguments',
    court_hall: str(b.court_hall, 80) || c.court_hall, vc_link: /^https:\/\/\S+$/.test(String(b.vc_link || '')) ? str(b.vc_link, 500) : null };
  const [r] = await pool.query("INSERT INTO hearings (case_id, hearing_date, hearing_time, purpose, court_hall, vc_link, status, updated_by) VALUES (?, ?, ?, ?, ?, ?, 'scheduled', ?)",
    [h.case_id, h.hearing_date, h.hearing_time, h.purpose, h.court_hall, h.vc_link, u.id]);
  await audit(u.id, 'hearing.add', h.hearing_date, c.id);
  const full = merged({ ...h, id: r.insertId }, c);
  if (c.client_id) await notify([c.client_id], (lang) => M.nextDate(lang, full), { kind: 'hearing', link: `#/case/${c.id}` });
  if (c.lawyer_id !== u.id) await notify([c.lawyer_id], (lang) => M.nextDate(lang, full), { kind: 'hearing', link: `#/case/${c.id}` });
  res.json({ ok: true, id: r.insertId, warning: await awayWarning(c, full) });
}));

app.patch('/api/hearings/:id', auth(...STAFF), wrap(async (req, res) => {
  const u = req.user, b = req.body || {};
  const { h, c } = await loadHearing(u, req.params.id);
  if (!h || !canEdit(u, c)) return bad(res, 'notFound', 404);
  const next = { ...h };
  if (b.date !== undefined) { if (!isDate(b.date)) return bad(res, 'badDate'); next.hearing_date = b.date; }
  if (b.time !== undefined) next.hearing_time = isTime(b.time) ? b.time : null;
  if (b.purpose !== undefined && PURPOSES[b.purpose]) next.purpose = b.purpose;
  if (b.court_hall !== undefined) next.court_hall = str(b.court_hall, 80) || null;
  if (b.vc_link !== undefined) next.vc_link = /^https:\/\/\S+$/.test(String(b.vc_link || '')) ? str(b.vc_link, 500) : null;
  await pool.query('UPDATE hearings SET hearing_date = ?, hearing_time = ?, purpose = ?, court_hall = ?, vc_link = ?, updated_by = ? WHERE id = ?',
    [next.hearing_date, next.hearing_time, next.purpose, next.court_hall, next.vc_link, u.id, h.id]);
  const moved = next.hearing_date !== h.hearing_date || (next.hearing_time || '') !== (h.hearing_time || '');
  await audit(u.id, moved ? 'hearing.move' : 'hearing.edit', moved ? `${h.hearing_date} → ${next.hearing_date}` : next.hearing_date, c.id);
  if (moved && h.status === 'scheduled') {
    const full = merged(next, c);
    const people = [c.client_id, c.lawyer_id !== u.id ? c.lawyer_id : null];
    await notify(people, (lang) => M.moved(lang, full, h.hearing_date), { kind: 'moved', link: `#/case/${c.id}` });
  }
  res.json({ ok: true, warning: moved && h.status === 'scheduled' ? await awayWarning(c, merged(next, c)) : null });
}));

// Record what happened at a hearing, and the next date the court gave.
app.post('/api/hearings/:id/outcome', auth(...STAFF), wrap(async (req, res) => {
  const u = req.user, b = req.body || {};
  const { h, c } = await loadHearing(u, req.params.id);
  if (!h || !canEdit(u, c)) return bad(res, 'notFound', 404);
  const status = ['held', 'adjourned'].includes(b.status) ? b.status : 'held';
  const outcome = str(b.outcome, 2000);
  if (!outcome) return bad(res, 'missingFields');
  if (b.next_date && !isDate(b.next_date)) return bad(res, 'badDate');
  await pool.query('UPDATE hearings SET status = ?, outcome = ?, updated_by = ? WHERE id = ?', [status, outcome, u.id, h.id]);
  if (STAGES[b.stage] && b.stage !== c.stage) await pool.query('UPDATE cases SET stage = ?, status = ?, disposed_on = IF(? = \'disposed\', COALESCE(disposed_on, ?), disposed_on) WHERE id = ?',
    [b.stage, b.stage === 'disposed' ? 'disposed' : c.status, b.stage, todayIST(), c.id]);
  if (b.stage === 'disposed' && RESULTS.includes(b.result)) await pool.query('UPDATE cases SET result = ? WHERE id = ?', [b.result, c.id]);
  await audit(u.id, 'hearing.outcome', `${h.hearing_date}: ${status}`, c.id);
  let nextId = null, warning = null;
  if (b.next_date) {
    const nh = { hearing_date: b.next_date, hearing_time: isTime(b.next_time) ? b.next_time : null,
      purpose: PURPOSES[b.next_purpose] ? b.next_purpose : h.purpose, court_hall: h.court_hall || c.court_hall, vc_link: h.vc_link };
    const [r] = await pool.query("INSERT INTO hearings (case_id, hearing_date, hearing_time, purpose, court_hall, vc_link, status, updated_by) VALUES (?, ?, ?, ?, ?, ?, 'scheduled', ?)",
      [c.id, nh.hearing_date, nh.hearing_time, nh.purpose, nh.court_hall, nh.vc_link, u.id]);
    nextId = r.insertId;
    const full = merged({ ...nh, id: nextId }, c);
    await notify([c.client_id, c.lawyer_id !== u.id ? c.lawyer_id : null], (lang) => M.nextDate(lang, full), { kind: 'hearing', link: `#/case/${c.id}` });
    warning = await awayWarning(c, full);
  }
  res.json({ ok: true, nextId, warning });
}));

app.post('/api/hearings/:id/notify-client', auth(...STAFF), wrap(async (req, res) => {
  const { h, c } = await loadHearing(req.user, req.params.id);
  if (!h || !canEdit(req.user, c)) return bad(res, 'notFound', 404);
  if (!c.client_id) return bad(res, 'noClient', 404);
  const day = { date: h.hearing_date, tomorrow: h.hearing_date === addDays(todayIST(), 1) };
  const n = await notify([c.client_id], (lang) => M.clientReminder(lang, merged(h, c), day), { kind: 'reminder', link: `#/case/${c.id}` });
  await audit(req.user.id, 'hearing.notify', h.hearing_date, c.id);
  res.json({ ok: true, sent: n });
}));

/* -------------------------------------------------------------- deadlines --- */
app.post('/api/cases/:id/deadlines', auth(...STAFF), wrap(async (req, res) => {
  const c = await loadCase(req.user, req.params.id);
  if (!c || !canEdit(req.user, c)) return bad(res, 'notFound', 404);
  const title = str(req.body?.title, 160);
  if (!title || !isDate(req.body?.due_date)) return bad(res, 'missingFields');
  await pool.query('INSERT INTO deadlines (case_id, title, due_date, created_by) VALUES (?, ?, ?, ?)', [c.id, title, req.body.due_date, req.user.id]);
  await audit(req.user.id, 'deadline.add', title, c.id);
  res.json({ ok: true });
}));
app.patch('/api/deadlines/:id', auth(...STAFF), wrap(async (req, res) => {
  const [[d]] = await pool.query('SELECT * FROM deadlines WHERE id = ?', [Number(req.params.id) || 0]);
  const c = d && await loadCase(req.user, d.case_id);
  if (!c || !canEdit(req.user, c)) return bad(res, 'notFound', 404);
  await pool.query('UPDATE deadlines SET done_at = ? WHERE id = ?', [req.body?.done ? new Date() : null, d.id]);
  await audit(req.user.id, req.body?.done ? 'deadline.done' : 'deadline.reopen', d.title, c.id);
  res.json({ ok: true });
}));

/* ------------------------------------------------ away days and free dates --- */
// Mark an advocate outstation (usually for one client's matter), on leave, or otherwise away.
app.post('/api/away', auth(...STAFF), wrap(async (req, res) => {
  const u = req.user, b = req.body || {};
  const userId = u.role === 'junior' ? u.id : Number(b.user_id) || (ADVOCATES.includes(u.role) ? u.id : 0);
  const [[who]] = await pool.query("SELECT id, name FROM users WHERE id = ? AND role IN ('senior','partner','junior') AND active = 1", [userId]);
  if (!who) return bad(res, 'missingFields');
  const from = b.from, to = b.to || b.from;
  if (!isDate(from) || !isDate(to) || to < from || daysBetween(from, to) > 31) return bad(res, 'badDate');
  const c = Number(b.case_id) ? await loadCase(u, b.case_id) : null;
  const a = { user_id: who.id, from_date: from, to_date: to, kind: AWAY_KINDS.includes(b.kind) ? b.kind : 'outstation',
    place: str(b.place, 160) || null, case_id: c?.id || null, case_no: c?.case_no || null, note: str(b.note, 500) || null };
  const [r] = await pool.query('INSERT INTO away (user_id, from_date, to_date, kind, place, case_id, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [a.user_id, a.from_date, a.to_date, a.kind, a.place, a.case_id, a.note, u.id]);
  await audit(u.id, 'away.add', `${who.name}: ${from}${to !== from ? ` → ${to}` : ''}`, a.case_id);
  const conflicts = await awayConflicts(a);
  if (conflicts.length) {
    await notify((await deskIds()).filter((id) => id !== u.id), (lang) => M.awayConflict(lang, who.name, a, conflicts),
      { kind: 'proxy', link: `#/calendar/${conflicts[0].hearing_date}`, dedupe: `away-conflict:${r.insertId}` });
  }
  if (who.id !== u.id) await notify([who.id], (lang) => M.awaySet(lang, a, u.name), { kind: 'away', link: `#/calendar/${from}` });
  res.json({ ok: true, id: r.insertId, conflicts: conflicts.map((h) => ({ id: h.id, case_id: h.case_id, case_no: h.case_no, hearing_date: h.hearing_date,
    court: h.court, purpose: h.purpose, vc: Boolean(h.vc_link) })) });
}));

app.delete('/api/away/:id', auth(...STAFF), wrap(async (req, res) => {
  const u = req.user;
  const [[a]] = await pool.query('SELECT a.*, us.name FROM away a JOIN users us ON us.id = a.user_id WHERE a.id = ?', [Number(req.params.id) || 0]);
  if (!a) return bad(res, 'notFound', 404);
  if (!awayView(u, a).can_remove) return bad(res, 'forbidden', 403);
  await pool.query('DELETE FROM away WHERE id = ?', [a.id]);
  await audit(u.id, 'away.remove', `${a.name}: ${a.from_date}${a.to_date !== a.from_date ? ` → ${a.to_date}` : ''}`, a.case_id);
  res.json({ ok: true });
}));

// The dates an advocate can offer the court: each court day is free, light (a little, in the same court), busy or away.
app.get('/api/free-dates', auth(...STAFF), wrap(async (req, res) => {
  const u = req.user, today = todayIST();
  const [[lw]] = await pool.query("SELECT id, name, color FROM users WHERE id = ? AND role IN ('senior','partner','junior') AND active = 1",
    [Number(req.query.lawyer) || u.id]);
  if (!lw) return bad(res, 'missingFields');
  const from = isDate(req.query.from) && req.query.from > today ? req.query.from : addDays(today, 1);
  const to = addDays(from, Math.min(Math.max(Number(req.query.days) || 42, 7), 84) - 1);
  const court = str(req.query.court, 160);
  const details = lw.id === u.id || LEADS.includes(u.role) || u.role === 'clerk';
  const [hs] = await pool.query(`SELECT h.id, h.hearing_date, h.hearing_time, h.purpose, c.court, c.case_no FROM hearings h JOIN cases c ON c.id = h.case_id
    WHERE c.lawyer_id = ? AND c.status = 'active' AND h.status = 'scheduled' AND h.hearing_date BETWEEN ? AND ? AND h.id <> ?
    ORDER BY h.hearing_date, h.hearing_time IS NULL, h.hearing_time`, [lw.id, from, to, Number(req.query.exclude) || 0]);
  const away = await awayIn(from, to, [lw.id]);
  const [dls] = await pool.query(`SELECT d.due_date, COUNT(*) n FROM deadlines d JOIN cases c ON c.id = d.case_id
    WHERE c.lawyer_id = ? AND d.done_at IS NULL AND d.due_date BETWEEN ? AND ? GROUP BY d.due_date`, [lw.id, from, to]);
  const days = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (weekday(d) === 0) continue;   // courts do not sit on Sundays
    const list = hs.filter((h) => h.hearing_date === d);
    const a = away.find((x) => x.from_date <= d && x.to_date >= d);
    const courts = [...new Set(list.map((h) => h.court))];
    const same = court ? list.filter((h) => h.court === court).length : 0;
    const elsewhere = court ? list.length - same : courts.length > 1;
    days.push({
      date: d, n: list.length, same, courts, deadlines: Number(dls.find((x) => x.due_date === d)?.n || 0),
      status: a ? 'away' : !list.length ? 'free' : list.length <= 2 && !elsewhere ? 'light' : 'busy',
      away: a ? { kind: a.kind, place: a.place, case_no: details ? a.case_no : null } : null,
      cases: details ? list.map((h) => ({ case_no: h.case_no, court: h.court, time: h.hearing_time, purpose: h.purpose })) : undefined,
    });
  }
  // offer the first free days, and a light day or two in the same court (the advocate is there anyway)
  const best = [...days.filter((x) => x.status === 'free').slice(0, 3), ...days.filter((x) => x.status === 'light' && (!court || x.same)).slice(0, 2)]
    .map((x) => x.date).sort();
  res.json({ lawyer: lw, from, to, court: court || null, days, best });
}));

// Who in the chamber could appear on a given day (for a proxy): free first, away last.
app.get('/api/availability', auth(...STAFF), wrap(async (req, res) => {
  const date = isDate(req.query.date) ? req.query.date : todayIST();
  const [people] = await pool.query(`SELECT u.id, u.name, u.color, u.role, COUNT(h.id) AS n,
      GROUP_CONCAT(DISTINCT CASE WHEN h.id IS NOT NULL THEN c.court END SEPARATOR '|') AS courts
    FROM users u LEFT JOIN cases c ON c.lawyer_id = u.id AND c.status = 'active'
    LEFT JOIN hearings h ON h.case_id = c.id AND h.status = 'scheduled' AND h.hearing_date = ?
    WHERE u.role IN ('senior','partner','junior') AND u.active = 1 GROUP BY u.id`, [date]);
  const away = await awayIn(date, date);
  const out = people.map((p) => {
    const a = away.find((x) => x.user_id === p.id);
    return { id: p.id, name: p.name, color: p.color, role: p.role, n: Number(p.n), courts: p.courts ? p.courts.split('|') : [], away: a ? { kind: a.kind, place: a.place } : null };
  }).sort((x, y) => Number(Boolean(x.away)) - Number(Boolean(y.away)) || x.n - y.n || x.name.localeCompare(y.name));
  res.json({ date, people: out });
}));

/* ---------------------------------------------- law library and drafting (pro) --- */
const withTemplates = (r) => ({ ...r, results: r.results.map((x) => ({ ...x, templates: templatesFor(x.id) })) });
app.get('/api/library', auth(...STAFF), pro, (req, res) => res.json({ acts: lib.acts() }));
app.get('/api/lawmap', auth(...STAFF), pro, (req, res) => res.json({ region: REGION.id, subjects: lawMapFor(REGION.id) }));
app.get('/api/library/search', auth(...STAFF), pro, (req, res) => {
  const acts = String(req.query.acts || '').split(',').filter((a) => /^[a-z]{2,6}$/.test(a)).slice(0, 12);
  res.json(withTemplates(lib.search(str(req.query.q, 200), { limit: 25, act: /^[a-z]{2,6}$/.test(String(req.query.act || '')) ? req.query.act : null, acts })));
});
app.get('/api/library/item/:id', auth(...STAFF), pro, (req, res) => {
  const it = lib.item(String(req.params.id));
  if (!it) return bad(res, 'notFound', 404);
  res.json({ ...it, templates: templatesFor(it.id) });
});
// The last day under an article of the Limitation Schedule (and the delay, if a filing date is given).
app.get('/api/library/limitation', auth(...STAFF), pro, (req, res) => {
  const q = req.query;
  const r = lib.limitationDue({ id: String(q.id || ''), row: Number(q.row) || 0, from: q.from, exclude: Number(q.exclude) || 0,
    filed: isDate(q.filed) ? q.filed : null, today: todayIST() });
  if (r.error) return res.status(400).json(r);
  res.json(r);
});
app.get('/api/library/:act/outline', auth(...STAFF), pro, (req, res) => {
  const o = lib.outline(String(req.params.act));
  if (!o) return bad(res, 'notFound', 404);
  res.json(o);
});
// the CPC routes of the first release, kept for links and the tests
app.get('/api/cpc/outline', auth(...STAFF), pro, (req, res) => res.json(lib.outline('cpc')));
app.get('/api/cpc/item/:id', auth(...STAFF), pro, (req, res) => {
  const it = lib.item(String(req.params.id));
  if (!it) return bad(res, 'notFound', 404);
  res.json({ ...it, templates: templatesFor(it.id) });
});
app.get('/api/cpc/search', auth(...STAFF), pro, (req, res) => res.json(withTemplates(lib.search(str(req.query.q, 200), { limit: 25, act: 'cpc' }))));
app.get('/api/templates', auth(...STAFF), pro, (req, res) => res.json({ categories: CATEGORIES, templates: TEMPLATES }));
// United States and United Kingdom: drafting templates that make a first draft from the case, then the usual editor, checks and approval
app.get('/api/intl-templates', auth(...STAFF), pro, (req, res) => res.json({ region: REGION.id, templates: intlList(REGION.id) }));
app.post('/api/intl-templates/:id/draft', auth(...STAFF), pro, wrap(async (req, res) => {
  const u = req.user, b = req.body || {};
  const c = await loadCase(u, b.case_id);
  if (!c || !canEdit(u, c)) return bad(res, 'notFound', 404);
  const s = await getSettings();
  const [[lw]] = await pool.query('SELECT name FROM users WHERE id = ?', [c.lawyer_id]);
  const out = buildIntl(REGION.id, String(req.params.id), { ...c, lawyer_name: lw ? lw.name : u.name, firm: s.chamber_name, firm_email: s.chamber_email || u.email,
    firm_address: [s.address, s.city, s.state].filter(Boolean).join(', '), firm_phone: s.phone, tz: await chamberTz() }, b.answers && typeof b.answers === 'object' ? b.answers : {});
  if (!out) return bad(res, 'notFound', 404);
  const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const body = out.text.split('\n').map((l) => `<p>${esc(l) || '&nbsp;'}</p>`).join('');
  const [r] = await pool.query("INSERT INTO drafts (case_id, template, lang, title, fields, body, created_by, updated_by) VALUES (?, 'general', 'en', ?, ?, ?, ?, ?)",
    [c.id, out.title.slice(0, 250), JSON.stringify({ intl: String(req.params.id) }), body, u.id, u.id]);
  await audit(u.id, 'draft.save', out.title, c.id);
  res.json({ ok: true, id: r.insertId });
}));

// Everything a draft fills in for this case: court, judge, parties, narrator, next date, free dates.
app.get('/api/drafting/:caseId', auth(...STAFF), pro, wrap(async (req, res) => {
  const c = await loadCase(req.user, req.params.caseId);
  if (!c) return bad(res, 'notFound', 404);
  res.json(await draftingContext(c, { freeDays: (lawyer, from, court) => bestFreeDays(lawyer, from, court) }));
}));

const draftRow = (d) => { const { approved_text, ...rest } = d; return { ...rest, fields: parse(d.fields), check: parse(d.check_json), check_json: undefined }; };
async function loadDraft(u, id) {
  const [[d]] = await pool.query('SELECT * FROM drafts WHERE id = ?', [Number(id) || 0]);
  const c = d && await loadCase(u, d.case_id);
  return c ? { d, c } : {};
}
app.get('/api/drafts', auth(...STAFF), pro, wrap(async (req, res) => {
  const where = [], params = [];
  if (Number(req.query.case)) { where.push('d.case_id = ?'); params.push(Number(req.query.case)); }
  if (req.user.role === 'junior') { where.push('c.lawyer_id = ?'); params.push(req.user.id); }
  const [rows] = await pool.query(`SELECT d.id, d.case_id, d.template, d.provision, d.lang, d.title, d.status, d.created_at, d.updated_at,
      c.case_no, c.petitioner, c.respondent, us.name AS updated_by_name
    FROM drafts d JOIN cases c ON c.id = d.case_id LEFT JOIN users us ON us.id = COALESCE(d.updated_by, d.created_by)
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY d.updated_at DESC LIMIT 100`, params);
  res.json({ drafts: rows });
}));
app.get('/api/drafts/:id', auth(...STAFF), pro, wrap(async (req, res) => {
  const { d } = await loadDraft(req.user, req.params.id);
  if (!d) return bad(res, 'notFound', 404);
  const [[ap]] = await pool.query('SELECT name FROM users WHERE id = ?', [d.approved_by || 0]);
  res.json({ draft: { ...draftRow(d), approved_by_name: ap ? ap.name : null } });
}));
const draftInput = (b) => ({
  lang: b.lang === 'hi' ? 'hi' : 'en', title: str(b.title, 250), provision: /^[a-z0-9:-]{1,40}$/.test(String(b.provision || '')) ? b.provision : null,
  fields: JSON.stringify(b.fields && typeof b.fields === 'object' ? b.fields : {}).slice(0, 60_000),
  body: typeof b.body === 'string' && b.body.length ? b.body.slice(0, 400_000) : null,
});
app.post('/api/drafts', auth(...STAFF), pro, wrap(async (req, res) => {
  const u = req.user, b = req.body || {};
  const c = await loadCase(u, b.case_id);
  if (!c || !canEdit(u, c)) return bad(res, 'notFound', 404);
  if (!TEMPLATES.some((t) => t.id === b.template)) return bad(res, 'badRequest');
  const f = draftInput(b);
  if (!f.title) return bad(res, 'missingFields');
  const [r] = await pool.query('INSERT INTO drafts (case_id, template, provision, lang, title, fields, body, created_by, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [c.id, b.template, f.provision, f.lang, f.title, f.fields, f.body, u.id, u.id]);
  await audit(u.id, 'draft.save', f.title, c.id);
  res.json({ ok: true, id: r.insertId });
}));
app.patch('/api/drafts/:id', auth(...STAFF), pro, wrap(async (req, res) => {
  const u = req.user;
  const { d, c } = await loadDraft(u, req.params.id);
  if (!d || !canEdit(u, c)) return bad(res, 'notFound', 404);
  const b = req.body || {};
  const f = draftInput({ lang: b.lang ?? d.lang, title: b.title ?? d.title, provision: b.provision ?? d.provision,
    fields: b.fields ?? parse(d.fields), body: b.body !== undefined ? b.body : d.body });
  const changed = f.body !== d.body || f.fields !== (d.fields || '{}') || f.lang !== d.lang;
  await pool.query(`UPDATE drafts SET lang = ?, title = ?, provision = ?, fields = ?, body = ?, updated_by = ?${changed ? ", status = 'draft'" : ''} WHERE id = ?`,
    [f.lang, f.title || d.title, f.provision, f.fields, f.body, u.id, d.id]);
  await audit(u.id, 'draft.save', `${f.title || d.title}${changed && d.status === 'approved' ? ' (changed after approval: approval withdrawn)' : ''}`, c.id);
  res.json({ ok: true, status: changed ? 'draft' : d.status });
}));
app.delete('/api/drafts/:id', auth(...STAFF), pro, wrap(async (req, res) => {
  const u = req.user;
  const { d, c } = await loadDraft(u, req.params.id);
  if (!d) return bad(res, 'notFound', 404);
  if (d.created_by !== u.id && !LEADS.includes(u.role)) return bad(res, 'forbidden', 403);
  await pool.query('DELETE FROM drafts WHERE id = ?', [d.id]);
  await audit(u.id, 'draft.delete', d.title, c.id);
  res.json({ ok: true });
}));

/* ---------------------------------------------- checking and approving a draft --- */
// The checks and the approval are on the exact text of the draft as printed (sent by the editor), kept by its fingerprint:
// change one word and the draft goes back to 'draft'. What was approved is kept word for word.
const shaText = (t) => crypto.createHash('sha256').update(String(t), 'utf8').digest('hex');
const draftText = (b) => (typeof b.text === 'string' ? b.text.slice(0, 400_000) : '');
async function knownDates(caseId) {
  const [h] = await pool.query("SELECT DATE_FORMAT(hearing_date, '%Y-%m-%d') d FROM hearings WHERE case_id = ?", [caseId]);
  return h.map((x) => x.d);
}
app.post('/api/drafts/:id/check', auth(...STAFF), pro, wrap(async (req, res) => {
  const u = req.user;
  const { d, c } = await loadDraft(u, req.params.id);
  if (!d || !canEdit(u, c)) return bad(res, 'notFound', 404);
  const text = draftText(req.body || {});
  if (!text.trim()) return bad(res, 'missingFields');
  const sha = shaText(text);
  const own = checkDraft(text, c, { dates: await knownDates(c.id), region: REGION.id });
  const prev = parse(d.check_json) || {};
  const check = { own: { ...own, at: new Date().toISOString(), by: u.name }, ai: prev.ai && prev.ai.sha === sha ? prev.ai : null, sha };
  const status = d.status === 'approved' && d.approved_sha === sha ? 'approved' : 'checked';
  await pool.query('UPDATE drafts SET status = ?, check_json = ?, check_sha = ?, checked_by = ?, checked_at = NOW() WHERE id = ?', [status, JSON.stringify(check), sha, u.id, d.id]);
  await audit(u.id, 'draft.check', `${d.title}: ${own.counts.error} to fix, ${own.counts.warn} to look at`, c.id);
  res.json({ ok: true, status, check });
}));
// the second opinion: another AI reads the draft against the case record and lists problems (it does not rewrite)
app.post('/api/drafts/:id/aicheck', auth(...STAFF), pro3, wrap(async (req, res) => {
  const u = req.user;
  if (limited(`ai:${u.id}`, 60, 60 * 60_000)) return bad(res, 'tooMany', 429);
  const { d, c } = await loadDraft(u, req.params.id);
  if (!d || !canEdit(u, c)) return bad(res, 'notFound', 404);
  const text = draftText(req.body || {});
  if (!text.trim()) return bad(res, 'missingFields');
  const sha = shaText(text);
  const pick = await aiPick(u);
  if (pick.err) return bad(res, pick.err, pick.code || 400);
  const [docs] = await pool.query("SELECT title, doc_date, LEFT(ocr, 6000) ocr FROM documents WHERE case_id = ? AND ocr IS NOT NULL ORDER BY id DESC LIMIT 4", [c.id]);
  const [hs] = await pool.query("SELECT DATE_FORMAT(hearing_date, '%d.%m.%Y') d, purpose, status FROM hearings WHERE case_id = ? ORDER BY hearing_date", [c.id]);
  const record = [`Case number: ${c.case_no}`, `Court: ${c.court}`, `Petitioner/plaintiff: ${c.petitioner}`, `Respondent/defendant: ${c.respondent}`,
    c.case_type ? `Type: ${c.case_type}` : '', c.stage ? `Stage: ${c.stage}` : '', c.notes ? `Notes: ${String(c.notes).slice(0, 2000)}` : '',
    hs.length ? `Hearings: ${hs.map((h) => `${h.d} ${h.purpose || ''} (${h.status})`).join('; ')}` : '',
    ...docs.map((x) => `Document "${x.title}"${x.doc_date ? ` dated ${x.doc_date}` : ''}:
<<<
${x.ocr}
>>>`)].filter(Boolean).join('\n');
  try {
    const law = promptBlock(REGION.id, [c.case_type, c.court, record.slice(0, 3000), String(text || '').slice(0, 6000)].join(' '));
    const { text: out, usage } = await complete(pick.cfg, pick.key, VERIFY_SYSTEM, `THE CASE RECORD:
${record}
${law ? `\n${law}\n` : ''}
THE DRAFT:
<<<
${text.slice(0, 60_000)}
>>>`, 3000);
    await aiRecord(u, c, pick, 'check', usage);
    const findings = parseVerify(out);
    const prev = parse(d.check_json) || {};
    const ai = { findings, sha, model: pick.cfg.model, provider: pick.name, at: new Date().toISOString(), by: u.name };
    const check = { ...(prev.sha === sha ? prev : { own: null, sha }), ai };
    await pool.query('UPDATE drafts SET check_json = ? WHERE id = ?', [JSON.stringify(check), d.id]);
    await audit(u.id, 'draft.aicheck', `${d.title}: ${pick.name} ${pick.cfg.model}, ${findings.length} point(s)`, c.id);
    res.json({ ok: true, check });
  } catch (e) { aiErr(res, e); }
}));
// approval: only an advocate of the chamber, only on text that was checked as it stands, with no error left open
app.post('/api/drafts/:id/approve', auth('senior', 'partner', 'junior'), pro, wrap(async (req, res) => {
  const u = req.user, b = req.body || {};
  const { d, c } = await loadDraft(u, req.params.id);
  if (!d || !canEdit(u, c)) return bad(res, 'notFound', 404);
  const text = draftText(b), sha = shaText(text);
  const check = parse(d.check_json);
  if (!text.trim() || !check || !check.own || d.check_sha !== sha) return bad(res, 'draftCheckFirst');
  if (check.own.counts.error > 0) return bad(res, 'draftHasErrors');
  if ((check.own.counts.warn > 0 || (check.ai && check.ai.findings.length)) && !b.accept) return bad(res, 'draftAcceptWarnings');
  await pool.query("UPDATE drafts SET status = 'approved', approved_by = ?, approved_at = NOW(), approved_sha = ?, approved_text = ? WHERE id = ?", [u.id, sha, text, d.id]);
  await audit(u.id, 'draft.approve', `${d.title} (fingerprint ${sha.slice(0, 12)}; ${check.own.counts.warn} point(s) accepted${check.ai ? `, second check by ${check.ai.provider}` : ''})`, c.id);
  res.json({ ok: true, status: 'approved', approved_by_name: u.name, sha });
}));
app.post('/api/drafts/:id/unapprove', auth('senior', 'partner', 'junior'), pro, wrap(async (req, res) => {
  const u = req.user;
  const { d, c } = await loadDraft(u, req.params.id);
  if (!d || !canEdit(u, c)) return bad(res, 'notFound', 404);
  await pool.query("UPDATE drafts SET status = 'checked' WHERE id = ? AND status = 'approved'", [d.id]);
  await audit(u.id, 'draft.unapprove', d.title, c.id);
  res.json({ ok: true, status: 'checked' });
}));

/* ------------------------------------------- certified copy applications (प्रमाणित प्रतिलिपि) --- */
const own = (o) => { let d = {}; try { d = JSON.parse(o.data); } catch { /* bad row */ }
  return { key: `own.${o.id}`, id: o.id, group: 'own', place: d.place || '', place_hi: d.place_hi || d.place || '', label: d.label || '', lines: d.lines || ['', '', ''], court: d.court || '', created_by: o.created_by }; };
const copyText = (v, n) => String(v ?? '').trim().slice(0, n);
function copyInput(b) {
  const rows = (Array.isArray(b.rows) ? b.rows : []).slice(0, 12).map((r) => ({
    case_no: copyText(r.case_no, 120), date: copyText(r.date, 40), court: copyText(r.court, 400), parties: copyText(r.parties, 600),
    wanted: copyText(r.wanted, 600), purpose: copyText(r.purpose, 200) }));
  return { urgent: Boolean(b.urgent), ticket: b.ticket !== false, rev_note: Boolean(b.rev_note), lines: (Array.isArray(b.lines) ? b.lines : []).slice(0, 4).map((x) => copyText(x, 300)),
    date_label: copyText(b.date_label, 60), place: copyText(b.place, 80), date: copyText(b.date, 20), mobile: copyText(b.mobile, 20),
    applicant: copyText(b.applicant, 200), per_page: Number(b.per_page) === 2 ? 2 : 1, rows,
    // a late copy: when it was asked for, in which category, and the first appeal (to whom, the ticket, anything else enclosed)
    submitted_on: /^\d{4}-\d{2}-\d{2}$/.test(b.submitted_on || '') ? b.submitted_on : '', category: b.category === 'urgent' ? 'urgent' : 'ordinary',
    appeal_office: copyText(b.appeal_office, 60), appeal_lines: (Array.isArray(b.appeal_lines) ? b.appeal_lines : []).slice(0, 3).map((x) => copyText(x, 300)),
    appeal_ticket: copyText(b.appeal_ticket, 20), appeal_more: copyText(b.appeal_more, 200),
    // tracking: the copy received, the appeal filed (dates)
    received_on: /^\d{4}-\d{2}-\d{2}$/.test(b.received_on || '') ? b.received_on : '',
    appeal_on: /^\d{4}-\d{2}-\d{2}$/.test(b.appeal_on || '') ? b.appeal_on : '' };
}
async function copyAccess(u, row) {
  if (!row) return false;
  if (row.user_id === u.id || LEADS.includes(u.role)) return true;
  if (u.role === 'detective') return false;
  return row.case_id ? Boolean(await loadCase(u, row.case_id)) : false;
}
app.get('/api/copies', auth(...COPY_ROLES), pro, wrap(async (req, res) => {
  const u = req.user;
  const [mine] = await pool.query(`SELECT r.id, r.title, r.case_id, r.spot_id, r.office_key, r.updated_at, r.data, c.case_no FROM copy_requests r
    LEFT JOIN cases c ON c.id = r.case_id WHERE ${LEADS.includes(u.role) ? '1' : 'r.user_id = ?'} ORDER BY r.updated_at DESC LIMIT 50`, [u.id]);
  const [custom] = await pool.query('SELECT id, created_by, data FROM copy_offices ORDER BY id');
  const [favs] = await pool.query('SELECT office_key FROM copy_favs WHERE user_id = ? ORDER BY created_at', [u.id]);
  const [tpls] = await pool.query('SELECT id, name, office_key, data FROM copy_templates WHERE user_id = ? ORDER BY name', [u.id]);
  const track = (r) => { let x = {}; try { x = JSON.parse(r.data); } catch { /* old row */ }
    const row = (x.rows || [])[0] || {};
    // what a quick look at the list shows: the office it goes to and the first case in it
    return { ...r, data: undefined, submitted_on: x.submitted_on || '', category: x.category || 'ordinary', received_on: x.received_on || '', appeal_on: x.appeal_on || '',
      peek: { office: (x.lines || [])[1] || '', urgent: Boolean(x.urgent), rows: (x.rows || []).length, case_no: row.case_no || '', date: row.date || '',
        parties: row.parties || '', wanted: row.wanted || '', purpose: row.purpose || '' } }; };
  res.json({ offices: [...OFFICES, ...custom.map(own)], groups: OFFICE_GROUPS, favs: favs.map((f) => f.office_key),
    wanted: COPY_WANTED, purpose: COPY_PURPOSE, requests: mine.map(track),
    templates: tpls.map((x) => ({ id: x.id, name: x.name, office_key: x.office_key, data: JSON.parse(x.data) })) });
}));
// a saved template: the form without what changes each time (case number, date, parties, purpose); per person
app.post('/api/copies/templates', auth(...COPY_ROLES), pro, wrap(async (req, res) => {
  const b = req.body || {};
  const name = copyText(b.name, 120);
  if (!name) return bad(res, 'missingFields');
  const d = copyInput(b);
  d.rows = d.rows.map((r) => ({ ...r, case_no: '', date: '', parties: '', purpose: '' }));   // filled in each time
  delete d.date;
  d.submitted_on = ''; d.received_on = ''; d.appeal_on = '';   // a template keeps the appeal's office and ticket, never one application's dates
  const [[dup]] = await pool.query('SELECT id FROM copy_templates WHERE user_id = ? AND name = ?', [req.user.id, name]);
  if (dup) await pool.query('UPDATE copy_templates SET office_key = ?, data = ? WHERE id = ?', [copyText(b.office_key, 60) || null, JSON.stringify(d), dup.id]);
  else await pool.query('INSERT INTO copy_templates (user_id, name, office_key, data) VALUES (?, ?, ?, ?)', [req.user.id, name, copyText(b.office_key, 60) || null, JSON.stringify(d)]);
  res.json({ ok: true, replaced: Boolean(dup) });
}));
app.delete('/api/copies/templates/:id(\\d+)', auth(...COPY_ROLES), pro, wrap(async (req, res) => {
  await pool.query('DELETE FROM copy_templates WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
  res.json({ ok: true });
}));
// what a new application can take from a case or a capture
app.get('/api/copies/prefill', auth(...COPY_ROLES), pro, wrap(async (req, res) => {
  let c = null, spot = null;
  if (Number(req.query.spot)) {
    const x = await loadSpot(req.user, req.query.spot);
    if (!x) return bad(res, 'notFound', 404);
    spot = { id: x.s.id, ref_no: x.s.ref_no || '' };
    c = x.c && !x.field ? x.c : null;
  } else if (Number(req.query.case)) {
    c = await loadCase(req.user, req.query.case);
    if (!c) return bad(res, 'notFound', 404);
  }
  const [[me]] = await pool.query('SELECT name, phone FROM users WHERE id = ?', [req.user.id]);
  res.json({ spot, case: c ? { id: c.id, case_no: c.case_no, court: c.court, petitioner: c.petitioner, respondent: c.respondent } : null,
    me: { name: me ? me.name : '', phone: me ? me.phone || '' : '' } });
}));
app.get('/api/copies/:id(\\d+)', auth(...COPY_ROLES), pro, wrap(async (req, res) => {
  const [[r]] = await pool.query('SELECT * FROM copy_requests WHERE id = ?', [req.params.id]);
  if (!(await copyAccess(req.user, r))) return bad(res, 'notFound', 404);
  res.json({ request: { ...r, data: JSON.parse(r.data) } });
}));
app.post('/api/copies', auth(...COPY_ROLES), pro, wrap(async (req, res) => {
  const u = req.user, b = req.body || {};
  let caseId = Number(b.case_id) || null, spotId = Number(b.spot_id) || null;
  if (caseId && (u.role === 'detective' || !(await loadCase(u, caseId)))) caseId = null;
  if (spotId && !(await loadSpot(u, spotId))) spotId = null;
  const d = copyInput(b);
  const title = copyText(b.title, 250) || d.rows.map((r) => r.case_no).filter(Boolean).join(', ') || 'प्रमाणित प्रतिलिपि आवेदन';
  const [r] = await pool.query('INSERT INTO copy_requests (user_id, case_id, spot_id, office_key, title, data) VALUES (?, ?, ?, ?, ?, ?)',
    [u.id, caseId, spotId, copyText(b.office_key, 60) || null, title, JSON.stringify(d)]);
  await audit(u.id, 'copy.create', title, caseId);
  res.json({ id: r.insertId });
}));
app.put('/api/copies/:id(\\d+)', auth(...COPY_ROLES), pro, wrap(async (req, res) => {
  const u = req.user, b = req.body || {};
  const [[r]] = await pool.query('SELECT * FROM copy_requests WHERE id = ?', [req.params.id]);
  if (!(await copyAccess(u, r))) return bad(res, 'notFound', 404);
  const d = copyInput(b);
  const title = copyText(b.title, 250) || d.rows.map((x) => x.case_no).filter(Boolean).join(', ') || r.title;
  // linked to a case, or left independent; a detective cannot link (they do not see the chamber's cases)
  let caseId = r.case_id;
  if ('case_id' in b && u.role !== 'detective') {
    caseId = Number(b.case_id) || null;
    if (caseId && !(await loadCase(u, caseId))) return bad(res, 'notFound', 404);
    if (caseId !== r.case_id) await audit(u.id, caseId ? 'copy.link' : 'copy.unlink', title, caseId || r.case_id);
  }
  await pool.query('UPDATE copy_requests SET office_key = ?, case_id = ?, title = ?, data = ? WHERE id = ?',
    [copyText(b.office_key, 60) || null, caseId, title, JSON.stringify(d), r.id]);
  res.json({ ok: true });
}));
app.delete('/api/copies/:id(\\d+)', auth(...COPY_ROLES), pro, wrap(async (req, res) => {
  const u = req.user;
  const [[r]] = await pool.query('SELECT * FROM copy_requests WHERE id = ?', [req.params.id]);
  if (!r || (r.user_id !== u.id && !LEADS.includes(u.role))) return bad(res, 'notFound', 404);
  await pool.query('DELETE FROM copy_requests WHERE id = ?', [r.id]);
  await audit(u.id, 'copy.delete', r.title, r.case_id);
  res.json({ ok: true });
}));
app.post('/api/copies/favs', auth(...COPY_ROLES), pro, wrap(async (req, res) => {
  const key = copyText((req.body || {}).key, 60);
  if (!key) return bad(res, 'badRequest');
  if (req.body.on) await pool.query('INSERT IGNORE INTO copy_favs (user_id, office_key) VALUES (?, ?)', [req.user.id, key]);
  else await pool.query('DELETE FROM copy_favs WHERE user_id = ? AND office_key = ?', [req.user.id, key]);
  res.json({ ok: true });
}));
// an office the chamber adds (a detective may not: the list is the chamber's)
app.post('/api/copies/offices', auth(...STAFF), pro, wrap(async (req, res) => {
  const b = req.body || {};
  const lines = (Array.isArray(b.lines) ? b.lines : []).slice(0, 3).map((x) => copyText(x, 300));
  const label = copyText(b.label, 120);
  if (!label || !lines.some(Boolean)) return bad(res, 'missingFields');
  const data = { label, place: copyText(b.place, 80), place_hi: copyText(b.place_hi, 80), lines, court: copyText(b.court, 300) };
  const [r] = await pool.query('INSERT INTO copy_offices (created_by, data) VALUES (?, ?)', [req.user.id, JSON.stringify(data)]);
  await pool.query('INSERT IGNORE INTO copy_favs (user_id, office_key) VALUES (?, ?)', [req.user.id, `own.${r.insertId}`]);
  await audit(req.user.id, 'copy.office', label);
  res.json({ key: `own.${r.insertId}` });
}));
app.delete('/api/copies/offices/:id(\\d+)', auth(...STAFF), pro, wrap(async (req, res) => {
  const [[o]] = await pool.query('SELECT * FROM copy_offices WHERE id = ?', [req.params.id]);
  if (!o || (o.created_by !== req.user.id && !LEADS.includes(req.user.role))) return bad(res, 'notFound', 404);
  await pool.query('DELETE FROM copy_offices WHERE id = ?', [o.id]);
  await pool.query('DELETE FROM copy_favs WHERE office_key = ?', [`own.${o.id}`]);
  res.json({ ok: true });
}));

// A person's drafting details: staff edit a client's (for a case they can see); advocates their own.
const PROFILE_KEYS = ['relation', 'relative', 'age', 'occupation', 'occupation_hi', 'address', 'address_hi', 'capacity', 'capacity_hi', 'enrolment'];
app.patch('/api/people/:id/profile', auth(...STAFF), wrap(async (req, res) => {
  const u = req.user, id = Number(req.params.id) || 0;
  const [[p]] = await pool.query('SELECT id, role, name, profile FROM users WHERE id = ? AND active = 1', [id]);
  if (!p) return bad(res, 'notFound', 404);
  if (p.role === 'client') {
    const [own] = await pool.query('SELECT id, lawyer_id, client_id FROM cases WHERE client_id = ?', [p.id]);
    if (!own.some((c) => canEdit(u, c))) return bad(res, 'forbidden', 403);
  } else if (p.id !== u.id && !LEADS.includes(u.role)) return bad(res, 'forbidden', 403);
  const prof = parse(p.profile);
  for (const k of PROFILE_KEYS) {
    if (typeof req.body?.[k] === 'string') { const v = str(req.body[k], k.startsWith('address') ? 400 : 160); if (v) prof[k] = v; else delete prof[k]; }
  }
  if (prof.relation && !['S/o', 'D/o', 'W/o', 'H/o'].includes(prof.relation)) delete prof.relation;
  await pool.query('UPDATE users SET profile = ? WHERE id = ?', [JSON.stringify(prof), p.id]);
  await audit(u.id, 'profile.update', p.name);
  res.json({ ok: true, profile: prof });
}));

/* -------------------------------------------------------------- documents --- */
const ALLOWED = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', txt: 'text/plain',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', odt: 'application/vnd.oasis.opendocument.text' };
const INLINE = new Set(['application/pdf', 'image/jpeg', 'image/png', 'text/plain']);
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => { const d = path.join(UPLOAD_DIR, 'tmp'); fs.mkdirSync(d, { recursive: true }); cb(null, d); },
    filename: (req, file, cb) => cb(null, crypto.randomUUID()),
  }),
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, Boolean(ALLOWED[path.extname(file.originalname).slice(1).toLowerCase()])),
});

app.post('/api/cases/:id/documents', auth(), upload.single('file'), wrap(async (req, res) => {
  const u = req.user;
  const drop = () => req.file && fs.rm(req.file.path, { force: true }, () => {});
  const c = await loadCase(u, req.params.id);
  if (!c) { drop(); return bad(res, 'notFound', 404); }
  if (!req.file) return bad(res, 'badFile');
  const ext = path.extname(req.file.originalname).slice(1).toLowerCase();
  let hearingId = Number(req.body.hearing_id) || null;
  if (hearingId) {
    const [[h]] = await pool.query('SELECT id FROM hearings WHERE id = ? AND case_id = ?', [hearingId, c.id]);
    if (!h) hearingId = null;
  }
  const client = u.role === 'client';
  const shared = client ? 1 : (req.body.shared === '1' ? 1 : 0);
  const stored = `${crypto.randomUUID()}.${ext}`;
  fs.mkdirSync(path.join(UP(), String(c.id)), { recursive: true });
  fs.renameSync(req.file.path, path.join(UP(), String(c.id), stored));
  const title = str(req.body.title, 200) || req.file.originalname.replace(/\.[^.]+$/, '');
  const fileHash = sha256(fs.readFileSync(path.join(UP(), String(c.id), stored)));
  const [insDoc] = await pool.query(`INSERT INTO documents (case_id, hearing_id, title, file_name, stored, mime, size, shared, uploaded_by, folder, seq, doc_date, sha256)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  [c.id, hearingId, title, str(req.file.originalname, 200), stored, ALLOWED[ext], req.file.size, shared, u.id,
    FOLDERS.includes(req.body.folder) ? req.body.folder : 'other', await nextSeq(c.id), isDate(req.body.doc_date) ? req.body.doc_date : null, fileHash]);
  await audit(u.id, 'doc.upload', title, c.id);
  if (client) await notify([c.lawyer_id], (lang) => M.clientUpload(lang, c, title, u.name), { kind: 'document', link: `#/case/${c.id}` });
  else if (shared && c.client_id) await notify([c.client_id], (lang) => M.docShared(lang, c, title), { kind: 'document', link: `#/case/${c.id}` });
  res.json({ ok: true, id: insDoc.insertId });
}));

/** May this person open the document, and where is its file? A document of a case, or of an independent capture (no case yet). */
async function docAccess(u, d) {
  if (!d) return null;
  if (d.case_id && u.role !== 'detective') {
    const c = await loadCase(u, d.case_id);
    if (c && !(u.role === 'client' && !d.shared && d.uploaded_by !== u.id)) return { c, file: path.join(UP(), String(d.case_id), path.basename(d.stored)) };
  }
  // a photograph or report of a capture the person may see (an independent one, or one assigned to them)
  const m = ['photo', 'spot'].includes(d.source) ? docMeta(d.meta) || {} : {};
  const x = m.spot ? await loadSpot(u, m.spot) : null;
  return x ? { c: x.c, file: path.join(spotDir(x.s), path.basename(d.stored)) } : null;
}
app.get('/api/documents/:id', auth(), wrap(async (req, res) => {
  const u = req.user;
  const [[d]] = await pool.query('SELECT * FROM documents WHERE id = ?', [Number(req.params.id) || 0]);
  const acc = await docAccess(u, d);
  if (!acc) return bad(res, 'notFound', 404);
  const { file } = acc;
  if (!fs.existsSync(file)) return bad(res, 'notFound', 404);
  await audit(u.id, 'doc.view', d.title, d.case_id);
  res.set('Content-Type', d.mime);
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Content-Disposition', `${INLINE.has(d.mime) && req.query.download !== '1' ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(d.file_name)}`);
  fs.createReadStream(file).pipe(res);
}));

app.patch('/api/documents/:id', auth(...STAFF), wrap(async (req, res) => {
  const [[d]] = await pool.query('SELECT * FROM documents WHERE id = ?', [Number(req.params.id) || 0]);
  const c = d && await loadCase(req.user, d.case_id);
  if (!c || !canEdit(req.user, c)) return bad(res, 'notFound', 404);
  const b = req.body || {};
  // index details (title, folder, date, exhibit mark) and the order of the list
  if (b.title !== undefined || b.folder !== undefined || b.doc_date !== undefined || b.exhibit !== undefined) {
    await pool.query('UPDATE documents SET title = ?, folder = ?, doc_date = ?, exhibit = ? WHERE id = ?', [
      str(b.title, 200) || d.title, FOLDERS.includes(b.folder) ? b.folder : d.folder,
      b.doc_date === '' ? null : isDate(b.doc_date) ? b.doc_date : d.doc_date, b.exhibit === undefined ? d.exhibit : (str(b.exhibit, 30) || null), d.id]);
    await audit(req.user.id, 'doc.edit', d.title, c.id);
  }
  if (b.move === 'up' || b.move === 'down') {
    await renumber(c.id);
    const [[cur]] = await pool.query('SELECT seq FROM documents WHERE id = ?', [d.id]);
    const [[other]] = await pool.query(`SELECT id, seq FROM documents WHERE case_id = ? AND seq ${b.move === 'up' ? '<' : '>'} ? ORDER BY seq ${b.move === 'up' ? 'DESC' : 'ASC'} LIMIT 1`, [c.id, cur.seq]);
    if (other) {
      await pool.query('UPDATE documents SET seq = ? WHERE id = ?', [other.seq, d.id]);
      await pool.query('UPDATE documents SET seq = ? WHERE id = ?', [cur.seq, other.id]);
    }
  }
  if (b.shared !== undefined) {
    const shared = b.shared ? 1 : 0;
    await pool.query('UPDATE documents SET shared = ? WHERE id = ?', [shared, d.id]);
    await audit(req.user.id, shared ? 'doc.share' : 'doc.unshare', d.title, c.id);
    if (shared && !d.shared && c.client_id) await notify([c.client_id], (lang) => M.docShared(lang, c, d.title), { kind: 'document', link: `#/case/${c.id}` });
  }
  res.json({ ok: true });
}));

/* ------------------------------------------------- document index and scans (Pro 2) --- */
const FOLDERS = ['pleadings', 'evidence', 'orders', 'correspondence', 'identity', 'filings', 'other'];
const docMeta = (m) => { try { return m ? JSON.parse(m) : null; } catch { return null; } };
async function nextSeq(caseId) {
  const [[r]] = await pool.query('SELECT COALESCE(MAX(seq), 0) + 1 AS n FROM documents WHERE case_id = ?', [caseId]);
  return r.n;
}
// documents uploaded before the index existed get numbers in the order they came in
async function renumber(caseId) {
  const [rows] = await pool.query('SELECT id FROM documents WHERE case_id = ? ORDER BY seq IS NULL, seq, created_at, id', [caseId]);
  for (const [i, r] of rows.entries()) await pool.query('UPDATE documents SET seq = ? WHERE id = ?', [i + 1, r.id]);
}
async function indexRows(u, c) {
  await renumber(c.id);
  const client = u.role === 'client';
  const [rows] = await pool.query(`SELECT d.id, d.seq, d.title, d.folder, d.doc_date, d.pages, d.source, d.mime, d.size, d.sha256, d.exhibit, d.shared,
      d.status, d.meta, d.created_at, up.name AS uploaded_by_name FROM documents d LEFT JOIN users up ON up.id = d.uploaded_by
    WHERE d.case_id = ? ${client ? 'AND (d.shared = 1 OR d.uploaded_by = ?)' : ''} ORDER BY d.seq`, client ? [c.id, u.id] : [c.id]);
  return rows.map((r) => ({ ...r, meta: docMeta(r.meta) }));
}
app.get('/api/cases/:id/index', auth(), pro2, wrap(async (req, res) => {
  const c = await loadCase(req.user, req.params.id);
  if (!c) return bad(res, 'notFound', 404);
  res.json({ case: { id: c.id, case_no: c.case_no, petitioner: c.petitioner, respondent: c.respondent }, documents: await indexRows(req.user, c),
    folders: FOLDERS, ocr: await ocrAvailable(), queue: queueLength() });
}));
// the index as a spreadsheet (CSV with a byte-order mark, so Excel reads Hindi correctly)
app.get('/api/cases/:id/index.csv', auth(), pro2, wrap(async (req, res) => {
  const c = await loadCase(req.user, req.params.id);
  if (!c) return bad(res, 'notFound', 404);
  const rows = await indexRows(req.user, c);
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['Sr. No.', 'Document', 'Date of document', 'Folder', 'Pages', 'Source', 'Exhibit', 'Photographed / added on', 'Location (lat, lng)',
    'Added by', 'Shared with client', 'SHA-256 fingerprint'];
  const body = rows.map((r) => {
    const m = r.meta || {};
    const p0 = (m.pages || [])[0] || {};
    return [r.seq, r.title, r.doc_date || '', r.folder, r.pages || '', r.source === 'scan' ? 'Scanned (photo to PDF)' : 'Uploaded file', r.exhibit || '',
      p0.at || r.created_at, Number.isFinite(p0.lat) ? `${p0.lat.toFixed(5)}, ${p0.lng.toFixed(5)}` : '', r.uploaded_by_name || '', r.shared ? 'Yes' : 'No', r.sha256 || ''].map(q).join(',');
  });
  await audit(req.user.id, 'doc.index', c.case_no, c.id);
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`Documents - ${c.case_no}.csv`)}`);
  res.send(`\ufeff${[head.map(q).join(','), ...body].join('\r\n')}\r\n`);
}));
// is the stored file still the one that was saved? (fingerprint check)
app.get('/api/documents/:id/verify', auth(), wrap(async (req, res) => {
  const u = req.user;
  const [[d]] = await pool.query('SELECT * FROM documents WHERE id = ?', [Number(req.params.id) || 0]);
  const acc = await docAccess(u, d);
  if (!acc) return bad(res, 'notFound', 404);
  const { file } = acc;
  if (!fs.existsSync(file) || !d.sha256) return res.json({ ok: false, reason: d.sha256 ? 'missing' : 'none' });
  const now = sha256(fs.readFileSync(file));
  res.json({ ok: now === d.sha256, sha256: d.sha256, now });
}));
// find words inside the case's scanned documents (their recognised text)
app.get('/api/cases/:id/index/search', auth(), pro2, wrap(async (req, res) => {
  const c = await loadCase(req.user, req.params.id);
  if (!c) return bad(res, 'notFound', 404);
  const q = str(req.query.q, 80);
  if (!q || q.length < 2) return res.json({ hits: [] });
  const client = req.user.role === 'client';
  const [rows] = await pool.query(`SELECT id, seq, title, ocr FROM documents WHERE case_id = ? AND (ocr LIKE ? OR title LIKE ?) ${client ? 'AND (shared = 1 OR uploaded_by = ?)' : ''} ORDER BY seq LIMIT 30`,
    client ? [c.id, `%${q}%`, `%${q}%`, req.user.id] : [c.id, `%${q}%`, `%${q}%`]);
  res.json({ hits: rows.map((r) => {
    const i = (r.ocr || '').toLowerCase().indexOf(q.toLowerCase());
    const page = i >= 0 ? (r.ocr.slice(0, i).match(/--- page (\d+) ---/g) || []).length : null;
    return { id: r.id, seq: r.seq, title: r.title, page, snippet: i >= 0 ? r.ocr.slice(Math.max(0, i - 70), i + 90).replace(/\s+/g, ' ') : '' };
  }) });
}));

// Paper to PDF: page photos (JPEG/PNG) with when/where each was taken -> one searchable PDF, built in the background.
const scanUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => { const d = path.join(UPLOAD_DIR, 'tmp'); fs.mkdirSync(d, { recursive: true }); cb(null, d); },
    filename: (req, file, cb) => cb(null, crypto.randomUUID()),
  }),
  limits: { fileSize: 12 * 1024 * 1024, files: 30 },
  fileFilter: (req, file, cb) => cb(null, ['image/jpeg', 'image/png'].includes(file.mimetype)),
});
app.post('/api/cases/:id/scans', auth(...STAFF), pro2, scanUpload.array('pages', 30), wrap(async (req, res) => {
  const u = req.user;
  const files = req.files || [];
  const drop = () => files.forEach((f) => fs.rm(f.path, { force: true }, () => {}));
  const c = await loadCase(u, req.params.id);
  if (!c || !canEdit(u, c)) { drop(); return bad(res, 'notFound', 404); }
  if (!files.length) return bad(res, 'badFile');
  let meta = {};
  try { meta = JSON.parse(req.body.meta || '{}'); } catch { meta = {}; }
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : undefined);
  const pages = files.map((f, i) => {
    const m = (meta.pages || [])[i] || {};
    return { file: f.path, mime: f.mimetype, sha: sha256(fs.readFileSync(f.path)), at: typeof m.at === 'string' ? m.at.slice(0, 40) : null,
      lat: num(m.lat), lng: num(m.lng), acc: num(m.acc) };
  });
  const lang = ['eng', 'hin', 'eng+hin'].includes(req.body.lang) ? req.body.lang : 'eng+hin';
  const title = str(req.body.title, 200) || `Scanned document (${pages.length} page${pages.length > 1 ? 's' : ''})`;
  const seq = await nextSeq(c.id);
  const stored = `${crypto.randomUUID()}.pdf`;
  const record = { pages: pages.map(({ sha, at, lat, lng, acc }) => ({ sha, at, lat, lng, acc })), device: str(meta.device, 200), lang, by: u.name };
  const [r] = await pool.query(`INSERT INTO documents (case_id, title, file_name, stored, mime, size, shared, uploaded_by, folder, seq, doc_date, pages, source, meta, status)
    VALUES (?, ?, ?, ?, 'application/pdf', 0, ?, ?, ?, ?, ?, ?, 'scan', ?, 'processing')`,
  [c.id, title, `${title.replace(/[\\/:*?"<>|]+/g, '-').slice(0, 120)}.pdf`, stored, req.body.shared === '1' ? 1 : 0, u.id,
    FOLDERS.includes(req.body.folder) ? req.body.folder : 'evidence', seq, isDate(req.body.doc_date) ? req.body.doc_date : null, pages.length, JSON.stringify(record)]);
  const id = r.insertId;
  await audit(u.id, 'doc.scan', title, c.id);
  enqueue(async () => {
    const work = (fs.mkdirSync(path.join(UPLOAD_DIR, 'tmp'), { recursive: true }), fs.mkdtempSync(path.join(UPLOAD_DIR, 'tmp', 'scan-')));
    try {
      const ocr = await ocrAvailable();
      const pdf = await buildPdf(pages, { caseNo: c.case_no, seq, title, by: u.name, device: record.device, lang, ocr,
        docDate: isDate(req.body.doc_date) ? req.body.doc_date : null }, work);
      fs.mkdirSync(path.join(UP(), String(c.id)), { recursive: true });
      fs.writeFileSync(path.join(UP(), String(c.id), stored), pdf.buffer);
      await pool.query("UPDATE documents SET size = ?, sha256 = ?, ocr = ?, status = 'ready' WHERE id = ?", [pdf.buffer.length, sha256(pdf.buffer), pdf.text.slice(0, 500_000), id]);
      if (req.body.shared === '1' && c.client_id) await notify([c.client_id], (lng) => M.docShared(lng, c, title), { kind: 'document', link: `#/case/${c.id}` });
    } catch (e) {
      console.error('[scan] failed', id, e.message);
      await pool.query("UPDATE documents SET status = 'failed' WHERE id = ?", [id]);
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
      pages.forEach((p) => fs.rm(p.file, { force: true }, () => {}));
    }
  });
  res.json({ ok: true, id, seq, queue: queueLength() });
}));
// nginx asks this before it lets a browser stream audio to the private speech recogniser (narrator).
app.get('/api/asr/auth', auth(...STAFF), pro, (req, res) => res.status(204).end());
// A copy with the exhibit / annexure mark stamped on its first page (the stored file is not touched).
app.get('/api/documents/:id/stamped', auth(), pro2, wrap(async (req, res) => {
  const u = req.user;
  const [[d]] = await pool.query('SELECT * FROM documents WHERE id = ?', [Number(req.params.id) || 0]);
  const c = d && await loadCase(u, d.case_id);
  if (!c || (u.role === 'client' && !d.shared && d.uploaded_by !== u.id)) return bad(res, 'notFound', 404);
  const file = path.join(UP(), String(d.case_id), path.basename(d.stored));
  if (!fs.existsSync(file) || !mergeable(d.mime)) return bad(res, 'badFile');
  const buf = await stampedCopy(file, d.mime, d.exhibit, c.case_no, d.sha256);
  if (!buf) return bad(res, 'badFile');
  await audit(u.id, 'doc.view', d.title, c.id);
  res.set('Content-Type', 'application/pdf');
  res.set('Content-Disposition', `${req.query.download === '1' ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(`${d.title}${d.exhibit ? ` (${markText(d.exhibit)})` : ''}.pdf`)}`);
  res.send(buf);
}));
// A paper book: the chosen documents in the chosen order, with an index, page numbers, stamps and bookmarks.
app.post('/api/cases/:id/paperbook', auth(...STAFF), pro2, wrap(async (req, res) => {
  const u = req.user;
  const c = await loadCase(u, req.params.id);
  if (!c || !canEdit(u, c)) return bad(res, 'notFound', 404);
  const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).map(Number).filter(Boolean).slice(0, 200);
  if (!ids.length) return bad(res, 'missingFields');
  const [rows] = await pool.query("SELECT * FROM documents WHERE case_id = ? AND id IN (?) AND status = 'ready'", [c.id, ids]);
  const docs = ids.map((id) => rows.find((r) => r.id === id)).filter(Boolean).map((d) => ({
    title: d.title, exhibit: d.exhibit, doc_date: d.doc_date ? String(d.doc_date).slice(0, 10) : null,
    file: path.join(UP(), String(c.id), path.basename(d.stored)), mime: d.mime, sha: d.sha256 }));
  if (!docs.length) return bad(res, 'notFound', 404);
  const s = await getSettings();
  const title = str(req.body.title, 200) || `Paper book - ${c.case_no}`;
  const book = await paperBook(docs, { caseNo: c.case_no, parties: `${c.petitioner} v. ${c.respondent}`, court: `In the ${c.court}${s.city ? `, ${s.city}` : ''}`,
    title, position: req.body.position === 'top' ? 'top' : 'bottom', stamp: req.body.stamp !== false, by: u.name });
  const stored = `${crypto.randomUUID()}.pdf`;
  fs.mkdirSync(path.join(UP(), String(c.id)), { recursive: true });
  fs.writeFileSync(path.join(UP(), String(c.id), stored), book.buffer);
  const seq = await nextSeq(c.id);
  const meta = { bundle: book.rows, skipped: book.skipped, indexPages: book.indexPages, position: req.body.position === 'top' ? 'top' : 'bottom', by: u.name };
  const [r] = await pool.query(`INSERT INTO documents (case_id, title, file_name, stored, mime, size, shared, uploaded_by, folder, seq, pages, source, sha256, meta, status)
    VALUES (?, ?, ?, ?, 'application/pdf', ?, 0, ?, 'filings', ?, ?, 'bundle', ?, ?, 'ready')`,
  [c.id, title, `${title.replace(/[\/:*?"<>|]+/g, '-').slice(0, 120)}.pdf`, stored, book.buffer.length, u.id, seq, book.pages + book.indexPages, sha256(book.buffer), JSON.stringify(meta)]);
  await audit(u.id, 'doc.bundle', title, c.id);
  res.json({ ok: true, id: r.insertId, seq, pages: book.pages, indexPages: book.indexPages, skipped: book.skipped });
}));
/* ---------------------------------------------------------------- spot photographs (Pro 2) --- */
// One visit to a place photographed as evidence, for a case or on its own (Detective: an independent capture, linked to
// a case later). Each photo is fingerprinted (SHA-256) on the phone the moment it comes back from the phone's camera
// and sent at once; the server fingerprints it again (SHA-256, SHA-1, MD5), notes its own time, keeps the file unaltered
// and reads everything the camera wrote into it. Nothing is deleted: a photo not wanted in the report is "left out".
const SPOT_CHECKS = ['signedA', 'expertB', 'copied', 'kept', 'listed', 'witness'];
const spotUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => { const d = path.join(UPLOAD_DIR, 'tmp'); fs.mkdirSync(d, { recursive: true }); cb(null, d); },
    filename: (req, file, cb) => cb(null, crypto.randomUUID()),
  }),
  limits: { fileSize: 25 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, ['image/jpeg', 'image/png'].includes(file.mimetype)),
});
const numOrNull = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const okCoord = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat !== 0 || lng !== 0);
const isoOr = (v, d) => { const t = Date.parse(v); return Number.isFinite(t) && t > Date.parse('2000-01-01') ? new Date(t).toISOString() : d; };
const isoOrNull = (v) => isoOr(v, null);
// the calendar date of a moment, in the chamber's time zone
const istDate = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: zone.get() || zone.def, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
const hashOf = (alg, buf) => crypto.createHash(alg).update(buf).digest('hex');
const spotOut = (s) => ({ id: s.id, case_id: s.case_id, ref_no: s.ref_no, title: s.title, purpose: s.purpose, address: s.address, lat: s.subject_lat, lng: s.subject_lng,
  acc: s.subject_acc, how: s.subject_how, present: s.present, checks: docMeta(s.checks) || {}, report_id: s.report_id, created_at: s.created_at,
  assigned_to: s.assigned_to || null, assigned_at: s.assigned_at || null, brief: s.brief || null, due_date: s.due_date ? String(s.due_date).slice(0, 10) : null });
// where a capture's files are kept: in its case's folder, or (no case yet) in a folder of its own
const spotDir = (s) => (s.case_id ? path.join(UP(), String(s.case_id)) : path.join(UP(), 'detective', String(s.id)));
/**
 * A capture the person may see: of a case they can see, or an independent one they made (or any, for the chamber's leads),
 * or one assigned to them. "field" is the assignee's view: they take the photographs, write notes and make the report, but do
 * not see the case file, tick the court steps, assign or link it.
 */
async function loadSpot(u, id) {
  const [[s]] = await pool.query('SELECT * FROM spot_sets WHERE id = ?', [Number(id) || 0]);
  if (!s) return null;
  if (STAFF.includes(u.role)) {
    if (s.case_id) { const c = await loadCase(u, s.case_id); if (c) return { s, c, edit: canEdit(u, c), field: false }; }
    else if (s.created_by === u.id || LEADS.includes(u.role)) return { s, c: null, edit: true, field: false };
  } else if (u.role === 'detective' && !s.case_id && s.created_by === u.id) return { s, c: null, edit: true, field: false };
  // everyone else (a client too, even on their own case) only through a job assigned to them
  if (s.assigned_to !== u.id) return null;
  const [[c]] = s.case_id ? await pool.query('SELECT * FROM cases WHERE id = ?', [s.case_id]) : [[null]];
  return { s, c: c || null, edit: true, field: true };
}
async function spotPhotos(s) {
  const [rows] = await pool.query(`SELECT d.id, d.seq, d.title, d.file_name, d.stored, d.mime, d.size, d.sha256, d.meta, d.exhibit, d.created_at, up.name AS by_name
    FROM documents d LEFT JOIN users up ON up.id = d.uploaded_by WHERE d.case_id <=> ? AND d.source = 'photo' ORDER BY d.id`, [s.case_id]);
  return rows.map((r) => ({ ...r, meta: docMeta(r.meta) || {} })).filter((r) => r.meta.spot === s.id).sort((a, b) => a.meta.n - b.meta.n);
}
function spotFields(b) {
  const lat = numOrNull(b.lat), lng = numOrNull(b.lng);
  const has = okCoord(lat, lng);
  return { title: str(b.title, 200), purpose: str(b.purpose, 2000) || null, address: str(b.address, 1000) || null, present: str(b.present, 1000) || null,
    subject_lat: has ? lat : null, subject_lng: has ? lng : null, subject_acc: has ? numOrNull(b.acc) : null,
    subject_how: has && ['here', 'typed', 'link'].includes(b.how) ? b.how : null };
}
async function createSpot(u, caseId, b, res) {
  const f = spotFields(b || {});
  if (!f.title) return bad(res, 'missingFields');
  const ref = caseId ? null : str(b.ref_no, 80) || null;
  const [r] = await pool.query(`INSERT INTO spot_sets (case_id, ref_no, title, purpose, address, present, subject_lat, subject_lng, subject_acc, subject_how, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [caseId, ref, f.title, f.purpose, f.address, f.present, f.subject_lat, f.subject_lng, f.subject_acc, f.subject_how, u.id]);
  await audit(u.id, 'spot.add', f.title, caseId);
  return res.json({ ok: true, id: r.insertId, case_id: caseId });
}
app.get('/api/cases/:id/spots', auth(...STAFF), pro2, wrap(async (req, res) => {
  const c = await loadCase(req.user, req.params.id);
  if (!c) return bad(res, 'notFound', 404);
  const [sets] = await pool.query('SELECT * FROM spot_sets WHERE case_id = ? ORDER BY id DESC', [c.id]);
  const [docs] = await pool.query("SELECT meta FROM documents WHERE case_id = ? AND source = 'photo'", [c.id]);
  const count = {};
  for (const d of docs) { const m = docMeta(d.meta) || {}; if (m.spot) count[m.spot] = (count[m.spot] || 0) + 1; }
  res.json({ sets: sets.map((s) => ({ ...spotOut(s), photos: count[s.id] || 0 })) });
}));
app.post('/api/cases/:id/spots', auth(...STAFF), pro2, wrap(async (req, res) => {
  const c = await loadCase(req.user, req.params.id);
  if (!c || !canEdit(req.user, c)) return bad(res, 'notFound', 404);
  return createSpot(req.user, c.id, req.body, res);
}));
// Detective: every capture the person may see, with or without a case; and a new one, for a case or independent
app.get('/api/spots', auth(...SPOT_ROLES), pro2, wrap(async (req, res) => {
  const u = req.user;
  const [sets] = await pool.query(`SELECT s.*, c.case_no, a.name AS assignee FROM spot_sets s LEFT JOIN cases c ON c.id = s.case_id
    LEFT JOIN users a ON a.id = s.assigned_to ORDER BY s.id DESC LIMIT 500`);
  const [docs] = await pool.query("SELECT meta FROM documents WHERE source = 'photo'");
  const count = {};
  for (const d of docs) { const m = docMeta(d.meta) || {}; if (m.spot) count[m.spot] = (count[m.spot] || 0) + 1; }
  const sees = new Map(), out = [];
  for (const s of sets) {
    let ok = s.assigned_to === u.id;
    if (!ok && !STAFF.includes(u.role)) ok = u.role === 'detective' && !s.case_id && s.created_by === u.id;
    else if (!ok && s.case_id) { if (!sees.has(s.case_id)) sees.set(s.case_id, Boolean(await loadCase(u, s.case_id))); ok = sees.get(s.case_id); }
    else if (!ok) ok = s.created_by === u.id || LEADS.includes(u.role);
    if (ok) out.push({ ...spotOut(s), case_no: s.case_no || null, assignee: s.assignee || null, mine: s.assigned_to === u.id, photos: count[s.id] || 0 });
  }
  res.json({ sets: out });
}));
app.post('/api/spots', auth(...SPOT_ROLES), pro2, wrap(async (req, res) => {
  const b = req.body || {};
  if (req.user.role === 'client') return bad(res, 'forbidden', 403);   // a client only takes the photographs asked of them
  if (!b.case_id || req.user.role === 'detective') return createSpot(req.user, null, b, res);
  const c = await loadCase(req.user, b.case_id);
  if (!c || !canEdit(req.user, c)) return bad(res, 'notFound', 404);
  return createSpot(req.user, c.id, b, res);
}));
const ASSIGNABLE = [...STAFF, 'detective', 'client'];
// whom a capture can be given to, by name only (no titles): the chamber, the client of its case, and people added before
app.get('/api/spots/people', auth(...STAFF), pro2, wrap(async (req, res) => {
  const x = req.query.spot ? await loadSpot(req.user, req.query.spot) : null;
  const [rows] = await pool.query(`SELECT id, name, role FROM users WHERE active = 1 AND (role IN (?) OR role = 'detective' OR id = ?) ORDER BY name`,
    [STAFF, (x && x.c && x.c.client_id) || 0]);
  res.json({ people: rows.map((p) => ({ id: p.id, name: p.name, group: STAFF.includes(p.role) ? 'chamber' : p.role === 'client' ? 'client' : 'others' })) });
}));
app.get('/api/spots/:id', auth(...SPOT_ROLES), pro2, wrap(async (req, res) => {
  const x = await loadSpot(req.user, req.params.id);
  if (!x) return bad(res, 'notFound', 404);
  const photos = await spotPhotos(x.s);
  const [[report]] = x.s.report_id ? await pool.query('SELECT id, seq, title, pages, size, sha256, meta, created_at FROM documents WHERE id = ?', [x.s.report_id]) : [[null]];
  if (report) { const rm = docMeta(report.meta) || {}; report.independent = Boolean(rm.independent); delete report.meta; }
  const [people] = await pool.query('SELECT id, name, role FROM users WHERE id IN (?)', [[x.s.assigned_to, x.s.assigned_by, x.s.created_by].filter(Boolean).concat(0)]);
  const who = (id) => { const p = people.find((r) => r.id === id); return p ? { id: p.id, name: p.name, role: p.role } : null; };
  res.json({ set: spotOut(x.s), case: x.c ? { id: x.field ? null : x.c.id, case_no: x.c.case_no, court: x.c.court, petitioner: x.c.petitioner, respondent: x.c.respondent } : null,
    edit: x.edit, field: x.field, assignee: who(x.s.assigned_to), assigned_by: who(x.s.assigned_by), created_by: who(x.s.created_by),
    law: x.c && x.c.filed_on && String(x.c.filed_on).slice(0, 10) < '2024-07-01' ? 'iea' : 'bsa',
    photos: photos.map(({ stored, ...p }) => p), report: report || null });
}));
app.patch('/api/spots/:id', auth(...SPOT_ROLES), pro2, wrap(async (req, res) => {
  const x = await loadSpot(req.user, req.params.id);
  if (!x || !x.edit) return bad(res, 'notFound', 404);
  const b = req.body || {};
  if (b.checks && typeof b.checks === 'object' && !x.field) {
    const checks = docMeta(x.s.checks) || {};
    for (const k of SPOT_CHECKS) if (typeof b.checks[k] === 'boolean') checks[k] = b.checks[k];
    await pool.query('UPDATE spot_sets SET checks = ? WHERE id = ?', [JSON.stringify(checks), x.s.id]);
  }
  if (typeof b.title === 'string') {
    const f = spotFields({ ...spotOut(x.s), ...b });
    if (!f.title) return bad(res, 'missingFields');
    await pool.query(`UPDATE spot_sets SET title = ?, purpose = ?, address = ?, present = ?, subject_lat = ?, subject_lng = ?, subject_acc = ?, subject_how = ?
      WHERE id = ?`, [f.title, f.purpose, f.address, f.present, f.subject_lat, f.subject_lng, f.subject_acc, f.subject_how, x.s.id]);
  }
  if (typeof b.ref_no === 'string' && !x.s.case_id && !x.field) await pool.query('UPDATE spot_sets SET ref_no = ? WHERE id = ?', [str(b.ref_no, 80) || null, x.s.id]);
  res.json({ ok: true });
}));
app.post('/api/spots/:id/assign', auth(...STAFF), pro2, wrap(async (req, res) => {
  const u = req.user;
  const x = await loadSpot(u, req.params.id);
  if (!x || !x.edit || x.field) return bad(res, 'notFound', 404);
  const b = req.body || {};
  let person = null, added = false;
  if (b.phone) {
    // anyone at all: a name and a mobile number are enough; they sign in with that number and see only this job
    const phone = normPhone(b.phone);
    if (phone.length !== 10) return bad(res, 'badPhone');
    [[person]] = await pool.query('SELECT id, name, role, active FROM users WHERE phone = ?', [phone]);
    if (person && (!person.active || !ASSIGNABLE.includes(person.role))) return bad(res, 'notFound', 404);
    if (!person) {
      const name = str(b.name, 120);
      if (name.length < 2) return bad(res, 'missingFields');
      const [r] = await pool.query("INSERT INTO users (role, name, phone, color, lang) VALUES ('detective', ?, ?, '#6d28d9', ?)", [name, phone, b.lang === 'hi' ? 'hi' : 'en']);
      person = { id: r.insertId, name, role: 'detective' };
      added = true;
      await audit(u.id, 'user.add', name, x.s.case_id);
    }
  } else if (Number(b.user_id)) {
    [[person]] = await pool.query('SELECT id, name, role FROM users WHERE id = ? AND role IN (?) AND active = 1', [Number(b.user_id), ASSIGNABLE]);
    if (!person) return bad(res, 'notFound', 404);
  }
  const due = isDate(b.due_date) ? b.due_date : null;
  const brief = str(b.brief, 2000) || null;
  await pool.query('UPDATE spot_sets SET assigned_to = ?, assigned_by = ?, assigned_at = ?, brief = ?, due_date = ? WHERE id = ?',
    [person ? person.id : null, person ? u.id : null, person ? new Date() : null, person ? brief : null, person ? due : null, x.s.id]);
  await audit(u.id, person ? 'spot.assign' : 'spot.unassign', `${x.s.title}${person ? ` -> ${person.name}` : ''}`, x.s.case_id);
  if (person && person.id !== u.id) {
    await notify([person.id], (lng) => M.spotAssigned(lng, x.s.title, u.name, due, brief, !STAFF.includes(person.role)), { kind: 'assigned', link: `#/detective/${x.s.id}` });
  }
  res.json({ ok: true, assigned_to: person ? person.id : null, name: person ? person.name : null, added });
}));
// an independent capture joins a case: its photos and report move into the case's folder and document index
app.post('/api/spots/:id/link', auth(...STAFF), pro2, wrap(async (req, res) => {
  const u = req.user;
  const x = await loadSpot(u, req.params.id);
  if (!x || !x.edit || x.field) return bad(res, 'notFound', 404);
  if (x.s.case_id) return bad(res, 'alreadyLinked');
  const c = await loadCase(u, req.body && req.body.case_id);
  if (!c || !canEdit(u, c)) return bad(res, 'notFound', 404);
  const from = spotDir(x.s), to = path.join(UP(), String(c.id));
  fs.mkdirSync(to, { recursive: true });
  const [docs] = await pool.query("SELECT id, stored, meta FROM documents WHERE case_id IS NULL AND source IN ('photo', 'spot') ORDER BY id");
  const mine = docs.filter((d) => (docMeta(d.meta) || {}).spot === x.s.id);
  for (const d of mine) {
    const name = path.basename(d.stored);
    if (fs.existsSync(path.join(from, name))) fs.renameSync(path.join(from, name), path.join(to, name));
    await pool.query('UPDATE documents SET case_id = ?, seq = ? WHERE id = ?', [c.id, await nextSeq(c.id), d.id]);
  }
  await pool.query('UPDATE spot_sets SET case_id = ? WHERE id = ?', [c.id, x.s.id]);
  fs.rmdir(from, () => {});                                   // the capture's own folder, now empty
  await audit(u.id, 'spot.link', x.s.title, c.id);
  res.json({ ok: true, case_id: c.id, moved: mine.length });
}));
app.post('/api/spots/:id/photos', auth(...SPOT_ROLES), pro2, spotUpload.single('photo'), wrap(async (req, res) => {
  const u = req.user, file = req.file;
  const drop = () => file && fs.rm(file.path, { force: true }, () => {});
  const x = await loadSpot(u, req.params.id);
  if (!x || !x.edit) { drop(); return bad(res, 'notFound', 404); }
  if (!file) return bad(res, 'badFile');
  const received = new Date().toISOString();
  let m = {};
  try { m = JSON.parse(req.body.meta || '{}'); } catch { m = {}; }
  const buf = fs.readFileSync(file.path);
  const sha = sha256(buf);
  // the fingerprint worked out on the phone must be the fingerprint of what arrived
  if (typeof m.sha === 'string' && m.sha && m.sha.toLowerCase() !== sha) { drop(); return res.status(422).json({ error: 'hashMismatch', sha }); }
  const have = await spotPhotos(x.s);
  const dup = have.find((p) => p.sha256 === sha);
  if (dup) { drop(); return res.json({ ok: true, id: dup.id, sha, duplicate: true }); }
  const lat = numOrNull(m.lat), lng = numOrNull(m.lng);
  const has = okCoord(lat, lng);
  const n = have.length + 1;
  const ext = file.mimetype === 'image/png' ? 'png' : 'jpg';
  const at = isoOr(m.at, received);
  const sentAt = isoOrNull(m.sent_at);
  const caption = str(m.caption, 300) || null;
  // everything known about the photo: the phone's clocks and sensors, the device, the file as the camera made it, the camera's own data
  const meta = {
    spot: x.s.id, n, at, received, how: 'phone', by: u.name,
    sha256: sha, sha1: hashOf('sha1', buf), md5: hashOf('md5', buf), device_sha: typeof m.sha === 'string' && m.sha ? m.sha.toLowerCase() : null,
    sent_at: sentAt, clock_s: sentAt ? Math.round((Date.parse(received) - Date.parse(sentAt)) / 1000) : null,
    tz: str(m.tz, 60) || null, tz_offset: numOrNull(m.tz_offset),
    lat: has ? lat : null, lng: has ? lng : null, acc: has ? numOrNull(m.acc) : null, alt: has ? numOrNull(m.alt) : null, alt_acc: has ? numOrNull(m.alt_acc) : null,
    gps_speed: has ? numOrNull(m.gps_speed) : null, gps_heading: has ? numOrNull(m.gps_heading) : null, fix_at: has ? isoOrNull(m.fix_at) : null,
    pos_age: has ? numOrNull(m.pos_age) : null, heading: numOrNull(m.heading), heading_acc: numOrNull(m.heading_acc),
    aim: m.aim && typeof m.aim === 'object' ? (() => {
      const a = m.aim, al = numOrNull(a.lat), ag = numOrNull(a.lng), ok2 = okCoord(al, ag);
      return { at: isoOrNull(a.at), lat: ok2 ? al : null, lng: ok2 ? ag : null, acc: ok2 ? numOrNull(a.acc) : null, heading: numOrNull(a.heading), heading_acc: numOrNull(a.heading_acc) };
    })() : null,
    model: str(m.model, 80) || null, os: str(m.os, 60) || null,
    device: str(m.device, 200) || null, ua: str(m.ua, 400) || null, screen: str(m.screen, 40) || null, lang: str(m.lang, 20) || null, net: str(m.net, 20) || null,
    app: str(m.app, 20) || null,
    file: { name: str(m.file_name, 200) || null, type: str(m.file_type, 60) || file.mimetype, size: buf.length, time: isoOrNull(m.file_time) },
    caption, notes: null, exif: photoInfo(buf, file.mimetype),
  };
  const stored = `${crypto.randomUUID()}.${ext}`;
  const dir = spotDir(x.s);
  fs.mkdirSync(dir, { recursive: true });
  fs.renameSync(file.path, path.join(dir, stored));
  const seq = x.s.case_id ? await nextSeq(x.s.case_id) : null;
  const title = caption ? `Photograph ${n}: ${caption}` : `Photograph ${n} - ${x.s.title}`;
  const [r] = await pool.query(`INSERT INTO documents (case_id, title, file_name, stored, mime, size, shared, uploaded_by, folder, seq, doc_date, pages, source, sha256, meta, status)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?, 'evidence', ?, ?, 1, 'photo', ?, ?, 'ready')`,
  [x.s.case_id, str(title, 250), `spot-${x.s.id}-photo-${String(n).padStart(2, '0')}.${ext}`, stored, file.mimetype, buf.length, u.id, seq, istDate(at), sha, JSON.stringify(meta)]);
  await audit(u.id, 'doc.photo', title, x.s.case_id);
  res.json({ ok: true, id: r.insertId, seq, n, sha, received, exif: meta.exif });
}));
app.patch('/api/spots/:id/photos/:doc', auth(...SPOT_ROLES), pro2, wrap(async (req, res) => {
  const x = await loadSpot(req.user, req.params.id);
  if (!x || !x.edit) return bad(res, 'notFound', 404);
  const p = (await spotPhotos(x.s)).find((d) => d.id === Number(req.params.doc));
  if (!p) return bad(res, 'notFound', 404);
  const b = req.body || {};
  const meta = { ...p.meta };
  if (typeof b.caption === 'string') meta.caption = str(b.caption, 300) || null;
  // notes about the photo: what it shows, measurements, who pointed out what; who wrote them and when is kept with them
  if (typeof b.notes === 'string') { meta.notes = str(b.notes, 4000) || null; meta.notes_by = req.user.name; meta.notes_at = new Date().toISOString(); }
  if (typeof b.left_out === 'boolean') meta.left_out = b.left_out;
  const title = meta.caption ? `Photograph ${meta.n}: ${meta.caption}` : `Photograph ${meta.n} - ${x.s.title}`;
  await pool.query('UPDATE documents SET title = ?, meta = ? WHERE id = ?', [str(title, 250), JSON.stringify(meta), p.id]);
  res.json({ ok: true });
}));
app.post('/api/spots/:id/report', auth(...SPOT_ROLES), pro2, wrap(async (req, res) => {
  const u = req.user;
  const x = await loadSpot(u, req.params.id);
  if (!x || !x.edit) return bad(res, 'notFound', 404);
  const all = await spotPhotos(x.s);
  const use = all.filter((p) => !p.meta.left_out);
  if (!use.length) return bad(res, 'noPhotos');
  // pictures of text in Hindi (drawn by the browser, which shapes Devanagari): PNG data URLs, a few dozen at most
  const art = {};
  for (const [k, v] of Object.entries((req.body && req.body.art) || {}).slice(0, 120)) {
    if (/^(title|address|purpose|present|[cn]\d+)$/.test(k) && typeof v === 'string' && v.startsWith('data:image/png;base64,') && v.length < 600_000) {
      art[k] = Buffer.from(v.slice(22), 'base64');
    }
  }
  const s = await getSettings();
  const c = x.c;
  const law = c && c.filed_on && String(c.filed_on).slice(0, 10) < '2024-07-01' ? 'iea' : 'bsa';
  const dir = spotDir(x.s);
  for (const p of use) {
    const f = path.join(dir, path.basename(p.stored));
    if (!fs.existsSync(f)) continue;
    const exif = photoInfo(fs.readFileSync(f), p.mime);
    if (JSON.stringify(exif) !== JSON.stringify(p.meta.exif)) {
      p.meta.exif = exif;
      await pool.query('UPDATE documents SET meta = ? WHERE id = ?', [JSON.stringify(p.meta), p.id]);
    }
  }
  const photos = use.map((p, i) => ({ id: p.id, n: i + 1, seq: p.seq, file: path.join(dir, path.basename(p.stored)), fileName: p.file_name,
    mime: p.mime, size: p.size, sha: p.sha256, by: p.by_name, meta: p.meta }));
  const kase = c ? { case_no: c.case_no, court: c.court, place: c.court_place || s.city, petitioner: c.petitioner, respondent: c.respondent }
    : { independent: true, ref: x.s.ref_no || null, case_no: x.s.ref_no || 'Independent capture' };
  const rep = await spotReport({ set: { ...x.s }, photos, kase, by: u.name, law, art });
  const stored = `${crypto.randomUUID()}.pdf`;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, stored), rep.buffer);
  const seq = c ? await nextSeq(c.id) : null;
  const title = str(`Spot evidence report - ${x.s.title}`, 250);
  const [r] = await pool.query(`INSERT INTO documents (case_id, title, file_name, stored, mime, size, shared, uploaded_by, folder, seq, doc_date, pages, source, sha256, meta, status)
    VALUES (?, ?, ?, ?, 'application/pdf', ?, 0, ?, 'evidence', ?, ?, ?, 'spot', ?, ?, 'ready')`,
  [x.s.case_id, title, `spot-${x.s.id}-report.pdf`, stored, rep.buffer.length, u.id, seq, todayIST(), rep.pages, sha256(rep.buffer),
    JSON.stringify({ spot: x.s.id, photos: photos.map((p) => ({ id: p.id, n: p.n, sha: p.sha })), law, by: u.name, independent: !c })]);
  await pool.query('UPDATE spot_sets SET report_id = ? WHERE id = ?', [r.insertId, x.s.id]);
  await audit(u.id, 'doc.spot', title, x.s.case_id);
  res.json({ ok: true, id: r.insertId, seq, pages: rep.pages, sha256: sha256(rep.buffer), law });
}));
// the original files, SHA256SUMS / SHA1SUMS / MD5SUMS, a readable hash report and every detail as JSON, and the report PDF: for the pen drive
app.get('/api/spots/:id/originals.zip', auth(...SPOT_ROLES), pro2, wrap(async (req, res) => {
  const x = await loadSpot(req.user, req.params.id);
  if (!x) return bad(res, 'notFound', 404);
  const photos = (await spotPhotos(x.s)).filter((p) => !p.meta.left_out);
  if (!photos.length) return bad(res, 'noPhotos');
  const dir = spotDir(x.s);
  const [[report]] = x.s.report_id ? await pool.query('SELECT stored, sha256, file_name FROM documents WHERE id = ?', [x.s.report_id]) : [[null]];
  const file = (d) => path.join(dir, path.basename(d.stored));
  const reportBuf = report && fs.existsSync(file(report)) ? fs.readFileSync(file(report)) : null;
  const where = x.c ? `${x.c.case_no}` : `Independent capture${x.s.ref_no ? ` (${x.s.ref_no})` : ''}`;
  const fmt = (iso) => (iso ? `${new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'medium', hour12: false }).format(new Date(iso))} IST` : 'not recorded');
  const metadata = {
    capture: { ...spotOut(x.s), case_no: x.c ? x.c.case_no : null }, prepared: new Date().toISOString(), prepared_by: req.user.name, app: "LawSap",
    photographs: photos.map((p) => ({ file: p.file_name, document_id: p.id, case_index_no: p.seq, title: p.title, ...p.meta })),
    report: report ? { file: report.file_name, sha256: report.sha256, sha1: reportBuf ? hashOf('sha1', reportBuf) : null, md5: reportBuf ? hashOf('md5', reportBuf) : null } : null,
  };
  const metaBuf = Buffer.from(JSON.stringify(metadata, null, 2));
  const sums = (alg, key) => [...photos.map((p) => `${p.meta[key] || hashOf(alg, fs.readFileSync(file(p)))}  ${p.file_name}`),
    ...(reportBuf ? [`${hashOf(alg, reportBuf)}  ${report.file_name}`] : []), `${hashOf(alg, metaBuf)}  METADATA.json`].join('\n') + '\n';
  const lines = [`HASH REPORT - ${where} - spot photographs of: ${x.s.title}`, 'Algorithms: SHA-256 (primary), SHA-1, MD5',
    `Prepared: ${fmt(new Date().toISOString())} by ${req.user.name} with LawSap`, ''];
  for (const p of photos) {
    const m = p.meta;
    lines.push(`${p.file_name}${m.file && m.file.name ? `  (made by the camera as ${m.file.name})` : ''}`,
      `  SHA-256:  ${p.sha256}`, `  SHA-1:    ${m.sha1 || hashOf('sha1', fs.readFileSync(file(p)))}`, `  MD5:      ${m.md5 || hashOf('md5', fs.readFileSync(file(p)))}`,
      `  Size:     ${p.size} bytes`, `  Taken:    ${fmt(m.at)} (phone clock${m.tz ? `, ${m.tz}` : ''})`, `  Received: ${fmt(m.received)} (server clock)`,
      `  Location: ${Number.isFinite(m.lat) ? `${m.lat.toFixed(6)}, ${m.lng.toFixed(6)}${Number.isFinite(m.acc) ? ` (+/- ${Math.round(m.acc)} m)` : ''}` : 'not recorded'}`,
      `  Checked:  ${m.device_sha === p.sha256 ? 'the SHA-256 worked out on the phone when it was taken is the same' : 'no phone-side value'}`,
      ...(m.notes ? [`  Notes:    ${m.notes.replace(/\s*\n\s*/g, ' / ')}`] : []), '');
  }
  if (reportBuf) lines.push(`${report.file_name} (the spot evidence report)`, `  SHA-256:  ${report.sha256}`, `  SHA-1:    ${hashOf('sha1', reportBuf)}`, `  MD5:      ${hashOf('md5', reportBuf)}`, '');
  lines.push('METADATA.json holds every detail recorded for each photograph (clocks, location, compass, device, the camera\'s EXIF data, notes).', '',
    'To check: sha256sum -c SHA256SUMS (also sha1sum -c SHA1SUMS, md5sum -c MD5SUMS) on Linux; certutil -hashfile <file> SHA256 on Windows; shasum -a 256 <file> on a Mac.');
  await audit(req.user.id, 'doc.view', `Originals: ${x.s.title}`, x.s.case_id);
  res.set('Content-Type', 'application/zip');
  res.set('Content-Disposition', `attachment; filename="${(x.c ? x.c.case_no : 'detective').replace(/[^\w.-]+/g, '-')}-spot-${x.s.id}-originals.zip"`);
  await writeZip(res, [
    ...photos.map((p) => ({ name: p.file_name, data: () => fs.promises.readFile(file(p)) })),
    ...(reportBuf ? [{ name: report.file_name, data: reportBuf }] : []),
    { name: 'METADATA.json', data: metaBuf },
    { name: 'SHA256SUMS', data: Buffer.from(sums('sha256', 'sha256')) },
    { name: 'SHA1SUMS', data: Buffer.from(sums('sha1', 'sha1')) },
    { name: 'MD5SUMS', data: Buffer.from(sums('md5', 'md5')) },
    { name: 'HASH-REPORT.txt', data: Buffer.from(lines.join('\r\n')) },
  ]);
}));
app.get('/api/documents/:id/status', auth(), wrap(async (req, res) => {
  const [[d]] = await pool.query('SELECT id, case_id, status, pages, size, sha256 FROM documents WHERE id = ?', [Number(req.params.id) || 0]);
  const c = d && await loadCase(req.user, d.case_id);
  if (!c) return bad(res, 'notFound', 404);
  res.json({ status: d.status, pages: d.pages, size: d.size, sha256: d.sha256, queue: queueLength() });
}));

/* --------------------------------------------------------------- messages --- */
app.post('/api/cases/:id/messages', auth(), wrap(async (req, res) => {
  const u = req.user;
  const c = await loadCase(u, req.params.id);
  if (!c) return bad(res, 'notFound', 404);
  const body = str(req.body?.body, 2000);
  if (!body) return bad(res, 'missingFields');
  await pool.query('INSERT INTO messages (case_id, user_id, body) VALUES (?, ?, ?)', [c.id, u.id, body]);
  const to = u.role === 'client' ? [c.lawyer_id] : [c.client_id, c.lawyer_id !== u.id ? c.lawyer_id : null];
  await notify(to, (lang) => M.message(lang, c, u.name, body), { kind: 'message', link: `#/case/${c.id}` });
  res.json({ ok: true });
}));

/* ---------------------------------------------------------- notifications --- */
app.get('/api/notifications', auth(), wrap(async (req, res) => {
  const [rows] = await pool.query('SELECT id, kind, title, body, link, channels, read_at, created_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 120', [req.user.id]);
  res.json({ notifications: rows.map((n) => ({ ...n, channels: parse(n.channels) })) });
}));
app.post('/api/notifications/read', auth(), wrap(async (req, res) => {
  if (Number(req.body?.id)) await pool.query('UPDATE notifications SET read_at = NOW() WHERE id = ? AND user_id = ? AND read_at IS NULL', [Number(req.body.id), req.user.id]);
  else await pool.query('UPDATE notifications SET read_at = NOW() WHERE user_id = ? AND read_at IS NULL', [req.user.id]);
  res.json({ ok: true });
}));

app.post('/api/push/subscribe', auth(), wrap(async (req, res) => {
  const s = req.body?.subscription;
  if (!s || !/^https:\/\//.test(String(s.endpoint || '')) || !s.keys?.p256dh || !s.keys?.auth) return bad(res, 'badRequest');
  const sub = JSON.stringify({ endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } });
  await pool.query('INSERT INTO push_subs (user_id, endpoint_hash, sub) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), sub = VALUES(sub)',
    [req.user.id, sha(s.endpoint), sub]);
  res.json({ ok: true });
}));
app.post('/api/push/test', auth(), wrap(async (req, res) => {
  const r = await sendPush(req.user.id, M.test(req.user.lang), '#/me');
  res.json(r);
}));

/* -------------------------------------------------------------- dashboard --- */
// The chamber at a glance (heads of chamber): cases, their flow by month, where they are, who carries them, hearings
app.get('/api/dashboard/insights', auth(...LEADS), wrap(async (req, res) => {
  const today = todayIST();
  const start = new Date(`${today.slice(0, 7)}-01T00:00:00Z`); start.setUTCMonth(start.getUTCMonth() - 11);
  const months = Array.from({ length: 12 }, (_, i) => { const d = new Date(start); d.setUTCMonth(d.getUTCMonth() + i); return d.toISOString().slice(0, 7); });
  const [[tot]] = await pool.query(`SELECT COUNT(*) total, SUM(status = 'active') active, SUM(status = 'disposed') disposed,
    COUNT(DISTINCT client_id) clients FROM cases`);
  const [opened] = await pool.query("SELECT DATE_FORMAT(COALESCE(filed_on, DATE(created_at)), '%Y-%m') m, COUNT(*) n FROM cases GROUP BY m");
  const [closed] = await pool.query(`SELECT DATE_FORMAT(COALESCE(c.disposed_on, (SELECT MAX(h.hearing_date) FROM hearings h WHERE h.case_id = c.id AND h.hearing_date <= ?),
    DATE(c.created_at)), '%Y-%m') m, COUNT(*) n FROM cases c WHERE c.status = 'disposed' GROUP BY m`, [today]);
  const [stages] = await pool.query("SELECT stage, COUNT(*) n FROM cases WHERE status = 'active' GROUP BY stage ORDER BY n DESC");
  const [courts] = await pool.query("SELECT court, COUNT(*) n FROM cases WHERE status = 'active' GROUP BY court ORDER BY n DESC, court");
  const [lawyers] = await pool.query(`SELECT u.name, COUNT(*) n FROM cases c JOIN users u ON u.id = c.lawyer_id WHERE c.status = 'active'
    GROUP BY u.id ORDER BY n DESC, u.name`);
  const [[hear]] = await pool.query(`SELECT SUM(status = 'held') held, SUM(status = 'adjourned') adjourned, SUM(status = 'scheduled') missed
    FROM hearings WHERE hearing_date >= ? AND hearing_date < ?`, [addDays(today, -90), today]);
  const [[up]] = await pool.query("SELECT COUNT(*) n FROM hearings WHERE status = 'scheduled' AND hearing_date BETWEEN ? AND ?", [today, addDays(today, 30)]);
  const [res12] = await pool.query("SELECT COALESCE(result, 'unknown') r, COUNT(*) n FROM cases WHERE status = 'disposed' GROUP BY r");
  const at = (rows, m) => Number((rows.find((r) => r.m === m) || {}).n || 0);
  const top = courts.slice(0, 6).map((r) => ({ label: r.court, n: Number(r.n) }));
  const other = courts.slice(6).reduce((s, r) => s + Number(r.n), 0);
  res.json({
    totals: { total: Number(tot.total || 0), active: Number(tot.active || 0), disposed: Number(tot.disposed || 0), clients: Number(tot.clients || 0),
      newThisMonth: at(opened, today.slice(0, 7)), upcoming: Number(up.n || 0) },
    months: months.map((m) => ({ month: m, opened: at(opened, m), disposed: at(closed, m) })),
    stages: stages.map((r) => ({ key: r.stage, label: STAGES[r.stage] || { en: r.stage, hi: r.stage }, n: Number(r.n) })),
    courts: other ? [...top, { label: null, n: other }] : top,
    lawyers: lawyers.map((r) => ({ label: r.name, n: Number(r.n) })),
    hearings: { held: Number(hear.held || 0), adjourned: Number(hear.adjourned || 0), missed: Number(hear.missed || 0) },
    results: Object.fromEntries([...RESULTS, 'unknown'].map((k) => [k, Number((res12.find((r) => r.r === k) || {}).n || 0)])),
  });
}));
app.get('/api/dashboard', auth(...LEADS), wrap(async (req, res) => {
  const today = todayIST(), next = nextCourtDay(today), weekEnd = addDays(today, 6);
  const HQ = `SELECT h.id, h.case_id, h.hearing_date, h.hearing_time, h.purpose, COALESCE(h.court_hall, c.court_hall) AS court_hall, h.vc_link,
    c.case_no, c.petitioner, c.respondent, c.court, c.lawyer_id, l.name AS lawyer_name, l.color AS lawyer_color
    FROM hearings h JOIN cases c ON c.id = h.case_id JOIN users l ON l.id = c.lawyer_id WHERE h.status = 'scheduled' AND c.status = 'active'`;
  const order = ' ORDER BY h.hearing_date, h.hearing_time IS NULL, h.hearing_time, c.court';
  const [todayList] = await pool.query(`${HQ} AND h.hearing_date = ?${order}`, [today]);
  const [nextList] = await pool.query(`${HQ} AND h.hearing_date = ?${order}`, [next]);
  const [missed] = await pool.query(`${HQ} AND h.hearing_date < ?${order}`, [today]);
  const [[{ week }]] = await pool.query("SELECT COUNT(*) week FROM hearings h JOIN cases c ON c.id = h.case_id WHERE h.status = 'scheduled' AND c.status = 'active' AND h.hearing_date BETWEEN ? AND ?", [today, weekEnd]);
  const [[{ active }]] = await pool.query("SELECT COUNT(*) active FROM cases WHERE status = 'active'");
  const [deadlines] = await pool.query(`SELECT d.*, c.case_no, l.name AS lawyer_name, l.color AS lawyer_color FROM deadlines d JOIN cases c ON c.id = d.case_id
    JOIN users l ON l.id = c.lawyer_id WHERE d.done_at IS NULL AND c.status = 'active' AND d.due_date <= ? ORDER BY d.due_date`, [addDays(today, 7)]);
  const [workload] = await pool.query(`SELECT u.id, u.name, u.title, u.color, u.role,
      (SELECT COUNT(*) FROM cases c WHERE c.lawyer_id = u.id AND c.status = 'active') AS cases,
      (SELECT COUNT(*) FROM hearings h JOIN cases c ON c.id = h.case_id WHERE c.lawyer_id = u.id AND h.status = 'scheduled' AND h.hearing_date BETWEEN ? AND ?) AS week,
      (SELECT COUNT(*) FROM hearings h JOIN cases c ON c.id = h.case_id WHERE c.lawyer_id = u.id AND h.status = 'scheduled' AND h.hearing_date < ? AND c.status = 'active') AS missed,
      (SELECT MIN(h.hearing_date) FROM hearings h JOIN cases c ON c.id = h.case_id WHERE c.lawyer_id = u.id AND h.status = 'scheduled' AND h.hearing_date >= ?) AS next_date
    FROM users u WHERE u.role IN ('senior','partner','junior') AND u.active = 1 ORDER BY FIELD(u.role,'senior','partner','junior'), u.name`, [today, weekEnd, today, today]);
  const [activity] = await pool.query(`SELECT a.action, a.target, a.created_at, a.case_id, us.name, c.case_no FROM audit a LEFT JOIN users us ON us.id = a.user_id
    LEFT JOIN cases c ON c.id = a.case_id WHERE a.action NOT IN ('login') ORDER BY a.id DESC LIMIT 15`);
  const [[fb]] = await pool.query('SELECT COUNT(*) n, ROUND(AVG(score), 1) avg FROM feedback');
  const [fbLatest] = await pool.query('SELECT f.score, f.comment, f.created_at, us.name FROM feedback f JOIN users us ON us.id = f.user_id ORDER BY f.id DESC LIMIT 3');
  const [requests] = await pool.query("SELECT r.*, us.name FROM data_requests r JOIN users us ON us.id = r.user_id WHERE r.status = 'open' ORDER BY r.id DESC LIMIT 10");
  // who is away in the next two weeks, and the hearings that then need a proxy
  const awayRows = await awayIn(today, addDays(today, 13));
  const proxy = [];
  for (const a of awayRows) {
    for (const h of await awayConflicts({ ...a, from_date: a.from_date < today ? today : a.from_date })) {
      proxy.push({ case_id: h.case_id, case_no: h.case_no, hearing_date: h.hearing_date, court: h.court, name: a.name, kind: a.kind, place: a.place, vc: Boolean(h.vc_link) });
    }
  }
  res.json({
    today, next, counts: { today: todayList.length, next: nextList.length, week, active, missed: missed.length,
      soon: deadlines.filter((d) => d.due_date <= addDays(today, 3)).length },
    todayList, nextList, missed, deadlines, workload, activity, feedback: { ...fb, latest: fbLatest }, requests,
    away: awayRows.map((a) => awayView(req.user, a)), proxy,
  });
}));

/* ------------------------------------------------------------------- demo --- */
app.post('/api/demo/run-reminders', auth(...LEADS), wrap(async (req, res) => {
  const created = await runReminders({ force: true });
  await audit(req.user.id, 'demo.reminders', String(created));
  res.json({ ok: true, created });
}));
// Demo only: preview the free E-Diary or the paid plan.
app.post('/api/demo/plan', auth('senior'), wrap(async (req, res) => {
  if (!DEMO) return bad(res, 'forbidden', 403);
  const plan = PLANS.includes(req.body?.plan) ? req.body.plan : 'pro';
  await setSetting('plan', plan);
  await audit(req.user.id, 'plan.change', plan);
  res.json({ ok: true, plan });
}));
app.post('/api/demo/reset', auth('senior'), wrap(async (req, res) => {
  if (!DEMO) return bad(res, 'forbidden', 403);
  await seedDemo(UPLOAD_DIR);
  const created = await runReminders({ force: true });
  res.json({ ok: true, created });
}));

/* --------------------------------------------------------------- accounts --- */
mountBilling(app, { pool, auth, wrap, bad, pro, audit, notify, loadCase, str, isDate, todayIST, upload, UP, getSettings, setSetting, STAFF, normPhone });

/* ------------------------------------------------------------- agreements --- */
mountLegal(app, { pool, auth, wrap, bad, audit, getSettings, setSetting, STAFF });

/* ---------------------------------------------- production platform --- */
const plat = PLATFORM ? mountPlatform(app, { wrap, bad, csrf, limited, UPLOAD_BASE: UPLOAD_DIR }) : null;

/* ------------------------------------------------- outsourced services --- */
mountServices(app, { pool, auth, wrap, bad, audit, notify, loadCase, str, isDate, addDays, todayIST, normPhone, STAFF, LEADS });
mountMailout(app, { pool, auth, wrap, bad, str, audit, loadCase, docAccess, getSettings, STAFF, DEMO });

/* -------------------------------------------------------- AI for drafting --- */
// Each advocate's own AI provider and key (Pro 3). The key goes in once and is never sent back to anyone.
const curTenant = () => (tenantCtx.getStore() || {}).tenant || null;
// the AI included in Pro 3 (LawSap's key): only on the live portals, only when the key is installed
const includedOn = () => Boolean(PLATFORM && includedKey() && curTenant());
async function includedState(u) {
  if (!includedOn()) return { on: false };
  const used = await aiIncludedUsed(curTenant(), u.id);
  return { on: true, model: INCLUDED.model, month_limit: INCLUDED.monthTokens, month_used: used.month, day_limit: INCLUDED.dayTokens, day_used: used.day };
}
const aiOut = (r) => ({ provider: r ? r.provider : null, base_url: r ? r.base_url : null, model: r ? r.model : null, hasKey: Boolean(r && r.key_sealed),
  accepted: Boolean(r && r.accepted_at), providers: Object.entries(PROVIDERS).map(([id, p]) => ({ id, name: p.name, model: p.model })) });
const aiRow = async (u) => (await pool.query('SELECT * FROM ai_settings WHERE user_id = ?', [u.id]))[0][0] || null;
const aiErr = (res, e) => res.status(e.status === 429 ? 429 : 502).json({ error: 'ai', message: e.name === 'TimeoutError' ? 'The AI took too long to answer.' : e.message,
  status: e.status || null, wait: e.wait || null });
// what the person typed now, else what is kept
async function aiCfg(u, b) {
  const row = await aiRow(u);
  const provider = PROVIDERS[b.provider] ? b.provider : row && row.provider;
  if (!provider) return { err: 'aiNotSet' };
  const base_url = provider === 'other' ? str(b.base_url ?? (row && row.base_url), 300) : null;
  if (provider === 'other') { const e = await checkBase(base_url); if (e) return { err: e }; }
  const typed = str(b.key, 400);
  const key = typed || (row && row.provider === provider && row.key_sealed ? openKey(row.key_sealed) : null);
  if (!key) return { err: 'aiNoKey' };
  return { cfg: { provider, base_url, model: str(b.model ?? (row && row.model), 120) || PROVIDERS[provider].model }, key };
}
// Demo only: AI use is capped per machine per day (network address and a device cookie) and per demo login, and each use is
// recorded with who, where and when, so one tester cannot use up the key for everyone.
const AI_DEMO = { draft: { machine: 10, user: 20 }, test: { machine: 15, user: 30 } };
async function aiDemoGate(req, res, kind) {
  if (!DEMO) return true;
  let dev = parseCookies(req.headers.cookie || '').ld_dev;
  if (!/^[a-f0-9]{32}$/.test(dev || '')) {
    dev = crypto.randomBytes(16).toString('hex');
    res.append('Set-Cookie', `ld_dev=${dev}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`);
  }
  const day = todayIST(), L = AI_DEMO[kind];
  const [[n]] = await pool.query(`SELECT SUM(ip = ? OR device = ?) machine, SUM(user_id = ?) person FROM ai_usage WHERE day = ? AND kind = ?`, [req.ip, dev, req.user.id, day, kind]);
  if (Number(n.machine) >= L.machine || Number(n.person) >= L.user) { bad(res, 'aiDemoLimit', 429); return false; }
  await pool.query('INSERT INTO ai_usage (user_id, ip, device, kind, day) VALUES (?, ?, ?, ?, ?)', [req.user.id, req.ip, dev, kind, day]);
  return true;
}
app.get('/api/ai', auth(...STAFF), wrap(async (req, res) => {
  const out = aiOut(await aiRow(req.user));
  out.included = atLeast((await getSettings()).plan, 'pro3') ? await includedState(req.user) : { on: false };
  res.json(out);
}));
// the chamber's AI use this month, by person (leads see everyone, others only themselves)
app.get('/api/ai/usage', auth(...STAFF), pro3, wrap(async (req, res) => {
  if (!PLATFORM || !curTenant()) return res.json({ month: todayIST().slice(0, 7), people: [], recent: [], included: { on: false } });
  const r = await aiReport(curTenant());
  if (!LEADS.includes(req.user.role)) { r.people = r.people.filter((x) => x.user_id === req.user.id); r.recent = r.recent.filter((x) => x.user_id === req.user.id); }
  res.json({ ...r, included: await includedState(req.user) });
}));
app.post('/api/ai/test', auth(...STAFF), pro3, wrap(async (req, res) => {
  if (limited(`ai-test:${req.user.id}`, 30, 60 * 60_000)) return bad(res, 'tooMany', 429);
  if (!(await aiDemoGate(req, res, 'test'))) return;
  const x = await aiCfg(req.user, req.body || {});
  if (x.err) return bad(res, x.err);
  try { res.json({ ok: true, models: await listModels(x.cfg, x.key) }); } catch (e) { aiErr(res, e); }
}));
app.put('/api/ai', auth(...STAFF), pro3, wrap(async (req, res) => {
  const b = req.body || {};
  if (!b.accept) return bad(res, 'aiAccept');
  const x = await aiCfg(req.user, b);
  if (x.err) return bad(res, x.err);
  await pool.query(`INSERT INTO ai_settings (user_id, provider, base_url, model, key_sealed, accepted_at) VALUES (?, ?, ?, ?, ?, NOW())
    ON DUPLICATE KEY UPDATE provider = VALUES(provider), base_url = VALUES(base_url), model = VALUES(model), key_sealed = VALUES(key_sealed), accepted_at = NOW()`,
  [req.user.id, x.cfg.provider, x.cfg.base_url, x.cfg.model, sealKey(x.key)]);
  await audit(req.user.id, 'ai.set', PROVIDERS[x.cfg.provider].name);
  res.json(aiOut(await aiRow(req.user)));
}));
app.delete('/api/ai', auth(...STAFF), wrap(async (req, res) => {
  await pool.query('DELETE FROM ai_settings WHERE user_id = ?', [req.user.id]);
  await audit(req.user.id, 'ai.remove', '');
  res.json(aiOut(null));
}));
// which AI a request uses: the person's own key when set, otherwise the Claude included in Pro 3
async function aiPick(u) {
  const row = await aiRow(u);
  if (row && row.key_sealed && row.accepted_at) {
    const key = openKey(row.key_sealed);
    if (!key) return { err: 'aiNoKey' };
    return { cfg: { provider: row.provider, base_url: row.base_url, model: row.model }, key, source: 'own', name: PROVIDERS[row.provider].name };
  }
  if (includedOn()) {
    const used = await aiIncludedUsed(curTenant(), u.id);
    if (used.month >= INCLUDED.monthTokens) return { err: 'aiMonthUsed', code: 429 };
    if (used.day >= INCLUDED.dayTokens) return { err: 'aiDayUsed', code: 429 };
    return { cfg: includedCfg(), key: includedKey(), source: 'included', name: 'Claude (included in Pro 3)' };
  }
  return { err: 'aiNotSet' };
}
async function aiRecord(u, c, pick, kind, usage) {
  if (!PLATFORM || !curTenant()) return;
  await recordAiSpend({ tenant: curTenant(), user_id: u.id, user_name: u.name, case_id: c.id, kind, source: pick.source, model: pick.cfg.model,
    input: usage.input, output: usage.output, cost: pick.source === 'included' ? costMicro(pick.cfg.model, usage) : 0 }).catch((e) => console.warn('[diary] ai spend:', e.message));
}
// a piece of a draft: written from the advocate's instruction, or the selected text rewritten
const AI_COMMON = `Use only the facts you are given. Where a fact, date, amount or name is missing, leave a blank like [______] - never invent one, and never add a year, number or place that you were not given.
Do not cite any judgment or case. Cite a statute, section or rule only if it appears in the material given to you (the LAW THAT MAY APPLY list counts), and never one that list says was replaced.
Reply with the text to go into the draft only: no headings you were not asked for, no commentary, no markdown (no asterisks or #).`;
const AI_SYSTEM = (lang) => (REGION.id === 'us'
  ? `You help an attorney in the United States write legal documents (complaints, motions, declarations, letters, agreements).
Write in formal American legal English. Follow US practice: refer to "the Court", "Plaintiff" and "Defendant", use numbered paragraphs where the document uses them, and follow the court's local rules when given.
${AI_COMMON}`
  : REGION.id === 'uk'
    ? `You help a solicitor or barrister in England and Wales write legal documents (letters before claim, particulars of claim, witness statements, applications, client letters).
Write in formal British English. Follow the Civil Procedure Rules and their practice directions: refer to "the Court", "the Claimant" and "the Defendant", use numbered paragraphs, and keep witness statements in the witness's own words.
${AI_COMMON}`
    : `You help an advocate in India write court drafts (petitions, applications, replies, affidavits, notices).
Write in formal ${lang === 'hi' ? 'Hindi (Devanagari), as used in the courts of Chhattisgarh, with the standard legal terms (वादी, प्रतिवादी, आवेदक, अनावेदक, माननीय न्यायालय, यथास्थिति, स्थगन, शपथ-पत्र, अनुतोष)' : 'Indian court English'}.
Follow Indian drafting style: never address the judge as "Your Honor"; write "It is most respectfully submitted that", "this Hon'ble Court", "the humble applicant", and numbered paragraphs where the draft uses them.
Use only the facts you are given. Where a fact, date, amount or name is missing, leave a blank like [______] - never invent one, and never add a year, number or place that you were not given.
Do not cite any judgment. Cite a section, rule or Act only if it appears in the material given to you (the LAW THAT MAY APPLY list counts), and never one that list says was replaced.
Reply with the text to go into the draft only: no headings you were not asked for, no commentary, no markdown (no asterisks or #).`);
app.post('/api/ai/draft', auth(...STAFF), pro3, wrap(async (req, res) => {
  const u = req.user, b = req.body || {};
  if (limited(`ai:${u.id}`, 60, 60 * 60_000)) return bad(res, 'tooMany', 429);
  if (!(await aiDemoGate(req, res, 'draft'))) return;
  // the chamber's own key when one is set; otherwise the allowance included in Pro 3
  const row = await aiRow(u);
  let cfg, key, source;
  if (row && row.key_sealed && row.accepted_at) {
    key = openKey(row.key_sealed);
    if (!key) return bad(res, 'aiNoKey');
    cfg = { provider: row.provider, base_url: row.base_url, model: row.model }; source = 'own';
  } else if (includedOn()) {
    const used = await aiIncludedUsed(curTenant(), u.id);
    if (used.month >= INCLUDED.monthTokens) return bad(res, 'aiMonthUsed', 429);
    if (used.day >= INCLUDED.dayTokens) return bad(res, 'aiDayUsed', 429);
    cfg = includedCfg(); key = includedKey(); source = 'included';
  } else return bad(res, 'aiNotSet');
  const c = await loadCase(u, b.case_id);
  if (!c) return bad(res, 'notFound', 404);
  const action = b.action === 'rewrite' ? 'rewrite' : 'write';
  const instruction = str(b.instruction, 2000), selected = str(b.selected, 8000), draft = str(b.draft, 16000);
  if (action === 'write' && !instruction) return bad(res, 'missingFields');
  if (action === 'rewrite' && !selected) return bad(res, 'missingFields');
  const lang = b.lang === 'hi' ? 'hi' : 'en';
  const fence = (x) => `<<<\n${x}\n>>>`;
  const user = [`Case: ${c.case_no}, ${c.court}. ${c.petitioner} versus ${c.respondent}.${c.stage ? ` Stage: ${c.stage}.` : ''}`,
    b.title ? `This draft: ${str(b.title, 200)}.` : '',
    draft ? `The draft so far:\n${fence(draft)}` : '',
    action === 'rewrite' ? `Rewrite this part of the draft${instruction ? ` (${instruction})` : ' in better, formal court language, keeping every fact'}:\n${fence(selected)}`
      : `Write the following, to go into the draft: ${instruction}`,
    promptBlock(REGION.id, [c.case_type, c.court, b.title, instruction, selected, draft.slice(0, 4000)].join(' '))].filter(Boolean).join('\n\n');
  try {
    const { text, usage } = await complete(cfg, key, AI_SYSTEM(lang), user);
    const pname = source === 'included' ? 'Claude (included in Pro 3)' : PROVIDERS[cfg.provider].name;
    await audit(u.id, 'ai.draft', `${pname} ${cfg.model} ${usage.input + usage.output} tokens`, c.id);
    if (PLATFORM && curTenant()) {
      await recordAiSpend({ tenant: curTenant(), user_id: u.id, user_name: u.name, case_id: c.id, kind: action, source, model: cfg.model,
        input: usage.input, output: usage.output, cost: source === 'included' ? costMicro(cfg.model, usage) : 0 }).catch((e) => console.warn('[diary] ai spend:', e.message));
    }
    res.json({ ok: true, text: text.replace(/\*\*/g, '').replace(/__([^_\s](?:[^_]*[^_\s])?)__/g, '$1').replace(/^#+\s*/gm, ''), provider: pname, model: cfg.model, tokens: usage.input + usage.output, source });
  } catch (e) { aiErr(res, e); }
}));

/* ----------------------------------------- the LawSap connector for AI apps --- */
const conn = PLATFORM && process.env.APP_URL ? mountConnector(app, { PORT, limited }) : null;
if (PLATFORM) mountDirectory(app, { ppool, pool, auth, wrap, bad, curTenant, REGION, limited, audit });
app.get('/api/connector', auth(...STAFF), wrap(async (req, res) => {
  if (!conn) return res.json({ on: false });
  res.json({ on: true, url: `${String(process.env.APP_URL).replace(/\/+$/, '')}/mcp`, connections: await conn.connections(curTenant(), req.user.id) });
}));
app.delete('/api/connector/:client', auth(...STAFF), wrap(async (req, res) => {
  if (!conn) return bad(res, 'notFound', 404);
  await conn.disconnect(curTenant(), req.user.id, req.params.client);
  await audit(req.user.id, 'connector.disconnect', String(req.params.client).slice(0, 100));
  res.json({ ok: true });
}));

/* ------------------------------------------------------------------ start --- */
app.use('/api', (req, res) => bad(res, 'notFound', 404));
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) return bad(res, err.code === 'LIMIT_FILE_SIZE' ? 'fileTooBig' : 'badFile');
  console.error('[diary]', err);
  if (!res.headersSent) bad(res, 'server', 500);
  else next(err);
});

if (PLATFORM) {
  await ensurePlatform();
  await ensureConnector();
  await ensureDirectory(ppool);
  for (const t of await activeTenants()) await inTenant(t, () => ensureSchema());
  await syncMailAliases(UPLOAD_DIR).then((n) => n && console.log(`[diary] chamber email addresses: ${n}`)).catch((e) => console.warn('[diary] mail aliases:', e.message));
} else { await ensureSchema(); singleTz = await chamberTz(); }
if (!PLATFORM && DEMO && await isEmpty()) {
  const r = await seedDemo(UPLOAD_DIR);
  console.log(`[diary] demo data loaded: ${r.users} people, ${r.cases} cases`);
  await runReminders({ force: true });
}
if (PLATFORM) {
  // the same reminders, for each paying chamber in turn, inside its own database
  const tick = async () => { for (const t of await activeTenants().catch(() => [])) await loadTz(t).then(() => inTenant(t, () => runReminders())).catch((e) => console.warn(`[diary] reminders t${t}:`, e.message)); };
  if (process.env.REMINDERS !== 'off') { setTimeout(tick, 20_000); setInterval(tick, 5 * 60_000).unref?.(); }
} else startReminderClock();
app.listen(PORT, '127.0.0.1', () => console.log(`[diary] API on http://127.0.0.1:${PORT}`));
