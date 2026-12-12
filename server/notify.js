/**
 * Notifications and reminders - the heart of LawSap.
 *
 * notify() records one notification per person (in their language) and delivers
 * it on the channels they have: in-app always, push to their installed devices,
 * email, and SMS / WhatsApp. This is a demo, so:
 *   - email goes ONLY to DEMO_MAIL_SINK (a test mailbox), never to a real person;
 *     the notification keeps a copy of what was sent so it can be shown on screen
 *   - SMS and WhatsApp are stored as previews ("would be sent"), never sent
 *
 * runReminders() is the reminder engine. It runs every few minutes and decides by
 * the clock what is due; a dedupe key per notification means nothing is sent twice.
 *   evening (from 19:00)  tomorrow's hearings to each advocate; chamber summary to the seniors
 *   morning (08-12)       today's hearings to each advocate
 *   from 18:00            hearing reminder to each client for tomorrow
 *   from 20:00            "next date not updated" for today's hearings without an outcome;
 *                         older ones also escalate to the seniors
 *   from 09:00            deadlines at 7 / 3 / 1 / 0 days; due-tomorrow, today and overdue go to the seniors too
 */
import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import webpush from 'web-push';
import { pool } from './db.js';
import { todayIST, addDays, istHour, daysBetween, weekday, fmtDate, PURPOSES, label } from './util.js';

const APP = (process.env.APP_URL || 'https://law.creative4ai.com').replace(/\/$/, '');

/* -------------------------------------------------------------- messages --- */
const L = (lang, en, hi) => (lang === 'hi' ? hi : en);
const parties = (h) => `${h.petitioner} vs ${h.respondent}`;
const shortParties = (h) => {
  const cut = (s) => (s.length > 26 ? `${s.slice(0, 25)}…` : s);
  return `${cut(h.petitioner)} vs ${cut(h.respondent)}`;
};
const when = (h, lang) => `${fmtDate(h.hearing_date, lang)}${h.hearing_time ? `, ${h.hearing_time}` : ''}`;
const place = (h) => `${h.court}${h.court_hall ? `, ${h.court_hall}` : ''}`;
// "Tomorrow" when the next court day is tomorrow, otherwise its weekday and date (Saturday -> Monday)
const dayWord = (lang, day) => (day.tomorrow ? L(lang, 'Tomorrow', 'कल') : fmtDate(day.date, lang, { weekday: 'long', day: 'numeric', month: 'short' }));
const line = (h, lang) => `• ${h.hearing_time || '—'} · ${h.case_no} · ${shortParties(h)} · ${place(h)} · ${label(PURPOSES, h.purpose, lang)}`;
const awayWord = (lang, kind) => ({ outstation: L(lang, 'outstation', 'शहर से बाहर'), leave: L(lang, 'on leave', 'अवकाश पर') }[kind] || L(lang, 'away', 'अनुपलब्ध'));
const span = (a, lang) => (a.from_date === a.to_date ? fmtDate(a.from_date, lang) : `${fmtDate(a.from_date, lang)} – ${fmtDate(a.to_date, lang)}`);

export const M = {
  digestEvening: (lang, list, day) => ({
    title: `${dayWord(lang, day)}: ${list.length} ${L(lang, list.length === 1 ? 'hearing' : 'hearings', 'सुनवाई')}`,
    body: list.map((h) => line(h, lang)).join('\n'),
    sms: L(lang, `${dayWord(lang, day)}: ${list.length} hearing(s). First: ${list[0].case_no}, ${place(list[0])}.`,
      `${dayWord(lang, day)}: ${list.length} सुनवाई। पहली: ${list[0].case_no}, ${place(list[0])}।`),
  }),
  digestMorning: (lang, list) => ({
    title: L(lang, `Today: ${list.length} ${list.length === 1 ? 'hearing' : 'hearings'}`, `आज: ${list.length} सुनवाई`),
    body: list.map((h) => `${line(h, lang)}${h.vc_link ? `\n  ${L(lang, 'Video link', 'वीडियो लिंक')}: ${h.vc_link}` : ''}`).join('\n'),
    sms: L(lang, `Today ${list.length} hearing(s). First: ${list[0].case_no}.`, `आज ${list.length} सुनवाई। पहली: ${list[0].case_no}।`),
  }),
  chamberDigest: (lang, list, byLawyer, day) => ({
    title: L(lang, `Chamber, ${dayWord(lang, day)}: ${list.length} hearings, ${byLawyer.length} advocates`, `चैंबर — ${dayWord(lang, day)}: ${list.length} सुनवाई, ${byLawyer.length} अधिवक्ता`),
    body: byLawyer.map(([name, n]) => `• ${name}: ${n}`).join('\n'),
    sms: L(lang, `Chamber ${dayWord(lang, day)}: ${list.length} hearings.`, `चैंबर — ${dayWord(lang, day)} ${list.length} सुनवाई।`),
  }),
  clientReminder: (lang, h, day) => ({
    title: L(lang, `Hearing ${day.tomorrow ? 'tomorrow' : `on ${fmtDate(day.date, lang)}`} — ${h.case_no}`,
      `${day.tomorrow ? 'कल' : fmtDate(day.date, lang)} सुनवाई — ${h.case_no}`),
    body: [
      `${parties(h)}`,
      `${L(lang, 'When', 'कब')}: ${when(h, lang)}`,
      `${L(lang, 'Where', 'कहाँ')}: ${place(h)}`,
      `${L(lang, 'Purpose', 'प्रयोजन')}: ${label(PURPOSES, h.purpose, lang)}`,
      h.vc_link ? `${L(lang, 'Join by video', 'वीडियो से जुड़ें')}: ${h.vc_link}` : L(lang, 'Please be present 30 minutes early and carry your documents and ID.', 'कृपया 30 मिनट पहले पहुँचें और अपने दस्तावेज़ व पहचान पत्र साथ लाएँ।'),
    ].join('\n'),
    sms: L(lang, `Reminder: ${h.case_no} hearing ${when(h, lang)} at ${place(h)}. ${h.vc_link ? 'Video link in app.' : 'Please be on time.'}`,
      `याद दिलाएँ: ${h.case_no} की सुनवाई ${when(h, lang)}, ${place(h)}। ${h.vc_link ? 'वीडियो लिंक ऐप में।' : 'कृपया समय पर पहुँचें।'}`),
  }),
  missed: (lang, h) => ({
    title: L(lang, `Next date not updated — ${h.case_no}`, `अगली तारीख दर्ज नहीं — ${h.case_no}`),
    body: L(lang, `The hearing on ${fmtDate(h.hearing_date, lang)} (${place(h)}) has no outcome or next date recorded yet.`,
      `${fmtDate(h.hearing_date, lang)} (${place(h)}) की सुनवाई का परिणाम या अगली तारीख अभी दर्ज नहीं है।`),
    sms: L(lang, `${h.case_no}: next date not updated.`, `${h.case_no}: अगली तारीख दर्ज नहीं।`),
  }),
  escalation: (lang, h) => ({
    title: L(lang, `Escalation: next date missing — ${h.case_no} (${h.lawyer_name})`, `सूचना: अगली तारीख नहीं — ${h.case_no} (${h.lawyer_name})`),
    body: L(lang, `Hearing on ${fmtDate(h.hearing_date, lang)} at ${place(h)}. ${h.lawyer_name} has not recorded the outcome.`,
      `${fmtDate(h.hearing_date, lang)}, ${place(h)} की सुनवाई। ${h.lawyer_name} ने अभी परिणाम दर्ज नहीं किया है।`),
    sms: L(lang, `${h.case_no}: next date missing (${h.lawyer_name}).`, `${h.case_no}: अगली तारीख नहीं (${h.lawyer_name})।`),
  }),
  deadline: (lang, d, days) => {
    const head = days < 0 ? L(lang, `Overdue by ${-days} ${-days === 1 ? 'day' : 'days'}`, `${-days} दिन से अतिदेय`)
      : days === 0 ? L(lang, 'Due today', 'आज देय') : L(lang, `Due in ${days} ${days === 1 ? 'day' : 'days'}`, `${days} दिन में देय`);
    return {
      title: `${head}: ${d.title} — ${d.case_no}`,
      body: `${d.petitioner} vs ${d.respondent}\n${L(lang, 'Due', 'देय')}: ${fmtDate(d.due_date, lang)} · ${d.lawyer_name}`,
      sms: `${head}: ${d.title} (${d.case_no})`,
    };
  },
  moved: (lang, h, from) => ({
    title: L(lang, `Hearing moved — ${h.case_no}`, `सुनवाई की तारीख बदली — ${h.case_no}`),
    body: L(lang, `From ${fmtDate(from, lang)} to ${when(h, lang)}\n${place(h)} · ${label(PURPOSES, h.purpose, lang)}`,
      `${fmtDate(from, lang)} से ${when(h, lang)}\n${place(h)} · ${label(PURPOSES, h.purpose, lang)}`),
    sms: L(lang, `${h.case_no}: hearing moved to ${when(h, lang)}.`, `${h.case_no}: सुनवाई अब ${when(h, lang)} को।`),
  }),
  nextDate: (lang, h) => ({
    title: L(lang, `Next date fixed — ${h.case_no}`, `अगली तारीख तय — ${h.case_no}`),
    body: `${when(h, lang)} · ${place(h)} · ${label(PURPOSES, h.purpose, lang)}`,
    sms: L(lang, `${h.case_no}: next date ${when(h, lang)}.`, `${h.case_no}: अगली तारीख ${when(h, lang)}।`),
  }),
  // byMobile: someone outside the chamber (a client, or a person added just for this), who signs in with their mobile number
  spotAssigned: (lang, title, by, due, brief, byMobile = false) => ({
    title: L(lang, `Spot photographs to take: ${title}`, `स्थल के फोटो लेने हैं: ${title}`),
    body: [L(lang, `Assigned by ${by}`, `${by} द्वारा सौंपा गया`), due ? L(lang, `by ${due}`, `${due} तक`) : null, brief].filter(Boolean).join(' · '),
    sms: L(lang, `${by} has asked you to take spot photographs: ${title}${due ? ` (by ${due})` : ''}. Open LawSap${byMobile ? ' and sign in with this mobile number' : ', Detective'}.`,
      `${by} ने आपसे स्थल के फोटो लेने को कहा है: ${title}${due ? ` (${due} तक)` : ''}। LawSap ${byMobile ? 'खोलें और इसी मोबाइल नंबर से साइन इन करें' : 'में डिटेक्टिव खोलें'}।`),
  }),
  docShared: (lang, c, title) => ({
    title: L(lang, `New document — ${c.case_no}`, `नया दस्तावेज़ — ${c.case_no}`),
    body: title,
    sms: L(lang, `New document in ${c.case_no}: ${title}`, `${c.case_no} में नया दस्तावेज़: ${title}`),
  }),
  clientUpload: (lang, c, title, who) => ({
    title: L(lang, `Client uploaded a document — ${c.case_no}`, `मुवक्किल ने दस्तावेज़ भेजा — ${c.case_no}`),
    body: `${who}: ${title}`,
  }),
  message: (lang, c, who, text) => ({
    title: L(lang, `New message — ${c.case_no}`, `नया संदेश — ${c.case_no}`),
    body: `${who}: ${text.slice(0, 300)}`,
    sms: L(lang, `New message in ${c.case_no} from ${who}.`, `${c.case_no} में ${who} का नया संदेश।`),
  }),
  assigned: (lang, c, fromName, note) => ({
    title: L(lang, `Case assigned to you — ${c.case_no}`, `केस आपको सौंपा गया — ${c.case_no}`),
    body: `${c.petitioner} vs ${c.respondent}\n${L(lang, 'From', 'पहले')}: ${fromName}${note ? `\n${L(lang, 'Handover note', 'हस्तांतरण नोट')}: ${note}` : ''}`,
  }),
  unassigned: (lang, c, toName) => ({
    title: L(lang, `Case handed over — ${c.case_no}`, `केस सौंप दिया गया — ${c.case_no}`),
    body: L(lang, `Now with ${toName}.`, `अब ${toName} के पास।`),
  }),
  dataRequest: (lang, who, kind) => ({
    title: L(lang, `Data request from ${who}`, `${who} का डेटा अनुरोध`),
    body: L(lang, `Request type: ${kind}. Respond within the period required by the DPDP Act.`, `अनुरोध: ${kind}। डीपीडीपी अधिनियम के अनुसार समय पर उत्तर दें।`),
  }),
  // An advocate is away on a day they have hearings: someone else must appear, or an adjournment is sought.
  awayConflict: (lang, who, a, list) => ({
    title: L(lang, `Proxy needed: ${who} is ${awayWord(lang, a.kind)} ${span(a, lang)}`, `प्रॉक्सी चाहिए: ${who} ${span(a, lang)} ${awayWord(lang, a.kind)}`),
    body: [
      a.place ? `${L(lang, 'Where', 'कहाँ')}: ${a.place}${a.case_no ? ` (${a.case_no})` : ''}` : null,
      L(lang, `${list.length === 1 ? 'This hearing needs' : 'These hearings need'} another advocate or an adjournment:`, 'इन सुनवाइयों के लिए दूसरे अधिवक्ता या स्थगन की ज़रूरत है:'),
      ...list.map((h) => `• ${fmtDate(h.hearing_date, lang)} · ${h.case_no} · ${place(h)} · ${label(PURPOSES, h.purpose, lang)}${h.vc_link ? L(lang, ' · can join by video', ' · वीडियो से जुड़ सकते हैं') : ''}`),
    ].filter(Boolean).join('\n'),
    sms: L(lang, `Proxy needed: ${who} away ${span(a, lang)}, ${list.length} hearing(s).`, `प्रॉक्सी चाहिए: ${who} ${span(a, lang)} अनुपलब्ध, ${list.length} सुनवाई।`),
  }),
  awaySet: (lang, a, by) => ({
    title: L(lang, `You are marked ${awayWord(lang, a.kind)}: ${span(a, lang)}`, `आप ${span(a, lang)} ${awayWord(lang, a.kind)} दर्ज हैं`),
    body: [a.place, a.case_no ? `${L(lang, 'For', 'मुकदमा')}: ${a.case_no}` : null, `${L(lang, 'Entered by', 'दर्ज किया')}: ${by}`].filter(Boolean).join('\n'),
  }),
  test: (lang) => ({
    title: "LawSap",
    body: L(lang, 'Notifications are working on this device.', 'इस डिवाइस पर सूचनाएँ काम कर रही हैं।'),
  }),
};

/* -------------------------------------------------------------- delivery --- */
let mailTx = null;
function mailer() {
  if (mailTx) return mailTx;
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER) return null;
  mailTx = nodemailer.createTransport({
    host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: false,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  return mailTx;
}
let vapidReady = false;
function pusher() {
  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return null;
  if (!vapidReady) {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:support@creative4ai.com',
      process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
    vapidReady = true;
  }
  return webpush;
}
export const vapidPublicKey = () => process.env.VAPID_PUBLIC_KEY || '';

const parseJson = (s, d = {}) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
export async function latestConsent(userId) {
  const [[c]] = await pool.query('SELECT version, purposes, created_at FROM consents WHERE user_id = ? ORDER BY id DESC LIMIT 1', [userId]);
  return c ? { version: c.version, at: c.created_at, ...parseJson(c.purposes) } : null;
}

/** Which channels a person gets. Clients: only what they consented to. Staff: their settings. */
function channelsFor(u, consent) {
  if (u.role === 'client') {
    const c = consent || {};
    return { email: !!c.email && !!u.email, push: !!c.push, sms: !!c.sms && !!u.phone, whatsapp: !!c.whatsapp && !!u.phone };
  }
  const p = parseJson(u.prefs);
  return { email: p.email !== false && !!u.email, push: p.push !== false, sms: p.sms === true && !!u.phone, whatsapp: p.whatsapp !== false && !!u.phone };
}

// Safety valve: the demo sends at most DEMO_MAIL_PER_HOUR emails an hour (all to the test inbox),
// however often the reminders are run or the demo is reset.
const mailTimes = [];
function mailBudget() {
  const now = Date.now(), max = Number(process.env.DEMO_MAIL_PER_HOUR || 60);
  while (mailTimes.length && now - mailTimes[0] > 3_600_000) mailTimes.shift();
  if (mailTimes.length >= max) return false;
  mailTimes.push(now);
  return true;
}

async function sendEmail(u, m, link) {
  // demo: every email goes to the test inbox, rate-limited; real use: to the person's own address
  const demo = process.env.DEMO_MODE !== 'off', sink = process.env.DEMO_MAIL_SINK;
  const to = demo ? sink : u.email;
  const tx = mailer();
  if (!tx || !to) return { to: u.email, ok: false, note: 'email not configured' };
  const hi = u.lang === 'hi';
  const subject = demo ? `[Demo → ${u.name}] ${m.title}` : `${m.title} — LawSap`;
  const sign = demo ? (hi ? 'LawSap (डेमो, काल्पनिक डेटा)' : 'LawSap (demo, fictional data)') : 'LawSap';
  const text = `${m.title}\n\n${m.body || ''}\n\n${hi ? 'खोलें' : 'Open'}: ${APP}/${link || ''}\n\n— ${sign}`;
  if (demo && !mailBudget()) return { to: u.email, subject, text, ok: false, note: 'demo email limit reached' };
  try {
    await tx.sendMail({ from: { name: demo ? 'LawSap (demo)' : 'LawSap', address: process.env.SMTP_USER }, to, subject, text });
    return { to: u.email, deliveredTo: demo ? 'demo inbox' : u.email, subject, text, ok: true };
  } catch (e) {
    console.warn('[diary] email failed:', e.message);
    return { to: u.email, subject, text, ok: false };
  }
}

export async function sendPush(userId, m, link) {
  const wp = pusher();
  if (!wp) return { devices: 0, ok: 0 };
  const [subs] = await pool.query('SELECT id, sub FROM push_subs WHERE user_id = ?', [userId]);
  let ok = 0;
  for (const s of subs) {
    try {
      await wp.sendNotification(JSON.parse(s.sub), JSON.stringify({ title: m.title, body: (m.body || '').slice(0, 220), url: `/${link || ''}` }), { TTL: 3600 });
      ok += 1;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await pool.query('DELETE FROM push_subs WHERE id = ?', [s.id]);
      else console.warn('[diary] push failed:', e.statusCode || e.message);
    }
  }
  return { devices: subs.length, ok };
}

/**
 * Notify people. build(lang, user) -> { title, body, sms }.
 * dedupe: a key per person - the same key never notifies the same person twice.
 */
export async function notify(userIds, build, { kind = 'info', link = null, dedupe = null } = {}) {
  const ids = [...new Set(userIds.filter(Boolean).map(Number))];
  if (!ids.length) return 0;
  const [users] = await pool.query('SELECT * FROM users WHERE id IN (?) AND active = 1', [ids]);
  let n = 0;
  for (const u of users) {
    const lang = u.lang === 'hi' ? 'hi' : 'en';
    const m = build(lang, u);
    const key = dedupe ? (dedupe.length > 150 ? crypto.createHash('sha256').update(dedupe).digest('hex') : dedupe) : null;
    const [r] = await pool.query('INSERT IGNORE INTO notifications (user_id, kind, title, body, link, dedupe) VALUES (?, ?, ?, ?, ?, ?)',
      [u.id, kind, m.title.slice(0, 250), m.body || null, link, key]);
    if (!r.affectedRows) continue;
    n += 1;
    const ch = channelsFor(u, u.role === 'client' ? await latestConsent(u.id) : null);
    const sent = {};
    if (ch.push) sent.push = await sendPush(u.id, m, link);
    if (ch.email) sent.email = await sendEmail(u, m, link);
    if (ch.sms) sent.sms = { to: u.phone, text: (m.sms || m.title).slice(0, 320), preview: true };
    if (ch.whatsapp) sent.whatsapp = { to: u.phone, text: `*${m.title}*\n${m.body || ''}`.slice(0, 1000), preview: true };
    await pool.query('UPDATE notifications SET channels = ? WHERE id = ?', [JSON.stringify(sent), r.insertId]);
  }
  return n;
}

export const leadIds = async () => (await pool.query("SELECT id FROM users WHERE role IN ('senior','partner') AND active = 1"))[0].map((r) => r.id);

/* -------------------------------------------------------------- reminders --- */
const HEARING_ROWS = `SELECT h.*, c.case_no, c.petitioner, c.respondent, c.court, c.client_id, c.lawyer_id, l.name AS lawyer_name
  FROM hearings h JOIN cases c ON c.id = h.case_id JOIN users l ON l.id = c.lawyer_id
  WHERE c.status = 'active' AND h.status = 'scheduled'`;
const byTime = (a, b) => String(a.hearing_time || '99').localeCompare(String(b.hearing_time || '99')) || a.court.localeCompare(b.court);

async function digests(date, which, day = null) {
  const [rows] = await pool.query(`${HEARING_ROWS} AND h.hearing_date = ?`, [date]);
  rows.sort(byTime);
  let n = 0;
  const per = new Map();
  for (const h of rows) { if (!per.has(h.lawyer_id)) per.set(h.lawyer_id, []); per.get(h.lawyer_id).push(h); }
  for (const [lawyerId, list] of per) {
    n += await notify([lawyerId], (lang) => (which === 'evening' ? M.digestEvening(lang, list, day) : M.digestMorning(lang, list)),
      { kind: 'digest', link: `#/calendar/${date}`, dedupe: `digest-${which}:${date}` });
  }
  if (which === 'evening' && rows.length) {
    const counts = [...per.values()].map((list) => [list[0].lawyer_name, list.length]).sort((a, b) => b[1] - a[1]);
    n += await notify(await leadIds(), (lang) => M.chamberDigest(lang, rows, counts, day),
      { kind: 'digest', link: `#/calendar/${date}`, dedupe: `chamber-digest:${date}` });
  }
  return n;
}

async function clientReminders(date, day) {
  const [rows] = await pool.query(`${HEARING_ROWS} AND h.hearing_date = ? AND c.client_id IS NOT NULL`, [date]);
  let n = 0;
  for (const h of rows) {
    n += await notify([h.client_id], (lang) => M.clientReminder(lang, h, day),
      { kind: 'reminder', link: `#/case/${h.case_id}`, dedupe: `client-rem:${h.id}:${date}` });
  }
  return n;
}

async function missedDates(today, hour) {
  const [rows] = await pool.query(`${HEARING_ROWS} AND h.hearing_date <= ?`, [today]);
  let n = 0;
  const leads = await leadIds();
  for (const h of rows) {
    // a hearing still "scheduled" after its day (or late on the day) has no outcome recorded
    if (h.hearing_date === today && hour < 20) continue;
    n += await notify([h.lawyer_id], (lang) => M.missed(lang, h),
      { kind: 'missed', link: `#/case/${h.case_id}`, dedupe: `missed:${h.id}:${today}` });
    if (h.hearing_date < today) {
      n += await notify(leads, (lang) => M.escalation(lang, h),
        { kind: 'escalation', link: `#/case/${h.case_id}`, dedupe: `escalate:${h.id}:${today}` });
    }
  }
  return n;
}

async function deadlines(today) {
  const [rows] = await pool.query(`SELECT d.*, c.case_no, c.petitioner, c.respondent, c.lawyer_id, l.name AS lawyer_name
    FROM deadlines d JOIN cases c ON c.id = d.case_id JOIN users l ON l.id = c.lawyer_id
    WHERE d.done_at IS NULL AND c.status = 'active' AND d.due_date <= ?`, [addDays(today, 7)]);
  let n = 0;
  const leads = await leadIds();
  for (const d of rows) {
    const days = daysBetween(today, d.due_date);
    if (days < 0) {
      n += await notify([d.lawyer_id, ...leads], (lang) => M.deadline(lang, d, days),
        { kind: 'deadline', link: `#/case/${d.case_id}`, dedupe: `dl-over:${d.id}:${today}` });
    } else if ([7, 3, 1, 0].includes(days)) {
      n += await notify(days <= 1 ? [d.lawyer_id, ...leads] : [d.lawyer_id], (lang) => M.deadline(lang, d, days),
        { kind: 'deadline', link: `#/case/${d.case_id}`, dedupe: `dl:${d.id}:${days}` });
    }
  }
  return n;
}

/* -------------------------------------------------------------- away days --- */
/** Head of chamber, colleague and clerk: the people who arrange a proxy. */
export const deskIds = async () => (await pool.query("SELECT id FROM users WHERE role IN ('senior','partner','clerk') AND active = 1"))[0].map((r) => r.id);

/** Hearings an advocate cannot attend because they are away (the matter they travel for is not a conflict). */
export async function awayConflicts(a) {
  const params = [a.user_id, a.from_date, a.to_date];
  if (a.case_id) params.push(a.case_id);
  const [rows] = await pool.query(`${HEARING_ROWS} AND c.lawyer_id = ? AND h.hearing_date BETWEEN ? AND ?${a.case_id ? ' AND c.id <> ?' : ''}
    ORDER BY h.hearing_date, h.hearing_time IS NULL, h.hearing_time`, params);
  return rows;
}

/** On the day before (and the morning of) a clash, remind the desk that a proxy is needed. */
async function proxyAlerts(date) {
  const [list] = await pool.query(`SELECT a.*, u.name, c.case_no FROM away a JOIN users u ON u.id = a.user_id LEFT JOIN cases c ON c.id = a.case_id
    WHERE ? BETWEEN a.from_date AND a.to_date`, [date]);
  let n = 0;
  for (const a of list) {
    const day = { ...a, from_date: date, to_date: date };
    const hs = await awayConflicts(day);
    if (!hs.length) continue;
    n += await notify(await deskIds(), (lang) => M.awayConflict(lang, a.name, day, hs),
      { kind: 'proxy', link: `#/calendar/${date}`, dedupe: `proxy:${a.id}:${date}` });
  }
  return n;
}

/** Courts do not sit on Sundays: Saturday evening's "next day" list is Monday's. */
export function nextCourtDay(date) {
  let d = addDays(date, 1);
  if (weekday(d) === 0) d = addDays(d, 1);
  return d;
}

let running = false;
/** force: ignore the clock and run every check now (the demo's "Run reminders now"). */
export async function runReminders({ force = false } = {}) {
  if (running) return 0;
  running = true;
  try {
    const today = todayIST(), hour = istHour();
    const next = nextCourtDay(today);
    const day = { date: next, tomorrow: next === addDays(today, 1) };
    let n = 0;
    if (force || hour >= 19) n += await digests(next, 'evening', day);
    if (force || (hour >= 8 && hour < 12)) n += await digests(today, 'morning');
    if (force || hour >= 18) n += await clientReminders(next, day);
    if (force || hour >= 17) n += await proxyAlerts(next);
    if (force || hour < 17) n += await proxyAlerts(today);
    n += await missedDates(today, hour);
    if (force || hour >= 9) n += await deadlines(today);
    if (n) console.log(`[diary] reminders: ${n} notification(s)`);
    return n;
  } finally { running = false; }
}

export function startReminderClock() {
  if (process.env.REMINDERS === 'off') return;
  const tick = () => runReminders().catch((e) => console.warn('[diary] reminders failed:', e.message));
  setTimeout(tick, 20_000);
  setInterval(tick, 5 * 60_000).unref?.();
}
