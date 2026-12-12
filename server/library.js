/**
 * The law library: the Code of Civil Procedure (cpc.js) and the other bare Acts in data/acts/*.json
 * (built by tools/extract-acts.py), with one search over all of them.
 *
 * Ids: CPC provisions keep their short ids ("s-151", "o-39-r-1"); everything else is "<act>:<id>",
 * e.g. "lim:s-5" (a section), "lim:a-116" (an article of the Limitation Schedule), "bns:s-318".
 *
 * Search order of preference:
 *   1. a citation in any common form, with or without the Act: "O 39 R 2A", "s.5 limitation",
 *      "Art. 116", "BNS 318", "धारा 65ख साक्ष्य"; an IPC section ("420 IPC") is converted to the BNS
 *   2. what the lawyer means: everyday phrases mapped to provisions (cpc-intents.js, library-intents.js)
 *   3. ranked full-text search (BM25) over titles, headings and text
 */
import fs from 'node:fs';
import * as cpc from './cpc.js';
import { INTENTS as CPC_INTENTS, SYNONYMS as CPC_SYNONYMS } from './cpc-intents.js';
import { INTENTS as ACT_INTENTS, SYNONYMS as ACT_SYNONYMS, ACT_WORDS } from './library-intents.js';
import { STOP, stem, normalise, tokens } from './textnorm.js';

/* --------------------------------------------------------------------- the Acts --- */
const ORDER = ['cpc', 'lim', 'bns', 'bnss', 'bsa', 'crpc', 'iea', 'nia', 'sra', 'tpa', 'cglrc', 'hma', 'mva', 'cfa', 'ca'];
const ACTS = new Map();
ACTS.set('cpc', { id: 'cpc', title: cpc.DATA.title, short: 'CPC', hi: 'सिविल प्रक्रिया संहिता, 1908', act: cpc.DATA.act,
  asOn: cpc.DATA.asOn, source: cpc.DATA.source });
const DIR = new URL('./data/acts/', import.meta.url);
if (fs.existsSync(DIR)) {
  for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.json'))) {
    const d = JSON.parse(fs.readFileSync(new URL(f, DIR), 'utf8'));
    if ((d.region || 'india') !== (process.env.REGION || 'india')) continue; // each portal loads its own country's Acts
    ACTS.set(d.id, d);
  }
}
const actIds = () => ORDER.filter((a) => ACTS.has(a)).concat([...ACTS.keys()].filter((a) => !ORDER.includes(a)));

// every provision by its global id
const ITEMS = new Map();
for (const [id, it] of Object.entries(cpc.ITEMS)) ITEMS.set(id, { act: 'cpc', it });
const SEQ = new Map();          // act -> ids in reading order (sections, then the schedule)
for (const a of actIds()) {
  if (a === 'cpc') continue;
  const d = ACTS.get(a);
  const seq = [];
  for (const g of d.outline) for (const lid of g.items) seq.push(`${a}:${lid}`);
  if (d.schedule) for (const dv of d.schedule.divisions) for (const p of dv.parts) for (const lid of p.items) seq.push(`${a}:${lid}`);
  for (const [lid, it] of Object.entries(d.items)) ITEMS.set(`${a}:${lid}`, { act: a, it });
  SEQ.set(a, seq);
}
export const has = (id) => ITEMS.has(id);
export const actOf = (id) => (ITEMS.get(id) || {}).act || null;

function actInfo(a) {
  const d = ACTS.get(a);
  return { id: a, title: d.title, short: d.short, hi: d.hi, act: d.act, asOn: d.asOn, source: d.source, note: d.note || null };
}

/** The Acts in the library, with what each holds. */
export function acts() {
  return actIds().map((a) => {
    if (a === 'cpc') {
      const m = cpc.meta();
      return { ...actInfo('cpc'), counts: { sections: m.sections, orders: m.orders, rules: m.rules } };
    }
    const d = ACTS.get(a);
    const items = Object.values(d.items);
    const counts = { sections: items.filter((x) => x.kind === 'section').length };
    const arts = items.filter((x) => x.kind === 'article').length;
    if (arts) counts.articles = arts;
    const rules = items.filter((x) => x.kind === 'rule').length;
    if (rules) counts.rules = rules;
    if (d.ipc) counts.ipc = Object.keys(d.ipc).length;
    return { ...actInfo(a), counts };
  });
}

/** "Section 5" / "Article 116" / "Order XXXIX, Rule 2A", with the Act and the form used in a draft. */
export function cite(id) {
  const rec = ITEMS.get(id);
  if (!rec) return null;
  if (rec.act === 'cpc') {
    const c = cpc.cite(id);
    return { ...c, act: 'cpc', actTitle: 'The Code of Civil Procedure, 1908', actShort: 'CPC', actHi: 'सिविल प्रक्रिया संहिता, 1908',
      under: `${c.full} of the Code of Civil Procedure, 1908`, underHi: `${c.hi} सिविल प्रक्रिया संहिता, 1908` };
  }
  const a = ACTS.get(rec.act), it = rec.it;
  const name = a.title.replace(/^The /, 'the ');
  const base = { act: rec.act, actTitle: a.title, actShort: a.short, actHi: a.hi };
  if (it.kind === 'article') {
    return { ...base, full: `Article ${it.no}`, short: `Art. ${it.no}`, hi: `अनुच्छेद ${it.no}`,
      under: `Article ${it.no} of the Schedule to ${name}`, underHi: `${a.hi} की अनुसूची का अनुच्छेद ${it.no}` };
  }
  if (it.kind === 'rule') {                         // a rule of a Schedule (CGLRC Schedule I)
    return { ...base, full: `Schedule I, Rule ${it.no}`, short: `Sch. I r. ${it.no}`, hi: `अनुसूची 1 नियम ${it.no}`,
      under: `Rule ${it.no} of Schedule I to ${name}`, underHi: `${a.hi} की अनुसूची 1 का नियम ${it.no}` };
  }
  return { ...base, full: `Section ${it.no}`, short: `S. ${it.no}`, hi: `धारा ${it.no}`,
    under: `Section ${it.no} of ${name}`, underHi: `धारा ${it.no} ${a.hi}` };
}

const brief = (a, lid) => {
  const it = ACTS.get(a).items[lid];
  return { id: `${a}:${lid}`, no: it.no, title: it.title, repealed: Boolean(it.repealed) };
};

/** The table of contents of one Act. */
export function outline(a) {
  if (!ACTS.has(a)) return null;
  if (a === 'cpc') return { ...actInfo('cpc'), ...cpc.outline() };
  const d = ACTS.get(a);
  return {
    ...actInfo(a),
    groups: d.outline.map((g) => ({ title: g.title, items: g.items.map((lid) => brief(a, lid)) })),
    schedule: d.schedule ? { title: d.schedule.title, unit: d.schedule.unit || 'articles', divisions: d.schedule.divisions.map((dv) => ({ title: dv.title,
      parts: dv.parts.map((p) => ({ title: p.title === dv.title ? null : p.title, items: p.items.map((lid) => brief(a, lid)) })) })) } : null,
  };
}

/** One provision with its citation and neighbours. */
export function item(id) {
  const rec = ITEMS.get(id);
  if (!rec) return null;
  if (rec.act === 'cpc') {
    const it = cpc.item(id);
    return { ...it, cite: cite(id), act: 'cpc', actTitle: actInfo('cpc').title };
  }
  const seq = SEQ.get(rec.act);
  const i = seq.indexOf(id);
  const a = actInfo(rec.act);
  return { ...rec.it, id, cite: cite(id), act: rec.act, actTitle: a.title, actShort: a.short, actHi: a.hi, source: a.source, note: a.note,
    prev: seq[i - 1] || null, next: seq[i + 1] || null };
}

/* ------------------------------------------------------------- IPC -> BNS --- */
/** Rows of the BNS Handbook table for an IPC section: "420", "498A", "376". */
export function ipcToBns(no) {
  const d = ACTS.get('bns');
  if (!d || !d.ipc) return [];
  const key = String(no || '').toUpperCase().replace(/[\s-]/g, '');
  const rows = d.ipc[key] || Object.entries(d.ipc).filter(([k]) => k.startsWith(`${key}(`)).flatMap(([, v]) => v);
  return rows.filter((r) => r.bns && r.bns !== 'NA').map((r) => {
    const m = /^(\d{1,3})/.exec(r.bns);
    return { ...r, id: m && ITEMS.has(`bns:s-${m[1]}`) ? `bns:s-${m[1]}` : null };
  });
}

/* ------------------------------------------------------------------- search --- */
// one document per provision; fields weighted: title 3, context (part / chapter / order) 1.5, text 1
const DOCS = [];
const DF = new Map();
let AVG = 0;
for (const [id, { act, it }] of ITEMS) {
  if (it.kind === 'order') continue;
  let ctx = `${it.group || ''} ${it.part || ''} ${it.chapter || ''}`;
  if (act === 'cpc' && it.kind === 'rule') ctx = `${cpc.ITEMS[it.order].title} ${it.group || ''}`;
  if (act === 'cpc' && it.kind === 'section') ctx = `${it.group || ''}`;
  const text = it.kind === 'article'
    ? [it.intro || '', ...it.rows.map((r) => `${r.desc} ${r.period} ${r.from}`)].join(' ')
    : it.paras.join(' ');
  const xref = it.xref ? it.xref.map((x) => x.heading).join(' ') : '';
  const fields = { title: tokens(`${it.title} ${xref}`), ctx: tokens(ctx), text: tokens(text) };
  const tf = new Map();
  for (const [f, w] of [['title', 3], ['ctx', 1.5], ['text', 1]]) for (const tok of fields[f]) tf.set(tok, (tf.get(tok) || 0) + w);
  const len = fields.title.length * 3 + fields.ctx.length * 1.5 + fields.text.length;
  DOCS.push({ id, act, tf, len, title: normalise(it.title), text: normalise(text) });
  for (const tok of tf.keys()) DF.set(tok, (DF.get(tok) || 0) + 1);
  AVG += len;
}
AVG /= DOCS.length || 1;
const VOCAB = [...DF.keys()];
const idf = (t) => Math.log(1 + (DOCS.length - (DF.get(t) || 0) + 0.5) / ((DF.get(t) || 0) + 0.5));

// intents: phrases normalised once; provisions that are not in the library are dropped (and reported)
const MISSING = [];
const INTENT_INDEX = [...ACT_INTENTS, ...CPC_INTENTS].map((x) => {
  const ids = x.ids.filter((id) => ITEMS.has(id) || (MISSING.push(`${x.key}:${id}`), false));
  return { ...x, ids, norm: x.phrases.map((p) => {
    const words = normalise(p).split(' ').map(stem);
    return { raw: p, words, content: [...new Set(words.filter((w) => !STOP.has(w)))] };
  }) };
}).filter((x) => x.ids.length);
const SYNONYMS = { ...CPC_SYNONYMS };
for (const [k, v] of Object.entries(ACT_SYNONYMS)) SYNONYMS[k] = [...new Set([...(SYNONYMS[k] || []), ...v])];
const OPTIONAL_ACTS = new Set(['mva', 'cfa', 'ca']);      // their intents wait for the Act to be loaded
if (MISSING.some((m) => !OPTIONAL_ACTS.has(m.split(':')[1]))) {
  console.warn('[library] intent provisions not found:', MISSING.filter((m) => !OPTIONAL_ACTS.has(m.split(':')[1])).join(', '));
}
export const missingIntentIds = () => MISSING.filter((m) => !OPTIONAL_ACTS.has(m.split(':')[1]));

// the Act a query names: "limitation", "evidence act", "bns", "ipc", "धारा 302 भादंवि"
const ACT_INDEX = Object.entries(ACT_WORDS).map(([act, words]) => ({ act, words: words.map((w) => normalise(w)) }));
function actHint(q) {
  const s = ` ${normalise(q)} `;
  let best = null;
  for (const { act, words } of ACT_INDEX) {
    for (const w of words) {
      if (s.includes(` ${w} `) && (!best || w.length > best.word.length)) best = { act, word: w };
    }
  }
  return best;
}

/** A citation: returns [{ id, act }] (several Acts can have a section with the same number). */
export function parseCite(q, act = null) {
  const hint = actHint(q);
  const want = act || (hint && hint.act !== 'ipc' ? hint.act : null);
  const s = normalise(hint ? ` ${normalise(q)} `.replace(` ${hint.word} `, ' ') : q).replace(/\bunder\b|\bu s\b/g, ' ').replace(/\s+/g, ' ').trim();
  const out = [];
  const push = (id) => { if (ITEMS.has(id) && !out.includes(id)) out.push(id); };
  const hindiLetter = /(?:धारा|section|sec|s)\s*\d{1,3}\s*[कखगघ]/.test(s);
  if ((!want || want === 'cpc') && !hindiLetter) {
    const c = cpc.parseCite(hint && hint.act === 'cpc' ? s : q);
    if (c) push(c);
  }
  // article of the Limitation Schedule: "art 116", "article 137", "अनुच्छेद 116"
  let m = s.match(/(?:^|\s)(?:article|art|अनुच्छेद)\s*(\d{1,3})\b/);
  if (m && (!want || want === 'lim')) push(`lim:a-${m[1]}`);
  // section: "s 65b", "section 166", "धारा 318", "धारा 65ख", or a bare number when the Act is named ("bns 318", "318 bns")
  const h = s.match(/(?:^|\s)(?:धारा|section|sec|s)\s*(\d{1,3})\s*([कखगघ])/);
  m = h ? [h[0], h[1], { क: 'a', ख: 'b', ग: 'c', घ: 'd' }[h[2]]]
    : s.match(/(?:^|\s)(?:section|sec|s|धारा|dhara)\s*(\d{1,3})\s*([a-e]{0,2})\b/) || s.match(/(?:^|\s)s(\d{1,3})([a-e]{0,2})\b/)
    || (hint && hint.act !== 'ipc' ? s.match(/^(\d{1,3})\s*([a-e]{0,2})(?:\s|$)/) : null);
  if (m) {
    const no = `${m[1]}${m[2] || ''}`;
    for (const a of actIds()) {
      if (want && a !== want) continue;
      if (a === 'cpc') continue;                    // CPC sections came from cpc.parseCite
      push(`${a}:s-${no}`);
    }
  }
  return out;
}

function snippet(paras, qset) {
  const list = paras.length ? paras : [''];
  let best = list[0], bestScore = -1;
  for (const p of list) {
    const score = tokens(p).filter((w) => qset.has(w)).length;
    if (score > bestScore) { best = p; bestScore = score; }
  }
  return best.length > 260 ? `${best.slice(0, 257).replace(/\s\S*$/, '')}…` : best;
}

function context(rec) {
  const { act, it } = rec;
  if (act === 'cpc') return it.kind === 'rule' ? cpc.ITEMS[it.order].title : it.part;
  if (it.kind === 'article') return [it.division, it.part !== it.division ? it.part : null].filter(Boolean).join(' · ');
  return it.chapter || it.part || '';
}

/**
 * Search. Returns { cite, intents, ipc, acts: {act: n}, results: [{ id, act, actShort, cite, title, context, snippet, score, reason }] }.
 * reason: 'cite' | 'ipc' | 'intent' | 'text'. `act` limits the search to one Act.
 */
export function search(q, { limit = 20, act = null, acts = null } = {}) {
  const query = String(q || '').trim().slice(0, 200);
  if (!query) return { results: [], intents: [], acts: {} };
  if (act && !ACTS.has(act)) act = null;
  const actSet = !act && Array.isArray(acts) && acts.length ? new Set(acts.filter((a) => ACTS.has(a))) : null;
  const inAct = (id) => (!act || actOf(id) === act) && (!actSet || actSet.has(actOf(id)));
  const scores = new Map();
  const reasons = new Map();
  const add = (id, s, why) => {
    const rec = ITEMS.get(id);
    if (!rec || rec.it.kind === 'order' || !inAct(id)) return;
    scores.set(id, (scores.get(id) || 0) + s);
    const rank = { cite: 4, ipc: 3, crpc: 3, intent: 2, text: 1 };
    if (!reasons.has(id) || rank[why] > rank[reasons.get(id)]) reasons.set(id, why);
  };

  // 1. citations, and IPC sections converted to the BNS
  const hint = actHint(query);
  let ipc = null;
  if (hint && hint.act === 'ipc') {
    const n = normalise(query).replace(hint.word, ' ').match(/(\d{1,3})\s*([a-e]{0,2})\b/);
    if (n) {
      const rows = ipcToBns(`${n[1]}${n[2] || ''}`);
      ipc = { no: `${n[1]}${(n[2] || '').toUpperCase()}`, rows };
      rows.forEach((r, i) => { if (r.id) add(r.id, 1000 - i, 'ipc'); });
    }
  }
  // a CrPC section: its text, and the BNSS section that re-enacts it first
  let crpc = null;
  if (hint && hint.act === 'crpc' && ACTS.has('crpc')) {
    const n = normalise(query).replace(normalise(hint.word), ' ').match(/(\d{1,3})\s*([a-e]{0,2})\b/);
    const rec = n && ITEMS.get(`crpc:s-${n[1]}${n[2] || ''}`);
    if (rec) {
      crpc = { no: rec.it.no, id: `crpc:s-${rec.it.no.toLowerCase()}`, title: rec.it.title, to: rec.it.bnss ? { ...rec.it.bnss, id: `bnss:${rec.it.bnss.id}` } : null };
      if (crpc.to) add(crpc.to.id, 1000, 'crpc');
      add(crpc.id, 990, 'cite');
    }
  }
  const exact = ipc || crpc ? [] : parseCite(query, act);
  exact.forEach((id, i) => {
    const rec = ITEMS.get(id);
    if (rec.it.kind === 'order') rec.it.rules.slice(0, 40).forEach((rid, j) => add(rid, 1000 - j, 'cite'));
    else add(id, 1000 - i * 10, 'cite');
  });

  // 2. phrases (on the whole query, the Act's name included): an exact phrase counts fully; the same words
  //    anywhere in the query ("stop the builder from constructing" for "stop construction") count a little less
  const stripped = hint && normalise(` ${normalise(query)} `.replace(` ${normalise(hint.word)} `, ' ')) ? ` ${normalise(query)} `.replace(` ${normalise(hint.word)} `, ' ') : query;
  const nq = normalise(stripped);
  const fq = normalise(query);
  const qwords = fq.split(' ').filter(Boolean).map(stem);
  const qline = ` ${qwords.join(' ')} `;
  const qset0 = new Set(qwords.filter((w) => !STOP.has(w)));
  const hits = [];
  for (const x of INTENT_INDEX) {
    if (act && !x.ids.some((id) => actOf(id) === act)) continue;
    if (actSet && !x.ids.some((id) => actSet.has(actOf(id)))) continue;
    if (!act && hint && hint.act !== 'ipc' && !x.ids.some((id) => actOf(id) === hint.act)) continue;
    let best = 0;
    for (const ph of x.norm) {
      if (qline.includes(` ${ph.words.join(' ')} `)) best = Math.max(best, ph.content.length + 0.5);
      else if (ph.content.length > 1 && ph.content.every((w) => qset0.has(w))) best = Math.max(best, ph.content.length);
    }
    if (best) hits.push({ x, best });
  }
  hits.sort((a, b) => b.best - a.best);
  const top = hits.filter((h) => h.best >= hits[0]?.best - 1).slice(0, 3);
  // the repealed Evidence Act yields to the BSA when both answer the same words
  for (const { x, best } of top) x.ids.forEach((id, i) => add(id, (60 * best - i * 6) * (actOf(id) === 'iea' && !(hint && hint.act === 'iea') ? 0.85 : 1), 'intent'));

  // 3. full text (BM25), with synonyms and the last word completed as a prefix ("injunc" -> "injunction")
  const qt = tokens(stripped);
  const expanded = new Set(qt);
  for (const w of nq.split(' ')) for (const syn of SYNONYMS[w] || []) expanded.add(stem(syn));
  const last = qt[qt.length - 1];
  if (last && last.length >= 3 && !DF.has(last)) VOCAB.filter((v) => v.startsWith(last)).slice(0, 8).forEach((v) => expanded.add(v));
  const k1 = 1.4, b = 0.7;
  const phrase = qt.length > 1 ? nq : null;
  const scope = act || (hint && hint.act !== 'ipc' ? hint.act : null);
  for (const d of DOCS) {
    if (scope && d.act !== scope) continue;
    if (actSet && !actSet.has(d.act)) continue;
    let s = 0;
    for (const t of expanded) {
      const f = d.tf.get(t);
      if (!f) continue;
      s += idf(t) * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.len) / AVG))) * (qt.includes(t) ? 1 : 0.6);
    }
    if (!s) continue;
    if (phrase && d.title.includes(phrase)) s *= 1.6;
    else if (phrase && d.text.includes(phrase)) s *= 1.25;
    if (ITEMS.get(d.id).it.repealed) s *= 0.3;
    add(d.id, s, 'text');
  }

  // rank; across all Acts, keep at most 8 plain text matches from any one Act so one big Act does not crowd out the rest
  const qset = new Set([...expanded]);
  const perAct = {};
  const counts = {};
  const ranked = [];
  for (const [id, score] of [...scores.entries()].sort((x, y) => y[1] - x[1])) {
    const a = actOf(id);
    counts[a] = (counts[a] || 0) + 1;
    if (!act && reasons.get(id) === 'text') {
      perAct[a] = (perAct[a] || 0) + 1;
      if (perAct[a] > 8) continue;
    }
    if (ranked.length < limit) ranked.push([id, score]);
  }
  return {
    cite: exact[0] || null,
    ipc,
    crpc,
    hint: hint ? hint.act : null,
    intents: top.map(({ x }) => ({ key: x.key, label: x.label })),
    acts: counts,
    results: ranked.map(([id, score]) => {
      const rec = ITEMS.get(id);
      const it = rec.it;
      const o = rec.act === 'cpc' && it.kind === 'rule' ? cpc.ITEMS[it.order] : null;
      const paras = it.kind === 'article' ? it.paras : it.paras;
      return { id, act: rec.act, actShort: ACTS.get(rec.act).short, cite: cite(id), title: it.title, context: context(rec), group: it.group || null,
        snippet: snippet(paras, qset), score: Math.round(score * 10) / 10, reason: reasons.get(id), repealed: Boolean(it.repealed),
        commercial: Boolean(o && o.commercial), period: it.kind === 'article' ? it.rows.filter((r) => !r.head).map((r) => r.period).join(' / ') : undefined,
        xref: it.xref ? it.xref.slice(0, 3) : undefined };
    }),
  };
}

/* ---------------------------------------------------------- limitation dates --- */
const iso = (d) => d.toISOString().slice(0, 10);
const parseDay = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? new Date(`${s}T00:00:00Z`) : null);
function addPeriod(d, dur) {
  const out = new Date(d.getTime());
  if (dur.d) { out.setUTCDate(out.getUTCDate() + dur.d); return out; }
  const months = (dur.m || 0) + (dur.y || 0) * 12;
  const day = out.getUTCDate();
  out.setUTCDate(1);
  out.setUTCMonth(out.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(out.getUTCFullYear(), out.getUTCMonth() + 1, 0)).getUTCDate();
  out.setUTCDate(Math.min(day, lastDay));
  return out;
}
const DAY = 86_400_000;

/**
 * The last day for a suit, appeal or application under an article of the Limitation Schedule.
 * from: the day the period begins to run (excluded, s. 12(1)); exclude: days to leave out (time taken
 * to get certified copies, s. 12(2)-(3); time spent bona fide in a court without jurisdiction, s. 14).
 * filed / today give the delay (for a s. 5 application) or the days left.
 */
export function limitationDue({ id, row = 0, from, exclude = 0, filed = null, today = null }) {
  const rec = ITEMS.get(id);
  if (!rec || rec.it.kind !== 'article') return { error: 'notArticle' };
  const rows = rec.it.rows.filter((r) => !r.head);
  const r = rows[Number(row) || 0];
  if (!r) return { error: 'noRow' };
  if (!r.dur) return { error: 'noPeriod', period: r.period };
  const start = parseDay(from);
  if (!start) return { error: 'badDate' };
  const ex = Math.max(0, Math.min(3650, Math.round(Number(exclude) || 0)));
  const base = addPeriod(start, r.dur);
  const last = new Date(base.getTime() + ex * DAY);
  const out = { id, row: rows.indexOf(r), label: r.label, period: r.period, runsFrom: r.from, from: iso(start), exclude: ex,
    last: iso(last), weekday: last.getUTCDay(), sunday: last.getUTCDay() === 0 };
  if (out.sunday) out.ifClosed = iso(new Date(last.getTime() + DAY));
  const f = parseDay(filed);
  if (f) out.delay = Math.max(0, Math.round((f - last) / DAY));
  const t = parseDay(today);
  if (t) out.left = Math.round((last - t) / DAY);
  return out;
}

export const meta = () => ({ acts: acts().map((a) => a.id) });
