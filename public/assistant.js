/* LawSap Guide: a chat that helps people find lawyers who match (Qwen, on the server) */
(() => {
  const { esc, api } = LD;
  const KEY = 'lawsap-guide';
  let msgs = [];
  try { msgs = JSON.parse(sessionStorage.getItem(KEY) || '[]'); } catch { msgs = []; }
  const save = () => sessionStorage.setItem(KEY, JSON.stringify(msgs.slice(-20)));
  const ic = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M8 11h.01M12 11h.01M16 11h.01"/></svg>';
  (async () => {
    try { if (!(await api('GET', '/api/public/assistant')).on) return; } catch { return; }
    const root = document.createElement('div');
    root.className = 'gx';
    root.innerHTML = `<button class="gx-fab" type="button" aria-label="Ask the LawSap Guide">${ic}<span>Need help finding a lawyer?</span></button>
      <section class="gx-panel" role="dialog" aria-label="LawSap Guide" hidden>
        <header><div><b>LawSap Guide</b><small>Tells you which kind of lawyer you need and shows lawyers who match. Not legal advice.</small></div><button type="button" class="gx-x" aria-label="Close">✕</button></header>
        <div class="gx-log" aria-live="polite"></div>
        <form class="gx-f"><textarea rows="1" placeholder="Describe your problem in your own words…" maxlength="2000" required></textarea><button class="b p sm" aria-label="Send">Send</button></form>
        <p class="gx-note">Do not share confidential details here. Powered by Qwen.</p>
      </section>`;
    document.body.appendChild(root);
    const fab = root.querySelector('.gx-fab'), panel = root.querySelector('.gx-panel'), log = root.querySelector('.gx-log'), form = root.querySelector('form'), ta = form.querySelector('textarea');
    const lawyerCard = (l) => `<a class="gx-l" href="/@${esc(l.handle)}">${l.has_photo ? `<img src="/api/public/photo/${encodeURIComponent(l.handle)}" alt="">` : `<i>${esc((l.name || '?').replace(/^(adv\.?|advocate)\s+/i, '').slice(0, 1))}</i>`}
      <span><b>${esc(l.name)}</b><small>${esc([l.city, (l.areas || '').split(',').slice(0, 2).join(', ')].filter(Boolean).join(' · '))}</small></span></a>`;
    const bubble = (m) => `<div class="gx-m ${m.role}"><p>${esc(m.content).replace(/\n/g, '<br>')}</p>
      ${m.lawyers && m.lawyers.length ? `<div class="gx-ls"><small>Lawyers who match, in search order:</small>${m.lawyers.map(lawyerCard).join('')}
        ${m.search ? `<button type="button" class="b sm gx-all" data-q="${esc(m.search.q)}" data-c="${esc(m.search.city || '')}">See all matches</button>` : ''}</div>` : ''}
      ${m.enquiry ? `<div class="gx-enq"><small>Suggested enquiry (it will be filled in when you open a lawyer's profile):</small><p>${esc(m.enquiry)}</p></div>` : ''}</div>`;
    const draw = () => {
      log.innerHTML = (msgs.length ? '' : bubble({ role: 'assistant', content: 'Hello. Tell me what happened, in your own words, and where you are. I will tell you what kind of lawyer handles it and show lawyers who match.' })) + msgs.map(bubble).join('');
      log.querySelectorAll('.gx-all').forEach((b) => { b.onclick = () => {
        if (window.LawSapSearch) { window.LawSapSearch(b.dataset.q, b.dataset.c); panel.hidden = true; }
        else location.href = `/lawyers?q=${encodeURIComponent(b.dataset.q)}${b.dataset.c ? `&city=${encodeURIComponent(b.dataset.c)}` : ''}`;
      }; });
      log.scrollTop = log.scrollHeight;
    };
    fab.onclick = () => { panel.hidden = false; fab.hidden = true; draw(); ta.focus(); };
    root.querySelector('.gx-x').onclick = () => { panel.hidden = true; fab.hidden = false; };
    ta.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } };
    form.onsubmit = async (e) => {
      e.preventDefault();
      const text = ta.value.trim(); if (!text) return;
      msgs.push({ role: 'user', content: text }); ta.value = ''; save(); draw();
      log.insertAdjacentHTML('beforeend', '<div class="gx-m assistant gx-typing"><p><span></span><span></span><span></span></p></div>'); log.scrollTop = log.scrollHeight;
      try {
        const r = await api('POST', '/api/public/assistant', { messages: msgs.map(({ role, content }) => ({ role, content })) });
        msgs.push({ role: 'assistant', content: r.reply || 'Here are lawyers who match.', lawyers: r.lawyers, search: r.search, enquiry: r.enquiry });
        if (r.enquiry) sessionStorage.setItem('lawsap-enquiry', r.enquiry);
      } catch (x) { msgs.push({ role: 'assistant', content: `Sorry, I could not answer just now (${x.message}). You can still search above.` }); }
      save(); draw();
    };
  })();
})();
