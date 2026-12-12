/*
 * Emailing documents (scans, photographs, reports, drafts) from a case to its client, to colleagues and to anyone else
 * the sender types in. Every email:
 *   - comes from the chamber's own address (e.g. sharma-associates@lawsap.in), with Reply-To set to the person who sent it,
 *     so the client's answer reaches a human and the chamber stays identifiable;
 *   - is recorded in `emails` (who, when, to whom, which files with their SHA-256, the exact subject and message, and the
 *     result), shown on the case, and written to the audit trail. Nothing is sent that is not recorded.
 * In the demo every email goes only to the test inbox (DEMO_MAIL_SINK).
 * MAIL_TRANSPORT=json writes the message to the record instead of sending (tests).
 */
import fs from 'node:fs';
import crypto from 'node:crypto';
import nodemailer from 'nodemailer';

const MAX_BYTES = 15 * 1024 * 1024;          // attachments together; most mail systems refuse much more
const MAX_RECIPIENTS = 20, MAX_EXTRA = 10, MAX_FILES = 20;
const EMAIL_RE = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[A-Za-z]{2,}$/;

let tx = null;
function transport() {
  if (tx) return tx;
  if (process.env.MAIL_TRANSPORT === 'json') return (tx = nodemailer.createTransport({ jsonTransport: true }));
  const user = process.env.MAIL_SMTP_USER || process.env.SMTP_USER, pass = process.env.MAIL_SMTP_PASS || process.env.SMTP_PASS;
  if (!user || !pass) return null;
  tx = nodemailer.createTransport({ host: process.env.MAIL_SMTP_HOST || process.env.SMTP_HOST || '127.0.0.1', port: Number(process.env.SMTP_PORT || 587),
    secure: false, auth: { user, pass }, tls: { rejectUnauthorized: (process.env.MAIL_SMTP_HOST || process.env.SMTP_HOST || '127.0.0.1') !== '127.0.0.1' } });
  return tx;
}
const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

export function mountMailout(app, d) {
  const { pool, auth, wrap, bad, str, audit, loadCase, docAccess, getSettings, STAFF, DEMO } = d;

  /** the chamber's sending address and name */
  async function sender() {
    const s = await getSettings();
    const fallback = process.env.MAIL_SMTP_USER || process.env.SMTP_USER || '';
    return { name: s.chamber_name || 'LawSap', address: s.chamber_email || fallback };
  }

  // who can be ticked: the client of the case and the chamber's people (with an email address)
  app.get('/api/email/recipients', auth(...STAFF), wrap(async (req, res) => {
    const caseId = Number(req.query.case) || 0;
    const c = caseId ? await loadCase(req.user, caseId) : null;
    if (caseId && !c) return bad(res, 'notFound', 404);
    const client = c && c.client_id ? (await pool.query("SELECT id, name, email FROM users WHERE id = ? AND active = 1 AND email IS NOT NULL AND email <> ''", [c.client_id]))[0] : [];
    const [team] = await pool.query(`SELECT id, name, email, title, role FROM users WHERE role IN ('senior','partner','junior','clerk') AND active = 1 AND email IS NOT NULL AND email <> '' AND id <> ?
      ORDER BY FIELD(role, 'senior', 'partner', 'junior', 'clerk'), name`, [req.user.id]);
    res.json({ from: await sender(), me: { name: req.user.name, email: req.user.email || null }, client, team, max_mb: MAX_BYTES / 1048576 });
  }));

  app.post('/api/email/send', auth(...STAFF), wrap(async (req, res) => {
    const u = req.user, b = req.body || {};
    const c = await loadCase(u, b.case_id);
    if (!c) return bad(res, 'notFound', 404);
    // the files: documents of this case that the sender may open
    const ids = [...new Set((Array.isArray(b.documents) ? b.documents : []).map(Number).filter(Boolean))].slice(0, MAX_FILES + 1);
    if (!ids.length) return bad(res, 'emailNoFiles');
    if (ids.length > MAX_FILES) return bad(res, 'emailTooMany');
    const [docs] = await pool.query('SELECT * FROM documents WHERE id IN (?) AND case_id = ?', [ids, c.id]);
    if (docs.length !== ids.length) return bad(res, 'notFound', 404);
    const files = [];
    for (const doc of docs) {
      const acc = await docAccess(u, doc);
      if (!acc || !fs.existsSync(acc.file)) return bad(res, 'notFound', 404);
      files.push({ id: doc.id, title: doc.title, name: doc.file_name, mime: doc.mime, size: doc.size, path: acc.file });
    }
    if (files.reduce((n, f) => n + Number(f.size || 0), 0) > MAX_BYTES) return bad(res, 'emailTooBig', 413);
    // the people: ticked users (only the case's client or chamber staff) plus typed addresses
    const want = [...new Set((Array.isArray(b.users) ? b.users : []).map(Number).filter(Boolean))];
    const [people] = want.length ? await pool.query("SELECT id, name, email, role FROM users WHERE id IN (?) AND active = 1 AND email IS NOT NULL AND email <> ''", [want]) : [[]];
    const to = [];
    for (const p of people) {
      if (p.role === 'client' && p.id !== c.client_id) return bad(res, 'forbidden', 403);
      if (!STAFF.includes(p.role) && p.role !== 'client') return bad(res, 'forbidden', 403);
      to.push({ user_id: p.id, name: p.name, email: p.email, kind: p.role === 'client' ? 'client' : 'team' });
    }
    if (people.length !== want.length) return bad(res, 'notFound', 404);
    const extra = (Array.isArray(b.extra) ? b.extra : []).map((x) => String(x || '').trim().toLowerCase()).filter(Boolean);
    if (extra.length > MAX_EXTRA) return bad(res, 'emailTooMany');
    for (const e of extra) {
      if (!EMAIL_RE.test(e) || e.length > 190) return bad(res, 'emailBadAddress');
      if (!to.some((x) => x.email.toLowerCase() === e)) to.push({ user_id: null, name: null, email: e, kind: 'other' });
    }
    if (!to.length) return bad(res, 'emailNoRecipients');
    if (to.length > MAX_RECIPIENTS) return bad(res, 'emailTooMany');
    const subject = str(b.subject, 200) || `${files[0].title}${files.length > 1 ? ` and ${files.length - 1} more` : ''} — ${c.case_no || 'case'}`;
    const message = str(b.message, 5000);

    const from = await sender();
    const sign = `\n\n—\nSent by ${u.name} for ${from.name}${u.email ? ` (reply to ${u.email})` : ''}.\nAttached: ${files.map((f) => f.name).join(', ')}`;
    const sink = process.env.DEMO_MAIL_SINK;
    const mail = {
      from: { name: from.name, address: from.address },
      to: DEMO ? sink : to.map((x) => (x.name ? { name: x.name, address: x.email } : x.email)),
      replyTo: u.email || from.address,
      subject: DEMO ? `[Demo → ${to.map((x) => x.email).join(', ')}] ${subject}` : subject,
      text: `${message}${sign}`,
      attachments: files.map((f) => ({ filename: f.name, path: f.path, contentType: f.mime })),
      headers: { 'X-LawSap-Chamber': from.name },
    };
    const fileRows = files.map((f) => ({ id: f.id, title: f.title, name: f.name, size: f.size, sha256: sha256(f.path) }));
    let status = 'sent', error = null, messageId = null;
    const t = transport();
    if (!t || (DEMO && !sink)) { status = 'failed'; error = 'email is not set up on this server'; }
    else {
      try { const r = await t.sendMail(mail); messageId = r.messageId || null; }
      catch (e) { status = 'failed'; error = String(e.message || e).slice(0, 300); console.warn('[diary] email send failed:', error); }
    }
    const [ins] = await pool.query(`INSERT INTO emails (case_id, sent_by, from_addr, reply_to, recipients, subject, message, files, status, error, message_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [c.id, u.id, from.address, mail.replyTo, JSON.stringify(to), subject, message, JSON.stringify(fileRows), status, error, messageId]);
    await audit(u.id, status === 'sent' ? 'email.sent' : 'email.failed', `${subject} → ${to.map((x) => x.email).join(', ')}`, c.id);
    if (status !== 'sent') return res.status(502).json({ error: 'emailFailed', message: 'emailFailed', id: ins.insertId, detail: error });
    res.json({ ok: true, id: ins.insertId, to: to.map((x) => x.email) });
  }));

  // the record: a case's emails (anyone who can see the case), or every email (heads of chamber and partners) / my own (others)
  app.get('/api/email/log', auth(...STAFF), wrap(async (req, res) => {
    const caseId = Number(req.query.case) || 0;
    let rows;
    if (caseId) {
      if (!await loadCase(req.user, caseId)) return bad(res, 'notFound', 404);
      [rows] = await pool.query('SELECT e.*, u.name AS sent_by_name FROM emails e LEFT JOIN users u ON u.id = e.sent_by WHERE e.case_id = ? ORDER BY e.id DESC LIMIT 200', [caseId]);
    } else {
      const all = ['senior', 'partner'].includes(req.user.role);
      [rows] = await pool.query(`SELECT e.*, u.name AS sent_by_name, c.case_no FROM emails e LEFT JOIN users u ON u.id = e.sent_by LEFT JOIN cases c ON c.id = e.case_id
        ${all ? '' : 'WHERE e.sent_by = ?'} ORDER BY e.id DESC LIMIT 300`, all ? [] : [req.user.id]);
    }
    const parse = (s) => { try { return JSON.parse(s); } catch { return []; } };
    res.json({ emails: rows.map((r) => ({ ...r, recipients: parse(r.recipients), files: parse(r.files) })) });
  }));
}
