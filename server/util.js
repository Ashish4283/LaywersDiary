/**
 * Shared helpers: India time, dates, passwords, sessions, labels, and a tiny PDF
 * writer for the demo's sample documents.
 *
 * Courts work in India time and on calendar dates, so dates are stored as plain
 * 'YYYY-MM-DD' strings in IST and never pass through a time-zone conversion.
 */
import crypto from 'node:crypto';

// "Today" and the hour are the chamber's local ones. The time zone comes from the current chamber (zone.get, set by
// index.js from the chamber's settings), else the country's default. The names todayIST/istHour are kept for history.
export const zone = { get: () => null, def: process.env.DEFAULT_TZ || 'Asia/Kolkata' };
const fmts = new Map();
function localParts() {
  const tz = zone.get() || zone.def;
  if (!fmts.has(tz)) fmts.set(tz, new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }));
  const p = Object.fromEntries(fmts.get(tz).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) % 24 };
}
export const todayIST = () => localParts().date;
export const istHour = () => localParts().hour;
export const todayLocal = todayIST;
export function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
export const weekday = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();     // 0 = Sunday
export const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
export const isTime = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s || ''));
export const str = (v, max = 500) => String(v ?? '').trim().slice(0, max);

export function fmtDate(date, lang = 'en', opts = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!date) return '';
  return new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', { timeZone: 'UTC', ...opts })
    .format(new Date(`${String(date).slice(0, 10)}T00:00:00Z`));
}

/* ------------------------------------------------------------- passwords --- */
export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(String(pw), salt, 32);
  return `scrypt$${salt.toString('base64')}$${h.toString('base64')}`;
}
export function verifyPassword(pw, stored) {
  try {
    const [, s, h] = String(stored).split('$');
    const calc = crypto.scryptSync(String(pw), Buffer.from(s, 'base64'), 32);
    const want = Buffer.from(h, 'base64');
    return calc.length === want.length && crypto.timingSafeEqual(calc, want);
  } catch { return false; }
}

/* --------------------------------------------------------------- sessions --- */
const secret = () => process.env.SESSION_SECRET || '';
export function signSession(uid, ttlSec) {
  const payload = `${uid}.${Date.now() + ttlSec * 1000}.${crypto.randomBytes(8).toString('hex')}`;
  return `${payload}.${crypto.createHmac('sha256', secret()).update(payload).digest('base64url')}`;
}
export function readSession(tok) {
  if (!tok || !secret()) return null;
  const i = tok.lastIndexOf('.');
  if (i < 0) return null;
  const payload = tok.slice(0, i), sig = tok.slice(i + 1);
  const want = crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  const [uid, exp] = payload.split('.');
  return Number(exp) > Date.now() ? Number(uid) || null : null;
}
export function parseCookies(header = '') {
  const out = {};
  for (const part of String(header).split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

/* ----------------------------------------------------------------- labels --- */
// Hindi wording is a draft for the chamber to review: court terms vary by state.
export const PURPOSES = {
  admission: { en: 'Admission', hi: 'ग्रहण (एडमिशन)' },
  notice: { en: 'Notice / Appearance', hi: 'नोटिस / उपस्थिति' },
  reply: { en: 'Reply / Written statement', hi: 'जवाब / लिखित कथन' },
  issues: { en: 'Framing of issues', hi: 'विवाद्यक तय करना' },
  evidence: { en: 'Evidence', hi: 'साक्ष्य' },
  cross: { en: 'Cross-examination', hi: 'प्रति-परीक्षा (जिरह)' },
  arguments: { en: 'Arguments', hi: 'बहस' },
  bail: { en: 'Bail hearing', hi: 'ज़मानत पर सुनवाई' },
  mediation: { en: 'Mediation', hi: 'मध्यस्थता' },
  orders: { en: 'Orders', hi: 'आदेश' },
  judgment: { en: 'Judgment', hi: 'निर्णय' },
  compliance: { en: 'Compliance', hi: 'अनुपालन' },
  final: { en: 'Final hearing', hi: 'अंतिम सुनवाई' },
};
export const STAGES = {
  filing: { en: 'Filing', hi: 'दाखिल' },
  admission: { en: 'Admission', hi: 'ग्रहण' },
  notice: { en: 'Notice', hi: 'नोटिस' },
  pleadings: { en: 'Pleadings', hi: 'अभिवचन' },
  evidence: { en: 'Evidence', hi: 'साक्ष्य' },
  arguments: { en: 'Arguments', hi: 'बहस' },
  reserved: { en: 'Reserved for orders', hi: 'आदेश हेतु सुरक्षित' },
  judgment: { en: 'Judgment', hi: 'निर्णय' },
  execution: { en: 'Execution', hi: 'निष्पादन' },
  disposed: { en: 'Disposed', hi: 'निस्तारित' },
};
export const label = (map, key, lang) => (map[key] ? map[key][lang === 'hi' ? 'hi' : 'en'] : key);

/* -------------------------------------------------------------------- PDF --- */
/** A one-page text PDF (Helvetica), enough for the demo's sample documents. */
export function makePdf(title, lines) {
  const safe = (s) => String(s).replace(/[^\x20-\x7E]/g, '?').replace(/([\\()])/g, '\\$1');
  let y = 780;
  let content = `BT /F2 17 Tf 56 ${y} Td (${safe(title)}) Tj ET\n`;
  y -= 18;
  content += `BT /F1 9 Tf 56 ${y} Td (DEMO DOCUMENT - fictional parties and facts - LawSap by Creative4AI) Tj ET\n`;
  y -= 30;
  for (const line of lines) {
    if (y < 60) break;
    const bold = line.startsWith('# ');
    content += `BT /F${bold ? 2 : 1} ${bold ? 12 : 11} Tf 56 ${y} Td (${safe(bold ? line.slice(2) : line)}) Tj ET\n`;
    y -= bold ? 22 : 17;
  }
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}endstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => { offsets.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
