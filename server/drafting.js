/**
 * What a draft needs from the case, the client, the advocate and the calendar, in English and Hindi:
 * the court heading, presiding officer, place, cause title (with party labels and descriptions),
 * the narrator / deponent, the next date of hearing and the advocate's free dates.
 * Anything saved on the case or the person wins; otherwise sensible defaults from the court name.
 */
import { pool, getSettings } from './db.js';
import { todayIST, addDays, weekday, fmtDate, PURPOSES, label } from './util.js';

const parseJson = (s) => { try { return s ? JSON.parse(s) : {}; } catch { return {}; } };

// presiding officer by court, and its Hindi designation
const JUDGE_BY_COURT = [
  [/district\s*&\s*sessions/i, (c) => (/^(CRA|CRR|BA|ABA|ST|SC)\b/.test(c.case_no) ? 'Additional Sessions Judge' : 'Additional District Judge')],
  [/family court/i, () => 'Principal Judge, Family Court'],
  [/civil judge \(senior/i, () => 'Civil Judge (Senior Division)'],
  [/civil judge \(junior/i, () => 'Civil Judge (Junior Division)'],
  [/judicial magistrate/i, () => 'Judicial Magistrate First Class'],
  [/commercial court/i, () => 'Judge, Commercial Court'],
  [/labour court/i, () => 'Presiding Officer, Labour Court'],
  [/rent controller/i, () => 'Rent Controlling Authority'],
  // revenue courts (Chhattisgarh Land Revenue Code, 1959)
  [/naib\s*t[ae]h?s[ie]ld[a]+r/i, () => 'Naib Tahsildar'],
  [/(additional|addl\.?)\s*t[ae]h?s[ie]ld[a]+r/i, () => 'Additional Tahsildar'],
  [/t[ae]h?s[ie]ld[a]+r/i, () => 'Tahsildar'],
  [/sub-?\s*divisional|\bs\.?\s?d\.?\s?[om]\b/i, () => 'Sub-Divisional Officer (Revenue)'],
  [/additional district magistrate|\ba\.?\s?d\.?\s?m\b/i, () => 'Additional District Magistrate'],
  [/additional collector/i, (c) => { const m = c.court.match(/additional collector\s*(I{1,3}|\d)?\b/i); return `Additional Collector${m && m[1] ? ` ${m[1].toUpperCase()}` : ''}`; }],
  [/collector/i, () => 'Collector'],
  [/additional commissioner/i, () => 'Additional Commissioner'],
  [/commissioner/i, () => 'Commissioner'],
];
const JUDGE_HI = {
  'Additional District Judge': 'अपर जिला न्यायाधीश', 'Additional Sessions Judge': 'अपर सत्र न्यायाधीश', 'District Judge': 'जिला न्यायाधीश',
  'Sessions Judge': 'सत्र न्यायाधीश', 'Principal Judge, Family Court': 'प्रधान न्यायाधीश, कुटुंब न्यायालय',
  'Civil Judge (Senior Division)': 'व्यवहार न्यायाधीश वरिष्ठ खंड', 'Civil Judge (Junior Division)': 'व्यवहार न्यायाधीश कनिष्ठ खंड',
  'Judicial Magistrate First Class': 'न्यायिक मजिस्ट्रेट प्रथम श्रेणी', 'Judge, Commercial Court': 'न्यायाधीश, वाणिज्यिक न्यायालय',
  'Presiding Officer, Labour Court': 'पीठासीन अधिकारी, श्रम न्यायालय', 'Rent Controlling Authority': 'किराया नियंत्रण प्राधिकारी',
  'Naib Tahsildar': 'नायब तहसीलदार', 'Additional Tahsildar': 'अपर तहसीलदार', 'Tahsildar': 'तहसीलदार',
  'Sub-Divisional Officer (Revenue)': 'अनुविभागीय अधिकारी (राजस्व)', 'Additional District Magistrate': 'अपर जिला दंडाधिकारी',
  'Additional Collector': 'अपर कलेक्टर', 'Collector': 'कलेक्टर', 'Additional Commissioner': 'अपर आयुक्त', 'Commissioner': 'आयुक्त',
};
// courts that are addressed "Before the ..." rather than "In the Court of the ..."
const FORUM_HI = {
  'Motor Accident Claims Tribunal': 'मोटर दुर्घटना दावा अधिकरण', 'District Consumer Disputes Redressal Commission': 'जिला उपभोक्ता विवाद प्रतितोष आयोग',
  'Administrative Tribunal': 'केंद्रीय प्रशासनिक अधिकरण', 'Labour Court': 'श्रम न्यायालय', 'Rent Controller': 'किराया नियंत्रण प्राधिकारी',
  'Board of Revenue': 'राजस्व मंडल, छत्तीसगढ़',
};
const FORUM = /tribunal|commission(?!er)|rent controller|labour court|board of revenue/i;

export function judgeHi(judge) {
  if (!judge) return '';
  const key = Object.keys(JUDGE_HI).sort((a, b) => b.length - a.length).find((k) => judge.startsWith(k));
  if (!key) return judge;
  return `${JUDGE_HI[key]}${judge.slice(key.length).replace(/\bNo\.\s*/g, 'क्रमांक ')}`;
}
export const defaultJudge = (c) => { const m = JUDGE_BY_COURT.find(([re]) => re.test(c.court)); return m ? m[1](c) : ''; };

export function partyLabels(c) {
  const t = `${c.case_no} ${c.case_type}`;
  const table = [
    // revenue courts: "applicant / non-applicant"; in appeal the respondent is "उत्तरवादी"
    [/revenue appeal|appeal.*(cglrc|land revenue)/i, ['Appellant', 'Respondent'], ['अपीलार्थी', 'उत्तरवादी'], ['appeal', 'अपील']],
    [/revenue revision|revision.*(cglrc|land revenue)/i, ['Applicant', 'Non-applicant'], ['आवेदक', 'अनावेदक'], ['revision', 'पुनरीक्षण']],
    [/cglrc|land revenue|mutation|partition of holding|demarcation|restoration of possession|diversion/i, ['Applicant', 'Non-applicant'], ['आवेदक', 'अनावेदक'], ['case', 'प्रकरण']],
    [/^EP\b|execution/i, ['Decree-holder', 'Judgment-debtor'], ['डिक्रीधारी', 'निर्णीत ऋणी'], ['execution', 'निष्पादन प्रकरण']],
    [/appeal/i, ['Appellant', 'Respondent'], ['अपीलार्थी', 'प्रत्यर्थी'], ['appeal', 'अपील']],
    [/revision/i, ['Revisionist', 'Respondent'], ['पुनरीक्षणकर्ता', 'प्रत्यर्थी'], ['revision', 'पुनरीक्षण']],
    [/bail/i, ['Applicant', 'Respondent'], ['आवेदक', 'अनावेदक'], ['application', 'आवेदन']],
    [/negotiable instruments|^CC \d/i, ['Complainant', 'Accused'], ['परिवादी', 'अभियुक्त'], ['complaint', 'परिवाद']],
    [/consumer/i, ['Complainant', 'Opposite Party'], ['परिवादी', 'विरोधी पक्षकार'], ['complaint', 'परिवाद']],
    [/motor accident|^MACT/i, ['Claimant', 'Respondent'], ['दावेदार', 'अनावेदक'], ['claim petition', 'दावा याचिका']],
    [/industrial dispute/i, ['Workman', 'Employer'], ['कर्मकार', 'नियोजक'], ['reference', 'संदर्भ']],
    [/suit|^CS\b|^COMS\b/i, ['Plaintiff', 'Defendant'], ['वादी', 'प्रतिवादी'], ['suit', 'वाद']],
    [/./, ['Petitioner', 'Respondent'], ['याचिकाकर्ता', 'प्रत्यर्थी'], ['petition', 'याचिका']],
  ];
  const [, en, hi, kind] = table.find(([re]) => re.test(t));
  return { en: [c.pet_label || en[0], c.resp_label || en[1]], hi: [hi[0], hi[1]], kind: { en: kind[0], hi: kind[1] } };
}

const REL_HI = { 'S/o': 'पुत्र', 'D/o': 'पुत्री', 'W/o': 'पत्नी', 'H/o': 'पति' };
/** "Claire Whitmore, W/o Robert Whitmore, aged about 42 years, business, resident of ..." */
export function describe(name, p, lang) {
  if (!p || !Object.keys(p).length) return name;
  if (lang === 'hi') {
    return [name, p.relation && p.relative ? `${REL_HI[p.relation] || p.relation} ${p.relative}` : null, p.age ? `उम्र लगभग ${p.age} वर्ष` : null,
      p.occupation_hi || p.occupation ? `व्यवसाय ${p.occupation_hi || p.occupation}` : null, p.capacity_hi || p.capacity || null,
      p.address ? `निवासी ${p.address_hi || p.address}` : null].filter(Boolean).join(', ');
  }
  return [name, p.relation && p.relative ? `${p.relation} ${p.relative}` : null, p.age ? `aged about ${p.age} years` : null,
    p.occupation || null, p.capacity || null, p.address ? `resident of ${p.address}` : null].filter(Boolean).join(', ');
}

function heading(c, s, judge, judgeHindi, place, placeHi) {
  const up = (x) => String(x || '').toUpperCase();
  if (/supreme court/i.test(c.court)) {
    return { en: `IN THE SUPREME COURT OF INDIA\n${/\(C\)|civil/i.test(`${c.case_no} ${c.case_type}`) ? 'CIVIL APPELLATE JURISDICTION' : ''}`.trim(), hi: 'भारत का सर्वोच्च न्यायालय' };
  }
  if (/high court/i.test(c.court)) {
    return { en: `IN THE HIGH COURT OF ${up(s.state)} AT ${up(place)}`, hi: `माननीय उच्च न्यायालय ${s.state_hi}, ${placeHi}` };
  }
  if (FORUM.test(c.court)) {
    const hiName = Object.entries(FORUM_HI).find(([k]) => c.court.toLowerCase().includes(k.toLowerCase()))?.[1] || c.court;
    return { en: `BEFORE THE ${up(c.court)}, ${up(place)}`, hi: `समक्ष ${hiName}, ${placeHi}` };
  }
  return { en: `IN THE COURT OF THE ${up(judge || c.court)}, ${up(place)}`, hi: `न्यायालय श्रीमान ${judgeHindi || c.court}, ${placeHi}` };
}

/**
 * Everything the editor fills in for one case. freeDays(lawyerId, from, court) gives the advocate's
 * best free dates (from the Free dates logic), injected to avoid a circular import.
 */
export async function draftingContext(c, { freeDays }) {
  const s = await getSettings();
  const today = todayIST();
  const [[client]] = c.client_id ? await pool.query('SELECT id, name, phone, email, profile FROM users WHERE id = ?', [c.client_id]) : [[null]];
  const [[adv]] = await pool.query('SELECT id, name, profile FROM users WHERE id = ?', [c.lawyer_id]);
  const [[next]] = await pool.query(`SELECT hearing_date, hearing_time, purpose, court_hall FROM hearings WHERE case_id = ? AND status = 'scheduled'
    AND hearing_date >= ? ORDER BY hearing_date, hearing_time IS NULL, hearing_time LIMIT 1`, [c.id, today]);
  const [[away]] = next ? await pool.query(`SELECT a.kind, a.place, a.case_id, ca.case_no FROM away a LEFT JOIN cases ca ON ca.id = a.case_id
    WHERE a.user_id = ? AND ? BETWEEN a.from_date AND a.to_date AND (a.case_id IS NULL OR a.case_id <> ?) LIMIT 1`, [c.lawyer_id, next.hearing_date, c.id]) : [[null]];

  const [docs] = await pool.query(`SELECT seq, title, doc_date, pages, source, exhibit, folder FROM documents WHERE case_id = ? AND status = 'ready'
    ORDER BY seq IS NULL, seq, created_at`, [c.id]);
  const cp = parseJson(client?.profile);
  const ap = parseJson(adv?.profile);
  const judge = c.judge || defaultJudge(c);
  const judgeHindi = c.judge_hi || judgeHi(judge);
  const place = c.court_place || s.city;
  const placeHi = c.court_place_hi || s.city_hi || place;
  const labels = partyLabels(c);
  const ourSide = c.client_side === 'respondent' ? 1 : 0;
  const head = heading(c, s, judge, judgeHindi, place, placeHi);

  // cause title: saved description, else the client's profile for our side, else the bare name
  // a party that is the client's firm ("Lawson Logistics") is described "through" the client
  const ours = (party, lang) => (party.includes(client.name) ? describe(party, cp, lang)
    : `${party}, ${lang === 'hi' ? 'द्वारा' : 'through'} ${describe(client.name, cp, lang)}`);
  const petDesc = { en: c.pet_detail || (ourSide === 0 && client ? ours(c.petitioner, 'en') : c.petitioner),
    hi: c.pet_detail || (ourSide === 0 && client ? ours(c.petitioner, 'hi') : c.petitioner) };
  const respDesc = { en: c.resp_detail || (ourSide === 1 && client ? ours(c.respondent, 'en') : c.respondent),
    hi: c.resp_detail || (ourSide === 1 && client ? ours(c.respondent, 'hi') : c.respondent) };

  // the advocate's free dates after the next hearing, for "adjourn to ... preferably on ..."
  const after = next ? addDays(next.hearing_date, 1) : addDays(today, 1);
  const free = await freeDays(c.lawyer_id, after, c.court);

  const fmt = (d, lang) => (d ? fmtDate(d, lang, { day: 'numeric', month: 'long', year: 'numeric' }) : '');
  const awayText = away ? {
    en: `the counsel for the {{applicant_short}}, ${adv.name}, is out of station on that day${away.place ? ` (${away.place}${away.case_no ? `, in ${away.case_no}` : ''})` : ''} and is therefore unable to appear`,
    hi: `{{applicant_short}} के अधिवक्ता ${adv.name} उस दिन मुख्यालय से बाहर${away.place ? ` (${away.place})` : ''} रहेंगे, अतः उपस्थित होने में असमर्थ हैं`,
  } : null;

  return {
    case: { id: c.id, case_no: c.case_no, case_type: c.case_type, court: c.court, court_hall: c.court_hall, client_side: c.client_side,
      petitioner: c.petitioner, respondent: c.respondent, stage: c.stage, filed_on: c.filed_on || null },
    // proceedings begun before 1 July 2024 stay under the Evidence Act and the CrPC (BSA s. 170, BNSS s. 531)
    evidence_law: c.filed_on && String(c.filed_on).slice(0, 10) < '2024-07-01' ? 'iea' : 'bsa',
    heading: head,
    judge: { en: judge, hi: judgeHindi }, place: { en: place, hi: placeHi },
    labels, our_side: ourSide,
    parties: { pet: petDesc, resp: respDesc },
    client: client ? { id: client.id, name: client.name, phone: client.phone || '', profile: cp } : null,
    deponent: client ? { en: describe(client.name, cp, 'en'), hi: describe(client.name, cp, 'hi'), name: client.name } : null,
    advocate: { id: adv.id, name: adv.name, enrolment: ap.enrolment || '', chamber: s.chamber_address || '' },
    chamber: { name: s.chamber_name, address: s.chamber_address },
    next: next ? { date: next.hearing_date, time: next.hearing_time, purpose: next.purpose,
      text: { en: fmt(next.hearing_date, 'en'), hi: fmt(next.hearing_date, 'hi') },
      purpose_text: { en: label(PURPOSES, next.purpose, 'en').toLowerCase(), hi: label(PURPOSES, next.purpose, 'hi') } } : null,
    away_reason: awayText,
    free_dates: free.map((d) => ({ date: d, en: fmt(d, 'en'), hi: fmt(d, 'hi') })),
    property: c.property_hi ? { en: c.property || '', hi: c.property_hi } : (c.property || ''), suit_relief: c.relief || '',
    documents: docs.map((d) => ({ ...d, doc_date: d.doc_date ? String(d.doc_date).slice(0, 10) : null })),
    list_rule: c.client_side === 'respondent' ? 'o8' : 'o7',
    today: { date: today, en: fmt(today, 'en'), hi: fmt(today, 'hi') },
    sources: {
      heading: c.heading ? 'case' : 'court', judge: c.judge ? 'case' : 'court', parties: c.pet_detail || c.resp_detail ? 'case' : client && Object.keys(cp).length ? 'client' : 'case',
      next: next ? 'calendar' : null, deponent: client && Object.keys(cp).length ? 'client' : null, advocate: ap.enrolment ? 'advocate' : null,
    },
  };
}

/** Best free court days for an advocate from a date (free first, then light days in the same court); Sundays skipped. */
export async function bestFreeDays(lawyerId, from, court, n = 3) {
  const to = addDays(from, 41);
  const [hs] = await pool.query(`SELECT h.hearing_date, c.court FROM hearings h JOIN cases c ON c.id = h.case_id
    WHERE c.lawyer_id = ? AND c.status = 'active' AND h.status = 'scheduled' AND h.hearing_date BETWEEN ? AND ?`, [lawyerId, from, to]);
  const [aw] = await pool.query('SELECT from_date, to_date FROM away WHERE user_id = ? AND from_date <= ? AND to_date >= ?', [lawyerId, to, from]);
  const free = [], light = [];
  for (let d = from; d <= to && free.length < n; d = addDays(d, 1)) {
    if (weekday(d) === 0 || aw.some((a) => a.from_date <= d && a.to_date >= d)) continue;
    const list = hs.filter((h) => h.hearing_date === d);
    if (!list.length) free.push(d);
    else if (list.length <= 2 && list.every((h) => h.court === court)) light.push(d);
  }
  return [...free, ...light].slice(0, n).sort();
}
