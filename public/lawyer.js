/* LawSap - a lawyer's public profile (/@handle) */
(() => {
  const { $, esc, api, setRegion, applyRegion } = LD;
  const main = $('#main');
  const h = (new URLSearchParams(location.search).get('h') || '').toLowerCase();
  const ic = (p) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
  const I = {
    pin: '<path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>', cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    court: '<path d="M3 21h18M5 21V10M19 21V10M9 21V10M15 21V10M2 10l10-6 10 6z"/>', lang: '<path d="M4 5h8M8 3v2M6 5c0 4 3 7 6 8M10 5c-1 4-4 7-7 8"/><path d="m13 21 4-9 4 9M14.5 18h5"/>',
    id: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="12" r="2.5"/><path d="M14 10h4M14 14h3"/>', cap: '<path d="m2 9 10-5 10 5-10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/>',
    firm: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/>', mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>', check: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
  };
  const stars = (n) => '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n);
  const when = (d) => new Date(d).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const initial = (n) => esc(String(n || '?').replace(/^(adv\.?|advocate|mr\.?|ms\.?|mrs\.?|dr\.?)\s+/i, '').slice(0, 1).toUpperCase());
  const fact = (icon, label, v) => (v ? `<div class="px-fact">${ic(I[icon])}<div><small>${label}</small>${esc(v)}</div></div>` : '');
  (async () => {
    let REG = 'india';
    try { const info = await api('GET', '/api/platform/info'); setRegion(info.region); REG = (info.region && info.region.id) || 'india'; } catch { /* defaults */ }
    applyRegion();
    let r;
    try { r = await api('GET', `/api/public/lawyers/${encodeURIComponent(h)}`); } catch {
      main.innerHTML = '<div class="px-cover"></div><div class="wrap" style="padding:40px 20px"><h1>Profile not found</h1><p class="muted">This lawyer has no public profile here.</p><p><a class="b p" href="/lawyers">Find a lawyer</a></p></div>'; return;
    }
    const p = r.profile, india = REG === 'india', yrs = p.since_year ? new Date().getFullYear() - p.since_year : null;
    document.title = `${p.name}${p.city ? `, ${p.city}` : ''} — LawSap`;
    if (location.pathname !== `/@${p.handle}`) history.replaceState(null, '', `/@${p.handle}${location.hash}`);
    const areas = (p.areas || '').split(',').map((a) => a.trim()).filter(Boolean);
    main.innerHTML = `<div class="px-cover"></div>
      <div class="wrap"><div class="px-head">
        ${p.has_photo ? `<img class="dx-av" src="/api/public/photo/${encodeURIComponent(p.handle)}" alt="${esc(p.name)}">` : `<div class="dx-av" aria-hidden="true">${initial(p.name)}</div>`}
        <div><h1>${esc(p.name)}${p.enrolment ? `<span class="dx-badge">${ic(I.check)}${india ? 'Enrolment on record' : 'Bar no. on record'}</span>` : ''}</h1>
          <p class="handle">@${esc(p.handle)}${p.city ? ` · ${esc([p.city, p.state].filter(Boolean).join(', '))}` : ''}${yrs ? ` · ${yrs} years in practice` : ''}</p>
          ${p.headline ? `<p class="head">${esc(p.headline)}</p>` : ''}
          ${r.stats.n ? `<p class="dx-rate" style="margin-top:8px"><span class="dx-stars">${stars(Math.round(r.stats.avg))}</span><b>${r.stats.avg}</b><a href="#reviews" class="muted">${r.stats.n} client ${r.stats.n === 1 ? 'review' : 'reviews'}</a></p>` : ''}</div>
        <div class="px-share"><a class="b p" href="#contact">Contact</a><button class="b" id="share" type="button">${ic(I.share)}Share</button></div>
      </div></div>
      <div class="wrap px-body"><div>
        ${areas.length ? `<section class="px-card"><h3>Areas of practice</h3><div class="dx-tags">${areas.map((a) => `<span>${esc(a)}</span>`).join('')}</div></section>` : ''}
        ${p.bio ? `<section class="px-card"><h3>About</h3><p class="px-bio">${esc(p.bio)}</p></section>` : ''}
        <section class="px-card"><h3>Practice details</h3><div class="px-facts">
          ${fact('court', 'Courts', p.courts)}${fact('pin', 'Location', [p.city, p.state].filter(Boolean).join(', '))}${fact('cal', 'In practice since', p.since_year)}
          ${fact('lang', 'Languages', p.languages)}${fact('id', india ? 'Enrolment no.' : 'Bar number', p.enrolment)}${fact('firm', india ? 'Bar Council' : 'Bar', p.bar)}
          ${fact('cap', 'Qualifications', p.qualifications)}${fact('firm', 'Firm or chamber', p.firm)}</div></section>
        <section class="px-card" id="reviews"><h3>Client reviews</h3>
          ${r.stats.n ? `<div class="px-score"><div><div class="px-big">${r.stats.avg}</div><div class="dx-stars">${stars(Math.round(r.stats.avg))}</div><small class="muted">${r.stats.n} verified ${r.stats.n === 1 ? 'client' : 'clients'}</small></div>
            <div class="px-dist">${r.dist.map((d) => `<div><span>${d.stars} ★</span><span class="bar"><i style="width:${Math.round((100 * d.n) / r.stats.n)}%"></i></span><small>${d.n}</small></div>`).join('')}</div></div>
            ${r.reviews.map((x) => `<div class="px-rev"><span class="dx-stars">${stars(x.stars)}</span> <small class="muted">Verified client · ${when(x.updated_at)}${x.edited ? ' · edited' : ''}</small>${x.body ? `<p>${esc(x.body)}</p>` : ''}</div>`).join('')}`
            : '<p class="muted">No reviews yet.</p>'}
          <p class="tiny muted">Only a client this lawyer's chamber added, for a case the lawyer handled, can review, once; they may edit it later. Reviews are the clients' own views. LawSap does not rate lawyers.</p></section>
      </div>
      <aside class="px-side"><section class="px-card px-contact" id="contact"><h3>Send an enquiry</h3>
        <p class="small muted">Free, and it goes only to ${esc(p.name.split(' ').slice(0, 2).join(' '))}. Do not include confidential details yet.</p>
        <form class="form" id="ef">
          <label>Your name<input class="fi" name="name" required maxlength="120" autocomplete="name"></label>
          <label>Email<input class="fi" name="email" type="email" maxlength="190" autocomplete="email"></label>
          <label>Phone<input class="fi" name="phone" maxlength="30" autocomplete="tel"></label>
          <label>Your city<input class="fi" name="city" maxlength="80" autocomplete="address-level2"></label>
          <label>What do you need help with?<textarea class="fi" name="message" required minlength="10" maxlength="3000"></textarea></label>
          <label style="position:absolute;left:-9999px" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>
          <label style="display:flex;gap:8px;font-weight:400"><input type="checkbox" name="consent" required> I agree that my details are sent to this lawyer to reply to me.</label>
          <p class="tiny muted">Give an email or a phone number. Sending an enquiry does not make you a client until the lawyer agrees to act.</p>
          <p class="err" id="eerr" style="color:#b3261e;margin:0"></p>
          <button class="b p">Send enquiry</button></form>
        ${p.contact_email || p.contact_phone || p.address ? `<div class="px-direct">${p.contact_phone ? `<a href="tel:${esc(p.contact_phone.replace(/\s/g, ''))}">${ic(I.phone)}${esc(p.contact_phone)}</a>` : ''}
          ${p.contact_email ? `<a href="mailto:${esc(p.contact_email)}">${ic(I.mail)}${esc(p.contact_email)}</a>` : ''}${p.address ? `<span class="small muted">${ic(I.pin)} ${esc(p.address)}</span>` : ''}</div>` : ''}
      </section></aside></div>`;
    $('#share').onclick = async () => {
      const url = `${location.origin}/@${p.handle}`;
      try { if (navigator.share) await navigator.share({ title: p.name, url }); else { await navigator.clipboard.writeText(url); $('#share').lastChild.textContent = 'Link copied'; } } catch { /* cancelled */ }
    };
    const pre = sessionStorage.getItem('lawsap-enquiry');
    if (pre && !$('#ef').message.value) $('#ef').message.value = pre;
    $('#ef').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target, b = Object.fromEntries(new FormData(f));
      b.consent = f.consent.checked;
      if (!b.email && !b.phone) { $('#eerr').textContent = 'Give an email or a phone number so the lawyer can reply.'; return; }
      try { await api('POST', `/api/public/lawyers/${encodeURIComponent(p.handle)}/enquiry`, b); f.outerHTML = '<div class="ok"><b>Enquiry sent.</b><br>The lawyer will reply to you directly.</div>'; }
      catch (x) { $('#eerr').textContent = x.message; }
    };
  })();
})();
