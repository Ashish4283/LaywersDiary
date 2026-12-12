/* LawSap - public pages: small shared helpers */
window.LD = (() => {
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ERR = {
    missingFields: 'Please fill in every required field.', weakPassword10: 'The password needs at least 10 characters, with letters and numbers.',
    badPhone: 'Please enter a valid phone number.', registrationClosed: 'Registration for this country opens soon.', legalConfirm: 'Please tick every declaration to continue.',
    legalChanged: 'The documents were updated while you were reading. Please reload the page and review them again.',
    taken: 'An account with this email already exists. Sign in instead.', tooMany: 'Too many attempts. Please wait a while and try again.',
    badLogin: 'The email or password is incorrect.', signin: 'Please sign in.', paymentPending: 'A payment is already waiting to be checked.',
    refUsed: 'This payment reference has already been used.', badPassword: 'The password is incorrect.',
    confirmName: 'Type the chamber name exactly as shown to confirm.', forbidden: 'Not allowed.', notFound: 'Not found.',
  };
  async function api(method, url, body) {
    const r = await fetch(url, { method, credentials: 'same-origin', headers: { 'X-Diary': '1', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    let j = {};
    try { j = await r.json(); } catch { /* not JSON */ }
    if (!r.ok) { const e = new Error(ERR[j.error] || 'Something went wrong. Please try again.'); e.code = j.error; e.status = r.status; throw e; }
    return j;
  }
  // the portal's country (from /api/platform/info): money and dates follow it
  let R = { id: 'india', symbol: '₹', locale: 'en-IN', country: 'India', registration: true };
  const setRegion = (r) => { if (r) R = { ...R, ...r }; return R; };
  const region = () => R;
  const inr = (n) => `${R.symbol}${Number(n).toLocaleString(R.locale)}`;
  const paise = (n) => `${R.symbol}${(Number(n) / 100).toLocaleString(R.locale, { minimumFractionDigits: 2 })}`;
  const date = (d) => (d ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString(R.locale, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
  // show the parts of a page meant for this country: .in = India only, .intl = United States and United Kingdom
  const applyRegion = () => {
    const india = R.id === 'india';
    document.querySelectorAll('.in').forEach((el) => { el.hidden = !india; });
    document.querySelectorAll('.intl').forEach((el) => { el.hidden = india; });
    document.querySelectorAll('.country').forEach((el) => { el.textContent = R.country; });
  };
  const PLAN_INTL = {
    pro: { name: 'Pro', tag: 'The diary, matters and billing', items: ['Hearing and deadline diary with reminders for the whole firm', 'Matter files, documents and client records', 'Client portal', 'Outsourced work: process servers, experts, investigators and more', 'Billing: fees, expenses, invoices', 'Voice dictation'] },
    pro2: { name: 'Pro 2', tag: 'Everything in Pro, plus evidence and scanning', items: ['Everything in Pro', 'Paper-to-PDF scanning with text recognition', 'Document index and bundles with page numbers and exhibit marks', 'Evidence photographs with location, time and a report', 'Field jobs for outside professionals'] },
    pro3: { name: 'Pro 3', tag: 'Everything in Pro 2, plus AI drafting with Claude', items: ['Everything in Pro 2', '500,000 Claude tokens included every month (about 50 to 100 drafts), ready the moment your payment is confirmed: no AI account or key needed', 'AI drafting and rewriting that already knows the matter, the parties and the court', 'A record of every AI use: who, which matter, how many tokens', 'Prefer your own AI? Use your own Claude, Gemini or OpenAI key instead'], note: 'Claude is made by Anthropic. LawSap is not affiliated with or endorsed by Anthropic.' },
  };
  const PLAN_IN = {
    pro: { name: 'Pro', tag: 'The diary, library and drafting', items: ['Hearing diary, calendar and reminders for the whole chamber', 'Case files, documents and client records', 'Law library: BNS, BNSS, BSA, CPC, CrPC, Evidence Act, Limitation Act and more', 'Drafting templates in English and Hindi', 'Certified-copy applications', 'Outsourced services: RTI, registry, experts and more', 'Accounts: fees, expenses, invoices', 'Voice dictation in English and Hindi'] },
    pro2: { name: 'Pro 2', tag: 'Everything in Pro, plus evidence and scanning', items: ['Everything in Pro', 'Paper-to-PDF scanning with text recognition (English and Hindi)', 'Document index and paper books with page numbers and exhibit marks', 'Spot photographs with location, time and a report for court', 'Field jobs for outside professionals'] },
    pro3: { name: 'Pro 3', tag: 'Everything in Pro 2, plus AI drafting with Claude', items: ['Everything in Pro 2', '5 lakh (500,000) Claude tokens included every month (about 50 to 100 drafts), ready the moment your payment is confirmed: no AI account or key needed', 'AI drafting and rewriting in court language, English and Hindi, that already knows the case, the parties and the court', 'A record of every AI use: who, which case, how many tokens', 'Prefer your own AI? Use your own Claude, Gemini or OpenAI key instead'], note: 'Claude is made by Anthropic. LawSap is not affiliated with or endorsed by Anthropic.' },
  };
  const PLAN = new Proxy({}, { get: (_, k) => (R.id === 'india' ? PLAN_IN : PLAN_INTL)[k] });
  return { $, esc, api, inr, paise, date, PLAN, setRegion, region, applyRegion };
})();
