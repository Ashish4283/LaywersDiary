/**
 * Demo data for The Lawyer's Diary. Everything here is FICTIONAL: every advocate,
 * clerk, client, party, opposing counsel and company name is invented. The people
 * have American names on purpose, so no one can mistake the demo for a real chamber
 * or a real case. Phone numbers start with 555, which no Indian mobile number does.
 *
 * Dates are relative to the day the data is loaded (and never on a Sunday), so the
 * demo always shows hearings today, on the next court day and in the weeks ahead.
 * The chamber head handles no cases: the juniors run them and the head oversees.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pool, ALL_TABLES } from './db.js';
import { todayIST, addDays, weekday, hashPassword, makePdf, fmtDate } from './util.js';
import { fy } from './billing.js';

export const DEMO_PASSWORD = 'demo1234';

const LAWYERS = [
  ['senior', 'Richard Coleman', 'Advocate · Head of chamber', 'richard.coleman', '#1e3a8a'],
  ['partner', 'Daniel Hayes', 'Advocate · Colleague', 'daniel.hayes', '#b45309'],
  ['junior', 'Ethan Parker', 'Junior Advocate', 'ethan.parker', '#0f766e'],
  ['junior', 'Jacob Morgan', 'Junior Advocate', 'jacob.morgan', '#7c3aed'],
  ['junior', 'Tyler Brooks', 'Junior Advocate', 'tyler.brooks', '#be123c'],
  ['junior', 'Megan Foster', 'Junior Advocate', 'megan.foster', '#0369a1'],
  ['junior', 'Emily Carter', 'Junior Advocate', 'emily.carter', '#15803d'],
  ['junior', 'Kevin Russell', 'Junior Advocate', 'kevin.russell', '#c2410c'],
  ['junior', 'Hannah Price', 'Junior Advocate', 'hannah.price', '#a21caf'],
  ['junior', 'Justin Reed', 'Junior Advocate', 'justin.reed', '#4d7c0f'],
  ['junior', 'Lauren Fisher', 'Junior Advocate', 'lauren.fisher', '#9f1239'],
  ['junior', 'Nathan Graham', 'Junior Advocate', 'nathan.graham', '#155e75'],
  ['clerk', 'Frank Doyle', 'Chamber clerk (Munshi)', 'frank.doyle', '#475569'],
  // not in the chamber: someone the chamber gives photo jobs to; no title, only a name and a mobile number to sign in with
  ['detective', 'Leon Hartley', null, null, '#6d28d9'],
];

// name, phone, language
const CLIENTS = [
  ['Claire Whitmore', '5550100001', 'en'], ['Harold Benson', '5550100002', 'en'], ['Marcus Bennett', '5550100003', 'en'],
  ['Susan Whitley', '5550100004', 'en'], ['Patricia Lane', '5550100005', 'en'], ['Karen Ellis', '5550100006', 'hi'],
  ['Walter Pruitt', '5550100007', 'hi'], ['Steven Marsh', '5550100008', 'en'], ['Michelle Adams', '5550100009', 'en'],
  ['Peter Lawson', '5550100010', 'en'], ['Gary Thompson', '5550100011', 'en'], ['Rebecca Lyons', '5550100012', 'en'],
  ['Victor Hale', '5550100013', 'en'], ['Dennis Porter', '5550100014', 'en'], ['Philip Grant', '5550100015', 'en'],
  ['Howard Fleming', '5550100016', 'en'], ['Eddie Ramirez', '5550100017', 'hi'], ['Maria Lopez', '5550100018', 'en'],
  ['Douglas Turner', '5550100019', 'hi'], ['Gloria Simmons', '5550100020', 'hi'], ['Ronald Keller', '5550100021', 'en'], ['Beverly Hayward', '5550100022', 'hi'],
];

const VC = (slug) => `https://example.com/vc/${slug}`;   // placeholder video-hearing links

/*
 * past: [daysAgo, purpose, status, outcome]   next: [courtDayOffset, purpose, time, vcSlug]
 * missed: [daysAgo, purpose] - a hearing that has passed with no outcome recorded
 */
const CASES = [
  { no: 'CS 245/2025', type: 'Civil Suit — Recovery of money', court: 'District & Sessions Court', hall: 'Court Room 3',
    pet: 'Claire Whitmore', resp: 'Maplestone Infra Developers Pvt Ltd', client: 'Claire Whitmore', side: 'petitioner',
    opp: 'Adv. S. Kaplan', lawyer: 'Emily Carter', stage: 'evidence', filed: 310,
    past: [[96, 'reply', 'held', 'Written statement filed by the defendant. Replication within 30 days.'],
      [61, 'issues', 'held', "Issues framed. Matter fixed for plaintiff's evidence."],
      [33, 'evidence', 'adjourned', 'Defendant sought time; adjourned with costs of Rs 1,000.'],
      [12, 'evidence', 'held', 'Examination-in-chief of PW-1 (plaintiff) recorded. Cross-examination deferred.']],
    next: [0, 'cross', '11:00'] },
  { no: 'CRA 112/2024', type: 'Criminal Appeal', court: 'District & Sessions Court', hall: 'Court Room 1',
    pet: 'Harold Benson', resp: 'State', client: 'Harold Benson', side: 'petitioner', opp: 'Public Prosecutor',
    lawyer: 'Ethan Parker', stage: 'arguments', filed: 420,
    past: [[70, 'arguments', 'adjourned', 'Presiding officer on leave.'], [28, 'arguments', 'held', 'Arguments heard in part on behalf of the appellant.']],
    next: [1, 'arguments', null] },
  { no: 'BA 1834/2026', type: 'Regular Bail Application', court: 'District & Sessions Court', hall: 'Court Room 5',
    pet: 'Marcus Bennett', resp: 'State', client: 'Marcus Bennett', side: 'petitioner', opp: 'Public Prosecutor',
    lawyer: 'Tyler Brooks', stage: 'admission', filed: 9,
    past: [[4, 'bail', 'held', 'Notice to the State. Investigating officer to file status report.']],
    next: [0, 'bail', '10:30'] },
  { no: 'WP(C) 8841/2025', type: 'Writ Petition (Civil)', court: 'High Court', hall: 'Court Hall 12',
    pet: 'Susan Whitley', resp: 'State Road Transport Corporation & Ors', client: 'Susan Whitley', side: 'petitioner',
    opp: 'Standing Counsel', lawyer: 'Daniel Hayes', stage: 'notice', filed: 95,
    past: [[60, 'admission', 'held', 'Admitted. Notice to the respondents, returnable in four weeks.'],
      [24, 'notice', 'adjourned', 'Respondents sought time to file counter affidavit.']],
    next: [1, 'reply', '10:30', 'high-court-hall-12'] },
  { no: 'SLP(C) 4512/2026', type: 'Special Leave Petition (Civil)', court: 'Supreme Court of India', hall: 'Court No. 5',
    pet: 'Patricia Lane', resp: 'Union of India & Ors', client: 'Patricia Lane', side: 'petitioner', opp: 'Additional Solicitor General',
    lawyer: 'Daniel Hayes', stage: 'admission', filed: 40, past: [],
    next: [6, 'admission', '10:30', 'supreme-court-5'] },
  { no: 'HMA 77/2025', type: 'Petition u/s 13 Hindu Marriage Act', court: 'Family Court', hall: 'Court Room 2',
    pet: 'Karen Ellis', resp: 'Mark Ellis', client: 'Karen Ellis', side: 'petitioner', opp: 'Adv. M. Donnelly',
    lawyer: 'Megan Foster', stage: 'pleadings', filed: 200,
    past: [[85, 'mediation', 'held', 'Referred to mediation centre.'], [40, 'mediation', 'held', 'Mediation unsuccessful; matter to proceed.']],
    next: [2, 'reply', null] },
  { no: 'MC 140/2025', type: 'Maintenance Petition', court: 'Family Court', hall: 'Court Room 2',
    pet: 'Karen Ellis', resp: 'Mark Ellis', client: 'Karen Ellis', side: 'petitioner', opp: 'Adv. M. Donnelly',
    lawyer: 'Megan Foster', stage: 'evidence', filed: 180,
    past: [[40, 'evidence', 'held', 'Affidavit of evidence of the petitioner tendered.']], next: [2, 'cross', null] },
  { no: 'MACT 77/2024', type: 'Motor Accident Claim', court: 'Motor Accident Claims Tribunal', hall: 'MACT-II',
    pet: 'Walter Pruitt', resp: 'Shieldcrest General Insurance Ltd & Ors', client: 'Walter Pruitt', side: 'petitioner',
    opp: 'Insurance panel counsel', lawyer: 'Jacob Morgan', stage: 'evidence', filed: 500,
    past: [[50, 'evidence', 'held', 'PW-2 (treating doctor) examined.'], [19, 'evidence', 'adjourned', 'Witness not present; summons re-issued.']],
    next: [3, 'evidence', null] },
  { no: 'CC 3104/2025', type: 'Complaint u/s 138 Negotiable Instruments Act', court: 'Judicial Magistrate First Class', hall: 'Court No. 4',
    pet: 'Steven Marsh', resp: 'Brightline Traders', client: 'Steven Marsh', side: 'petitioner', opp: 'Adv. P. Shaw',
    lawyer: 'Kevin Russell', stage: 'evidence', filed: 260,
    past: [[45, 'evidence', 'held', 'Complainant examined. Accused to cross-examine.']], next: [1, 'cross', null] },
  { no: 'CC/210/2025', type: 'Consumer Complaint', court: 'District Consumer Disputes Redressal Commission', hall: 'Bench 1',
    pet: 'Michelle Adams', resp: 'Voltwise Electronics Ltd', client: 'Michelle Adams', side: 'petitioner', opp: 'Adv. T. Gibson',
    lawyer: 'Hannah Price', stage: 'arguments', filed: 300,
    past: [[41, 'arguments', 'held', 'Written arguments of the complainant to be filed.']], missed: [2, 'arguments'], next: null },
  { no: 'ARB.P 56/2026', type: 'Arbitration Petition u/s 11', court: 'High Court', hall: 'Court Hall 7',
    pet: 'Peter Lawson (Lawson Logistics)', resp: 'Harborline Freight Pvt Ltd', client: 'Peter Lawson', side: 'petitioner',
    opp: 'Adv. N. Reyes', lawyer: 'Daniel Hayes', stage: 'notice', filed: 30,
    past: [[16, 'admission', 'held', 'Notice issued. Respondent to file reply.']], next: [8, 'reply', '14:00', 'high-court-hall-7'] },
  { no: 'EP 33/2025', type: 'Execution Petition', court: 'Civil Judge (Senior Division)', hall: 'Court Room 6',
    pet: 'Gary Thompson', resp: 'Gordon Wells', client: 'Gary Thompson', side: 'petitioner', opp: 'Adv. K. Palmer',
    lawyer: 'Justin Reed', stage: 'execution', filed: 150,
    past: [[30, 'compliance', 'held', 'Warrant of attachment issued; bailiff report awaited.']], next: [4, 'compliance', null] },
  { no: 'RC 98/2024', type: 'Eviction Petition (Rent Control)', court: 'Rent Controller', hall: 'Court Room 2',
    pet: 'Rebecca Lyons', resp: 'Todd Harris', client: 'Rebecca Lyons', side: 'petitioner', opp: 'Adv. J. Fletcher',
    lawyer: 'Lauren Fisher', stage: 'evidence', filed: 410,
    past: [[37, 'evidence', 'held', "Landlord's evidence closed. Tenant's evidence next."]], next: [5, 'evidence', null] },
  { no: 'CS 77/2023', type: 'Suit for Partition', court: 'Civil Judge (Senior Division)', hall: 'Court Room 6',
    pet: 'Victor Hale', resp: 'Raymond Hale & Ors', client: 'Victor Hale', side: 'petitioner', opp: 'Adv. A. Mercer',
    lawyer: 'Nathan Graham', stage: 'arguments', filed: 900,
    past: [[48, 'arguments', 'held', 'Arguments of the plaintiff concluded.'], [20, 'arguments', 'adjourned', "Defendants' counsel unwell."]],
    next: [9, 'arguments', null] },
  { no: 'CRR 401/2025', type: 'Criminal Revision', court: 'District & Sessions Court', hall: 'Court Room 1',
    pet: 'Dennis Porter', resp: 'State & Anr', client: 'Dennis Porter', side: 'petitioner', opp: 'Public Prosecutor',
    lawyer: 'Ethan Parker', stage: 'admission', filed: 60, past: [[25, 'admission', 'adjourned', 'Trial court record called for.']],
    next: [7, 'admission', null] },
  { no: 'ABA 905/2026', type: 'Anticipatory Bail Application', court: 'High Court', hall: 'Court Hall 15',
    pet: 'Philip Grant', resp: 'State', client: 'Philip Grant', side: 'petitioner', opp: 'Public Prosecutor',
    lawyer: 'Tyler Brooks', stage: 'admission', filed: 6, past: [], next: [0, 'bail', '14:30', 'high-court-hall-15'] },
  { no: 'COMS 18/2026', type: 'Commercial Suit', court: 'Commercial Court', hall: 'Court Room 1',
    pet: 'Lawson Logistics', resp: 'Bluefin Shipping LLP', client: 'Peter Lawson', side: 'petitioner', opp: 'Adv. R. Irwin',
    lawyer: 'Emily Carter', stage: 'pleadings', filed: 70, past: [[22, 'notice', 'held', 'Written statement filed. Replication permitted.']],
    next: [11, 'issues', null] },
  { no: 'OA 512/2025', type: 'Original Application (Service matter)', court: 'Administrative Tribunal', hall: 'Court 2',
    pet: 'Howard Fleming', resp: 'Union of India & Ors', client: 'Howard Fleming', side: 'petitioner', opp: 'Central Govt. Counsel',
    lawyer: 'Hannah Price', stage: 'arguments', filed: 330, past: [[34, 'final', 'adjourned', 'Matter not reached.']],
    next: [13, 'final', null] },
  { no: 'ID 64/2025', type: 'Industrial Dispute', court: 'Labour Court', hall: 'Court Room 1',
    pet: 'Eddie Ramirez', resp: 'Northfield Textiles Ltd', client: 'Eddie Ramirez', side: 'petitioner', opp: 'Adv. V. Sherman',
    lawyer: 'Lauren Fisher', stage: 'evidence', filed: 280, past: [[29, 'evidence', 'held', "Workman's evidence affidavit filed."]],
    missed: [1, 'cross'], next: null },
  { no: 'CS 412/2026', type: 'Suit for Permanent Injunction', court: 'Civil Judge (Junior Division)', hall: 'Court Room 9',
    pet: 'Claire Whitmore', resp: 'Greenview Housing Society', client: 'Claire Whitmore', side: 'petitioner', opp: 'Adv. L. Dalton',
    lawyer: 'Emily Carter', stage: 'admission', filed: 21, past: [[8, 'admission', 'held', 'Interim application heard; status quo till next date.']],
    next: [3, 'orders', null] },
  { no: 'CRL.MC 312/2026', type: 'Petition for Quashing of FIR', court: 'High Court', hall: 'Court Hall 9',
    pet: 'Marcus Bennett', resp: 'State & Anr', client: 'Marcus Bennett', side: 'petitioner', opp: 'Public Prosecutor',
    lawyer: 'Tyler Brooks', stage: 'notice', filed: 35, past: [[13, 'admission', 'held', 'Notice to the State and the complainant.']],
    next: [10, 'notice', '10:30', 'high-court-hall-9'] },
  { no: 'MACT 145/2025', type: 'Motor Accident Claim', court: 'Motor Accident Claims Tribunal', hall: 'MACT-II',
    pet: 'Maria Lopez', resp: 'Shieldcrest General Insurance Ltd & Ors', client: 'Maria Lopez', side: 'petitioner',
    opp: 'Insurance panel counsel', lawyer: 'Jacob Morgan', stage: 'arguments', filed: 380,
    past: [[44, 'evidence', 'held', 'Evidence closed.']], next: [1, 'arguments', null] },
  { no: 'CS 19/2022', type: 'Suit for Specific Performance', court: 'Civil Judge (Senior Division)', hall: 'Court Room 6',
    pet: 'Gary Thompson', resp: 'Gordon Wells', client: 'Gary Thompson', side: 'petitioner', opp: 'Adv. K. Palmer',
    lawyer: 'Justin Reed', stage: 'disposed', status: 'disposed', filed: 1300,
    past: [[160, 'judgment', 'held', 'Suit decreed in favour of the plaintiff. Execution filed separately (EP 33/2025).']], next: null },
  // revenue courts (Chhattisgarh Land Revenue Code, 1959)
  { no: '214/A-6/2026-27', type: 'Mutation on inheritance u/ss 109-110 CGLRC', court: 'Tahsildar', hall: 'Tahsil Court, Raipur',
    pet: 'Douglas Turner', resp: 'Linda Turner & Anr', client: 'Douglas Turner', side: 'petitioner', opp: 'In person',
    lawyer: 'Justin Reed', stage: 'notice', filed: 40,
    past: [[26, 'notice', 'held', 'Proclamation (ishtehar) ordered in the village under s. 110(3); patwari report called.']], next: [2, 'reply', null] },
  { no: '388/A-27/2026-27', type: 'Partition of holding u/s 178 CGLRC', court: 'Tahsildar', hall: 'Tahsil Court, Raipur',
    pet: 'Gloria Simmons', resp: 'Leonard Simmons & Ors', client: 'Gloria Simmons', side: 'petitioner', opp: 'Adv. B. Holloway',
    lawyer: 'Nathan Graham', stage: 'evidence', filed: 150,
    past: [[60, 'reply', 'held', 'Non-applicants filed reply; no question of title raised.'], [21, 'evidence', 'held', "Patwari's partition proposal (fard batwara) received; objections invited."]],
    next: [4, 'arguments', null] },
  { no: '91/A-70/2026-27', type: 'Restoration of possession u/s 250 CGLRC', court: 'Tahsildar', hall: 'Tahsil Court, Arang',
    pet: 'Beverly Hayward', resp: 'Curtis Mills', client: 'Beverly Hayward', side: 'petitioner', opp: 'Adv. G. Barlow',
    lawyer: 'Lauren Fisher', stage: 'evidence', filed: 75,
    past: [[52, 'notice', 'held', 'Interim order under s. 250(3) declined; spot inspection by the Revenue Inspector ordered.'], [18, 'evidence', 'held', 'Spot report filed. Applicant examined.']],
    next: [1, 'evidence', '11:30'] },
  { no: 'Appeal 57/2026-27', type: 'Revenue Appeal u/s 44 CGLRC (demarcation)', court: 'Sub-Divisional Officer (Revenue)', hall: 'SDO (Revenue) Court, Raipur',
    pet: 'Ronald Keller', resp: 'Harvey Mills', client: 'Ronald Keller', side: 'petitioner', opp: 'Adv. D. Whitaker',
    lawyer: 'Jacob Morgan', stage: 'arguments', filed: 95,
    past: [[47, 'admission', 'held', 'Appeal admitted; record of the Tahsildar called.'], [15, 'arguments', 'adjourned', 'Record not received from the Tahsil.']],
    next: [3, 'arguments', null] },
  { no: 'Appeal 12/2026-27', type: 'Revenue Appeal u/s 44 CGLRC (correction of land records)', court: 'Additional Collector II', hall: 'Court of the Additional Collector II, Raipur',
    pet: 'Peter Lawson (Lawson Logistics)', resp: 'State of Chhattisgarh & Anr', client: 'Peter Lawson', side: 'petitioner', opp: 'Government Advocate',
    lawyer: 'Kevin Russell', stage: 'admission', filed: 18, past: [[6, 'admission', 'held', 'Notice to the respondents. Stay application to be heard with the appeal.']],
    next: [5, 'reply', null] },
  { no: 'Second Appeal 118/2025-26', type: 'Second Appeal u/s 44(2) CGLRC (mutation)', court: 'Commissioner, Raipur Division', hall: "Commissioner's Court, Raipur",
    pet: 'Walter Pruitt', resp: 'Calvin Pruitt', client: 'Walter Pruitt', side: 'petitioner', opp: 'Adv. S. Rowe',
    lawyer: 'Jacob Morgan', stage: 'arguments', filed: 210,
    past: [[90, 'admission', 'held', 'Second appeal admitted.'], [35, 'arguments', 'held', 'Arguments of the appellant heard in part.']], next: [6, 'arguments', null] },
  { no: 'Revision 2211/2026', type: 'Revenue Revision u/s 50 CGLRC', court: 'Board of Revenue, Chhattisgarh', hall: 'Board of Revenue, Bilaspur — Bench 2',
    pet: 'Gary Thompson', resp: 'State of Chhattisgarh & Ors', client: 'Gary Thompson', side: 'petitioner', opp: 'Government Advocate',
    lawyer: 'Daniel Hayes', stage: 'notice', filed: 120, past: [[44, 'admission', 'held', 'Record called from the Collector, Raipur. Notice to the respondents.']],
    next: [12, 'reply', '10:30'] },
];

const DEADLINES = [
  ['COMS 18/2026', 'File replication', 3], ['CS 245/2025', 'Submit list of witnesses', 1],
  ['SLP(C) 4512/2026', 'File rejoinder (limitation)', 7], ['RC 98/2024', 'Deposit process fee', 0],
  ['CC/210/2025', 'File written arguments', -1], ['ARB.P 56/2026', 'Serve notice on respondent', 5],
  ['214/A-6/2026-27', 'File the family tree (vanshavali) and death certificate', 1],
];

/** n court days from today: 0 = today (Sunday -> Monday); later days skip Sundays. */
function courtDay(today, n) {
  let d = addDays(today, n);
  if (weekday(d) === 0) d = addDays(d, 1);
  return d;
}
const backDay = (today, n) => { let d = addDays(today, -n); if (weekday(d) === 0) d = addDays(d, -1); return d; };
const cnr = (i) => `DEMO${String(i + 1).padStart(2, '0')}${String(100000 + i * 731).slice(-6)}2026`.slice(0, 16);

/* ---------------------------------------------------------- drafting details --- */
// Who each client is in a cause title or an affidavit (all invented). A few are written out; the rest follow a pattern.
const PROFILES = {
  'Claire Whitmore': { relation: 'W/o', relative: 'Robert Whitmore', age: '42', occupation: 'business', occupation_hi: 'व्यापार',
    address: 'House No. 27, Maple Avenue, Avanti Vihar, Raipur (C.G.)', address_hi: 'मकान नं. 27, मेपल एवेन्यू, अवंति विहार, रायपुर (छ.ग.)' },
  'Peter Lawson': { relation: 'S/o', relative: 'James Lawson', age: '51', occupation: 'business', occupation_hi: 'व्यापार',
    capacity: 'proprietor of Lawson Logistics', capacity_hi: 'प्रोपराइटर, लॉसन लॉजिस्टिक्स', address: 'Office No. 12, Cedar Plaza, Pandri, Raipur (C.G.)' },
  'Karen Ellis': { relation: 'W/o', relative: 'Mark Ellis', age: '38', occupation: 'teacher', occupation_hi: 'शिक्षिका',
    address: 'Flat No. 304, Birch Residency, Shankar Nagar, Raipur (C.G.)', address_hi: 'फ्लैट नं. 304, बर्च रेसीडेंसी, शंकर नगर, रायपुर (छ.ग.)' },
  'Walter Pruitt': { relation: 'S/o', relative: 'George Pruitt', age: '63', occupation: 'retired', occupation_hi: 'सेवानिवृत्त',
    address: 'House No. 8, Pine Lane, Mowa, Raipur (C.G.)', address_hi: 'मकान नं. 8, पाइन लेन, मोवा, रायपुर (छ.ग.)' },
  'Douglas Turner': { relation: 'S/o', relative: 'Albert Turner', age: '46', occupation: 'agriculturist', occupation_hi: 'कृषक',
    address: 'Village Kachna, Tahsil Raipur, District Raipur (C.G.)', address_hi: 'ग्राम कचना, तहसील रायपुर, जिला रायपुर (छ.ग.)' },
  'Gloria Simmons': { relation: 'W/o', relative: 'Frank Simmons', age: '52', occupation: 'agriculturist', occupation_hi: 'कृषक',
    address: 'Village Saddu, Tahsil Raipur, District Raipur (C.G.)', address_hi: 'ग्राम सड्डू, तहसील रायपुर, जिला रायपुर (छ.ग.)' },
  'Beverly Hayward': { relation: 'W/o', relative: 'Thomas Hayward', age: '58', occupation: 'agriculturist', occupation_hi: 'कृषक',
    address: 'Village Rasni, Tahsil Arang, District Raipur (C.G.)', address_hi: 'ग्राम रसनी, तहसील आरंग, जिला रायपुर (छ.ग.)' },
};
const RELATIVES = ['Thomas', 'Henry', 'Arthur', 'Samuel', 'Edward', 'Raymond', 'Charles', 'Lewis'];
const STREETS = ['Oak Street', 'Elm Road', 'Willow Lane', 'Aspen Road', 'Spruce Avenue', 'Laurel Street'];
const AREAS = ['Telibandha', 'Devendra Nagar', 'Samta Colony', 'Tatibandh', 'Choubey Colony', 'Amlidih'];
const WOMEN = new Set(['Susan', 'Patricia', 'Michelle', 'Rebecca', 'Maria', 'Karen', 'Claire', 'Gloria', 'Beverly']);
function clientProfile(name, i) {
  if (PROFILES[name]) return PROFILES[name];
  const [first, last] = name.split(' ');
  return { relation: WOMEN.has(first) ? 'D/o' : 'S/o', relative: `${RELATIVES[i % RELATIVES.length]} ${last}`, age: String(31 + ((i * 7) % 34)),
    occupation: ['service', 'business', 'retired', 'agriculturist', 'engineer', 'teacher'][i % 6],
    address: `House No. ${11 + i * 3}, ${STREETS[i % STREETS.length]}, ${AREAS[i % AREAS.length]}, Raipur (C.G.)` };
}
// What drafts need from a case beyond the diary: presiding officer, place, how the other side is described, the property.
const CASE_DETAILS = {
  'CS 245/2025': { judge: 'Additional District Judge No. 3', relief: 'recovery of Rs 18,40,000 with interest',
    resp_detail: 'Maplestone Infra Developers Pvt Ltd, a company incorporated under the Companies Act, 2013, through its Managing Director, registered office at Plot No. 4, Jail Road, Raipur (C.G.)' },
  'CS 412/2026': { relief: 'permanent injunction',
    property: 'House No. 27, Maple Avenue, Avanti Vihar, Raipur, admeasuring 1,800 sq. ft., bounded on the North by House No. 26, on the South by a 30 ft. wide road, on the East by House No. 28 and on the West by the society park',
    resp_detail: 'Greenview Housing Society, a society registered under the Chhattisgarh Society Registrikaran Adhiniyam, 1973, through its Secretary, Greenview Enclave, Old Dhamtari Road, Raipur (C.G.)' },
  'COMS 18/2026': { relief: 'recovery of freight charges of Rs 42,75,000 with interest',
    resp_detail: 'Bluefin Shipping LLP, a limited liability partnership, through its Designated Partner, Unit 7, Harbour Point, Ballard Estate, Mumbai' },
  // revenue matters: the land, and the place in the court heading
  '214/A-6/2026-27': { property: 'Village Kachna, Patwari Halka No. 17, Tahsil Raipur, District Raipur — Khasra No. 412/3, area 0.405 hectare',
    property_hi: 'ग्राम कचना, प.ह.नं. 17, तहसील रायपुर, जिला रायपुर — खसरा क्रमांक 412/3, रकबा 0.405 हेक्टेयर',
    place: ['Tahsil Raipur, District Raipur (C.G.)', 'तहसील रायपुर, जिला रायपुर (छ.ग.)'] },
  '388/A-27/2026-27': { property: 'Village Saddu, Patwari Halka No. 9, Tahsil Raipur, District Raipur — Khasra Nos. 88 and 89, total area 1.214 hectare',
    property_hi: 'ग्राम सड्डू, प.ह.नं. 9, तहसील रायपुर, जिला रायपुर — खसरा क्रमांक 88 एवं 89, कुल रकबा 1.214 हेक्टेयर',
    place: ['Tahsil Raipur, District Raipur (C.G.)', 'तहसील रायपुर, जिला रायपुर (छ.ग.)'] },
  '91/A-70/2026-27': { property: 'Village Rasni, Patwari Halka No. 4, Tahsil Arang, District Raipur — Khasra No. 233, area 0.81 hectare',
    property_hi: 'ग्राम रसनी, प.ह.नं. 4, तहसील आरंग, जिला रायपुर — खसरा क्रमांक 233, रकबा 0.81 हेक्टेयर',
    place: ['Tahsil Arang, District Raipur (C.G.)', 'तहसील आरंग, जिला रायपुर (छ.ग.)'] },
  'Appeal 57/2026-27': { place: ['Raipur, District Raipur (C.G.)', 'रायपुर, जिला रायपुर (छ.ग.)'] },
  'Appeal 12/2026-27': { place: ['District Raipur (C.G.)', 'जिला रायपुर (छ.ग.)'] },
  'Second Appeal 118/2025-26': { place: ['Raipur Division, Raipur (C.G.)', 'रायपुर संभाग, रायपुर (छ.ग.)'] },
};
// the High Court of Chhattisgarh and the Board of Revenue sit at Bilaspur; the Central Administrative Tribunal's bench for the State is at Jabalpur
const placeFor = (court) => (/high court|board of revenue/i.test(court) ? ['Bilaspur', 'बिलासपुर'] : /administrative tribunal/i.test(court) ? ['Jabalpur', 'जबलपुर']
  : /supreme court/i.test(court) ? ['New Delhi', 'नई दिल्ली'] : [null, null]);

export async function isEmpty() {
  const [[{ n }]] = await pool.query('SELECT COUNT(*) n FROM users');
  return n === 0;
}

export async function seedDemo(uploadDir) {
  const today = todayIST();
  for (const t of ALL_TABLES) await pool.query(`DELETE FROM ${t}`);
  for (const t of ALL_TABLES) await pool.query(`ALTER TABLE ${t} AUTO_INCREMENT = 1`);
  fs.rmSync(uploadDir, { recursive: true, force: true });
  fs.mkdirSync(uploadDir, { recursive: true });

  const pw = hashPassword(DEMO_PASSWORD);
  const id = {};
  for (const [i, [role, name, title, mail, color]] of LAWYERS.entries()) {
    const phone = `55502${String(10001 + i).slice(-5)}`;
    // fictional enrolment numbers, for the signature block of drafts
    const profile = ['clerk', 'detective'].includes(role) ? {} : { enrolment: `CG/${1104 + i * 173}/${2001 + Math.min(i * 2, 22)}` };
    const [r] = await pool.query('INSERT INTO users (role, name, title, email, phone, password_hash, color, lang, prefs, profile) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [role, name, title, mail ? `${mail}@chamber.demo` : null, phone, mail ? pw : null, color, 'en', JSON.stringify({ email: true, push: true, whatsapp: true, sms: false }), JSON.stringify(profile)]);
    id[name] = r.insertId;
  }
  for (const [i, [name, phone, lang]] of CLIENTS.entries()) {
    const mail = `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@client.demo`;
    const [r] = await pool.query("INSERT INTO users (role, name, title, email, phone, lang, profile) VALUES ('client', ?, 'Client', ?, ?, ?, ?)",
      [name, mail, phone, lang, JSON.stringify(clientProfile(name, i))]);
    id[name] = r.insertId;
  }

  const caseId = {};
  for (const [i, c] of CASES.entries()) {
    const [r] = await pool.query(`INSERT INTO cases (case_no, cnr, case_type, court, court_hall, petitioner, respondent, client_id, client_side,
      opposing_counsel, lawyer_id, stage, status, filed_on) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [c.no, cnr(i), c.type, c.court, c.hall, c.pet, c.resp, id[c.client], c.side, c.opp, id[c.lawyer], c.stage, c.status || 'active', backDay(today, c.filed)]);
    caseId[c.no] = r.insertId;
    const det = CASE_DETAILS[c.no] || {};
    const [place, placeHi] = det.place || placeFor(c.court);
    await pool.query('UPDATE cases SET judge = ?, court_place = ?, court_place_hi = ?, relief = ?, property = ?, property_hi = ?, resp_detail = ? WHERE id = ?',
      [det.judge || null, place, placeHi, det.relief || null, det.property || null, det.property_hi || null, det.resp_detail || null, r.insertId]);
    for (const [ago, purpose, status, outcome] of c.past) {
      await pool.query('INSERT INTO hearings (case_id, hearing_date, purpose, court_hall, status, outcome, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [r.insertId, backDay(today, ago), purpose, c.hall, status, outcome, id[c.lawyer]]);
    }
    if (c.missed) {
      await pool.query("INSERT INTO hearings (case_id, hearing_date, purpose, court_hall, status) VALUES (?, ?, ?, ?, 'scheduled')",
        [r.insertId, backDay(today, c.missed[0]), c.missed[1], c.hall]);
    }
    if (c.next) {
      const [off, purpose, time, vc] = c.next;
      await pool.query("INSERT INTO hearings (case_id, hearing_date, hearing_time, purpose, court_hall, vc_link, status) VALUES (?, ?, ?, ?, ?, ?, 'scheduled')",
        [r.insertId, courtDay(today, off), time, purpose, c.hall, vc ? VC(vc) : null]);
    }
  }

  for (const [no, title, inDays] of DEADLINES) {
    await pool.query('INSERT INTO deadlines (case_id, title, due_date, created_by) VALUES (?, ?, ?, ?)',
      [caseId[no], title, addDays(today, inDays), id['Frank Doyle']]);
  }

  // sample documents (generated PDFs)
  const docs = [
    ['CS 245/2025', 'Vakalatnama', 1, null, ['# Vakalatnama', 'I, Claire Whitmore, appoint Adv. Emily Carter of the chamber of', 'Adv. Richard Coleman to appear on my behalf in CS 245/2025.', '', 'Signed and accepted.']],
    ['CS 245/2025', 'Plaint', 1, null, ['# Plaint - Suit for recovery of Rs 18,40,000', 'Claire Whitmore ... Plaintiff', 'versus', 'Maplestone Infra Developers Pvt Ltd ... Defendant', '', '1. The plaintiff paid an advance under an agreement to sell.', '2. The defendant failed to deliver possession or refund the amount.', '3. The plaintiff prays for a decree with interest at 12% p.a.']],
    ['CS 245/2025', 'Order sheet', 1, 'last', ['# Order sheet', 'Present: Counsel for both parties.', 'Examination-in-chief of PW-1 recorded.', 'Cross-examination deferred at the request of the defendant.', 'List for cross-examination of PW-1.']],
    ['CS 245/2025', 'Cross-examination plan (internal)', 0, null, ['# Internal note - not for client', 'Expected lines of cross by defendant:', '- payment receipts and bank trail', '- delay in filing the suit', 'Keep originals of receipts ready.']],
    ['BA 1834/2026', 'Bail application', 1, null, ['# Application for regular bail', 'Applicant: Marcus Bennett', 'The applicant has deep roots in society and undertakes to cooperate', 'with the investigation and to abide by all conditions.']],
    ['BA 1834/2026', 'FIR copy (internal)', 0, null, ['# Copy of FIR (demo)', 'Fictional contents for demonstration only.']],
    ['WP(C) 8841/2025', 'Writ petition', 1, null, ['# Writ petition under Article 226', 'Susan Whitley ... Petitioner', 'versus', 'State Road Transport Corporation & Ors ... Respondents', '', 'Prayer: quash the order of termination and reinstate the petitioner.']],
    ['HMA 77/2025', 'Mediation report', 0, null, ['# Mediation report', 'Parties attended two sessions. Settlement could not be reached.']],
  ];
  for (const [no, title, shared, hearing, lines] of docs) {
    const cid = caseId[no];
    let hid = null;
    if (hearing === 'last') {
      const [[h]] = await pool.query("SELECT id, hearing_date FROM hearings WHERE case_id = ? AND status <> 'scheduled' ORDER BY hearing_date DESC LIMIT 1", [cid]);
      hid = h?.id || null;
      if (h) lines.unshift(`Dated: ${fmtDate(h.hearing_date, 'en')}`);
    }
    const buf = makePdf(`${title} - ${no}`, lines);
    const stored = `${crypto.randomUUID()}.pdf`;
    fs.mkdirSync(path.join(uploadDir, String(cid)), { recursive: true });
    fs.writeFileSync(path.join(uploadDir, String(cid), stored), buf);
    await pool.query('INSERT INTO documents (case_id, hearing_id, title, file_name, stored, mime, size, shared, uploaded_by, sha256) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [cid, hid, title, `${title.replace(/[^\w ()-]/g, '')}.pdf`, stored, 'application/pdf', buf.length, shared, id[CASES.find((c) => c.no === no).lawyer],
        crypto.createHash('sha256').update(buf).digest('hex')]);
  }

  // one paper document scanned with the app (Pro 2): the agreement to sell, photographed in the chamber,
  // made into a searchable PDF with the capture record (built once on the live server; see tools/screens-r5.py)
  const sample = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), 'data', 'sample-scan.pdf');
  if (fs.existsSync(sample)) {
    const buf = fs.readFileSync(sample);
    const info = JSON.parse(fs.readFileSync(sample.replace(/\.pdf$/, '.json'), 'utf8'));
    const cid = caseId['CS 245/2025'];
    const stored = `${crypto.randomUUID()}.pdf`;
    fs.mkdirSync(path.join(uploadDir, String(cid)), { recursive: true });
    fs.writeFileSync(path.join(uploadDir, String(cid), stored), buf);
    const meta = { pages: [{ sha: info.sha, at: info.at || '2026-10-13T05:04:39.000Z', lat: info.lat ?? 21.23944, lng: info.lng ?? 81.65131, acc: 9 }], device: 'Pixel 8, Android 15, Chrome 138', lang: 'eng', by: 'Emily Carter' };
    await pool.query(`INSERT INTO documents (case_id, title, file_name, stored, mime, size, shared, uploaded_by, folder, doc_date, pages, source, sha256, meta, ocr, status)
      VALUES (?, ?, ?, ?, 'application/pdf', ?, 1, ?, 'evidence', '2024-03-05', 1, 'scan', ?, ?, ?, 'ready')`,
    [cid, 'Agreement to sell dated 5 March 2024', 'Agreement to sell dated 5 March 2024.pdf', stored, buf.length, id['Emily Carter'],
      crypto.createHash('sha256').update(buf).digest('hex'), JSON.stringify(meta), `--- page 1 ---
${info.text}`]);
  }

  // a conversation between a client and her advocate
  const msgs = [
    ['CS 245/2025', 'Claire Whitmore', 3, "Hello ma'am, should I bring the original sale agreement on the next date?"],
    ['CS 245/2025', 'Emily Carter', 3, 'Yes, please carry the original agreement and two photocopies. Be in Court Room 3 by 10:30.'],
    ['CS 245/2025', 'Claire Whitmore', 1, "Okay ma'am, I will be there on time."],
    ['BA 1834/2026', 'Tyler Brooks', 2, 'The status report has been called. Please keep the surety documents ready.'],
  ];
  for (const [no, who, ago, body] of msgs) {
    await pool.query('INSERT INTO messages (case_id, user_id, body, created_at) VALUES (?, ?, ?, NOW() - INTERVAL ? DAY)', [caseId[no], id[who], body, ago]);
  }

  // Accounts: the chamber's price list (invented demo rates, in paise), Claire's case account, and work for a client without a case
  const ITEMS = [
    ['fee', 'Consultation in chamber', 'चैंबर में परामर्श', 100000, 'per sitting'], ['fee', 'Case fee - civil suit (lump sum)', 'प्रकरण शुल्क - व्यवहार वाद (एकमुश्त)', 2500000, null],
    ['fee', 'Appearance per hearing', 'प्रति पेशी उपस्थिति', 150000, 'per hearing'], ['fee', 'Drafting a legal notice', 'कानूनी नोटिस का प्रारूपण', 300000, null],
    ['fee', 'Reply to a legal notice', 'कानूनी नोटिस का जवाब', 350000, null], ['fee', 'Written opinion', 'लिखित राय', 500000, null],
    ['service', 'Site visit and spot photographs', 'स्थल निरीक्षण और स्थल के फोटो', 250000, 'per visit'], ['service', 'Document retrieval (revenue / registry records)', 'दस्तावेज़ प्राप्ति (राजस्व / रजिस्ट्री अभिलेख)', 150000, 'per document'],
    ['service', 'Serving a notice by hand', 'नोटिस की दस्ती तामील', 50000, 'per notice'],
    ['expense', 'Registered post with AD', 'रजिस्टर्ड डाक (पावती सहित)', 6000, 'per letter'], ['expense', 'Speed post', 'स्पीड पोस्ट', 4500, 'per letter'],
    ['expense', 'Court fee stamps', 'न्याय शुल्क स्टाम्प', 0, 'as paid'], ['expense', 'Certified copies (copy charges)', 'प्रमाणित प्रतिलिपि (प्रति शुल्क)', 0, 'as paid'],
    ['expense', 'Photocopies', 'फोटोकॉपी', 200, 'per page'], ['expense', 'Notarisation', 'नोटरी', 20000, null],
    ['platform', 'Platform charge', 'प्लेटफ़ॉर्म शुल्क', 10000, 'per month'],
  ];
  for (const [i, [kind, name, nameHi, rate, unit]] of ITEMS.entries()) {
    const auto = { 'Appearance per hearing': 'hearing', 'Drafting a legal notice': 'draft', 'Site visit and spot photographs': 'spot' }[name] || null;
    await pool.query('INSERT INTO bill_items (kind, name, name_hi, rate, unit, sort, auto) VALUES (?, ?, ?, ?, ?, ?, ?)', [kind, name, nameHi, rate, unit, i, auto]);
  }
  const y = fy(today);
  const bl = (where, kind, description, qty, rate, ago, extra = {}) => pool.query(`INSERT INTO bill_lines (case_id, matter_id, kind, description, qty, rate, amount, included,
    on_date, method, reference, receipt_no, invoice_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  [where.case || null, where.matter || null, kind, description, qty, rate, Math.round(qty * rate), extra.included ? 1 : 0, addDays(today, -ago),
    extra.method || null, extra.ref || null, extra.receipt || null, extra.invoice || null, id['Frank Doyle']]);
  const cA = { case: caseId['CS 412/2026'] };
  const [inv1] = await pool.query("INSERT INTO invoices (no, client_id, case_id, issued_on, total, created_by) VALUES (?, ?, ?, ?, ?, ?)",
    [`INV/${y}/0001`, id['Claire Whitmore'], cA.case, addDays(today, -40), 2500000 + 150000, id['Frank Doyle']]);
  await bl(cA, 'fee', 'Case fee - civil suit (lump sum)', 1, 2500000, 45, { invoice: inv1.insertId });
  await bl(cA, 'fee', 'Appearance on the first hearing', 1, 150000, 41, { invoice: inv1.insertId });
  await bl(cA, 'expense', 'Registered post with AD - notice to the Society (2 letters)', 2, 6000, 44, { included: true, invoice: inv1.insertId });
  await bl(cA, 'payment', 'Advance towards the case fee', 1, 1500000, 39, { method: 'upi', ref: 'UPI 6021 4433 1290', receipt: `RCT/${y}/0001` });
  await bl(cA, 'expense', 'Court fee stamps on the application for status quo', 1, 125000, 30);
  await bl(cA, 'fee', 'Appearance on the hearing for status quo', 1, 150000, 21);
  await bl(cA, 'service', 'Site visit and spot photographs of the eastern wall', 1, 250000, 2);
  // the chamber's own UPI ID (a demo one), and what it paid others for work on Claire's case
  for (const [k, v] of [['upi_id', 'colemanchamber@okdemo'], ['upi_name', 'Coleman & Associates']]) await pool.query('INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [k, v]);
  await pool.query("INSERT INTO payouts (payee_id, payee_name, case_id, description, amount, on_date, method, created_by) VALUES (?, 'Leon Hartley', ?, ?, 120000, ?, 'upi', ?)",
    [id['Leon Hartley'], cA.case, 'Spot photographs of the eastern wall (field work and travel)', addDays(today, -2), id['Frank Doyle']]);
  // Harold Benson has no case here: the chamber fetched a certified copy of the revenue record for him
  const [mt] = await pool.query("INSERT INTO matters (client_id, service, title, created_by, created_at) VALUES (?, 'retrieval', ?, ?, NOW() - INTERVAL 12 DAY)",
    [id['Harold Benson'], 'Certified copy of the B-1 and khasra, Tahsil office Raipur', id['Frank Doyle']]);
  const cB = { matter: mt.insertId };
  await bl(cB, 'service', 'Document retrieval: B-1 and khasra from the Tahsil office', 1, 150000, 12);
  await bl(cB, 'expense', 'Copy charges paid at the Tahsil copying section', 1, 12000, 9);
  await bl(cB, 'payment', 'Paid in full', 1, 162000, 8, { method: 'cash', receipt: `RCT/${y}/0002` });

  // Detective: Emily has asked Leon Hartley (not in the chamber; only a name and a mobile number) to photograph the new wall at Claire Whitmore's house
  const due = courtDay(today, 2);
  const brief = 'Photograph the new wall along the eastern boundary: first a wide view showing house number 27, then the full length of the wall from both ends, '
    + 'then close-ups where it meets the boundary stone. Note its height and who is present.';
  const [spot] = await pool.query(`INSERT INTO spot_sets (case_id, title, address, purpose, subject_lat, subject_lng, subject_acc, subject_how, created_by,
      assigned_to, assigned_by, assigned_at, brief, due_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'typed', ?, ?, ?, NOW() - INTERVAL 1 DAY, ?, ?, NOW() - INTERVAL 1 DAY)`,
  [caseId['CS 412/2026'], 'House No. 27, Maple Avenue - eastern wall', 'House No. 27, Maple Avenue, Avanti Vihar, Raipur (C.G.)',
    'To show the wall built along the eastern boundary after the status quo order', 21.22961, 81.67402, null, id['Emily Carter'], id['Leon Hartley'], id['Emily Carter'], brief, due]);
  await pool.query("INSERT INTO notifications (user_id, kind, title, body, link, created_at) VALUES (?, 'assigned', ?, ?, ?, NOW() - INTERVAL 1 DAY)",
    [id['Leon Hartley'], 'Spot photographs to take: House No. 27, Maple Avenue - eastern wall', `Assigned by Emily Carter · by ${due}`, `#/detective/${spot.insertId}`]);

  await seedOutsource();
  await seedHistory();

  await pool.query('INSERT INTO handovers (case_id, from_id, to_id, by_id, note, created_at) VALUES (?, ?, ?, ?, ?, NOW() - INTERVAL 20 DAY)',
    [caseId['WP(C) 8841/2025'], id['Ethan Parker'], id['Daniel Hayes'], id['Richard Coleman'], 'Senior counsel to appear at the notice stage; Ethan to assist with the paper book.']);

  // Outstation and leave days. Daniel travels to Delhi for Patricia Lane's SLP (no clash). Emily spends a day out of
  // town on Claire Whitmore's site inspection, which is also COMS 18/2026's date: that hearing needs a proxy.
  const AWAY = [
    ['Daniel Hayes', 5, 6, 'outstation', 'Supreme Court of India, New Delhi', 'SLP(C) 4512/2026', 'Travel the day before; conference with the Advocate-on-Record.'],
    ['Emily Carter', 11, 11, 'outstation', 'Local commission at the suit property (out of town)', 'CS 412/2026', 'Whole day at the site with the client and the local commissioner.'],
    ['Megan Foster', 9, 10, 'leave', null, null, 'Family function'],
  ];
  for (const [who, from, to, kind, where, no, note] of AWAY) {
    await pool.query('INSERT INTO away (user_id, from_date, to_date, kind, place, case_id, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW() - INTERVAL 1 DAY)',
      [id[who], courtDay(today, from), courtDay(today, to), kind, where, no ? caseId[no] : null, note, id[who]]);
  }

  // a little recent activity, so the dashboard shows the chamber at work (oldest first)
  const ACTIVITY = [
    ['Emily Carter', 'hearing.outcome', 'CS 245/2025', 12 * 24 - 6, `${backDay(today, 12)}: held`],
    ['Frank Doyle', 'deadline.add', 'CC/210/2025', 50, 'File written arguments'],
    ['Tyler Brooks', 'doc.upload', 'BA 1834/2026', 30, 'Bail application'],
    ['Daniel Hayes', 'away.add', 'SLP(C) 4512/2026', 26, `Daniel Hayes: ${courtDay(today, 5)} → ${courtDay(today, 6)}`],
    ['Emily Carter', 'away.add', 'CS 412/2026', 20, `Emily Carter: ${courtDay(today, 11)}`],
    ['Emily Carter', 'doc.share', 'CS 245/2025', 6, 'Order sheet'],
  ];
  for (const [who, action, no, hoursAgo, target] of ACTIVITY.sort((a, b) => b[3] - a[3])) {
    await pool.query('INSERT INTO audit (user_id, action, target, case_id, created_at) VALUES (?, ?, ?, ?, NOW() - INTERVAL ? HOUR)',
      [id[who], action, target, caseId[no], hoursAgo]);
  }

  // clients who already accepted the privacy notice (Claire Whitmore has not: the demo shows her the consent screen)
  for (const [name, purposes] of [['Walter Pruitt', { docs: true, whatsapp: true, sms: true }], ['Michelle Adams', { docs: true, email: true, push: true }],
    ['Marcus Bennett', { docs: true, sms: true, whatsapp: true }], ['Susan Whitley', { docs: true, email: true }], ['Karen Ellis', { docs: true, whatsapp: true }]]) {
    await pool.query('INSERT INTO consents (user_id, version, purposes) VALUES (?, ?, ?)', [id[name], CONSENT_VERSION, JSON.stringify(purposes)]);
  }
  for (const [name, score, comment] of [['Michelle Adams', 5, 'Very easy to see my next date.'], ['Walter Pruitt', 4, 'हिंदी में संदेश मिलना अच्छा लगा।'], ['Susan Whitley', 5, 'The video link reminder was helpful.']]) {
    await pool.query('INSERT INTO feedback (user_id, score, comment) VALUES (?, ?, ?)', [id[name], score, comment]);
  }
  // the chamber, and the plan it is on (the demo shows the paid plan; the head of chamber can switch to the free E-Diary)
  for (const [k, v] of Object.entries({ plan: 'pro3', chamber_name: 'Coleman & Associates', chamber_address: 'Chamber No. 14, District Court Complex, Raipur (C.G.)',
    city: 'Raipur', city_hi: 'रायपुर', state: 'Chhattisgarh', state_hi: 'छत्तीसगढ़' })) {
    await pool.query('INSERT INTO settings (k, v) VALUES (?, ?)', [k, v]);
  }

  // two saved drafts: Emily's adjournment for the day she is out of town, and a Hindi injunction application
  const DRAFTS = [
    ['COMS 18/2026', 'adjournment', null, 'en', 'Application for adjournment — COMS 18/2026', { earlier: '0', costs: 'yes' }, 30],
    ['CS 412/2026', 'injunction', 'o-39-r-1', 'hi', 'अस्थायी निषेधाज्ञा हेतु आवेदन पत्र — CS 412/2026', {
      threat: 'दिनांक 05.10.2026 को प्रतिवादी सोसाइटी के पदाधिकारियों ने वादग्रस्त मकान की पश्चिमी दीवार से लगी भूमि पर खुदाई प्रारंभ की तथा वहाँ चारदीवारी बनाकर वादी का रास्ता बंद करने की धमकी दे रहे हैं',
      right: 'स्वामी एवं शांतिपूर्ण आधिपत्यधारी', ex_parte: 'yes' }, 50],
    ['214/A-6/2026-27', 'mutation', 'cglrc:s-110', 'hi', 'नामांतरण हेतु आवेदन पत्र — 214/अ-6/2026-27', {
      from_whom: 'अल्बर्ट टर्नर, पुत्र जॉर्ज टर्नर', how: 'inheritance', death_date: backDay(today, 160),
      heirs: '(1) आवेदक डगलस टर्नर, पुत्र — 1/3; (2) लिंडा टर्नर, पुत्री — 1/3; (3) रूथ टर्नर, विधवा — 1/3', share: 'उक्त भूमि में 1/3 अंश', reported: 'tahsildar' }, 70, 'Justin Reed'],
  ];
  for (const [no, template, provision, lang, title, fields, hoursAgo, author = 'Emily Carter'] of DRAFTS) {
    await pool.query(`INSERT INTO drafts (case_id, template, provision, lang, title, fields, created_by, updated_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW() - INTERVAL ? HOUR, NOW() - INTERVAL ? HOUR)`,
    [caseId[no], template, provision, lang, title, JSON.stringify(fields), id[author], id[author], hoursAgo, hoursAgo]);
  }
  return { users: LAWYERS.length + CLIENTS.length, cases: CASES.length };
}

export const CONSENT_VERSION = 'v1-draft-2026-10';

/** One-click demo sign-ins. */
export const DEMO_LOGINS = {
  senior: 'Richard Coleman', partner: 'Daniel Hayes', junior: 'Emily Carter', clerk: 'Frank Doyle', client: 'Claire Whitmore', detective: 'Leon Hartley',
};

/**
 * Outsource in Accounts: fees, costs and payouts for the professionals' jobs, and a charge on to the client.
 * Leon Hartley's photo job (part paid), a certified copy he applied for on his own (not paid yet), and a certified copy
 * for Claire Whitmore's case (paid and charged to her account). Looks people and cases up by name, so it also runs on
 * an existing demo without a reset; it does nothing if its copy applications are already there.
 */
/**
 * The chamber's last year of disposed cases, with how each ended, so the dashboard has a history to show.
 * Fictional names. Idempotent: does nothing once its first case number exists. Runs on an existing demo without a reset.
 */
export async function seedHistory() {
  const [[done]] = await pool.query("SELECT id FROM cases WHERE case_no = 'CS 118/2025'");
  if (done) return false;
  const [people] = await pool.query("SELECT id, name FROM users WHERE name IN ('Richard Coleman', 'Daniel Hayes', 'Emily Carter', 'Justin Reed')");
  const who = (n) => (people.find((p) => p.name === n) || people[0] || {}).id;
  if (!people.length) return false;
  const today = new Date(); const ago = (days) => new Date(today.getTime() - days * 864e5).toISOString().slice(0, 10);
  // case no, type, court, petitioner, respondent, advocate, filed days ago, disposed days ago, result
  const H = [
    ['CS 118/2025', 'Suit for Recovery of Money', 'Civil Judge (Senior Division)', 'Marcus Bell', 'Harbor Traders', 'Daniel Hayes', 420, 300, 'won'],
    ['MJC 42/2025', 'Execution Petition', 'Civil Judge (Junior Division)', 'Olivia Grant', 'Peter Shaw', 'Emily Carter', 380, 250, 'settled'],
    ['CRA 77/2025', 'Criminal Appeal', 'District & Sessions Court', 'State', 'Ryan Foster', 'Richard Coleman', 360, 210, 'won'],
    ['RA 19/2025', 'Revenue Appeal (CGLRC)', 'Sub-Divisional Officer (Revenue)', 'Helen Brooks', 'Nathan Cole', 'Justin Reed', 300, 180, 'lost'],
    ['CS 205/2025', 'Suit for Permanent Injunction', 'Civil Judge (Junior Division)', 'Grace Turner', 'Ivy Lane Society', 'Emily Carter', 280, 150, 'won'],
    ['HMA 31/2025', 'Petition under s.13 Hindu Marriage Act', 'Family Court', 'Laura Mills', 'Adam Mills', 'Daniel Hayes', 260, 120, 'settled'],
    ['MACT 58/2025', 'Motor Accident Claim', 'Motor Accident Claims Tribunal', 'Kevin Price', 'Union Insurance Co.', 'Richard Coleman', 400, 95, 'won'],
    ['CC 144/2025', 'Complaint under s.138 NI Act', 'Judicial Magistrate First Class', 'Sara Webb', 'Tom Hale', 'Justin Reed', 230, 70, 'withdrawn'],
    ['RCS 66/2025', 'Mutation (CGLRC)', 'Tahsildar', 'Brian Ward', 'Recorded holder', 'Justin Reed', 200, 45, 'won'],
    ['CS 311/2025', 'Suit for Specific Performance', 'Civil Judge (Senior Division)', 'Diane Ross', 'Carl Nash', 'Daniel Hayes', 330, 25, 'lost'],
  ];
  for (const [no, type, court, pet, resp, adv, filed, disp, result] of H) {
    await pool.query(`INSERT INTO cases (case_no, case_type, court, petitioner, respondent, lawyer_id, stage, status, filed_on, disposed_on, result, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'disposed', 'disposed', ?, ?, ?, ?)`, [no, type, court, pet, resp, who(adv), ago(filed), ago(disp), result, `${ago(filed)} 10:00:00`]);
  }
  // the one disposed case in the main demo set: record how it ended
  await pool.query("UPDATE cases SET result = 'won', disposed_on = COALESCE(disposed_on, ?) WHERE status = 'disposed' AND result IS NULL AND case_no NOT IN (?)", [ago(60), H.map((h) => h[0])]);
  return true;
}

export async function seedOutsource() {
  const [[leon]] = await pool.query("SELECT id FROM users WHERE name = 'Leon Hartley'");
  const [[emily]] = await pool.query("SELECT id FROM users WHERE name = 'Emily Carter'");
  const [[frank]] = await pool.query("SELECT id FROM users WHERE name = 'Frank Doyle'");
  const [[cs]] = await pool.query("SELECT id FROM cases WHERE case_no = 'CS 412/2026'");
  const [[spot]] = await pool.query("SELECT id FROM spot_sets WHERE title = 'House No. 27, Maple Avenue - eastern wall' ORDER BY id LIMIT 1");
  if (!leon || !emily || !frank || !cs) return false;
  const [[done]] = await pool.query("SELECT id FROM copy_requests WHERE title = 'B-1, khasra and naksha: Village Tekari'");
  if (done) return false;
  if (spot) {
    await pool.query('UPDATE spot_sets SET fee = 150000, costs = 30000, payee_id = ? WHERE id = ?', [leon.id, spot.id]);
    await pool.query("UPDATE payouts SET job = ? WHERE payee_name = 'Leon Hartley' AND description LIKE 'Spot photographs of the eastern wall%' AND job IS NULL", [`spot:${spot.id}`]);
  }
  const lines = (office, place) => ['श्रीमान प्रभारी अधिकारी/नाजिर, प्रतिलिपि शाखा,', office, place];
  const data = (rows, office, place) => JSON.stringify({ urgent: true, lines: lines(office, place), date_label: 'निर्णय तिथि (Decision Date)', place: 'रायपुर',
    date: '', mobile: '555-0142', applicant: '', per_page: 1, rows });
  // Leon, on his own (independent): the revenue record for a land enquiry
  const [a] = await pool.query(`INSERT INTO copy_requests (user_id, office_key, title, data, fee, costs, payee_id, created_at)
    VALUES (?, NULL, 'B-1, khasra and naksha: Village Tekari', ?, 40000, 8500, ?, NOW() - INTERVAL 3 DAY)`,
  [leon.id, data([{ case_no: 'प.ह.नं. 17, खसरा 412/3', date: '', court: 'श्रीमान तहसीलदार महोदय रायपुर', parties: 'ग्राम टेकारी',
    wanted: 'खसरा, बी-1 एवं नक्शा की प्रमाणित प्रतिलिपि', purpose: 'जानकारी हेतु' }], 'श्रीमान तहसीलदार कार्यालय, रायपुर', 'जिला रायपुर, छत्तीसगढ़, भारत'), leon.id]);
  // Emily, for Claire Whitmore's suit: the order sheet, fetched by Leon, paid in full and charged to Claire
  const [b] = await pool.query(`INSERT INTO copy_requests (user_id, case_id, office_key, title, data, fee, costs, payee_id, created_at)
    VALUES (?, ?, NULL, 'Order sheet of CS 412/2026', ?, 50000, 6000, ?, NOW() - INTERVAL 6 DAY)`,
  [emily.id, cs.id, data([{ case_no: 'CS 412/2026', date: '', court: 'न्यायालय व्यवहार न्यायाधीश कनिष्ठ खंड, रायपुर', parties: 'Claire Whitmore विरुद्ध Greenview Housing Society',
    wanted: 'आदेश पत्रिका (ऑर्डर शीट) की प्रमाणित प्रतिलिपि', purpose: 'न्यायालयीन कार्यवाही हेतु' }], 'न्यायालय व्यवहार न्यायाधीश कनिष्ठ खंड, जिला न्यायालय रायपुर', 'जिला रायपुर, छत्तीसगढ़, भारत'), leon.id]);
  await pool.query(`INSERT INTO payouts (payee_id, payee_name, case_id, description, amount, on_date, method, job, created_by)
    VALUES (?, 'Leon Hartley', ?, 'Certified copies: Order sheet of CS 412/2026', 56000, CURDATE() - INTERVAL 4 DAY, 'upi', ?, ?)`, [leon.id, cs.id, `copy:${b.insertId}`, frank.id]);
  await pool.query(`INSERT INTO bill_lines (case_id, kind, description, qty, rate, amount, on_date, job, created_by)
    VALUES (?, 'expense', 'Certified copies (outsourced): Order sheet of CS 412/2026', 1, 56000, 56000, CURDATE() - INTERVAL 4 DAY, ?, ?)`, [cs.id, `copy:${b.insertId}`, frank.id]);
  // other outsourced services (server/services.js): an RTI waiting for its reply, a registry search with Leon, a handwriting expert
  const svc = (kind, title, caseId, details, extra = {}) => pool.query(`INSERT INTO service_jobs (kind, title, case_id, details, brief, ref_no, status, due_date, assigned_to, assigned_by, fee, costs, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW() - INTERVAL 5 DAY)`, [kind, title, caseId, JSON.stringify(details), extra.brief || null, extra.ref || null,
    extra.status || 'open', extra.due || null, extra.to || null, extra.to ? emily.id : null, extra.fee || null, extra.costs || null, emily.id]);
  await svc('rti', 'Sanctioned layout plan of Greenview Housing Society', cs.id, { authority: 'Municipal Corporation, Raipur (PIO, Town Planning)',
    info: 'Certified copy of the sanctioned layout plan and completion certificate of Greenview Housing Society', filed_on: addDays(todayIST(), -12), mode: 'online', fee: 'Rs 10' },
  { status: 'waiting', ref: 'RMC/R/2026/01842', due: addDays(todayIST(), 18) });
  await svc('registry_search', 'Title search: plot 27, Maple Avenue (30 years)', cs.id, { office: 'Sub-Registrar, Raipur', property: 'Plot 27, Maple Avenue, Ward 14', parties: 'Greenview Housing Society; Claire Whitmore', years: '1996-2026' },
  { status: 'in_progress', to: leon.id, due: addDays(todayIST(), 4), brief: 'Search the index registers and bring the deed numbers; certified copies only of the sale deeds.', fee: 250000, costs: 60000 });
  await svc('handwriting', 'Signature on the 2019 allotment letter', cs.id, { expert: 'Dr. R. Menon, document examiner', disputed: 'Allotment letter dated 14.03.2019 (original in court)',
    admitted: 'Six admitted signatures of the secretary from society records' }, { status: 'open', due: addDays(todayIST(), 20), fee: 1500000 });
  return Boolean(a.insertId);
}
