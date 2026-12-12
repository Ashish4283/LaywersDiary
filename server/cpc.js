/**
 * The Code of Civil Procedure, 1908 as data (server/data/cpc.json, built by tools/extract-cpc.py
 * from the official text as on 10 January 2026): citations, the outline and single provisions.
 * The search over it (and over the other Acts) is in library.js.
 */
import fs from 'node:fs';
import { normalise } from './textnorm.js';

export const DATA = JSON.parse(fs.readFileSync(new URL('./data/cpc.json', import.meta.url), 'utf8'));
export const ITEMS = DATA.items;

const toRoman = (n) => {
  const map = [[50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let out = '';
  for (const [v, s] of map) while (n >= v) { out += s; n -= v; }
  return out;
};
const fromRoman = (s) => {
  const v = { i: 1, v: 5, x: 10, l: 50, c: 100 };
  let total = 0, prev = 0;
  for (const ch of s.toLowerCase().split('').reverse()) { const n = v[ch]; total += n < prev ? -n : n; prev = Math.max(prev, n); }
  return total;
};

/** "Order XXXIX, Rule 2A" / "Section 148A" and their short forms. */
export function cite(id) {
  const it = ITEMS[id];
  if (!it) return id;
  if (it.kind === 'section') return { full: `Section ${it.no}`, short: `S. ${it.no}`, hi: `धारा ${it.no}` };
  const o = it.kind === 'order' ? it : ITEMS[it.order];
  const cc = o.commercial && o.id.endsWith('-cc') ? ' (Commercial Courts)' : '';
  if (it.kind === 'order') return { full: `Order ${o.no}${cc}`, short: `O. ${o.no}${cc}`, hi: `आदेश ${o.n}${o.no.includes('-') ? `-${o.no.split('-')[1]}` : ''}` };
  return { full: `Order ${o.no}, Rule ${it.no}${cc}`, short: `O. ${o.no} R. ${it.no}${cc}`, hi: `आदेश ${o.n}${o.no.includes('-') ? `-${o.no.split('-')[1]}` : ''} नियम ${it.no}` };
}

/* ------------------------------------------------------------------ outline --- */
let OUTLINE = null;
export function outline() {
  if (OUTLINE) return OUTLINE;
  const parts = [];
  for (const sid of DATA.sections) {
    const s = ITEMS[sid];
    let p = parts[parts.length - 1];
    if (!p || p.title !== s.part) { p = { title: s.part, items: [] }; parts.push(p); }
    p.items.push({ id: s.id, no: s.no, title: s.title, group: s.group, repealed: Boolean(s.repealed) });
  }
  const orders = DATA.orders.map((oid) => {
    const o = ITEMS[oid];
    return { id: o.id, no: o.no, title: o.title, commercial: Boolean(o.commercial), rules: o.rules.map((rid) => {
      const r = ITEMS[rid];
      return { id: r.id, no: r.no, title: r.title, group: r.group, repealed: Boolean(r.repealed) };
    }) };
  });
  OUTLINE = { title: DATA.title, act: DATA.act, asOn: DATA.asOn, source: DATA.source, parts, orders };
  return OUTLINE;
}

export function item(id) {
  const it = ITEMS[id];
  if (!it) return null;
  const out = { ...it, cite: cite(id) };
  if (it.kind === 'rule') {
    const o = ITEMS[it.order];
    out.orderTitle = o.title;
    out.commercial = Boolean(o.commercial);
    const i = o.rules.indexOf(id);
    out.prev = o.rules[i - 1] || null;
    out.next = o.rules[i + 1] || null;
  } else if (it.kind === 'section') {
    const i = DATA.sections.indexOf(id);
    out.prev = DATA.sections[i - 1] || null;
    out.next = DATA.sections[i + 1] || null;
  } else if (it.kind === 'order') {
    out.rulesList = it.rules.map((rid) => ({ id: rid, no: ITEMS[rid].no, title: ITEMS[rid].title }));
  }
  return out;
}

/** A citation in any common form, English or Hindi. */
export function parseCite(q) {
  const s = normalise(q).replace(/\bunder\b|\bu s\b/g, ' ').replace(/\s+/g, ' ').trim();
  let m = s.match(/(?:^|\s)(?:order|ord|o|आदेश)\s*([ivxlc]+|\d{1,2})\s*(?:-?\s*([a-d])\b)?\s*(?:rule|r|नियम)\s*(\d{1,3})\s*([a-z]{0,2})\b/);
  if (m) {
    const n = /^\d/.test(m[1]) ? Number(m[1]) : fromRoman(m[1]);
    const id = `o-${n}${m[2] || ''}-r-${m[3]}${m[4] || ''}`;
    if (ITEMS[id]) return id;
  }
  m = s.match(/(?:^|\s)o\s*(\d{1,2})([a-d])?\s*r\s*(\d{1,3})([a-z]{0,2})\b/) || s.match(/(?:^|\s)o(\d{1,2})r(\d{1,3})([a-z]{0,2})\b/);
  if (m && m.length === 5) { const id = `o-${m[1]}${m[2] || ''}-r-${m[3]}${m[4] || ''}`; if (ITEMS[id]) return id; }
  if (m && m.length === 4) { const id = `o-${m[1]}-r-${m[2]}${m[3] || ''}`; if (ITEMS[id]) return id; }
  m = s.match(/(?:^|\s)(?:section|sec|s|धारा)\s*(\d{1,3})\s*([a-c]{0,2})\b/) || s.match(/(?:^|\s)s(\d{1,3})([a-c]{0,2})\b/);
  if (m) { const id = `s-${m[1]}${m[2] || ''}`; if (ITEMS[id]) return id; }
  m = s.match(/(?:^|\s)(?:order|आदेश)\s*([ivxlc]+|\d{1,2})\s*(?:-?\s*([a-d])\b)?\s*$/);
  if (m) { const n = /^\d/.test(m[1]) ? Number(m[1]) : fromRoman(m[1]); const id = `o-${n}${m[2] || ''}`; if (ITEMS[id]) return id; }
  return null;
}

export const meta = () => ({ title: DATA.title, act: DATA.act, asOn: DATA.asOn, source: DATA.source,
  sections: DATA.sections.length, orders: DATA.orders.length, rules: DATA.orders.reduce((n, o) => n + ITEMS[o].rules.length, 0) });
export { toRoman, fromRoman };
