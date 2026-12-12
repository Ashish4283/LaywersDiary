/*
 * Accounts (billing), Pro plan.
 * - A catalogue of the chamber's fees, expenses and services, with its rates (the head of chamber sets it).
 * - An account for every case, and for every "service matter": work for a client without a case (spot photographs,
 *   certified copies, serving or replying to a notice, consultation...).
 * - Each account is a list of lines: charges (fee, expense, service, platform), credits, and payments received.
 *   A charge can be "included" (shown to the client, but no extra amount). A line can carry proof (a photo or scan of
 *   the postal receipt, the copy-fee receipt...). Nothing is ever deleted: a wrong line is voided, with the reason.
 * - Invoices (numbered per financial year) collect the account's charges not yet invoiced; receipts are given for payments.
 * - Who sees money: the head of chamber, the clerk, and the advocates the head allows. A client sees their own accounts.
 * Amounts are kept in paise (whole numbers).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import QRCode from 'qrcode';
import { serviceLabel } from './services.js';

export const CHARGE_KINDS = ['fee', 'expense', 'service', 'platform'];
export const SERVICES = ['spot', 'copies', 'notice_serve', 'notice_reply', 'consultation', 'retrieval', 'other'];
const KINDS = [...CHARGE_KINDS, 'credit', 'payment'];
const METHODS = ['cash', 'upi', 'bank', 'cheque', 'card', 'other'];

export const rupees = (paise) => `Rs. ${(Number(paise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const addDaysIso = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const toPaise = (v) => { const n = Math.round(Number(String(v ?? '').replace(/[, ]/g, '')) * 100); return Number.isFinite(n) && n >= 0 && n <= 1e11 ? n : null; };
export function fy(dateStr) {   // Indian financial year: April to March
  const [y, m] = String(dateStr).split('-').map(Number);
  const s = m >= 4 ? y : y - 1;
  return `${s}-${String((s + 1) % 100).padStart(2, '0')}`;
}
/** Totals of an account's lines: charged (extra), included, credits, paid, balance due. */
export function totals(lines) {
  const t = { charged: 0, included: 0, credits: 0, paid: 0, expenses: 0, fees: 0 };
  for (const l of lines) {
    if (l.void) continue;
    if (l.kind === 'payment') t.paid += l.amount;
    else if (l.kind === 'credit') t.credits += l.amount;
    else if (l.included) t.included += l.amount;
    else { t.charged += l.amount; if (l.kind === 'expense') t.expenses += l.amount; else t.fees += l.amount; }
  }
  t.balance = t.charged - t.credits - t.paid;
  return t;
}

export function mountBilling(app, d) {
  const { pool, auth, wrap, bad, pro, audit, notify, loadCase, str, isDate, todayIST, upload, UPLOAD_DIR, getSettings, setSetting, STAFF, normPhone } = d;
  const DIR = path.join(UPLOAD_DIR, 'billing');
  const canBill = (u) => u.role === 'senior' || u.role === 'clerk' || (['partner', 'junior'].includes(u.role) && Boolean(u.billing));
  const biller = wrap(async (req, res, next) => (canBill(req.user) ? next() : bad(res, 'noBilling', 403)));
  const head = wrap(async (req, res, next) => (req.user.role === 'senior' ? next() : bad(res, 'forbidden', 403)));
  const lineOut = (l, forClient = false) => ({ id: l.id, kind: l.kind, description: l.description, qty: Number(l.qty), rate: l.rate, amount: l.amount,
    included: Boolean(l.included), on_date: l.on_date instanceof Date ? l.on_date.toISOString().slice(0, 10) : String(l.on_date).slice(0, 10),
    method: l.method, reference: forClient ? null : l.reference, receipt_no: l.receipt_no, invoice_no: l.invoice_no || null, invoice_id: l.invoice_id,
    proof: Boolean(l.proof_stored), void: Boolean(l.void), void_reason: l.void_reason, by: forClient ? null : l.by_name || null, created_at: l.created_at });
  async function lines(where, args) {
    const [rows] = await pool.query(`SELECT l.*, i.no AS invoice_no, u.name AS by_name FROM bill_lines l LEFT JOIN invoices i ON i.id = l.invoice_id
      LEFT JOIN users u ON u.id = l.created_by WHERE ${where} ORDER BY l.on_date, l.id`, args);
    return rows;
  }
  // an account is a case or a service matter
  async function account(u, q) {
    if (Number(q.case)) {
      const c = await loadCase(u, q.case);
      if (!c) return null;
      return { type: 'case', id: c.id, title: `${c.case_no} - ${c.petitioner} vs ${c.respondent}`, client_id: c.client_id, client_name: c.client_name, where: 'l.case_id = ?' };
    }
    if (Number(q.matter)) {
      const [[m]] = await pool.query('SELECT m.*, c.name AS client_name FROM matters m JOIN users c ON c.id = m.client_id WHERE m.id = ?', [Number(q.matter)]);
      if (!m || (u.role === 'client' && m.client_id !== u.id)) return null;
      return { type: 'matter', id: m.id, title: m.title, service: m.service, status: m.status, client_id: m.client_id, client_name: m.client_name, where: 'l.matter_id = ?' };
    }
    return null;
  }
  const accountOut = (a, ls, forClient) => ({ type: a.type, id: a.id, title: a.title, service: a.service || null, status: a.status || null, client: { id: a.client_id, name: a.client_name },
    lines: ls.filter((l) => !forClient || !l.void).map((l) => lineOut(l, forClient)), totals: totals(ls) });

  /* ---- who may see accounts (the head decides for the advocates) ---- */
  app.get('/api/billing/people', auth('senior'), pro, wrap(async (req, res) => {
    const [rows] = await pool.query("SELECT id, name, role, billing FROM users WHERE role IN ('partner', 'junior', 'clerk') AND active = 1 ORDER BY FIELD(role, 'clerk', 'partner', 'junior'), name");
    res.json({ people: rows.map((p) => ({ id: p.id, name: p.name, role: p.role, billing: p.role === 'clerk' || Boolean(p.billing) })) });
  }));
  app.put('/api/billing/people/:id', auth('senior'), pro, wrap(async (req, res) => {
    const [r] = await pool.query("UPDATE users SET billing = ? WHERE id = ? AND role IN ('partner', 'junior')", [req.body?.billing ? 1 : 0, Number(req.params.id) || 0]);
    if (!r.affectedRows) return bad(res, 'notFound', 404);
    await audit(req.user.id, req.body?.billing ? 'bill.grant' : 'bill.revoke', String(req.params.id));
    res.json({ ok: true });
  }));

  /* ---- the catalogue ---- */
  app.get('/api/billing/items', auth(...STAFF), pro, biller, wrap(async (req, res) => {
    const [rows] = await pool.query('SELECT * FROM bill_items ORDER BY active DESC, FIELD(kind, "fee", "service", "expense", "platform"), sort, name');
    res.json({ items: rows.map((i) => ({ ...i, active: Boolean(i.active) })) });
  }));
  const itemFields = (b) => ({ kind: CHARGE_KINDS.includes(b.kind) ? b.kind : null, name: str(b.name, 160), name_hi: str(b.name_hi, 160) || null,
    rate: toPaise(b.rate ?? 0), unit: str(b.unit, 40) || null, included: b.included ? 1 : 0 });
  app.post('/api/billing/items', auth('senior'), pro, wrap(async (req, res) => {
    const f = itemFields(req.body || {});
    if (!f.kind || !f.name || f.rate === null) return bad(res, 'missingFields');
    const [r] = await pool.query('INSERT INTO bill_items SET ?', [f]);
    await audit(req.user.id, 'bill.item', f.name);
    res.json({ ok: true, id: r.insertId });
  }));
  app.patch('/api/billing/items/:id', auth('senior'), pro, wrap(async (req, res) => {
    const b = req.body || {};
    const f = itemFields(b);
    if (!f.kind || !f.name || f.rate === null) return bad(res, 'missingFields');
    await pool.query('UPDATE bill_items SET ?, active = ? WHERE id = ?', [f, b.active === false ? 0 : 1, Number(req.params.id) || 0]);
    res.json({ ok: true });
  }));

  /* ---- clients with what they owe; service matters ---- */
  app.get('/api/billing/clients', auth(...STAFF), pro, biller, wrap(async (req, res) => {
    const [cl] = await pool.query("SELECT id, name, phone FROM users WHERE role = 'client' AND active = 1 ORDER BY name");
    const [ls] = await pool.query(`SELECT l.kind, l.amount, l.included, l.void, COALESCE(c.client_id, m.client_id) AS client_id FROM bill_lines l
      LEFT JOIN cases c ON c.id = l.case_id LEFT JOIN matters m ON m.id = l.matter_id`);
    const [cn] = await pool.query('SELECT client_id, COUNT(*) n FROM cases WHERE client_id IS NOT NULL GROUP BY client_id');
    const [mn] = await pool.query('SELECT client_id, COUNT(*) n FROM matters GROUP BY client_id');
    res.json({ clients: cl.map((c) => {
      const t = totals(ls.filter((l) => l.client_id === c.id));
      return { ...c, cases: (cn.find((x) => x.client_id === c.id) || {}).n || 0, matters: (mn.find((x) => x.client_id === c.id) || {}).n || 0, ...t };
    }) });
  }));
  app.get('/api/billing/clients/:id', auth(...STAFF), pro, biller, wrap(async (req, res) => {
    const id = Number(req.params.id) || 0;
    const [[c]] = await pool.query("SELECT id, name, phone, email FROM users WHERE id = ? AND role = 'client'", [id]);
    if (!c) return bad(res, 'notFound', 404);
    const [cases] = await pool.query('SELECT id, case_no, petitioner, respondent, status FROM cases WHERE client_id = ? ORDER BY id', [id]);
    const [ms] = await pool.query('SELECT * FROM matters WHERE client_id = ? ORDER BY id DESC', [id]);
    const all = await lines('(l.case_id IN (?) OR l.matter_id IN (?))', [cases.map((x) => x.id).concat(0), ms.map((x) => x.id).concat(0)]);
    res.json({ client: c,
      cases: cases.map((x) => ({ ...x, totals: totals(all.filter((l) => l.case_id === x.id)) })),
      matters: ms.map((x) => ({ ...x, totals: totals(all.filter((l) => l.matter_id === x.id)) })), totals: totals(all) });
  }));
  app.post('/api/billing/matters', auth(...STAFF), pro, biller, wrap(async (req, res) => {
    const b = req.body || {};
    const title = str(b.title, 200);
    if (!title || !SERVICES.includes(b.service)) return bad(res, 'missingFields');
    let clientId = Number(b.client_id) || null;
    if (clientId) {
      const [[c]] = await pool.query("SELECT id FROM users WHERE id = ? AND role = 'client'", [clientId]);
      if (!c) return bad(res, 'notFound', 404);
    } else {
      // a new client, who has no case: a name and a mobile number (they can then see this account in the portal)
      const phone = normPhone(b.phone), name = str(b.name, 120);
      if (phone.length !== 10) return bad(res, 'badPhone');
      if (!name) return bad(res, 'missingFields');
      const [[ex]] = await pool.query('SELECT id, role FROM users WHERE phone = ?', [phone]);
      if (ex && ex.role === 'detective') await pool.query("UPDATE users SET role = 'client', title = 'Client' WHERE id = ?", [ex.id]);
      else if (ex && ex.role !== 'client') return bad(res, 'phoneTaken');
      clientId = ex ? ex.id : (await pool.query("INSERT INTO users (role, name, title, phone, lang) VALUES ('client', ?, 'Client', ?, ?)", [name, phone, b.lang === 'hi' ? 'hi' : 'en']))[0].insertId;
    }
    const [r] = await pool.query('INSERT INTO matters (client_id, service, title, notes, created_by) VALUES (?, ?, ?, ?, ?)',
      [clientId, b.service, title, str(b.notes, 2000) || null, req.user.id]);
    await audit(req.user.id, 'bill.matter', title);
    res.json({ ok: true, id: r.insertId, client_id: clientId });
  }));
  app.patch('/api/billing/matters/:id', auth(...STAFF), pro, biller, wrap(async (req, res) => {
    const b = req.body || {};
    await pool.query('UPDATE matters SET status = ? WHERE id = ?', [b.status === 'closed' ? 'closed' : 'open', Number(req.params.id) || 0]);
    res.json({ ok: true });
  }));

  /* ---- an account and its lines ---- */
  app.get('/api/billing/account', auth(...STAFF), pro, biller, wrap(async (req, res) => {
    const a = await account(req.user, req.query);
    if (!a) return bad(res, 'notFound', 404);
    const ls = await lines(a.where, [a.id]);
    const [inv] = await pool.query(`SELECT id, no, issued_on, total FROM invoices WHERE ${a.type === 'case' ? 'case_id' : 'matter_id'} = ? ORDER BY id`, [a.id]);
    res.json({ ...accountOut(a, ls, false), invoices: inv });
  }));
  app.post('/api/billing/lines', auth(...STAFF), pro, biller, upload.single('proof'), wrap(async (req, res) => {
    const drop = () => req.file && fs.rm(req.file.path, { force: true }, () => {});
    const b = req.body || {};
    const a = await account(req.user, b);
    if (!a) { drop(); return bad(res, 'notFound', 404); }
    if (!KINDS.includes(b.kind)) { drop(); return bad(res, 'missingFields'); }
    const qty = Math.max(0.01, Math.min(10000, Number(b.qty) || 1));
    const rate = toPaise(b.rate ?? b.amount);
    const description = str(b.description, 300);
    if (rate === null || rate === 0 || !description) { drop(); return bad(res, 'missingFields'); }
    const amount = Math.round(rate * qty);
    const on = isDate(b.on_date) ? b.on_date : todayIST();
    let proof = null;
    if (req.file) {
      if (!/^(image\/(jpeg|png)|application\/pdf)$/.test(req.file.mimetype)) { drop(); return bad(res, 'badFile'); }
      fs.mkdirSync(DIR, { recursive: true });
      proof = `${crypto.randomUUID()}${req.file.mimetype === 'application/pdf' ? '.pdf' : req.file.mimetype === 'image/png' ? '.png' : '.jpg'}`;
      fs.renameSync(req.file.path, path.join(DIR, proof));
    }
    let receipt = null;
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      if (b.kind === 'payment') {   // receipts are numbered per financial year
        const y = fy(on);
        const [[n]] = await conn.query('SELECT COUNT(*) n FROM bill_lines WHERE receipt_no LIKE ? FOR UPDATE', [`RCT/${y}/%`]);
        receipt = `RCT/${y}/${String(n.n + 1).padStart(4, '0')}`;
      }
      const [r] = await conn.query(`INSERT INTO bill_lines (case_id, matter_id, kind, item_id, description, qty, rate, amount, included, on_date, method, reference,
        receipt_no, proof_stored, proof_mime, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [a.type === 'case' ? a.id : null, a.type === 'matter' ? a.id : null, b.kind, Number(b.item_id) || null, description, qty, rate, amount,
        CHARGE_KINDS.includes(b.kind) && String(b.included) === 'true' ? 1 : 0, on, b.kind === 'payment' ? (METHODS.includes(b.method) ? b.method : 'other') : null,
        str(b.reference, 120) || null, receipt, proof, req.file ? req.file.mimetype : null, req.user.id]);
      if (a.type === 'case' && /^[hds]:\d+$/.test(String(b.ref || ''))) await conn.query("INSERT IGNORE INTO bill_done (ref, case_id, status, by_id) VALUES (?, ?, 'added', ?)", [b.ref, a.id, req.user.id]);
      await conn.commit();
      await audit(req.user.id, b.kind === 'payment' ? 'bill.payment' : 'bill.charge', `${description} ${rupees(amount)}`, a.type === 'case' ? a.id : null);
      if (b.kind === 'payment' && a.client_id) {
        await notify([a.client_id], (lng) => ({ title: lng === 'hi' ? `भुगतान प्राप्त: ${rupees(amount)}` : `Payment received: ${rupees(amount)}`,
          body: `${a.title} · ${receipt}`, sms: lng === 'hi' ? `${rupees(amount)} का भुगतान प्राप्त हुआ (${receipt})। धन्यवाद।` : `We have received ${rupees(amount)} (${receipt}). Thank you.` }),
        { kind: 'billing', link: '#/accounts' });
      }
      res.json({ ok: true, id: r.insertId, amount, receipt_no: receipt });
    } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
  }));
  app.post('/api/billing/lines/:id/void', auth(...STAFF), pro, biller, wrap(async (req, res) => {
    const reason = str(req.body?.reason, 300);
    if (!reason) return bad(res, 'missingFields');
    const [[l]] = await pool.query('SELECT * FROM bill_lines WHERE id = ?', [Number(req.params.id) || 0]);
    if (!l || !(await account(req.user, { case: l.case_id, matter: l.matter_id }))) return bad(res, 'notFound', 404);
    if (l.invoice_id) return bad(res, 'invoiced');   // an invoiced charge stays; give a credit instead
    await pool.query('UPDATE bill_lines SET void = 1, void_reason = ?, void_by = ?, void_at = NOW() WHERE id = ?', [reason, req.user.id, l.id]);
    await audit(req.user.id, 'bill.void', `${l.description} (${reason})`, l.case_id);
    res.json({ ok: true });
  }));

  /* ---- invoices and receipts (PDF) ---- */
  app.post('/api/billing/invoices', auth(...STAFF), pro, biller, wrap(async (req, res) => {
    const a = await account(req.user, req.body || {});
    if (!a) return bad(res, 'notFound', 404);
    const conn = await pool.getConnection();
    let id, no;
    try {
      await conn.beginTransaction();
      const [open] = await conn.query(`SELECT id, amount, included FROM bill_lines l WHERE ${a.where} AND l.void = 0 AND l.invoice_id IS NULL AND l.kind IN (?) FOR UPDATE`, [a.id, CHARGE_KINDS]);
      if (!open.length) { await conn.rollback(); return bad(res, 'nothingToInvoice'); }
      const y = fy(todayIST());
      const [[n]] = await conn.query('SELECT COUNT(*) n FROM invoices WHERE no LIKE ? FOR UPDATE', [`INV/${y}/%`]);
      no = `INV/${y}/${String(n.n + 1).padStart(4, '0')}`;
      const total = open.filter((l) => !l.included).reduce((s, l) => s + l.amount, 0);
      const [r] = await conn.query('INSERT INTO invoices (no, client_id, case_id, matter_id, issued_on, total, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [no, a.client_id, a.type === 'case' ? a.id : null, a.type === 'matter' ? a.id : null, todayIST(), total, req.user.id]);
      id = r.insertId;
      await conn.query('UPDATE bill_lines SET invoice_id = ? WHERE id IN (?)', [id, open.map((l) => l.id)]);
      await conn.commit();
    } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
    await audit(req.user.id, 'bill.invoice', no, a.type === 'case' ? a.id : null);
    if (a.client_id) {
      await notify([a.client_id], (lng) => ({ title: lng === 'hi' ? `नया बिल ${no}` : `New invoice ${no}`, body: a.title,
        sms: lng === 'hi' ? `आपका बिल ${no} The Lawyer's Diary में देखें।` : `Your invoice ${no} is in The Lawyer's Diary.` }), { kind: 'billing', link: '#/accounts' });
    }
    res.json({ ok: true, id, no });
  }));
  // a client may open their own; the chamber's billers any
  async function mayOpen(u, clientId) { return u.role === 'client' ? u.id === clientId : STAFF.includes(u.role) && canBill(u); }
  app.get('/api/billing/invoices/:id.pdf', auth(), pro, wrap(async (req, res) => {
    const [[inv]] = await pool.query('SELECT * FROM invoices WHERE id = ?', [Number(req.params.id) || 0]);
    if (!inv || !(await mayOpen(req.user, inv.client_id))) return bad(res, 'notFound', 404);
    const a = await account({ ...req.user, role: 'senior' }, { case: inv.case_id, matter: inv.matter_id });
    const ls = (await lines('l.invoice_id = ?', [inv.id])).filter((l) => !l.void);
    const s = await getSettings();
    // the QR asks only for what is still due (an advance may already cover part of this invoice)
    const due = Math.min(inv.total, totals(await lines(a.where, [a.id])).balance);
    const qr = s.upi_id && due > 0 ? await QRCode.toBuffer(upiLink(s, due, inv.no), { type: 'png', margin: 1, width: 360, errorCorrectionLevel: 'M' }) : null;
    const pdf = await billPdf(s, { title: 'INVOICE', no: inv.no, date: inv.issued_on, a, ls, total: inv.total, qr, due });
    res.set('Content-Type', 'application/pdf').set('Content-Disposition', `inline; filename="${inv.no.replace(/\//g, '-')}.pdf"`).send(Buffer.from(pdf));
  }));
  app.get('/api/billing/receipts/:id.pdf', auth(), pro, wrap(async (req, res) => {
    const [[l]] = await pool.query("SELECT * FROM bill_lines WHERE id = ? AND kind = 'payment' AND void = 0", [Number(req.params.id) || 0]);
    const a = l && await account({ id: 0, role: 'senior' }, { case: l.case_id, matter: l.matter_id });
    if (!a || !(await mayOpen(req.user, a.client_id))) return bad(res, 'notFound', 404);
    const t = totals(await lines(a.where, [a.id]));
    const pdf = await billPdf(await getSettings(), { title: 'RECEIPT', no: l.receipt_no, date: l.on_date, a, payment: l, balance: t.balance });
    res.set('Content-Type', 'application/pdf').set('Content-Disposition', `inline; filename="${l.receipt_no.replace(/\//g, '-')}.pdf"`).send(Buffer.from(pdf));
  }));
  app.get('/api/billing/lines/:id/proof', auth(), pro, wrap(async (req, res) => {
    const [[l]] = await pool.query('SELECT * FROM bill_lines WHERE id = ? AND proof_stored IS NOT NULL', [Number(req.params.id) || 0]);
    const a = l && await account({ id: 0, role: 'senior' }, { case: l.case_id, matter: l.matter_id });
    if (!a || !(await mayOpen(req.user, a.client_id)) || (req.user.role === 'client' && l.void)) return bad(res, 'notFound', 404);
    res.set('Content-Type', l.proof_mime).set('X-Content-Type-Options', 'nosniff');
    fs.createReadStream(path.join(DIR, path.basename(l.proof_stored))).pipe(res);
  }));


  /* ---- stage 2: charges suggested from work done (hearings held, drafts made, spot photograph reports) ---- */
  const autoItem = async (auto) => (await pool.query('SELECT * FROM bill_items WHERE auto = ? AND active = 1 ORDER BY id LIMIT 1', [auto]))[0][0] || null;
  app.get('/api/billing/suggestions', auth(...STAFF), pro, biller, wrap(async (req, res) => {
    const c = await loadCase(req.user, req.query.case);
    if (!c) return bad(res, 'notFound', 404);
    const [done] = await pool.query('SELECT ref FROM bill_done WHERE case_id = ?', [c.id]);
    const skip = new Set(done.map((x) => x.ref));
    const [hs] = await pool.query("SELECT id, hearing_date, purpose FROM hearings WHERE case_id = ? AND status IN ('held', 'adjourned') AND hearing_date <= ? ORDER BY hearing_date DESC LIMIT 40", [c.id, todayIST()]);
    const [ds] = await pool.query('SELECT id, title, created_at FROM drafts WHERE case_id = ? ORDER BY id DESC LIMIT 40', [c.id]);
    const [ss] = await pool.query('SELECT s.id, s.title, d.created_at FROM spot_sets s JOIN documents d ON d.id = s.report_id WHERE s.case_id = ? ORDER BY s.id DESC LIMIT 20', [c.id]);
    const [hearingI, draftI, spotI] = [await autoItem('hearing'), await autoItem('draft'), await autoItem('spot')];
    const ymd = (v) => (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);
    const out = [];
    const push = (ref, kind, description, on_date, item) => { if (!skip.has(ref)) out.push({ ref, kind, description, on_date, item_id: item ? item.id : null, rate: item ? item.rate : 0 }); };
    for (const h of hs) push(`h:${h.id}`, 'fee', `Appearance on the hearing of ${ymd(h.hearing_date)}${h.purpose ? ` (${h.purpose})` : ''}`, ymd(h.hearing_date), hearingI);
    for (const d of ds) push(`d:${d.id}`, 'fee', `Drafting: ${d.title}`.slice(0, 300), ymd(d.created_at), draftI);
    for (const s of ss) push(`s:${s.id}`, 'service', `Site visit and spot photographs: ${s.title}`.slice(0, 300), ymd(s.created_at), spotI);
    res.json({ suggestions: out.sort((a, b) => b.on_date.localeCompare(a.on_date)).slice(0, 40) });
  }));
  app.post('/api/billing/suggestions/dismiss', auth(...STAFF), pro, biller, wrap(async (req, res) => {
    const c = await loadCase(req.user, req.body?.case);
    const ref = String(req.body?.ref || '');
    if (!c || !/^[hds]:\d+$/.test(ref)) return bad(res, 'notFound', 404);
    await pool.query("INSERT IGNORE INTO bill_done (ref, case_id, status, by_id) VALUES (?, ?, 'dismissed', ?)", [ref, c.id, req.user.id]);
    res.json({ ok: true });
  }));

  /* ---- stage 2: the chamber's own UPI ID; clients pay the chamber directly (no money passes through the app) ---- */
  const UPI_RE = /^[\w.-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,63}$/;
  const upiLink = (s, paise, note) => `upi://pay?pa=${encodeURIComponent(s.upi_id)}&pn=${encodeURIComponent(s.upi_name || s.chamber_name || 'Advocate')}&am=${(paise / 100).toFixed(2)}&cu=INR&tn=${encodeURIComponent(String(note).slice(0, 60))}`;
  app.get('/api/billing/upi', auth(...STAFF), pro, biller, wrap(async (req, res) => { const s = await getSettings(); res.json({ upi_id: s.upi_id || '', upi_name: s.upi_name || '' }); }));
  app.put('/api/billing/upi', auth('senior'), pro, wrap(async (req, res) => {
    const id = str(req.body?.upi_id, 260), name = str(req.body?.upi_name, 80);
    if (id && !UPI_RE.test(id)) return bad(res, 'badUpi');
    await setSetting('upi_id', id); await setSetting('upi_name', name);
    await audit(req.user.id, 'bill.upi', id || '-');
    res.json({ ok: true });
  }));
  // a QR to pay what is due on one account (the client's own, or for the chamber to show)
  app.get('/api/billing/upi.svg', auth(), pro, wrap(async (req, res) => {
    const s = await getSettings();
    const a = await account({ id: req.user.id, role: req.user.role === 'client' ? 'client' : 'senior' }, req.query);
    if (!s.upi_id || !a || !(await mayOpen(req.user, a.client_id))) return bad(res, 'notFound', 404);
    const due = totals(await lines(a.where, [a.id])).balance;
    if (due <= 0) return bad(res, 'notFound', 404);
    const svg = await QRCode.toString(upiLink(s, due, a.title), { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
    res.set('Content-Type', 'image/svg+xml').set('Cache-Control', 'no-store').send(svg);
  }));

  /* ---- stage 2: what the chamber pays others for work (photographs, serving notices, typing...): the chamber's own costs ---- */
  app.get('/api/billing/payouts', auth(...STAFF), pro, biller, wrap(async (req, res) => {
    const [rows] = await pool.query(`SELECT p.*, u.name AS by_name, c.case_no FROM payouts p LEFT JOIN users u ON u.id = p.created_by LEFT JOIN cases c ON c.id = p.case_id
      ORDER BY p.on_date DESC, p.id DESC LIMIT 200`);
    const [people] = await pool.query("SELECT id, name FROM users WHERE active = 1 AND role IN ('detective', 'clerk', 'junior', 'partner') ORDER BY name");
    res.json({ payouts: rows.map((p) => ({ ...p, void: Boolean(p.void), on_date: (p.on_date instanceof Date ? p.on_date.toISOString() : String(p.on_date)).slice(0, 10) })),
      people, total: rows.filter((p) => !p.void).reduce((s2, p) => s2 + p.amount, 0) });
  }));
  app.post('/api/billing/payouts', auth(...STAFF), pro, biller, wrap(async (req, res) => {
    const b = req.body || {};
    const amount = toPaise(b.amount), description = str(b.description, 300);
    let payeeName = str(b.payee_name, 120), payeeId = Number(b.payee_id) || null;
    if (payeeId) { const [[p]] = await pool.query('SELECT name FROM users WHERE id = ?', [payeeId]); if (!p) return bad(res, 'notFound', 404); payeeName = p.name; }
    if (!amount || !description || !payeeName) return bad(res, 'missingFields');
    let caseId = null;
    if (Number(b.case_id)) { const c = await loadCase(req.user, b.case_id); if (!c) return bad(res, 'notFound', 404); caseId = c.id; }
    const [r] = await pool.query(`INSERT INTO payouts (payee_id, payee_name, case_id, description, amount, on_date, method, reference, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [payeeId, payeeName, caseId, description, amount, isDate(b.on_date) ? b.on_date : todayIST(),
      METHODS.includes(b.method) ? b.method : 'cash', str(b.reference, 120) || null, req.user.id]);
    await audit(req.user.id, 'bill.payout', `${payeeName} ${rupees(amount)}`, caseId);
    res.json({ ok: true, id: r.insertId });
  }));
  /* ---- Outsource: photo jobs and certified copies done by professionals outside the chamber ----
     Each job has the professional's fee and out-of-pocket costs (copying fees, travel), a payee, the payouts made to them
     (money going out) and the expenses charged on to the client's case account (money coming back). */
  const JOB_TABLE = { spot: 'spot_sets', copy: 'copy_requests', svc: 'service_jobs' };
  // what a job is called on a payout or on the client's account
  const jobName = (j, out = false) => (j.kind === 'spot' ? `Spot photographs${out ? ' (outsourced)' : ''}` : j.kind === 'copy' ? `Certified copies${out ? ' (outsourced)' : ''}`
    : `${serviceLabel(j.svc_kind)}${out ? ' (outsourced)' : ''}`);
  async function outsourceJobs(kind = null, id = null) {
    const one = (alias) => (kind ? `WHERE ${alias}.id = ?` : '');
    const args = kind ? [Number(id) || 0] : [];
    const [spots] = kind && kind !== 'spot' ? [[]] : await pool.query(`SELECT 'spot' AS kind, s.id, s.title, s.case_id, s.fee, s.costs, s.payee_id, s.payee_name,
        s.created_at, s.report_id IS NOT NULL AS done,
        COALESCE(pu.name, IF(au.role = 'detective', au.name, NULL), IF(cu.role = 'detective', cu.name, NULL)) AS person,
        COALESCE(s.payee_id, IF(au.role = 'detective', au.id, NULL), IF(cu.role = 'detective', cu.id, NULL)) AS person_id,
        c.case_no, cl.name AS client
      FROM spot_sets s LEFT JOIN users pu ON pu.id = s.payee_id LEFT JOIN users au ON au.id = s.assigned_to LEFT JOIN users cu ON cu.id = s.created_by
      LEFT JOIN cases c ON c.id = s.case_id LEFT JOIN users cl ON cl.id = c.client_id ${one('s')}`, args);
    const [copies] = kind && kind !== 'copy' ? [[]] : await pool.query(`SELECT 'copy' AS kind, r.id, r.title, r.case_id, r.fee, r.costs, r.payee_id, r.payee_name,
        r.created_at, 0 AS done, COALESCE(pu.name, IF(cu.role = 'detective', cu.name, NULL)) AS person,
        COALESCE(r.payee_id, IF(cu.role = 'detective', cu.id, NULL)) AS person_id, c.case_no, cl.name AS client
      FROM copy_requests r LEFT JOIN users pu ON pu.id = r.payee_id LEFT JOIN users cu ON cu.id = r.user_id
      LEFT JOIN cases c ON c.id = r.case_id LEFT JOIN users cl ON cl.id = c.client_id ${one('r')}`, args);
    const [svcs] = kind && kind !== 'svc' ? [[]] : await pool.query(`SELECT 'svc' AS kind, j.kind AS svc_kind, j.id, j.title, j.case_id, j.fee, j.costs, j.payee_id, j.payee_name,
        j.created_at, j.status = 'done' AS done, a.name AS person, a.id AS person_id, c.case_no, cl.name AS client
      FROM service_jobs j LEFT JOIN users a ON a.id = j.assigned_to
      LEFT JOIN cases c ON c.id = j.case_id LEFT JOIN users cl ON cl.id = c.client_id ${one('j')}`, args);
    const [paid] = await pool.query('SELECT job, SUM(amount) a FROM payouts WHERE void = 0 AND job IS NOT NULL GROUP BY job');
    const [charged] = await pool.query('SELECT job, SUM(amount) a FROM bill_lines WHERE void = 0 AND job IS NOT NULL GROUP BY job');
    const sumOf = (rows, k) => Number((rows.find((x) => x.job === k) || {}).a || 0);
    return [...spots, ...copies, ...svcs].map((j) => {
      const key = `${j.kind}:${j.id}`, fee = Number(j.fee || 0), costs = Number(j.costs || 0);
      const p = sumOf(paid, key), ch = sumOf(charged, key);
      return { key, kind: j.kind, svc_kind: j.svc_kind || null, label: jobName(j), id: j.id, title: j.title, case_id: j.case_id, case_no: j.case_no || null, client: j.client || null,
        payee: j.payee_name || j.person || null, payee_id: j.payee_id || j.person_id || null, fee, costs, owed: fee + costs, paid: p,
        due: Math.max(0, fee + costs - p), charged: ch, done: Boolean(j.done), created_at: j.created_at };
    }).sort((a, b) => (b.due - a.due) || String(b.created_at).localeCompare(String(a.created_at)));
  }
  const oneJob = async (kind, id) => (JOB_TABLE[kind] ? (await outsourceJobs(kind, id))[0] || null : null);
  app.get('/api/billing/outsource', auth(...STAFF), pro, biller, wrap(async (req, res) => {
    const jobs = await outsourceJobs();
    const [people] = await pool.query("SELECT id, name FROM users WHERE active = 1 AND role IN ('detective', 'clerk', 'junior', 'partner') ORDER BY name");
    const t = jobs.reduce((s2, j) => ({ owed: s2.owed + j.owed, paid: s2.paid + j.paid, due: s2.due + j.due, charged: s2.charged + j.charged }),
      { owed: 0, paid: 0, due: 0, charged: 0 });
    res.json({ jobs, people, totals: t });
  }));
  // the agreed fee, the costs and who is paid
  app.put('/api/billing/outsource/:kind/:id', auth(...STAFF), pro, biller, wrap(async (req, res) => {
    const j = await oneJob(req.params.kind, req.params.id);
    if (!j) return bad(res, 'notFound', 404);
    const b = req.body || {};
    const blank = (v) => v === '' || v == null;
    const fee = blank(b.fee) ? null : toPaise(b.fee), costs = blank(b.costs) ? null : toPaise(b.costs);
    if ((!blank(b.fee) && fee === null) || (!blank(b.costs) && costs === null)) return bad(res, 'missingFields');
    let payeeId = Number(b.payee_id) || null, payeeName = str(b.payee_name, 120) || null;
    if (payeeId) { const [[p]] = await pool.query('SELECT name FROM users WHERE id = ?', [payeeId]); if (!p) return bad(res, 'notFound', 404); payeeName = p.name; }
    await pool.query(`UPDATE ${JOB_TABLE[j.kind]} SET fee = ?, costs = ?, payee_id = ?, payee_name = ? WHERE id = ?`, [fee, costs, payeeId, payeeName, j.id]);
    await audit(req.user.id, 'bill.outsource', `${j.title} ${rupees((fee || 0) + (costs || 0))}`, j.case_id);
    res.json({ ok: true });
  }));
  // money going out: a payout to the professional, kept with the other payouts
  app.post('/api/billing/outsource/:kind/:id/pay', auth(...STAFF), pro, biller, wrap(async (req, res) => {
    const j = await oneJob(req.params.kind, req.params.id);
    if (!j) return bad(res, 'notFound', 404);
    const b = req.body || {};
    const amount = toPaise(b.amount);
    if (!amount || !j.payee) return bad(res, 'missingFields');
    const [r] = await pool.query(`INSERT INTO payouts (payee_id, payee_name, case_id, description, amount, on_date, method, reference, job, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [j.payee_id, j.payee, j.case_id, `${j.label}: ${j.title}`.slice(0, 300),
      amount, isDate(b.on_date) ? b.on_date : todayIST(), METHODS.includes(b.method) ? b.method : 'cash', str(b.reference, 120) || null, j.key, req.user.id]);
    await audit(req.user.id, 'bill.payout', `${j.payee} ${rupees(amount)}`, j.case_id);
    res.json({ ok: true, id: r.insertId });
  }));
  // money coming back: the job's cost charged on the client's case account as an expense
  app.post('/api/billing/outsource/:kind/:id/charge', auth(...STAFF), pro, biller, wrap(async (req, res) => {
    const j = await oneJob(req.params.kind, req.params.id);
    if (!j) return bad(res, 'notFound', 404);
    if (!j.case_id) return bad(res, 'needCase', 400);
    if (!(await loadCase(req.user, j.case_id))) return bad(res, 'notFound', 404);
    const amount = toPaise((req.body || {}).amount);
    if (!amount) return bad(res, 'missingFields');
    const description = `${jobName(j, true)}: ${j.title}`.slice(0, 300);
    const [r] = await pool.query(`INSERT INTO bill_lines (case_id, kind, description, qty, rate, amount, on_date, job, created_by)
      VALUES (?, 'expense', ?, 1, ?, ?, ?, ?, ?)`, [j.case_id, description, amount, amount, todayIST(), j.key, req.user.id]);
    await audit(req.user.id, 'bill.charge', `${description} ${rupees(amount)}`, j.case_id);
    res.json({ ok: true, id: r.insertId });
  }));
  app.post('/api/billing/payouts/:id/void', auth(...STAFF), pro, biller, wrap(async (req, res) => {
    const reason = str(req.body?.reason, 300);
    if (!reason) return bad(res, 'missingFields');
    const [r] = await pool.query('UPDATE payouts SET void = 1, void_reason = ? WHERE id = ? AND void = 0', [reason, Number(req.params.id) || 0]);
    if (!r.affectedRows) return bad(res, 'notFound', 404);
    res.json({ ok: true });
  }));

  /* ---- stage 2: reports, and everything as a spreadsheet ---- */
  app.get('/api/billing/report', auth(...STAFF), pro, biller, wrap(async (req, res) => {
    const from = `${todayIST().slice(0, 7)}-01`;
    const start = new Date(`${from}T00:00:00Z`); start.setUTCMonth(start.getUTCMonth() - 11);
    const since = start.toISOString().slice(0, 10);
    const [rows] = await pool.query(`SELECT DATE_FORMAT(on_date, '%Y-%m') m, kind, included, SUM(amount) a FROM bill_lines WHERE void = 0 AND on_date >= ? GROUP BY m, kind, included`, [since]);
    const [po] = await pool.query("SELECT DATE_FORMAT(on_date, '%Y-%m') m, SUM(amount) a FROM payouts WHERE void = 0 AND on_date >= ? GROUP BY m", [since]);
    const months = [];
    for (let i = 0; i < 12; i++) { const d2 = new Date(start); d2.setUTCMonth(d2.getUTCMonth() + i); months.push(d2.toISOString().slice(0, 7)); }
    const sumOf = (m, f) => rows.filter((r) => r.m === m && f(r)).reduce((s2, r) => s2 + Number(r.a), 0);
    const [unbilled] = await pool.query(`SELECT l.id, l.description, l.amount, l.on_date, l.case_id, l.matter_id, c.case_no, m.title FROM bill_lines l
      LEFT JOIN cases c ON c.id = l.case_id LEFT JOIN matters m ON m.id = l.matter_id
      WHERE l.void = 0 AND l.included = 0 AND l.kind = 'expense' AND l.invoice_id IS NULL AND l.on_date <= ? ORDER BY l.on_date LIMIT 50`, [addDaysIso(todayIST(), -30)]);
    res.json({ months: months.map((m) => ({ month: m, charged: sumOf(m, (r) => CHARGE_KINDS.includes(r.kind) && !r.included), collected: sumOf(m, (r) => r.kind === 'payment'),
      paidOut: Number((po.find((p) => p.m === m) || {}).a || 0) })), unbilled: unbilled.map((l) => ({ ...l, on_date: (l.on_date instanceof Date ? l.on_date.toISOString() : String(l.on_date)).slice(0, 10) })) });
  }));
  app.get('/api/billing/export.csv', auth(...STAFF), pro, biller, wrap(async (req, res) => {
    const [rows] = await pool.query(`SELECT l.on_date, COALESCE(cc.name, mc.name) client, c.case_no, m.title matter, l.kind, l.description, l.qty, l.rate, l.amount, l.included,
      l.method, l.reference, l.receipt_no, i.no invoice_no, l.void, l.void_reason, u.name entered_by FROM bill_lines l LEFT JOIN cases c ON c.id = l.case_id
      LEFT JOIN users cc ON cc.id = c.client_id LEFT JOIN matters m ON m.id = l.matter_id LEFT JOIN users mc ON mc.id = m.client_id
      LEFT JOIN invoices i ON i.id = l.invoice_id LEFT JOIN users u ON u.id = l.created_by ORDER BY l.on_date, l.id`);
    const q = (v) => { const x = v instanceof Date ? v.toISOString().slice(0, 10) : v === null || v === undefined ? '' : String(v); return /[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; };
    const head = ['Date', 'Client', 'Case', 'Service', 'Type', 'Description', 'Qty', 'Rate (Rs)', 'Amount (Rs)', 'Included', 'Paid by', 'Reference', 'Receipt', 'Invoice', 'Cancelled', 'Why cancelled', 'Entered by'];
    const body = rows.map((r) => [r.on_date, r.client, r.case_no, r.matter, r.kind, r.description, Number(r.qty), (r.rate / 100).toFixed(2), (r.amount / 100).toFixed(2),
      r.included ? 'yes' : '', r.method, r.reference, r.receipt_no, r.invoice_no, r.void ? 'yes' : '', r.void_reason, r.entered_by].map(q).join(','));
    await audit(req.user.id, 'bill.export', `${rows.length} lines`);
    res.set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', `attachment; filename="accounts-${todayIST()}.csv"`).send(`﻿${[head.join(','), ...body].join('\r\n')}\r\n`);
  }));

  /* ---- the client's own accounts: each case, each service matter, and the total ---- */
  app.get('/api/my/accounts', auth('client'), pro, wrap(async (req, res) => {
    const u = req.user;
    const [cases] = await pool.query('SELECT id, case_no, petitioner, respondent FROM cases WHERE client_id = ? ORDER BY id', [u.id]);
    const [ms] = await pool.query('SELECT * FROM matters WHERE client_id = ? ORDER BY id DESC', [u.id]);
    const out = [];
    for (const c of cases) {
      const ls = await lines('l.case_id = ?', [c.id]);
      out.push(accountOut({ type: 'case', id: c.id, title: `${c.case_no} - ${c.petitioner} vs ${c.respondent}`, client_id: u.id, client_name: u.name }, ls, true));
    }
    for (const m of ms) {
      const ls = await lines('l.matter_id = ?', [m.id]);
      out.push(accountOut({ type: 'matter', id: m.id, title: m.title, service: m.service, status: m.status, client_id: u.id, client_name: u.name }, ls, true));
    }
    const [inv] = await pool.query('SELECT id, no, issued_on, total, case_id, matter_id FROM invoices WHERE client_id = ? ORDER BY id DESC', [u.id]);
    const all = out.flatMap((x) => x.lines);
    const s = await getSettings();
    res.json({ accounts: out.filter((x) => x.lines.length || x.type === 'matter'), invoices: inv, totals: totals(all),
      upi: s.upi_id ? { id: s.upi_id, name: s.upi_name || s.chamber_name || '' } : null,
      upiLinks: s.upi_id ? Object.fromEntries(out.filter((x) => x.totals.balance > 0).map((x) => [`${x.type}:${x.id}`, upiLink(s, x.totals.balance, x.title)])) : {} });
  }));
}

/* ---- the PDF: chamber heading, client, the lines, totals; plain Latin text (the standard PDF fonts have no Devanagari) ---- */
async function billPdf(s, { title, no, date, a, ls, total, payment, balance, qr, due }) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const latin = (x) => String(x ?? '').replace(/[^\x20-\x7e]/g, (ch) => ({ '—': '-', '–': '-', '’': "'", '₹': 'Rs.' }[ch] || ''));
  const W = 595, M = 48, INK = rgb(0.1, 0.12, 0.18), GREY = rgb(0.4, 0.43, 0.5);
  let page = doc.addPage([W, 842]), y = 790;
  const text = (t, x, size = 10, f = font, color = INK) => page.drawText(latin(t), { x, y, size, font: f, color });
  const right = (t, xr, size = 10, f = font) => page.drawText(latin(t), { x: xr - f.widthOfTextAtSize(latin(t), size), y, size, font: f, color: INK });
  const ds = (v) => new Date(`${String(v instanceof Date ? v.toISOString() : v).slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  text(s.chamber_name || "Advocate's chamber", M, 16, bold); y -= 16;
  if (s.chamber_address) { text(s.chamber_address, M, 9, font, GREY); y -= 12; }
  y -= 10;
  text(title, M, 20, bold); right(`No. ${no}`, W - M, 11, bold); y -= 15; right(`Date: ${ds(date)}`, W - M, 10); y -= 22;
  text('To', M, 9, font, GREY); y -= 13; text(a.client_name || '-', M, 11, bold); y -= 14;
  text(a.type === 'case' ? `In: ${a.title}` : `Service: ${a.title}`, M, 10); y -= 24;
  if (payment) {
    text(`Received with thanks ${rupees(payment.amount)} by ${payment.method || 'payment'}${payment.reference ? ` (ref. ${payment.reference})` : ''}.`, M, 11); y -= 16;
    text(`Towards: ${payment.description}`, M, 10); y -= 16;
    text(`Balance due on this account after this payment: ${rupees(balance)}`, M, 10, bold); y -= 16;
  } else {
    const cols = [M, M + 62, W - M - 170, W - M - 95, W - M];
    page.drawRectangle({ x: M - 4, y: y - 4, width: W - 2 * M + 8, height: 18, color: rgb(0.93, 0.94, 0.96) });
    text('Date', cols[0], 9, bold); text('Description', cols[1], 9, bold); right('Qty x Rate', cols[3] - 10, 9, bold); right('Amount', cols[4], 9, bold); y -= 20;
    for (const l of ls) {
      if (y < 110) { page = doc.addPage([W, 842]); y = 790; }
      const desc = `${latin(l.description)}${l.kind === 'expense' ? ' (expense)' : ''}`;
      text(ds(l.on_date), cols[0], 9);
      const words = desc.split(' '); let lineT = '', first = true;
      for (const w of words) {
        if (font.widthOfTextAtSize(`${lineT} ${w}`, 9) > cols[2] - cols[1] - 6 && lineT) { text(lineT, cols[1], 9); if (first) { right(`${Number(l.qty)} x ${rupees(l.rate)}`, cols[3] - 10, 9); right(l.included ? 'Included' : rupees(l.amount), cols[4], 9); first = false; } y -= 12; lineT = w; } else lineT = lineT ? `${lineT} ${w}` : w;
      }
      text(lineT, cols[1], 9);
      if (first) { right(`${Number(l.qty)} x ${rupees(l.rate)}`, cols[3] - 10, 9); right(l.included ? 'Included' : rupees(l.amount), cols[4], 9); }
      y -= 16;
    }
    page.drawLine({ start: { x: M, y: y + 8 }, end: { x: W - M, y: y + 8 }, thickness: 0.6, color: GREY });
    y -= 6; text('Total of this invoice', cols[1], 11, bold); right(rupees(total), cols[4], 11, bold); y -= 16;
    text('Items marked "Included" are part of the fee and are listed only so that you can see them.', cols[1], 8, font, GREY); y -= 12;
  }
  if (qr) {
    if (y < 230) { page = doc.addPage([W, 842]); y = 790; }
    const img = await doc.embedPng(qr);
    page.drawImage(img, { x: W - M - 120, y: y - 130, width: 120, height: 120 });
    y -= 30; text(`Pay ${rupees(due)} by UPI${due < total ? ' (the amount still due, after payments already made)' : ''}`, M, 12, bold); y -= 16;
    text('Scan the code with any UPI app (GPay, PhonePe, Paytm, BHIM).', M, 9); y -= 13;
    text(`UPI ID: ${s.upi_id}${s.upi_name ? ` (${s.upi_name})` : ''}`, M, 9); y -= 13;
    text('The chamber records the payment and sends a receipt.', M, 9, font, GREY);
  }
  y = 70;
  // no GST line: legal services by an advocate are exempt for individuals and small businesses, and under reverse charge (paid by the client) for the rest
  text("Computer-made document from The Lawyer's Diary; no signature needed.", M, 8, font, GREY);
  return doc.save();
}
