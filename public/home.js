/* The Lawyer's Diary - home page */
(async () => {
  const { $, esc, api, inr, PLAN } = LD;
  try {
    const info = await api('GET', '/api/platform/info');
    $('#plans').innerHTML = info.plans.map((p) => {
      const d = PLAN[p.id];
      return `<div class="card plan ${p.id === 'pro2' ? 'best' : ''}" data-badge="Most chosen"><h3>${esc(d.name)}</h3><p>${esc(d.tag)}</p>
        <div class="price">${inr(p.price)}<small> / month</small></div>
        <ul>${d.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>
        <a class="btn ${p.id === 'pro2' ? 'gold' : 'primary'}" href="/register?plan=${p.id}">Choose ${esc(d.name)}</a></div>`;
    }).join('');
    $('#gst').textContent = info.gst_note || '';
    if (info.demo_url) document.querySelectorAll('.demo-link').forEach((a) => { a.href = info.demo_url; });
    if (info.support_email) $('#support').innerHTML = `Questions: <a href="mailto:${esc(info.support_email)}">${esc(info.support_email)}</a>`;
  } catch { $('#plans').innerHTML = '<p class="muted">Prices are shown when you register.</p>'; }
})();
