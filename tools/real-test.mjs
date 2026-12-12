// Real-account check for The Lawyer's Diary (DEMO_MODE=off, empty database):
// set up the chamber, add a team member, a case, and outsourced services given to an outside professional.
// Run:  node tools/real-test.mjs http://127.0.0.1:4199
const BASE = process.argv[2] || 'http://127.0.0.1:4199';
let passed = 0, failed = 0;
const ok = (cond, msg) => { if (cond) passed++; else failed++; console.log(`${cond ? '  ok  ' : '  FAIL'} ${msg}`); };
function session() {
  let cookie = '';
  return async (method, path, body) => {
    const headers = { 'X-Diary': '1' };
    if (cookie) headers.Cookie = cookie;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const r = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const set of r.headers.getSetCookie()) { const [nv] = set.split(';'); if (nv.startsWith('ld_session=')) cookie = nv; }
    const data = (r.headers.get('content-type') || '').includes('json') ? await r.json() : await r.text();
    return { status: r.status, data };
  };
}
const stamp = Date.now().toString().slice(-6);
const head = session(), anon = session(), junior = session(), vendor = session();

const meta = (await anon('GET', '/api/meta')).data;
ok(meta.demo === false && meta.setup === true, 'empty real diary offers "Set up your chamber"');
ok(!meta.demoLogins, 'no demo logins in real mode');
ok((await anon('POST', '/api/auth/setup', { name: 'A', email: 'bad', password: 'x', chamber_name: '' })).status === 422, 'setup rejects bad input');
ok((await anon('POST', '/api/auth/setup', { name: 'Test Head', email: `head${stamp}@example.com`, password: 'short', chamber_name: 'Test Chamber' })).data.error === 'weakPassword', 'setup needs 8-char password');
const su = await head('POST', '/api/auth/setup', { name: 'Test Head', email: `head${stamp}@example.com`, password: 'Secret-pass-1', chamber_name: 'Test Chamber', city: 'Raipur', phone: '9000000001' });
ok(su.status === 200, 'head of chamber account created and signed in');
ok((await anon('POST', '/api/auth/setup', { name: 'Intruder', email: 'x@example.com', password: 'Secret-pass-2', chamber_name: 'X' })).status === 403, 'second setup refused');
ok((await anon('GET', '/api/meta')).data.setup === false, 'setup offer gone');
const me = (await head('GET', '/api/me')).data;
ok(me.user.role === 'senior' && me.chamber.name === 'Test Chamber', 'signed in as head of chamber of Test Chamber');
ok((await anon('POST', '/api/auth/login', { email: `head${stamp}@example.com`, password: 'Secret-pass-1' })).status === 200, 'password login works');
ok((await anon('POST', '/api/auth/login', { email: `head${stamp}@example.com`, password: 'wrong-pass' })).status === 401, 'wrong password refused');

// team
const tm = await head('POST', '/api/team', { role: 'junior', name: 'Jun Advocate', email: `jun${stamp}@example.com`, password: 'Junior-pass-1' });
ok(tm.status === 200, 'junior added to the team');
ok((await head('POST', '/api/team', { role: 'junior', name: 'Dup', email: `jun${stamp}@example.com`, password: 'Junior-pass-1' })).status === 409, 'duplicate email refused');
ok((await head('GET', '/api/team')).data.team.length === 2, 'team lists 2 people');
ok((await junior('POST', '/api/auth/login', { email: `jun${stamp}@example.com`, password: 'Junior-pass-1' })).status === 200, 'junior signs in');
ok((await junior('POST', '/api/team', { role: 'clerk', name: 'X', email: 'c@example.com', password: 'Clerk-pass-11' })).status === 403, 'junior cannot add people');
ok((await junior('POST', '/api/me/password', { current: 'Junior-pass-1', password: 'Junior-pass-2' })).status === 200, 'junior changes own password');
ok((await anon('POST', '/api/auth/login', { email: `jun${stamp}@example.com`, password: 'Junior-pass-2' })).status === 200, 'new password works');

// a case
const cs = await head('POST', '/api/cases', { case_no: `CS ${stamp}/2026`, court: 'Civil Judge, Raipur', petitioner: 'Ramesh Kumar', respondent: 'Suresh Kumar',
  case_type: 'Civil suit', lawyer_id: me.user.id, client_name: 'Ramesh Kumar', client_phone: '9000000002' });
ok(cs.status === 200, `case created (${cs.status} ${JSON.stringify(cs.data).slice(0, 120)})`);
const caseId = cs.data.id || (cs.data.case && cs.data.case.id);

// services
const types = (await head('GET', '/api/services/types')).data;
for (const k of ['rti', 'consult', 'handwriting', 'registry_search', 'registry_copy', 'registration']) ok(types.types.some((x) => x.id === k), `service type: ${k}`);
ok(types.types.length >= 20, `${types.types.length} service types in the catalogue`);
const filed = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const rti = await head('POST', '/api/services', { kind: 'rti', title: 'Mutation file copy from Tehsil', case_id: caseId,
  details: { authority: 'Tehsildar, Raipur', info: 'Copies of mutation file 12/2024', filed_on: filed }, name: 'Vikram Vendor', phone: '9000000003', brief: 'File online' });
ok(rti.status === 200, 'RTI created and given to a new outside person');
const due = new Date(`${filed}T00:00:00Z`); due.setUTCDate(due.getUTCDate() + 30);
ok(rti.data.job.due_date === due.toISOString().slice(0, 10), 'RTI due date = filing + 30 days');
const reg = await head('POST', '/api/services', { kind: 'registration', title: 'Sale deed - plot 4', details: { deed: 'Sale deed', executed_on: filed } });
ok(reg.status === 200 && reg.data.job.due_date, 'registration created with 4-month due date');
for (const k of ['consult', 'handwriting', 'registry_search', 'registry_copy']) ok((await head('POST', '/api/services', { kind: k, title: `Test ${k}`, case_id: caseId })).status === 200, `${k} created`);
ok((await head('POST', '/api/services', { kind: 'nope', title: 'x' })).status === 422, 'unknown service refused');

// the outside person signs in with their mobile and sees only their job
const otp = (await vendor('POST', '/api/auth/otp/send', { phone: '9000000003' })).data;
ok(otp.error === 'noSms', 'no mobile-code sign-in outside the demo (there is no SMS)');
if (otp.demoCode) {
  ok((await vendor('POST', '/api/auth/otp/verify', { phone: '9000000003', code: otp.demoCode })).status === 200, 'vendor signed in');
  const vj = (await vendor('GET', '/api/services')).data.jobs;
  ok(vj.length === 1 && vj[0].kind === 'rti', 'vendor sees only the RTI given to them');
  ok((await vendor('PUT', `/api/services/${vj[0].id}`, { status: 'waiting', ref_no: 'TEH/R/2026/77', result: 'Filed online' })).status === 200, 'vendor updates status and ref no.');
  ok((await vendor('PUT', `/api/services/${vj[0].id}`, { title: 'hijack' })).status === 403, 'vendor cannot change the job itself');
  ok((await vendor('GET', '/api/cases')).status === 403, 'vendor cannot see cases');
} else console.log('  (no on-screen code in real mode: SMS not configured, vendor sign-in skipped)');

// accounts
const os = (await head('GET', '/api/billing/outsource')).data;
const sj = os.jobs.find((j) => j.key === `svc:${rti.data.id}`);
ok(sj && sj.label === 'RTI application', 'service appears in Accounts > Outsource');
ok((await head('PUT', `/api/billing/outsource/svc/${rti.data.id}`, { fee: 500, costs: 10 })).status === 200, 'fee set');
ok((await head('POST', `/api/billing/outsource/svc/${rti.data.id}/pay`, { amount: 510 })).status === 200, 'vendor paid');
ok((await head('POST', `/api/billing/outsource/svc/${rti.data.id}/charge`, { amount: 510 })).status === 200, 'charged to client');
const sj2 = (await head('GET', '/api/billing/outsource')).data.jobs.find((j) => j.key === `svc:${rti.data.id}`);
ok(sj2.paid === 51000 && sj2.charged === 51000 && sj2.due === 0, 'paid and charged amounts add up');
ok((await head('DELETE', `/api/services/${rti.data.id}`)).data.error === 'hasMoney', 'cannot delete a job with money on it');
ok((await head('DELETE', `/api/services/${reg.data.id}`)).status === 200, 'job without money deleted');
ok((await junior('GET', '/api/services')).data.jobs.length === 0, 'junior sees no services on cases that are not theirs');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
