/* LawSap - account page */
(() => {
  const { $, esc, api, inr, paise, date, PLAN } = LD;
  const main = $('#main');

  function signin() {
    main.innerHTML = `<h1>Sign in to your account</h1>
      <p class="muted">For the head of chamber: subscription, payments, export and deletion. To use the diary itself, <a href="/">sign in here</a>.</p>
      <form class="form card" id="f"><label>Email<input name="email" type="email" required autocomplete="username"></label>
        <label>Password<input name="password" type="password" required autocomplete="current-password"></label>
        <p class="err" id="err"></p><button class="btn primary">Sign in</button>
        <p class="muted">Not registered yet? <a href="/register">Register your chamber</a>.</p></form>`;
    $('#f').onsubmit = async (e) => {
      e.preventDefault();
      try { await api('POST', '/api/platform/login', { email: e.target.email.value, password: e.target.password.value }); load(); } catch (x) { $('#err').textContent = x.message; }
    };
  }

  const stateChip = (r) => {
    const a = r.account, s = r.subscription;
    if (a.status === 'pending') return '<span class="status warn">Waiting for first payment</span>';
    if (a.status === 'suspended') return '<span class="status bad">Suspended</span>';
    if (!s) return '';
    return { active: '<span class="status ok">Active</span>', ending: '<span class="status warn">Ending soon</span>', grace: '<span class="status warn">In grace period</span>', expired: '<span class="status bad">Expired — locked</span>' }[s.state] || '';
  };

  async function load() {
    let r;
    try { r = await api('GET', '/api/platform/me'); } catch (x) { if (x.status === 401) return signin(); main.innerHTML = `<p class="err">${esc(x.message)}</p>`; return; }
    const a = r.account, open = r.payments.find((p) => p.status === 'submitted');
    $('#nav').innerHTML = `<a href="/home">Home</a>${a.is_admin ? '<a href="/admin">Administration</a>' : ''}${a.active ? '<a class="btn gold sm" href="/">Open the diary</a>' : ''}<a href="#" id="out">Sign out</a>`;
    $('#out').onclick = async (e) => { e.preventDefault(); await api('POST', '/api/platform/logout'); location.href = '/home'; };
    if (a.is_admin) { main.innerHTML = '<h1>Administrator</h1><p><a class="btn primary" href="/admin">Open administration</a></p>'; return; }
    const isNew = new URLSearchParams(location.search).has('new');
    main.innerHTML = `
      ${isNew && a.status === 'pending' ? '<div class="card" style="border-color:#bfe3c9"><b class="okmsg">Registration received.</b> One step left: pay the first month below.</div>' : ''}
      <div><h1>${esc(a.chamber)}</h1><p>${stateChip(r)} <span class="muted">· ${esc(PLAN[a.plan].name)} · ${esc(a.name)} · ${esc(a.email)}</span></p>
        ${a.paid_until ? `<p>Paid until <b>${date(a.paid_until)}</b>${r.subscription && r.subscription.state === 'grace' ? ` — the diary stays open for ${r.subscription.grace_days} days after that.` : ''}</p>` : ''}
        ${r.subscription && r.subscription.state === 'expired' ? '<p class="err">The subscription has ended. The diary is locked: you can renew, download your data or delete it.</p>' : ''}</div>
      <section class="card" id="pay"></section>
      ${r.payments.length ? `<section class="card"><h3>Payments</h3><div class="tablewrap"><table class="t"><tr><th>Date</th><th>Plan</th><th>Amount</th><th>Reference</th><th>Status</th><th>Period</th></tr>
        ${r.payments.map((p) => `<tr><td>${date(p.created_at)}</td><td>${esc(PLAN[p.plan] ? PLAN[p.plan].name : p.plan)} × ${p.months}</td><td>${paise(p.amount)}</td><td>${esc(p.method.toUpperCase())} ${esc(p.reference)}</td>
          <td>${{ submitted: '<span class="status warn">Being checked</span>', verified: '<span class="status ok">Received</span>', rejected: `<span class="status bad">Not received</span>${p.note ? `<br><small>${esc(p.note)}</small>` : ''}` }[p.status]}</td>
          <td>${p.period_from ? `${date(p.period_from)} – ${date(p.period_to)}` : '—'}</td></tr>`).join('')}</table></div></section>` : ''}
      ${a.active ? `<section class="card"><h3>Download everything</h3><p class="muted">Every record of the chamber as data files, and every uploaded document and photograph, in one zip. Available at any time, also after the subscription ends.</p>
        <p><a class="btn" href="/api/platform/export">Download the chamber's data (.zip)</a></p></section>` : ''}
      <section class="card danger-zone"><h3>${a.active ? 'Delete the chamber permanently' : 'Delete this registration'}</h3>
        <p>${a.active ? 'This destroys the chamber\'s database and erases every file: all cases, hearings, documents, clients, drafts and accounts, for every member of the chamber. Everyone\'s access ends at once. <b>It cannot be undone.</b> Download your data first.'
          : 'This removes your registration and your sign-in.'}</p>
        <p class="muted">As the Terms (section 17.5) explain, we keep only payment records required by tax law and the record of the agreements you accepted.</p>
        <form class="form" id="del"><label>Type the chamber name to confirm: <b>${esc(a.chamber)}</b><input name="confirm" autocomplete="off" required></label>
          <label>Your password<input name="password" type="password" autocomplete="current-password" required></label>
          <p class="err" id="del-err"></p><button class="btn danger">Delete permanently</button></form></section>
      <p class="muted"><small>Support: ${r.support_email ? `<a href="mailto:${esc(r.support_email)}">${esc(r.support_email)}</a>` : 'see the home page'}.</small></p>`;
    drawPay(r, open);
    $('#del').onsubmit = async (e) => {
      e.preventDefault();
      if (!confirm('Delete permanently? This cannot be undone.')) return;
      try {
        const x = await api('POST', '/api/platform/delete', { confirm: e.target.confirm.value, password: e.target.password.value });
        main.innerHTML = `<h1>Deleted</h1><p>The chamber has been deleted${x.tables ? `: ${x.tables} tables and ${x.files} files destroyed` : ''}. Thank you for using LawSap.</p><p><a href="/home">Home</a></p>`;
        $('#nav').innerHTML = '<a href="/home">Home</a>';
      } catch (x) { $('#del-err').textContent = x.message; }
    };
  }

  async function drawPay(r, open) {
    const a = r.account, el = $('#pay'), P = r.pay;
    if (open) { el.innerHTML = `<h3>Payment being checked</h3><p>We have your payment reference <b>${esc(open.reference)}</b> for ${paise(open.amount)}. We will activate ${a.active ? 'the renewal' : 'your chamber'} as soon as it is confirmed — usually within one working day.</p>`; return; }
    const first = a.status === 'pending';
    if (/[?&]paid=1/.test(location.search) && !r.payments.some((p) => p.method === 'card' && p.status === 'verified' && Date.now() - Date.parse(p.created_at) < 3600_000)) {
      el.innerHTML = '<h3>Payment received</h3><p>Thank you. Your card payment is being confirmed by Stripe; this page will refresh in a few seconds.</p>';
      setTimeout(load, 4000);
      return;
    }
    const cardOnly = P.card && !P.upi_vpa && !P.bank_details;
    el.innerHTML = `<h3>${first ? 'Pay the first month' : 'Renew'}</h3>
      ${P.card ? `<form class="form" id="cf"><div class="two"><label>Plan<select name="plan">${P.plans.map((p) => `<option value="${p.id}" ${p.id === a.plan ? 'selected' : ''}>${esc(PLAN[p.id].name)} — ${inr(p.price)} a month</option>`).join('')}</select></label>
        <label>Months<select name="months">${[1, 3, 6, 12].map((m) => `<option value="${m}">${m}</option>`).join('')}</select></label></div>
        <p class="muted"><small>Paid securely on Stripe's page; your chamber is active the moment the payment goes through. ${esc(P.gst_note || '')} Fees are prepaid and non-refundable (Terms, section 7).</small></p>
        <p class="err" id="cerr"></p><button class="btn primary">Pay by card</button></form>${cardOnly ? '' : '<h4>Or pay by UPI or bank transfer</h4>'}` : ''}
      ${cardOnly ? '' : `
      <form class="form" id="pf"><div class="two"><label>Plan<select name="plan">${P.plans.map((p) => `<option value="${p.id}" ${p.id === a.plan ? 'selected' : ''}>${esc(PLAN[p.id].name)} — ${inr(p.price)} a month</option>`).join('')}</select></label>
        <label>Months<select name="months">${[1, 3, 6, 12].map((m) => `<option value="${m}">${m}</option>`).join('')}</select></label></div>
        <div id="qr"></div>
        <div class="two"><label>Paid by<select name="method"><option value="upi">UPI</option><option value="bank">Bank transfer</option></select></label>
          <label>Transaction reference (UTR)<input name="reference" required minlength="6" maxlength="120" placeholder="12-digit UPI reference or bank UTR"></label></div>
        <p class="muted"><small>${esc(P.gst_note || '')} Fees are prepaid and non-refundable (Terms, section 7).</small></p>
        <p class="err" id="perr"></p><button class="btn primary">I have paid — submit the reference</button></form>`}`;
    const cf = $('#cf');
    if (cf) cf.onsubmit = async (e) => {
      e.preventDefault();
      cf.querySelector('button').disabled = true;
      try { const x = await api('POST', '/api/platform/stripe/checkout', { plan: cf.plan.value, months: Number(cf.months.value) }); location.href = x.url; }
      catch (x) { $('#cerr').textContent = x.message; cf.querySelector('button').disabled = false; }
    };
    const f = $('#pf');
    if (!f) return;
    const qr = async () => {
      const q = await api('GET', `/api/platform/upi?plan=${f.plan.value}&months=${f.months.value}`);
      $('#qr').innerHTML = `<div class="qr">${q.qr ? `<img src="${q.qr}" alt="UPI QR code">` : ''}<div><p>Amount: <b>${inr(q.amount)}</b> (plus GST if applicable)</p>
        ${P.upi_vpa ? `<p>UPI: <b>${esc(P.upi_vpa)}</b>${P.upi_name ? ` (${esc(P.upi_name)})` : ''}</p>${q.link ? `<p><a class="btn sm" href="${esc(q.link)}">Open in a UPI app</a></p>` : ''}` : ''}
        ${P.bank_details ? `<p class="muted" style="white-space:pre-line">Bank transfer:\n${esc(P.bank_details)}</p>` : ''}
        ${!P.upi_vpa && !P.bank_details ? '<p class="muted">Payment details will be shared by email.</p>' : ''}</div></div>`;
    };
    f.plan.onchange = qr; f.months.onchange = qr; qr();
    f.onsubmit = async (e) => {
      e.preventDefault();
      try { await api('POST', '/api/platform/payments', { plan: f.plan.value, months: Number(f.months.value), method: f.method.value, reference: f.reference.value }); load(); }
      catch (x) { $('#perr').textContent = x.message; }
    };
  }
  load();
})();
