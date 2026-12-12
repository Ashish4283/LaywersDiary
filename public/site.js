/* The Lawyer's Diary - public pages: small shared helpers */
window.LD = (() => {
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ERR = {
    missingFields: 'Please fill in every required field.', weakPassword10: 'The password needs at least 10 characters, with letters and numbers.',
    badPhone: 'Please enter a 10-digit mobile number.', legalConfirm: 'Please tick every declaration to continue.',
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
  const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
  const paise = (n) => `₹${(Number(n) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
  const date = (d) => (d ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
  const PLAN = {
    pro: { name: 'Pro', tag: 'The diary, library and drafting', items: ['Hearing diary, calendar and reminders for the whole chamber', 'Case files, documents and client records', 'Law library: BNS, BNSS, BSA, CPC, CrPC, Evidence Act, Limitation Act and more', 'Drafting templates in English and Hindi', 'Certified-copy applications', 'Outsourced services: RTI, registry, experts and more', 'Accounts: fees, expenses, invoices', 'Voice dictation in English and Hindi'] },
    pro2: { name: 'Pro 2', tag: 'Everything in Pro, plus evidence and scanning', items: ['Everything in Pro', 'Paper-to-PDF scanning with text recognition (English and Hindi)', 'Document index and paper books with page numbers and exhibit marks', 'Spot photographs with location, time and a report for court', 'Field jobs for outside professionals'] },
    pro3: { name: 'Pro 3', tag: 'Everything in Pro 2, plus AI drafting', items: ['Everything in Pro 2', 'AI-assisted drafting and rewriting in court language', 'Use your own AI provider and key: your data goes only where you choose'] },
  };
  return { $, esc, api, inr, paise, date, PLAN };
})();
