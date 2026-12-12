/*
 * Draft check: LawSap's own checks of a draft against the case record and the law library. No AI, nothing leaves the server.
 * Each finding: { level: 'error' | 'warn' | 'info', code, text, quote }.
 *   error: must be fixed before the draft can be approved (a citation that does not exist, another case's number)
 *   warn:  must be looked at and accepted by the person approving (judgments cited, blanks left, unknown dates)
 *   info:  shown for confirmation (amounts written in the draft)
 */
import { staleLaw } from './lawmap.js';
import * as lib from './library.js';

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const norm = (s) => clean(s).toLowerCase().replace(/[.,'"()]/g, '').replace(/\s+/g, ' ');
// the words around a match, cut at word boundaries
const around = (text, i, len) => {
  let a = Math.max(0, i - 30), b = Math.min(text.length, i + len + 30);
  if (a > 0) { const sp = text.indexOf(' ', a); a = sp >= 0 && sp < i ? sp + 1 : a; }
  if (b < text.length) { const sp = text.lastIndexOf(' ', b); b = sp > i + len ? sp : b; }
  return `${a > 0 ? '… ' : ''}${clean(text.slice(a, b))}${b < text.length ? ' …' : ''}`;
};
const ddmmyyyy = (iso) => { const [y, m, d] = iso.split('-'); return `${d}.${m}.${y}`; };

// Acts the library holds, and how drafts name them (Hindi and English)
const ACT_NAMES = [
  ['bns', /\b(?:bns|bharatiya nyaya sanhita)\b|भारतीय न्याय संहिता/i],
  ['bnss', /\b(?:bnss|bharatiya nagarik suraksha sanhita)\b|भारतीय नागरिक सुरक्षा संहिता/i],
  ['bsa', /\b(?:bsa|bharatiya sakshya adhiniyam)\b|भारतीय साक्ष्य अधिनियम/i],
  ['crpc', /\b(?:cr\.?\s?p\.?\s?c|code of criminal procedure)\b|दंड प्रक्रिया संहिता|दण्ड प्रक्रिया संहिता/i],
  ['cpc', /\b(?:c\.?\s?p\.?\s?c|code of civil procedure)\b|सिविल प्रक्रिया संहिता|व्यवहार प्रक्रिया संहिता/i],
  ['iea', /\b(?:evidence act|iea)\b|साक्ष्य अधिनियम/i],
  ['lim', /\blimitation act\b|परिसीमा अधिनियम/i],
  ['nia', /\b(?:n\.?\s?i\.?\s?act|negotiable instruments act)\b|परक्राम्य लिखत अधिनियम/i],
  ['sra', /\bspecific relief act\b|विनिर्दिष्ट अनुतोष अधिनियम/i],
  ['tpa', /\b(?:t\.?\s?p\.?\s?act|transfer of property act)\b|संपत्ति अंतरण अधिनियम|सम्पत्ति अन्तरण अधिनियम/i],
  ['cglrc', /\b(?:cglrc|land revenue code)\b|भू-?राजस्व संहिता/i],
  ['hma', /\bhindu marriage act\b|हिन्दू विवाह अधिनियम|हिंदू विवाह अधिनियम/i],
  ['mva', /\b(?:m\.?\s?v\.?\s?act|motor vehicles act)\b|मोटर यान अधिनियम|मोटर वाहन अधिनियम/i],
];
const IPC = /\b(?:ipc|indian penal code)\b|भारतीय दंड संहिता|भारतीय दण्ड संहिता|भा\.?\s?दं\.?\s?सं/i;

/** which Act a citation names: the first Act name within 80 characters after it (or 40 before) */
function actNear(text, i, len) {
  const after = text.slice(i + len, i + len + 80), before = text.slice(Math.max(0, i - 40), i);
  for (const piece of [after, before]) {
    if (IPC.test(piece) && !ACT_NAMES.some(([, re]) => { const m = piece.match(re); const k = piece.match(IPC); return m && k && m.index < k.index; })) return 'ipc';
    let best = null;
    for (const [id, re] of ACT_NAMES) { const m = piece.match(re); if (m && (!best || m.index < best.i)) best = { id, i: m.index }; }
    if (best) return best.id;
  }
  return null;
}

/**
 * c: the case row; known: { dates: ['YYYY-MM-DD', ...] } (hearing dates and other dates on record)
 * returns { findings, counts: { error, warn, info } }
 */
export function checkDraft(rawText, c, known = {}) {
  const text = String(rawText || '');
  const flat = norm(text);
  const f = [];
  const add = (level, code, txt, quote = '') => f.push({ level, code, text: txt, quote: clean(quote).slice(0, 160) });

  // 1. the case itself: its number and the parties are in the draft, and no other case's number is
  const numPart = (String(c.case_no || '').match(/\d+\s*\/\s*\d{2,4}/) || [])[0];
  const hasNo = numPart ? new RegExp(`\\b${numPart.replace(/\s/g, '').replace('/', '\\s*\\/\\s*')}\\b`).test(text) : flat.includes(norm(c.case_no));
  if (c.case_no && !hasNo) {
    add('warn', 'caseNo', `The case number on record (${c.case_no}) does not appear in the draft.`);
  }
  const nums = String(c.case_no || '').match(/\d+\s*\/\s*\d{4}/g) || [];
  const mine = new Set(nums.map((x) => x.replace(/\s/g, '')));
  for (const m of text.matchAll(/\b(\d{1,6})\s*\/\s*((?:19|20)\d{2})\b/g)) {
    const k = `${m[1]}/${m[2]}`;
    if (!mine.size || mine.has(k)) continue;
    // a date like 12/2024 written as month/year is not a case number: only flag when "no.", "case", "suit" etc. is just before
    const pre = text.slice(Math.max(0, m.index - 25), m.index).toLowerCase();
    if (/(no\.?|number|case|suit|petition|appeal|crime|fir|क्र|क्रमांक|प्रकरण)\s*:?\s*$/.test(pre)) {
      add('error', 'otherCaseNo', `A case number that is not this case's (${k}). Check it is not left over from another draft.`, around(text, m.index, m[0].length));
    }
  }
  for (const [label, name] of [['petitioner', c.petitioner], ['respondent', c.respondent]]) {
    const n = norm(name);
    if (!n) continue;
    const first = n.split(' ').filter((w) => w.length > 2 && !/^(shri|smt|sri|mr|mrs|ms|dr|state|the|of|and)$/.test(w))[0];
    if (!flat.includes(n) && !(first && flat.includes(first))) add('warn', 'party', `The ${label} on record (${clean(name)}) is not named in the draft.`);
  }

  // 2. citations: every section, order and rule, and article must exist in the law library (India's library only)
  if ((known.region || 'india') === 'india') {
  const seen = new Set();
  const cite = (re, kind) => {
    for (const m of text.matchAll(re)) {
      const key = `${kind}:${norm(m[0])}:${m.index}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const act = actNear(text, m.index, m[0].length);
      const quote = around(text, m.index, m[0].length);
      if (act === 'ipc') { add('warn', 'ipc', `${clean(m[0])} of the IPC: the IPC was replaced by the BNS from 1 July 2024. Use it only for offences before that date.`, quote); continue; }
      if (kind === 'order') {
        const ids = lib.parseCite(`order ${m[1]} rule ${m[2]} cpc`, 'cpc');
        if (!ids.length) add('error', 'noCite', `Order ${m[1]} Rule ${m[2]} CPC does not exist in the law library.`, quote);
        continue;
      }
      if (kind === 'article') {
        if (act && act !== 'lim') continue;          // articles of the Constitution etc.: not in the library
        if (!lib.parseCite(`article ${m[1]}`, 'lim').length && act === 'lim') add('error', 'noCite', `Article ${m[1]} of the Limitation Act does not exist.`, quote);
        continue;
      }
      if (!act) { add('warn', 'citeNoAct', `${clean(m[0])}: no Act is named next to it, so it cannot be checked.`, quote); continue; }
      const no = `${m[1]}${(m[2] || '').replace(/[()]/g, '').toLowerCase()}`.replace(/[कखगघ]/, (h) => ({ क: 'a', ख: 'b', ग: 'c', घ: 'd' }[h]));
      const ids = lib.parseCite(`section ${no}`, act);
      if (!ids.length) {
        const name = (lib.acts().find((a) => a.id === act) || {}).short || act.toUpperCase();
        add('error', 'noCite', `Section ${no} of the ${name} does not exist in the law library. Check the number.`, quote);
      }
    }
  };
  // a letter after the number only when it is a capital or in brackets (65B, 65(b)), never the next word ("151 of")
  cite(/(?:\b[Ss]ections?|\bSECTIONS?|\b[Ss]ec\.?|\b[Ss]\.|धारा)\s*(\d{1,4})\s?(\([a-zA-Z]\)|[A-Z](?![A-Za-z])|[कखगघ])?(?![\d/])/g, 'section');
  cite(/\border\s*([ivxlc]+|\d{1,2})\s*,?\s*rule\s*(\d{1,3}[a-z]?)/gi, 'order');
  cite(/(?:\barticle|\bart\.|अनुच्छेद)\s*(\d{1,3}[a-z]?)/gi, 'article');
  }

  // 3. judgments: an AI must not cite any; a person may, but each must be checked against the report
  const judg = /\b(?:AIR\s*\d{4}|\(\d{4}\)\s*\d+\s*SCC|\d{4}\s*SCC\s*OnLine|\d{4}\s*\(\d+\)\s*SCC|SCR|\d{4}\s*Cri\.?\s*L\.?\s*J|MPLJ|CGLJ|ILR)\b/g;
  const vs = /\b[A-Z][\w.]+(?:\s+[A-Z][\w.]+){0,4}\s+(?:v\.|vs\.?|versus)\s+(?:the\s+)?[A-Z][\w.]+(?:\s+[A-Z][\w.]+){0,4}/g;
  const pv = new Set([norm(c.petitioner), norm(c.respondent)]);
  for (const m of text.matchAll(judg)) add('warn', 'judgment', 'A judgment is cited. Check the citation, the year and the proposition against the report itself.', around(text, m.index, m[0].length));
  for (const m of text.matchAll(vs)) {
    const parts = m[0].split(/\s+(?:v\.|vs\.?|versus)\s+/i).map(norm);
    if (parts.some((p) => [...pv].some((x) => x && (x.includes(p) || p.includes(x))))) continue;   // this case's own parties
    if (!f.some((x) => x.code === 'judgment' && x.quote.includes(clean(m[0]).slice(0, 20)))) add('warn', 'judgment', `"${clean(m[0])}" looks like a cited case. Check it exists and says what the draft claims.`, around(text, m.index, m[0].length));
  }

  // 4. blanks left to fill
  const blanks = [...text.matchAll(/\[_{2,}\]|_{4,}|\[\s*\]|\.{6,}/g)];
  if (blanks.length) add('warn', 'blanks', `${blanks.length} blank${blanks.length > 1 ? 's' : ''} still to fill.`, around(text, blanks[0].index, blanks[0][0].length));

  // 5. dates: each date in the draft that is not on record is listed for confirmation
  const onRecord = new Set((known.dates || []).flatMap((d) => [d, ddmmyyyy(d)]));
  const dates = new Map();
  for (const m of text.matchAll(/\b(\d{1,2})[./-](\d{1,2})[./-]((?:19|20)\d{2})\b/g)) {
    const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    if (!onRecord.has(iso) && !dates.has(iso)) dates.set(iso, around(text, m.index, m[0].length));
  }
  for (const [iso, q] of [...dates].slice(0, 12)) {
    const [y, mo, d] = iso.split('-').map(Number);
    const bad = mo < 1 || mo > 12 || d < 1 || d > new Date(y, mo, 0).getDate();
    add(bad ? 'error' : 'info', bad ? 'badDate' : 'date', bad ? `${ddmmyyyy(iso)} is not a real date.` : `${ddmmyyyy(iso)} is not among the dates on record: confirm it.`, q);
  }

  // 6. amounts, for confirmation
  for (const m of [...text.matchAll(/(?:₹|rs\.?|inr|रु\.?|रुपये)\s*([\d,]+(?:\.\d{1,2})?)(?:\s*\/-)?/gi)].slice(0, 10)) {
    add('info', 'amount', `Amount ${clean(m[0])}: confirm it against the papers.`, around(text, m.index, m[0].length));
  }

  // laws that have been replaced
  for (const x of staleLaw(known.region || 'india', text)) add('warn', 'replaced', `${clean(x.quote)} has been replaced by ${x.by}. Use it only if the matter arose before that, or under the transitional provisions.`, x.quote);
  const counts = { error: 0, warn: 0, info: 0 };
  for (const x of f) counts[x.level] += 1;
  const order = { error: 0, warn: 1, info: 2 };
  f.sort((a, b) => order[a.level] - order[b.level]);
  return { findings: f, counts };
}

/** the instructions for the second AI: it only finds problems, it never rewrites */
export const VERIFY_SYSTEM = `You check a court draft written for an Indian court, before an advocate files it. You do not rewrite it.
Compare the draft with the case record you are given. Report only real problems, most serious first:
- a fact, name, date, amount or number in the draft that the record contradicts, or that the record does not support
- a section, order, rule or Act that seems wrong for what it is used for
- any judgment cited (say it must be checked against the report)
- a legal argument that is missing or plainly wrong for the relief asked
- internal contradictions in the draft
Write each problem on its own line exactly as:
LEVEL | QUOTE | PROBLEM | BASIS
LEVEL is HIGH, MEDIUM or LOW. QUOTE is the exact words from the draft (under 15 words). BASIS says which part of the record shows the problem, or "not in record".
If you find nothing wrong, write only: NO PROBLEMS FOUND
Never invent facts, sections or judgments. No other text, no markdown.`;

export function parseVerify(out) {
  const lines = String(out || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.some((l) => /^NO PROBLEMS FOUND/i.test(l))) return [];
  return lines.filter((l) => l.includes('|')).slice(0, 30).map((l) => {
    const [lv, quote, problem, basis] = l.split('|').map((x) => clean(x));
    const level = /HIGH/i.test(lv) ? 'error' : /MEDIUM/i.test(lv) ? 'warn' : 'info';
    return { level, code: 'ai', text: problem || lv, quote: (quote || '').slice(0, 160), basis: (basis || '').slice(0, 200) };
  }).filter((x) => x.text);
}
