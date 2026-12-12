/* LawSap - home page */
(async () => {
  const { $, esc, api, inr, PLAN, setRegion, applyRegion } = LD;
  try {
    const info = await api('GET', '/api/platform/info');
    const R = setRegion(info.region);
    applyRegion();
    const open = R.registration !== false;
    if (R.id !== 'india') { document.title = `LawSap — hearings, matters and practice management for law firms in the ${R.country}`; $('#dpa-link').href = R.id === 'us' ? '/legal/dpa-us.html' : '/legal/dpa-europe.html'; }
    if (!open) {
      document.querySelectorAll('.intl-soon').forEach((el) => { el.hidden = false; });
      document.querySelectorAll('a[href^="/register"]').forEach((a) => { a.textContent = 'Opening soon'; a.removeAttribute('href'); a.classList.add('disabled'); });
    }
    $('#plans').innerHTML = info.plans.map((p) => {
      const d = PLAN[p.id];
      return `<div class="card plan ${p.id === 'pro2' ? 'best' : ''}" data-badge="Most chosen"><h3>${esc(d.name)}</h3><p>${esc(d.tag)}</p>
        <div class="price">${inr(p.price)}<small> / month</small></div>
        <ul>${d.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>${d.note ? `<p class="tiny muted">${esc(d.note)}</p>` : ''}
        ${open ? `<a class="btn ${p.id === 'pro2' ? 'gold' : 'primary'}" href="/register?plan=${p.id}">Choose ${esc(d.name)}</a>` : '<span class="btn disabled">Opening soon</span>'}</div>`;
    }).join('');
    $('#gst').textContent = info.gst_note || '';
    if (info.demo_url) document.querySelectorAll('.demo-link').forEach((a) => { a.href = info.demo_url; });
    if (info.support_email) $('#support').innerHTML = `Questions: <a href="mailto:${esc(info.support_email)}">${esc(info.support_email)}</a>`;
  } catch { $('#plans').innerHTML = '<p class="muted">Prices are shown when you register.</p>'; }
})();
