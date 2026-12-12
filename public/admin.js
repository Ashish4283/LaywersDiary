/* LawSap - admin page */
(() => {
  const { $, esc, api, paise, date, PLAN } = LD;
  const main = $('#main');
  async function load() {
    let r;
    try { r = await api('GET', '/api/platform/admin'); } catch (x) { main.innerHTML = `<p class="err">${esc(x.message)} <a href="/account">Sign in</a></p>`; return; }
    const open = r.payments.filter((p) => p.status === 'submitted'), s = r.settings;
    const pn = (id) => (PLAN[id] ? PLAN[id].name : id);
    main.innerHTML = `
      <section class="card"><h3>Payments to check (${open.length})</h3>
        ${open.length ? `<p class="muted">Verify only after you have seen the money arrive in the account. The first payment creates the chamber.</p><div class="tablewrap"><table class="t"><tr><th>Submitted</th><th>Chamber</th><th>Plan</th><th>Amount</th><th>Reference</th><th></th></tr>
          ${open.map((p) => `<tr><td>${date(p.created_at)}</td><td>${esc(p.chamber)}<br><small>${esc(p.email)}</small></td><td>${esc(pn(p.plan))} × ${p.months}</td><td><b>${paise(p.amount)}</b></td>
            <td>${esc(p.method.toUpperCase())} <b>${esc(p.reference)}</b></td><td><button class="btn sm primary" data-v="${p.id}">Received — activate</button> <button class="btn sm" data-r="${p.id}">Not received</button></td></tr>`).join('')}</table></div>`
          : '<p class="muted">Nothing waiting.</p>'}</section>
      <section class="card"><h3>Chambers (${r.accounts.length})</h3><div class="tablewrap"><table class="t"><tr><th>Registered</th><th>Chamber</th><th>Head of chamber</th><th>Enrolment</th><th>Plan</th><th>Status</th><th>Paid until</th><th></th></tr>
        ${r.accounts.map((a) => `<tr><td>${date(a.created_at)}</td><td>${esc(a.chamber)}<br><small>${esc([a.city, a.state].filter(Boolean).join(', '))}</small></td>
          <td>${esc(a.name)}<br><small>${esc(a.email)} · ${esc(a.phone || '')}</small></td><td>${esc(a.enrolment || '')}<br><small>${esc(a.bar_council || '')}</small></td>
          <td>${esc(pn(a.plan))}</td><td>${esc(a.status)}</td><td>${date(a.paid_until)}</td>
          <td>${a.status === 'active' ? `<button class="btn sm" data-s="${a.id}" data-to="suspended">Suspend</button>` : a.status === 'suspended' ? `<button class="btn sm" data-s="${a.id}" data-to="active">Restore</button>` : ''}</td></tr>`).join('')}</table></div></section>
      <section class="card" id="secrets"><h3>Secrets</h3><p class="muted">Loading…</p></section>
      <section class="card" id="aicost"><h3>AI cost (Claude included in Pro 3)</h3><p class="muted">Loading…</p></section>
      <section class="card"><h3>Prices and payment details</h3>
        <form class="form" id="sf">
          <div class="two"><label>Pro, ₹ a month<input name="price_pro" value="${esc(s.price_pro)}" inputmode="numeric"></label><label>Pro 2, ₹ a month<input name="price_pro2" value="${esc(s.price_pro2)}" inputmode="numeric"></label></div>
          <div class="two"><label>Pro 3, ₹ a month<input name="price_pro3" value="${esc(s.price_pro3)}" inputmode="numeric"></label><label>Price note<input name="gst_note" value="${esc(s.gst_note)}"></label></div>
          <div class="two"><label>UPI ID (VPA)<input name="upi_vpa" value="${esc(s.upi_vpa)}" placeholder="name@bank"></label><label>UPI payee name<input name="upi_name" value="${esc(s.upi_name)}"></label></div>
          <label>Bank transfer details<textarea name="bank_details" rows="3">${esc(s.bank_details)}</textarea></label>
          <div class="two"><label>Support email<input name="support_email" value="${esc(s.support_email)}"></label><label>Demo address<input name="demo_url" value="${esc(s.demo_url)}"></label></div>
          <p class="err" id="serr"></p><button class="btn primary">Save</button></form></section>`;
    main.querySelectorAll('[data-v]').forEach((b) => { b.onclick = async () => { if (!confirm('Confirm the money has arrived?')) return; await act(() => api('POST', `/api/platform/admin/payments/${b.dataset.v}`, { decision: 'verify' })); }; });
    main.querySelectorAll('[data-r]').forEach((b) => { b.onclick = async () => { const note = prompt('Reason shown to the chamber (optional):', 'Payment not found with this reference.'); if (note === null) return; await act(() => api('POST', `/api/platform/admin/payments/${b.dataset.r}`, { decision: 'reject', note })); }; });
    main.querySelectorAll('[data-s]').forEach((b) => { b.onclick = async () => { if (!confirm(`${b.dataset.to === 'suspended' ? 'Suspend' : 'Restore'} this chamber?`)) return; await act(() => api('POST', `/api/platform/admin/accounts/${b.dataset.s}`, { status: b.dataset.to })); }; });
    drawAiCost();
    drawSecrets();
    $('#sf').onsubmit = async (e) => { e.preventDefault(); try { await api('PUT', '/api/platform/admin/settings', Object.fromEntries(new FormData(e.target))); load(); } catch (x) { $('#serr').textContent = x.message; } };
  }
  // what the included AI costs us, month by month, against what chambers paid
  async function drawAiCost() {
    const el = $('#aicost');
    let a;
    try { a = await api('GET', '/api/platform/admin/ai'); } catch (x) { el.innerHTML = `<h3>AI cost</h3><p class="err">${esc(x.message)}</p>`; return; }
    const usd = (m) => `$${(Number(m || 0) / 1e6).toFixed(2)}`, n = (x) => Number(x || 0).toLocaleString();
    const rev = Object.fromEntries(a.revenue.map((r) => [r.month, r.amount]));
    el.innerHTML = `<h3>AI cost (Claude included in Pro 3)</h3>
      <p class="muted">${a.keySet ? `On. Model <b>${esc(a.model)}</b>, ${n(a.allowance)} tokens per chamber per month.` : '<b>Off</b>: LAWSAP_AI_KEY is not set on this portal, so Pro 3 chambers can only use their own keys.'}</p>
      <div class="tablewrap"><table class="t"><tr><th>Month</th><th>Included tokens</th><th>AI cost to us</th><th>Payments verified</th></tr>
        ${a.months.map((m) => `<tr><td>${esc(m.month)}</td><td>${n(m.tokens)}</td><td><b>${usd(m.cost_micro)}</b></td><td>${rev[m.month] ? paise(rev[m.month]) : '—'}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">No AI use yet.</td></tr>'}</table></div>
      <h4>${esc(a.month)}, by chamber</h4>
      <div class="tablewrap"><table class="t"><tr><th>Chamber</th><th>Plan</th><th>Included uses</th><th>Own-key uses</th><th>Included tokens</th><th>Used of allowance</th><th>Cost</th></tr>
        ${a.chambers.map((c) => `<tr><td>${esc(c.chamber || `#${c.tenant_id}`)}</td><td>${esc(c.plan || '')}</td><td>${n(c.uses)}</td><td>${n(c.own_uses)}</td><td>${n(c.tokens)}</td>
          <td>${Math.round((100 * Number(c.tokens || 0)) / a.allowance)}%</td><td><b>${usd(c.cost_micro)}</b></td></tr>`).join('') || '<tr><td colspan="7" class="muted">None this month.</td></tr>'}</table></div>`;
  }
  /* Secrets: keys entered here instead of the server's env file. Write-only: the value is never shown again. */
  const SERR = { badPassword: 'Your administrator password is not correct.', tooMany: 'Too many wrong passwords. Wait 15 minutes.',
    secretFormat: 'That does not look like this kind of key. Copy it again, without spaces.', notFound: 'Unknown key.' };
  const when = (x) => (x ? new Date(x).toLocaleString() : '');
  async function drawSecrets() {
    const el = $('#secrets');
    let r;
    try { r = await api('GET', '/api/platform/admin/secrets'); } catch (x) { el.innerHTML = `<h3>Secrets</h3><p class="err">${esc(x.message)}</p>`; return; }
    const groups = [...new Set(r.secrets.map((x) => x.group))];
    const state = (x) => (x.unreadable ? '<b class="err">Saved but cannot be read (the server secret changed). Enter it again.</b>'
      : x.source === 'saved' ? `<b>Set</b> · ends …${esc(x.last4 || '')} · saved ${esc(when(x.updated_at))}${x.updated_by ? ` by ${esc(x.updated_by)}` : ''}`
        : x.source === 'env' ? `<b>Set in the server's env file</b> · ends …${esc(x.last4 || '')}. Saving here replaces it.` : '<span class="muted">Not set</span>');
    el.innerHTML = `<h3>Secrets</h3>
      <p class="muted">Keys for card payments and the included Claude. They are stored encrypted and can only be replaced or removed, never read back, here or anywhere else.
        Every change asks for your password and is recorded below. Card payments are <b>${r.stripe ? 'on' : 'off'}</b>; included Claude is <b>${r.ai ? 'on' : 'off'}</b>.</p>
      ${groups.map((g) => `<h4>${esc(g)}</h4>${r.secrets.filter((x) => x.group === g).map((x) => `
        <form class="form sec" data-sec="${esc(x.name)}" autocomplete="off">
          <label>${esc(x.label)} <small class="muted">${esc(x.name)}</small>
            <input type="password" name="value" autocomplete="new-password" spellcheck="false" placeholder="${x.set ? 'Enter a new value to replace it' : 'Paste the key'}"></label>
          <p class="tiny">${state(x)}</p>
          <p class="tiny muted">${esc(x.help.replace('{APP_URL}', r.webhook ? r.webhook.replace('/api/platform/stripe/webhook', '') : 'https://your-domain'))}</p>
          <p class="err" data-err></p><p class="tiny" data-ok></p>
          <div class="row"><button class="btn primary sm">Save</button>${x.source === 'saved' ? ' <button type="button" class="btn sm" data-clear>Remove</button>' : ''}</div>
        </form>`).join('')}`).join('')}
      ${r.webhook ? `<p class="tiny muted">Stripe webhook address for this portal: <code>${esc(r.webhook)}</code></p>` : ''}
      <h4>Recent changes</h4>
      <div class="tablewrap"><table class="t"><tr><th>When</th><th>Who</th><th>What</th><th>From</th></tr>
        ${r.log.map((l) => `<tr><td>${esc(when(l.created_at))}</td><td>${esc(l.name || '')}</td><td>${esc(l.action.replace('admin.secret.', ''))} ${esc(l.detail || '')}</td><td>${esc(l.ip || '')}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">No changes yet.</td></tr>'}</table></div>`;
    const pw = () => prompt('Your administrator password, to confirm:');
    el.querySelectorAll('form.sec').forEach((f) => {
      const name = f.dataset.sec, err = f.querySelector('[data-err]'), okp = f.querySelector('[data-ok]');
      f.onsubmit = async (e) => {
        e.preventDefault(); err.textContent = ''; okp.textContent = '';
        const value = f.value.value.trim();
        if (!value) { err.textContent = 'Paste the key first.'; return; }
        const password = pw(); if (!password) return;
        try {
          const x = await api('PUT', `/api/platform/admin/secrets/${name}`, { value, password });
          f.value.value = '';
          await drawSecrets();
          const msg = x.test ? (x.test.ok ? `Saved. The service accepted the key${x.test.mode ? ` (${x.test.mode} mode)` : ''}.` : 'Saved, but the service did not accept this key. Check it.') : 'Saved.';
          const p2 = $(`form[data-sec="${name}"] [data-ok]`); if (p2) p2.textContent = msg;
        } catch (x) { f.value.value = ''; err.textContent = SERR[x.code || x.message] || x.message; }
      };
      const c = f.querySelector('[data-clear]');
      if (c) c.onclick = async () => {
        if (!confirm('Remove this key? The feature that uses it stops unless the env file has one.')) return;
        const password = pw(); if (!password) return;
        try { await api('DELETE', `/api/platform/admin/secrets/${name}`, { password }); drawSecrets(); } catch (x) { err.textContent = SERR[x.code || x.message] || x.message; }
      };
    });
  }
  async function act(fn) { try { await fn(); load(); } catch (x) { alert(x.message); } }
  load();
})();
