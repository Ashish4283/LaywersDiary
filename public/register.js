/* LawSap - register page */
(async () => {
  const { $, esc, api, inr, PLAN, setRegion, applyRegion } = LD;
  const info = await api('GET', '/api/platform/info');
  const R = setRegion(info.region);
  applyRegion();
  if (R.registration === false) {
    $('#f').outerHTML = `<div class="card"><h3>Opening soon in the ${esc(R.country)}</h3><p>LawSap is preparing its ${esc(R.country)} service, with terms written for ${esc(R.country)} law. Registration opens when it is ready.</p>
      <p><a class="btn primary" href="/home">Back to the home page</a></p></div>`;
    return;
  }
  const want = new URLSearchParams(location.search).get('plan');
  $('#plan').innerHTML = info.plans.map((p) => `<option value="${p.id}" ${p.id === (want || 'pro2') ? 'selected' : ''}>${esc(PLAN[p.id].name)} — ${inr(p.price)} a month</option>`).join('');
  const note = () => { $('#plan-note').textContent = `${PLAN[$('#plan').value].tag}. ${info.gst_note || ''}`; };
  $('#plan').onchange = note; note();
  $('#docs').innerHTML = info.docs.map((d) => `<li><a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.title)}</a> <span class="muted">(version ${esc(d.version)})</span></li>`).join('');
  const IDENTITY = {
    advocate: 'I am an advocate enrolled with the State Bar Council named above and entitled to practise, and the details I have given are true.',
    consultant: 'I am not registering as an advocate. I will not use the Service to hold myself or anyone else out as an advocate, or to give any service that the law reserves to advocates, and the details I have given are true.',
    manager: 'I manage this chamber or firm with the authority of its owners. I am not registering as an advocate, I will not use the Service to hold myself or anyone else out as one, and the details I have given are true.',
  };
  const NOTE = { advocate: '', consultant: 'No enrolment number is needed. Advocates you add to your team keep their own professional duties.', manager: 'No enrolment number is needed. You can add the chamber\'s advocates to the team after it is created.' };
  const head = () => {
    const v = $('#head').value, adv = v === 'advocate';
    document.querySelectorAll('.adv-only').forEach((el) => { el.hidden = !adv; el.querySelectorAll('input').forEach((i) => { i.required = adv; }); });
    $('#identity-text').textContent = IDENTITY[v]; $('#head-note').textContent = NOTE[v];
  };
  $('#head').onchange = head; head();
  const seen = Object.fromEntries(info.docs.map((d) => [d.id, d.sha256]));
  $('#f').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target, err = $('#err');
    err.textContent = '';
    const decl = Object.fromEntries(['identity', 'authority', 'terms', 'ratings', 'fiduciary', 'noguarantee'].map((k) => [k, f[k].checked]));
    const body = Object.fromEntries(['chamber', 'city', 'state', 'plan', 'head_type', 'name', 'enrolment', 'bar_council', 'email', 'phone', 'password'].map((k) => [k, f[k].value.trim()]));
    if (!f.reportValidity()) return;
    if (!Object.values(decl).every(Boolean)) { err.textContent = 'Please tick every declaration to continue.'; return; }
    $('#go').disabled = true;
    try { await api('POST', '/api/platform/register', { ...body, declarations: decl, seen }); location.href = '/account?new=1'; }
    catch (x) { err.textContent = x.message; $('#go').disabled = false; }
  };
})();
