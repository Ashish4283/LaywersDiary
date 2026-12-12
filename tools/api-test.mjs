// End-to-end API check for The Lawyer's Diary demo. It resets the demo first, changes data, then resets again.
// Run:  node tools/api-test.mjs [https://law.creative4ai.com]
const BASE = process.argv[2] || 'https://law.creative4ai.com';
let passed = 0, failed = 0;
const ok = (cond, msg) => { if (cond) passed++; else failed++; console.log(`${cond ? '  ok  ' : '  FAIL'} ${msg}`); };
const addDays = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const courtDay = (d) => (new Date(`${d}T00:00:00Z`).getUTCDay() === 0 ? addDays(d, 1) : d);

/** A signed-in browser: keeps the session cookie; writes carry X-Diary unless told not to. */
function session() {
  let cookie = '';
  return async (method, path, body, { csrf = true, form } = {}) => {
    const headers = {};
    if (csrf) headers['X-Diary'] = '1';
    if (cookie) headers.Cookie = cookie;
    let payload = form;
    if (!form && body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    const r = await fetch(BASE + path, { method, headers, body: payload, redirect: 'manual' });
    // keep every cookie by name, as a browser does (the session, and the demo's device cookie for AI limits)
    for (const set of r.headers.getSetCookie()) {
      const [nv] = set.split(';');
      const jar = new Map(cookie ? cookie.split('; ').map((x) => [x.split('=')[0], x]) : []);
      jar.set(nv.split('=')[0], nv);
      cookie = [...jar.values()].join('; ');
    }
    const data = (r.headers.get('content-type') || '').includes('json') ? await r.json() : await r.text();
    return { status: r.status, data };
  };
}

console.log(`Testing ${BASE}\n`);

// --- meta: demo sign-ins use invented names only
const meta = (await session()('GET', '/api/meta')).data;
ok(meta.demoLogins?.map((d) => d.name).join(', ') === 'Richard Coleman, Daniel Hayes, Emily Carter, Frank Doyle, Claire Whitmore, Leon Hartley', 'demo sign-ins are the fictional people');
ok(!/Pushkar|Bakshi|Tridev|Sahu|Verma|Jindal|Kapoor/i.test(JSON.stringify(meta)), 'no real names anywhere in meta');

// --- head of chamber; start from fresh demo data
const s = session();
ok((await s('POST', '/api/auth/demo', { as: 'senior' }, { csrf: false })).status === 403, 'a write without the X-Diary header is refused');
ok((await s('POST', '/api/auth/demo', { as: 'senior' })).status === 200, 'one-tap sign-in as head of chamber');
ok((await s('POST', '/api/demo/reset')).status === 200, 'demo data reset before testing');
const me = (await s('GET', '/api/me')).data;
const today = me.today;
const ids = Object.fromEntries(me.lawyers.map((l) => [l.name, l.id]));
ok(me.user.name === 'Richard Coleman' && me.user.role === 'senior', 'signed in as Richard Coleman (head of chamber)');
ok(me.lawyers.length === 12, 'chamber list has 12 advocates');
const dash = (await s('GET', '/api/dashboard')).data;
ok(dash.counts.today + dash.counts.next >= 3 && dash.counts.active >= 20,`dashboard: ${dash.counts.today} today, ${dash.counts.next} next court day, ${dash.counts.missed} not updated, ${dash.counts.active} active cases`);
ok(dash.activity.length >= 5, `dashboard shows recent activity (${dash.activity.length})`);

// --- outstation days: Emily is out of town for Claire's site inspection, which clashes with COMS 18/2026
const month = (await s('GET', `/api/hearings?from=${today}&to=${addDays(today, 30)}`)).data;
const ea = month.away.find((a) => a.name === 'Emily Carter');
ok(ea?.kind === 'outstation' && ea.case_no === 'CS 412/2026', `Emily Carter is outstation on ${ea?.from_date} for CS 412/2026`);
const coms = month.hearings.find((x) => x.case_no === 'COMS 18/2026' && x.status === 'scheduled');
ok(coms?.hearing_date === ea?.from_date, 'COMS 18/2026 is listed that same day (a clash)');
ok(dash.proxy.some((p) => p.case_no === 'COMS 18/2026') && !dash.proxy.some((p) => p.case_no === 'SLP(C) 4512/2026'),
  'dashboard: proxy needed for COMS 18/2026, none for the SLP Daniel travels for');
ok(dash.away.length === 3, 'dashboard lists the 3 outstation / leave entries');
const fd = (await s('GET', `/api/free-dates?lawyer=${ids['Emily Carter']}&court=${encodeURIComponent('Commercial Court')}`)).data;
ok(fd.days.find((x) => x.date === ea.from_date)?.status === 'away', 'free dates: the outstation day is blocked');
ok(fd.days.every((x) => new Date(`${x.date}T00:00:00Z`).getUTCDay() !== 0), 'free dates never offer a Sunday');
ok(fd.best.length >= 3 && fd.best.every((d) => ['free', 'light'].includes(fd.days.find((x) => x.date === d).status)), `best dates to offer the court: ${fd.best.join(', ')}`);
const av = (await s('GET', `/api/availability?date=${ea.from_date}`)).data.people;
ok(av.find((p) => p.name === 'Emily Carter')?.away && !av[0].away && av[0].n === 0, `who can appear that day: ${av[0].name} (free) first, Emily shown away`);

// --- calendar -> case page: move a hearing on the calendar
const h = month.hearings.find((x) => x.case_no === 'CS 245/2025' && x.status === 'scheduled');
ok(Boolean(h), `CS 245/2025 is on the calendar (${h?.hearing_date})`);
const moved = courtDay(addDays(today, 3));
ok((await s('PATCH', `/api/hearings/${h.id}`, { date: moved })).status === 200, `calendar: CS 245/2025 moved to ${moved}`);
const c1 = (await s('GET', `/api/cases/${h.case_id}`)).data;
const next1 = c1.hearings.filter((x) => x.status === 'scheduled' && x.hearing_date >= today).sort((a, b) => a.hearing_date.localeCompare(b.hearing_date))[0];
ok(next1?.hearing_date === moved, 'case page shows the new date (calendar → case)');

// --- case page -> calendar: record the outcome and the next date
const nd = courtDay(addDays(today, 20));
const out = await s('POST', `/api/hearings/${h.id}/outcome`, { status: 'held', outcome: 'Test: PW-1 cross-examined in part.', next_date: nd, next_purpose: 'cross', next_time: '11:30' });
ok(out.status === 200 && out.data.nextId && !out.data.warning, 'outcome recorded with a free next date (no warning)');
const cal2 = (await s('GET', `/api/hearings?from=${nd}&to=${nd}`)).data.hearings;
ok(cal2.some((x) => x.id === out.data.nextId && x.hearing_time === '11:30'), `calendar shows the next date ${nd} 11:30 (case → calendar)`);
const onAway = await s('PATCH', `/api/hearings/${out.data.nextId}`, { date: ea.from_date });
ok(onAway.status === 200 && onAway.data.warning?.name === 'Emily Carter', 'moving a hearing onto her outstation day returns a warning');
await s('PATCH', `/api/hearings/${out.data.nextId}`, { date: nd });

// --- junior advocate
const j = session();
await j('POST', '/api/auth/demo', { as: 'junior' });
ok((await j('GET', '/api/me')).data.user.name === 'Emily Carter', 'signed in as Emily Carter (junior)');
const jc = (await j('GET', '/api/cases?status=all')).data.cases;
ok(jc.length === 3 && jc.every((x) => x.lawyer_name === 'Emily Carter'), 'junior sees only her own 3 cases');
const other = month.hearings.find((x) => x.lawyer_name !== 'Emily Carter');
ok((await j('GET', `/api/cases/${other.case_id}`)).status === 404, "junior cannot open another advocate's case");
const jn = (await j('GET', '/api/notifications')).data.notifications;
ok(jn.some((n) => n.kind === 'moved') && jn.some((n) => n.kind === 'hearing'), 'junior was told about the moved date and the next date');
ok(jn.some((n) => n.channels?.email?.ok), 'email went out (to the demo inbox)');
ok(jn.some((n) => n.channels?.whatsapp?.preview) && !jn.some((n) => n.channels?.whatsapp && !n.channels.whatsapp.preview), 'WhatsApp is preview only');
const cs412 = month.hearings.find((x) => x.case_no === 'CS 412/2026' && x.status === 'scheduled');
const leave = await j('POST', '/api/away', { from: cs412.hearing_date, kind: 'leave', note: 'test' });
ok(leave.status === 200 && leave.data.conflicts.some((c) => c.case_no === 'CS 412/2026'), 'junior marks a leave day: the clash with CS 412/2026 is reported');
ok((await s('GET', '/api/notifications')).data.notifications.some((n) => n.kind === 'proxy' && /CS 412\/2026/.test(n.body)), 'head of chamber is told a proxy is needed');
const ty = session();
await ty('POST', '/api/auth/login', { email: 'tyler.brooks@chamber.demo', password: 'demo1234' });
ok((await ty('DELETE', `/api/away/${leave.data.id}`)).status === 403, "another junior cannot remove Emily's leave");
ok((await j('DELETE', `/api/away/${leave.data.id}`)).status === 200, 'Emily removes her own leave day');
const fd2 = new FormData();
fd2.append('file', new Blob(['%PDF-1.4\n% test\n'], { type: 'application/pdf' }), 'test-order.pdf');
fd2.append('title', 'Test upload');
fd2.append('shared', '0');
ok((await j('POST', `/api/cases/${h.case_id}/documents`, undefined, { form: fd2 })).status === 200, 'junior uploaded a private document');
const bad = new FormData();
bad.append('file', new Blob(['<script>alert(1)</script>'], { type: 'text/html' }), 'page.html');
ok((await j('POST', `/api/cases/${h.case_id}/documents`, undefined, { form: bad })).status === 422, 'an HTML upload is refused');

// --- client: OTP, consent enforced by the server, shared documents only
const cl = session();
const otp = await cl('POST', '/api/auth/otp/send', { phone: '55501 00001' });
ok(otp.status === 200 && /^\d{6}$/.test(otp.data.demoCode), 'client OTP issued (shown on screen in the demo)');
ok((await cl('POST', '/api/auth/otp/verify', { phone: '5550100001', code: otp.data.demoCode === '000000' ? '111111' : '000000' })).status === 401, 'a wrong OTP is refused');
ok((await cl('POST', '/api/auth/otp/verify', { phone: '5550100001', code: otp.data.demoCode })).status === 200, 'client signed in with the OTP');
const cm = (await cl('GET', '/api/me')).data;
ok(cm.user.name === 'Claire Whitmore' && cm.needsConsent === true, 'Claire Whitmore must accept the privacy notice first');
const pre = await cl('GET', '/api/cases');
ok(pre.status === 403 && pre.data.error === 'consent', 'the API refuses case data before consent');
ok((await cl('POST', '/api/consent', { docs: true, email: true, whatsapp: true })).status === 200, 'consent recorded');
const cc = (await cl('GET', '/api/cases?status=all')).data.cases;
ok(cc.length === 2 && cc.every((x) => x.client_name === 'Claire Whitmore'), 'client sees only her own 2 cases');
const ccase = (await cl('GET', `/api/cases/${h.case_id}`)).data;
ok(ccase.documents.length > 0 && !ccase.documents.some((d) => /internal/i.test(d.title) || d.title === 'Test upload'), 'client sees shared documents only');
ok(ccase.case.notes === undefined && ccase.deadlines === undefined && ccase.away === undefined, 'client gets no internal notes, deadlines or away days');
ok((await cl('GET', `/api/cases/${other.case_id}`)).status === 404, "client cannot open someone else's case");
ok((await cl('PATCH', `/api/hearings/${h.id}`, { date: today })).status === 403, 'client cannot change a hearing');
ok((await cl('POST', '/api/away', { from: today })).status === 403 && (await cl('GET', '/api/free-dates')).status === 403, 'client cannot see or mark away days');
ok((await cl('GET', '/api/cpc/search?q=injunction')).status === 403 && (await cl('GET', '/api/drafts')).status === 403, 'client cannot use the drafting tools');
const exp = await cl('GET', '/api/me/export');
ok(exp.status === 200 && exp.data.profile?.name === 'Claire Whitmore' && exp.data.cases.length === 2, 'client can download her own data');

// --- CPC search and drafting (paid plan)
const sr = (await j('GET', `/api/cpc/search?q=${encodeURIComponent('stop the builder from constructing on the disputed plot')}`)).data;
ok(sr.intents?.[0]?.key === 'injunction' && sr.results[0].id === 'o-39-r-1' && sr.results[0].templates.some((x) => x.id === 'injunction'),
  'search "stop the builder from constructing…" → O. XXXIX R. 1 with the injunction template');
ok((await j('GET', `/api/cpc/search?q=${encodeURIComponent('आदेश 22 नियम 3')}`)).data.results[0].id === 'o-22-r-3', 'Hindi citation "आदेश 22 नियम 3" → O. XXII R. 3');
const o39 = (await j('GET', '/api/cpc/item/o-39-r-1')).data;
ok(o39.paras.length >= 4 && /temporary injunction/.test(o39.paras.join(' ')), 'O. XXXIX R. 1 reads in full from the official text');
const tpl = (await j('GET', '/api/templates')).data;
ok(tpl.templates.length >= 17 && tpl.templates.filter((x) => x.langs.includes('hi')).length >= 7, `${tpl.templates.length} templates, ${tpl.templates.filter((x) => x.langs.includes('hi')).length} also in Hindi`);
const caseA = jc.find((x) => x.case_no === 'CS 412/2026');
const ctx = (await j('GET', `/api/drafting/${caseA.id}`)).data;
ok(/CIVIL JUDGE \(JUNIOR DIVISION\), RAIPUR/.test(ctx.heading.en) && /व्यवहार न्यायाधीश कनिष्ठ खंड, रायपुर/.test(ctx.heading.hi), 'court heading filled in English and Hindi (Raipur)');
ok(/W\/o Robert Whitmore, aged about 42 years/.test(ctx.parties.pet.en) && ctx.labels.en.join() === 'Plaintiff,Defendant', 'cause title uses the client profile and the right party labels');
ok(ctx.next?.date && ctx.free_dates.length > 0, `next date from the calendar (${ctx.next?.date}) and ${ctx.free_dates.length} free dates offered`);
const caseB = jc.find((x) => x.case_no === 'COMS 18/2026');
const ctx2 = (await j('GET', `/api/drafting/${caseB.id}`)).data;
ok(/out of station/.test(ctx2.away_reason?.en || ''), 'adjournment reason comes from the advocate\'s outstation day');
const dl = (await j('GET', '/api/drafts')).data.drafts;
ok(dl.length >= 2 && dl.some((x) => x.lang === 'hi'), `${dl.length} saved drafts, one in Hindi`);
const newDraft = await j('POST', '/api/drafts', { case_id: caseA.id, template: 'local_commission', lang: 'en', title: 'Test local commission', fields: { points: 'test' } });
ok(newDraft.status === 200 && newDraft.data.id, 'junior saved a new draft');
ok((await j('PATCH', `/api/drafts/${newDraft.data.id}`, { body: '<p>edited</p>' })).status === 200, 'draft edited by hand and saved');
ok((await j('GET', `/api/drafts/${newDraft.data.id}`)).data.draft.body === '<p>edited</p>', 'the hand-edited text is kept');
ok((await ty('DELETE', `/api/drafts/${newDraft.data.id}`)).status !== 200, "another junior cannot delete Emily's draft");
ok((await j('DELETE', `/api/drafts/${newDraft.data.id}`)).status === 200, 'Emily deletes her own draft');
ok((await j('PATCH', `/api/people/${caseA.client_id}/profile`, { occupation: 'business' })).status === 200, "junior updates her client's drafting details");

// --- law library: other Acts, IPC converter, limitation dates, new templates
const libs = (await j('GET', '/api/library')).data.acts || [];
ok(['cpc', 'lim', 'iea', 'bns', 'bnss', 'bsa', 'nia', 'sra', 'tpa', 'hma', 'mva'].every((a) => libs.some((x) => x.id === a)), `library holds ${libs.map((x) => x.id).join(', ')}`);
ok(libs.some((x) => x.id === 'crpc') && libs.find((x) => x.id === 'bnss')?.counts.sections === 531 && libs.find((x) => x.id === 'bsa')?.counts.sections === 170, 'BNSS 531 sections, BSA 170 sections');
const lim = libs.find((x) => x.id === 'lim'), bnsA = libs.find((x) => x.id === 'bns');
ok(lim?.counts.sections === 32 && lim?.counts.articles === 137 && bnsA?.counts.sections === 358, 'Limitation Act 32 sections + 137 articles; BNS 358 sections');
const q = async (s2) => (await j('GET', `/api/library/search?q=${encodeURIComponent(s2)}`)).data;
ok((await q('condonation of delay')).results[0].id === 'lim:s-5', '"condonation of delay" → S. 5 Limitation Act');
const ipc420 = await q('IPC 420');
ok(ipc420.ipc?.rows?.[0]?.bns === '318(4)' && ipc420.results[0].id === 'bns:s-318', 'IPC 420 → BNS 318(4)');
ok((await q('धारा 302 भादंवि')).results[0].id === 'bns:s-103', 'Hindi "धारा 302 भादंवि" → BNS 103');
ok((await q('धोखाधड़ी')).results[0].id === 'bns:s-318', '"धोखाधड़ी" → BNS 318 (cheating)');
ok((await q('photocopy of the lost agreement')).results[0].id === 'bsa:s-60', '"photocopy of the lost agreement" → S. 60 BSA (current law)');
ok((await q('cheque bounce')).results[0].id === 'nia:s-138', '"cheque bounce" → S. 138 NI Act');
ok((await q('अग्रिम जमानत')).results[0].id === 'bnss:s-482', '"अग्रिम जमानत" → S. 482 BNSS (anticipatory bail)');
ok((await q('divorce by mutual consent')).results[0].id === 'hma:s-13b', '"divorce by mutual consent" → S. 13B Hindu Marriage Act');
ok((await q('accident compensation')).results[0].id === 'mva:s-166', '"accident compensation" → S. 166 Motor Vehicles Act');
ok((await q('specific performance')).results[0].id === 'sra:s-10', '"specific performance" → S. 10 Specific Relief Act');
ok((await q('notice to quit tenant')).results.slice(0, 2).some((x) => x.id === 'tpa:s-106'), '"notice to quit tenant" → S. 106 TP Act');
ok((await q('section 65b')).results[0].id === 'iea:s-65b', '"section 65b" → S. 65B Evidence Act');
ok((await q('Art. 116')).results[0].id === 'lim:a-116', '"Art. 116" → Article 116 of the Limitation Schedule');
const scoped = (await j('GET', '/api/library/search?q=section%203&act=bns')).data;
ok(scoped.results.every((x) => x.act === 'bns') && scoped.results[0].id === 'bns:s-3', 'search limited to one Act');
const a116 = (await j('GET', '/api/library/item/lim:a-116')).data;
ok(a116.rows?.length === 2 && a116.rows[1].period === 'Thirty days.', 'Art. 116(b): appeal to any other court, thirty days');
const due = (await j('GET', '/api/library/limitation?id=lim:a-116&row=1&from=2026-09-01&filed=2026-10-12')).data;
ok(due.last === '2026-10-01' && due.delay === 11, `appeal from a decree of 1 Sep 2026: last day ${due.last}, filed 12 Oct is ${due.delay} days late`);
const due3 = (await j('GET', '/api/library/limitation?id=lim:a-113&from=2023-03-15')).data;
ok(due3.last === '2026-03-15' && due3.sunday === true, 'three years from 15 Mar 2023 ends on Sunday 15 Mar 2026 (s. 4 flagged)');
ok((await j('GET', '/api/library/limitation?id=lim:s-5&from=2026-01-01')).status === 400, 'calculator refuses a section that is not an article');
const s318 = (await j('GET', '/api/library/item/bns:s-318')).data;
ok(s318.xref?.some((x) => x.ipc === '420' && /Cognizable/.test(x.nature)) && s318.templates.some((x) => x.id === 'police_complaint'), 'BNS 318 shows IPC 420, its classification and the police-complaint template');
ok((await j('GET', '/api/library/item/iea:s-65')).data.templates.some((x) => x.id === 'secondary_evidence'), 'S. 65 Evidence Act offers the secondary-evidence template');
const tpl2 = (await j('GET', '/api/templates')).data.templates.map((x) => x.id);
ok(['condonation', 'secondary_evidence', 'handwriting_expert', 'certificate_65b', 'mact_claim', 'police_complaint', 'bail', 'anticipatory_bail', 'cheque_notice', 'cheque_complaint', 'hma_maintenance'].every((x) => tpl2.includes(x)), 'eleven templates under the other Acts');
ok((await j('GET', '/api/library/item/bnss:s-483')).data.templates.some((x) => x.id === 'bail') && (await j('GET', '/api/library/item/nia:s-138')).data.templates.some((x) => x.id === 'cheque_notice'), 'BNSS 483 offers the bail draft; NI 138 the cheque notice');
ok(['iea', 'bsa'].includes(ctx.evidence_law), `drafting context picks the evidence law for the case (${ctx.evidence_law})`);
const limDraft = await j('POST', '/api/drafts', { case_id: caseA.id, template: 'condonation', provision: 'lim:s-5', lang: 'en', title: 'Test condonation', fields: { delay: '11' } });
ok(limDraft.status === 200 && (await j('GET', `/api/drafts/${limDraft.data.id}`)).data.draft.provision === 'lim:s-5', 'a draft under S. 5 Limitation Act keeps its provision');
await j('DELETE', `/api/drafts/${limDraft.data.id}`);
const dlCount = (await j('GET', `/api/cases/${caseA.id}`)).data.deadlines.length;
ok((await j('POST', `/api/cases/${caseA.id}/deadlines`, { title: 'Last day to file (Art. 116(b))', due_date: '2026-10-01' })).status === 200
  && (await j('GET', `/api/cases/${caseA.id}`)).data.deadlines.length === dlCount + 1, 'the calculated last day is added to the case as a deadline');

// --- Chhattisgarh: the Land Revenue Code, the revenue courts and their drafts
const cg = (await j('GET', '/api/library')).data.acts?.find((a) => a.id === 'cglrc');
ok(cg && cg.counts.sections >= 270 && cg.counts.rules === 68, `CG Land Revenue Code in the library (${cg?.counts.sections} sections, ${cg?.counts.rules} rules of Schedule I)`);
const mut = await q('namantaran ke liye aavedan');
ok(mut.intents?.[0]?.key === 'mutation' && mut.results[0].id === 'cglrc:s-110', 'Hinglish "namantaran ke liye aavedan" → CGLRC s. 110 (mutation)');
ok((await q('धारा 250 भू-राजस्व संहिता')).results[0]?.id === 'cglrc:s-250', 'Hindi "धारा 250 भू-राजस्व संहिता" → CGLRC s. 250');
ok((await q('khet par kabza ho gaya')).results[0]?.id === 'cglrc:s-250', '"khet par kabza ho gaya" → restoration of possession (s. 250)');
ok((await q('appeal against tahsildar order')).results.slice(0, 2).some((x) => x.id === 'cglrc:s-44'), '"appeal against tahsildar order" → s. 44 (appeal)');
const inCode = (await j('GET', `/api/library/search?q=appeal&act=cglrc`)).data.results;
ok(inCode.length > 0 && inCode.every((x) => x.act === 'cglrc'), 'search inside the Code returns only Code provisions');
const subj = (await j('GET', `/api/library/search?q=${encodeURIComponent('partition')}&acts=cglrc,lim`)).data.results;
ok(subj.length > 0 && subj.every((x) => ['cglrc', 'lim'].includes(x.act)) && subj.slice(0, 3).some((x) => x.id === 'cglrc:s-178'), 'Revenue subject: "partition" → s. 178 (not the civil suit)');
const r4 = (await j('GET', '/api/library/item/cglrc:r-4')).data;
ok(r4.cite?.full === 'Schedule I, Rule 4' && /summons/i.test(r4.paras.join(' ')), 'Schedule I rules read as "Schedule I, Rule 4"');
ok((await j('GET', '/api/library/item/cglrc:s-47')).data.paras.some((p) => /Commissioner after the expiration of sixty days/.test(p)), 'CGLRC s. 47 shows the 60-day appeal to the Commissioner');
const revT = tpl.templates.filter((x) => x.category === 'revenue');
ok(revT.length === 8 && revT.every((x) => x.langs.includes('hi')) && tpl.categories.some((c) => c.key === 'revenue'), `${revT.length} revenue-court templates, all also in Hindi`);
const allCases = (await s('GET', '/api/cases?status=all')).data.cases;
const rc = (no) => allCases.find((x) => x.case_no === no);
const tah = (await s('GET', `/api/drafting/${rc('214/A-6/2026-27').id}`)).data;
ok(tah.heading.en === 'IN THE COURT OF THE TAHSILDAR, TAHSIL RAIPUR, DISTRICT RAIPUR (C.G.)' && /तहसीलदार, तहसील रायपुर/.test(tah.heading.hi), `Tahsildar's court heading: ${tah.heading.en}`);
ok(tah.labels.hi.join() === 'आवेदक,अनावेदक' && /Kachna/.test(tah.property.en) && /कचना/.test(tah.property.hi), 'mutation case: आवेदक / अनावेदक, and the land from the case');
const brd = (await s('GET', `/api/drafting/${rc('Revision 2211/2026').id}`)).data;
ok(brd.heading.en === 'BEFORE THE BOARD OF REVENUE, CHHATTISGARH, BILASPUR' && /राजस्व मंडल, छत्तीसगढ़, बिलासपुर/.test(brd.heading.hi), 'Board of Revenue heading (Bilaspur)');
const com = (await s('GET', `/api/drafting/${rc('Second Appeal 118/2025-26').id}`)).data;
ok(/COMMISSIONER, RAIPUR DIVISION/.test(com.heading.en) && com.labels.hi.join() === 'अपीलार्थी,उत्तरवादी', "Commissioner's second appeal: अपीलार्थी / उत्तरवादी");
ok(/ADDITIONAL COLLECTOR II/.test((await s('GET', `/api/drafting/${rc('Appeal 12/2026-27').id}`)).data.heading.en), 'Additional Collector II heading');
const hc = (await s('GET', `/api/drafting/${rc('WP(C) 8841/2025').id}`)).data;
ok(hc.heading.en === 'IN THE HIGH COURT OF CHHATTISGARH AT BILASPUR', 'High Court of Chhattisgarh at Bilaspur');
ok(!/Bhopal|Madhya Pradesh/i.test(JSON.stringify([tah, brd, com, hc, ctx])), 'no Madhya Pradesh left in the demo drafts');
// --- CrPC -> BNSS, and the document index with paper-to-PDF scanning (Pro 2)
const c439 = await q('crpc 439');
ok(c439.crpc?.to?.no === '483' && c439.results[0].id === 'bnss:s-483', 'CrPC 439 → BNSS 483 (matched from the two texts)');
ok((await q('धारा 438 दं.प्र.सं.')).crpc?.to?.no === '482', 'Hindi "धारा 438 दं.प्र.सं." → BNSS 482');
ok((await j('GET', '/api/library/item/bnss:s-480')).data.crpc?.some((x) => x.no === '437'), 'BNSS 480 shows CrPC 437 as its source');
ok((await j('GET', '/api/me')).data.plan === 'pro3', 'the demo runs on Pro 3 (which includes Pro 2)');
// --- AI for drafting (Pro 3): the advocate's own key, never shown back (a real key is tested by hand, never kept in this file)
const ai0 = await j('GET', '/api/ai');
ok(ai0.status === 200 && ai0.data.hasKey === false && ai0.data.providers.some((p) => p.id === 'groq') && !('key' in ai0.data), 'AI settings: none yet, providers offered, no key field');
ok((await j('PUT', '/api/ai', { provider: 'groq', key: 'gsk_test' })).data.error === 'aiAccept', 'saving a key needs the privacy tick');
const aiBad = await j('POST', '/api/ai/test', { provider: 'groq', key: 'gsk_not_a_real_key' });
ok(aiBad.status === 502 && aiBad.data.error === 'ai' && aiBad.data.message, `a wrong key shows the provider's own words ("${aiBad.data.message}")`);
ok((await j('POST', '/api/ai/test', { provider: 'other', key: 'x', base_url: 'http://example.com/v1' })).data.error === 'aiBadUrl'
  && (await j('POST', '/api/ai/test', { provider: 'other', key: 'x', base_url: 'https://127.0.0.1/v1' })).data.error === 'aiBadUrl', '"Other" must be https on the public internet');
ok((await j('POST', '/api/ai/draft', { case_id: caseA.id, action: 'write', instruction: 'x' })).data.error === 'aiNotSet', 'no AI is used until it is set up');
ok((await cl('GET', '/api/ai')).status === 403, 'a client has no AI settings');
const png = await import('node:fs').then((fs) => fs.readFileSync(new URL('../screens/r4-03-bail.png', import.meta.url)));
const scanForm = () => {
  const fd = new FormData();
  fd.append('pages', new Blob([png], { type: 'image/png' }), 'page-1.png');
  fd.append('title', 'Test scan of a bail application');
  fd.append('folder', 'evidence');
  fd.append('doc_date', '2026-10-01');
  fd.append('lang', 'eng');
  fd.append('shared', '0');
  fd.append('meta', JSON.stringify({ device: 'Test runner', pages: [{ at: new Date().toISOString(), lat: 23.25993, lng: 77.41262, acc: 12 }] }));
  return fd;
};
const clScan = await cl('POST', `/api/cases/${caseA.id}/scans`, undefined, { form: scanForm() });
ok([403, 404].includes(clScan.status), `a client cannot scan into the case (${clScan.status})`);
const scan = await j('POST', `/api/cases/${caseA.id}/scans`, undefined, { form: scanForm() });
ok(scan.status === 200 && scan.data.id, `scan accepted as document ${scan.data.seq}`);
let scanState = null;
for (let k = 0; k < 60 && scan.data.id; k++) {
  await new Promise((ok2) => setTimeout(ok2, 2000));
  scanState = (await j('GET', `/api/documents/${scan.data.id}/status`)).data;
  if (scanState.status !== 'processing') break;
}
ok(scanState?.status === 'ready' && /^[0-9a-f]{64}$/.test(scanState.sha256 || ''), `the PDF was made (${scanState?.status}, ${scanState?.size} bytes)`);
const idx = (await j('GET', `/api/cases/${caseA.id}/index`)).data;
const sd = idx.documents.find((d) => d.id === scan.data.id);
ok(sd && sd.source === 'scan' && sd.pages === 1 && sd.folder === 'evidence' && sd.meta?.pages?.[0]?.lat === 23.25993, 'the index lists it as a 1-page scan with where it was photographed');
ok(idx.documents.every((d, i) => d.seq === i + 1), 'the index is numbered 1, 2, 3…');
ok((await j('GET', `/api/documents/${scan.data.id}/verify`)).data.ok === true, 'the stored PDF matches its fingerprint');
const pdf = await j('GET', `/api/documents/${scan.data.id}`);
ok(pdf.status === 200, 'the PDF opens');
if (idx.ocr) ok((await j('GET', `/api/cases/${caseA.id}/index/search?q=bail`)).data.hits.some((h) => h.id === scan.data.id), 'words inside the scan can be found (text recognition)');
ok((await j('PATCH', `/api/documents/${scan.data.id}`, { title: sd.title, folder: 'evidence', doc_date: '2026-10-01', exhibit: 'P-7' })).status === 200, 'exhibit mark saved');
const csv = await j('GET', `/api/cases/${caseA.id}/index.csv`);
ok(typeof csv.data === 'string' && csv.data.includes('Test scan of a bail application') && csv.data.includes('P-7'), 'the index downloads as a spreadsheet');
ok((await j('GET', `/api/drafting/${caseA.id}`)).data.documents.some((d) => d.title === 'Test scan of a bail application'), 'the list of documents draft can use the index');
// --- paper book, exhibit stamps, and who may use the private speech engine
const pdfs = (await j('GET', `/api/cases/${caseA.id}/index`)).data.documents.filter((d) => d.status === 'ready' && ['application/pdf', 'image/jpeg', 'image/png'].includes(d.mime));
ok((await cl('POST', `/api/cases/${caseA.id}/paperbook`, { ids: pdfs.map((d) => d.id) })).status === 403, 'a client cannot make a paper book');
const book = await j('POST', `/api/cases/${caseA.id}/paperbook`, { ids: pdfs.map((d) => d.id), title: 'Test paper book', position: 'bottom', stamp: true });
ok(book.status === 200 && book.data.pages >= pdfs.length && book.data.indexPages >= 1, `paper book made from ${pdfs.length} document(s): ${book.data.pages} pages + ${book.data.indexPages} index page(s)`);
const bd = (await j('GET', `/api/cases/${caseA.id}/index`)).data.documents.find((d) => d.id === book.data.id);
ok(bd && bd.source === 'bundle' && bd.folder === 'filings' && bd.pages === book.data.pages + book.data.indexPages && bd.meta?.bundle?.length === pdfs.length, 'the paper book is filed in the index under Filings');
const bp = await j('GET', `/api/documents/${book.data.id}`);
ok(bp.status === 200 && String(bp.data).startsWith('%PDF'), 'the paper book opens as a PDF');
ok((await j('GET', `/api/documents/${book.data.id}/verify`)).data.ok === true, 'the paper book matches its fingerprint');
const st = await j('GET', `/api/documents/${scan.data.id}/stamped`);
ok(st.status === 200 && String(st.data).startsWith('%PDF'), 'a copy with the exhibit stamp P-7 opens');
// --- spot photographs: each photo fingerprinted on the phone, checked by the server, kept unaltered; the report and the originals
const fsMod = await import('node:fs');
const cryptoMod = await import('node:crypto');
const house = fsMod.readFileSync(new URL('./fixtures/spot-house.jpg', import.meta.url));
const shaHex = (b) => cryptoMod.createHash('sha256').update(b).digest('hex');
ok((await cl('POST', `/api/cases/${caseA.id}/spots`, { title: 'x' })).status === 403, 'a client cannot start spot photographs');
const spot = await j('POST', `/api/cases/${caseA.id}/spots`, { title: 'House No. 27, Maple Avenue - front and east wall', address: 'House No. 27, Maple Avenue, Avanti Vihar, Raipur (C.G.)',
  lat: 21.23944, lng: 81.65131, acc: 5, how: 'here', purpose: 'To show the wall built on the eastern side', present: 'Claire Whitmore' });
ok(spot.status === 200 && spot.data.id, 'spot photographs started for the house, with its location');
const photoForm = (buf, mime, name, meta) => { const fd = new FormData(); fd.append('photo', new Blob([buf], { type: mime }), name); fd.append('meta', JSON.stringify(meta)); return fd; };
const at = new Date(Date.now() - 5000).toISOString();
const badHash = await j('POST', `/api/spots/${spot.data.id}/photos`, undefined, { form: photoForm(house, 'image/jpeg', 'photo.jpg', { sha: '0'.repeat(64), at, lat: 21.2395, lng: 81.6514, acc: 6 }) });
ok(badHash.status === 422 && badHash.data.error === 'hashMismatch', 'a photo whose SHA-256 does not match the phone\'s value is refused');
const p1 = await j('POST', `/api/spots/${spot.data.id}/photos`, undefined, { form: photoForm(house, 'image/jpeg', 'photo.jpg', { sha: shaHex(house), at, lat: 21.23951, lng: 81.65142, acc: 6, heading: 80, how: 'camera', device: 'Test runner' }) });
ok(p1.status === 200 && p1.data.n === 1 && p1.data.sha === shaHex(house) && p1.data.exif?.make === 'samsung' && p1.data.exif?.gps?.lat > 21.2, `photo 1 received and checked (camera ${p1.data.exif?.make} ${p1.data.exif?.model}, its own GPS read)`);
ok((await j('POST', `/api/spots/${spot.data.id}/photos`, undefined, { form: photoForm(house, 'image/jpeg', 'photo.jpg', { sha: shaHex(house), at }) })).data.duplicate === true, 'the same photo sent twice is kept once');
const p2 = await j('POST', `/api/spots/${spot.data.id}/photos`, undefined, { form: photoForm(png, 'image/png', 'gate.png', { sha: shaHex(png), at: new Date().toISOString(), how: 'phone', lat: 21.23931, lng: 81.65119, acc: 9 }) });
ok(p2.status === 200 && p2.data.n === 2, 'photo 2 (from the phone camera) received');
ok((await j('PATCH', `/api/spots/${spot.data.id}/photos/${p1.data.id}`, { caption: 'Front of the house from the road' })).status === 200, 'caption saved');
let sv = (await j('GET', `/api/spots/${spot.data.id}`)).data;
ok(sv.photos.length === 2 && sv.photos.every((p) => p.meta.device_sha === p.sha256 && p.meta.received) && sv.photos[0].title.includes('Front of the house'), 'both photos fingerprinted on the phone and on the server, with the server\'s own time');
const pidx = (await j('GET', `/api/cases/${caseA.id}/index`)).data.documents.find((d) => d.id === p1.data.id);
ok(pidx && pidx.source === 'photo' && pidx.folder === 'evidence' && pidx.sha256 === shaHex(house), 'each photo is a document of the case, with its SHA-256');
const rep = await j('POST', `/api/spots/${spot.data.id}/report`, { art: {} });
ok(rep.status === 200 && rep.data.pages >= 5 && rep.data.law === 'bsa', `spot evidence report made (${rep.data.pages} pages: cover, 2 photos, hash report, BSA Schedule certificate)`);
const rpdf = await j('GET', `/api/documents/${rep.data.id}`);
ok(rpdf.status === 200 && String(rpdf.data).startsWith('%PDF') && (await j('GET', `/api/documents/${rep.data.id}/verify`)).data.ok === true, 'the report opens and matches its fingerprint');
const zip = await j('GET', `/api/spots/${spot.data.id}/originals.zip`);
ok(zip.status === 200 && String(zip.data).includes(`${shaHex(house)}  spot-${spot.data.id}-photo-01.jpg`) && String(zip.data).includes('HASH-REPORT.txt'), 'originals ZIP has the files, SHA256SUMS and the hash report');
ok((await j('PATCH', `/api/spots/${spot.data.id}`, { checks: { signedA: true, bogus: true } })).status === 200, 'a court step ticked');
sv = (await j('GET', `/api/spots/${spot.data.id}`)).data;
ok(sv.set.checks.signedA === true && sv.set.checks.bogus === undefined && sv.report?.id === rep.data.id, 'the step is kept; unknown steps are ignored');
const stp = await j('GET', `/api/documents/${p1.data.id}/stamped`);
ok(stp.status === 200 || stp.status === 400, 'a photo can be opened as a stamped copy');
ok(tpl.templates.some((x) => x.id === 'photo_affidavit' && x.kind === 'affidavit' && x.langs.includes('hi')), "the photographer's affidavit template is there (English and Hindi)");
// --- everything about a photo is captured, with notes; Detective: a capture with no case, linked to a case later
const hashAlg = (alg, b) => cryptoMod.createHash(alg).update(b).digest('hex');
const pm = sv.photos.find((p) => p.id === p1.data.id).meta;
ok(pm.sha1 === hashAlg('sha1', house) && pm.md5 === hashAlg('md5', house) && pm.exif.all.some((x) => x.name === 'Model' && x.value === 'SM-A546E'), 'SHA-1 and MD5 kept too, and every EXIF tag of the camera');
ok((await j('PATCH', `/api/spots/${spot.data.id}/photos/${p1.data.id}`, { notes: 'The new wall is about 2.1 m high and 14 m long.\nBoundary stone near the gate.' })).status === 200, 'notes added to a photo');
const pn = (await j('GET', `/api/spots/${spot.data.id}`)).data.photos.find((p) => p.id === p1.data.id).meta;
ok(pn.notes.startsWith('The new wall') && pn.notes_by === 'Emily Carter' && pn.notes_at, 'the notes keep who wrote them and when');
const zip2 = String((await j('GET', `/api/spots/${spot.data.id}/originals.zip`)).data);
ok(zip2.includes('SHA1SUMS') && zip2.includes('MD5SUMS') && zip2.includes('METADATA.json') && zip2.includes(`${hashAlg('md5', house)}  spot-${spot.data.id}-photo-01.jpg`) && zip2.includes('The new wall'),
  'originals ZIP: SHA-256, SHA-1 and MD5 sums, METADATA.json with every detail and the notes');
const rep2 = await j('POST', `/api/spots/${spot.data.id}/report`, { art: {} });
ok(rep2.status === 200 && rep2.data.pages >= 6, `report made again (${rep2.data.pages} pages, with the camera data appendix)`);
const clNone = await cl('GET', '/api/spots');
ok(clNone.status === 200 && clNone.data.sets.length === 0 && (await cl('GET', `/api/spots/${spot.data.id}`)).status === 404, "a client sees none of the chamber's captures, even of her own case, unless one is given to her");
const ind = await j('POST', '/api/spots', { title: 'Plot near the canal - independent', ref_no: 'FIR No. 412/2026, PS Civil Lines', lat: 21.2501, lng: 81.6302, acc: 7, how: 'here' });
ok(ind.status === 200 && ind.data.id && ind.data.case_id === null, 'Detective: an independent capture, with only a reference number');
const ip = await j('POST', `/api/spots/${ind.data.id}/photos`, undefined, { form: photoForm(house, 'image/jpeg', 'photo.jpg', { sha: shaHex(house), at: new Date().toISOString(), lat: 21.25012, lng: 81.63031, acc: 5 }) });
ok(ip.status === 200 && ip.data.seq === null, 'a photo of an independent capture is kept outside every case index');
ok((await ty('GET', `/api/spots/${ind.data.id}`)).status === 404 && (await ty('GET', `/api/documents/${ip.data.id}`)).status === 404, "another junior cannot see someone else's independent capture or its photo");
ok((await s('GET', `/api/spots/${ind.data.id}`)).status === 200, 'the head of chamber can see it');
ok((await j('GET', '/api/spots')).data.sets.some((x) => x.id === ind.data.id && !x.case_id && x.ref_no.startsWith('FIR')), 'Detective lists it as not linked, with its reference');
const irep = await j('POST', `/api/spots/${ind.data.id}/report`, { art: {} });
ok(irep.status === 200 && (await j('GET', `/api/documents/${irep.data.id}`)).status === 200, 'its report is made and opens without a case');
ok((await j('GET', `/api/documents/${ip.data.id}/verify`)).data.ok === true, 'its photo checks against its SHA-256');
const lk = await j('POST', `/api/spots/${ind.data.id}/link`, { case_id: caseA.id });
ok(lk.status === 200 && lk.data.moved === 2, `linked to ${caseA.case_no}: ${lk.data.moved} files moved into the case`);
const afterLink = (await j('GET', `/api/cases/${caseA.id}/index`)).data.documents;
ok(afterLink.some((d) => d.id === ip.data.id && d.seq) && afterLink.some((d) => d.id === irep.data.id), "the photo and the report are now in the case's document index");
ok((await j('GET', `/api/documents/${ip.data.id}/verify`)).data.ok === true && (await j('POST', `/api/spots/${ind.data.id}/link`, { case_id: caseA.id })).status === 422, 'the moved photo still checks; it cannot be linked twice');
// --- accounts (billing): head of chamber, clerk, and advocates the head allows; a client sees their own
const bc = (await s('GET', '/api/billing/clients')).data.clients;
const claireB = bc.find((c) => c.name === 'Claire Whitmore');
ok(claireB && claireB.balance === 1675000 && claireB.paid === 1500000, `accounts: Claire owes Rs. ${claireB && claireB.balance / 100} on her case (the included postage is not charged)`);
ok((await j('GET', '/api/billing/clients')).data.error === 'noBilling', 'an advocate sees no money unless the head allows it');
const emilyId = (await j('GET', '/api/me')).data.user.id;
await s('PUT', `/api/billing/people/${emilyId}`, { billing: true });
ok((await j('GET', '/api/billing/clients')).status === 200 && (await j('GET', '/api/me')).data.user.billing === true, 'the head allows Emily; she can now see accounts');
await s('PUT', `/api/billing/people/${emilyId}`, { billing: false });
ok((await j('GET', '/api/billing/account?case=' + caseA.id)).status === 403, 'and when it is taken back, she cannot');
const items = (await s('GET', '/api/billing/items')).data.items;
ok(items.length >= 10 && items.some((i) => i.kind === 'expense' && i.name.includes('Registered post')), 'the price list has fees, services and expenses');
const postFd = new FormData();
for (const [k, val] of Object.entries({ case: caseA.id, kind: 'expense', description: 'Speed post - copy of the order to the Society', qty: 1, rate: '45', included: 'false' })) postFd.set(k, String(val));
postFd.set('proof', new Blob([house], { type: 'image/jpeg' }), 'postal-receipt.jpg');
const post = await s('POST', '/api/billing/lines', undefined, { form: postFd });
ok(post.status === 200 && post.data.amount === 4500, 'a postage charge with a photo of the postal receipt');
const payFd = new FormData();
for (const [k, val] of Object.entries({ case: caseA.id, kind: 'payment', description: 'Part payment', rate: '10000', method: 'upi', reference: 'UPI 9001' })) payFd.set(k, String(val));
const pay = await s('POST', '/api/billing/lines', undefined, { form: payFd });
ok(pay.status === 200 && /^RCT\/\d{4}-\d{2}\/0003$/.test(pay.data.receipt_no), `a payment gets the next receipt number (${pay.data.receipt_no})`);
const inv = await s('POST', '/api/billing/invoices', { case: caseA.id });
ok(inv.status === 200 && /^INV\/\d{4}-\d{2}\/0002$/.test(inv.data.no), `an invoice for the charges not yet invoiced (${inv.data.no})`);
ok((await s('POST', '/api/billing/invoices', { case: caseA.id })).data.error === 'nothingToInvoice', 'nothing is invoiced twice');
const acct = (await s('GET', `/api/billing/account?case=${caseA.id}`)).data;
const postLine = acct.lines.find((l) => l.id === post.data.id);
ok(postLine.invoice_no === inv.data.no && (await s('POST', `/api/billing/lines/${post.data.id}/void`, { reason: 'wrong' })).data.error === 'invoiced', 'an invoiced charge cannot be cancelled (a credit is given instead)');
const invPdf = await s('GET', `/api/billing/invoices/${inv.data.id}.pdf`);
ok(invPdf.status === 200 && String(invPdf.data).startsWith('%PDF'), 'the invoice is a PDF');
// a service without a case, for someone new
const mt = await s('POST', '/api/billing/matters', { service: 'notice_reply', title: 'Reply to the bank notice', name: 'Nora Whitfield', phone: '5550100888' });
ok(mt.status === 200 && mt.data.client_id, 'a service for a new client who has no case (name and mobile number)');
const mFd = new FormData();
for (const [k, val] of Object.entries({ matter: mt.data.id, kind: 'fee', description: 'Reply to a legal notice', rate: '3500' })) mFd.set(k, String(val));
const mLine = await s('POST', '/api/billing/lines', undefined, { form: mFd });
const mFd2 = new FormData();
for (const [k, val] of Object.entries({ matter: mt.data.id, kind: 'expense', description: 'Typed twice by mistake', rate: '100' })) mFd2.set(k, String(val));
const wrong = await s('POST', '/api/billing/lines', undefined, { form: mFd2 });
ok(mLine.status === 200 && (await s('POST', `/api/billing/lines/${wrong.data.id}/void`, { reason: 'entered twice' })).status === 200, 'a wrong entry is cancelled with a reason, never deleted');
const mAcc = (await s('GET', `/api/billing/account?matter=${mt.data.id}`)).data;
ok(mAcc.totals.balance === 350000 && mAcc.lines.length === 2 && mAcc.lines.some((l) => l.void && l.void_reason === 'entered twice'), 'the cancelled entry stays visible to the chamber and does not count');
// the client's view
const my = (await cl('GET', '/api/my/accounts')).data;
const myCase = my.accounts.find((x) => x.type === 'case' && x.id === caseA.id);
ok(myCase && myCase.totals.balance === 1675000 + 4500 - 1000000 && my.totals.balance === myCase.totals.balance, 'Claire sees her case account and her total');
ok(myCase.lines.some((l) => l.included && l.description.includes('Registered post')) && myCase.lines.every((l) => l.reference === null && l.by === null), 'she sees what is included at no charge; not the chamber\'s references');
ok((await cl('GET', `/api/billing/invoices/${inv.data.id}.pdf`)).status === 200 && (await cl('GET', `/api/billing/receipts/${pay.data.id}.pdf`)).status === 200
  && (await cl('GET', `/api/billing/lines/${post.data.id}/proof`)).status === 200, 'she can open her invoice, her receipt and the postal receipt photo');
ok((await cl('GET', '/api/billing/clients')).status === 403 && (await cl('GET', `/api/billing/account?matter=${mt.data.id}`)).status === 403, "she cannot see the chamber's accounts or anyone else's");
const nf = (await cl('GET', '/api/notifications')).data.notifications;
ok(nf.some((n) => n.kind === 'billing' && n.title.includes(inv.data.no)) && nf.some((n) => n.kind === 'billing' && n.title.startsWith('Payment received')), 'she is told of the invoice and the payment');
// accounts, stage 2: charges suggested from work done, UPI to the chamber's own account, payments to people, reports
const sg = (await s('GET', `/api/billing/suggestions?case=${caseA.id}`)).data.suggestions;
const sgH = sg.filter((x) => x.ref.startsWith('h:'));
ok(sgH.length >= 1 && sgH.every((x) => x.rate === 150000), `work done is suggested: ${sg.length} item(s), hearings at the price-list rate`);
const sgFd = new FormData();
for (const [k, val] of Object.entries({ case: caseA.id, kind: sgH[0].kind, description: sgH[0].description, rate: '1500', ref: sgH[0].ref, on_date: sgH[0].on_date })) sgFd.set(k, String(val));
await s('POST', '/api/billing/lines', undefined, { form: sgFd });
const sgAfter = (await s('GET', `/api/billing/suggestions?case=${caseA.id}`)).data.suggestions;
ok(!sgAfter.some((x) => x.ref === sgH[0].ref), 'once added, it is not suggested again');
if (sgAfter.length) {
  await s('POST', '/api/billing/suggestions/dismiss', { case: caseA.id, ref: sgAfter[0].ref });
  ok(!(await s('GET', `/api/billing/suggestions?case=${caseA.id}`)).data.suggestions.some((x) => x.ref === sgAfter[0].ref), 'and one marked "not billable" goes away too');
}
ok((await s('GET', '/api/billing/upi')).data.upi_id === 'colemanchamber@okdemo' && (await s('PUT', '/api/billing/upi', { upi_id: 'not a upi id' })).data.error === 'badUpi', "the chamber's UPI ID is kept, and checked");
const my2 = (await cl('GET', '/api/my/accounts')).data;
const link = my2.upiLinks[`case:${caseA.id}`];
ok(my2.upi?.id === 'colemanchamber@okdemo' && /^upi:\/\/pay\?pa=colemanchamber%40okdemo&pn=.+&am=\d+\.\d{2}&cu=INR/.test(link || ''), 'the client gets a UPI link for exactly what is due, paid to the chamber');
const qr = await cl('GET', `/api/billing/upi.svg?case=${caseA.id}`);
ok(qr.status === 200 && String(qr.data).includes('<svg'), 'and a QR code to scan');
const po = (await s('GET', '/api/billing/payouts')).data;
ok(po.payouts.some((p) => p.payee_name === 'Leon Hartley' && p.amount === 120000), "what the chamber paid Leon for the photographs is recorded (the chamber's own cost)");
const po2 = await s('POST', '/api/billing/payouts', { payee_name: 'Ravi the process server', description: 'Serving the notice on the Society', amount: '300', method: 'cash', case_id: caseA.id });
ok(po2.status === 200 && (await s('POST', `/api/billing/payouts/${po2.data.id}/void`, { reason: 'test' })).status === 200, 'a payment to someone outside the app, and cancelling one');
ok((await cl('GET', '/api/billing/payouts')).status === 403, 'clients never see what the chamber pays others');
const rep3 = (await s('GET', '/api/billing/report')).data;
ok(rep3.months.length === 12 && rep3.months.some((m) => m.collected > 0), 'month-by-month report of charges, collections and payments to others');
const billCsv = await s('GET', '/api/billing/export.csv');
ok(billCsv.status === 200 && String(billCsv.data).includes('Date,Client,Case,Service,Type') && String(billCsv.data).includes('Claire Whitmore'), 'all accounts download as a spreadsheet');
// --- the chamber's agreements: accepted by the head, with the exact versions and fingerprints
const lg = (await s('GET', '/api/legal')).data;
ok(lg.region === 'india' && lg.docs.map((d) => d.id).join() === 'terms,dpa-india,privacy,subprocessors' && lg.docs.every((d) => /^[0-9a-f]{64}$/.test(d.sha256)), 'agreements for India, each with its fingerprint');
const lgEu = (await s('GET', '/api/legal?region=europe')).data;
ok(lgEu.docs.some((d) => d.id === 'dpa-europe') && lgEu.region === 'europe', 'the European agreement (EU/EEA, UK, Switzerland) can be read before choosing it');
ok((await j('POST', '/api/legal/accept', { region: 'india', confirm: true })).status === 403, 'only the head of chamber accepts');
ok((await s('POST', '/api/legal/accept', { region: 'india', confirm: true, seen: { terms: 'x' } })).data.error === 'legalChanged', 'acceptance must be of the exact texts shown');
const lgOk = await s('POST', '/api/legal/accept', { region: 'india', confirm: true, seen: Object.fromEntries(lg.docs.map((d) => [d.id, d.sha256])) });
ok(lgOk.status === 200 && lgOk.data.complete && lgOk.data.docs.every((d) => d.current && d.accepted.by === 'Richard Coleman'), 'the head accepts; the record shows who and which versions');
const legalPage = await fetch(`${BASE}/legal/dpa-india.html`).then((r) => r.text());
ok(legalPage.includes('section 132') && legalPage.includes('Digital Personal Data Protection Act'), 'the India agreement is published at /legal/');
// --- someone given a photo job (no title, only a name): sees only the captures assigned to them; does the photographs, notes and report
const dt = session();
await dt('POST', '/api/auth/demo', { as: 'detective' });
const dme = (await dt('GET', '/api/me')).data;
ok(dme.user.role === 'detective' && dme.user.name === 'Leon Hartley' && !dme.lawyers, 'Leon Hartley signs in (no chamber list)');
const denied = await Promise.all(['/api/cases', `/api/cases/${caseA.id}`, '/api/hearings', `/api/cases/${caseA.id}/index`, '/api/library', `/api/documents/${scan.data.id}/stamped`].map((u) => dt('GET', u)));
ok(denied.every((r) => r.status === 403), "a detective cannot open cases, the diary, the index, the library or the case's documents");
ok((await dt('GET', `/api/documents/${scan.data.id}`)).status === 404, "a detective cannot open a case document that is not part of their job");
const dl2 = (await dt('GET', '/api/spots')).data.sets;
const job = dl2.find((x) => x.mine && x.title.startsWith('House No. 27'));
ok(job && dl2.every((x) => x.mine) && job.brief && job.due_date, 'the detective sees only the job assigned to him, with its brief and due date');
const jv = (await dt('GET', `/api/spots/${job.id}`)).data;
ok(jv.field === true && jv.case && jv.case.id === null && jv.assigned_by?.name === 'Emily Carter', "his view of the job: the case number, but no way into the case file");
const dph = await dt('POST', `/api/spots/${job.id}/photos`, undefined, { form: photoForm(house, 'image/jpeg', 'photo.jpg', { sha: shaHex(house), at: new Date().toISOString(), lat: 21.2297, lng: 81.6741, acc: 8,
  aim: { at: new Date(Date.now() - 20000).toISOString(), lat: 21.2297, lng: 81.6741, acc: 8, heading: 92 }, model: 'OnePlus 11R', os: 'Android 14' }) });
ok(dph.status === 200, 'the detective sends a photograph to the job');
ok((await dt('GET', `/api/documents/${dph.data.id}`)).status === 200, 'and can open his own photograph');
await dt('PATCH', `/api/spots/${job.id}`, { checks: { signedA: true } });
ok(!(await dt('GET', `/api/spots/${job.id}`)).data.set.checks.signedA, 'he cannot tick the court steps (the lawyer does)');
ok((await dt('POST', `/api/spots/${job.id}/assign`, { user_id: null })).status === 403 && (await dt('GET', '/api/spots/people')).status === 403, 'he cannot assign or reassign');
const djr = await dt('POST', `/api/spots/${job.id}/report`, { art: {} });
ok(djr.status === 200 && (await dt('GET', `/api/documents/${djr.data.id}`)).status === 200, 'he makes the report for the job');
const dphm = (await j('GET', `/api/spots/${job.id}`)).data.photos[0].meta;
ok(dphm.aim?.heading === 92 && dphm.model === 'OnePlus 11R', 'the compass when the camera was opened and the real phone model are recorded');
ok(!dme.user.title && dme.jobs === 2, 'the person taking the photographs has no title, only a name (and two jobs: photos and a registry search)');
const ppl = (await j('GET', `/api/spots/people?spot=${spot.data.id}`)).data.people;
ok(ppl.every((p) => p.name && !('role' in p) && !('title' in p)) && ppl.some((p) => p.name === 'Leon Hartley' && p.group === 'others')
  && ppl.some((p) => p.name === 'Frank Doyle' && p.group === 'chamber') && ppl.some((p) => p.name === 'Claire Whitmore' && p.group === 'client'),
'a lawyer can give the job to anyone, listed by name only: the chamber, the client of the case, people added before');
const asg = await j('POST', `/api/spots/${spot.data.id}/assign`, { user_id: ppl.find((p) => p.name === 'Leon Hartley').id, brief: 'Photograph the eastern wall again from the road', due_date: today });
ok(asg.status === 200 && asg.data.name === 'Leon Hartley', 'Emily gives her own capture to Leon Hartley');
const dn = (await dt('GET', '/api/notifications')).data.notifications;
ok(dn.some((n) => n.kind === 'assigned' && n.link === `#/detective/${spot.data.id}`), 'he is told at once');
ok((await dt('GET', '/api/spots')).data.sets.some((x) => x.id === spot.data.id && x.mine), 'and finds it in his list');
// someone new: a name and a mobile number are enough
const np = await j('POST', `/api/spots/${spot.data.id}/assign`, { name: 'Rosa Delgado', phone: '555-010-0777', brief: 'Photograph the wall from the lane behind', due_date: today });
ok(np.status === 200 && np.data.added === true && np.data.name === 'Rosa Delgado', 'or to someone new, with only a name and a mobile number');
ok((await dt('GET', `/api/spots/${spot.data.id}`)).status === 404, 'given to someone else, Leon can no longer open it');
const rs = session();
const rotp = await rs('POST', '/api/auth/otp/send', { phone: '5550100777' });
ok(rotp.status === 200 && (await rs('POST', '/api/auth/otp/verify', { phone: '5550100777', code: rotp.data.demoCode })).status === 200, 'she signs in with that mobile number and a one-time code');
const rme = (await rs('GET', '/api/me')).data;
ok(rme.user.name === 'Rosa Delgado' && !rme.user.title && rme.jobs === 1, 'she has no title, only her name, and one job');
ok((await rs('GET', '/api/spots')).data.sets.map((x) => x.id).join() === String(spot.data.id) && (await rs('GET', '/api/cases')).status === 403, 'she sees that job and nothing else of the chamber');
ok((await j('POST', `/api/spots/${spot.data.id}/assign`, { name: 'Somebody', phone: '5550100777' })).data.name === 'Rosa Delgado', 'the same number again is the same person');
ok((await j('POST', `/api/spots/${spot.data.id}/assign`, { name: 'Nobody', phone: '12345' })).status === 422, 'a mobile number must have 10 digits');
// the client of the case
const toCl = await j('POST', `/api/spots/${spot.data.id}/assign`, { user_id: ppl.find((p) => p.group === 'client').id, brief: 'Take a photo of the wall from your gate' });
ok(toCl.status === 200 && (await rs('GET', `/api/spots/${spot.data.id}`)).status === 404, 'or to the client of the case');
const cme = (await cl('GET', '/api/me')).data, cls = (await cl('GET', '/api/spots')).data.sets;
ok(cme.jobs === 1 && cls.length === 1 && cls[0].id === spot.data.id && cls[0].mine, 'the client sees only the job given to her, not the other captures of her case');
ok((await cl('GET', `/api/spots/${job.id}`)).status === 404 && (await cl('POST', '/api/spots', { title: 'Mine' })).status === 403, 'she cannot open another capture of her case, or start one');
const house3 = Buffer.concat([house, Buffer.from('taken by the client')]);
const cph = await cl('POST', `/api/spots/${spot.data.id}/photos`, undefined, { form: photoForm(house3, 'image/jpeg', 'photo.jpg', { sha: shaHex(house3), at: new Date().toISOString(), lat: 21.2297, lng: 81.6741, acc: 9 }) });
ok(cph.status === 200 && !cph.data.duplicate && (await cl('GET', `/api/documents/${cph.data.id}`)).status === 200, 'she sends a photograph and can open it');
ok((await j('GET', `/api/spots/${spot.data.id}`)).data.photos.some((p) => p.id === cph.data.id && p.by_name === 'Claire Whitmore'), "the lawyer sees it in the capture, under the client's name");
ok((await j('POST', `/api/spots/${spot.data.id}/assign`, { user_id: null })).status === 200 && (await cl('GET', `/api/spots/${spot.data.id}`)).status === 404
  && (await cl('GET', '/api/me')).data.jobs === 0, 'when it is taken back, she can no longer open it');
const dind = await dt('POST', '/api/spots', { title: 'Something he noticed', case_id: caseA.id });
ok(dind.status === 200 && dind.data.case_id === null, 'a detective can start his own capture, but never inside a case');
ok((await j('GET', '/api/asr/auth')).status === 204, 'a lawyer may use the private speech engine');
ok((await cl('GET', '/api/asr/auth')).status === 403, 'a client may not use the private speech engine');
ok((await session()('GET', '/api/asr/auth')).status === 401, 'nobody signed out may use it');
ok((await session()('GET', '/asr/')).status === 401, 'the speech engine behind nginx refuses a signed-out visitor');
const asrGate = (await j('GET', '/asr/')).status;
ok([400, 426].includes(asrGate), `the speech engine admits a lawyer (plain request answered ${asrGate}: it wants a WebSocket)`);
ok((await s('POST', '/api/demo/plan', { plan: 'free' })).status === 200 && (await j('GET', '/api/me')).data.plan === 'free', 'head of chamber switches the demo to the free E-Diary');
const gated = await j('GET', '/api/cpc/search?q=injunction');
ok(gated.status === 402 && gated.data.error === 'plan', 'on the free plan the CPC search is refused (paid feature)');
ok((await j('GET', '/api/library')).status === 402, 'on the free plan the law library is refused too');
ok((await j('GET', `/api/cases/${caseA.id}/index`)).status === 402, 'on the free plan the document index (Pro 2) is refused');
ok((await j('GET', '/api/asr/auth')).status === 402, 'on the free plan the private speech engine is refused');
ok((await j('GET', '/api/cases')).status === 200, 'on the free plan the diary still works');
ok((await s('POST', '/api/demo/plan', { plan: 'pro' })).status === 200 && (await j('GET', '/api/cpc/search?q=injunction')).status === 200, 'back on the paid plan');

// --- reminders, then put the demo back as it was
const rr = await s('POST', '/api/demo/run-reminders');
ok(rr.status === 200, `reminder run: ${rr.data.created} new notification(s)`);
const reset = await s('POST', '/api/demo/reset');
ok(reset.status === 200, `demo reset (first reminder pass: ${reset.data.created})`);
const cl2 = session();
const otp2 = await cl2('POST', '/api/auth/otp/send', { phone: '5550100001' });
await cl2('POST', '/api/auth/otp/verify', { phone: '5550100001', code: otp2.data.demoCode });
ok((await cl2('GET', '/api/me')).data.needsConsent === true, 'after the reset Claire sees the consent screen again');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
