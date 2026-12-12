/**
 * Courts and offices for the certified copy application (प्रमाणित प्रतिलिपि आवेदनपत्र).
 * Each office gives the three lines the application is addressed to, and the name that goes in the table's
 * "court" column. Built in for Rajnandgaon district (Dongargarh, Rajnandgaon) and the High Court at Bilaspur;
 * a chamber adds its own offices (table copy_offices) and every user can star favourites (copy_favs).
 * Addresses are the office, town, district, state and PIN, as written on the applications filed there.
 */
const COPY_BRANCH = 'श्रीमान प्रभारी अधिकारी/नाजिर, प्रतिलिपि शाखा,';
const COURT_COPY = 'श्रीमान प्रभारी अधिकारी, प्रतिलिपि विभाग,';

const PLACES = {
  dongargarh: { en: 'Dongargarh', hi: 'डोंगरगढ़', district: 'जिला राजनांदगांव, छत्तीसगढ़, भारत, 491445' },
  rajnandgaon: { en: 'Rajnandgaon', hi: 'राजनांदगांव', district: 'जिला राजनांदगांव, छत्तीसगढ़, भारत, 491441' },
};

// [key, group, English label, office line (Hindi), name in the "court" column (Hindi), first line]
const KINDS = [
  ['tahsil', 'revenue', 'Tahsildar', (p) => `श्रीमान तहसीलदार कार्यालय, ${p.hi}`, (p) => `श्रीमान तहसीलदार महोदय ${p.hi}`, COPY_BRANCH],
  ['naib_tahsil', 'revenue', 'Naib Tahsildar', (p) => `श्रीमान नायब तहसीलदार न्यायालय, तहसील कार्यालय ${p.hi}`, (p) => `श्रीमान नायब तहसीलदार महोदय ${p.hi}`, COPY_BRANCH],
  ['sdm', 'revenue', 'SDM (Sub-Divisional Officer, Revenue)', (p) => `श्रीमान अनुविभागीय अधिकारी (S.D.M.), उप-कलेक्टर कार्यालय ${p.hi}`,
    (p) => `श्रीमान अनुविभागीय अधिकारी (S.D.M.), उप-कलेक्टर कार्यालय ${p.hi}`, COPY_BRANCH],
  ['civil_jr', 'civil', 'Civil Judge (Junior Division)', (p) => `न्यायालय व्यवहार न्यायाधीश कनिष्ठ खंड, व्यवहार न्यायालय ${p.hi}`,
    (p) => `न्यायालय व्यवहार न्यायाधीश कनिष्ठ खंड, ${p.hi}`, COURT_COPY],
  ['jmfc', 'criminal', 'JMFC (Judicial Magistrate First Class)', (p) => `न्यायालय न्यायिक मजिस्ट्रेट प्रथम श्रेणी, व्यवहार न्यायालय ${p.hi}`,
    (p) => `न्यायालय न्यायिक मजिस्ट्रेट प्रथम श्रेणी, ${p.hi}`, COURT_COPY],
];
// district headquarters only
const HQ_KINDS = [
  ['collector', 'revenue', 'Collector', () => 'श्रीमान कलेक्टर कार्यालय, राजनांदगांव', () => 'श्रीमान कलेक्टर महोदय, राजनांदगांव', COPY_BRANCH],
  ['addl_collector', 'revenue', 'Additional Collector', () => 'श्रीमान अपर कलेक्टर न्यायालय, कलेक्टर कार्यालय राजनांदगांव', () => 'श्रीमान अपर कलेक्टर महोदय, राजनांदगांव', COPY_BRANCH],
  ['adm', 'revenue', 'ADM (Additional District Magistrate)', () => 'श्रीमान अपर जिला दंडाधिकारी न्यायालय, कलेक्टर कार्यालय राजनांदगांव', () => 'श्रीमान अपर जिला दंडाधिकारी महोदय, राजनांदगांव', COPY_BRANCH],
  ['dj', 'civil', 'District & Sessions Judge', () => 'न्यायालय जिला एवं सत्र न्यायाधीश, जिला न्यायालय राजनांदगांव', () => 'न्यायालय जिला एवं सत्र न्यायाधीश, राजनांदगांव', COURT_COPY],
  ['adj', 'civil', 'ADJ (Additional District & Sessions Judge)', () => 'न्यायालय अपर जिला एवं सत्र न्यायाधीश, जिला न्यायालय राजनांदगांव', () => 'न्यायालय अपर जिला एवं सत्र न्यायाधीश, राजनांदगांव', COURT_COPY],
  ['civil_sr', 'civil', 'Civil Judge (Senior Division)', () => 'न्यायालय व्यवहार न्यायाधीश वरिष्ठ खंड, जिला न्यायालय राजनांदगांव', () => 'न्यायालय व्यवहार न्यायाधीश वरिष्ठ खंड, राजनांदगांव', COURT_COPY],
  ['cjm', 'criminal', 'CJM (Chief Judicial Magistrate)', () => 'न्यायालय मुख्य न्यायिक मजिस्ट्रेट, जिला न्यायालय राजनांदगांव', () => 'न्यायालय मुख्य न्यायिक मजिस्ट्रेट, राजनांदगांव', COURT_COPY],
  ['family', 'civil', 'Family Court', () => 'कुटुंब न्यायालय, राजनांदगांव', () => 'न्यायालय प्रधान न्यायाधीश, कुटुंब न्यायालय राजनांदगांव', COURT_COPY],
];

function build() {
  const out = [];
  for (const [pk, p] of Object.entries(PLACES)) {
    const kinds = pk === 'rajnandgaon' ? [...KINDS, ...HQ_KINDS] : KINDS;
    for (const [k, group, en, office, court, first] of kinds) {
      out.push({ key: `${pk}.${k}`, place: p.en, place_hi: p.hi, group, label: `${en} — ${p.en}`,
        lines: [first, office(p), p.district], court: court(p) });
    }
  }
  out.push({ key: 'bilaspur.high_court', place: 'Bilaspur', place_hi: 'बिलासपुर', group: 'high', label: 'High Court of Chhattisgarh — Bilaspur',
    lines: ['श्रीमान प्रभारी अधिकारी, प्रतिलिपि शाखा (Copying Section),', 'माननीय छत्तीसगढ़ उच्च न्यायालय, बोदरी, बिलासपुर', 'जिला बिलासपुर, छत्तीसगढ़, भारत, 495220'],
    court: 'माननीय छत्तीसगढ़ उच्च न्यायालय, बिलासपुर' });
  return out;
}
export const OFFICES = build();
export const OFFICE_GROUPS = { revenue: 'Revenue courts / राजस्व न्यायालय', civil: 'Civil courts / व्यवहार न्यायालय', criminal: 'Criminal courts / दांडिक न्यायालय', high: 'High Court / उच्च न्यायालय', own: 'Added by the chamber / चैंबर द्वारा जोड़े गए' };

/** What a copy application's table can say, as quick choices; anything can be typed instead. */
export const COPY_WANTED = [
  'प्रकरण के समस्त दस्तावेज़ों/आदेश पत्रिका की प्रमाणित प्रतिलिपि। यदि उपलब्ध न हो तो प्रकरण जिस अभिलेखागार में प्रेषित है उसकी जानकारी एवं जमा दिनांक प्रदान करें।',
  'अंतिम आदेश/निर्णय की प्रमाणित प्रतिलिपि',
  'आदेश पत्रिका (ऑर्डर शीट) की प्रमाणित प्रतिलिपि',
  'डिक्री की प्रमाणित प्रतिलिपि',
  'बयान/साक्ष्य की प्रमाणित प्रतिलिपि',
  'खसरा, बी-1 एवं नक्शा की प्रमाणित प्रतिलिपि',
  'प्रकरण में प्रस्तुत आवेदन एवं जवाब की प्रमाणित प्रतिलिपि',
];
export const COPY_PURPOSE = ['जानकारी हेतु', 'न्यायालयीन कार्यवाही हेतु', 'अपील प्रस्तुत करने हेतु', 'पुनरीक्षण हेतु', 'निगरानी हेतु', 'नामांतरण/राजस्व कार्यवाही हेतु', 'बैंक/कार्यालयीन उपयोग हेतु'];
