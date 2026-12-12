/**
 * Outsourced services: work a chamber gives to someone outside it (or to its own clerk) beyond
 * spot photographs and certified copies — an RTI application, a registry search, a handwriting
 * expert, a deed to be registered, a proxy advocate in another court, and so on.
 *
 * One table (service_jobs) for every kind. Each kind has a few fields of its own, kept as JSON
 * in `details`; the catalogue below is what the app shows. Fees, payouts and client charges go
 * through Accounts > Outsource like the other jobs (job key 'svc:<id>').
 */

const f = (k, en, hi, type = 'text') => ({ k, en, hi, type });

export const SERVICE_GROUPS = [
  { id: 'info', en: 'Information and records', hi: 'सूचना एवं अभिलेख' },
  { id: 'property', en: 'Property and registration', hi: 'संपत्ति एवं पंजीयन' },
  { id: 'experts', en: 'Experts and opinions', hi: 'विशेषज्ञ एवं राय' },
  { id: 'court', en: 'Court and procedure', hi: 'न्यायालय एवं प्रक्रिया' },
  { id: 'paper', en: 'Papers, stamps and translation', hi: 'कागज़ात, स्टांप एवं अनुवाद' },
];

// dueDays: a suggested due date counted from the `from` field (e.g. RTI: 30 days from filing, s.7(1))
export const SERVICES = [
  { id: 'rti', group: 'info', en: 'RTI application', hi: 'सूचना का अधिकार (RTI) आवेदन',
    note: { en: 'RTI Act 2005: reply due within 30 days of filing (48 hours if life or liberty is involved), s.7(1). First appeal within 30 days of the reply or of the deadline, s.19(1).',
      hi: 'सूचना का अधिकार अधिनियम 2005: आवेदन से 30 दिन में उत्तर (जीवन या स्वतंत्रता से जुड़ा हो तो 48 घंटे), धारा 7(1)। उत्तर या समय-सीमा से 30 दिन में प्रथम अपील, धारा 19(1)।' },
    dueDays: 30, from: 'filed_on',
    fields: [f('authority', 'Public authority / PIO', 'लोक प्राधिकारी / जन सूचना अधिकारी'), f('info', 'Information sought', 'माँगी गई सूचना', 'textarea'),
      f('filed_on', 'Filed on', 'आवेदन तिथि', 'date'), f('mode', 'Filed by (online / post / by hand)', 'माध्यम (ऑनलाइन / डाक / हाथ से)'), f('fee', 'Fee paid (or BPL)', 'शुल्क (या बीपीएल)')] },
  { id: 'rti_appeal', group: 'info', en: 'RTI first / second appeal', hi: 'RTI प्रथम / द्वितीय अपील',
    note: { en: 'First appeal to the First Appellate Authority within 30 days, s.19(1); second appeal to the Information Commission within 90 days of the first appeal decision, s.19(3).',
      hi: 'प्रथम अपीलीय अधिकारी को 30 दिन में, धारा 19(1); प्रथम अपील के निर्णय से 90 दिन में सूचना आयोग को द्वितीय अपील, धारा 19(3)।' },
    dueDays: 30, from: 'filed_on',
    fields: [f('stage', 'First or second appeal', 'प्रथम या द्वितीय अपील'), f('authority', 'Appellate authority / Commission', 'अपीलीय अधिकारी / आयोग'),
      f('rti_ref', 'Original RTI reg. no. and date', 'मूल RTI पंजीयन क्र. व तिथि'), f('filed_on', 'Appeal filed on', 'अपील की तिथि', 'date')] },
  { id: 'police', group: 'info', en: 'Police records (FIR, charge-sheet, case diary copies)', hi: 'पुलिस अभिलेख (FIR, आरोप-पत्र की प्रति)',
    fields: [f('station', 'Police station', 'थाना'), f('crime_no', 'Crime / FIR no. and year', 'अपराध / FIR क्र. व वर्ष'), f('wanted', 'Papers wanted', 'आवश्यक कागज़ात', 'textarea')] },
  { id: 'company', group: 'info', en: 'Company / ROC search and filings', hi: 'कंपनी / ROC खोज एवं फाइलिंग',
    fields: [f('company', 'Company / LLP name and CIN', 'कंपनी / LLP नाम व CIN'), f('wanted', 'Search or filing wanted', 'आवश्यक खोज या फाइलिंग', 'textarea')] },

  { id: 'registry_search', group: 'property', en: 'Registry search / title search', hi: 'पंजीयन कार्यालय में खोज / स्वत्व खोज',
    note: { en: 'Search of the Sub-Registrar\'s books (index registers) for deeds on a property, usually for 13–30 years, to report title and encumbrances.',
      hi: 'संपत्ति से जुड़े दस्तावेज़ों हेतु उप-पंजीयक कार्यालय की पुस्तकों (इंडेक्स रजिस्टर) में खोज, सामान्यतः 13–30 वर्ष, स्वत्व व भार की रिपोर्ट हेतु।' },
    fields: [f('office', 'Sub-Registrar office', 'उप-पंजीयक कार्यालय'), f('property', 'Property (khasra / plot / village)', 'संपत्ति (खसरा / प्लॉट / ग्राम)', 'textarea'),
      f('parties', 'Names to search', 'खोजे जाने वाले नाम'), f('years', 'Years to search', 'खोज की अवधि (वर्ष)')] },
  { id: 'registry_copy', group: 'property', en: 'Certified copy of a registered document', hi: 'पंजीकृत दस्तावेज़ की प्रमाणित प्रतिलिपि',
    note: { en: 'Registration Act 1908, s.57: anyone may have certified copies of entries in Book 1 (and of the indexes); Books 3 and 4 only for the executant, the claimant or their agent.',
      hi: 'रजिस्ट्रीकरण अधिनियम 1908, धारा 57: पुस्तक 1 (और इंडेक्स) की प्रमाणित प्रति कोई भी ले सकता है; पुस्तक 3 व 4 की केवल निष्पादक, दावेदार या उनके अभिकर्ता।' },
    fields: [f('office', 'Sub-Registrar office', 'उप-पंजीयक कार्यालय'), f('doc_no', 'Document no., book and year', 'दस्तावेज़ क्र., पुस्तक व वर्ष'), f('parties', 'Parties to the deed', 'दस्तावेज़ के पक्षकार')] },
  { id: 'registration', group: 'property', en: 'Document registration (Registration Act)', hi: 'दस्तावेज़ का पंजीयन (रजिस्ट्रीकरण अधिनियम)',
    note: { en: 'Registration Act 1908: present for registration within 4 months of execution, s.23 (a further 4 months with a fine, s.25). Compulsory for sale, gift, lease over a year etc., s.17. A will may be registered or deposited, ss.18 and 42.',
      hi: 'रजिस्ट्रीकरण अधिनियम 1908: निष्पादन से 4 माह में प्रस्तुत करें, धारा 23 (जुर्माने सहित 4 माह और, धारा 25)। विक्रय, दान, एक वर्ष से अधिक का पट्टा आदि हेतु अनिवार्य, धारा 17। वसीयत का पंजीयन या जमा, धारा 18 व 42।' },
    dueDays: 120, from: 'executed_on',
    fields: [f('deed', 'Deed (sale, gift, lease, mortgage, POA, will, partition…)', 'दस्तावेज़ (विक्रय, दान, पट्टा, बंधक, मुख्तारनामा, वसीयत, बंटवारा…)'),
      f('office', 'Sub-Registrar office', 'उप-पंजीयक कार्यालय'), f('parties', 'Executants and claimants', 'निष्पादक एवं दावेदार'),
      f('executed_on', 'Executed on', 'निष्पादन तिथि', 'date'), f('value', 'Consideration / market value; stamp duty', 'प्रतिफल / बाजार मूल्य; स्टांप शुल्क')] },
  { id: 'revenue', group: 'property', en: 'Revenue records and mutation (khasra, B-1, naksha, namantaran)', hi: 'राजस्व अभिलेख एवं नामांतरण (खसरा, बी-1, नक्शा)',
    fields: [f('office', 'Tehsil / patwari halka', 'तहसील / पटवारी हल्का'), f('property', 'Village, khasra no., area', 'ग्राम, खसरा क्र., रकबा', 'textarea'), f('wanted', 'Records or order wanted', 'आवश्यक अभिलेख या आदेश')] },
  { id: 'survey', group: 'property', en: 'Survey and demarcation (seemankan)', hi: 'सर्वे एवं सीमांकन',
    fields: [f('property', 'Village, khasra no., area', 'ग्राम, खसरा क्र., रकबा', 'textarea'), f('surveyor', 'Surveyor / RI', 'सर्वेयर / राजस्व निरीक्षक'), f('neighbours', 'Adjoining holders to be informed', 'सूचित किए जाने वाले पड़ोसी खातेदार')] },
  { id: 'valuation', group: 'property', en: 'Property valuation', hi: 'संपत्ति मूल्यांकन',
    fields: [f('property', 'Property', 'संपत्ति', 'textarea'), f('valuer', 'Approved valuer', 'अनुमोदित मूल्यांकनकर्ता'), f('purpose', 'Purpose (court fee, stamp duty, partition, bank…)', 'प्रयोजन (कोर्ट फीस, स्टांप, बंटवारा, बैंक…)')] },

  { id: 'consult', group: 'experts', en: 'Legal consultation / counsel\'s opinion', hi: 'विधिक परामर्श / वरिष्ठ अधिवक्ता की राय',
    fields: [f('counsel', 'Counsel / consultant', 'अधिवक्ता / परामर्शदाता'), f('question', 'Question for opinion', 'राय हेतु प्रश्न', 'textarea'), f('meeting', 'Conference date and place', 'परामर्श की तिथि व स्थान')] },
  { id: 'handwriting', group: 'experts', en: 'Handwriting and signature expert', hi: 'हस्तलेख एवं हस्ताक्षर विशेषज्ञ',
    note: { en: 'Expert opinion on handwriting or signatures is relevant under s.39 BSA 2023 (s.45 Evidence Act 1872); the court may compare writings itself, s.72 BSA (s.73 IEA). Send admitted and specimen writings with the disputed one.',
      hi: 'हस्तलेख या हस्ताक्षर पर विशेषज्ञ की राय BSA 2023 की धारा 39 (साक्ष्य अधिनियम 1872 की धारा 45) में सुसंगत; न्यायालय स्वयं भी मिलान कर सकता है, BSA धारा 72 (IEA धारा 73)। विवादित लेख के साथ स्वीकृत एवं नमूना लेख भेजें।' },
    fields: [f('expert', 'Expert / laboratory', 'विशेषज्ञ / प्रयोगशाला'), f('disputed', 'Disputed document(s)', 'विवादित दस्तावेज़', 'textarea'),
      f('admitted', 'Admitted / specimen writings sent', 'भेजे गए स्वीकृत / नमूना लेख', 'textarea'), f('court_order', 'Court order, if any (date)', 'न्यायालय का आदेश, यदि हो (तिथि)')] },
  { id: 'forensic', group: 'experts', en: 'Forensic and electronic evidence (fingerprints, audio-video, s.63 BSA certificate)', hi: 'फॉरेंसिक एवं इलेक्ट्रॉनिक साक्ष्य (फिंगरप्रिंट, ऑडियो-वीडियो, BSA धारा 63 प्रमाण-पत्र)',
    note: { en: 'An electronic record needs the certificate under s.63(4) BSA 2023 (s.65B IEA), in the form in the Schedule, signed by the person in charge and an expert.',
      hi: 'इलेक्ट्रॉनिक अभिलेख हेतु BSA 2023 की धारा 63(4) (IEA धारा 65B) का प्रमाण-पत्र, अनुसूची के प्रारूप में, प्रभारी व्यक्ति एवं विशेषज्ञ द्वारा हस्ताक्षरित।' },
    fields: [f('expert', 'Expert / laboratory', 'विशेषज्ञ / प्रयोगशाला'), f('material', 'Material (device, file, document)', 'सामग्री (उपकरण, फ़ाइल, दस्तावेज़)', 'textarea'), f('question', 'What is to be examined', 'क्या जाँचना है', 'textarea')] },
  { id: 'medical', group: 'experts', en: 'Medical opinion and records (accident claims, injury)', hi: 'चिकित्सकीय राय एवं अभिलेख (दुर्घटना दावा, चोट)',
    fields: [f('doctor', 'Doctor / hospital', 'चिकित्सक / अस्पताल'), f('wanted', 'Records or opinion wanted (disability %, MLC, bills)', 'आवश्यक अभिलेख या राय (विकलांगता %, MLC, बिल)', 'textarea')] },
  { id: 'accountant', group: 'experts', en: 'Chartered accountant (tax, accounts, loss computation)', hi: 'चार्टर्ड अकाउंटेंट (कर, लेखा, हानि की गणना)',
    fields: [f('ca', 'CA / firm', 'CA / फर्म'), f('wanted', 'Work wanted', 'आवश्यक कार्य', 'textarea')] },
  { id: 'investigation', group: 'experts', en: 'Private investigation (address, assets, witness tracing)', hi: 'निजी जाँच (पता, संपत्ति, साक्षी की खोज)',
    fields: [f('subject', 'Person or matter', 'व्यक्ति या विषय'), f('wanted', 'What to find out', 'क्या पता करना है', 'textarea')] },

  { id: 'process', group: 'court', en: 'Service of summons / notice (process server, registered post)', hi: 'समन / नोटिस की तामील (तामीलकर्ता, रजिस्टर्ड डाक)',
    fields: [f('addressee', 'To be served on', 'जिस पर तामील हो'), f('address', 'Address', 'पता', 'textarea'), f('papers', 'Papers to serve', 'तामील किए जाने वाले कागज़'), f('date_fixed', 'Next date in court', 'न्यायालय में अगली तिथि', 'date')] },
  { id: 'proxy', group: 'court', en: 'Proxy / correspondent advocate in another court', hi: 'अन्य न्यायालय में प्रॉक्सी / सहयोगी अधिवक्ता',
    fields: [f('advocate', 'Advocate', 'अधिवक्ता'), f('court', 'Court and place', 'न्यायालय व स्थान'), f('date_fixed', 'Date', 'तिथि', 'date'), f('instructions', 'Instructions', 'निर्देश', 'textarea')] },
  { id: 'filing', group: 'court', en: 'Filing and e-filing (registry work, defects)', hi: 'फाइलिंग एवं ई-फाइलिंग (रजिस्ट्री कार्य, त्रुटि सुधार)',
    fields: [f('court', 'Court / registry', 'न्यायालय / रजिस्ट्री'), f('papers', 'Papers to file', 'दाखिल किए जाने वाले कागज़', 'textarea'), f('last_day', 'Last day to file', 'दाखिल करने की अंतिम तिथि', 'date')] },
  { id: 'research', group: 'court', en: 'Legal research and case law', hi: 'विधिक शोध एवं न्याय-दृष्टांत',
    fields: [f('researcher', 'Researcher', 'शोधकर्ता'), f('question', 'Point to research', 'शोध का विषय', 'textarea')] },

  { id: 'stamp', group: 'paper', en: 'Stamp paper, e-stamp and court fee', hi: 'स्टांप पेपर, ई-स्टांप एवं कोर्ट फीस',
    fields: [f('kind', 'Stamp / court fee wanted', 'आवश्यक स्टांप / कोर्ट फीस'), f('amount', 'Value', 'मूल्य'), f('in_name', 'In the name of', 'किसके नाम')] },
  { id: 'notary', group: 'paper', en: 'Notary / oath commissioner (affidavits, attestation)', hi: 'नोटरी / शपथ आयुक्त (शपथ-पत्र, सत्यापन)',
    fields: [f('papers', 'Papers', 'कागज़ात', 'textarea'), f('deponent', 'Deponent', 'अभिसाक्षी')] },
  { id: 'translation', group: 'paper', en: 'Translation and typing', hi: 'अनुवाद एवं टंकण',
    fields: [f('from_to', 'From and into (e.g. Hindi → English)', 'किस भाषा से किसमें (जैसे हिंदी → अंग्रेज़ी)'), f('pages', 'Pages', 'पृष्ठ'), f('papers', 'Papers', 'कागज़ात', 'textarea')] },
  { id: 'other', group: 'paper', en: 'Other work', hi: 'अन्य कार्य', fields: [] },
];

export const SERVICE_STATUS = ['open', 'in_progress', 'waiting', 'done', 'cancelled'];
const BY_ID = Object.fromEntries(SERVICES.map((s) => [s.id, s]));
export const serviceLabel = (kind, lang = 'en') => (BY_ID[kind] ? BY_ID[kind][lang] || BY_ID[kind].en : kind);

export function mountServices(app, d) {
  const { pool, auth, wrap, bad, audit, notify, loadCase, str, isDate, addDays, normPhone, STAFF, LEADS } = d;
  const VENDOR = [...STAFF, 'detective'];

  const canEdit = (u, j) => STAFF.includes(u.role) && (u.role !== 'junior' || j.created_by === u.id || j.assigned_to === u.id || j.lawyer_id === u.id);
  const canSee = (u, j) => canEdit(u, j) || j.assigned_to === u.id;

  async function load(id) {
    const [[j]] = await pool.query(`SELECT j.*, c.case_no, c.lawyer_id, a.name AS assignee, a.phone AS assignee_phone, cb.name AS created_by_name
      FROM service_jobs j LEFT JOIN cases c ON c.id = j.case_id LEFT JOIN users a ON a.id = j.assigned_to LEFT JOIN users cb ON cb.id = j.created_by
      WHERE j.id = ?`, [Number(id) || 0]);
    return j || null;
  }
  const out = (u, j) => {
    let details = {};
    try { details = j.details ? JSON.parse(j.details) : {}; } catch { /* keep empty */ }
    const edit = canEdit(u, j);
    return { id: j.id, kind: j.kind, title: j.title, case_id: j.case_id, case_no: j.case_no || null, details, brief: j.brief, ref_no: j.ref_no,
      status: j.status, due_date: j.due_date, assigned_to: j.assigned_to, assignee: j.assignee || null, result: j.result,
      created_by_name: j.created_by_name, created_at: j.created_at, updated_at: j.updated_at, done_at: j.done_at,
      mine: j.assigned_to === u.id, edit, overdue: Boolean(j.due_date && !['done', 'cancelled'].includes(j.status) && j.due_date < d.todayIST()) };
  };
  function cleanDetails(kind, raw) {
    const def = BY_ID[kind];
    const o = {};
    for (const fl of def.fields) {
      const v = raw && raw[fl.k];
      if (fl.type === 'date') { if (isDate(v)) o[fl.k] = v; } else if (v != null && String(v).trim()) o[fl.k] = str(v, fl.type === 'textarea' ? 2000 : 300);
    }
    return o;
  }
  // a vendor: someone already in the diary, or a new outside person added by name and mobile (signs in with that number)
  async function person(u, b) {
    if (b.phone) {
      const phone = normPhone(b.phone);
      if (phone.length !== 10) return { err: 'badPhone' };
      const [[p]] = await pool.query('SELECT id, name, role, active FROM users WHERE phone = ?', [phone]);
      if (p) return p.active && VENDOR.includes(p.role) ? { p } : { err: 'notFound' };
      const name = str(b.name, 120);
      if (name.length < 2) return { err: 'missingFields' };
      const [r] = await pool.query("INSERT INTO users (role, name, phone, color, lang) VALUES ('detective', ?, ?, '#6d28d9', ?)", [name, phone, b.lang === 'hi' ? 'hi' : 'en']);
      await audit(u.id, 'user.add', name);
      return { p: { id: r.insertId, name, role: 'detective' } };
    }
    if (Number(b.user_id)) {
      const [[p]] = await pool.query('SELECT id, name, role FROM users WHERE id = ? AND role IN (?) AND active = 1', [Number(b.user_id), VENDOR]);
      return p ? { p } : { err: 'notFound' };
    }
    return { p: null };
  }
  async function tell(u, j, p) {
    if (!p || p.id === u.id) return;
    const label = (lng) => serviceLabel(j.kind, lng);
    await notify([p.id], (lng) => ({
      title: lng === 'hi' ? `नया कार्य: ${label('hi')} — ${j.title}` : `New job: ${label('en')} — ${j.title}`,
      body: [lng === 'hi' ? `${u.name} द्वारा सौंपा गया` : `Assigned by ${u.name}`, j.due_date ? (lng === 'hi' ? `${j.due_date} तक` : `by ${j.due_date}`) : null, j.brief].filter(Boolean).join(' · '),
      sms: lng === 'hi' ? `${u.name} ने आपको कार्य सौंपा है: ${label('hi')} — ${j.title}। The Lawyer's Diary खोलें और इसी मोबाइल नंबर से साइन इन करें।`
        : `${u.name} has given you a job: ${label('en')} — ${j.title}. Open The Lawyer's Diary and sign in with this mobile number.`,
    }), { kind: 'assigned', link: `#/outsource/svc/${j.id}` });
  }

  app.get('/api/services/types', auth(...VENDOR), (req, res) => res.json({ groups: SERVICE_GROUPS, types: SERVICES, statuses: SERVICE_STATUS }));

  app.get('/api/services', auth(...VENDOR), wrap(async (req, res) => {
    const u = req.user;
    const where = [], args = [];
    if (u.role === 'detective') { where.push('j.assigned_to = ?'); args.push(u.id); }
    if (u.role === 'junior') { where.push('(j.assigned_to = ? OR j.created_by = ? OR c.lawyer_id = ?)'); args.push(u.id, u.id, u.id); }
    if (Number(req.query.case_id)) { where.push('j.case_id = ?'); args.push(Number(req.query.case_id)); }
    const [rows] = await pool.query(`SELECT j.*, c.case_no, c.lawyer_id, a.name AS assignee, cb.name AS created_by_name
      FROM service_jobs j LEFT JOIN cases c ON c.id = j.case_id LEFT JOIN users a ON a.id = j.assigned_to LEFT JOIN users cb ON cb.id = j.created_by
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY FIELD(j.status, 'open', 'in_progress', 'waiting', 'done', 'cancelled'), j.due_date IS NULL, j.due_date, j.id DESC LIMIT 500`, args);
    let people = [];
    if (STAFF.includes(u.role)) [people] = await pool.query("SELECT id, name, role, phone FROM users WHERE active = 1 AND role IN ('detective','clerk','junior','partner','senior') ORDER BY role = 'detective' DESC, name");
    res.json({ jobs: rows.map((j) => out(u, j)), people });
  }));

  app.get('/api/services/:id(\\d+)', auth(...VENDOR), wrap(async (req, res) => {
    const j = await load(req.params.id);
    if (!j || !canSee(req.user, j)) return bad(res, 'notFound', 404);
    res.json({ job: out(req.user, j) });
  }));

  app.post('/api/services', auth(...STAFF), wrap(async (req, res) => {
    const u = req.user, b = req.body || {};
    if (!BY_ID[b.kind]) return bad(res, 'missingFields');
    const title = str(b.title, 200);
    if (!title) return bad(res, 'missingFields');
    let caseId = null;
    if (Number(b.case_id)) { const c = await loadCase(u, b.case_id); if (!c) return bad(res, 'notFound', 404); caseId = c.id; }
    const details = cleanDetails(b.kind, b.details);
    let due = isDate(b.due_date) ? b.due_date : null;
    const def = BY_ID[b.kind];
    if (!due && def.dueDays && details[def.from]) due = addDays(details[def.from], def.dueDays);
    const pr = await person(u, b);
    if (pr.err) return bad(res, pr.err, pr.err === 'notFound' ? 404 : 422);
    const p = pr.p;
    const [r] = await pool.query(`INSERT INTO service_jobs (kind, title, case_id, details, brief, ref_no, status, due_date, assigned_to, assigned_by, created_by)
      VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?)`, [b.kind, title, caseId, JSON.stringify(details), str(b.brief, 2000) || null, str(b.ref_no, 80) || null,
      due, p ? p.id : null, p ? u.id : null, u.id]);
    const j = await load(r.insertId);
    await audit(u.id, 'svc.add', `${serviceLabel(b.kind)}: ${title}${p ? ` -> ${p.name}` : ''}`, caseId);
    await tell(u, j, p);
    res.json({ ok: true, id: j.id, job: out(u, j) });
  }));

  app.put('/api/services/:id(\\d+)', auth(...VENDOR), wrap(async (req, res) => {
    const u = req.user, b = req.body || {};
    const j = await load(req.params.id);
    if (!j || !canSee(u, j)) return bad(res, 'notFound', 404);
    const set = {};
    // whoever does the job: its progress, the reference number (e.g. RTI registration no.) and the result
    if (SERVICE_STATUS.includes(b.status)) { set.status = b.status; set.done_at = b.status === 'done' ? new Date() : null; }
    if (b.ref_no !== undefined) set.ref_no = str(b.ref_no, 80) || null;
    if (b.result !== undefined) set.result = str(b.result, 4000) || null;
    let p;
    if (canEdit(u, j)) {
      if (b.title !== undefined) { const tt = str(b.title, 200); if (!tt) return bad(res, 'missingFields'); set.title = tt; }
      if (b.brief !== undefined) set.brief = str(b.brief, 2000) || null;
      if (b.due_date !== undefined) set.due_date = isDate(b.due_date) ? b.due_date : null;
      if (b.details !== undefined) set.details = JSON.stringify(cleanDetails(j.kind, b.details));
      if (b.case_id !== undefined) {
        if (Number(b.case_id)) { const c = await loadCase(u, b.case_id); if (!c) return bad(res, 'notFound', 404); set.case_id = c.id; } else set.case_id = null;
      }
      if (b.user_id !== undefined || b.phone) {
        const pr = await person(u, b);
        if (pr.err) return bad(res, pr.err, pr.err === 'notFound' ? 404 : 422);
        p = pr.p;
        set.assigned_to = p ? p.id : null; set.assigned_by = p ? u.id : null;
      }
    } else if (['title', 'brief', 'due_date', 'details', 'case_id', 'user_id', 'phone'].some((k) => b[k] !== undefined)) return bad(res, 'forbidden', 403);
    if (!Object.keys(set).length) return res.json({ ok: true, job: out(u, j) });
    await pool.query(`UPDATE service_jobs SET ${Object.keys(set).map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, [...Object.values(set), j.id]);
    const nj = await load(j.id);
    await audit(u.id, 'svc.update', `${serviceLabel(j.kind)}: ${nj.title}${set.status ? ` [${set.status}]` : ''}`, nj.case_id);
    if (p && p.id !== j.assigned_to) await tell(u, nj, p);
    // the person who gave the job hears when it is finished
    if (set.status === 'done' && j.status !== 'done' && j.created_by && j.created_by !== u.id) {
      await notify([j.created_by], (lng) => ({ title: lng === 'hi' ? `कार्य पूर्ण: ${serviceLabel(j.kind, 'hi')} — ${nj.title}` : `Done: ${serviceLabel(j.kind)} — ${nj.title}`,
        body: [u.name, nj.ref_no, nj.result].filter(Boolean).join(' · ') }), { kind: 'assigned', link: `#/outsource/svc/${j.id}` });
    }
    res.json({ ok: true, job: out(u, nj) });
  }));

  app.delete('/api/services/:id(\\d+)', auth(...STAFF), wrap(async (req, res) => {
    const u = req.user;
    const j = await load(req.params.id);
    if (!j || !canEdit(u, j)) return bad(res, 'notFound', 404);
    if (!LEADS.includes(u.role) && j.created_by !== u.id) return bad(res, 'forbidden', 403);
    const [[m]] = await pool.query("SELECT (SELECT COUNT(*) FROM payouts WHERE job = ? AND void = 0) + (SELECT COUNT(*) FROM bill_lines WHERE job = ? AND void = 0) n", [`svc:${j.id}`, `svc:${j.id}`]);
    if (Number(m.n)) return bad(res, 'hasMoney', 409);
    await pool.query('DELETE FROM service_jobs WHERE id = ?', [j.id]);
    await audit(u.id, 'svc.remove', `${serviceLabel(j.kind)}: ${j.title}`, j.case_id);
    res.json({ ok: true });
  }));
}
