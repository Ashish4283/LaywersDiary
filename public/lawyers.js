/* LawSap - Find a lawyer */
(() => {
  const { $, esc, api, setRegion, applyRegion } = LD;
  const res = $('#results'), more = $('#more'), sf = $('#sf');
  const ICON = {
    family: '<path d="M7 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM17 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 21a5 5 0 0 1 10 0M12 21a5 5 0 0 1 10 0"/>',
    property: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
    criminal: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>',
    corporate: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/>',
    employment: '<circle cx="12" cy="7" r="4"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>',
    cheque: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 14h6M15 10h3"/>',
    consumer: '<path d="M6 6h15l-2 9H8z"/><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M6 6 5 3H2"/>',
    civil: '<path d="M12 3v18M5 7h14M7 7l-3 7a3 3 0 0 0 6 0zM17 7l-3 7a3 3 0 0 0 6 0z"/>',
    ip: '<circle cx="12" cy="12" r="9"/><path d="M15 9.5a3.5 3.5 0 1 0 0 5"/>',
    cyber: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    tax: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
    immigration: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    injury: '<path d="M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10z"/>',
  };
  const AREAS = {
    india: [['Family & divorce', 'family', 'family'], ['Property & land', 'property', 'property'], ['Criminal & bail', 'criminal', 'criminal'], ['Cheque bounce', 'cheque', 'cheque'],
      ['Civil suits', 'civil', 'civil'], ['Consumer', 'consumer', 'consumer'], ['Labour & service', 'labour', 'employment'], ['Company & business', 'corporate', 'corporate'], ['Cyber crime', 'cyber', 'cyber'], ['Tax & GST', 'tax', 'tax']],
    us: [['Family & divorce', 'family', 'family'], ['Real estate', 'property', 'property'], ['Criminal defense', 'criminal', 'criminal'], ['Personal injury', 'injury', 'injury'],
      ['Employment', 'employment', 'employment'], ['Business & contracts', 'corporate', 'corporate'], ['Immigration', 'immigration', 'immigration'], ['IP & trademarks', 'ip', 'ip'], ['Estate planning', 'estate', 'family'], ['Tax', 'tax', 'tax']],
    uk: [['Family & divorce', 'family', 'family'], ['Property & conveyancing', 'property', 'property'], ['Criminal defence', 'criminal', 'criminal'], ['Employment', 'employment', 'employment'],
      ['Wills & probate', 'probate', 'family'], ['Business & commercial', 'corporate', 'corporate'], ['Immigration', 'immigration', 'immigration'], ['Personal injury', 'injury', 'injury'], ['Landlord & tenant', 'tenancy', 'property'], ['IP', 'ip', 'ip']],
  };
  const QUICK = {
    india: ['Divorce by mutual consent', 'Cheque bounce notice', 'Bail application', 'Property partition', 'Builder delayed my flat', 'Wrongful termination'],
    us: ['DUI charge', 'Uncontested divorce', 'Car accident claim', 'Unpaid wages', 'Green card', 'Start an LLC'],
    uk: ['Unfair dismissal', 'Landlord deposit dispute', 'Divorce and finances', 'Contest a will', 'Visa application', 'Debt claim'],
  };
  const svg = (k, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON[k] || ICON.civil}</svg>`;
  const PIN = '<path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>';
  const CAL = '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>';
  const LANG = '<path d="M4 5h8M8 3v2M6 5c0 4 3 7 6 8M10 5c-1 4-4 7-7 8"/><path d="m13 21 4-9 4 9M14.5 18h5"/>';
  const CHECK = '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>';
  const ic = (p) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
  const initial = (n) => esc(String(n || '?').replace(/^(adv\.?|advocate|mr\.?|ms\.?|mrs\.?|dr\.?)\s+/i, '').slice(0, 1).toUpperCase());
  const avatar = (l) => (l.has_photo ? `<img class="dx-av" src="/api/public/photo/${encodeURIComponent(l.handle)}" alt="" loading="lazy">` : `<div class="dx-av" aria-hidden="true">${initial(l.name)}</div>`);
  const now = new Date().getFullYear();
  let REG = 'india', page = 0;
  const F = { area: new Set(), city: new Set(), court: new Set(), lang: new Set() };

  const card = (l) => {
    const areas = (l.areas || '').split(',').map((a) => a.trim()).filter(Boolean);
    const rv = l.reviews || {};
    return `<article class="dx-card">
      <a href="/@${esc(l.handle)}" tabindex="-1">${avatar(l)}</a>
      <div>
        <h3><a href="/@${esc(l.handle)}">${esc(l.name)}</a>${l.enrolled ? `<span class="dx-badge" title="${REG === 'india' ? 'Enrolment number on the profile' : 'Bar number on the profile'}">${ic(CHECK)}${REG === 'india' ? 'Enrolment on record' : 'Bar no. on record'}</span>` : ''}</h3>
        ${l.headline ? `<p class="dx-head">${esc(l.headline)}</p>` : ''}
        <div class="dx-meta">${l.city || l.state ? `<span>${ic(PIN)}${esc([l.city, l.state].filter(Boolean).join(', '))}</span>` : ''}
          ${l.since_year ? `<span>${ic(CAL)}${now - l.since_year} years in practice</span>` : ''}
          ${l.languages ? `<span>${ic(LANG)}${esc(l.languages)}</span>` : ''}</div>
        <div class="dx-tags">${areas.slice(0, 4).map((a) => `<span>${esc(a)}</span>`).join('')}${areas.length > 4 ? `<span class="more">+${areas.length - 4} more</span>` : ''}</div>
        <p class="dx-rate" style="margin:10px 0 0">${rv.n ? `<span class="dx-stars">★</span><b>${rv.avg}</b><span class="muted">· ${rv.n} client ${rv.n === 1 ? 'review' : 'reviews'}</span>` : '<span class="muted">No client reviews yet</span>'}</p>
      </div>
      <div class="dx-act"><a class="b p sm" href="/@${esc(l.handle)}#contact">Contact</a><a class="b sm" href="/@${esc(l.handle)}">View profile</a></div>
    </article>`;
  };
  const skel = () => Array.from({ length: 3 }, () => `<article class="dx-card skel"><div class="dx-av sk"></div><div><div class="sk" style="width:40%;height:20px"></div><div class="sk" style="width:70%"></div><div class="sk" style="width:55%"></div></div><div></div></article>`).join('');

  function params() {
    const p = new URLSearchParams();
    const q = sf.q.value.trim(), city = sf.city.value.trim();
    // the search box and the ticked filters together
    const qs = [q, ...F.area].filter(Boolean).join(' ');
    if (qs) p.set('q', qs);
    const cities = [city, ...F.city].filter(Boolean);
    if (cities.length) p.set('city', cities[0]);
    if (F.court.size) p.set('court', [...F.court][0]);
    if (F.lang.size) p.set('lang', [...F.lang][0]);
    if ($('#f-years').value) p.set('years', $('#f-years').value);
    if (!$('#sortbox').hidden && $('#f-sort').value !== 'relevance') p.set('sort', $('#f-sort').value);
    return p;
  }
  function facetList(el, key, items) {
    const set = F[key];
    const all = [...items];
    for (const v of set) if (!all.some((x) => x.v.toLowerCase() === v.toLowerCase())) all.unshift({ v, n: 0 });
    el.innerHTML = all.length ? all.map((x) => `<label><input type="checkbox" value="${esc(x.v)}" ${set.has(x.v) ? 'checked' : ''}><span>${esc(x.v)}</span><small>${x.n || ''}</small></label>`).join('') : '<p class="tiny muted">—</p>';
    el.querySelectorAll('input').forEach((c) => { c.onchange = () => { if (c.checked) { if (key !== 'area') set.clear(); set.add(c.value); } else set.delete(c.value); search(true); }; });
  }
  function chips() {
    const out = [];
    if (sf.q.value.trim()) out.push(['q', sf.q.value.trim()]);
    if (sf.city.value.trim()) out.push(['city-box', sf.city.value.trim()]);
    for (const [k, s] of Object.entries(F)) for (const v of s) out.push([k, v]);
    if ($('#f-years').value) out.push(['years', `${$('#f-years').value}+ years`]);
    $('#chips').innerHTML = out.map(([k, v]) => `<button class="dx-chip" data-k="${k}" data-v="${esc(v)}">${esc(v)} ✕</button>`).join('');
    $('#chips').querySelectorAll('button').forEach((b) => { b.onclick = () => {
      const { k, v } = b.dataset;
      if (k === 'q') sf.q.value = ''; else if (k === 'city-box') sf.city.value = ''; else if (k === 'years') $('#f-years').value = ''; else F[k].delete(v);
      search(true);
    }; });
  }
  async function search(reset) {
    if (reset) { page = 0; res.innerHTML = skel(); }
    const p = params();
    if (reset) history.replaceState(null, '', `/lawyers${p.toString() ? `?${p}` : ''}`);
    p.set('page', page);
    let r;
    try { r = await api('GET', `/api/public/lawyers?${p}`); } catch (x) { res.innerHTML = `<div class="dx-empty">${esc(x.message)}</div>`; return; }
    $('#sortbox').hidden = r.sorts.length < 2;
    const what = sf.q.value.trim() || [...F.area][0], where = sf.city.value.trim() || [...F.city][0];
    $('#rtitle').textContent = `${r.total} ${r.total === 1 ? 'lawyer' : 'lawyers'}${what ? ` for “${what}”` : ''}${where ? ` in ${where}` : ''}`;
    facetList($('#f-areas'), 'area', r.facets.areas); facetList($('#f-cities'), 'city', r.facets.cities);
    facetList($('#f-courts'), 'court', r.facets.courts); facetList($('#f-languages'), 'lang', r.facets.languages);
    chips();
    const html = r.lawyers.map(card).join('');
    if (reset) res.innerHTML = html || `<div class="dx-empty"><h3>No lawyer matches yet</h3><p class="muted">Try fewer words, or search the city only. LawSap is new here and more lawyers join every week.</p></div>`;
    else res.insertAdjacentHTML('beforeend', html);
    more.hidden = (page + 1) * 20 >= r.total;
  }
  const go = () => { search(true); document.querySelector('.dx-body').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  sf.onsubmit = (e) => { e.preventDefault(); go(); };
  $('#f-years').onchange = () => search(true);
  $('#f-sort').onchange = () => search(true);
  $('#clear').onclick = () => { Object.values(F).forEach((s) => s.clear()); $('#f-years').value = ''; sf.q.value = ''; sf.city.value = ''; search(true); };
  more.onclick = () => { page += 1; search(false); };
  $('#open-f').onclick = () => $('#side').classList.add('open');
  $('#close-f').onclick = () => $('#side').classList.remove('open');
  window.LawSapSearch = (q, city) => { if (q != null) sf.q.value = q; if (city != null) sf.city.value = city; go(); };

  (async () => {
    try { const info = await api('GET', '/api/platform/info'); setRegion(info.region); REG = (info.region && info.region.id) || 'india'; } catch { /* defaults */ }
    applyRegion();
    $('#areas').innerHTML = (AREAS[REG] || AREAS.india).map(([label, q, k]) => `<button class="dx-area" type="button" data-q="${esc(q)}">${svg(k)}<b>${esc(label)}</b></button>`).join('');
    $('#areas').querySelectorAll('[data-q]').forEach((b) => { b.onclick = () => { sf.q.value = b.dataset.q; go(); }; });
    $('#quick').innerHTML = (QUICK[REG] || QUICK.india).map((x) => `<button type="button">${esc(x)}</button>`).join('');
    $('#quick').querySelectorAll('button').forEach((b) => { b.onclick = () => { sf.q.value = b.textContent; go(); }; });
    const q = new URLSearchParams(location.search);
    if (q.get('q')) sf.q.value = q.get('q');
    if (q.get('city')) sf.city.value = q.get('city');
    if (q.get('years')) $('#f-years').value = q.get('years');
    search(true);
  })();
})();
