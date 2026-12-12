/* The Lawyer's Diary - register page */
(async () => {
  const { $, esc, api, inr, PLAN } = LD;
  const info = await api('GET', '/api/platform/info');
  const want = new URLSearchParams(location.search).get('plan');
  $('#plan').innerHTML = info.plans.map((p) => `<option value="${p.id}" ${p.id === (want || 'pro2') ? 'selected' : ''}>${esc(PLAN[p.id].name)} — ${inr(p.price)} a month</option>`).join('');
  const note = () => { $('#plan-note').textContent = `${PLAN[$('#plan').value].tag}. ${info.gst_note || ''}`; };
  $('#plan').onchange = note; note();
  $('#docs').innerHTML = info.docs.map((d) => `<li><a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.title)}</a> <span class="muted">(version ${esc(d.version)})</span></li>`).join('');
  const seen = Object.fromEntries(info.docs.map((d) => [d.id, d.sha256]));
  $('#f').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target, err = $('#err');
    err.textContent = '';
    const decl = Object.fromEntries(['advocate', 'authority', 'terms', 'ratings', 'fiduciary', 'noguarantee'].map((k) => [k, f[k].checked]));
    const body = Object.fromEntries(['chamber', 'city', 'state', 'plan', 'name', 'enrolment', 'bar_council', 'email', 'phone', 'password'].map((k) => [k, f[k].value.trim()]));
    if (!f.reportValidity()) return;
    if (!Object.values(decl).every(Boolean)) { err.textContent = 'Please tick every declaration to continue.'; return; }
    $('#go').disabled = true;
    try { await api('POST', '/api/platform/register', { ...body, declarations: decl, seen }); location.href = '/account?new=1'; }
    catch (x) { err.textContent = x.message; $('#go').disabled = false; }
  };
})();
