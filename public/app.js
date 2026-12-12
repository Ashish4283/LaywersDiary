/* LawSap - web app (no build step). Talks to /api; all text via i18n.js. */
(() => {
  'use strict';
  if (/^\/@[a-z0-9._]{3,30}$/i.test(location.pathname)) { location.replace(`/lawyer?h=${encodeURIComponent(location.pathname.slice(2))}`); return; }
  const I = window.I18N;
  const $app = document.getElementById('app');
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const APP_VERSION = (() => { try { return `v${new URL(document.currentScript.src).searchParams.get('v') || ''}`; } catch { return ''; } })();
  const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

  const S = {
    me: null, meta: null, installEvt: null,
    lang: store.get('ld-lang') || ((navigator.language || '').toLowerCase().startsWith('hi') ? 'hi' : 'en'),
    cal: { view: null, anchor: null, filter: new Set() },
    cleanup: [],
  };

  /* ------------------------------------------------------------ text, dates --- */
  function t(key, vars) {
    let s = (I[S.lang] && I[S.lang][key]) ?? I.en[key] ?? key;
    if (typeof s === 'function') return s(vars || {});   // plural-aware entries
    if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
    return s;
  }
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lbl = (map, key) => (S.meta && S.meta[map] && S.meta[map][key] ? S.meta[map][key][S.lang] : key);
  const purposeL = (k) => lbl('purposes', k);
  const stageL = (k) => lbl('stages', k);
  const roleL = (r) => (r === 'detective' ? '' : t(`role.${r}`));   // someone added only to take photographs has no title, just their name

  const D = {
    add(d, n) { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); },
    dow: (d) => new Date(`${d}T00:00:00Z`).getUTCDay(),
    monday(d) { return D.add(d, -((D.dow(d) + 6) % 7)); },
    diff: (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5),
    month1(d) { return `${d.slice(0, 7)}-01`; },
    addMonths(d, n) { const x = new Date(`${D.month1(d)}T00:00:00Z`); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); },
  };
  // the portal's country (India, United States, United Kingdom): locale, money, time zone and which modules exist
  const REG = () => (S.me && S.me.region) || S.region || { locale: 'en-IN', symbol: '₹', features: {}, tz: 'Asia/Kolkata' };
  const feat = (k) => REG().features[k] !== false;
  const TZ = () => (S.me && S.me.chamber && S.me.chamber.timezone) || REG().tz || 'Asia/Kolkata';
  const loc = () => (S.lang === 'hi' ? 'hi-IN' : REG().locale || 'en-IN');
  const localDate = (when = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ(), year: 'numeric', month: '2-digit', day: '2-digit' }).format(when);
  const localHour = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ(), hour: '2-digit', hourCycle: 'h23' }).format(new Date())) % 24;
  const fmt = (d, o) => (d ? new Intl.DateTimeFormat(loc(), { timeZone: 'UTC', ...o }).format(new Date(`${String(d).slice(0, 10)}T00:00:00Z`)) : '');
  const fDay = (d) => fmt(d, { weekday: 'short', day: 'numeric', month: 'short' });
  const fFull = (d) => fmt(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const fDate = (d) => fmt(d, { day: 'numeric', month: 'short', year: 'numeric' });
  const today = () => (S.me && S.me.today) || localDate();
  function relDay(d) {
    const n = D.diff(today(), d);
    if (n === 0) return t('d.today');
    if (n === 1) return t('d.tomorrow');
    if (n === -1) return t('d.yesterday');
    return fDay(d);
  }
  function ago(ts) {
    const then = new Date(`${String(ts).replace(' ', 'T')}Z`).getTime();
    const s = Math.round((then - Date.now()) / 1000);
    const rtf = new Intl.RelativeTimeFormat(loc(), { numeric: 'auto' });
    for (const [u, n] of [['day', 86400], ['hour', 3600], ['minute', 60]]) if (Math.abs(s) >= n) return rtf.format(Math.round(s / n), u);
    return rtf.format(0, 'minute');
  }
  const initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  const parties = (x) => `${x.petitioner} ${t('vs')} ${x.respondent}`;
  const size = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
  const isStaff = () => S.me && ['senior', 'partner', 'junior', 'clerk'].includes(S.me.user.role);
  const isLead = () => S.me && ['senior', 'partner'].includes(S.me.user.role);
  const isClient = () => S.me && S.me.user.role === 'client';
  const isDetective = () => S.me && S.me.user.role === 'detective';

  /* ------------------------------------------------------------------ icons --- */
  const P = {
    dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    calendar: '<rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
    wallet: '<rect x="3" y="6" width="18" height="14" rx="2.5"/><path d="M3 10.5h18M16 15h2.5"/>',
    cases: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8.5 7V5.2A1.7 1.7 0 0 1 10.2 3.5h3.6a1.7 1.7 0 0 1 1.7 1.7V7M3 12.5h18"/>',
    bell: '<path d="M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    home: '<path d="M3 11 12 3.5 21 11"/><path d="M5.5 9.5V20h13V9.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    left: '<path d="m15 5-7 7 7 7"/>',
    right: '<path d="m9 5 7 7-7 7"/>',
    video: '<rect x="3" y="6.5" width="12.5" height="11" rx="2"/><path d="m15.5 10.5 5-3v9l-5-3"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    alert: '<path d="M12 3.5 2.5 20h19z"/><path d="M12 9.5v5M12 17.5v.3"/>',
    doc: '<path d="M6.5 3h7.5l4.5 4.5V21h-12z"/><path d="M14 3v4.5h4.5M9 13h6M9 16.5h6"/>',
    img: '<rect x="3.5" y="4" width="17" height="16" rx="2"/><circle cx="9" cy="9.5" r="1.8"/><path d="m4 18 5.5-5 4 3.5 3-2.5 4 3.5"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    download: '<path d="M12 3.5v12M7 11l5 5 5-5M4.5 20.5h15"/>',
    upload: '<path d="M12 16.5v-12M7 9l5-5 5 5M4.5 20.5h15"/>',
    send: '<path d="M4 12 20 4l-6.5 16-2.5-6.5z"/><path d="M11 13.5 20 4"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 6.5 8.5 6.5 8.5-6.5"/>',
    sms: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/>',
    wa: '<path d="M4.5 19.5 5.6 16A8 8 0 1 1 8.4 18.6z"/><path d="M9 8.8c0 3.2 2.6 5.9 5.9 6.2l1.2-1.4-2-1-1 .9a4.3 4.3 0 0 1-2.4-2.4l.9-1-1-2z"/>',
    push: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>',
    out: '<path d="M14.5 4.5h4a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5h-4M10 16.5 5.5 12 10 7.5M5.5 12H15"/>',
    print: '<path d="M7 9V3.5h10V9"/><rect x="3.5" y="9" width="17" height="8" rx="2"/><path d="M7 14.5h10V21H7z"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    star: '<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/>',
    shield: '<path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.2 7.5 9.5 4.3-1.3 7.5-4.9 7.5-9.5V6z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
    swap: '<path d="M7 7h12l-3-3M17 17H5l3 3"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    gavel: '<path d="m14.5 3.5 6 6M12 6l6 6M10 8.5l5.5 5.5M13.5 5 19 10.5M3.5 20.5 11 13"/><path d="M3 21h9"/>',
    install: '<rect x="5" y="2.5" width="14" height="19" rx="2.5"/><path d="M12 7v8M8.5 11.5 12 15l3.5-3.5"/>',
    plane: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
    leave: '<path d="M22 12a10 10 0 0 0-20 0z"/><path d="M12 12v7a2 2 0 0 0 4 0M12 2v1"/>',
    free: '<rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/><path d="m9 15 2 2 4-4"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
    draft: '<path d="M6.5 3h7.5l4.5 4.5V21h-12z"/><path d="M14 3v4.5h4.5"/><path d="m9 16.5 1-3 4.5-4.5 2 2-4.5 4.5z"/>',
    stamp: '<path d="M9.5 3.5h5l-.8 6.2a3 3 0 0 0 1.4 2.8l1.4.9A3 3 0 0 1 18 15.9V17H6v-1.1a3 3 0 0 1 1.5-2.5l1.4-.9a3 3 0 0 0 1.4-2.8z"/><path d="M5 20.5h14"/>',
    camera: '<path d="M4 8h3l1.6-2.5h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.6"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
    speaker: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
    book: '<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 21.5A2.5 2.5 0 0 1 6.5 19H20v3H6.5"/><path d="M8 7h8M8 10.5h6"/>',
  };
  const icon = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${P[n] || ''}</svg>`;
  const LOGO = `<svg class="logo" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#14254a"/><rect x="14" y="13" width="36" height="40" rx="5" fill="#f6f1e4"/><rect x="14" y="13" width="36" height="9" rx="5" fill="#c9973a"/><rect x="14" y="18" width="36" height="4" fill="#c9973a"/><path d="M22 10v7M42 10v7" stroke="#f6f1e4" stroke-width="3.2" stroke-linecap="round"/><path d="M23 37.5l6 6 12-13" fill="none" stroke="#14254a" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

  /* -------------------------------------------------------------------- api --- */
  async function api(method, url, body, form = false) {
    const opts = { method, headers: { 'X-Diary': '1' }, credentials: 'same-origin' };
    if (body !== undefined) {
      if (form) opts.body = body;
      else { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    }
    const r = await fetch(url, opts);
    let j = {};
    try { j = await r.json(); } catch { /* not JSON */ }
    if (r.status === 401 && !url.startsWith('/api/auth') && url !== '/api/me') { S.me = null; go('#/login'); }
    if (j.error === 'plan' && S.me) S.me.plan = 'free';
    if (j.error === 'consent' && S.me) { S.me.needsConsent = true; go('#/consent'); }
    if (j.error === 'subscription') { location.href = '/account'; }   // the server enforces the privacy notice too
    if (!r.ok) {
      const e = new Error(j.error === 'ai' ? `${t('err.ai', { msg: j.message || '' })}${j.wait ? ` ${t('err.aiWait', { s: j.wait })}` : ''}`
        : t(`err.${j.error}`) !== `err.${j.error}` ? t(`err.${j.error}`) : t('err.server'));
      e.code = j.error;
      throw e;
    }
    return j;
  }

  /* -------------------------------------------------------- toast and modal --- */
  let toastTimer;
  function toast(msg, action) {
    let el = $('#toast');
    el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
    el.hidden = false;
    if (action) $('button', el).onclick = () => { el.hidden = true; action.fn(); };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, action ? 7000 : 3800);
  }
  function modal(title, html, { wide = false, tone = '' } = {}) {
    const root = $('#modal-root');
    root.innerHTML = `<div class="sheet-bg" data-close></div>
      <div class="sheet ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <header class="sheet-head ${tone}"><h2>${title}</h2><button type="button" class="icon-btn" data-close aria-label="${t('a.close')}">✕</button></header>
        <div class="sheet-body">${html}</div></div>`;
    root.hidden = false;
    document.body.classList.add('locked');
    const close = () => { root.hidden = true; root.innerHTML = ''; document.body.classList.remove('locked'); };
    $$('[data-close]', root).forEach((b) => { b.onclick = close; });
    const first = $('input:not([type=hidden]),select,textarea', root);
    if (first && window.matchMedia('(pointer:fine)').matches) setTimeout(() => first.focus(), 60);
    return { el: $('.sheet', root), close };
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal-root').hidden) $('#modal-root [data-close]')?.click(); });

  /* ---------------------------------------------------------- theme, lang --- */
  function applyTheme() {
    const pref = (S.me && S.me.user.prefs.theme) || store.get('ld-theme') || 'system';
    const dark = pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.documentElement.lang = S.lang === 'hi' ? 'hi' : 'en';
    $('meta[name=theme-color]')?.setAttribute('content', dark ? '#0d1424' : '#14254a');
  }
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
  async function setLang(l) {
    S.lang = l;
    store.set('ld-lang', l);
    applyTheme();
    if (S.me) { S.me.user.lang = l; api('PATCH', '/api/me', { lang: l }).catch(() => {}); }
    route();
  }
  const langSwitch = () => (!feat('hindi') ? '' : `<div class="lang" role="group" aria-label="${t('me.language')}">
    <button type="button" data-lang="en" class="${S.lang === 'en' ? 'on' : ''}">EN</button><button type="button" data-lang="hi" class="${S.lang === 'hi' ? 'on' : ''}">हिं</button></div>`);
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-lang]');
    if (b) { e.preventDefault(); setLang(b.dataset.lang); }
  });

  /* ----------------------------------------------------------------- router --- */
  const go = (h) => { if (location.hash === h) route(); else location.hash = h; };
  const home = () => (!S.me ? '#/login' : isClient() ? '#/my' : isDetective() ? '#/detective' : isLead() ? '#/dashboard' : '#/calendar');
  async function loadMe() {
    S.me = await api('GET', '/api/me');
    S.lang = feat('hindi') ? (S.me.user.lang || S.lang) : 'en';
    store.set('ld-lang', S.lang);
    applyTheme();
    // production: a reminder before the paid month runs out (once per sign-in)
    const sub = S.me.subscription;
    if (sub && ['ending', 'grace'].includes(sub.state) && !S.subWarned) {
      S.subWarned = true;
      setTimeout(() => toast(t(sub.state === 'grace' ? 'plat.grace' : 'plat.ending', { d: fDate(sub.paid_until) }),
        S.me.user.role === 'senior' ? { label: t('plat.renew'), fn: () => { location.href = '/account'; } } : null), 800);
    }
  }
  let routing = 0;
  async function route() {
    const my = ++routing;
    while (S.cleanup.length) { try { S.cleanup.pop()(); } catch { /* already gone */ } }
    const [page, ...args] = location.hash.replace(/^#\/?/, '').split('?')[0].split('/');
    if (page === 'login') return renderLogin();
    if (!S.me) {
      try { await loadMe(); } catch { return go('#/login'); }
    }
    if (my !== routing) return;
    if (S.me.needsConsent && page !== 'consent') return go('#/consent');
    const pages = {
      dashboard: isLead() ? renderDashboard : null, calendar: renderCalendar, cases: isClient() ? null : renderCases,
      case: renderCase, alerts: renderAlerts, me: renderMe, my: isClient() ? renderMyCases : null, consent: isClient() ? renderConsent : null,
      drafts: isStaff() ? renderDrafts : null, copy: isStaff() || isDetective() ? renderCopy : null, cpc: isStaff() ? renderCpc : null, draft: isStaff() ? renderDraft : null,
      library: isStaff() ? renderLibrary : null, law: isStaff() ? renderLaw : null, docs: renderDocs, scan: isStaff() ? renderScan : null, spot: isStaff() ? renderSpot : null, detective: isStaff() || isDetective() || (isClient() && S.me.jobs) ? renderDetective : null,
      outsource: isStaff() || isDetective() || (isClient() && S.me.jobs) ? renderDetective : null,
      accounts: isClient() || (isStaff() && S.me.user.billing) ? renderAccounts : null, account: isStaff() && S.me.user.billing ? renderAccount : null,
    };
    const fn = isDetective() && !['detective', 'outsource', 'copy', 'alerts', 'me'].includes(page) ? null : pages[page];   // someone added only for photo jobs sees only those
    if (!fn) return go(home());
    window.scrollTo(0, 0);
    try { await fn(...args); } catch (e) { if (e.code !== 'signin') { console.error(e); toast(e.message); } }
  }

  /* ------------------------------------------------------------------ shell --- */
  function navFor(role) {
    if (role === 'detective') return [['detective', '#/outsource', 'search', 'nav.detective'], ['alerts', '#/alerts', 'bell', 'nav.alerts'], ['me', '#/me', 'user', 'nav.me']];
    if (role === 'client') return [['my', '#/my', 'home', 'nav.mycases'], ['calendar', '#/calendar', 'calendar', 'nav.hearings'],
      ...(S.me && S.me.jobs ? [['detective', '#/outsource', 'search', 'nav.detective']] : []), ['accounts', '#/accounts', 'wallet', 'nav.myaccounts'], ['alerts', '#/alerts', 'bell', 'nav.alerts'], ['me', '#/me', 'shield', 'nav.mydata']];
    const n = [['calendar', '#/calendar', 'calendar', 'nav.calendar'], ['cases', '#/cases', 'cases', 'nav.cases'], ...(feat('drafting') || REG().id !== 'india' ? [['drafts', '#/drafts', 'draft', 'nav.drafts']] : []),
      ['detective', '#/outsource', 'search', 'nav.detective'], ...(S.me && S.me.user.billing ? [['accounts', '#/accounts', 'wallet', 'nav.accounts']] : []),
      ['alerts', '#/alerts', 'bell', 'nav.alerts'], ['me', '#/me', 'user', 'nav.me']];
    return ['senior', 'partner'].includes(role) ? [['dashboard', '#/dashboard', 'dashboard', 'nav.dashboard'], ...n] : n;
  }
  function shell(active, title) {
    const u = S.me.user;
    const nav = navFor(u.role);
    const count = (k) => (k === 'alerts' && S.me.unread ? `<em class="count">${S.me.unread > 99 ? '99+' : S.me.unread}</em>` : '');
    $app.innerHTML = `<div class="shell">
      <aside class="side">
        <a class="brand" href="${home()}">${LOGO}<span><b>${t('app.name')}</b><small>${S.me && !S.me.demo && S.me.chamber && S.me.chamber.name ? esc(S.me.chamber.name) : t('app.chamber')}</small></span></a>
        <nav class="side-nav">${nav.map(([k, h, ic, l]) => `<a href="${h}" class="${k === active ? 'on' : ''}">${icon(ic)}<span>${t(l)}</span>${count(k)}${k === 'drafts' ? '<i class="pro-tag">PRO</i>' : k === 'detective' ? '<i class="pro-tag">PRO 2</i>' : ''}</a>`).join('')}</nav>
        ${S.me && !S.me.demo ? '' : `<div class="side-foot">${icon('shield')}<span>${t('demo.note')}</span></div>`}
      </aside>
      <div class="main">
        <header class="top">
          <a class="brand-mini" href="${home()}" aria-label="${t('app.name')}">${LOGO}</a>
          <h1 class="title">${title}</h1>
          <div class="top-actions">
            <a class="icon-btn bell ${active === 'alerts' ? 'on' : ''}" href="#/alerts" aria-label="${t('nav.alerts')}">${icon('bell')}${S.me.unread ? `<em class="dot">${S.me.unread > 99 ? '99+' : S.me.unread}</em>` : ''}</a>
            <a class="avatar" href="#/me" title="${esc(u.name)}"><i style="background:${esc(u.color || '#64748b')}">${initials(u.name)}</i><span><b>${esc(u.name)}</b><small>${esc(roleL(u.role))}</small></span></a>
          </div>
        </header>
        <main id="view" class="view"></main>
      </div>
      <nav class="tabbar">${(nav.length > 5 ? nav.filter(([k]) => k !== 'alerts') : nav).map(([k, h, ic, l]) => `<a href="${h}" class="${k === active ? 'on' : ''}">${icon(ic)}<span>${t(l)}</span>${count(k)}</a>`).join('')}</nav>
    </div>`;
    return $('#view');
  }
  const empty = (msg, ic = 'check') => `<div class="empty">${icon(ic)}<p>${msg}</p></div>`;
  const chip = (txt, cls = '') => `<span class="chip ${cls}">${txt}</span>`;
  const statusChip = (h) => {
    if (h.status === 'held') return chip(t('h.held'), 'ok');
    if (h.status === 'adjourned') return chip(t('h.adjourned'), 'warn');
    if (h.hearing_date < today()) return chip(t('h.missed'), 'danger');
    return '';
  };

  /* --------------------------------------------------------- email documents --- */
  // One window for every "Email" button: choose the files of the case, tick the people, add any other address,
  // check the words, send. The chamber's own address sends it; replies come to the sender. Every email is recorded.
  async function emailDialog(caseId, pick = []) {
    let r, cs;
    try { [r, cs] = await Promise.all([api('GET', `/api/email/recipients?case=${caseId}`), api('GET', `/api/cases/${caseId}`)]); } catch (x) { toast(x.message); return; }
    const docs = cs.documents || [];
    const chosen = new Set(pick.map(Number).filter(Boolean));
    if (!chosen.size && docs.length === 1) chosen.add(docs[0].id);
    const person = (p, kind, on) => `<label class="check mail-person"><input type="checkbox" name="u" value="${p.id}" ${on ? 'checked' : ''}><span><b>${esc(p.name)}</b> <small>${esc(p.email)}${kind ? ` · ${kind}` : ''}</small></span></label>`;
    const c = cs.case || {};
    const { el, close } = modal(t('mail.title'), `<form class="form mail-form" id="f-mail">
      <p class="mail-from">${icon('mail')}<span>${t('mail.from')} <b>${esc(r.from.name)}</b> &lt;${esc(r.from.address || '—')}&gt;<br><small>${t('mail.replyTo', { e: esc(r.me.email || r.from.address || '') })}</small></span></p>
      <fieldset><legend>${t('mail.files')}</legend>
        <div class="mail-files">${docs.map((d) => `<label class="check"><input type="checkbox" name="d" value="${d.id}" data-size="${d.size}" ${chosen.has(d.id) ? 'checked' : ''}><span>${icon(String(d.mime || '').startsWith('image') ? 'img' : 'doc')} <b>${esc(d.title)}</b> <small>${esc(d.file_name)} · ${size(d.size)}</small></span></label>`).join('') || `<p class="muted">${t('case.noDocs')}</p>`}</div>
        <small class="muted" id="mail-size"></small></fieldset>
      <fieldset><legend>${t('mail.to')}</legend>
        ${r.client.length ? `<p class="mail-group">${t('mail.client')}</p>${r.client.map((p) => person(p, '', true)).join('')}` : `<p class="small muted">${t('mail.noClientEmail')}</p>`}
        ${r.team.length ? `<p class="mail-group">${t('mail.team')}</p>${r.team.map((p) => person(p, esc(p.title || ''), false)).join('')}` : ''}
        <label>${t('mail.others')}<input name="extra" type="text" inputmode="email" placeholder="${t('mail.othersPh')}" autocomplete="off"></label>
        <p class="small warn-text" id="mail-warn" hidden>${t('mail.outsideWarn')}</p></fieldset>
      <label>${t('mail.subject')}<input name="subject" maxlength="200" required></label>
      <label>${t('mail.message')}<textarea name="message" rows="5" maxlength="5000"></textarea></label>
      <p class="small muted">${t('mail.recorded')}</p>
      <p class="err" id="mail-err" role="alert"></p>
      <div class="row-end"><button type="button" class="btn ghost" data-close>${t('a.cancel')}</button><button class="btn primary" id="mail-go">${icon('send')}${t('mail.sendBtn')}</button></div>
    </form>`, { wide: true });
    const f = $('#f-mail', el);
    const sel = () => $$('input[name=d]:checked', f);
    const firstName = (r.client[0] && r.client[0].name.split(' ')[0]) || '';
    const refresh = () => {
      const list = sel(), bytes = list.reduce((n, x) => n + Number(x.dataset.size || 0), 0);
      $('#mail-size', el).textContent = list.length ? t('mail.sizeLine', { n: list.length, s: size(bytes), max: r.max_mb }) : '';
      $('#mail-size', el).classList.toggle('warn-text', bytes > r.max_mb * 1048576);
      if (!f.subject.dataset.touched) {
        const first = docs.find((d) => String(d.id) === (list[0] && list[0].value));
        f.subject.value = first ? `${first.title}${list.length > 1 ? ` + ${list.length - 1}` : ''} — ${c.case_no || ''}`.trim() : '';
      }
    };
    f.subject.oninput = () => { f.subject.dataset.touched = '1'; };
    f.message.value = t('mail.defaultMsg', { name: firstName, chamber: r.from.name, me: S.me.user.name });
    $$('input[name=d]', f).forEach((x) => { x.onchange = refresh; });
    f.extra.oninput = () => { $('#mail-warn', el).hidden = !f.extra.value.trim(); };
    refresh();
    f.onsubmit = async (e) => {
      e.preventDefault();
      const err = $('#mail-err', el); err.textContent = '';
      const body = { case_id: caseId, documents: sel().map((x) => Number(x.value)), users: $$('input[name=u]:checked', f).map((x) => Number(x.value)),
        extra: f.extra.value.split(/[\s,;]+/).filter(Boolean), subject: f.subject.value.trim(), message: f.message.value.trim() };
      if (!body.documents.length) { err.textContent = t('err.emailNoFiles'); return; }
      if (!body.users.length && !body.extra.length) { err.textContent = t('err.emailNoRecipients'); return; }
      $('#mail-go', el).disabled = true;
      try { const x = await api('POST', '/api/email/send', body); close(); toast(t('mail.sent', { n: x.to.length })); drawMailLog(caseId); }
      catch (x) { err.textContent = x.message; $('#mail-go', el).disabled = false; drawMailLog(caseId); }
    };
  }
  async function drawMailLog(caseId) {
    const el = document.getElementById('mail-log');
    if (!el || Number(el.dataset.case) !== Number(caseId)) return;
    let r;
    try { r = await api('GET', `/api/email/log?case=${caseId}`); } catch { el.hidden = true; return; }
    const who = (x) => x.recipients.map((p) => `<span class="mail-chip ${p.kind}" title="${esc(p.email)}">${esc(p.name || p.email)}</span>`).join('');
    el.innerHTML = `<header><h3>${icon('mail')}${t('mail.logTitle')}</h3><span class="muted small">${t('mail.logCount', { n: r.emails.length })}</span></header>
      ${r.emails.length ? `<ul class="mail-list">${r.emails.map((x) => `<li class="${x.status}">
        <div class="mail-top"><b>${esc(x.subject)}</b>${x.status === 'sent' ? chip(t('mail.stSent'), 'ok') : chip(t('mail.stFailed'), 'danger')}</div>
        <div class="mail-meta">${t('mail.byOn', { name: esc(x.sent_by_name || '—'), d: fTime(x.created_at) })}</div>
        <div class="mail-to">${t('mail.toLabel')} ${who(x)}</div>
        <div class="mail-att">${x.files.map((fl) => `<a href="/api/documents/${fl.id}" target="_blank" rel="noopener" title="SHA-256 ${esc(fl.sha256)}">${icon('doc')}${esc(fl.name)}</a>`).join('')}</div>
        ${x.message ? `<details><summary>${t('mail.showMsg')}</summary><pre class="mail-body">${esc(x.message)}</pre></details>` : ''}
        ${x.error ? `<p class="small warn-text">${esc(x.error)}</p>` : ''}</li>`).join('')}</ul>` : `<p class="muted small">${t('mail.logEmpty')}</p>`}`;
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-mail]');
    if (!b || !b.dataset.case) return;
    e.preventDefault();
    emailDialog(Number(b.dataset.case), String(b.dataset.mail || '').split(',').filter(Boolean));
  });

  /* ------------------------------------------------------------------ login --- */
  async function renderLogin() {
    if (S.me) return go(home());
    try { await loadMe(); return go(home()); } catch { /* not signed in */ }
    if (!S.region) { try { S.region = await api('GET', '/api/region'); } catch { /* older server */ } }
    if (!feat('hindi') && S.lang !== 'en') { S.lang = 'en'; store.set('ld-lang', 'en'); }
    applyTheme();
    const m = S.meta || {};
    $app.innerHTML = `<div class="login">
      <section class="login-hero">
        <div class="lh-brand">${LOGO}<div><h1>${t('app.name')}</h1><p>${t('login.tag')}</p></div></div>
        <ul class="lh-points">
          ${['calendar', 'bell', 'cases', 'shield'].map((ic, i) => `<li>${icon(ic)}<span><b>${t(`login.p${i + 1}`)}</b>${t(`login.p${i + 1}d`)}</span></li>`).join('')}
        </ul>
        ${m.demo ? `<p class="lh-demo">${icon('alert')} ${t('login.fictional')}</p>` : ''}
      </section>
      <section class="login-panel">${m.setup ? `
        <div class="lp-head"><h2>${t('setup.title')}</h2></div>
        <p class="small muted">${t('setup.sub')}</p>
        <form id="f-setup" class="form" autocomplete="on">
          <label>${t('setup.chamber')}<input name="chamber_name" required maxlength="160" placeholder="${t('setup.chamberPh')}"></label>
          <label>${t('setup.city')}<input name="city" maxlength="80"></label>
          <label>${t('setup.name')}<input name="name" required maxlength="120" autocomplete="name"></label>
          <label>${t('f.email')}<input name="email" type="email" required autocomplete="username"></label>
          <label>${t('f.mobile')}<input name="phone" type="tel" inputmode="numeric" placeholder="${t('f.mobilePh')}"></label>
          <label>${t('f.password')}<input name="password" type="password" required minlength="8" autocomplete="new-password"><small>${t('setup.pwNote')}</small></label>
          <button class="btn primary block" type="submit">${t('setup.go')}</button>
        </form>
        <p class="err" id="login-err" role="alert"></p>
      </section>
    </div>` : `
        <div class="lp-head"><h2>${t('login.title')}</h2></div>
        ${m.demo ? `<div class="seg full" role="tablist">
          <button type="button" data-tab="adv" class="on">${t('login.tab.adv')}</button>
          <button type="button" data-tab="cli">${t('login.tab.client')}</button>
          <button type="button" data-tab="ven">${t('login.tab.vendor')}</button>
        </div>` : ''}
        <form id="f-adv" class="form" autocomplete="on">
          <label>${t('f.email')}<input name="email" type="email" required autocomplete="username"></label>
          <label>${t('f.password')}<input name="password" type="password" required autocomplete="current-password"></label>
          <button class="btn primary block" type="submit">${t('login.signin')}</button>
        </form>
        <form id="f-cli" class="form" hidden>
          <label>${t('f.mobile')}<input name="phone" type="tel" inputmode="numeric" placeholder="${t('f.mobilePh')}" required></label>
          <div id="otp-box" hidden>
            <label>${t('login.code')}<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6"></label>
            <p class="demo-code" id="demo-code"></p>
          </div>
          <button class="btn primary block" type="submit" id="cli-btn">${t('login.sendCode')}</button>
          <p class="muted small" id="cli-note">${t('login.clientNote')}</p>
        </form>
        <p class="err" id="login-err" role="alert"></p>
        ${m.platform ? `<p class="muted small">${t('plat.newHere')} <a href="/register">${t('plat.register')}</a> · <a href="/home">${t('plat.home')}</a> · <a href="/account">${t('plat.account')}</a></p>` : ''}
        ${m.demo ? `<div class="demo-box">
          <h3>${t('login.quick')}</h3>
          ${[['adv', (r) => !['client', 'detective'].includes(r)], ['cli', (r) => r === 'client'], ['ven', (r) => r === 'detective']].map(([g, ok]) => {
            const list = (m.demoLogins || []).filter((d) => ok(d.role));
            return list.length ? `<h4 class="demo-h">${t(`login.tab.${g === 'adv' ? 'adv' : g === 'cli' ? 'client' : 'vendor'}`)}</h4><div class="demo-grid">${list.map((d) => `<button type="button" class="demo-btn" data-as="${d.as}">
            <i>${initials(d.name)}</i><span><b>${esc(d.name)}</b><small>${esc([roleL(d.role), ['client', 'detective'].includes(d.role) ? d.phone : ''].filter(Boolean).join(' · '))}</small></span></button>`).join('')}</div>` : '';
          }).join('')}
          <p class="muted small">${t('login.demoPw', { pw: esc(m.demoPassword) })}</p></div>` : ''}
        <p class="lang-link"${feat('hindi') ? '' : ' hidden'}><button type="button" data-lang="${S.lang === 'en' ? 'hi' : 'en'}">${t('lang.other')}</button></p>
      </section>
    </div>`}`;
    const err = $('#login-err');
    const done = async () => { await loadMe(); go(home()); };
    if (m.setup) {
      $('#f-setup').onsubmit = async (e) => {
        e.preventDefault();
        err.textContent = '';
        try { await api('POST', '/api/auth/setup', { ...Object.fromEntries(new FormData(e.target)), lang: S.lang }); S.meta.setup = false; await done(); } catch (x) { err.textContent = x.message; }
      };
      return;
    }
    $$('[data-tab]').forEach((b) => { b.onclick = () => {
      $$('[data-tab]').forEach((x) => x.classList.toggle('on', x === b));
      $('#f-adv').hidden = b.dataset.tab !== 'adv';
      $('#f-cli').hidden = b.dataset.tab === 'adv';   // clients and vendors both sign in with their mobile number
      $('#cli-note').textContent = t(b.dataset.tab === 'ven' ? 'login.vendorNote' : 'login.clientNote');
      err.textContent = '';
    }; });
    $('#f-adv').onsubmit = async (e) => {
      e.preventDefault();
      err.textContent = '';
      const f = new FormData(e.target);
      try { await api('POST', '/api/auth/login', { email: f.get('email'), password: f.get('password') }); await done(); } catch (x) { err.textContent = x.message; }
    };
    let sent = false;
    $('#f-cli').onsubmit = async (e) => {
      e.preventDefault();
      err.textContent = '';
      const f = new FormData(e.target);
      try {
        if (!sent) {
          const r = await api('POST', '/api/auth/otp/send', { phone: f.get('phone') });
          sent = true;
          $('#otp-box').hidden = false;
          $('#cli-btn').textContent = t('login.verify');
          if (r.demoCode) $('#demo-code').innerHTML = t('login.demoCode', { code: `<b>${esc(r.demoCode)}</b>` });
          $('[name=code]').focus();
        } else {
          await api('POST', '/api/auth/otp/verify', { phone: f.get('phone'), code: f.get('code') });
          await done();
        }
      } catch (x) { err.textContent = x.message; }
    };
    $$('[data-as]').forEach((b) => { b.onclick = async () => {
      try { await api('POST', '/api/auth/demo', { as: b.dataset.as }); await done(); } catch (x) { err.textContent = x.message; }
    }; });
  }

  /* ---------------------------------------------------------------- consent --- */
  async function renderConsent() {
    const c = S.me.consent || {};
    $app.innerHTML = `<div class="consent-page">
      <div class="consent-card">
        <div class="cc-head">${LOGO}<div><small>${t('app.name')}</small><h1>${t('consent.title')}</h1></div>${langSwitch()}</div>
        <p class="lead">${t('consent.intro', { name: esc(S.me.user.name) })}</p>
        <div class="notice">
          ${['collect', 'why', 'who', 'keep', 'rights', 'contact'].map((k) => `<section><h3>${t(`consent.${k}.t`)}</h3><p>${t(`consent.${k}.d`)}</p></section>`).join('')}
        </div>
        <form id="f-consent" class="consent-form">
          <label class="check req"><input type="checkbox" name="docs" ${c.docs ? 'checked' : ''}><span><b>${t('consent.docs')}</b><small>${t('consent.required')}</small></span></label>
          <p class="group-label">${t('consent.optional')}</p>
          ${['email', 'push', 'sms', 'whatsapp'].map((k) => `<label class="check"><input type="checkbox" name="${k}" ${c[k] ? 'checked' : ''}><span><b>${t(`consent.ch.${k}`)}</b></span></label>`).join('')}
          <p class="muted small">${t('consent.draft')}</p>
          <div class="row-end"><button type="button" class="btn ghost" id="c-out">${t('a.signout')}</button><button class="btn primary" id="c-go" type="submit" ${c.docs ? '' : 'disabled'}>${t('consent.agree')}</button></div>
        </form>
      </div></div>`;
    const form = $('#f-consent');
    form.docs.onchange = () => { $('#c-go').disabled = !form.docs.checked; };
    $('#c-out').onclick = signOut;
    form.onsubmit = async (e) => {
      e.preventDefault();
      const body = {};
      for (const k of ['docs', 'email', 'push', 'sms', 'whatsapp']) body[k] = form[k].checked;
      await api('POST', '/api/consent', body);
      await loadMe();
      toast(t('consent.thanks'));
      go('#/my');
    };
  }

  /* -------------------------------------------------------------- dashboard --- */

  /* ---------------------------------------------- the chamber at a glance (dashboard charts) ---
     Plain HTML and SVG. Colours by job: one hue for single-series magnitude, fixed categorical order for the two- and
     three-series charts, the status colours (with their words) for hearing outcomes. Every chart has a hover tooltip and
     a table view, and the numbers are always written out, so nothing depends on colour alone. */
  const MON = { en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    hi: ['जन', 'फ़र', 'मार्च', 'अप्रै', 'मई', 'जून', 'जुला', 'अग', 'सित', 'अक्टू', 'नव', 'दिस'] };
  const monL = (ym) => `${MON[S.lang === 'hi' ? 'hi' : 'en'][Number(ym.slice(5, 7)) - 1]} ${ym.slice(2, 4)}`;
  const insTable = (head, rows) => `<details class="ins-tbl"><summary>${t('ins.table')}</summary><div class="table-wrap"><table>
      <thead><tr>${head.map((h, i) => `<th class="${i ? 'num' : ''}">${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td class="${i ? 'num' : ''}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
  // horizontal bars, one hue: label, bar, value (written out)
  function insBars(items, unit) {
    const max = Math.max(1, ...items.map((x) => x.n));
    return `<div class="ins-hbars">${items.map((x) => `<div class="ins-hrow" data-tip="${esc(`${x.label}: ${x.n} ${unit}`)}">
      <span class="ins-hl">${esc(x.label)}</span><span class="ins-htrack"><i style="width:${Math.max(2, (x.n / max) * 100).toFixed(1)}%"></i></span>
      <b class="ins-hv">${x.n}</b></div>`).join('')}</div>`;
  }
  // grouped columns by month, 2 or 3 series on one axis; fmt formats the values (counts or money)
  function insColumns(months, series, fmt) {
    const W = 680, H = 210, L = 44, B = 26, T = 10, plotW = W - L - 8, plotH = H - B - T;
    const max = Math.max(1, ...months.flatMap((m) => series.map((s) => m[s.key])));
    const step = (() => { const raw = max / 3; const p = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= raw); })();
    const top = Math.ceil(max / step) * step;
    const slot = plotW / months.length, gap = 2, bw = Math.max(3, (slot - 8 - gap * (series.length - 1)) / series.length);
    const y = (v) => T + plotH - (v / top) * plotH;
    const grid = [0, 1, 2, 3].map((i) => i * step).filter((v) => v <= top).map((v) => `<line x1="${L}" x2="${W - 8}" y1="${y(v)}" y2="${y(v)}" class="ins-grid"/>
      <text x="${L - 6}" y="${y(v) + 4}" class="ins-ax" text-anchor="end">${esc(fmt(v, true))}</text>`).join('');
    const bars = months.map((m, i) => series.map((s, j) => {
      const v = m[s.key], h = Math.max(v ? 2 : 0, y(0) - y(v)), x = L + i * slot + 4 + j * (bw + gap);
      const r = Math.min(4, bw / 2, h);
      // 4px rounded data end, square at the baseline
      const path = h ? `M${x},${y(0)} V${y(0) - h + r} Q${x},${y(0) - h} ${x + r},${y(0) - h} H${x + bw - r} Q${x + bw},${y(0) - h} ${x + bw},${y(0) - h + r} V${y(0)} Z` : '';
      return `<g class="ins-mark" data-tip="${esc(`${monL(m.month)} · ${s.label}: ${fmt(v)}`)}"><rect x="${x - 1}" y="${T}" width="${bw + 2}" height="${plotH}" class="ins-hit"/>${path ? `<path d="${path}" style="fill:var(${s.color})"/>` : ''}</g>`;
    }).join('') + `<text x="${L + i * slot + slot / 2}" y="${H - 8}" class="ins-ax" text-anchor="middle">${esc(monL(m.month))}</text>`).join('');
    return `<div class="ins-legend">${series.map((s) => `<span><i style="background:var(${s.color})"></i>${esc(s.label)}</span>`).join('')}</div>
      <svg class="ins-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(series.map((s) => s.label).join(', '))}">${grid}
        <line x1="${L}" x2="${W - 8}" y1="${y(0)}" y2="${y(0)}" class="ins-base"/>${bars}</svg>`;
  }
  // disposed cases by result: won / lost / settled / withdrawn / other (and those with no result recorded yet)
  const RESULT_KEYS = ['won', 'lost', 'settled', 'withdrawn', 'other'];
  function insResults(r) {
    const known = RESULT_KEYS.reduce((s, k) => s + r[k], 0), all = known + r.unknown;
    if (!all) return `<section class="ins-card"><h4>${t('ins.results')}</h4><p class="muted small">${t('ins.none')}</p></section>`;
    const decided = r.won + r.lost;
    const pct = (n) => (known ? Math.round((n / known) * 100) : 0);
    return `<section class="ins-card"><h4>${t('ins.results')}</h4>
      ${decided ? `<p class="ins-hero"><b>${Math.round((r.won / decided) * 100)}%</b><span>${t('ins.winRate', { w: r.won, n: decided })}</span></p>` : ''}
      ${known ? `<div class="ins-stack">${RESULT_KEYS.filter((k) => r[k]).map((k) => `<i class="ins-r-${k}" style="flex:${r[k]}" data-tip="${esc(`${t(`res.${k}`)}: ${r[k]} (${pct(r[k])}%)`)}"></i>`).join('')}</div>` : ''}
      <ul class="ins-out">${RESULT_KEYS.map((k) => `<li><i class="ins-r-${k}"></i>${t(`res.${k}`)} <b>${r[k]}</b> <span class="muted">${pct(r[k])}%</span></li>`).join('')}</ul>
      ${r.unknown ? `<p class="small muted">${t('ins.resUnknown', { n: r.unknown })}</p>` : ''}</section>`;
  }
  async function drawInsights(el) {
    const canMoney = S.me.user.role === 'senior' || Boolean(S.me.user.billing);
    const [d, money] = await Promise.all([api('GET', '/api/dashboard/insights'), canMoney ? api('GET', '/api/billing/report').catch(() => null) : null]);
    const T = d.totals, H = d.hearings, hTot = H.held + H.adjourned + H.missed;
    const kpi = (n, label, to) => `<a class="ins-kpi" href="${to}"><b>${n}</b><span>${label}</span></a>`;
    const caseSeries = [{ key: 'opened', label: t('ins.opened'), color: '--ins-s1' }, { key: 'disposed', label: t('ins.disposed'), color: '--ins-s2' }];
    const moneySeries = [{ key: 'charged', label: t('ins.charged'), color: '--ins-s1' }, { key: 'collected', label: t('ins.collected'), color: '--ins-s2' },
      { key: 'paidOut', label: t('ins.paidOut'), color: '--ins-s3' }];
    const rs = (p, short) => { const v = Number(p || 0) / 100, c = REG().symbol, l = REG().locale; return short && v >= 1000 ? `${c}${(v / 1000).toLocaleString(l, { maximumFractionDigits: 1 })}k` : `${c}${v.toLocaleString(l, { maximumFractionDigits: 0 })}`; };
    const stageItems = d.stages.map((x) => ({ label: pick(x.label, S.lang), n: x.n }));
    const courtItems = d.courts.map((x) => ({ label: x.label || t('ins.otherCourts'), n: x.n }));
    const outcome = [['held', 'good', '✓'], ['adjourned', 'warning', '↻'], ['missed', 'critical', '!']];
    el.innerHTML = `<header class="spot-h"><h3>${icon('dashboard')}${t('ins.title')}</h3><small class="muted">${t('ins.sub')}</small></header>
      <div class="ins-kpis">${kpi(T.total, t('ins.k.total'), '#/cases')}${kpi(T.active, t('ins.k.active'), '#/cases')}${kpi(T.disposed, t('ins.k.disposed'), '#/cases')}
        ${kpi(T.clients, t('ins.k.clients'), '#/cases')}${kpi(T.newThisMonth, t('ins.k.new'), '#/cases')}${kpi(T.upcoming, t('ins.k.upcoming'), '#/calendar')}</div>
      <div class="ins-grid2">
        <section class="ins-card ins-wide"><h4>${t('ins.flow')}</h4>${insColumns(d.months, caseSeries, (v) => String(v))}
          ${insTable([t('ins.month'), t('ins.opened'), t('ins.disposed')], d.months.map((m) => [monL(m.month), m.opened, m.disposed]))}</section>
        <section class="ins-card"><h4>${t('ins.byStage')}</h4>${stageItems.length ? insBars(stageItems, t('ins.cases')) : `<p class="muted small">${t('ins.none')}</p>`}</section>
        <section class="ins-card"><h4>${t('ins.byCourt')}</h4>${courtItems.length ? insBars(courtItems, t('ins.cases')) : `<p class="muted small">${t('ins.none')}</p>`}</section>
        <section class="ins-card"><h4>${t('ins.byLawyer')}</h4>${d.lawyers.length ? insBars(d.lawyers, t('ins.cases')) : `<p class="muted small">${t('ins.none')}</p>`}</section>
        <section class="ins-card"><h4>${t('ins.hearings')}</h4>
          ${hTot ? `<div class="ins-stack">${outcome.filter(([k]) => H[k]).map(([k, st]) => `<i class="ins-st-${st}" style="flex:${H[k]}" data-tip="${esc(`${t(`ins.h.${k}`)}: ${H[k]} (${Math.round((H[k] / hTot) * 100)}%)`)}"></i>`).join('')}</div>
            <ul class="ins-out">${outcome.map(([k, st, mark]) => `<li><i class="ins-st-${st}">${mark}</i>${t(`ins.h.${k}`)} <b>${H[k]}</b> <span class="muted">${hTot ? Math.round((H[k] / hTot) * 100) : 0}%</span></li>`).join('')}</ul>
            <p class="small muted">${t('ins.missedNote')}</p>` : `<p class="muted small">${t('ins.none')}</p>`}</section>
        ${insResults(d.results)}
        ${money ? `<section class="ins-card ins-wide"><h4>${t('ins.money')}</h4>${insColumns(money.months, moneySeries, (v, short) => rs(v, short))}
          ${insTable([t('ins.month'), t('ins.charged'), t('ins.collected'), t('ins.paidOut')], money.months.map((m) => [monL(m.month), rs(m.charged), rs(m.collected), rs(m.paidOut)]))}</section>` : ''}
      </div><div class="ins-tip" hidden></div>`;
    // one tooltip for the whole section, following the pointer; any mark with data-tip shows it
    const tip = $('.ins-tip', el);
    el.onpointermove = (e) => {
      const m = e.target.closest('[data-tip]');
      if (!m || !el.contains(m)) { tip.hidden = true; return; }
      tip.textContent = m.dataset.tip; tip.hidden = false;
      const box = el.getBoundingClientRect();
      tip.style.left = `${Math.min(e.clientX - box.left + 12, box.width - tip.offsetWidth - 4)}px`;
      tip.style.top = `${e.clientY - box.top - tip.offsetHeight - 10}px`;
    };
    el.onpointerleave = () => { tip.hidden = true; };
  }

  async function renderDashboard() {
    const v = shell('dashboard', t('nav.dashboard'));
    v.innerHTML = `<div class="loading">${t('loading')}</div>`;
    const d = await api('GET', '/api/dashboard');
    const hour = localHour();
    const greet = hour < 12 ? t('greet.morning') : hour < 17 ? t('greet.afternoon') : t('greet.evening');
    const first = S.me.user.name.split(' ')[0];
    // tiles either open a page (#/...) or scroll to a section of the dashboard
    const tile = (n, label, sub, cls, to) => {
      const inner = `<b>${n}</b><span>${label}</span>${sub ? `<small>${sub}</small>` : ''}`;
      return to.startsWith('#/') ? `<a class="tile ${cls}" href="${to}">${inner}</a>` : `<button type="button" class="tile ${cls}" data-scroll="${to}">${inner}</button>`;
    };
    const row = (h) => `<a class="hrow" href="#/case/${h.case_id}" style="--c:${esc(h.lawyer_color)}">
        <span class="hr-time">${esc(h.hearing_time || '—')}</span>
        <span class="hr-main"><b>${esc(h.case_no)}</b> <span class="muted">${esc(parties(h))}</span><small>${esc(h.court)}${h.court_hall ? ` · ${esc(h.court_hall)}` : ''} · ${esc(purposeL(h.purpose))}</small></span>
        <span class="hr-who"><i style="background:${esc(h.lawyer_color)}"></i>${esc(h.lawyer_name)}</span>${h.vc_link ? `<span class="vc-tag">${icon('video')}</span>` : ''}</a>`;
    v.innerHTML = `<div class="dash">
      <div class="dash-head">
        <div><h2>${greet}, ${esc(first)}</h2><p class="muted">${fFull(d.today)} · ${t('dash.sub')}</p></div>
        <div class="dash-actions">
          <button class="btn" id="dash-free">${icon('free')}${t('fd.title')}</button>
          <button class="btn" id="dash-away">${icon('plane')}${t('away.short')}</button>
          <button class="btn" id="run-rem">${icon('bell')}${t('dash.runReminders')}</button>
          ${S.me.user.role === 'senior' && S.me.demo ? `<button class="btn ghost" id="reset">${t('dash.reset')}</button>` : ''}
        </div>
      </div>
      <div class="tiles">
        ${tile(d.counts.today, t('dash.today'), fDay(d.today), 'blue', `#/calendar/${d.today}`)}
        ${tile(d.counts.next, t('dash.next'), fDay(d.next), 'indigo', `#/calendar/${d.next}`)}
        ${tile(d.counts.week, t('dash.week'), t('dash.week.sub'), 'teal', '#/calendar')}
        ${tile(d.counts.missed, t('dash.missed'), t('dash.missed.sub'), d.counts.missed ? 'red' : 'ok', 'attention')}
        ${tile(d.counts.soon, t('dash.deadlines'), t('dash.deadlines.sub'), d.counts.soon ? 'amber' : 'ok', 'attention')}
        ${tile(d.counts.active, t('dash.active'), t('dash.active.sub'), 'slate', '#/cases')}
      </div>
      <section class="card ins" id="ins"><div class="loading">${t('loading')}</div></section>
      <div class="dash-grid">
        <section class="card span2"><header><h3>${icon('calendar')}${t('dash.todayList', { d: fDay(d.today) })}</h3><a href="#/calendar/${d.today}" class="link">${t('dash.courtDay')}</a></header>
          ${d.todayList.length ? `<div class="hrows">${d.todayList.map(row).join('')}</div>` : empty(t('dash.noneToday'), 'calendar')}</section>
        <section class="card" id="attention"><header><h3>${icon('alert')}${t('dash.attention')}</h3></header>
          ${d.proxy.length || d.missed.length || d.deadlines.length ? `<ul class="attn">
            ${d.proxy.map((p) => `<li class="red"><a href="#/calendar/${p.hearing_date}"><b>${t('away.proxy')}</b> · ${esc(p.case_no)}<small>${fDay(p.hearing_date)} · ${esc(p.name)} · ${esc(awayKind(p.kind))}${p.vc ? ` · ${t('away.vcOk')}` : ''}</small></a></li>`).join('')}
            ${d.missed.map((h) => `<li class="red"><a href="#/case/${h.case_id}"><b>${t('h.missed')}</b> · ${esc(h.case_no)}<small>${fDay(h.hearing_date)} · ${esc(h.lawyer_name)}</small></a></li>`).join('')}
            ${d.deadlines.map((x) => { const n = D.diff(d.today, x.due_date); return `<li class="${n < 0 ? 'red' : n <= 1 ? 'amber' : ''}"><a href="#/case/${x.case_id}"><b>${esc(x.title)}</b> · ${esc(x.case_no)}<small>${n < 0 ? t('dl.overdue', { n: -n }) : n === 0 ? t('dl.today') : t('dl.in', { n })} · ${esc(x.lawyer_name)}</small></a></li>`; }).join('')}
          </ul>` : empty(t('dash.allClear'))}</section>
        <section class="card span2"><header><h3>${icon('cases')}${t('dash.next.list', { d: fDay(d.next) })}</h3><a href="#/calendar/${d.next}" class="link">${t('dash.courtDay')}</a></header>
          ${d.nextList.length ? `<div class="hrows">${d.nextList.map(row).join('')}</div>` : empty(t('dash.noneNext'), 'calendar')}</section>
        <section class="card"><header><h3>${icon('user')}${t('dash.team')}</h3></header>
          <table class="team"><thead><tr><th>${t('dash.adv')}</th><th>${t('dash.casesN')}</th><th>${t('dash.weekN')}</th><th></th></tr></thead><tbody>
          ${d.workload.map((w) => `<tr><td><a href="#/cases?lawyer=${w.id}" class="who"><i style="background:${esc(w.color)}">${initials(w.name)}</i><span>${esc(w.name)}<small>${esc(roleL(w.role))}</small></span></a></td><td>${w.cases}</td><td>${w.week}</td><td>${w.missed ? chip(`${w.missed}`, 'danger') : ''}</td></tr>`).join('')}
          </tbody></table></section>
        <section class="card"><header><h3>${icon('clock')}${t('dash.activity')}</h3></header>
          <ul class="activity">${d.activity.map((a) => `<li><b>${esc(a.name || '—')}</b> ${esc(t(`act.${a.action}`))}${a.case_no ? ` · <a href="#/case/${a.case_id}">${esc(a.case_no)}</a>` : ''}${a.target && !a.action.startsWith('demo') ? ` <span class="muted">(${esc(a.target)})</span>` : ''}<small>${ago(a.created_at)}</small></li>`).join('') || `<li class="muted">${t('dash.noActivity')}</li>`}</ul></section>
        <section class="card"><header><h3>${icon('star')}${t('dash.feedback')}</h3></header>
          <p class="fb-score"><b>${d.feedback.avg || '—'}</b><span>/ 5 · ${t('dash.fbCount', { n: d.feedback.n })}</span></p>
          <ul class="activity">${d.feedback.latest.map((f) => `<li>${'★'.repeat(f.score)}${'☆'.repeat(5 - f.score)} <b>${esc(f.name)}</b>${f.comment ? `<small>“${esc(f.comment)}”</small>` : ''}</li>`).join('')}</ul>
          ${d.requests.length ? `<h4 class="sub">${t('dash.requests')}</h4><ul class="activity">${d.requests.map((r) => `<li><b>${esc(r.name)}</b> · ${esc(t(`req.${r.kind}`))}${r.note ? `<small>${esc(r.note)}</small>` : ''}</li>`).join('')}</ul>` : ''}
          <p class="muted small">${t('dash.fbPrivate')}</p></section>
        <section class="card"><header><h3>${icon('plane')}${t('dash.away')}</h3></header>
          ${d.away.length ? `<ul class="away-list">${d.away.map((a) => `<li><button type="button" class="away-item" data-away="${a.id}" style="--c:${esc(a.color)}">
            <i style="background:${esc(a.color)}">${initials(a.name)}</i><span><b>${esc(a.name)}</b><small>${awayIcon(a.kind)} ${esc(awayKind(a.kind))} · ${esc(awaySpan(a))}${a.place ? ` · ${esc(a.place)}` : ''}${a.case_no ? ` · ${esc(a.case_no)}` : ''}</small></span></button></li>`).join('')}</ul>`
            : empty(t('dash.noAway'))}</section>
      </div></div>`;
    wireAway(v, d.away);
    drawInsights($('#ins', v)).catch((e) => { $('#ins', v).innerHTML = `<p class="err">${esc(e.message)}</p>`; });
    $('#dash-free').onclick = () => freeDatesModal();
    $('#dash-away').onclick = () => awayForm();
    $$('[data-scroll]', v).forEach((b) => { b.onclick = () => document.getElementById(b.dataset.scroll)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    $('#run-rem').onclick = async (e) => {
      e.target.disabled = true;
      const r = await api('POST', '/api/demo/run-reminders');
      await loadMe();
      toast(t('dash.remDone', { n: r.created }), { label: t('nav.alerts'), fn: () => go('#/alerts') });
      renderDashboard();
    };
    const reset = $('#reset');
    if (reset) reset.onclick = async () => {
      if (!confirm(t('dash.resetConfirm'))) return;
      reset.disabled = true;
      await api('POST', '/api/demo/reset');
      await loadMe();
      toast(t('dash.resetDone'));
      renderDashboard();
    };
  }

  /* --------------------------------------------------------------- calendar --- */
  const VIEWS = ['week', 'month', 'day', 'list'];
  async function renderCalendar(arg) {
    const C = S.cal;
    if (arg && /^\d{4}-\d{2}-\d{2}$/.test(arg)) { C.anchor = arg; C.view = 'day'; history.replaceState(null, '', '#/calendar'); }
    if (!C.view) C.view = isClient() || window.matchMedia('(max-width: 760px)').matches ? 'list' : 'week';
    if (!C.anchor) C.anchor = today();
    const v = shell('calendar', isClient() ? t('nav.hearings') : t('nav.calendar'));
    const lawyers = (S.me.lawyers || []).filter((l) => ['partner', 'junior'].includes(l.role) || l.role === 'senior');
    const multi = isLead() || S.me.user.role === 'clerk';
    v.innerHTML = `<div class="cal">
      <div class="cal-bar">
        <div class="cal-nav">
          <button class="btn sm" data-nav="0">${t('cal.today')}</button>
          <button class="icon-btn" data-nav="-1" aria-label="${t('a.prev')}">${icon('left')}</button>
          <button class="icon-btn" data-nav="1" aria-label="${t('a.next')}">${icon('right')}</button>
          <h2 class="cal-title" id="cal-title"></h2>
        </div>
        <div class="cal-tools">
          ${isClient() ? '' : `<div class="seg" role="tablist">${VIEWS.map((x) => `<button data-view="${x}" class="${C.view === x ? 'on' : ''}">${t(`cal.${x}`)}</button>`).join('')}</div>`}
          ${C.view === 'day' ? `<button class="btn sm ghost" id="print">${icon('print')}<span class="lbl">${t('cal.print')}</span></button>` : ''}
          ${isStaff() ? `<button class="btn sm" id="free-dates" title="${t('fd.title')}">${icon('free')}<span class="lbl">${t('fd.title')}</span></button>
          <button class="btn sm" id="add-away" title="${t('away.title')}">${icon('plane')}<span class="lbl">${t('away.short')}</span></button>
          <button class="btn primary sm" id="add-h">${icon('plus')}${t('cal.add')}</button>` : ''}
        </div>
      </div>
      ${multi && lawyers.length > 1 ? `<div class="chips-row" id="lawyer-chips">
        <button class="lchip ${C.filter.size ? '' : 'on'}" data-all>${t('cal.all')}</button>
        ${lawyers.filter((l) => l.role !== 'senior').map((l) => `<button class="lchip ${C.filter.has(l.id) ? 'on' : ''}" data-lawyer="${l.id}" style="--c:${esc(l.color)}"><i></i>${esc(l.name)}</button>`).join('')}
      </div>` : ''}
      <div id="cal-body" class="cal-body"><div class="loading">${t('loading')}</div></div>
      ${isStaff() && C.view === 'week' ? `<p class="muted small hint">${icon('swap')} ${t('cal.dragHint')}</p>` : ''}
    </div>`;
    $$('[data-view]', v).forEach((b) => { b.onclick = () => { C.view = b.dataset.view; renderCalendar(); }; });
    const step = (n) => {
      if (n === 0) C.anchor = today();
      else if (C.view === 'month') C.anchor = D.addMonths(C.anchor, n);
      else if (C.view === 'day') { C.anchor = D.add(C.anchor, n); if (D.dow(C.anchor) === 0) C.anchor = D.add(C.anchor, n); }
      else C.anchor = D.add(C.anchor, n * (C.view === 'list' ? 30 : 7));
      drawCalendar();
    };
    $$('[data-nav]', v).forEach((b) => { b.onclick = () => step(Number(b.dataset.nav)); });
    swipeNav($('#cal-body', v), step);
    $$('[data-lawyer]', v).forEach((b) => { b.onclick = () => {
      const id = Number(b.dataset.lawyer);
      if (C.filter.has(id)) C.filter.delete(id); else C.filter.add(id);
      renderCalendar();
    }; });
    const all = $('[data-all]', v);
    if (all) all.onclick = () => { C.filter.clear(); renderCalendar(); };
    const add = $('#add-h');
    if (add) add.onclick = () => hearingForm(null, { date: C.view === 'day' ? C.anchor : today() });
    const pr = $('#print');
    if (pr) pr.onclick = () => window.print();
    const fdb = $('#free-dates');
    if (fdb) fdb.onclick = () => freeDatesModal(C.filter.size === 1 ? [...C.filter][0] : null);
    const aw = $('#add-away');
    if (aw) aw.onclick = () => awayForm({ date: C.view === 'day' ? C.anchor : '' });
    drawCalendar();
  }

  // A two-finger sideways swipe on a trackpad, or a finger swipe on a phone, moves the calendar.
  function swipeNav(el, step) {
    let acc = 0, locked = false, idle, x0 = null, y0 = 0;
    el.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      clearTimeout(idle);
      idle = setTimeout(() => { locked = false; acc = 0; }, 220);   // one step per gesture, momentum included
      if (locked) return;
      acc += e.deltaX;
      if (Math.abs(acc) > 80) { locked = true; step(acc > 0 ? 1 : -1); }
    }, { passive: false });
    el.addEventListener('touchstart', (e) => { if (e.touches.length === 1) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; } }, { passive: true });
    el.addEventListener('touchend', (e) => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
      x0 = null;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
    }, { passive: true });
  }

  /* ------------------------------------------------ calendar data, away days --- */
  const covers = (a, d) => a.from_date <= d && a.to_date >= d;
  // away for some other matter on that day: the hearing needs a proxy (the matter they travel for is no clash)
  const awayFor = (list, userId, d, caseId) => (list || []).find((a) => a.user_id === userId && covers(a, d) && (!a.case_id || a.case_id !== caseId)) || null;
  const awayKind = (k) => t(`away.kind.${k}`);
  const awayIs = (k) => t(`away.is.${k}`);   // the form used inside a sentence
  const awaySpan = (a) => (a.from_date === a.to_date ? fDay(a.from_date) : `${fDay(a.from_date)} – ${fDay(a.to_date)}`);
  const awayIcon = (k) => icon(k === 'leave' ? 'leave' : 'plane');
  const awayChip = (a, d = '') => `<button type="button" class="away-chip k-${a.kind}" data-away="${a.id}" data-aday="${d}" style="--c:${esc(a.color)}">
      ${awayIcon(a.kind)}<span><b>${esc(a.name)}</b> · ${esc(awayKind(a.kind))}${a.place ? ` · ${esc(a.place)}` : ''}</span></button>`;
  const warnToast = (w) => toast(t('h.awayWarn', { name: w.name, kind: awayIs(w.kind), d: fDay(w.date) }));

  async function fetchCal(from, to) {
    const ids = [...S.cal.filter].join(',');
    const r = await api('GET', `/api/hearings?from=${from}&to=${to}${ids ? `&lawyers=${ids}` : ''}`);
    for (const h of r.hearings) h._away = h.status === 'scheduled' ? awayFor(r.away, h.lawyer_id, h.hearing_date, h.case_id) : null;
    return r;
  }
  function wireAway(root, list) {
    $$('[data-away]', root).forEach((b) => { b.onclick = (e) => { e.stopPropagation(); awayModal(list.find((a) => String(a.id) === b.dataset.away), b.dataset.aday); }; });
  }
  const proxyChip = (h) => (h._away ? chip(`${awayIcon(h._away.kind)}${t('away.proxy')}`, 'danger') : '');

  function hCard(h, { compact = false } = {}) {
    const missed = h.status === 'scheduled' && h.hearing_date < today();
    const drag = isStaff() && h.status === 'scheduled' && !isClient();
    return `<article class="hcard ${h.status} ${missed ? 'missed' : ''} ${h._away ? 'clash' : ''} ${compact ? 'compact' : ''}" data-hid="${h.id}" ${drag ? 'draggable="true"' : ''} style="--c:${esc(h.lawyer_color)}" tabindex="0">
      <div class="hc-top"><span class="hc-time">${h.hearing_time ? `${icon('clock')}${esc(h.hearing_time)}` : `<span class="muted">${t('h.listed')}</span>`}</span>${h.vc_link ? `<span class="vc-tag" title="${t('h.vc')}">${icon('video')}</span>` : ''}</div>
      <div class="hc-case">${esc(h.case_no)}</div>
      <div class="hc-parties">${esc(parties(h))}</div>
      <div class="hc-place">${icon('pin')}${esc(h.court)}${h.court_hall ? ` · ${esc(h.court_hall)}` : ''}</div>
      <div class="hc-foot"><span class="hc-purpose">${esc(purposeL(h.purpose))}</span>${statusChip(h)}${proxyChip(h)}</div>
      ${isClient() ? '' : `<div class="hc-who"><i></i>${esc(h.lawyer_name)}</div>`}
    </article>`;
  }

  async function drawCalendar() {
    const C = S.cal;
    const body = $('#cal-body');
    const title = $('#cal-title');
    if (!body) return;
    const t0 = today();
    if (C.view === 'week') {
      const mon = D.monday(C.anchor), sun = D.add(mon, 6);
      title.textContent = `${fmt(mon, { day: 'numeric', month: 'short' })} – ${fmt(sun, { day: 'numeric', month: 'short', year: 'numeric' })}`;
      const { hearings: hs, away } = await fetchCal(mon, sun);
      body.innerHTML = `<div class="week">${[0, 1, 2, 3, 4, 5, 6].map((i) => {
        const d = D.add(mon, i), list = hs.filter((h) => h.hearing_date === d), out = away.filter((a) => covers(a, d));
        return `<section class="wcol ${d === t0 ? 'today' : ''} ${i === 6 ? 'sunday' : ''} ${d < t0 ? 'past' : ''}" data-date="${d}">
          <header class="whead"><span class="wday">${fmt(d, { weekday: 'short' })}</span><span class="wnum">${fmt(d, { day: 'numeric' })}</span><span class="wcount">${list.length ? t('cal.count', { n: list.length }) : i === 6 ? t('cal.closed') : ''}</span></header>
          <div class="wlist" data-drop="${d}">${out.map((a) => awayChip(a, d)).join('')}${list.map((h) => hCard(h)).join('') || (out.length ? '' : `<div class="wempty">${i === 6 ? '' : '—'}</div>`)}</div></section>`;
      }).join('')}</div>`;
      wireCards(body, hs);
      wireDrag(body, hs, away);
      wireAway(body, away);
    } else if (C.view === 'month') {
      const m1 = D.month1(C.anchor), start = D.monday(m1), end = D.add(start, 41);
      title.textContent = fmt(m1, { month: 'long', year: 'numeric' });
      const { hearings: hs, away } = await fetchCal(start, end);
      const heads = [0, 1, 2, 3, 4, 5, 6].map((i) => `<span>${fmt(D.add(start, i), { weekday: 'short' })}</span>`).join('');
      body.innerHTML = `<div class="month"><div class="mhead">${heads}</div><div class="mgrid">${Array.from({ length: 42 }, (_, i) => {
        const d = D.add(start, i), list = hs.filter((h) => h.hearing_date === d), out = D.dow(d) === 0 ? [] : away.filter((a) => covers(a, d));
        const room = Math.max(1, 3 - Math.min(out.length, 2));
        return `<button class="mcell ${d.slice(0, 7) !== m1.slice(0, 7) ? 'other' : ''} ${d === t0 ? 'today' : ''} ${D.dow(d) === 0 ? 'sunday' : ''}" data-day="${d}">
          <span class="mnum">${fmt(d, { day: 'numeric' })}</span>
          ${out.slice(0, 2).map((a) => `<span class="mitem away" style="--c:${esc(a.color)}">${awayIcon(a.kind)}${esc(a.name.split(' ')[0])}</span>`).join('')}
          ${list.slice(0, room).map((h) => `<span class="mitem ${h.status === 'scheduled' && h.hearing_date < t0 ? 'missed' : ''} ${h._away ? 'clash' : ''}" style="--c:${esc(h.lawyer_color)}">${esc(h.case_no)}</span>`).join('')}
          ${list.length > room ? `<span class="mmore">${t('cal.more', { n: list.length - room })}</span>` : ''}
          ${list.length ? `<span class="mdot">${list.length}</span>` : ''}</button>`;
      }).join('')}</div></div>`;
      $$('[data-day]', body).forEach((b) => { b.onclick = () => { C.anchor = b.dataset.day; C.view = 'day'; renderCalendar(); }; });
    } else if (C.view === 'day') {
      title.textContent = fFull(C.anchor);
      const { hearings: hs, away } = await fetchCal(C.anchor, C.anchor);
      const courts = new Map();
      for (const h of hs) {
        if (!courts.has(h.court)) courts.set(h.court, new Map());
        const halls = courts.get(h.court), k = h.court_hall || '—';
        if (!halls.has(k)) halls.set(k, []);
        halls.get(k).push(h);
      }
      body.innerHTML = `<div class="courtday">
        <div class="print-head">${t('app.name')} · ${t('cal.causeList')} · ${fFull(C.anchor)}</div>
        ${away.length ? `<section class="away-today"><h3>${icon('plane')}${t('away.today')}</h3><div class="away-row">${away.map((a) => awayChip(a, C.anchor)).join('')}</div></section>` : ''}
        ${hs.length ? [...courts].map(([court, halls]) => `<section class="court-group"><h3>${icon('gavel')}${esc(court)}<span class="muted">${t('cal.count', { n: [...halls.values()].flat().length })}</span></h3>
          ${[...halls].map(([hall, list]) => `<div class="hall"><h4>${esc(hall)}</h4>${list.map((h) => `<button class="crow ${h.status} ${h.status === 'scheduled' && h.hearing_date < t0 ? 'missed' : ''} ${h._away ? 'clash' : ''}" data-hid="${h.id}" style="--c:${esc(h.lawyer_color)}">
              <span class="cr-time">${esc(h.hearing_time || '—')}</span>
              <span class="cr-main"><b>${esc(h.case_no)}</b><span>${esc(parties(h))}</span></span>
              <span class="cr-purpose">${esc(purposeL(h.purpose))}</span>
              <span class="cr-who">${isClient() ? '' : `<i></i>${esc(h.lawyer_name)}`}</span>
              <span class="cr-flags">${statusChip(h)}${proxyChip(h)}${h.vc_link ? `<span class="vc-tag">${icon('video')}</span>` : ''}</span></button>`).join('')}</div>`).join('')}</section>`).join('')
          : empty(D.dow(C.anchor) === 0 ? t('cal.sundayEmpty') : t('cal.dayEmpty'), 'calendar')}</div>`;
      wireCards(body, hs);
      wireAway(body, away);
    } else {
      const from = C.anchor, to = D.add(from, 30);
      title.textContent = `${fmt(from, { day: 'numeric', month: 'short' })} – ${fmt(to, { day: 'numeric', month: 'short', year: 'numeric' })}`;
      const { hearings: hs, away } = await fetchCal(from, to);
      const dayset = new Set(hs.map((h) => h.hearing_date));
      for (const a of away) for (let d = a.from_date < from ? from : a.from_date; d <= a.to_date && d <= to; d = D.add(d, 1)) if (D.dow(d) !== 0) dayset.add(d);
      const days = [...dayset].sort();
      body.innerHTML = days.length ? `<div class="agenda">${days.map((d) => `<section class="aday ${d === t0 ? 'today' : ''}">
          <h3><span>${relDay(d)}</span><small>${fFull(d)}</small></h3>
          ${away.some((a) => covers(a, d)) ? `<div class="away-row">${away.filter((a) => covers(a, d)).map((a) => awayChip(a, d)).join('')}</div>` : ''}
          <div class="alist">${hs.filter((h) => h.hearing_date === d).map((h) => hCard(h, { compact: true })).join('')}</div></section>`).join('')}</div>`
        : empty(t('cal.listEmpty'), 'calendar');
      wireCards(body, hs);
      wireAway(body, away);
    }
  }

  function wireCards(root, hs) {
    $$('[data-hid]', root).forEach((el) => {
      const open = () => hearingModal(hs.find((h) => String(h.id) === el.dataset.hid));
      el.addEventListener('click', open);
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(); });
    });
  }
  function wireDrag(root, hs, away) {
    let dragId = null;
    $$('[draggable=true]', root).forEach((el) => {
      el.addEventListener('dragstart', (e) => { dragId = el.dataset.hid; e.dataTransfer.setData('text/plain', dragId); el.classList.add('dragging'); });
      el.addEventListener('dragend', () => { el.classList.remove('dragging'); $$('.drop-on', root).forEach((x) => x.classList.remove('drop-on')); });
    });
    $$('[data-drop]', root).forEach((zone) => {
      zone.addEventListener('dragover', (e) => { if (dragId) { e.preventDefault(); zone.classList.add('drop-on'); } });
      zone.addEventListener('dragleave', () => zone.classList.remove('drop-on'));
      zone.addEventListener('drop', async (e) => {
        e.preventDefault();
        zone.classList.remove('drop-on');
        const h = hs.find((x) => String(x.id) === (e.dataTransfer.getData('text/plain') || dragId));
        dragId = null;
        const to = zone.dataset.drop;
        if (!h || h.hearing_date === to) return;
        if (D.dow(to) === 0 && !confirm(t('cal.sundayConfirm'))) return;
        const a = awayFor(away, h.lawyer_id, to, h.case_id);
        if (a && !confirm(t('cal.awayConfirm', { name: a.name, kind: awayIs(a.kind), d: fDay(to) }))) return;
        const from = h.hearing_date;
        try {
          const r = await api('PATCH', `/api/hearings/${h.id}`, { date: to });
          if (r.warning) warnToast(r.warning);
          else toast(t('cal.moved', { case: h.case_no, d: fDay(to) }), { label: t('a.undo'), fn: async () => { await api('PATCH', `/api/hearings/${h.id}`, { date: from }); drawCalendar(); } });
          drawCalendar();
        } catch (x) { toast(x.message); }
      });
    });
  }

  /* ----------------------------------------------------------- hearing views --- */
  function hearingModal(h) {
    if (!h) return;
    const missed = h.status === 'scheduled' && h.hearing_date < today();
    const canAct = isStaff() && h.status === 'scheduled';
    const m = modal(`${esc(h.case_no)} · ${esc(purposeL(h.purpose))}`, `
      <div class="hm" style="--c:${esc(h.lawyer_color)}">
        <p class="hm-parties">${esc(parties(h))}</p>
        ${missed ? `<p class="banner danger">${icon('alert')}${t('h.missedLong')}</p>` : ''}
        ${h._away ? `<div class="banner danger">${awayIcon(h._away.kind)}<span>${t('away.hearingBanner', { name: esc(h._away.name), kind: esc(awayIs(h._away.kind)), place: h._away.place ? ` (${esc(h._away.place)})` : '' })}</span></div>` : ''}
        <dl class="facts">
          <div><dt>${icon('calendar')}${t('f.date')}</dt><dd>${fFull(h.hearing_date)}${h.hearing_time ? ` · ${esc(h.hearing_time)}` : ` · <span class="muted">${t('h.listed')}</span>`}</dd></div>
          <div><dt>${icon('pin')}${t('f.court')}</dt><dd>${esc(h.court)}${h.court_hall ? ` · ${esc(h.court_hall)}` : ''}</dd></div>
          <div><dt>${icon('gavel')}${t('f.purpose')}</dt><dd>${esc(purposeL(h.purpose))} ${statusChip(h)}</dd></div>
          ${isClient() ? '' : `<div><dt>${icon('user')}${t('f.advocate')}</dt><dd><i class="dotc"></i>${esc(h.lawyer_name)}${h.client_name ? ` · ${t('f.client')}: ${esc(h.client_name)}` : ''}</dd></div>`}
          ${h.outcome ? `<div><dt>${icon('doc')}${t('f.outcome')}</dt><dd>${esc(h.outcome)}</dd></div>` : ''}
        </dl>
        ${h.vc_link ? `<a class="btn vc block" href="${esc(h.vc_link)}" target="_blank" rel="noopener">${icon('video')}${t('h.join')}</a>` : ''}
        <div class="hm-actions">
          ${canAct ? `<button class="btn primary" data-a="outcome">${icon('check')}${t('h.record')}</button>
          <button class="btn" data-a="edit">${icon('edit')}${t('a.edit')}</button>
          ${h.client_name ? `<button class="btn" data-a="remind">${icon('bell')}${t('h.remind')}</button>` : ''}
          ${h._away ? `<button class="btn" data-a="who">${icon('users')}${t('away.whoFree')}</button>` : ''}` : ''}
          <a class="btn ghost" href="#/case/${h.case_id}" data-close>${icon('cases')}${t('h.openCase')}</a>
        </div>
        <div class="who-box"></div>
      </div>`);
    $$('[data-a]', m.el).forEach((b) => { b.onclick = async () => {
      if (b.dataset.a === 'edit') { m.close(); hearingForm(h); }
      if (b.dataset.a === 'outcome') { m.close(); outcomeForm(h); }
      if (b.dataset.a === 'who') whoIsFree($('.who-box', m.el), h.hearing_date);
      if (b.dataset.a === 'remind') {
        b.disabled = true;
        await api('POST', `/api/hearings/${h.id}/notify-client`);
        toast(t('h.reminded', { name: h.client_name }));
      }
    }; });
  }

  const purposeOptions = (sel) => Object.keys(S.meta.purposes).map((k) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(purposeL(k))}</option>`).join('');
  const stageOptions = (sel) => Object.keys(S.meta.stages).map((k) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(stageL(k))}</option>`).join('');

  async function hearingForm(h, { date, caseId, lawyerId, court } = {}) {
    const editing = Boolean(h);
    let cases = [];
    let caseSel = '';
    if (!editing && !caseId) {
      cases = (await api('GET', '/api/cases')).cases;
      caseSel = `<label>${t('f.case')}<select name="case_id" required><option value="">${t('f.choose')}</option>${cases.map((c) => `<option value="${c.id}">${esc(c.case_no)} — ${esc(c.petitioner)}</option>`).join('')}</select></label>`;
    }
    const m = modal(editing ? t('h.editTitle', { case: esc(h.case_no) }) : t('h.addTitle'), `
      <form class="form" id="f-h">
        ${caseSel}
        <div class="fd" id="fd-h"></div>
        <div class="two"><label>${t('f.date')}<input type="date" name="date" required value="${esc(editing ? h.hearing_date : date || today())}"></label>
        <label>${t('f.time')}<input type="time" name="time" value="${esc(editing ? h.hearing_time || '' : '')}"><small>${t('f.timeHint')}</small></label></div>
        <label>${t('f.purpose')}<select name="purpose">${purposeOptions(editing ? h.purpose : 'arguments')}</select></label>
        <label>${t('f.hall')}<input name="court_hall" value="${esc(editing ? h.court_hall || '' : '')}" placeholder="${t('f.hallPh')}"></label>
        <label>${t('f.vc')}<input name="vc_link" type="url" value="${esc(editing ? h.vc_link || '' : '')}" placeholder="https://"><small>${t('f.vcHint')}</small></label>
        ${editing ? `<p class="muted small">${icon('bell')} ${t('h.moveNote')}</p>` : ''}
        <div class="row-end"><button type="button" class="btn ghost" data-close>${t('a.cancel')}</button><button class="btn primary">${t('a.save')}</button></div>
      </form>`, { wide: true });
    const form = $('#f-h', m.el);
    const box = $('#fd-h', m.el);
    const showFree = (lw, ct) => {
      if (!lw) { box.innerHTML = ''; return; }
      freeDates(box, { lawyer: lw, court: ct, exclude: editing ? h.id : 0, picked: form.date.value, onPick: (d) => { form.date.value = d; } });
    };
    if (editing) showFree(h.lawyer_id, h.court);
    else if (caseId) showFree(lawyerId, court);
    else form.case_id.onchange = () => { const c = cases.find((x) => String(x.id) === form.case_id.value); showFree(c && c.lawyer_id, c && c.court); };
    form.onsubmit = async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(form));
      try {
        const r = editing ? await api('PATCH', `/api/hearings/${h.id}`, f) : await api('POST', '/api/hearings', { ...f, case_id: caseId || f.case_id });
        m.close();
        if (r.warning) warnToast(r.warning); else toast(editing ? t('h.saved') : t('h.added'));
        route();
      } catch (x) { toast(x.message); }
    };
  }

  function outcomeForm(h) {
    const m = modal(t('h.recordTitle', { case: esc(h.case_no), d: fDay(h.hearing_date) }), `
      <form class="form" id="f-o">
        <div class="seg full"><label class="segopt"><input type="radio" name="status" value="held" checked><span>${t('h.held')}</span></label><label class="segopt"><input type="radio" name="status" value="adjourned"><span>${t('h.adjourned')}</span></label></div>
        <label>${t('f.whatHappened')}<textarea name="outcome" rows="3" required placeholder="${t('f.outcomePh')}"></textarea></label>
        <fieldset><legend>${t('h.nextDate')}</legend>
          <div class="fd" id="fd-o"></div>
          <div class="two"><label>${t('f.date')}<input type="date" name="next_date" min="${today()}"></label><label>${t('f.time')}<input type="time" name="next_time"></label></div>
          <label>${t('f.purpose')}<select name="next_purpose">${purposeOptions(h.purpose)}</select></label>
          <label>${t('f.stage')}<select name="stage"><option value="">${t('f.stageSame')}</option>${stageOptions('')}</select></label>
          <label class="h-result" hidden>${t('res.label')}<select name="result"><option value="">${t('res.none')}</option>${RESULT_KEYS.map((k) => `<option value="${k}">${t(`res.${k}`)}</option>`).join('')}</select></label>
        </fieldset>
        <p class="muted small">${icon('bell')} ${t('h.outcomeNote')}</p>
        <div class="row-end"><button type="button" class="btn ghost" data-close>${t('a.cancel')}</button><button class="btn primary">${t('a.save')}</button></div>
      </form>`, { wide: true });
    const form = $('#f-o', m.el);
    { const hf = $('select[name=stage]', m.el), hr = $('.h-result', m.el);
      if (hf && hr) hf.addEventListener('change', () => { hr.hidden = hf.value !== 'disposed'; }); }
    freeDates($('#fd-o', m.el), { lawyer: h.lawyer_id, court: h.court, onPick: (d) => { form.next_date.value = d; } });
    form.onsubmit = async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(form));
      try {
        const r = await api('POST', `/api/hearings/${h.id}/outcome`, f);
        m.close();
        if (r.warning) warnToast(r.warning);
        else toast(f.next_date ? t('h.nextSaved', { d: fDay(f.next_date) }) : t('h.saved'));
        route();
      } catch (x) { toast(x.message); }
    };
  }

  /* -------------------------------------------------------------- free dates --- */
  // The dates an advocate can offer when the court asks for the next date. Tap one to use it.
  async function freeDates(box, opts) {
    let from = opts.from || '';
    let picked = opts.picked || '';
    let byDate = new Map();
    const word = (x) => t(`fd.${x.status}`);
    const showDetail = (d) => {
      const x = byDate.get(d), el = $('.fd-detail', box);
      if (!x || !el) return;
      el.hidden = false;
      el.innerHTML = `<p><b>${esc(fFull(d))}</b> · ${esc(word(x))}${x.n ? ` · ${t('cal.count', { n: x.n })}` : ''}</p>
        ${x.away ? `<p>${awayIcon(x.away.kind)} ${esc(awayKind(x.away.kind))}${x.away.place ? ` · ${esc(x.away.place)}` : ''}${x.away.case_no ? ` · ${esc(x.away.case_no)}` : ''}</p>` : ''}
        ${x.cases && x.cases.length ? `<ul>${x.cases.map((c) => `<li>${esc(c.time || '—')} · <b>${esc(c.case_no)}</b> · ${esc(c.court)} · ${esc(purposeL(c.purpose))}</li>`).join('')}</ul>` : ''}
        ${x.deadlines ? `<p class="muted">${t('fd.deadlines', { n: x.deadlines })}</p>` : ''}
        <button type="button" class="btn sm ghost" data-who>${icon('users')}${t('away.whoFree')}</button><div class="who-box"></div>`;
      $('[data-who]', el).onclick = () => whoIsFree($('.who-box', el), d);
    };
    const pick = (d) => {
      picked = d;
      $$('.fd-day', box).forEach((b) => b.classList.toggle('picked', b.dataset.fd === d));
      showDetail(d);
      if (opts.onPick) opts.onPick(d);
    };
    const draw = async () => {
      box.innerHTML = `<div class="fd-load">${t('loading')}</div>`;
      let r;
      try {
        r = await api('GET', `/api/free-dates?${new URLSearchParams({ lawyer: opts.lawyer || '', court: opts.court || '', exclude: opts.exclude || '', from, days: 42 })}`);
      } catch (x) { box.innerHTML = `<p class="muted small">${esc(x.message)}</p>`; return; }
      from = r.from;
      byDate = new Map(r.days.map((x) => [x.date, x]));
      const first = D.monday(r.from);
      const weeks = [];
      for (let mon = first; mon <= r.to; mon = D.add(mon, 7)) {
        weeks.push(`<div class="fd-week"><span class="fd-mon">${fmt(mon, { day: 'numeric', month: 'short' })}</span>${[0, 1, 2, 3, 4, 5].map((i) => {
          const d = D.add(mon, i), x = byDate.get(d);
          if (!x) return '<span class="fd-day off"></span>';
          return `<button type="button" class="fd-day ${x.status}${r.best.includes(d) ? ' best' : ''}${picked === d ? ' picked' : ''}" data-fd="${d}" title="${esc(fFull(d))}">
            <b>${fmt(d, { day: 'numeric' })}</b><small>${esc(word(x))}</small>${x.deadlines ? '<i class="fd-dl"></i>' : ''}</button>`;
        }).join('')}</div>`);
      }
      box.innerHTML = `<div class="fd-head">
          <span class="fd-title">${icon('free')}<b>${t('fd.title')}</b><small>${esc(r.lawyer.name)}${r.court ? ` · ${esc(r.court)}` : ''}</small></span>
          <span class="fd-nav"><button type="button" class="icon-btn" data-fdnav="-1" aria-label="${t('a.prev')}" ${r.from <= D.add(today(), 1) ? 'disabled' : ''}>${icon('left')}</button><button type="button" class="icon-btn" data-fdnav="1" aria-label="${t('a.next')}">${icon('right')}</button></span></div>
        ${r.best.length ? `<div class="fd-best"><span>${t('fd.best')}</span>${r.best.map((d) => `<button type="button" class="chip ok" data-fd="${d}">${esc(fDay(d))}</button>`).join('')}</div>` : ''}
        <div class="fd-grid"><div class="fd-week fd-hdr"><span class="fd-mon"></span>${[0, 1, 2, 3, 4, 5].map((i) => `<span>${fmt(D.add(first, i), { weekday: 'short' })}</span>`).join('')}</div>${weeks.join('')}</div>
        <div class="fd-legend"><span class="free">${t('fd.free')}</span><span class="light">${t('fd.light')}</span><span class="busy">${t('fd.busy')}</span><span class="away">${t('fd.away')}</span><span class="tap">${t('fd.pickHint')}</span></div>
        <div class="fd-detail" hidden></div>`;
      $$('[data-fd]', box).forEach((b) => { b.onclick = () => pick(b.dataset.fd); });
      $$('[data-fdnav]', box).forEach((b) => { b.onclick = () => { from = D.add(from, Number(b.dataset.fdnav) * 42); if (from <= today()) from = ''; draw(); }; });
      if (picked && byDate.has(picked)) showDetail(picked);
    };
    await draw();
  }

  async function freeDatesModal(lawyerId) {
    const me = S.me.user;
    const advs = S.me.lawyers || [];
    const own = ['partner', 'junior'].includes(me.role) ? me.id : null;
    const first = Number(lawyerId) || own || (advs.find((l) => l.role !== 'senior') || advs[0] || {}).id;
    const courts = (await api('GET', '/api/cases?status=all')).courts;
    const m = modal(t('fd.title'), `<p class="muted small">${t('fd.intro')}</p>
      <div class="two"><label>${t('f.advocate')}<select id="fd-l">${advs.map((l) => `<option value="${l.id}" ${l.id === first ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label>
      <label>${t('f.court')}<select id="fd-c"><option value="">${t('fd.anyCourt')}</option>${courts.map((c) => `<option>${esc(c)}</option>`).join('')}</select></label></div>
      <div class="fd" id="fd-m"></div>`, { wide: true });
    const run = () => freeDates($('#fd-m', m.el), { lawyer: $('#fd-l', m.el).value, court: $('#fd-c', m.el).value });
    $('#fd-l', m.el).onchange = run;
    $('#fd-c', m.el).onchange = run;
    run();
  }

  // Who could appear on a given day (a proxy): free advocates first, then those already in court, the away last.
  async function whoIsFree(el, d) {
    el.innerHTML = `<div class="fd-load">${t('loading')}</div>`;
    try {
      const r = await api('GET', `/api/availability?date=${d}`);
      el.innerHTML = `<p class="muted small avail-head">${t('avail.title', { d: esc(fDay(d)) })}</p><ul class="avail">${r.people.map((p) => `<li class="${p.away ? 'away' : p.n ? 'busy' : 'free'}">
        <i style="background:${esc(p.color)}">${initials(p.name)}</i><span><b>${esc(p.name)}</b><small>${p.away
          ? `${awayIcon(p.away.kind)} ${esc(awayKind(p.away.kind))}${p.away.place ? ` · ${esc(p.away.place)}` : ''}`
          : p.n ? `${t('cal.count', { n: p.n })} · ${esc(p.courts.join(', '))}` : t('fd.free')}</small></span></li>`).join('')}</ul>`;
    } catch (x) { el.innerHTML = `<p class="muted small">${esc(x.message)}</p>`; }
  }

  async function awayForm({ userId, date, caseId } = {}) {
    const me = S.me.user;
    const advs = S.me.lawyers || [];
    const junior = me.role === 'junior';
    const first = Number(userId) || (['senior', 'partner', 'junior'].includes(me.role) ? me.id : (advs.find((l) => l.role !== 'senior') || advs[0] || {}).id);
    const d0 = date && date >= today() ? date : S.me.nextCourtDay;   // never suggest a Sunday
    const m = modal(t('away.title'), `<form class="form" id="f-away">
      ${junior ? '' : `<label>${t('f.advocate')}<select name="user_id">${advs.map((l) => `<option value="${l.id}" ${l.id === first ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label>`}
      <div class="seg full">${['outstation', 'leave', 'other'].map((k, i) => `<label class="segopt"><input type="radio" name="kind" value="${k}" ${i === 0 ? 'checked' : ''}><span>${awayKind(k)}</span></label>`).join('')}</div>
      <div class="two"><label>${t('away.from')}<input type="date" name="from" required min="${today()}" value="${d0}"></label><label>${t('away.to')}<input type="date" name="to" required min="${d0}" value="${d0}"></label></div>
      <label>${t('away.place')}<input name="place" maxlength="160" placeholder="${t('away.placePh')}"></label>
      <label>${t('away.case')}<select name="case_id"><option value="">${t('away.noCase')}</option></select><small>${t('away.caseHint')}</small></label>
      <label>${t('away.note')}<textarea name="note" rows="2" maxlength="500"></textarea></label>
      <p class="muted small">${icon('bell')} ${t('away.formNote')}</p>
      <div class="row-end"><button type="button" class="btn ghost" data-close>${t('a.cancel')}</button><button class="btn primary">${t('a.save')}</button></div></form>`);
    const form = $('#f-away', m.el);
    const loadCases = async () => {
      const r = await api('GET', `/api/cases?status=active${junior ? '' : `&lawyer=${form.user_id.value}`}`);
      form.case_id.innerHTML = `<option value="">${t('away.noCase')}</option>${r.cases.map((c) => `<option value="${c.id}" ${c.id === Number(caseId) ? 'selected' : ''}>${esc(c.case_no)} — ${esc(c.client_name || c.petitioner)}</option>`).join('')}`;
    };
    if (!junior) form.user_id.onchange = loadCases;
    form.from.onchange = () => { form.to.min = form.from.value; if (form.to.value < form.from.value) form.to.value = form.from.value; };
    loadCases();
    form.onsubmit = async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(form));
      try {
        const r = await api('POST', '/api/away', { ...f, user_id: junior ? me.id : Number(f.user_id), case_id: Number(f.case_id) || null });
        m.close();
        if (r.conflicts.length) conflictsModal(r.conflicts); else toast(t('away.saved'));
        route();
      } catch (x) { toast(x.message); }
    };
  }

  function conflictsModal(list) {
    const m = modal(t('away.conflictsTitle'), `<p>${t('away.conflictsNote')}</p>
      <ul class="conflicts">${list.map((h) => `<li><div><b>${esc(fDay(h.hearing_date))}</b> · <a href="#/case/${h.case_id}" data-close>${esc(h.case_no)}</a>
        <small>${esc(h.court)} · ${esc(purposeL(h.purpose))}${h.vc ? ` · ${t('away.vcOk')}` : ''}</small></div>
        <button type="button" class="btn sm" data-who="${h.hearing_date}">${icon('users')}${t('away.whoFree')}</button><div class="who-box"></div></li>`).join('')}</ul>
      <div class="row-end"><button type="button" class="btn primary" data-close>${t('a.close')}</button></div>`);
    $$('[data-who]', m.el).forEach((b) => { b.onclick = () => whoIsFree(b.nextElementSibling, b.dataset.who); });
  }

  function awayModal(a, day) {
    if (!a) return;
    const when = day && covers(a, day) ? day : (a.from_date < today() ? today() : a.from_date);
    const m = modal(`${esc(a.name)} · ${esc(awayKind(a.kind))}`, `<div class="hm" style="--c:${esc(a.color)}">
      <dl class="facts">
        <div><dt>${icon('calendar')}${t('away.when')}</dt><dd>${esc(awaySpan(a))}</dd></div>
        ${a.place ? `<div><dt>${icon('pin')}${t('away.place')}</dt><dd>${esc(a.place)}</dd></div>` : ''}
        ${a.case_no ? `<div><dt>${icon('cases')}${t('f.case')}</dt><dd><a href="#/case/${a.case_id}" data-close>${esc(a.case_no)}</a></dd></div>` : ''}
        ${a.note ? `<div><dt>${icon('edit')}${t('away.note')}</dt><dd>${esc(a.note)}</dd></div>` : ''}
        ${a.created_by_name ? `<div><dt>${icon('user')}${t('away.entered')}</dt><dd>${esc(a.created_by_name)}</dd></div>` : ''}
      </dl>
      <div class="hm-actions">
        ${isStaff() ? `<button class="btn" data-a="who">${icon('users')}${t('away.whoFree')}</button>` : ''}
        ${a.can_remove ? `<button class="btn ghost danger-txt" data-a="remove">${t('away.remove')}</button>` : ''}
      </div>
      <div class="who-box"></div></div>`);
    $$('[data-a]', m.el).forEach((b) => { b.onclick = async () => {
      if (b.dataset.a === 'who') whoIsFree($('.who-box', m.el), when);
      if (b.dataset.a === 'remove') {
        if (!confirm(t('away.removeConfirm'))) return;
        try { await api('DELETE', `/api/away/${a.id}`); m.close(); toast(t('away.removed')); route(); } catch (x) { toast(x.message); }
      }
    }; });
  }

  /* ------------------------------------------------------------------ cases --- */
  async function renderCases() {
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    const v = shell('cases', t('nav.cases'));
    const f = { q: params.get('q') || '', lawyer: params.get('lawyer') || '', court: '', stage: '', status: 'active' };
    v.innerHTML = `<div class="cases">
      <div class="filters">
        <label class="search">${icon('search')}<input type="search" id="q" placeholder="${t('cases.search')}" value="${esc(f.q)}"></label>
        ${isLead() || S.me.user.role === 'clerk' ? `<select id="fl"><option value="">${t('cases.allAdv')}</option>${(S.me.lawyers || []).map((l) => `<option value="${l.id}" ${String(l.id) === f.lawyer ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select>` : ''}
        <select id="fc"><option value="">${t('cases.allCourts')}</option></select>
        <select id="fs"><option value="">${t('cases.allStages')}</option>${stageOptions('')}</select>
        <select id="fst"><option value="active">${t('cases.active')}</option><option value="disposed">${t('cases.disposed')}</option><option value="all">${t('cases.all')}</option></select>
        <button class="btn primary" id="new-case">${icon('plus')}${t('cases.new')}</button>
      </div>
      <div id="case-list"><div class="loading">${t('loading')}</div></div></div>`;
    let timer;
    const load = async () => {
      const qs = new URLSearchParams({ q: $('#q').value, lawyer: $('#fl')?.value || '', court: $('#fc').value, stage: $('#fs').value, status: $('#fst').value });
      const r = await api('GET', `/api/cases?${qs}`);
      const fc = $('#fc');
      if (fc.options.length === 1) fc.insertAdjacentHTML('beforeend', r.courts.map((c) => `<option>${esc(c)}</option>`).join(''));
      const t0 = today();
      $('#case-list').innerHTML = r.cases.length ? `<div class="table-wrap"><table class="ctable">
        <thead><tr><th>${t('f.caseNo')}</th><th>${t('f.parties')}</th><th>${t('f.court')}</th><th>${t('f.advocate')}</th><th>${t('f.registered')}</th><th>${t('f.next')}</th></tr></thead>
        <tbody>${r.cases.map((c) => `<tr data-href="#/case/${c.id}" tabindex="0">
          <td><b>${esc(c.case_no)}</b><small>${esc(c.case_type)}</small></td>
          <td>${esc(parties(c))}${c.client_name ? `<small>${t('f.client')}: ${esc(c.client_name)}</small>` : ''}</td>
          <td>${esc(c.court)}<small>${esc(c.court_hall || '')} · ${esc(stageL(c.stage))}</small></td>
          <td><span class="who"><i style="background:${esc(c.lawyer_color)}">${initials(c.lawyer_name)}</i><span>${esc(c.lawyer_name)}</span></span></td>
          <td>${fDate(c.filed_on)}</td>
          <td>${c.status === 'disposed' ? chip(stageL('disposed'), 'slate') : c.next_date ? `<b class="${c.next_date === t0 ? 'today-txt' : ''}">${relDay(c.next_date)}</b>${Number(c.missed) ? chip(t('h.missed'), 'danger') : ''}` : chip(t('cases.noNext'), 'danger')}</td></tr>`).join('')}</tbody></table></div>`
        : empty(t('cases.none'), 'search');
      $$('[data-href]').forEach((tr) => { tr.onclick = () => go(tr.dataset.href); tr.onkeydown = (e) => { if (e.key === 'Enter') go(tr.dataset.href); }; });
    };
    $('#q').oninput = () => { clearTimeout(timer); timer = setTimeout(load, 250); };
    for (const id of ['#fl', '#fc', '#fs', '#fst']) if ($(id)) $(id).onchange = load;
    $('#new-case').onclick = newCaseForm;
    load();
  }

  async function newCaseForm() {
    const r = await api('GET', '/api/clients');
    const chooseLawyer = S.me.user.role !== 'junior';
    const m = modal(t('cases.new'), `<form class="form" id="f-case">
      <div class="two"><label>${t('f.caseNo')} *<input name="case_no" required placeholder="CS 101/2026"></label><label>${t('f.cnr')}<input name="cnr" maxlength="16" placeholder="16-character CNR"></label></div>
      <label>${t('f.caseType')} *<input name="case_type" required placeholder="${t('f.caseTypePh')}"></label>
      <div class="two"><label>${t('f.court')} *<input name="court" required list="courts"></label><label>${t('f.hall')}<input name="court_hall"></label></div>
      <div class="two"><label>${t('f.petitioner')} *<input name="petitioner" required></label><label>${t('f.respondent')} *<input name="respondent" required></label></div>
      <fieldset><legend>${t('f.client')}</legend>
        <label>${t('f.existingClient')}<select name="client_id"><option value="">${t('f.newClient')}</option>${r.clients.map((c) => `<option value="${c.id}">${esc(c.name)} · ${esc(c.phone || '')}</option>`).join('')}</select></label>
        <div class="two nc"><label>${t('f.name')}<input name="nc_name"></label><label>${t('f.mobile')}<input name="nc_phone" inputmode="numeric"></label></div>
        <label>${t('f.side')}<select name="client_side"><option value="petitioner">${t('f.petitioner')}</option><option value="respondent">${t('f.respondent')}</option></select></label>
      </fieldset>
      <div class="two">${chooseLawyer ? `<label>${t('f.advocate')} *<select name="lawyer_id" required>${(S.me.lawyers || []).map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join('')}</select></label>` : ''}
      <label>${t('f.opposing')}<input name="opposing_counsel"></label></div>
      <div class="two"><label>${t('f.stage')}<select name="stage">${stageOptions('admission')}</select></label><label>${t('f.registered')}<input type="date" name="filed_on" value="${today()}"></label></div>
      <fieldset><legend>${t('f.firstHearing')}</legend><div class="two"><label>${t('f.date')}<input type="date" name="fh_date"></label><label>${t('f.purpose')}<select name="fh_purpose">${purposeOptions('admission')}</select></label></div></fieldset>
      <datalist id="courts">${['District & Sessions Court', 'High Court', 'Supreme Court of India', 'Family Court', 'Civil Judge (Senior Division)', 'Civil Judge (Junior Division)', 'Judicial Magistrate First Class', 'Motor Accident Claims Tribunal', 'District Consumer Disputes Redressal Commission', 'Commercial Court', 'Labour Court', 'Rent Controller',
        'Tahsildar', 'Naib Tahsildar', 'Sub-Divisional Officer (Revenue)', 'Additional District Magistrate', 'Additional Collector I', 'Additional Collector II',
        'Collector & District Magistrate', 'Commissioner, Raipur Division', 'Additional Commissioner, Raipur Division', 'Board of Revenue, Chhattisgarh']
        .map((c) => `<option>${c}</option>`).join('')}</datalist>
      <div class="row-end"><button type="button" class="btn ghost" data-close>${t('a.cancel')}</button><button class="btn primary">${t('a.create')}</button></div></form>`, { wide: true });
    const form = $('#f-case', m.el);
    const sync = () => { $$('.nc input', form).forEach((i) => { i.disabled = Boolean(form.client_id.value); }); };
    form.client_id.onchange = sync;
    sync();
    form.onsubmit = async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(form));
      const body = { ...f, client_id: f.client_id || null, new_client: !f.client_id && f.nc_name ? { name: f.nc_name, phone: f.nc_phone } : null,
        first_hearing: f.fh_date ? { date: f.fh_date, purpose: f.fh_purpose } : null };
      try { const res = await api('POST', '/api/cases', body); m.close(); toast(t('cases.created')); go(`#/case/${res.id}`); } catch (x) { toast(x.message); }
    };
  }

  /* -------------------------------------------------------------- case page --- */
  async function renderCase(id) {
    const v = shell(isClient() ? 'my' : 'cases', t('case.title'));
    v.innerHTML = `<div class="loading">${t('loading')}</div>`;
    const r = await api('GET', `/api/cases/${id}`);
    const drafts = isStaff() && isPro() ? (await api('GET', `/api/drafts?case=${id}`)).drafts : [];
    const c = r.case, t0 = today();
    const upcoming = r.hearings.filter((h) => h.status === 'scheduled' && h.hearing_date >= t0).sort((a, b) => a.hearing_date.localeCompare(b.hearing_date));
    const missed = r.hearings.filter((h) => h.status === 'scheduled' && h.hearing_date < t0);
    const next = upcoming[0];
    if (next) next._away = awayFor(r.away, c.lawyer_id, next.hearing_date, c.id);
    const history = r.hearings.filter((h) => h !== next);
    const canEdit = isStaff();
    const cons = r.clientConsent;
    const consentIcons = cons ? ['email', 'push', 'sms', 'whatsapp'].filter((k) => cons[k]).map((k) => `<span class="mini-ch" title="${t(`consent.ch.${k}`)}">${icon({ email: 'mail', push: 'push', sms: 'sms', whatsapp: 'wa' }[k])}</span>`).join('') : '';
    const hmap = new Map(r.hearings.map((h) => [h.id, h]));
    const folders = new Map();
    for (const d of r.documents) { const k = d.hearing_id && hmap.has(d.hearing_id) ? d.hearing_id : 0; if (!folders.has(k)) folders.set(k, []); folders.get(k).push(d); }
    const docIcon = (d) => icon(d.mime.startsWith('image') ? 'img' : 'doc');
    v.innerHTML = `<div class="case">
      <a class="back" href="${isClient() ? '#/my' : '#/cases'}">${icon('left')}${isClient() ? t('nav.mycases') : t('nav.cases')}</a>
      <header class="case-head" style="--c:${esc(c.lawyer_color)}">
        <div class="ch-main">
          <p class="eyebrow">${esc(c.case_type)}</p>
          <h2>${esc(c.case_no)}</h2>
          <p class="ch-parties">${esc(c.petitioner)} <span>${t('vs')}</span> ${esc(c.respondent)}</p>
          <div class="ch-chips">${chip(esc(stageL(c.stage)), c.status === 'disposed' ? 'slate' : 'blue')}${chip(`${icon('pin')}${esc(c.court)}`)}${missed.length ? chip(t('h.missed'), 'danger') : ''}</div>
        </div>
        <div class="ch-who"><i style="background:${esc(c.lawyer_color)}">${initials(c.lawyer_name)}</i><span><small>${t('f.advocate')}</small><b>${esc(c.lawyer_name)}</b></span>
          ${isLead() ? `<button class="btn sm ghost" id="reassign">${icon('swap')}${t('case.reassign')}</button>` : ''}</div>
      </header>
      <div class="case-grid">
        <div class="col-main">
          <section class="card next-card">
            <header><h3>${icon('calendar')}${t('case.next')}</h3>${canEdit && c.status === 'active' ? `<span class="row"><button class="btn sm ghost" id="away-case" title="${t('away.forCaseTip')}">${icon('plane')}<span class="lbl">${t('away.forCase')}</span></button><button class="btn sm" id="add-hearing">${icon('plus')}${t('cal.add')}</button></span>` : ''}</header>
            ${next && next._away ? `<div class="banner danger">${awayIcon(next._away.kind)}<span>${t('away.hearingBanner', { name: esc(next._away.name), kind: esc(awayIs(next._away.kind)), place: next._away.place ? ` (${esc(next._away.place)})` : '' })}</span><button class="btn sm" data-who="${next.hearing_date}">${icon('users')}${t('away.whoFree')}</button></div><div class="who-box" id="case-who"></div>` : ''}
            ${missed.map((h) => `<div class="banner danger">${icon('alert')}<span>${t('case.missedBanner', { d: fDay(h.hearing_date) })}</span>${canEdit ? `<button class="btn sm" data-outcome="${h.id}">${t('h.record')}</button>` : ''}</div>`).join('')}
            ${next ? `<div class="next">
                <div class="next-date"><span>${fmt(next.hearing_date, { month: 'short' })}</span><b>${fmt(next.hearing_date, { day: 'numeric' })}</b><small>${fmt(next.hearing_date, { weekday: 'short' })}</small></div>
                <div class="next-info"><b>${relDay(next.hearing_date)}${next.hearing_time ? ` · ${esc(next.hearing_time)}` : ` · <span class="muted">${t('h.listed')}</span>`}</b>
                  <span>${icon('pin')}${esc(c.court)}${next.court_hall || c.court_hall ? ` · ${esc(next.court_hall || c.court_hall)}` : ''}</span>
                  <span>${icon('gavel')}${esc(purposeL(next.purpose))}</span>
                  <small class="muted">${t('case.sameAsCal')}</small></div>
                <div class="next-actions">
                  ${next.vc_link ? `<a class="btn vc" href="${esc(next.vc_link)}" target="_blank" rel="noopener">${icon('video')}${t('h.join')}</a>` : ''}
                  ${canEdit ? `<button class="btn" data-edit="${next.id}">${icon('edit')}${t('a.edit')}</button><button class="btn" data-outcome="${next.id}">${icon('check')}${t('h.record')}</button>${c.client_id ? `<button class="btn ghost" data-remind="${next.id}">${icon('bell')}${t('h.remind')}</button>` : ''}` : ''}
                </div></div>` : `<p class="muted">${c.status === 'disposed' ? t('case.disposedNote') : t('case.noNext')}</p>`}
            ${upcoming.length > 1 ? `<p class="muted small">${t('case.alsoUpcoming')}: ${upcoming.slice(1).map((h) => fDay(h.hearing_date)).join(', ')}</p>` : ''}
          </section>

          <section class="card">
            <header><h3>${icon('clock')}${t('case.history')}</h3></header>
            ${history.length ? `<ol class="timeline">${history.map((h) => `<li class="${h.status} ${h.status === 'scheduled' && h.hearing_date < t0 ? 'missed' : ''}">
              <div class="tl-date"><b>${fDate(h.hearing_date)}</b><small>${esc(purposeL(h.purpose))}</small></div>
              <div class="tl-body">${statusChip(h)} ${h.status === 'scheduled' && h.hearing_date >= t0 ? chip(t('h.upcoming'), 'blue') : ''}<p>${esc(h.outcome || (h.status === 'scheduled' ? '' : '—'))}</p>${h.updated_by_name && h.outcome ? `<small class="muted">${t('case.recordedBy', { name: esc(h.updated_by_name) })}</small>` : ''}</div></li>`).join('')}</ol>`
              : `<p class="muted">${t('case.noHistory')}</p>`}
          </section>

          <section class="card">
            <header><h3>${icon('doc')}${t('case.docs')}</h3><span class="muted small">${t('case.docsCount', { n: r.documents.length })}</span></header>
            <div class="doc-tools">${isStaff() && S.me.user.billing ? `<a class="btn sm" href="#/account/case/${c.id}">${icon('wallet')}${t('bill.caseAcc')}</a>` : ''}${isStaff() ? `<a class="btn sm ${isPro2() ? 'primary' : ''}" href="#/scan/${c.id}">${icon('camera')}${t('docs.scan')}${isPro2() ? '' : ' <i class="pro-tag">PRO 2</i>'}</a>${isPro2() ? `<a class="btn sm" href="#/spot/${c.id}">${icon('pin')}${t('spot.button')}</a>` : ''}` : ''}
              ${isStaff() && r.documents.length ? `<button type="button" class="btn sm" data-mail="" data-case="${c.id}">${icon('mail')}${t('mail.sendDocs')}</button>` : ''}
              ${isPro2() || isStaff() ? `<a class="btn sm" href="#/docs/${c.id}">${icon('doc')}${t('docs.title')}${isPro2() ? '' : ' <i class="pro-tag">PRO 2</i>'}</a>` : ''}</div>
            ${r.documents.length ? [...folders].sort((a, b) => (b[0] ? hmap.get(b[0]).hearing_date : '') .localeCompare(a[0] ? hmap.get(a[0]).hearing_date : '')).map(([k, list]) => `<div class="folder">
              <h4>${icon('cases')}${k ? t('case.folderHearing', { d: fDate(hmap.get(k).hearing_date) }) : t('case.folderGeneral')}</h4>
              <ul class="docs">${list.map((d) => `<li>
                <span class="doc-ic">${docIcon(d)}</span>
                <span class="doc-main"><b>${esc(d.title)}</b><small>${esc(d.file_name)} · ${size(d.size)} · ${esc(d.uploaded_by_name || '')} · ${fDate(d.created_at)}</small></span>
                ${canEdit ? `<button class="toggle ${d.shared ? 'on' : ''}" data-share="${d.id}" title="${t('case.shareTip')}">${d.shared ? t('case.shared') : t('case.private')}</button>` : d.uploaded_by_role === 'client' ? chip(t('case.yourUpload'), 'slate') : ''}
                <a class="icon-btn" href="/api/documents/${d.id}" target="_blank" rel="noopener" title="${t('a.view')}">${icon('eye')}</a>
                <a class="icon-btn" href="/api/documents/${d.id}?download=1" title="${t('a.download')}">${icon('download')}</a>
                ${isStaff() ? `<button type="button" class="icon-btn" data-mail="${d.id}" data-case="${c.id}" title="${t('mail.send')}">${icon('mail')}</button>` : ''}</li>`).join('')}</ul></div>`).join('')
              : `<p class="muted">${t('case.noDocs')}</p>`}
            <form class="upload" id="f-up">
              <label class="file">${icon('upload')}<span id="file-label">${t('case.choose')}</span><input type="file" name="file" required accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.txt,.odt,.xls,.xlsx"></label>
              <input name="title" placeholder="${t('case.docTitle')}">
              ${canEdit ? `<select name="hearing_id"><option value="">${t('case.folderGeneral')}</option>${r.hearings.map((h) => `<option value="${h.id}">${t('case.folderHearing', { d: fDate(h.hearing_date) })}</option>`).join('')}</select>
              <label class="inline-check"><input type="checkbox" name="shared" value="1"> ${t('case.shareClient')}</label>` : ''}
              <button class="btn primary">${t('case.upload')}</button>
            </form>
            ${isClient() ? `<p class="muted small">${t('case.clientUploadNote')}</p>` : ''}
          </section>
          ${isStaff() ? `<section class="card mail-log" id="mail-log" data-case="${c.id}"></section>` : ''}

          ${isStaff() ? `<section class="card case-drafts">
            <header><h3>${icon('draft')}${t('case.drafts')}<i class="pro-tag">PRO</i></h3>${isPro() ? `<button class="btn sm primary" id="new-draft">${icon('plus')}${t('drafts.new')}</button>` : ''}</header>
            ${!isPro() ? `<p class="muted">${t('case.draftsPro')}</p><a class="btn sm" href="#/drafts">${t('pro.see')}</a>`
              : drafts.length ? `<ul class="draft-list">${drafts.map(draftItem).join('')}</ul>` : `<p class="muted">${t('case.noDrafts')}</p>`}
          </section>` : ''}

          <section class="card">
            <header><h3>${icon('sms')}${t('case.messages')}</h3>${!isClient() && c.client_name ? `<span class="muted small">${t('case.withClient', { name: esc(c.client_name) })}</span>` : ''}</header>
            <div class="thread">${r.messages.length ? r.messages.map((m) => `<div class="msg ${m.user_id === S.me.user.id ? 'mine' : ''} ${m.role === 'client' ? 'client' : ''}">
              <b>${esc(m.name)}</b><p>${esc(m.body)}</p><small>${ago(m.created_at)}</small></div>`).join('') : `<p class="muted">${t('case.noMessages')}</p>`}</div>
            ${!isClient() && !c.client_id ? '' : `<form class="compose" id="f-msg"><textarea name="body" rows="1" required placeholder="${t('case.typeMessage')}"></textarea><button class="btn primary" aria-label="${t('a.send')}">${icon('send')}</button></form>`}
          </section>
        </div>

        <aside class="col-side">
          <section class="card">
            <header><h3>${icon('cases')}${t('case.details')}</h3>${isStaff() && isPro() ? `<button class="btn sm ghost" id="draft-details" title="${t('dr.caseDetailsNote')}">${icon('edit')}${t('dr.short')}</button>` : ''}</header>
            <dl class="facts">
              <div><dt>${t('f.caseNo')}</dt><dd>${esc(c.case_no)}</dd></div>
              <div><dt>${t('f.cnr')}</dt><dd class="mono">${esc(c.cnr || '—')}</dd></div>
              <div><dt>${t('f.court')}</dt><dd>${esc(c.court)}${c.court_hall ? `<small>${esc(c.court_hall)}</small>` : ''}</dd></div>
              <div><dt>${t('f.registered')}</dt><dd>${fDate(c.filed_on)}</dd></div>
              <div><dt>${t('f.stage')}</dt><dd>${canEdit ? `<select id="stage">${stageOptions(c.stage)}</select>` : esc(stageL(c.stage))}</dd></div>
              ${c.status === 'disposed' ? `<div><dt>${t('res.label')}</dt><dd>${canEdit ? `<select id="result"><option value="">${t('res.none')}</option>${RESULT_KEYS.map((k) => `<option value="${k}" ${c.result === k ? 'selected' : ''}>${t(`res.${k}`)}</option>`).join('')}</select>` : esc(c.result ? t(`res.${c.result}`) : t('res.none'))}</dd></div>` : ''}
              ${c.client_name ? `<div><dt>${t('f.client')}</dt><dd>${esc(c.client_name)}${c.client_side ? ` <span class="muted">(${t(`f.${c.client_side}`)})</span>` : ''}${isClient() ? '' : `<small>${esc(c.client_phone || '')} ${consentIcons ? `<span class="chs">${consentIcons}</span>` : `<span class="muted">· ${t('case.noConsent')}</span>`}</small>`}${!isClient() && c.client_id && ['senior', 'partner', 'junior'].includes(S.me.user.role) ? ` <button type="button" class="btn sm ghost" data-access="${c.client_id}">${icon('user')}${t('ca.btn')}</button>` : ''}</dd></div>` : ''}
              <div><dt>${t('f.opposing')}</dt><dd>${esc(c.opposing_counsel || '—')}</dd></div>
            </dl>
          </section>
          ${r.deadlines ? `<section class="card">
            <header><h3>${icon('alert')}${t('case.deadlines')}</h3></header>
            <ul class="deadlines">${r.deadlines.map((d) => { const n = D.diff(t0, d.due_date); return `<li class="${d.done_at ? 'done' : n < 0 ? 'red' : n <= 1 ? 'amber' : ''}">
              <label><input type="checkbox" data-dl="${d.id}" ${d.done_at ? 'checked' : ''}><span><b>${esc(d.title)}</b><small>${fDate(d.due_date)} · ${d.done_at ? t('dl.done') : n < 0 ? t('dl.overdue', { n: -n }) : n === 0 ? t('dl.today') : t('dl.in', { n })}</small></span></label></li>`; }).join('') || `<li class="muted">${t('case.noDeadlines')}</li>`}</ul>
            <form class="inline-form" id="f-dl"><input name="title" required placeholder="${t('case.dlTitle')}"><input type="date" name="due_date" required><button class="btn sm">${icon('plus')}</button></form>
          </section>
          <section class="card">
            <header><h3>${icon('edit')}${t('case.notes')}</h3><span class="muted small">${t('case.internal')}</span></header>
            <textarea id="notes" rows="4" placeholder="${t('case.notesPh')}">${esc(c.notes || '')}</textarea>
            <div class="row-end"><button class="btn sm" id="save-notes">${t('a.save')}</button></div>
          </section>
          ${r.handovers.length ? `<section class="card"><header><h3>${icon('swap')}${t('case.handovers')}</h3></header><ul class="activity">${r.handovers.map((x) => `<li><b>${esc(x.from_name || '—')} → ${esc(x.to_name)}</b>${x.note ? `<small>“${esc(x.note)}”</small>` : ''}<small>${t('case.byOn', { name: esc(x.by_name || ''), d: ago(x.created_at) })}</small></li>`).join('')}</ul></section>` : ''}
          <section class="card"><header><h3>${icon('shield')}${t('case.activity')}</h3></header>
            <ul class="activity">${r.activity.map((a) => `<li><b>${esc(a.name || '—')}</b> ${esc(t(`act.${a.action}`))}${a.target ? ` <span class="muted">(${esc(a.target)})</span>` : ''}<small>${ago(a.created_at)}</small></li>`).join('') || `<li class="muted">${t('dash.noActivity')}</li>`}</ul></section>` : ''}
        </aside>
      </div></div>`;

    const h = (id2) => r.hearings.find((x) => String(x.id) === String(id2));
    const full = (x) => ({ ...x, case_no: c.case_no, petitioner: c.petitioner, respondent: c.respondent, court: c.court, court_hall: x.court_hall || c.court_hall, lawyer_id: c.lawyer_id, lawyer_name: c.lawyer_name, lawyer_color: c.lawyer_color, client_name: c.client_name, case_id: c.id });
    $$('[data-who]', v).forEach((b) => { b.onclick = () => whoIsFree($('#case-who'), b.dataset.who); });
    const awc = $('#away-case');
    if (awc) awc.onclick = () => awayForm({ userId: c.lawyer_id, caseId: c.id, date: next ? next.hearing_date : '' });
    $$('[data-edit]', v).forEach((b) => { b.onclick = () => hearingForm(full(h(b.dataset.edit))); });
    $$('[data-outcome]', v).forEach((b) => { b.onclick = () => outcomeForm(full(h(b.dataset.outcome))); });
    $$('[data-access]', v).forEach((b) => { b.onclick = () => clientAccess(b.dataset.access); });
    $$('[data-remind]', v).forEach((b) => { b.onclick = async () => { b.disabled = true; await api('POST', `/api/hearings/${b.dataset.remind}/notify-client`); toast(t('h.reminded', { name: c.client_name })); }; });
    const addH = $('#add-hearing');
    if (addH) addH.onclick = () => hearingForm(null, { caseId: c.id, date: today(), lawyerId: c.lawyer_id, court: c.court });
    $$('[data-share]', v).forEach((b) => { b.onclick = async () => {
      const on = !b.classList.contains('on');
      await api('PATCH', `/api/documents/${b.dataset.share}`, { shared: on });
      toast(on ? t('case.nowShared') : t('case.nowPrivate'));
      renderCase(id);
    }; });
    if (isStaff()) drawMailLog(c.id);
    const fileIn = $('#f-up [type=file]');
    fileIn.onchange = () => { $('#file-label').textContent = fileIn.files[0] ? fileIn.files[0].name : t('case.choose'); };
    $('#f-up').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      if (!fd.get('shared')) fd.set('shared', '0');
      try { await api('POST', `/api/cases/${c.id}/documents`, fd, true); toast(t('case.uploaded')); renderCase(id); } catch (x) { toast(x.message); }
    };
    const msg = $('#f-msg');
    if (msg) {
      const ta = $('textarea', msg);
      ta.oninput = () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(ta.scrollHeight, 140)}px`; };
      msg.onsubmit = async (e) => { e.preventDefault(); await api('POST', `/api/cases/${c.id}/messages`, { body: ta.value }); renderCase(id); };
      const th = $('.thread', v);
      th.scrollTop = th.scrollHeight;
    }
    const st = $('#stage');
    if (st) st.onchange = async () => { await api('PATCH', `/api/cases/${c.id}`, { stage: st.value }); toast(t('case.stageSaved')); renderCase(id); };
    const rsel = $('#result');
    if (rsel) rsel.onchange = async () => { await api('PATCH', `/api/cases/${c.id}`, { result: rsel.value }); toast(t('res.saved')); };
    $$('[data-dl]', v).forEach((cb) => { cb.onchange = async () => { await api('PATCH', `/api/deadlines/${cb.dataset.dl}`, { done: cb.checked }); renderCase(id); }; });
    const fdl = $('#f-dl');
    if (fdl) fdl.onsubmit = async (e) => { e.preventDefault(); await api('POST', `/api/cases/${c.id}/deadlines`, Object.fromEntries(new FormData(fdl))); toast(t('case.dlAdded')); renderCase(id); };
    const nd = $('#new-draft');
    if (nd) nd.onclick = () => pickTemplate(c.id);
    const dd = $('#draft-details');
    if (dd) dd.onclick = () => caseDraftingModal(c.id, () => renderCase(id));
    const sn = $('#save-notes');
    if (sn) sn.onclick = async () => { await api('PATCH', `/api/cases/${c.id}`, { notes: $('#notes').value }); toast(t('case.notesSaved')); };
    const ra = $('#reassign');
    if (ra) ra.onclick = () => {
      const m = modal(t('case.reassignTitle', { case: esc(c.case_no) }), `<form class="form" id="f-ra">
        <label>${t('case.newAdv')}<select name="lawyer_id">${(S.me.lawyers || []).map((l) => `<option value="${l.id}" ${l.id === c.lawyer_id ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label>
        <label>${t('case.handoverNote')}<textarea name="handover_note" rows="3" placeholder="${t('case.handoverPh')}"></textarea></label>
        <p class="muted small">${icon('bell')} ${t('case.reassignNote')}</p>
        <div class="row-end"><button type="button" class="btn ghost" data-close>${t('a.cancel')}</button><button class="btn primary">${t('case.reassign')}</button></div></form>`);
      $('#f-ra', m.el).onsubmit = async (e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.target));
        await api('PATCH', `/api/cases/${c.id}`, { lawyer_id: Number(f.lawyer_id), handover_note: f.handover_note });
        m.close();
        toast(t('case.reassigned'));
        renderCase(id);
      };
    };
  }

  /* ------------------------------------------------------- drafting (paid plan) --- */
  const PLAN_RANK = ['free', 'pro', 'pro2', 'pro3'];
  const planAtLeast = (p) => Boolean(S.me && PLAN_RANK.indexOf(S.me.plan) >= PLAN_RANK.indexOf(p));
  const isPro = () => planAtLeast('pro');
  let TPL = null;
  let OUTLINE = null;
  const getTemplates = async () => { if (!TPL) TPL = await api('GET', '/api/templates'); return TPL; };
  const pick = (obj, lang) => (obj == null ? '' : typeof obj === 'string' ? obj : obj[lang] ?? obj.en ?? '');
  const ROMANS = [[50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  const roman = (n) => { let out = ''; for (const [val, sym] of ROMANS) while (n >= val) { out += sym; n -= val; } return out; };
  // provisions of the other Acts are "<act>:<id>": "lim:a-116", "bns:s-318"; the CPC's keep their short ids
  const actOfId = (id) => (String(id || '').includes(':') ? String(id).split(':')[0] : 'cpc');
  const lawHref = (id) => (actOfId(id) === 'cpc' ? `#/cpc/${id}` : `#/law/${id}`);
  /** "o-39-r-2a" -> "O. XXXIX R. 2A", "s-148a" -> "S. 148A", "lim:a-116" -> "Art. 116" */
  function citeShort(id) {
    const local = String(id || '').replace(/^[a-z]+:/, '');
    let m = /^s-(\d+)([a-z]*)$/.exec(local);
    if (m) return `S. ${m[1]}${m[2].toUpperCase()}`;
    m = /^a-(\d+)$/.exec(local);
    if (m) return `Art. ${m[1]}`;
    m = /^o-(\d+)([a-z]?)(-cc)?(?:-r-(\d+)([a-z]*))?$/.exec(local);
    if (!m) return id || '';
    const o = `O. ${roman(Number(m[1]))}${m[2] ? `-${m[2].toUpperCase()}` : ''}`;
    return m[4] ? `${o} R. ${m[4]}${m[5].toUpperCase()}` : o;
  }
  /** "S. 5 Limitation Act" for the other Acts; CPC citations stay short */
  const citeAct = (id) => (actOfId(id) === 'cpc' ? citeShort(id) : `${citeShort(id)} ${t(`law.${actOfId(id)}`)}`);
  const longDate = (d, lang) => (d ? new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' })
    .format(new Date(`${String(d).slice(0, 10)}T00:00:00Z`)) : '');

  function upgradeHtml() {
    const demoSwitch = S.me.demo && S.me.user.role === 'senior';
    return `<section class="upgrade card">
      <span class="pro-badge big">PRO</span>
      <h2>${t('pro.title')}</h2>
      <ul class="pro-list">${['pro.f1', 'pro.f2', 'pro.f3', 'pro.f4'].map((k) => `<li>${icon('check')}<span>${t(k)}</span></li>`).join('')}</ul>
      <p class="muted">${t('pro.free')}</p>
      ${demoSwitch ? `<button type="button" class="btn primary" data-plan="pro">${t('pro.demoSwitch')}</button>` : `<p class="small muted">${t('pro.ask')}</p>`}
    </section>`;
  }
  async function setPlan(plan) {
    await api('POST', '/api/demo/plan', { plan });
    await loadMe();
    toast(t(plan === 'pro3' ? 'pro3.now' : plan === 'pro2' ? 'pro2.now' : plan === 'pro' ? 'pro.nowPro' : 'pro.nowFree'));
    route();
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-plan]');
    if (b) { e.preventDefault(); setPlan(b.dataset.plan); }
  });

  const tplCard = (x) => `<button type="button" class="tpl-card" data-tpl="${x.id}">
      <b>${esc(x.generic ? t('drafts.generalTitle') : pick(x.title, S.lang))}</b>
      <small>${esc(x.generic ? t('drafts.generalSub') : x.actWide ? t('drafts.anyOf', { act: t(`law.${x.actWide}`) }) : x.provisions.filter((p) => p !== 's-151').slice(0, 3).map(citeAct).join(' · '))}</small>
      <span class="tpl-langs">${x.langs.map((l) => `<i>${l === 'hi' ? 'हिं' : 'EN'}</i>`).join('')}</span></button>`;
  const draftItem = (d) => `<li><a href="#/draft/${d.id}"><span class="dl-ic">${icon('draft')}</span>
      <span><b>${esc(d.title)}</b><small>${esc(d.case_no)} · ${d.lang === 'hi' ? 'हिंदी' : 'English'} · ${esc(d.updated_by_name || '')} · ${ago(d.updated_at)}</small></span></a></li>`;

  /* Law by subject: the statutes for each kind of matter in this country, their key provisions and the official text */
  document.addEventListener('click', async (e) => {
    const b = e.target.closest && e.target.closest('[data-lawmap]');
    if (!b) return;
    let r;
    try { r = await api('GET', '/api/lawmap'); } catch (x) { toast(x.message); return; }
    modal(t('lm.title'), `<p class="small muted">${t('lm.intro')}</p>
      <input type="search" id="lm-q" placeholder="${t('lm.search')}" class="lm-q">
      <div class="lm">${r.subjects.map((sj) => `<details class="lm-s" data-txt="${esc((sj.name + ' ' + sj.acts.map((a) => a.name + ' ' + a.key.join(' ')).join(' ')).toLowerCase())}"><summary><b>${esc(sj.name)}</b> <small class="muted">${sj.acts.length}</small></summary>
        ${sj.note ? `<p class="small warn-txt">${esc(sj.note)}</p>` : ''}
        ${sj.acts.map((a) => `<div class="lm-a"><a href="${esc(a.url)}" target="_blank" rel="noopener noreferrer"><b>${esc(a.name)}</b></a>${a.cite ? ` <small class="muted">${esc(a.cite)}</small>` : ''}
          <ul>${a.key.map((k) => `<li>${esc(k)}</li>`).join('')}</ul>${a.note ? `<p class="tiny muted">${esc(a.note)}</p>` : ''}</div>`).join('')}</details>`).join('')}</div>
      <p class="tiny muted">${t('lm.disclaimer')}</p>`, { wide: true });
    const q = $('#lm-q');
    if (q) q.oninput = () => { const v = q.value.trim().toLowerCase(); $$('.lm-s').forEach((d) => { const hit = !v || d.dataset.txt.includes(v); d.hidden = !hit; d.open = Boolean(v && hit); }); };
  });

  /* United States / United Kingdom: that country's templates make a first draft from the case; then the usual editor, checks and approval */
  async function renderIntlDrafts(v) {
    v.innerHTML = `<div class="loading">${t('loading')}</div>`;
    const [tp, saved] = await Promise.all([api('GET', '/api/intl-templates'), api('GET', '/api/drafts')]);
    const cats = [...new Set(tp.templates.map((x) => x.cat))];
    const stChip = (d) => (d.status === 'approved' ? chip(t('chk.approved'), 'ok') : d.status === 'checked' ? chip(t('chk.checked'), 'blue') : '');
    v.innerHTML = `<div class="desk"><section class="desk-head"><div class="dh-text"><h2>${t('desk.title')}</h2><p>${esc(t('intl.sub'))}</p></div><button type="button" class="btn sm" data-lawmap>${icon('book')}${t('lm.btn')}</button></section>
      <div class="desk-grid"><section class="card desk-start"><header><h3>${icon('draft')}${t('desk.start')}</h3><small class="muted">${t('desk.nTpl', { n: tp.templates.length })}</small></header>
        <div class="tpl-list">${cats.map((c) => `<h4 class="tp-h">${esc(c)}</h4>${tp.templates.filter((x) => x.cat === c).map((x) => `<button type="button" class="tpl-row" data-it="${esc(x.id)}">${icon('draft')}<span><b>${esc(x.title)}</b></span></button>`).join('')}`).join('')}</div></section>
      <section class="card"><header><h3>${icon('doc')}${t('intl.saved')}</h3></header>${saved.drafts.length ? `<ul class="draft-list">${saved.drafts.map((d) => `<li><a href="#/draft/${d.id}"><span class="dl-ic">${icon('draft')}</span>
        <span><b>${esc(d.title)}</b><small>${esc(d.case_no)} · ${esc(d.updated_by_name || '')} · ${ago(d.updated_at)} ${stChip(d)}</small></span></a></li>`).join('')}</ul>` : `<p class="muted small">${t('intl.none')}</p>`}
        <p class="tiny muted">${t('intl.disclaimer')}</p></section></div></div>`;
    $$('[data-it]', v).forEach((b) => { b.onclick = async () => {
      const T = tp.templates.find((x) => x.id === b.dataset.it);
      const cs = (await api('GET', '/api/cases')).cases.filter((c) => c.status !== 'disposed');
      const dv = (f) => (f.default && !f.default.includes('{{') ? f.default : '');
      const field = (f) => `<label>${esc(f.label)}${f.type === 'textarea' ? `<textarea name="${esc(f.key)}" rows="3" placeholder="${esc(f.placeholder || '')}"></textarea>`
        : `<input name="${esc(f.key)}" placeholder="${esc(f.placeholder || (f.default ? t('intl.fromCase') : ''))}" value="${esc(dv(f))}">`}</label>`;
      const m = modal(esc(T.title), `<form class="form" id="f-it">
        <label>${t('intl.case')}<select name="case_id" required>${cs.map((c) => `<option value="${c.id}">${esc(c.case_no)} · ${esc(c.petitioner)} v. ${esc(c.respondent)}</option>`).join('')}</select></label>
        ${cs.length ? '' : `<p class="muted">${t('intl.noCase')}</p>`}
        ${(T.fields || []).map(field).join('')}
        ${T.hint ? `<p class="small muted">${icon('alert')} ${esc(T.hint)}</p>` : ''}
        <p class="tiny muted">${t('intl.blanks')}</p>
        <div class="row-end"><button class="btn primary" ${cs.length ? '' : 'disabled'}>${icon('draft')}${t('intl.make')}</button></div></form>`, { wide: true });
      $('#f-it', m.el || document).onsubmit = async (e) => {
        e.preventDefault();
        const { case_id, ...answers } = Object.fromEntries(new FormData(e.target));
        try { const r = await api('POST', `/api/intl-templates/${encodeURIComponent(T.id)}/draft`, { case_id: Number(case_id), answers }); if (m.close) m.close(); go(`#/draft/${r.id}`); }
        catch (x) { toast(x.message); }
      };
    }; });
  }

  /* the Drafts page: one subject at a time — its templates, its Acts and its tools — beside the drafts already made */
  const SUBJECTS = [
    { key: 'all', acts: [], tpl: null, tools: ['calc', 'convert', 'cheque'] },
    { key: 'civil', acts: ['cpc', 'lim', 'sra', 'tpa'], tools: ['calc'],
      tpl: ['injunction', 'injunction_breach', 'amendment', 'impleadment', 'legal_heirs', 'rejection_plaint', 'local_commission', 'summon_witness',
        'recall_witness', 'extension_time', 'withdraw_liberty', 'attachment_before_judgment', 'caveat', 'adjournment', 'list_of_documents', 'general'] },
    { key: 'delay', acts: ['lim', 'cpc'], tpl: ['condonation', 'restoration', 'setaside_exparte', 'adjournment'], tools: ['calc'] },
    { key: 'evidence', acts: ['bsa', 'iea'], tpl: ['secondary_evidence', 'handwriting_expert', 'certificate_65b', 'photo_affidavit', 'summon_witness', 'recall_witness', 'local_commission', 'list_of_documents'], tools: [] },
    { key: 'criminal', acts: ['bns', 'bnss', 'bsa', 'crpc'], tpl: ['bail', 'anticipatory_bail', 'police_complaint', 'general'], tools: ['convert'] },
    { key: 'cheque', acts: ['nia', 'bnss'], tpl: ['cheque_notice', 'cheque_complaint'], tools: ['cheque'] },
    { key: 'family', acts: ['hma', 'bnss'], tpl: ['hma_maintenance', 'adjournment', 'general'], tools: [] },
    { key: 'motor', acts: ['mva', 'bns'], tpl: ['mact_claim', 'summon_witness', 'general'], tools: [] },
    { key: 'property', acts: ['tpa', 'sra', 'cpc', 'lim'], tpl: ['injunction', 'attachment_before_judgment', 'local_commission', 'caveat'], tools: ['calc'] },
    { key: 'revenue', acts: ['cglrc', 'lim'], tpl: ['mutation', 'partition_holding', 'demarcation', 'restore_possession', 'revenue_appeal', 'revenue_revision',
      'revenue_stay', 'revenue_restore', 'adjournment', 'general'], tools: ['rev', 'chain'] },
  ];
  const tplRow = (x) => `<button type="button" class="tpl-row" data-tpl="${x.id}">
      <span class="tr-ic">${icon('draft')}</span>
      <span class="tr-main"><b>${esc(x.generic ? t('drafts.generalTitle') : pick(x.title, S.lang))}</b>
        <small>${esc(x.generic ? t('drafts.generalSub') : x.actWide ? t('drafts.anyOf', { act: t(`law.${x.actWide}`) }) : x.provisions.filter((p) => p !== 's-151').slice(0, 3).map(citeAct).join(' · '))}</small></span>
      <span class="tpl-langs">${x.langs.map((l) => `<i>${l === 'hi' ? 'हिं' : 'EN'}</i>`).join('')}</span></button>`;
  const chequeTool = () => `<a class="tool-card card tool-link" href="#/law/nia:s-138"><div class="tool-head">${icon('clock')}<span><b>${t('chq.title')}</b><small>${t('chq.toolSub')}</small></span>${icon('right')}</div></a>`;
  const revTool = () => `<a class="tool-card card tool-link" href="#/law/cglrc:s-47"><div class="tool-head">${icon('clock')}<span><b>${t('rev.calcTitle')}</b><small>${t('rev.toolSub')}</small></span>${icon('right')}</div></a>`;
  const chainTool = () => `<a class="tool-card card tool-link" href="#/law/cglrc"><div class="tool-head">${icon('swap')}<span><b>${t('rev.chain')}</b><small>${t('rev.chainSub')}</small></span>${icon('right')}</div></a>`;
  const toolsHtml = (list) => list.map((k) => (k === 'calc' ? calcTool() : k === 'convert' ? ipcTool() : k === 'cheque' ? chequeTool() : k === 'rev' ? revTool() : k === 'chain' ? chainTool() : '')).join('');

  async function renderDrafts() {
    const v = shell('drafts', t('nav.drafts'));
    if (!isPro()) { v.innerHTML = upgradeHtml(); return; }
    if (REG().id !== 'india') { await renderIntlDrafts(v); return; }
    v.innerHTML = `<div class="loading">${t('loading')}</div>`;
    const [tp, saved, acts] = await Promise.all([getTemplates(), api('GET', '/api/drafts'), getLibrary()]);
    let key = store.get('ld-subject') || 'all';
    if (!SUBJECTS.some((x) => x.key === key)) key = 'all';
    const draw = () => {
      const sj = SUBJECTS.find((x) => x.key === key);
      const tpls = sj.tpl ? sj.tpl.map((id) => tp.templates.find((x) => x.id === id)).filter(Boolean) : tp.templates;
      const actList = (sj.acts.length ? sj.acts : acts.map((a) => a.id)).map((id) => acts.find((a) => a.id === id)).filter(Boolean);
      v.innerHTML = `<div class="desk">
        <section class="desk-head">
          <div class="dh-text"><h2>${t('desk.title')}</h2><p>${t('desk.sub')}</p></div><button type="button" class="btn sm" data-lawmap>${icon('book')}${t('lm.btn')}</button>
          <label class="subject"><span>${t('desk.subject')}</span>
            <select id="subject">${SUBJECTS.map((x) => `<option value="${x.key}" ${x.key === key ? 'selected' : ''}>${esc(t(`subj.${x.key}`))}</option>`).join('')}</select></label>
        </section>
        <div class="desk-grid">
          <section class="card desk-start">
            <header><h3>${icon('draft')}${t('desk.start')}</h3><small class="muted">${t('desk.nTpl', { n: tpls.length })}</small></header>
            <div class="tpl-list">${sj.tpl ? tpls.map(tplRow).join('') : tp.categories.map((cat) => {
              const list = tpls.filter((x) => x.category === cat.key);
              return list.length ? `<h4 class="tp-h">${esc(pick(cat.label, S.lang))}</h4>${list.map(tplRow).join('')}` : '';
            }).join('')}</div>
          </section>
          <section class="card desk-law">
            <header><h3>${icon('book')}${t('desk.law')}</h3><a class="small" href="#/library">${t('lib.browse')}</a></header>
            <label class="search">${icon('search')}<input type="search" id="cpc-q" placeholder="${esc(t(`subj.${key}.ph`))}" autocomplete="off" enterkeyhint="search"></label>
            <div id="act-chips" class="act-chips light" hidden></div>
            <div id="cpc-results" class="cpc-results plain"></div>
            <div class="act-pills">${actList.map((a) => `<a class="act-pill" href="${a.id === 'cpc' ? '#/cpc' : `#/law/${a.id}`}">${actBadge(a.id)}<span>${esc(a.title)}</span>${icon('right')}</a>`).join('')}</div>
          </section>
          <aside class="desk-side">
            ${toolsHtml(sj.tools)}
            <section class="card saved-drafts"><header><h3>${icon('draft')}${t('drafts.saved')}</h3><small class="muted">${saved.drafts.length}</small></header>
              ${saved.drafts.length ? `<ul class="draft-list">${saved.drafts.slice(0, 8).map(draftItem).join('')}</ul>` : empty(t('drafts.none'), 'draft')}</section>
          </aside>
        </div></div>`;
      $('#subject', v).onchange = (e) => { key = e.target.value; store.set('ld-subject', key); draw(); };
      wireCpcSearch(v, { acts: sj.acts.length ? sj.acts : null });
      wireIpc(v);
      $$('[data-tpl]', v).forEach((b) => { b.onclick = () => startDraft({ template: b.dataset.tpl }); });
    };
    draw();
  }

  function hl(text, q) {
    let html = esc(text);
    const words = [...new Set(q.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 4).map((w) => w.replace(/(ing|ions?|ments?|ed|es|s)$/, '')))]
      .filter((w) => w.length >= 3 && w !== 'mark' && !['limitation', 'evidence', 'section', 'article'].includes(w));
    for (const w of words) html = html.replace(new RegExp(`\\b(${w}[a-z]*)`, 'gi'), '<mark>$1</mark>');
    return html;
  }
  const actBadge = (act) => `<i class="act-b act-${esc(act)}">${esc(t(`law.${act}`))}</i>`;
  const ipcTable = (rows) => `<div class="xref-wrap"><table class="xref"><thead><tr><th>${t('ipc.col.ipc')}</th><th>${t('ipc.col.bns')}</th><th>${t('ipc.col.offence')}</th><th>${t('ipc.col.nature')}</th><th>${t('ipc.col.punish')}</th></tr></thead>
      <tbody>${rows.map((r) => `<tr><td data-l="${t('ipc.col.ipc')}">${esc(r.ipc || '')}</td><td data-l="${t('ipc.col.bns')}">${r.id ? `<a href="${lawHref(r.id)}">${esc(r.bns)}</a>` : esc(r.bns)}</td>
        <td data-l="${t('ipc.col.offence')}">${esc(r.heading || '—')}</td><td data-l="${t('ipc.col.nature')}">${esc(r.nature || '—')}</td><td data-l="${t('ipc.col.punish')}">${esc(r.punishment || '—')}</td></tr>`).join('')}</tbody></table></div>`;
  const draftBtn = (tp, x, size = 'sm') => `<button type="button" class="btn ${size} ${tp.title ? 'primary' : ''}" data-draft="${tp.id}" data-prov="${x.id}">${icon('draft')}${tp.title ? esc(pick(tp.title, S.lang)) : t('cpc.draftUnder', { cite: esc(citeAct(x.id)) })}</button>`;
  const draftsFor = (x) => (x.templates && x.templates.length ? x.templates : String(x.id).includes(':a-') ? [] : [{ id: 'general' }]);
  const crpcCard = (x) => `<div class="ipc-card">${icon('swap')}<div><b>${t('crpc.result', { n: esc(x.no) })}</b>
      ${x.to ? `<p class="crpc-to"><a href="${lawHref(x.to.id)}"><span class="cite">BNSS ${esc(x.to.no)}</span> ${esc(x.to.title)}</a>${x.to.confidence !== 'high' ? ` <small class="warn-txt">${t('crpc.check')}</small>` : ''}</p>`
        : `<p>${t('crpc.none', { n: esc(x.no) })}</p>`}
      <p class="small muted">${t('crpc.src')}</p></div></div>`;
  function renderHits(box, r, q) {
    const ipc = r.ipc ? `<div class="ipc-card">${icon('swap')}<div><b>${t('ipc.result', { n: esc(r.ipc.no) })}</b>
        ${r.ipc.rows.length ? ipcTable(r.ipc.rows.map((x) => ({ ...x, ipc: r.ipc.no }))) : `<p>${t('ipc.none', { n: esc(r.ipc.no) })}</p>`}
        <p class="small muted">${t('ipc.src')}</p></div></div>` : r.crpc ? crpcCard(r.crpc) : '';
    if (!r.results.length) { box.innerHTML = `${ipc}<p class="muted cpc-none">${t('cpc.noResults')}</p>`; return; }
    const multi = new Set(r.results.map((x) => x.act)).size > 1;
    // on the desk the first six, then the rest on request
    const max = box.classList.contains('plain') && !box.dataset.all ? 6 : 12;
    box.innerHTML = `${ipc}${r.intents.length ? `<p class="cpc-understood">${icon('check')}<span>${t('cpc.understood')} ${r.intents.map((i) => `<b>${esc(pick(i.label, S.lang))}</b>`).join(', ')}</span></p>` : ''}
      <ul class="cpc-hits">${r.results.slice(0, max).map((x) => `<li class="${x.repealed ? 'repealed' : ''}">
        <a class="hit-main" href="${lawHref(x.id)}"><span class="cite">${esc(x.cite.short)}</span>
          <span class="hit-title"><b>${esc(x.title)}</b><small>${x.act !== 'cpc' || multi ? `${actBadge(x.act)} ` : ''}${esc(x.context || '')}${x.commercial ? ` · ${t('cpc.commercial')}` : ''}${x.repealed ? ` · ${t('cpc.repealed')}` : ''}</small></span></a>
        ${x.period ? `<p class="hit-period">${icon('clock')}<span>${esc(x.period)}</span></p>` : ''}
        <p class="hit-snip">${hl(x.snippet, q)}</p>
        <div class="hit-actions">${draftsFor(x).map((tp) => draftBtn(tp, x)).join('')}
          ${String(x.id).startsWith('lim:a-') ? `<a class="btn sm primary" href="${lawHref(x.id)}#calc">${icon('clock')}${t('calc.open')}</a>` : ''}
          <a class="btn sm ghost" href="${lawHref(x.id)}">${icon('book')}${t('cpc.read')}</a></div></li>`).join('')}</ul>
      ${r.results.length > max ? `<button type="button" class="btn sm ghost block more-hits">${t('desk.more', { n: Math.min(12, r.results.length) - max })}</button>` : ''}`;
    const more = $('.more-hits', box);
    if (more) more.onclick = () => { box.dataset.all = '1'; renderHits(box, r, q); };
  }
  /** The search box of the library: across all Acts (with a chip per Act once there are results) or within one Act. */
  const searchBox = (act = null) => `<label class="search big">${icon('search')}<input type="search" id="cpc-q" placeholder="${act ? t('lib.searchIn', { act: esc(t(`law.${act}`)) }) : t('lib.searchPh')}" autocomplete="off" enterkeyhint="search"></label>
      ${act ? '' : '<div class="act-chips" id="act-chips" hidden></div>'}`;
  function wireCpcSearch(root, { act = null, acts = null } = {}) {
    const input = $('#cpc-q', root), box = $('#cpc-results', root), chipsEl = $('#act-chips', root);
    let timer, seq = 0, filter = act, counts = {};
    const run = async () => {
      const q = input.value.trim();
      if (q.length < 2) { box.innerHTML = ''; if (chipsEl) chipsEl.hidden = true; return; }
      const my = ++seq;
      try {
        const r = await api('GET', `/api/library/search?q=${encodeURIComponent(q)}${filter ? `&act=${filter}` : acts ? `&acts=${acts.join(',')}` : ''}`);
        if (my !== seq) return;
        delete box.dataset.all;
        renderHits(box, r, q);
        if (chipsEl) {
          if (!filter) counts = r.acts || {};
          const keys = Object.keys(counts);
          chipsEl.hidden = keys.length < 2;
          chipsEl.innerHTML = `<button type="button" class="chip ${!filter ? 'on' : ''}" data-act="">${t('lib.all')}</button>${keys.map((k) => `<button type="button" class="chip ${filter === k ? 'on' : ''}" data-act="${esc(k)}">${esc(t(`law.${k}`))}<small>${counts[k]}</small></button>`).join('')}`;
        }
      } catch (x) { toast(x.message); }
    };
    input.oninput = () => { clearTimeout(timer); filter = act; timer = setTimeout(run, 220); };
    input.onkeydown = (e) => { if (e.key === 'Enter') { clearTimeout(timer); run(); } };
    $$('[data-try]', root).forEach((b) => { b.onclick = () => { input.value = b.dataset.try; filter = act; run(); }; });
    if (chipsEl) chipsEl.onclick = (e) => { const b = e.target.closest('[data-act]'); if (b) { filter = b.dataset.act || null; run(); } };
    box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-draft]');
      if (b) { e.preventDefault(); startDraft({ template: b.dataset.draft, provision: b.dataset.prov }); }
    });
  }

  /** Pick one of the active cases (for a draft or a deadline). */
  async function pickCase(title, cb) {
    const r = await api('GET', '/api/cases?status=active');
    const m = modal(title, `<label class="search">${icon('search')}<input id="pc-q" placeholder="${t('cases.search')}" autocomplete="off"></label>
      <ul class="pick-list">${r.cases.map((c) => `<li data-c="${c.id}" data-text="${esc(`${c.case_no} ${c.petitioner} ${c.respondent} ${c.client_name || ''} ${c.court}`.toLowerCase())}">
        <button type="button"><b>${esc(c.case_no)}</b><span>${esc(parties(c))}</span><small>${esc(c.court)} · ${esc(c.lawyer_name)}</small></button></li>`).join('')}</ul>`);
    $('#pc-q', m.el).oninput = (e) => { const q = e.target.value.toLowerCase().trim(); $$('[data-c]', m.el).forEach((li) => { li.hidden = Boolean(q) && !li.dataset.text.includes(q); }); };
    $$('[data-c]', m.el).forEach((li) => { li.onclick = () => { m.close(); cb(Number(li.dataset.c), r.cases.find((c) => String(c.id) === li.dataset.c)); }; });
  }
  /** Open the editor for a template; asks for the case first when there is none. `values` fill in the template's questions. */
  async function startDraft({ template, provision = '', caseId = null, values = null }) {
    const open = (cid) => go(`#/draft/new?t=${encodeURIComponent(template)}&p=${encodeURIComponent(provision || '')}&c=${cid}${values ? `&v=${encodeURIComponent(JSON.stringify(values))}` : ''}`);
    if (caseId) { open(caseId); return; }
    await pickCase(t('drafts.pickCase'), (cid) => open(cid));
  }
  async function pickTemplate(caseId) {
    const tp = await getTemplates();
    const m = modal(t('drafts.new'), `${tp.categories.map((cat) => `<h4 class="tp-h">${esc(pick(cat.label, S.lang))}</h4>
      <div class="tpl-grid">${tp.templates.filter((x) => x.category === cat.key).map(tplCard).join('')}</div>`).join('')}
      <p class="small muted">${t('drafts.pickHint')} <a href="#/drafts" data-close>${t('cpc.searchTitle')}</a></p>`, { wide: true });
    $$('[data-tpl]', m.el).forEach((b) => { b.onclick = () => { m.close(); startDraft({ template: b.dataset.tpl, caseId }); }; });
  }

  /* the Code itself: outline on the left, the provision on the right */
  // clause level from its marker, ignoring the "[" that marks amended text
  const paraClass = (raw) => { const p = raw.replace(/^\[/, ''); return /^\((?:i|ii|iii|iv|v|vi|vii|viii|ix|x|xi|xii)\)/.test(p) ? 'l3' : /^\(\d+[A-Z]?\)/.test(p) ? 'l1'
    : /^\([a-z]{1,2}\)/.test(p) ? 'l2' : /^(Provided|Explanation|Illustration|Exception|Note)/.test(p) ? 'proviso' : ''; };
  async function renderCpc(id) {
    const v = shell('drafts', t('cpc.title'));
    if (!isPro()) { v.innerHTML = upgradeHtml(); return; }
    v.innerHTML = `<div class="loading">${t('loading')}</div>`;
    OUTLINE = OUTLINE || await api('GET', '/api/cpc/outline');
    let it = null;
    if (id) { try { it = await api('GET', `/api/cpc/item/${encodeURIComponent(id)}`); } catch { it = null; } }
    const active = (x) => (it && (it.id === x || it.order === x) ? 'on' : '');
    const draftBtns = (x) => (x.templates && x.templates.length ? x.templates : [{ id: 'general' }]).map((tp) => `<button type="button" class="btn ${tp.title ? 'primary' : ''}" data-draft="${tp.id}" data-prov="${x.id}">${icon('draft')}${tp.title ? esc(pick(tp.title, S.lang)) : t('cpc.draftUnder', { cite: esc(x.cite.short) })}</button>`).join('');
    let reader;
    if (!it) {
      reader = `<p class="eyebrow">${esc(OUTLINE.act)} · ${t('cpc.asOn', { d: esc(OUTLINE.asOn) })}</p><h2>${esc(OUTLINE.title)}</h2>
        <p>${t('cpc.intro', { s: OUTLINE.parts.reduce((n, p) => n + p.items.length, 0), o: OUTLINE.orders.length, r: OUTLINE.orders.reduce((n, o) => n + o.rules.length, 0) })}</p>
        <label class="search big">${icon('search')}<input type="search" id="cpc-q" placeholder="${t('cpc.searchPh')}" autocomplete="off"></label>
        <div id="cpc-results" class="cpc-results"></div><p class="small muted">${esc(OUTLINE.source)}</p>`;
    } else if (it.kind === 'order') {
      reader = `<p class="eyebrow">${t('cpc.firstSchedule')}</p><h2><span class="cite">${esc(it.cite.full)}</span> ${esc(it.title)}</h2>
        ${it.commercial ? chip(t('cpc.commercial'), 'warn') : ''}
        <ol class="order-rules">${it.rulesList.map((r) => `<li><a href="#/cpc/${r.id}"><span>${esc(r.no)}</span>${esc(r.title)}</a></li>`).join('')}</ol>`;
    } else {
      reader = `<p class="eyebrow">${esc(it.kind === 'rule' ? `${t('cpc.order')} ${it.cite.full.split(',')[0].replace('Order ', '')} — ${it.orderTitle}` : it.part)}</p>
        <h2><span class="cite">${esc(it.cite.full)}</span> ${esc(it.title)}</h2>
        <div class="read-chips">${it.group ? chip(esc(it.group), 'slate') : ''}${it.commercial ? chip(t('cpc.commercial'), 'warn') : ''}${it.repealed ? chip(t('cpc.repealed'), 'slate') : ''}</div>
        <div class="law">${it.paras.map((p) => `<p class="${paraClass(p)}">${esc(p)}</p>`).join('') || `<p class="muted">—</p>`}</div>
        ${it.state.length ? `<details class="state-amend"><summary>${t('cpc.stateAmend', { n: it.state.length })}</summary>${it.state.map((s) => `<div class="sa">${s.map((p) => `<p>${esc(p)}</p>`).join('')}</div>`).join('')}</details>` : ''}
        ${it.repealed ? '' : `<div class="read-actions">${draftBtns(it)}</div>`}
        <nav class="read-nav">${it.prev ? `<a href="#/cpc/${it.prev}">${icon('left')}${esc(citeShort(it.prev))}</a>` : '<span></span>'}${it.next ? `<a href="#/cpc/${it.next}">${esc(citeShort(it.next))}${icon('right')}</a>` : ''}</nav>
        <p class="small muted">${esc(OUTLINE.source)}</p>`;
    }
    v.innerHTML = `<div class="cpc">
      <aside class="cpc-nav card">
        <a class="back" href="#/library">${icon('left')}${t('lib.title')}</a>
        <label class="search">${icon('search')}<input id="cpc-filter" placeholder="${t('cpc.filter')}" autocomplete="off"></label>
        <div class="cpc-tree">
          <details ${!it || it.kind === 'section' ? 'open' : ''}><summary>${t('cpc.sections')}</summary>
            ${OUTLINE.parts.map((p) => `<div class="cpc-part"><h5>${esc(p.title)}</h5>${p.items.map((s) => `<a href="#/cpc/${s.id}" class="${active(s.id)} ${s.repealed ? 'rep' : ''}"><span>${esc(s.no)}</span>${esc(s.title)}</a>`).join('')}</div>`).join('')}</details>
          <details ${it && it.kind !== 'section' ? 'open' : ''}><summary>${t('cpc.orders')}</summary>
            ${OUTLINE.orders.map((o) => `<details class="cpc-order" ${active(o.id) ? 'open' : ''}><summary><span>${esc(o.no)}</span>${esc(o.title)}${o.commercial ? ' <i class="cc">CC</i>' : ''}</summary>
              <a href="#/cpc/${o.id}" class="${it && it.id === o.id ? 'on' : ''}"><span>·</span>${t('cpc.allRules')}</a>
              ${o.rules.map((r) => `<a href="#/cpc/${r.id}" class="${it && it.id === r.id ? 'on' : ''} ${r.repealed ? 'rep' : ''}"><span>${esc(r.no)}</span>${esc(r.title)}</a>`).join('')}</details>`).join('')}</details>
        </div>
      </aside>
      <article class="cpc-read card">${reader}</article>
    </div>`;
    const tree = $('.cpc-tree', v);
    $('#cpc-filter', v).oninput = (e) => {
      const q = e.target.value.toLowerCase().trim();
      $$('a', tree).forEach((a) => { a.hidden = Boolean(q) && !a.textContent.toLowerCase().includes(q); });
      if (q) $$('details', tree).forEach((d) => { d.open = true; });
    };
    const on = $('a.on', tree);
    if (on) on.scrollIntoView({ block: 'center' });
    if ($('#cpc-q', v)) wireCpcSearch(v, { act: 'cpc' });
    v.addEventListener('click', (e) => {
      const b = e.target.closest('.read-actions [data-draft]');
      if (b) startDraft({ template: b.dataset.draft, provision: b.dataset.prov });
    });
  }

  /* ------------------------------------------------------- the law library --- */
  let LIB = null;
  const OUTLINES = {};
  const getLibrary = async () => { if (!LIB) LIB = (await api('GET', '/api/library')).acts; return LIB; };
  const noteText = (a) => (I.en[`lawnote.${a.id}`] ? t(`lawnote.${a.id}`) : a.note);
  function actCard(a) {
    const c = a.counts || {};
    const bits = [c.sections ? t('lib.nSections', { n: c.sections }) : null, c.orders ? t('lib.nOrders', { o: c.orders, r: c.rules }) : null,
      c.articles ? t('lib.nArticles', { n: c.articles }) : null, !c.orders && c.rules ? t('lib.nRules', { n: c.rules }) : null, c.ipc ? t('lib.nIpc', { n: c.ipc }) : null].filter(Boolean);
    return `<a class="act-card card" href="${a.id === 'cpc' ? '#/cpc' : `#/law/${a.id}`}">
      <span class="act-top">${actBadge(a.id)}<small>${esc(a.act)}</small></span>
      <b>${esc(a.title)}</b><span class="act-hi" lang="hi">${esc(a.hi)}</span>
      <small class="muted">${bits.join(' · ')}</small>
      <small class="muted">${t('lib.asOn', { d: esc(a.asOn) })}</small>
      ${a.note ? `<small class="act-note">${icon('alert')}<span>${esc(noteText(a))}</span></small>` : ''}</a>`;
  }
  const ipcTool = () => `<section class="tool-card card ipc-tool"><div class="tool-head">${icon('swap')}<span><b>${t('conv.title')}</b><small>${t('conv.sub')}</small></span></div>
      <form class="ipc-form" id="ipc-form"><select name="from" aria-label="${t('conv.title')}"><option value="IPC">IPC → BNS</option><option value="CrPC">CrPC → BNSS</option></select>
        <input name="n" placeholder="${t('conv.ph')}" autocomplete="off" maxlength="12" aria-label="${t('conv.ph')}"><button class="btn sm primary">${t('ipc.go')}</button></form>
      <div id="ipc-out"></div></section>`;
  function wireIpc(root) {
    const f = $('#ipc-form', root);
    if (!f) return;
    f.onsubmit = async (e) => {
      e.preventDefault();
      const n = f.n.value.trim().replace(/^(ipc|crpc|section|s\.?)\s*/i, '');
      if (!n) return;
      const r = await api('GET', `/api/library/search?q=${encodeURIComponent(`${f.from.value} ${n}`)}`);
      const out = $('#ipc-out', root);
      if (f.from.value === 'CrPC') { out.innerHTML = r.crpc ? crpcCard(r.crpc) : `<p class="muted small">${t('crpc.none', { n: esc(n) })}</p>`; return; }
      out.innerHTML = r.ipc && r.ipc.rows.length ? `${ipcTable(r.ipc.rows.map((x) => ({ ...x, ipc: r.ipc.no })))}<p class="small muted">${t('ipc.src')}</p>`
        : `<p class="muted small">${t('ipc.none', { n: esc(n) })}</p>`;
    };
  }
  const CALC_QUICK = [['lim:a-116', 'calc.q.appeal'], ['lim:a-131', 'calc.q.revision'], ['lim:a-124', 'calc.q.review'], ['lim:a-123', 'calc.q.exparte'],
    ['lim:a-122', 'calc.q.restore'], ['lim:a-120', 'calc.q.lr'], ['lim:a-136', 'calc.q.execution'], ['lim:a-113', 'calc.q.suit'], ['lim:a-137', 'calc.q.other']];
  const calcTool = () => `<section class="tool-card card"><div class="tool-head">${icon('clock')}<span><b>${t('calc.title')}</b><small>${t('calc.sub')}</small></span></div>
      <div class="quick">${CALC_QUICK.map(([id, k]) => `<a class="chip" href="#/law/${id}">${t(k)} <small>${citeShort(id)}</small></a>`).join('')}</div></section>`;

  async function renderLibrary() {
    const v = shell('drafts', t('lib.title'));
    if (!isPro()) { v.innerHTML = upgradeHtml(); return; }
    v.innerHTML = `<div class="loading">${t('loading')}</div>`;
    const acts = await getLibrary();
    const tries = ['delay in filing appeal', 'IPC 498A', 'whatsapp chat as evidence', 'adverse possession', 'हत्या का प्रयास', 'Art. 136'];
    v.innerHTML = `<div class="library">
      <section class="cpc-hero">
        <h2>${t('lib.title')}</h2>
        <p class="muted">${t('lib.sub')}</p>
        ${searchBox()}
        <div class="cpc-try"><span>${t('cpc.try')}</span>${tries.map((q) => `<button type="button" class="chip" data-try="${esc(q)}">${esc(q)}</button>`).join('')}</div>
        <div id="cpc-results" class="cpc-results"></div>
      </section>
      <div class="lib-tools">${acts.some((a) => a.id === 'lim') ? calcTool() : ''}${acts.some((a) => a.id === 'bns' || a.id === 'crpc') ? ipcTool() : ''}</div>
      <h3 class="lib-h">${t('lib.acts')}</h3>
      <div class="act-grid">${acts.map(actCard).join('')}</div>
      <p class="small muted">${t('lib.disclaimer')}</p>
    </div>`;
    wireCpcSearch(v);
    wireIpc(v);
  }

  function articleHtml(it) {
    return `${it.intro ? `<div class="law"><p>${esc(it.intro)}</p></div>` : ''}
      <div class="lim-wrap"><table class="lim-table"><thead><tr><th>${t('calc.desc')}</th><th>${t('calc.period')}</th><th>${t('calc.runsFrom')}</th></tr></thead>
      <tbody>${it.rows.map((r) => `<tr class="${r.head ? 'head' : ''}"><td data-l="${t('calc.desc')}">${r.label ? `<b>${esc(r.label)}</b> ` : ''}${esc(r.desc)}${(r.notes || []).map((n) => `<span class="note">${esc(n)}</span>`).join('')}</td>
        <td data-l="${t('calc.period')}"><b>${esc(r.period || '')}</b></td><td data-l="${t('calc.runsFrom')}">${esc(r.from || '')}</td></tr>`).join('')}</tbody></table></div>
      ${(it.notes || []).map((n) => `<p class="small">${esc(n)}</p>`).join('')}`;
  }
  function calcHtml(it) {
    const rows = it.rows.filter((r) => !r.head);
    if (!rows.some((r) => r.dur)) return `<p class="muted small">${t('calc.noPeriod')}</p>`;
    return `<section class="calc" id="calc">
      <h3>${icon('clock')}${t('calc.title')}</h3>
      <form class="form calc-form" id="calc-form" onsubmit="return false">
        ${rows.length > 1 ? `<label>${t('calc.row')}<select name="row">${rows.map((r, i) => `<option value="${i}">${esc(`${r.label || ''} ${r.desc}`.trim().slice(0, 80))} — ${esc(r.period)}</option>`).join('')}</select></label>` : ''}
        <div class="calc-grid">
          <label>${t('calc.from')}<input type="date" name="from" value="${today()}"><small class="muted" id="calc-runs">${esc(rows[0].from)}</small></label>
          <label>${t('calc.exclude')}<input type="number" name="exclude" min="0" max="3650" value="0" inputmode="numeric"><small class="muted">${t('calc.excludeHint')}</small></label>
          <label>${t('calc.filed')}<input type="date" name="filed"></label>
        </div>
      </form>
      <div class="calc-out" id="calc-out"></div>
      <p class="small muted">${t('calc.indicative')}</p>
    </section>`;
  }
  const PROCEEDING = { 'a-114': 'appeal', 'a-115': 'appeal', 'a-116': 'appeal', 'a-117': 'appeal', 'a-131': 'revision', 'a-124': 'review',
    'a-123': 'exparte', 'a-122': 'restoration', 'a-120': 'substitution', 'a-121': 'substitution' };
  function wireCalc(root, it) {
    const f = $('#calc-form', root), out = $('#calc-out', root);
    if (!f) return;
    const rows = it.rows.filter((r) => !r.head);
    let seq = 0;
    const run = async () => {
      const row = f.row ? Number(f.row.value) : 0;
      $('#calc-runs', root).textContent = rows[row].from;
      if (!f.from.value) { out.innerHTML = ''; return; }
      const my = ++seq;
      let r;
      try {
        r = await api('GET', `/api/library/limitation?id=${encodeURIComponent(it.id)}&row=${row}&from=${f.from.value}&exclude=${Number(f.exclude.value) || 0}${f.filed.value ? `&filed=${f.filed.value}` : ''}`);
      } catch (x) { out.innerHTML = `<p class="muted small">${esc(t('calc.noPeriod'))}</p>`; return; }
      if (my !== seq) return;
      const late = f.filed.value ? r.delay : (r.left < 0 ? -r.left : 0);
      const status = late > 0 ? `<span class="calc-late">${icon('alert')}${t('calc.over', { n: late })}</span>`
        : f.filed.value ? `<span class="calc-ok">${icon('check')}${t('calc.inTime')}</span>`
          : r.left === 0 ? `<span class="calc-late">${icon('alert')}${t('calc.today')}</span>` : `<span class="calc-ok">${icon('check')}${t('calc.left', { n: r.left })}</span>`;
      out.innerHTML = `<div class="calc-last"><small>${t('calc.last')}</small><b>${esc(fFull(r.last))}</b>${status}</div>
        ${r.sunday ? `<p class="small warn-txt">${icon('alert')}${t('calc.sunday', { d: esc(fFull(r.ifClosed)) })}</p>` : ''}
        <div class="calc-actions"><button type="button" class="btn sm" id="calc-dl">${icon('calendar')}${t('calc.addDeadline')}</button>
          ${late > 0 ? `<button type="button" class="btn sm primary" id="calc-draft">${icon('draft')}${t('calc.draftCondone')}</button>` : ''}</div>`;
      const cite = `${citeShort(it.id)}${r.label || ''}`;
      $('#calc-dl', out).onclick = () => pickCase(t('calc.which'), async (cid, c) => {
        try {
          await api('POST', `/api/cases/${cid}/deadlines`, { title: t('calc.dlTitle', { cite }), due_date: r.last });
          toast(t('calc.added', { case: c ? c.case_no : '' }));
        } catch (x) { toast(x.message); }
      });
      const dr = $('#calc-draft', out);
      if (dr) {
        const d = r.dur || {};
        const n = d.d || d.m || d.y;
        const unit = d.d ? ['days', 'दिवस'] : d.m ? ['months', 'माह'] : ['years', 'वर्ष'];
        const art = `${it.no}${r.label || ''}`;
        dr.onclick = () => startDraft({ template: 'condonation', provision: 'lim:s-5', values: {
          proceeding: PROCEEDING[it.id.split(':')[1]] || 'appeal', order_date: f.from.value, last_date: r.last, delay: String(late),
          limit_text: { en: `${n} ${unit[0]} under Article ${art} of the Limitation Act, 1963`, hi: `परिसीमा अधिनियम, 1963 के अनुच्छेद ${art} के अंतर्गत ${n} ${unit[1]}` },
        } });
      }
    };
    f.addEventListener('input', run);
    f.addEventListener('change', run);
    run();
  }

  function lawHome(o) {
    const n = o.groups.reduce((s, g) => s + g.items.length, 0);
    const a = o.schedule ? o.schedule.divisions.reduce((s, dv) => s + dv.parts.reduce((x, p) => x + p.items.length, 0), 0) : 0;
    return `<p class="eyebrow">${esc(o.act)} · ${t('lib.asOn', { d: esc(o.asOn) })}</p><h2>${esc(o.title)}</h2>
      <p class="act-hi big" lang="hi">${esc(o.hi)}</p>
      <p>${[t('lib.nSections', { n }), a ? t(o.schedule.unit === 'rules' ? 'lib.nRules' : 'lib.nArticles', { n: a }) : null].filter(Boolean).join(' · ')}</p>
      ${o.note ? `<p class="law-note">${icon('alert')}<span>${esc(noteText(o))}</span></p>` : ''}
      ${o.id === 'lim' ? calcTool() : ''}${['bns', 'bnss', 'crpc'].includes(o.id) ? ipcTool() : ''}${o.id === 'cglrc' ? `${revChainHtml()}${revTool()}` : ''}
      ${searchBox(o.id)}
      <div id="cpc-results" class="cpc-results"></div>
      <p class="small muted">${esc(o.source)}</p>`;
  }
  const addM = (d, n) => { const x = new Date(`${d}T00:00:00Z`); const day = x.getUTCDate(); x.setUTCDate(1); x.setUTCMonth(x.getUTCMonth() + n);
    x.setUTCDate(Math.min(day, new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate())); return x.toISOString().slice(0, 10); };
  function chequeHtml() {
    return `<section class="calc" id="calc"><h3>${icon('clock')}${t('chq.title')}</h3>
      <form class="form calc-form" id="chq-form" onsubmit="return false"><div class="calc-grid">
        <label>${t('chq.memo')}<input type="date" name="memo"></label>
        <label>${t('chq.served')}<input type="date" name="served"><small class="muted">${t('chq.servedHint')}</small></label>
      </div></form>
      <div class="calc-out" id="chq-out"></div><p class="small muted">${t('chq.note')}</p></section>`;
  }
  function wireCheque(root) {
    const f = $('#chq-form', root), out = $('#chq-out', root);
    if (!f) return;
    const run = () => {
      const rows = [];
      if (f.memo.value) rows.push([t('chq.noticeBy'), D.add(f.memo.value, 30), '138(b)']);
      if (f.served.value) {
        const pay = D.add(f.served.value, 15), cause = D.add(f.served.value, 16);
        rows.push([t('chq.payBy'), pay, '138(c)'], [t('chq.cause'), cause, '142(1)(b)'], [t('chq.complaintBy'), addM(cause, 1), '142(1)(b)']);
      }
      out.innerHTML = rows.length ? `<ul class="chq-list">${rows.map(([k, d, sec]) => `<li><span>${esc(k)}<small>${t('chq.sec', { s: sec })}</small></span><b>${esc(fFull(d))}</b></li>`).join('')}</ul>` : '';
    };
    f.addEventListener('input', run);
    f.addEventListener('change', run);
  }
  /* revenue courts (CGLRC): the periods for appeal, revision and restoration, and who hears what */
  const REV_FORUMS = [['sdo', 45, '47(a)'], ['collector', 45, '47(a)'], ['commissioner', 60, '47(b)'], ['board', 90, '47(c)'],
    ['rev', 60, '50'], ['revBoard', 90, '50'], ['restore', 30, '35(3)']];
  const REV_FOR_ITEM = { 'cglrc:s-47': 'sdo', 'cglrc:s-44': 'sdo', 'cglrc:s-50': 'rev', 'cglrc:s-35': 'restore' };
  function revCalcHtml(sel) {
    return `<section class="calc" id="calc"><h3>${icon('clock')}${t('rev.calcTitle')}</h3>
      <form class="form calc-form" id="rev-form" onsubmit="return false"><div class="calc-grid">
        <label class="wide">${t('rev.filing')}<select name="kind">${REV_FORUMS.map(([k, n, c]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${t(`rev.k.${k}`)} — ${t('rev.days', { n })} (${t('rev.sec', { s: c })})</option>`).join('')}</select></label>
        <label>${t('rev.orderDate')}<input type="date" name="from"></label>
        <label>${t('calc.exclude')}<input type="number" name="exclude" min="0" max="3650" value="0" inputmode="numeric"><small class="muted">${t('rev.excludeHint')}</small></label>
      </div></form>
      <div class="calc-out" id="rev-out"></div><p class="small muted">${t('rev.note')}</p></section>`;
  }
  function wireRev(root) {
    const f = $('#rev-form', root), out = $('#rev-out', root);
    if (!f) return;
    const run = () => {
      if (!f.from.value) { out.innerHTML = ''; return; }
      const [k, n] = REV_FORUMS.find((x) => x[0] === f.kind.value);
      const last = D.add(f.from.value, n + Math.max(0, Math.min(3650, Math.round(Number(f.exclude.value) || 0))));
      const left = D.diff(today(), last);
      const status = left < 0 ? `<span class="calc-late">${icon('alert')}${t('calc.over', { n: -left })}</span>`
        : left === 0 ? `<span class="calc-late">${icon('alert')}${t('calc.today')}</span>` : `<span class="calc-ok">${icon('check')}${t('calc.left', { n: left })}</span>`;
      out.innerHTML = `<div class="calc-last"><small>${t('calc.last')}</small><b>${esc(fFull(last))}</b>${status}</div>
        ${D.dow(last) === 0 ? `<p class="small warn-txt">${icon('alert')}${t('rev.sunday', { d: esc(fFull(D.add(last, 1))) })}</p>` : ''}
        <div class="calc-actions"><button type="button" class="btn sm" id="rev-dl">${icon('calendar')}${t('calc.addDeadline')}</button></div>`;
      $('#rev-dl', out).onclick = () => pickCase(t('calc.which'), async (cid, c) => {
        try {
          await api('POST', `/api/cases/${cid}/deadlines`, { title: t('rev.dlTitle', { k: t(`rev.k.${k}`) }), due_date: last });
          toast(t('calc.added', { case: c ? c.case_no : '' }));
        } catch (x) { toast(x.message); }
      });
    };
    f.addEventListener('input', run);
    f.addEventListener('change', run);
  }
  function revChainHtml() {
    const rows = [['c1', '45', '44(1)(a), 47(a)'], ['c2', '45', '44(1)(b), 47(a)'], ['c3', '60', '44(2)(i), 47(b)'], ['c4', '90', '44(2)(iii), 47(c)'],
      ['c5', '90', '44(1)(g), 47(c)'], ['c6', '60 / 90', '50']];
    return `<section class="xref-box rev-chain"><h3>${icon('swap')}${t('rev.chain')}</h3>
      <div class="xref-wrap"><table class="xref"><thead><tr><th>${t('rev.col.from')}</th><th>${t('rev.col.to')}</th><th>${t('rev.col.days')}</th><th>${t('rev.col.sec')}</th></tr></thead>
      <tbody>${rows.map(([k, d, sec]) => `<tr><td data-l="${t('rev.col.from')}">${t(`rev.${k}.from`)}</td><td data-l="${t('rev.col.to')}"><b>${t(`rev.${k}.to`)}</b></td><td data-l="${t('rev.col.days')}">${esc(d)}</td>
        <td data-l="${t('rev.col.sec')}">${sec.split(', ').map((x) => `<a href="#/law/cglrc:s-${x.split('(')[0]}">${esc(x)}</a>`).join(', ')}</td></tr>`).join('')}</tbody></table></div>
      <p class="small muted">${t('rev.chainNote')}</p></section>`;
  }
  function lawItem(it, o) {
    const eyebrow = it.kind === 'article' ? [it.division, it.part !== it.division ? it.part : null].filter(Boolean).join(' · ') : (it.chapter || it.part || '');
    const drafts = draftsFor(it);
    return `<p class="eyebrow">${esc(eyebrow)}</p>
      <h2><span class="cite">${esc(it.cite.full)}</span> ${esc(it.title)}</h2>
      <div class="read-chips">${actBadge(it.act)}${it.group ? chip(esc(it.group), 'slate') : ''}${it.repealed ? chip(t('cpc.repealed'), 'slate') : ''}</div>
      ${it.act === 'iea' && it.note ? `<p class="law-note small">${icon('alert')}<span>${esc(noteText({ id: 'iea', note: it.note }))}</span></p>` : ''}
      ${it.kind === 'article' ? `${articleHtml(it)}${calcHtml(it)}` : `<div class="law">${it.paras.map((p) => `<p class="${paraClass(p)}">${esc(p)}</p>`).join('') || '<p class="muted">—</p>'}</div>`}
      ${it.id === 'nia:s-138' ? chequeHtml() : ''}${REV_FOR_ITEM[it.id] ? revCalcHtml(REV_FOR_ITEM[it.id]) : ''}${it.id === 'cglrc:s-44' ? revChainHtml() : ''}
      ${it.bnss ? `<section class="xref-box"><h3>${icon('swap')}${t('crpc.nowIn')}</h3><p><a href="#/law/bnss:${it.bnss.id}"><span class="cite">BNSS ${esc(it.bnss.no)}</span> ${esc(it.bnss.title)}</a>${it.bnss.confidence !== 'high' ? ` <small class="warn-txt">${t('crpc.check')}</small>` : ''}</p><p class="small muted">${t('crpc.src')}</p></section>` : ''}
      ${it.crpc && it.crpc.length ? `<section class="xref-box"><h3>${icon('swap')}${t('crpc.was')}</h3>${it.crpc.map((x) => `<p><a href="#/law/crpc:${x.id}"><span class="cite">CrPC ${esc(x.no)}</span> ${esc(x.title)}</a>${x.confidence !== 'high' ? ` <small class="warn-txt">${t('crpc.check')}</small>` : ''}</p>`).join('')}<p class="small muted">${t('crpc.src')}</p></section>` : ''}
      ${it.xref && it.xref.length ? `<section class="xref-box"><h3>${icon('swap')}${t('bns.xref')}</h3>${ipcTable(it.xref)}<p class="small muted">${t('ipc.src')}</p></section>` : ''}
      ${it.state && it.state.length ? `<details class="state-amend"><summary>${t('cpc.stateAmend', { n: it.state.length })}</summary>${it.state.map((s) => `<div class="sa">${s.map((p) => `<p>${esc(p)}</p>`).join('')}</div>`).join('')}</details>` : ''}
      ${it.repealed || !drafts.length ? '' : `<div class="read-actions">${drafts.map((tp) => draftBtn(tp, it, '')).join('')}</div>`}
      <nav class="read-nav">${it.prev ? `<a href="#/law/${it.prev}">${icon('left')}${esc(citeShort(it.prev))}</a>` : '<span></span>'}${it.next ? `<a href="#/law/${it.next}">${esc(citeShort(it.next))}${icon('right')}</a>` : ''}</nav>
      <p class="small muted">${esc(it.source || o.source)}</p>`;
  }
  /* one Act: outline on the left, the provision (or the Act's front page) on the right */
  async function renderLaw(arg) {
    const v = shell('drafts', t('lib.title'));
    if (!isPro()) { v.innerHTML = upgradeHtml(); return; }
    v.innerHTML = `<div class="loading">${t('loading')}</div>`;
    const raw = decodeURIComponent(arg || '').split('#')[0];
    const act = raw.includes(':') ? raw.split(':')[0] : raw;
    if (!act || act === 'cpc') { go(raw.includes(':') ? `#/cpc/${raw.split(':')[1]}` : '#/cpc'); return; }
    let o = OUTLINES[act];
    if (!o) { try { o = await api('GET', `/api/library/${act}/outline`); OUTLINES[act] = o; } catch { go('#/library'); return; } }
    let it = null;
    if (raw.includes(':')) { try { it = await api('GET', `/api/library/item/${encodeURIComponent(raw)}`); } catch { it = null; } }
    const link = (x) => `<a href="#/law/${x.id}" class="${it && it.id === x.id ? 'on' : ''} ${x.repealed ? 'rep' : ''}"><span>${esc(x.no)}</span>${esc(x.title)}</a>`;
    const tree = `${o.groups.length ? `<details ${!it || it.kind === 'section' ? 'open' : ''}><summary>${t('cpc.sections')}</summary>
        ${o.groups.map((g) => `<div class="cpc-part"><h5>${esc(g.title)}</h5>${g.items.map(link).join('')}</div>`).join('')}</details>` : ''}
      ${o.schedule ? `<details ${it && it.kind === 'article' ? 'open' : ''}><summary>${esc(o.schedule.title)}</summary>
        ${o.schedule.divisions.map((dv) => `<div class="cpc-part"><h5>${esc(dv.title)}</h5>${dv.parts.map((p) => `${p.title ? `<h6>${esc(p.title)}</h6>` : ''}${p.items.map(link).join('')}`).join('')}</div>`).join('')}</details>` : ''}`;
    v.innerHTML = `<div class="cpc">
      <aside class="cpc-nav card">
        <a class="back" href="#/library">${icon('left')}${t('lib.title')}</a>
        <a class="nav-act" href="#/law/${esc(act)}">${actBadge(act)}<b>${esc(o.title)}</b></a>
        <label class="search">${icon('search')}<input id="cpc-filter" placeholder="${t('cpc.filter')}" autocomplete="off"></label>
        <div class="cpc-tree">${tree}</div>
      </aside>
      <article class="cpc-read card">${it ? lawItem(it, o) : lawHome(o)}</article>
    </div>`;
    const treeEl = $('.cpc-tree', v);
    $('#cpc-filter', v).oninput = (e) => {
      const q = e.target.value.toLowerCase().trim();
      $$('a', treeEl).forEach((a) => { a.hidden = Boolean(q) && !a.textContent.toLowerCase().includes(q); });
      if (q) $$('details', treeEl).forEach((d) => { d.open = true; });
    };
    const on = $('a.on', treeEl);
    if (on) on.scrollIntoView({ block: 'center' });
    if ($('#cpc-q', v)) wireCpcSearch(v, { act });
    wireIpc(v);
    if (it && it.id === 'nia:s-138') wireCheque(v);
    if ($('#rev-form', v)) wireRev(v);
    if (it && it.kind === 'article') {
      wireCalc(v, it);
      if (location.hash.includes('#calc') || location.hash.endsWith('calc')) setTimeout(() => $('#calc', v)?.scrollIntoView({ block: 'start' }), 80);
    }
    v.addEventListener('click', (e) => {
      const b = e.target.closest('.read-actions [data-draft]');
      if (b) startDraft({ template: b.dataset.draft, provision: b.dataset.prov });
    });
  }

  /* ------------------------------------------------- documents: index and scanner (Pro 2) --- */
  const isPro2 = () => planAtLeast('pro2');
  const isPro3 = () => planAtLeast('pro3');
  const FOLDER_KEYS = ['pleadings', 'evidence', 'orders', 'correspondence', 'identity', 'filings', 'other'];
  const MERGEABLE = ['application/pdf', 'image/jpeg', 'image/png'];
  function upgradeHtml2() {
    const demoSwitch = S.me.demo && S.me.user.role === 'senior';
    return `<section class="upgrade card">
      <span class="pro-badge big pro2">PRO 2</span>
      <h2>${t('pro2.title')}</h2>
      <ul class="pro-list">${['pro2.f1', 'pro2.f2', 'pro2.f3', 'pro2.f4'].map((k) => `<li>${icon('check')}<span>${t(k)}</span></li>`).join('')}</ul>
      <p class="muted">${t('pro2.includes')}</p>
      ${demoSwitch ? `<button type="button" class="btn primary" data-plan="pro2">${t('pro2.demoSwitch')}</button>` : `<p class="small muted">${t('pro.ask')}</p>`}
    </section>`;
  }
  const mapLink = (p) => (p && Number.isFinite(p.lat) ? `<a href="https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=17/${p.lat}/${p.lng}" target="_blank" rel="noopener">${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}</a>` : '');
  const fTime = (iso) => new Intl.DateTimeFormat(loc(), { timeZone: TZ(), day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

  async function renderDocs(caseId) {
    const v = shell(isClient() ? 'my' : 'cases', t('docs.title'));
    if (!isPro2()) { v.innerHTML = upgradeHtml2(); return; }
    v.innerHTML = `<div class="loading">${t('loading')}</div>`;
    let r;
    try { r = await api('GET', `/api/cases/${caseId}/index`); } catch (x) { v.innerHTML = empty(esc(x.message), 'doc'); return; }
    const edit = isStaff();
    const rows = r.documents;
    const folderSel = (d) => `<select data-k="folder">${FOLDER_KEYS.map((f) => `<option value="${f}" ${d.folder === f ? 'selected' : ''}>${t(`fold.${f}`)}</option>`).join('')}</select>`;
    const row = (d) => {
      const m = d.meta || {};
      const p0 = (m.pages || [])[0] || (m.at ? m : null);          // a scanned page, or a spot photograph
      const when = p0 && p0.at ? fTime(p0.at) : fTime(String(d.created_at).replace(' ', 'T') + (String(d.created_at).includes('Z') ? '' : 'Z'));
      return `<tr data-id="${d.id}" class="${d.status}">
        <td data-l="#" class="seq">${edit ? `<span class="mv"><button type="button" class="icon-btn" data-mv="up" aria-label="${t('docs.up')}">▲</button><b>${d.seq}</b><button type="button" class="icon-btn" data-mv="down" aria-label="${t('docs.down')}">▼</button></span>` : `<b>${d.seq}</b>`}</td>
        <td data-l="${t('docs.c.doc')}" class="doc">${edit ? `<input data-k="title" value="${esc(d.title)}">` : `<b>${esc(d.title)}</b>`}
          <small>${d.status === 'processing' ? chip(t('docs.processing'), 'warn') : d.status === 'failed' ? chip(t('docs.failed'), 'danger') : `${d.size ? size(d.size) : ''}${d.uploaded_by_name ? ` · ${esc(d.uploaded_by_name)}` : ''}`}</small></td>
        <td data-l="${t('docs.c.date')}">${edit ? `<input type="date" data-k="doc_date" value="${d.doc_date ? String(d.doc_date).slice(0, 10) : ''}">` : d.doc_date ? fDate(d.doc_date) : '—'}</td>
        <td data-l="${t('docs.c.folder')}">${edit ? folderSel(d) : t(`fold.${d.folder}`)}</td>
        <td data-l="${t('docs.c.pages')}">${d.pages || '—'}</td>
        <td data-l="${t('docs.c.source')}">${d.source === 'scan' ? chip(t('docs.scanned'), 'blue') : d.source === 'bundle' ? chip(t('docs.bundle'), 'amber') : d.source === 'photo' ? chip(t('docs.photo'), 'ok') : d.source === 'spot' ? chip(t('docs.spotReport'), 'ok') : chip(t('docs.uploaded'), 'slate')}</td>
        <td data-l="${t('docs.c.exhibit')}">${edit ? `<input data-k="exhibit" class="ex" value="${esc(d.exhibit || '')}" placeholder="—" aria-label="${t('docs.c.exhibit')}">` : esc(d.exhibit || '—')}</td>
        <td data-l="${t('docs.c.captured')}" class="cap">${when}${p0 && Number.isFinite(p0.lat) ? `<small>${icon('pin')}${mapLink(p0)}</small>` : ''}</td>
        <td data-l="${t('docs.c.client')}">${edit ? `<button type="button" class="toggle ${d.shared ? 'on' : ''}" data-share>${d.shared ? t('case.shared') : t('case.private')}</button>` : '—'}</td>
        <td class="acts">${d.status === 'ready' ? `<div class="acts-g"><a class="icon-btn" href="/api/documents/${d.id}" target="_blank" rel="noopener" title="${t('a.view')}">${icon('eye')}</a>
          ${isStaff() ? `<button type="button" class="icon-btn" data-mail="${d.id}" data-case="${caseId}" title="${t('mail.send')}">${icon('mail')}</button>` : ''}
          <a class="icon-btn" href="/api/documents/${d.id}?download=1" title="${t('a.download')}">${icon('download')}</a>
          <button type="button" class="icon-btn" data-verify title="${t('docs.verify')}">${icon('shield')}</button>
          ${d.exhibit && MERGEABLE.includes(d.mime) ? `<a class="icon-btn" href="/api/documents/${d.id}/stamped" target="_blank" rel="noopener" title="${t('docs.stamped', { m: esc(d.exhibit) })}">${icon('stamp')}</a>` : ''}
          ${edit && isPro() && d.source === 'scan' ? `<button type="button" class="icon-btn" data-cert title="${t('docs.cert')}">${icon('draft')}</button>` : ''}</div>` : ''}</td>
      </tr>`;
    };
    v.innerHTML = `<div class="docs-page">
      <a class="back" href="#/case/${caseId}">${icon('left')}${esc(r.case.case_no)}</a>
      <section class="docs-head card">
        <div><p class="eyebrow">${t('docs.eyebrow')} <span class="pro-badge pro2">PRO 2</span></p>
          <h2>${esc(r.case.case_no)} · ${esc(r.case.petitioner)} ${t('vs')} ${esc(r.case.respondent)}</h2>
          <p class="muted">${t('docs.sub', { n: rows.length })}</p></div>
        <div class="docs-actions">
          ${edit ? `<a class="btn primary" href="#/scan/${caseId}">${icon('camera')}${t('docs.scan')}</a>` : ''}
          ${edit ? `<a class="btn" href="#/spot/${caseId}">${icon('pin')}${t('spot.button')}</a>` : ''}
          <a class="btn" href="/api/cases/${caseId}/index.csv">${icon('download')}${t('docs.csv')}</a>
          ${edit ? `<button type="button" class="btn" id="docs-book">${icon('book')}${t('book.make')}</button>` : ''}
          ${edit && isPro() ? `<button type="button" class="btn" id="docs-list">${icon('draft')}${t('docs.listDraft')}</button>` : ''}
        </div>
      </section>
      <label class="search">${icon('search')}<input type="search" id="docs-q" placeholder="${t('docs.searchPh')}" autocomplete="off"></label>
      <div id="docs-hits"></div>
      ${edit && !r.ocr ? `<p class="small muted">${t('docs.noOcr')}</p>` : ''}
      ${rows.length ? `<div class="sheet-wrap"><table class="sheet-t">
        <thead><tr><th>#</th><th>${t('docs.c.doc')}</th><th>${t('docs.c.date')}</th><th>${t('docs.c.folder')}</th><th>${t('docs.c.pages')}</th><th>${t('docs.c.source')}</th>
          <th>${t('docs.c.exhibit')}</th><th>${t('docs.c.captured')}</th><th>${t('docs.c.client')}</th><th></th></tr></thead>
        <tbody>${rows.map(row).join('')}</tbody></table></div>` : empty(t('docs.none'), 'doc')}
      <p class="small muted docs-legal">${icon('shield')}<span>${t('docs.legal')}</span></p>
    </div>`;
    const reload = () => renderDocs(caseId);
    $$('tr[data-id]', v).forEach((tr) => {
      const id = tr.dataset.id;
      const d = rows.find((x) => String(x.id) === id);
      const save = async () => {
        const val = (k) => ($(`[data-k=${k}]`, tr) || {}).value;
        try { await api('PATCH', `/api/documents/${id}`, { title: val('title'), folder: val('folder'), doc_date: val('doc_date') || '', exhibit: val('exhibit') || '' }); toast(t('docs.saved')); } catch (x) { toast(x.message); }
      };
      $$('[data-k]', tr).forEach((el) => { el.onchange = save; });
      $$('[data-mv]', tr).forEach((b) => { b.onclick = async () => { await api('PATCH', `/api/documents/${id}`, { move: b.dataset.mv }); reload(); }; });
      const sh = $('[data-share]', tr);
      if (sh) sh.onclick = async () => { await api('PATCH', `/api/documents/${id}`, { shared: !d.shared }); toast(d.shared ? t('case.nowPrivate') : t('case.nowShared')); reload(); };
      const vb = $('[data-verify]', tr);
      if (vb) vb.onclick = async () => {
        const x = await api('GET', `/api/documents/${id}/verify`);
        modal(t('docs.verify'), x.ok ? `<p class="ok-txt">${icon('check')}${t('docs.intact')}</p><p class="small mono">SHA-256 ${esc(x.sha256)}</p><p class="small muted">${t('docs.intactWhy')}</p>`
          : `<p class="warn-txt">${icon('alert')}${x.reason === 'none' ? t('docs.noPrint') : t('docs.changed')}</p>`);
      };
      const cb = $('[data-cert]', tr);
      if (cb) cb.onclick = () => {
        const m = d.meta || {};
        const p0 = (m.pages || [])[0] || {};
        const at = p0.at ? fTime(p0.at) : '';
        startDraft({ template: 'certificate_65b', provision: 'bsa:s-63', caseId: Number(caseId), values: {
          certifier: m.by || '',
          position: { en: 'the person who photographed the original document with the device described below and saved the copy in the chamber\'s document system' },
          record: { en: `a PDF copy of "${d.title}" (${d.pages || 1} page${d.pages > 1 ? 's' : ''}), made from photographs of the original, with SHA-256 fingerprint ${d.sha256}` },
          device: { en: `${m.device || 'a mobile phone'}; the photographs were taken on ${at}${Number.isFinite(p0.lat) ? ` at ${p0.lat.toFixed(5)}, ${p0.lng.toFixed(5)}` : ''} and converted into the PDF by LawSap` },
          period: { en: at ? `the day the photographs were taken (${at})` : '' },
        } });
      };
    });
    // the paper book: choose the documents (in the order of the index), then number, stamp and merge them
    const bk = $('#docs-book', v);
    if (bk) bk.onclick = () => {
      const can = rows.filter((d) => d.status === 'ready' && MERGEABLE.includes(d.mime) && d.source !== 'bundle');
      const m = modal(t('book.make'), `<form class="form" id="f-book">
        <p class="small muted">${t('book.help')}</p>
        <label>${t('book.title')}<input name="title" value="${esc(t('book.default', { c: r.case.case_no }))}" maxlength="200"></label>
        <ul class="book-pick">${can.map((d) => `<li><label class="inline-check"><input type="checkbox" name="d" value="${d.id}" ${['pleadings', 'evidence'].includes(d.folder) ? 'checked' : ''}>
          <span><b>${d.seq}. ${esc(d.title)}</b><small>${t(`fold.${d.folder}`)}${d.exhibit ? ` · ${esc(d.exhibit)}` : ''}${d.pages ? ` · ${t('book.pages', { n: d.pages })}` : ''}</small></span></label></li>`).join('') || `<li class="muted">${t('book.none')}</li>`}</ul>
        <div class="two"><label>${t('book.numbers')}<select name="position"><option value="bottom">${t('book.bottom')}</option><option value="top">${t('book.top')}</option></select></label>
          <label class="inline-check book-stamp"><input type="checkbox" name="stamp" checked> ${t('book.stamp')}</label></div>
        ${rows.some((d) => d.status === 'ready' && !MERGEABLE.includes(d.mime)) ? `<p class="small muted">${t('book.only')}</p>` : ''}
        <div class="row-end"><button type="button" class="btn ghost" data-close>${t('a.cancel')}</button><button class="btn primary">${icon('book')}${t('book.go')}</button></div></form>`, { wide: true });
      $('#f-book', m.el).onsubmit = async (e) => {
        e.preventDefault();
        const f = e.target;
        const ids = [...f.querySelectorAll('[name=d]:checked')].map((x) => Number(x.value));
        if (!ids.length) { toast(t('book.pick')); return; }
        const btn = f.querySelector('.btn.primary');
        btn.disabled = true;
        try {
          const res = await api('POST', `/api/cases/${caseId}/paperbook`, { ids, title: f.title.value, position: f.position.value, stamp: f.stamp.checked });
          $('.sheet-body', m.el).innerHTML = `<div class="book-done"><p class="ok-txt">${icon('check')}${t('book.done', { n: res.pages + res.indexPages, k: ids.length - res.skipped.length })}</p>
            ${res.skipped.length ? `<p class="small muted">${t('book.skipped', { list: res.skipped.map(esc).join(', ') })}</p>` : ''}
            <div class="row-end"><a class="btn" href="/api/documents/${res.id}?download=1">${icon('download')}${t('a.download')}</a>
              <button type="button" class="btn" data-mail="${res.id}" data-case="${caseId}">${icon('mail')}${t('mail.send')}</button>
              <a class="btn primary" href="/api/documents/${res.id}" target="_blank" rel="noopener">${icon('eye')}${t('book.open')}</a></div></div>`;
          renderDocs(caseId);
        } catch (x) { toast(x.message); btn.disabled = false; }
      };
    };
    const ld = $('#docs-list', v);
    if (ld) ld.onclick = () => startDraft({ template: 'list_of_documents', caseId: Number(caseId) });
    // find words inside the documents (recognised text)
    const q = $('#docs-q', v), hits = $('#docs-hits', v);
    let timer;
    q.oninput = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        if (q.value.trim().length < 2) { hits.innerHTML = ''; return; }
        const x = await api('GET', `/api/cases/${caseId}/index/search?q=${encodeURIComponent(q.value.trim())}`);
        hits.innerHTML = x.hits.length ? `<ul class="doc-hits">${x.hits.map((h) => `<li><a href="/api/documents/${h.id}" target="_blank" rel="noopener"><b>${h.seq}. ${esc(h.title)}</b>${h.page ? ` <small>${t('docs.page', { n: h.page })}</small>` : ''}</a>${h.snippet ? `<p>…${esc(h.snippet)}…</p>` : ''}</li>`).join('')}</ul>`
          : `<p class="muted small">${t('docs.noHits')}</p>`;
      }, 250);
    };
    if (rows.some((d) => d.status === 'processing')) {
      const tm = setTimeout(() => { if (location.hash.startsWith(`#/docs/${caseId}`)) reload(); }, 3000);
      S.cleanup.push(() => clearTimeout(tm));
    }
  }

  /* the scanner: page photos with when and where each was taken, cleaned up, then made into one searchable PDF */
  function enhance(c, mode) {
    if (mode === 'colour') return;
    const g = c.getContext('2d');
    const img = g.getImageData(0, 0, c.width, c.height);
    const d = img.data;
    const hist = new Uint32Array(256);
    for (let i = 0; i < d.length; i += 4) { const y = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0; d[i] = y; hist[y]++; }
    // stretch the levels: the darkest 1% becomes black, the brightest 12% (the paper) white
    const total = d.length / 4;
    let lo = 0, hi = 255, acc = 0;
    while (acc < total * 0.01 && lo < 250) acc += hist[lo++];
    acc = 0;
    while (acc < total * 0.12 && hi > lo + 10) acc += hist[hi--];
    const span = Math.max(1, hi - lo);
    for (let i = 0; i < d.length; i += 4) {
      let y = ((d[i] - lo) * 255) / span;
      y = y < 0 ? 0 : y > 255 ? 255 : y;
      if (mode === 'bw') y = y > 165 ? 255 : 0;
      d[i] = d[i + 1] = d[i + 2] = y;
    }
    g.putImageData(img, 0, 0);
  }
  function toCanvas(src, w, h, mode) {
    const scale = Math.min(1, 2339 / Math.max(w, h));            // A4 at 200 dpi
    const c = document.createElement('canvas');
    c.width = Math.round(w * scale);
    c.height = Math.round(h * scale);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    enhance(c, mode);
    return c;
  }
  function rotated(c) {
    const r = document.createElement('canvas');
    r.width = c.height;
    r.height = c.width;
    const g = r.getContext('2d');
    g.translate(r.width, 0);
    g.rotate(Math.PI / 2);
    g.drawImage(c, 0, 0);
    return r;
  }
  let UAH = null;
  try { if (navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) navigator.userAgentData.getHighEntropyValues(['model', 'platformVersion', 'fullVersionList']).then((v) => { UAH = v; }).catch(() => {}); } catch { /* not offered */ }
  const deviceInfo = () => {
    const ua = navigator.userAgent;
    if (UAH && (UAH.model || UAH.platformVersion)) {
      const br = (UAH.fullVersionList || []).find((b) => !/not.?a.?brand|chromium/i.test(b.brand)) || (UAH.fullVersionList || [])[0];
      return [UAH.model || null, UAH.platform ? `${UAH.platform}${UAH.platformVersion ? ` ${UAH.platformVersion}` : ''}` : null, br ? `${br.brand} ${String(br.version).split('.')[0]}` : null].filter(Boolean).join(', ');
    }
    const os = /Android [\d.]+/.exec(ua)?.[0] || /iPhone OS [\d_]+/.exec(ua)?.[0]?.replace(/_/g, '.') || /Windows NT [\d.]+/.exec(ua)?.[0] || /Mac OS X [\d_]+/.exec(ua)?.[0]?.replace(/_/g, '.') || 'unknown system';
    const br = /Edg\/[\d]+/.exec(ua)?.[0] || /Chrome\/[\d]+/.exec(ua)?.[0] || /Version\/[\d.]+ .*Safari/.exec(ua)?.[0]?.replace(/ .*/, ' Safari') || /Firefox\/[\d]+/.exec(ua)?.[0] || 'browser';
    const model = /Android [\d.]+; ([^;)]+)/.exec(ua)?.[1];
    return `${model ? `${model}, ` : ''}${os}, ${br.replace('/', ' ')}`;
  };

  /* page edges: find the sheet of paper in a photo and straighten it (perspective correction) */
  function grayOf(src, sw, sh, maxSide = 360) {
    const s = Math.min(1, maxSide / Math.max(sw, sh));
    const w = Math.max(16, Math.round(sw * s)), h = Math.max(16, Math.round(sh * s));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(src, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    const gray = new Float32Array(w * h);
    for (let i = 0, j = 0; j < gray.length; i += 4, j++) gray[j] = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
    return { gray, w, h, s };
  }
  function boxBlur(a, w, h, r) {
    const tmp = new Float32Array(a.length), out = new Float32Array(a.length);
    for (let y = 0; y < h; y++) {
      let acc = 0;
      for (let x = -r; x <= r; x++) acc += a[y * w + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        tmp[y * w + x] = acc / (2 * r + 1);
        acc += a[y * w + Math.min(w - 1, x + r + 1)] - a[y * w + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        out[y * w + x] = acc / (2 * r + 1);
        acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
      }
    }
    return out;
  }
  function otsu(a) {
    const hist = new Float64Array(256);
    for (const v of a) hist[v | 0]++;
    let sum = 0;
    for (let i = 0; i < 256; i++) sum += i * hist[i];
    let wB = 0, sumB = 0, best = 0, thr = 128;
    for (let i = 0; i < 256; i++) {
      wB += hist[i];
      if (!wB) continue;
      const wF = a.length - wB;
      if (!wF) break;
      sumB += i * hist[i];
      const mB = sumB / wB, mF = (sum - sumB) / wF;
      const between = wB * wF * (mB - mF) * (mB - mF);
      if (between > best) { best = between; thr = i; }
    }
    return thr;
  }
  /** The four corners [tl, tr, br, bl] of the page in source pixels, or null when no page stands out from its background. */
  function detectPage(src, sw, sh) {
    const { gray, w, h, s } = grayOf(src, sw, sh);
    const b = boxBlur(gray, w, h, 2);
    const thr = otsu(b);
    const mask = new Uint8Array(w * h);
    for (let i = 0; i < mask.length; i++) mask[i] = b[i] > thr ? 1 : 0;
    // the largest bright region (the paper is lighter than the table)
    const comp = new Int32Array(w * h);
    const stack = new Int32Array(w * h);
    let bestId = 0, bestSize = 0, id = 0;
    for (let start = 0; start < mask.length; start++) {
      if (!mask[start] || comp[start]) continue;
      id += 1;
      let top = 0, size = 0;
      stack[top++] = start;
      comp[start] = id;
      while (top) {
        const p = stack[--top];
        size++;
        const x = p % w, y = (p / w) | 0;
        if (x > 0 && mask[p - 1] && !comp[p - 1]) { comp[p - 1] = id; stack[top++] = p - 1; }
        if (x < w - 1 && mask[p + 1] && !comp[p + 1]) { comp[p + 1] = id; stack[top++] = p + 1; }
        if (y > 0 && mask[p - w] && !comp[p - w]) { comp[p - w] = id; stack[top++] = p - w; }
        if (y < h - 1 && mask[p + w] && !comp[p + w]) { comp[p + w] = id; stack[top++] = p + w; }
      }
      if (size > bestSize) { bestSize = size; bestId = id; }
    }
    if (bestSize < 0.12 * w * h) return null;
    // the corners are the region's extreme points along the two diagonals; the filled area counts text as paper
    let tl = null, tr = null, br = null, bl = null, filled = 0;
    let a1 = Infinity, a2 = -Infinity, a3 = -Infinity, a4 = Infinity;
    let touches = 0;
    for (let y = 0; y < h; y++) {
      let minX = -1, maxX = -1;
      for (let x = 0; x < w; x++) {
        if (comp[y * w + x] !== bestId) continue;
        if (minX < 0) minX = x;
        maxX = x;
        if (x + y < a1) { a1 = x + y; tl = [x, y]; }
        if (x - y > a2) { a2 = x - y; tr = [x, y]; }
        if (x + y > a3) { a3 = x + y; br = [x, y]; }
        if (x - y < a4) { a4 = x - y; bl = [x, y]; }
      }
      if (minX >= 0) {
        filled += maxX - minX + 1;
        if (minX === 0 || maxX === w - 1) touches++;
      }
    }
    const quad = [tl, tr, br, bl];
    const area = Math.abs(quad.reduce((acc, p, i) => { const q = quad[(i + 1) % 4]; return acc + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
    if (area > 0.92 * w * h || area < 0.12 * w * h) return null;           // nothing to cut away, or too small
    if (filled / area < 0.88 || filled / area > 1.12) return null;         // not a four-sided sheet
    if (touches > 0.6 * h) return null;                                     // the "page" is the background
    for (let i = 0; i < 4; i++) {                                           // convex, corners in order
      const p = quad[i], q = quad[(i + 1) % 4], r = quad[(i + 2) % 4];
      if ((q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]) <= 0) return null;
    }
    // a small margin inwards so no table shows at the edges
    const cx = (tl[0] + br[0]) / 2, cy = (tl[1] + br[1]) / 2;
    return quad.map(([x, y]) => [((x + (cx - x) * 0.01) / s), ((y + (cy - y) * 0.01) / s)]);
  }
  /** The perspective transform that maps the destination rectangle back onto the photo (for sampling). */
  function homography(srcPts, dstPts) {
    const A = [], bvec = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = srcPts[i], [u, v] = dstPts[i];
      A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]); bvec.push(x);
      A.push([0, 0, 0, u, v, 1, -u * y, -v * y]); bvec.push(y);
    }
    for (let c = 0; c < 8; c++) {                       // Gaussian elimination with partial pivoting
      let piv = c;
      for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
      [A[c], A[piv]] = [A[piv], A[c]];
      [bvec[c], bvec[piv]] = [bvec[piv], bvec[c]];
      for (let r = c + 1; r < 8; r++) {
        const f = A[r][c] / A[c][c];
        for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
        bvec[r] -= f * bvec[c];
      }
    }
    const hm = new Array(8);
    for (let r = 7; r >= 0; r--) {
      let acc = bvec[r];
      for (let k = r + 1; k < 8; k++) acc -= A[r][k] * hm[k];
      hm[r] = acc / A[r][r];
    }
    return hm;
  }
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  /** A flat page from the photo: the corners become a rectangle (at most A4 at 200 dpi). */
  function warpPage(raw, corners) {
    const [tl, tr, br, bl] = corners;
    const w0 = Math.max(dist(tl, tr), dist(bl, br)), h0 = Math.max(dist(tl, bl), dist(tr, br));
    const sc = Math.min(1, 2339 / Math.max(w0, h0));
    const W = Math.max(8, Math.round(w0 * sc)), H = Math.max(8, Math.round(h0 * sc));
    const hm = homography(corners, [[0, 0], [W, 0], [W, H], [0, H]]);
    const sw = raw.width, sh = raw.height;
    const src = raw.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, sw, sh).data;
    const out = document.createElement('canvas');
    out.width = W; out.height = H;
    const g = out.getContext('2d');
    const img = g.createImageData(W, H);
    const o = img.data;
    for (let v = 0; v < H; v++) {
      for (let u = 0; u < W; u++) {
        const den = hm[6] * u + hm[7] * v + 1;
        let x = (hm[0] * u + hm[1] * v + hm[2]) / den, y = (hm[3] * u + hm[4] * v + hm[5]) / den;
        x = Math.min(sw - 1.001, Math.max(0, x)); y = Math.min(sh - 1.001, Math.max(0, y));
        const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0;
        const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4;
        const j = (v * W + u) * 4;
        for (let ch = 0; ch < 3; ch++) {
          o[j + ch] = (src[i00 + ch] * (1 - fx) + src[i10 + ch] * fx) * (1 - fy) + (src[i01 + ch] * (1 - fx) + src[i11 + ch] * fx) * fy;
        }
        o[j + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return out;
  }
  /** Drag the four corners by hand when the page was not found (or found wrongly). */
  function edgeEditor(page, done) {
    const m = modal(t('scan.edges'), `<div class="edge-ed"><div class="edge-stage" id="edge-stage"></div>
      <p class="small muted">${t('scan.edgesHelp')}</p>
      <div class="row-end"><button type="button" class="btn ghost" id="edge-all">${t('scan.wholePhoto')}</button><button type="button" class="btn primary" id="edge-ok">${t('scan.apply')}</button></div></div>`, { wide: true });
    const stage = $('#edge-stage', m.el);
    const img = new Image();
    img.onload = () => {
      const raw = document.createElement('canvas');
      raw.width = img.naturalWidth; raw.height = img.naturalHeight;
      raw.getContext('2d').drawImage(img, 0, 0);
      const maxW = Math.min(stage.clientWidth || 600, 640), sc = Math.min(maxW / raw.width, (window.innerHeight * 0.6) / raw.height);
      const view = document.createElement('canvas');
      view.width = Math.round(raw.width * sc); view.height = Math.round(raw.height * sc);
      view.getContext('2d').drawImage(raw, 0, 0, view.width, view.height);
      stage.style.width = `${view.width}px`; stage.style.height = `${view.height}px`;
      stage.appendChild(view);
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('width', view.width); svg.setAttribute('height', view.height);
      const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      svg.appendChild(poly);
      stage.appendChild(svg);
      const full = [[0, 0], [raw.width, 0], [raw.width, raw.height], [0, raw.height]];
      let pts = (page.corners || full).map(([x, y]) => [x * sc, y * sc]);
      const handles = pts.map((p, i) => {
        const hd = document.createElement('span');
        hd.className = 'edge-h';
        stage.appendChild(hd);
        hd.onpointerdown = (e) => {
          e.preventDefault();
          hd.setPointerCapture(e.pointerId);
          const r0 = stage.getBoundingClientRect();
          hd.onpointermove = (ev) => { pts[i] = [Math.min(view.width, Math.max(0, ev.clientX - r0.left)), Math.min(view.height, Math.max(0, ev.clientY - r0.top))]; draw(); };
          hd.onpointerup = () => { hd.onpointermove = null; };
        };
        return hd;
      });
      const draw = () => {
        poly.setAttribute('points', pts.map((p) => p.join(',')).join(' '));
        handles.forEach((hd, i) => { hd.style.left = `${pts[i][0]}px`; hd.style.top = `${pts[i][1]}px`; });
      };
      draw();
      $('#edge-all', m.el).onclick = () => { pts = full.map(([x, y]) => [x * sc, y * sc]); draw(); };
      $('#edge-ok', m.el).onclick = () => {
        const corners = pts.map(([x, y]) => [x / sc, y / sc]);
        const isFull = corners.every((p, i) => dist(p, full[i]) < 3);
        m.close();
        done(raw, isFull ? null : corners);
      };
    };
    img.src = page.rawUrl;
  }
  // a photo kept at up to 3000 px, from which the page is cut out (again, if the corners are adjusted)
  function rawCanvas(src, w, h) {
    const sc = Math.min(1, 3000 / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.round(w * sc); c.height = Math.round(h * sc);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return c;
  }
  function processRaw(raw, corners, mode, rot = 0) {
    let out;
    if (corners) { out = warpPage(raw, corners); enhance(out, mode); } else out = toCanvas(raw, raw.width, raw.height, mode);
    for (let k = 0; k < rot % 4; k++) out = rotated(out);
    return out;
  }

  /* the phone's own camera: the only way photographs come into the app (no camera inside the app, no gallery) */
  const FRESH_MS = 5 * 60_000;
  const onPhone = () => window.matchMedia('(pointer: coarse)').matches;
  const camButton = (id, label) => (onPhone()
    ? `<label class="btn primary cam-btn">${icon('camera')}<span>${label}</span><input type="file" id="${id}" accept="image/*" capture="environment" hidden></label>`
    : `<p class="cam-desk">${icon('alert')}<span>${t('cam.onPhone')}</span></p>`);
  /** A file straight from the camera was made a moment ago; an older one did not come from the camera just now. */
  const freshPhoto = (f) => { const age = Date.now() - (f.lastModified || Date.now()); return age > -120_000 && age < FRESH_MS; };

  /* ---------------------------------------- spot photographs: a place photographed as evidence (Pro 2) --- */
  // Each photo is fingerprinted (SHA-256) on this phone the moment it is taken and sent at once; the server checks the
  // fingerprint again and keeps the file unaltered. The steps a court needs are listed and ticked on the same screen.
  const SPOT_STEPS = [['place', 0], ['photos', 0], ['checked', 0], ['report', 0], ['signedA', 1], ['expertB', 1], ['copied', 1], ['kept', 1], ['listed', 1], ['witness', 1]];
  const POINTS16 = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const compassPt = (deg) => POINTS16[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
  const hasPos = (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng);
  const camName = (ex) => { const make = (ex && ex.make) || '', model = (ex && ex.model) || ''; return model && make && model.toLowerCase().startsWith(make.toLowerCase()) ? model : [make, model].filter(Boolean).join(' '); };
  const distTo = (a, b) => {
    const R = 6371000, rad = Math.PI / 180, f1 = a.lat * rad, f2 = b.lat * rad, dl = (b.lng - a.lng) * rad;
    const h = Math.sin((f2 - f1) / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2;
    const y = Math.sin(dl) * Math.cos(f2), x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
    return { m: 2 * R * Math.asin(Math.min(1, Math.sqrt(h))), deg: ((Math.atan2(y, x) / rad) + 360) % 360 };
  };
  const fmtDist = (m) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2)} km`);
  const fSec = (iso) => (iso ? new Intl.DateTimeFormat(loc(), { timeZone: TZ(), day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(iso)) : '—');
  const isoOf = (x) => (String(x).includes('T') ? String(x) : `${String(x).replace(' ', 'T')}Z`);
  const shaOf = async (blob) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join('');
  /** "21.2394, 81.6513", or a Google Maps / OpenStreetMap link with the coordinates in it. */
  const parseCoords = (s) => {
    const x = String(s || '').trim();
    const m = x.match(/@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/) || x.match(/[?&](?:q|ll|query|destination|mlat)=(-?\d{1,2}\.\d+)(?:,|%2C|&mlon=)\s*(-?\d{1,3}\.\d+)/i)
      || x.match(/^(-?\d{1,2}\.\d{3,})\s*[,\s]\s*(-?\d{1,3}\.\d{3,})$/);
    if (!m) return null;
    const lat = Number(m[1]), lng = Number(m[2]);
    return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng, how: /^https?:/i.test(x) ? 'link' : 'typed' } : null;
  };
  // the report is a PDF with Latin fonts: text in Devanagari goes as a picture drawn here, where the browser shapes it properly
  const hasHindi = (s) => /[ऀ-ॿ]/.test(s || '');
  function textArt(s, widthPt, sizePt) {
    const k = 2, W = Math.round(widthPt * k), size = Math.round(sizePt * k), lh = Math.round(size * 1.4);
    const c = document.createElement('canvas'), g = c.getContext('2d');
    const font = `${size}px "Noto Sans Devanagari", "Nirmala UI", Mangal, "Kohinoor Devanagari", sans-serif`;
    g.font = font;
    const lines = [];
    for (const para of String(s).split('\n')) {
      let line = '';
      for (const w of para.split(/\s+/)) { const next = line ? `${line} ${w}` : w; if (g.measureText(next).width > W && line) { lines.push(line); line = w; } else line = next; }
      lines.push(line);
    }
    c.width = Math.min(W, Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width))) + 6);
    c.height = lines.length * lh + Math.round(size * 0.35);
    g.font = font; g.fillStyle = '#1a1f2e'; g.textBaseline = 'top';
    lines.forEach((l, i) => g.fillText(l, 0, i * lh + 2));
    return c.toDataURL('image/png');
  }

  const spotForm = (s, opt = {}) => `<form class="form" id="f-spot">
      <label>${t('spot.f.title')}<input name="title" required maxlength="200" value="${esc(s ? s.title : '')}" placeholder="${t('spot.f.titlePh')}"></label>
      ${opt.cases ? `<fieldset class="spot-loc det-case"><legend>${t('det.caseQ')}</legend>
        <label class="inline-check"><input type="radio" name="cmode" value="none" checked> ${t('det.c.none')}</label>
        <label class="inline-check"><input type="radio" name="cmode" value="mine" ${opt.cases.length ? '' : 'disabled'}> ${t('det.c.mine')}</label>
        <select name="case_id" hidden>${opt.cases.map((c) => `<option value="${c.id}">${esc(c.case_no)} · ${esc(c.petitioner)} ${t('vs')} ${esc(c.respondent)}</option>`).join('')}</select>
        <label class="inline-check"><input type="radio" name="cmode" value="ref"> ${t('det.c.ref')}</label>
        <input name="ref_no" maxlength="80" placeholder="${t('det.refPh')}" hidden></fieldset>` : ''}
      ${opt.ref ? `<label>${t('det.ref')}<input name="ref_no" maxlength="80" value="${esc(s.ref_no || '')}" placeholder="${t('det.refPh')}"></label>` : ''}
      <label>${t('spot.f.address')}<textarea name="address" rows="2" placeholder="${t('spot.f.addressPh')}">${esc(s ? s.address || '' : '')}</textarea></label>
      <fieldset class="spot-loc"><legend>${t('spot.f.where')}</legend>
        <p class="small" id="loc-show"></p>
        <button type="button" class="btn sm" id="loc-here">${icon('pin')}<span>${t('spot.f.here')}</span></button>
        <div class="loc-row"><input id="loc-text" placeholder="${t('spot.f.coordPh')}" autocomplete="off" inputmode="text"><button type="button" class="btn sm ghost" id="loc-use">${t('spot.f.use')}</button></div>
        <small class="muted">${t('spot.f.whereHint')}</small>
      </fieldset>
      <label>${t('spot.f.purpose')}<textarea name="purpose" rows="2" placeholder="${t('spot.f.purposePh')}">${esc(s ? s.purpose || '' : '')}</textarea></label>
      <label>${t('spot.f.present')}<input name="present" maxlength="1000" value="${esc(s ? s.present || '' : '')}" placeholder="${t('spot.f.presentPh')}"></label>
      <div class="row-end">${s ? `<button type="button" class="btn ghost" data-close>${t('a.cancel')}</button>` : ''}<button class="btn primary">${icon(s ? 'check' : 'camera')}${t(s ? 'a.save' : 'spot.f.start')}</button></div>
    </form>`;
  function wireSpotForm(f, s, save) {
    const where = { lat: s ? s.lat : null, lng: s ? s.lng : null, acc: s ? s.acc : null, how: s ? s.how : null };
    const show = () => {
      $('#loc-show', f).innerHTML = Number.isFinite(where.lat)
        ? `${icon('pin')}<b>${where.lat.toFixed(6)}, ${where.lng.toFixed(6)}</b>${Number.isFinite(where.acc) ? ` (±${Math.round(where.acc)} m)` : ''} · ${t(`spot.how.${where.how || 'typed'}`)} · ${mapLink(where)}`
        : `<span class="muted">${t('spot.f.noLoc')}</span>`;
    };
    show();
    const mode = () => (f.cmode ? f.cmode.value : null);
    if (f.cmode) $$('[name=cmode]', f).forEach((r) => { r.onchange = () => { f.case_id.hidden = mode() !== 'mine'; f.ref_no.hidden = mode() !== 'ref'; }; });
    $('#loc-here', f).onclick = (e) => {
      const b = e.currentTarget;
      if (!navigator.geolocation) { toast(t('scan.noLocation')); return; }
      b.disabled = true; $('span', b).textContent = t('spot.f.locating');
      navigator.geolocation.getCurrentPosition((p) => {
        Object.assign(where, { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, how: 'here' });
        show(); b.disabled = false; $('span', b).textContent = t('spot.f.here');
      }, () => { toast(t('scan.noLocation')); b.disabled = false; $('span', b).textContent = t('spot.f.here'); }, { enableHighAccuracy: true, timeout: 30000, maximumAge: 0 });
    };
    $('#loc-use', f).onclick = () => {
      const x = parseCoords($('#loc-text', f).value);
      if (!x) { toast(t('spot.f.badCoord')); return; }
      Object.assign(where, x, { acc: null }); show();
    };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const b = f.querySelector('.btn.primary');
      b.disabled = true;
      const body = { ...Object.fromEntries(new FormData(f)), lat: where.lat, lng: where.lng, acc: where.acc, how: where.how };
      if (f.cmode) { body.case_id = mode() === 'mine' ? Number(body.case_id) : null; body.ref_no = mode() === 'ref' ? body.ref_no : ''; delete body.cmode; }
      try { await save(body); } catch (x) { toast(x.message); } finally { b.disabled = false; }
    };
  }

  async function renderSpot(caseId, setId) {
    const v = shell('cases', t('spot.title'));
    if (!isPro2()) { v.innerHTML = upgradeHtml2(); return; }
    v.innerHTML = `<div class="loading">${t('loading')}</div>`;
    if (setId) { await renderSpotSet(v, setId, 'case'); return; }
    const [c, r] = await Promise.all([api('GET', `/api/cases/${caseId}`), api('GET', `/api/cases/${caseId}/spots`)]);
    v.innerHTML = `<div class="spot-page">
      <a class="back" href="#/docs/${caseId}">${icon('left')}${t('docs.title')} · ${esc(c.case.case_no)}</a>
      <section class="card spot-intro"><h2>${icon('pin')}${t('spot.title')}</h2><p>${t('spot.intro')}</p>
        <ol class="spot-how">${[1, 2, 3, 4, 5, 6].map((i) => `<li><b>${t(`spot.how${i}`)}</b><small>${t(`spot.how${i}s`)}</small></li>`).join('')}</ol></section>
      <div class="spot-two">
        <section class="card"><h3>${icon('camera')}${t('spot.new')}</h3>${spotForm(null)}</section>
        <section class="card"><h3>${icon('img')}${t('spot.visits')}</h3>
          ${r.sets.length ? `<ul class="spot-sets">${r.sets.map((s) => `<li><a href="#/spot/${caseId}/${s.id}"><b>${esc(s.title)}</b>
            <small>${t('spot.nPhotos', { n: s.photos })} · ${fTime(isoOf(s.created_at))}${s.report_id ? ` · ${t('spot.reportMade')}` : ''}</small></a></li>`).join('')}</ul>`
          : `<p class="muted small">${t('spot.none')}</p>`}</section>
      </div></div>`;
    wireSpotForm($('#f-spot', v), null, async (body) => { const x = await api('POST', `/api/cases/${caseId}/spots`, body); go(`#/spot/${caseId}/${x.id}`); });
  }

  /* Detective: captures with a case, with only a reference, or with none yet (linked to a case later) */
  async function renderDetective(setId, svcId) {
    const v = shell('detective', t('det.title'));
    const svcOnly = setId === 'svc' ? svcId || '' : null;
    if (!isPro2()) {
      v.innerHTML = `<div class="spot-page"><section class="card svc-card" id="svc"></section>${isStaff() ? upgradeHtml2() : ''}</div>`;
      await drawServices($('#svc', v), svcOnly);
      return;
    }
    v.innerHTML = `<div class="loading">${t('loading')}</div>`;
    if (setId && setId !== 'svc') { await renderSpotSet(v, setId, 'detective'); return; }
    const [r, cs, cp] = await Promise.all([api('GET', '/api/spots'), isStaff() ? api('GET', '/api/cases?status=active') : { cases: null },
      isPro() && (isStaff() || isDetective()) ? api('GET', '/api/copies').catch(() => null) : null]);
    const item = (x) => `<li class="${x.mine ? 'mine' : ''}"><a href="#/detective/${x.id}"><b>${esc(x.title)}</b>
      ${x.mine && x.brief ? `<span class="small det-brief">${esc(x.brief)}</span>` : ''}
      <small>${x.case_id ? `${icon('cases')}${esc(x.case_no || '')}` : `${chip(t('det.independent'), 'amber')}${x.ref_no ? ` ${esc(x.ref_no)}` : ''}`} · ${t('spot.nPhotos', { n: x.photos })}
        ${x.due_date ? ` · ${chip(t('det.dueOn', { d: fDate(x.due_date) }), x.due_date < today() && !x.report_id ? 'danger' : 'blue')}` : ''}
        ${x.assignee && !x.mine ? ` · ${icon('user')}${esc(x.assignee)}` : ''} · ${fTime(isoOf(x.created_at))}${x.report_id ? ` · ${t('spot.reportMade')}` : ''}</small></a></li>`;
    const mine = r.sets.filter((x) => x.mine);
    const rest = r.sets.filter((x) => !x.mine);
    const free = rest.filter((x) => !x.case_id), linked = rest.filter((x) => x.case_id);
    const how = `<ol class="spot-how">${[1, 2, 3, 4, 5, 6].map((i) => `<li><b>${t(`spot.how${i}`)}</b><small>${t(`spot.how${i}s`)}</small></li>`).join('')}</ol>`;
    const copyCard = cp && feat('copies') ? `<section class="card cp-det"><header><h3>${icon('draft')}${t('cp.detTitle')}</h3><a class="btn sm primary" href="#/copy">${t('cp.newApp')}</a></header>
        <p class="small muted">${t('cp.detSub')}</p>
        ${cp.requests.length ? `<ul class="draft-list cp-list">${cp.requests.slice(0, 20).map((x) => `<li>${copyPeek(x)}<a href="#/copy/${x.id}"><b>${esc(x.title)}</b>
          <small>${(() => { const st = copyStatus(x); return st.k === 'draft' ? '' : `${chip(esc(st.text), st.cls)} · `; })()}${x.case_id ? `${icon('cases')}${esc(x.case_no || '')}` : x.spot_id ? t('cp.fromSpot') : t('cp.independent')} · ${fTime(isoOf(x.updated_at))}</small></a></li>`).join('')}</ul>` : ''}</section>` : '';
    const formCard = `<section class="card"><h3>${icon('camera')}${t('det.new')}</h3>${spotForm(null, cs.cases ? { cases: cs.cases } : {})}</section>`;
    const listCard = `<div class="det-col">${copyCard}<section class="card"><h3>${icon('img')}${t('det.captures')}</h3>
          ${r.sets.length ? `${mine.length ? `<h4 class="tp-h">${t('det.mine')}</h4><ul class="spot-sets">${mine.map(item).join('')}</ul>` : ''}
            ${free.length ? `<h4 class="tp-h">${t(isDetective() ? 'det.started' : 'det.unlinked')}</h4><ul class="spot-sets">${free.map(item).join('')}</ul>` : ''}
            ${linked.length ? `<h4 class="tp-h">${t('det.withCase')}</h4><ul class="spot-sets">${linked.map(item).join('')}</ul>` : ''}` : `<p class="muted small">${t('det.none')}</p>`}
        </section></div>`;
    // someone outside the chamber comes here for the jobs: those first, the explanation folded away at the end (a client starts none of their own)
    const svcCard = '<section class="card svc-card" id="svc"></section>';
    v.innerHTML = !isStaff()
      ? `<div class="spot-page">${svcCard}<div class="spot-two">${listCard}${isDetective() ? formCard : ''}</div>
        <details class="card spot-intro det-intro det-how"><summary><h3>${icon('search')}${t('det.how')}</h3></summary><p>${t('det.intro')}</p>${how}</details></div>`
      : `<div class="spot-page">
        ${svcCard}
        <details class="card spot-intro det-intro det-how"><summary><h3>${icon('camera')}${t('det.photoTitle')}</h3></summary><p>${t('det.intro')}</p>${how}</details>
        <div class="spot-two">${formCard}${listCard}</div></div>`;
    $$('.cp-eye', v).forEach((b) => { b.onclick = (e) => { e.preventDefault(); b.setAttribute('aria-expanded', String(b.closest('li').classList.toggle('peek-open'))); }; });
    if ($('#f-spot', v)) wireSpotForm($('#f-spot', v), null, async (body) => { const x = await api('POST', '/api/spots', body); go(`#/detective/${x.id}`); });
    await drawServices($('#svc', v), svcOnly);
  }

  /* ------------------------------------------------- outsourced services --- */
  // RTI, registry search, handwriting expert, registration and the rest: given to someone, followed up, paid in Accounts > Outsource
  let SVC = null;
  const svcTypes = async () => (SVC || (SVC = await api('GET', '/api/services/types')));
  const svcL = (o) => (o ? (S.lang === 'hi' && o.hi) || o.en : '');
  const svcType = (id) => (SVC && SVC.types.find((x) => x.id === id)) || { id, en: id, fields: [] };
  const svcStatusChip = (j) => chip(t(`svc.st.${j.status}`), { open: 'blue', in_progress: 'amber', waiting: 'amber', done: 'ok', cancelled: '' }[j.status] || '');
  const svcTypeOptions = (sel) => SVC.groups.map((g) => `<optgroup label="${esc(svcL(g))}">${SVC.types.filter((x) => x.group === g.id)
    .map((x) => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${esc(svcL(x))}</option>`).join('')}</optgroup>`).join('');
  const svcFields = (kind, details = {}) => {
    const ty = svcType(kind);
    return `${ty.note ? `<p class="small muted svc-note">${icon('alert')} ${esc(svcL(ty.note))}</p>` : ''}${ty.fields.map((fl) => fl.type === 'textarea'
      ? `<label>${esc(svcL(fl))}<textarea name="d_${fl.k}" rows="2">${esc(details[fl.k] || '')}</textarea></label>`
      : `<label>${esc(svcL(fl))}<input name="d_${fl.k}" type="${fl.type === 'date' ? 'date' : 'text'}" value="${esc(details[fl.k] || '')}"></label>`).join('')}`;
  };

  async function drawServices(el, openId) {
    await svcTypes();
    const r = await api('GET', '/api/services');
    const staff = isStaff();
    const item = (j) => `<li class="${j.mine ? 'mine' : ''}"><a href="#/outsource/svc/${j.id}" data-svc="${j.id}"><b>${esc(j.title)}</b>
      <small>${esc(svcL(svcType(j.kind)))}</small>
      <small>${svcStatusChip(j)}${j.case_no ? ` · ${icon('cases')}${esc(j.case_no)}` : ''}${j.assignee ? ` · ${icon('user')}${esc(j.assignee)}` : staff ? ` · ${t('svc.unassigned')}` : ''}
        ${j.due_date ? ` · ${chip(t('det.dueOn', { d: fDate(j.due_date) }), j.overdue ? 'danger' : 'blue')}` : ''}${j.ref_no ? ` · ${esc(j.ref_no)}` : ''}</small></a></li>`;
    const live = r.jobs.filter((j) => !['done', 'cancelled'].includes(j.status)), closed = r.jobs.filter((j) => ['done', 'cancelled'].includes(j.status));
    el.innerHTML = `<header class="spot-h"><h3>${icon('search')}${t('svc.title')}</h3>${staff ? `<button type="button" class="btn sm primary" id="svc-new">${t('svc.new')}</button>` : ''}</header>
      <p class="small muted">${t(staff ? 'svc.sub' : 'svc.subVendor')}</p>
      ${r.jobs.length ? `${live.length ? `<ul class="spot-sets svc-list">${live.map(item).join('')}</ul>` : ''}
        ${closed.length ? `<details class="svc-closed"><summary class="small">${t('svc.closed', { n: closed.length })}</summary><ul class="spot-sets svc-list">${closed.map(item).join('')}</ul></details>` : ''}`
        : `<p class="muted small">${t('svc.none')}</p>`}`;
    const again = () => drawServices(el);
    $$('[data-svc]', el).forEach((a) => { a.onclick = (e) => { e.preventDefault(); svcOpen(r.jobs.find((j) => j.id === Number(a.dataset.svc)), r.people, again); }; });
    if ($('#svc-new', el)) $('#svc-new', el).onclick = () => svcForm(null, r.people, again);
    if (openId) { const j = r.jobs.find((x) => x.id === Number(openId)); if (j) svcOpen(j, r.people, again); }
  }

  const svcPersonPick = (people, sel) => `<label>${t('svc.give')}<select name="user_id"><option value="">${t('svc.nobody')}</option>
      ${people.map((p) => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.name)} · ${esc(roleL(p.role))}</option>`).join('')}
      <option value="new">${t('svc.newPerson')}</option></select></label>
    <div class="two svc-newp" hidden><label>${t('f.name')}<input name="p_name"></label><label>${t('f.mobile')}<input name="p_phone" type="tel" inputmode="numeric"></label></div>`;

  async function svcForm(j, people, after) {
    let cases = [];
    try { cases = (await api('GET', '/api/cases?status=active')).cases; } catch { /* none */ }
    const kind0 = j ? j.kind : 'rti';
    const m = modal(j ? t('svc.edit') : t('svc.new'), `<form class="form" id="f-svc">
      ${j ? `<p><b>${esc(svcL(svcType(j.kind)))}</b></p>` : `<label>${t('svc.kind')}<select name="kind">${svcTypeOptions(kind0)}</select></label>`}
      <label>${t('svc.what')}<input name="title" required maxlength="200" value="${esc(j ? j.title : '')}" placeholder="${t('svc.whatPh')}"></label>
      <label>${t('f.case')}<select name="case_id"><option value="">${t('svc.noCase')}</option>${cases.map((c) => `<option value="${c.id}" ${j && j.case_id === c.id ? 'selected' : ''}>${esc(c.case_no)} · ${esc(c.petitioner)} ${t('vs')} ${esc(c.respondent)}</option>`).join('')}</select></label>
      <div id="svc-fields">${svcFields(kind0, j ? j.details : {})}</div>
      ${svcPersonPick(people, j ? j.assigned_to : null)}
      <div class="two"><label>${t('svc.due')}<input type="date" name="due_date" value="${esc(j && j.due_date ? j.due_date : '')}"></label>
        <label>${t('svc.ref')}<input name="ref_no" maxlength="80" value="${esc(j && j.ref_no ? j.ref_no : '')}"></label></div>
      <label>${t('svc.brief')}<textarea name="brief" rows="3">${esc(j && j.brief ? j.brief : '')}</textarea></label>
      <p class="small muted">${t('svc.dueHint')}</p>
      <button class="btn primary block" type="submit">${t('a.save')}</button></form>`, { wide: true });
    const f = $('#f-svc', m.el);
    if (f.kind) f.kind.onchange = () => { $('#svc-fields', f).innerHTML = svcFields(f.kind.value, {}); };
    f.user_id.onchange = () => { $('.svc-newp', f).hidden = f.user_id.value !== 'new'; };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(f), details = {};
      for (const [k, v] of fd.entries()) if (k.startsWith('d_')) details[k.slice(2)] = v;
      const body = { title: fd.get('title'), case_id: fd.get('case_id') || null, details, due_date: fd.get('due_date') || null, ref_no: fd.get('ref_no'), brief: fd.get('brief') };
      if (!j) body.kind = fd.get('kind');
      if (fd.get('user_id') === 'new') { body.name = fd.get('p_name'); body.phone = fd.get('p_phone'); } else body.user_id = Number(fd.get('user_id')) || null;
      try {
        if (j) await api('PUT', `/api/services/${j.id}`, body); else await api('POST', '/api/services', body);
        m.close(); toast(t('svc.saved')); after();
      } catch (x) { toast(x.message); }
    };
  }

  function svcOpen(j, people, after) {
    const ty = svcType(j.kind);
    const rows = ty.fields.filter((fl) => j.details[fl.k]).map((fl) => `<dt>${esc(svcL(fl))}</dt><dd>${esc(fl.type === 'date' ? fDate(j.details[fl.k]) : j.details[fl.k])}</dd>`).join('');
    const m = modal(esc(j.title), `<div class="svc-view">
      <p>${chip(esc(svcL(ty)), 'blue')} ${svcStatusChip(j)}</p>
      ${ty.note ? `<p class="small muted svc-note">${icon('alert')} ${esc(svcL(ty.note))}</p>` : ''}
      <dl class="svc-dl">${j.case_no ? `<dt>${t('f.case')}</dt><dd><a href="#/case/${j.case_id}">${esc(j.case_no)}</a></dd>` : ''}${rows}
        <dt>${t('svc.give')}</dt><dd>${esc(j.assignee || t('svc.nobody'))}</dd>
        ${j.due_date ? `<dt>${t('svc.due')}</dt><dd>${fDate(j.due_date)}</dd>` : ''}
        ${j.brief ? `<dt>${t('svc.brief')}</dt><dd>${esc(j.brief)}</dd>` : ''}
        <dt>${t('svc.by')}</dt><dd>${esc(j.created_by_name || '')}</dd></dl>
      <form class="form" id="f-svc-st">
        <div class="two"><label>${t('svc.status')}<select name="status">${SVC.statuses.map((s) => `<option value="${s}" ${s === j.status ? 'selected' : ''}>${t(`svc.st.${s}`)}</option>`).join('')}</select></label>
          <label>${t('svc.ref')}<input name="ref_no" maxlength="80" value="${esc(j.ref_no || '')}"></label></div>
        <label>${t('svc.result')}<textarea name="result" rows="3" placeholder="${t('svc.resultPh')}">${esc(j.result || '')}</textarea></label>
        <div class="row-end"><button class="btn primary" type="submit">${t('a.save')}</button>
          ${j.edit ? `<button type="button" class="btn ghost" id="svc-ed">${t('a.edit')}</button><button type="button" class="btn ghost danger" id="svc-del">${t('svc.remove')}</button>` : ''}</div>
      </form>${j.edit && S.me.user.billing ? `<p class="small muted">${t('svc.moneyHint')}</p>` : ''}</div>`, { wide: true });
    const f = $('#f-svc-st', m.el);
    f.onsubmit = async (e) => {
      e.preventDefault();
      try { await api('PUT', `/api/services/${j.id}`, { status: f.status.value, ref_no: f.ref_no.value, result: f.result.value }); m.close(); toast(t('svc.saved')); after(); } catch (x) { toast(x.message); }
    };
    if ($('#svc-ed', m.el)) $('#svc-ed', m.el).onclick = () => { m.close(); svcForm(j, people, after); };
    if ($('#svc-del', m.el)) $('#svc-del', m.el).onclick = async () => {
      if (!confirm(t('svc.removeQ'))) return;
      try { await api('DELETE', `/api/services/${j.id}`); m.close(); toast(t('svc.removed')); after(); } catch (x) { toast(x.message); }
    };
  }

  async function renderSpotSet(v, setId, from) {
    const st = { r: await api('GET', `/api/spots/${setId}`), pos: null, heading: null, headingAt: 0, headingAcc: null, watch: null, timer: null, queue: [], local: new Map(), cases: null };
    const { r } = st;
    const edit = r.edit;
    const back = from === 'detective' || !r.case ? { href: '#/detective', label: t('det.title') } : { href: `#/spot/${r.case.id}`, label: `${t('spot.title')} · ${esc(r.case.case_no)}` };
    // the person sent to take the photographs reads the brief first, above the camera
    const jobCard = '<div class="card spot-job" id="job" hidden></div>';
    v.innerHTML = `<div class="spot-page">
      <a class="back" href="${back.href}">${icon('left')}${back.label}</a>
      <div class="scan-grid spot-grid">
        ${r.field ? `<div class="spot-side">${jobCard}` : ''}
        <section class="card scan-cam">
          ${edit ? `<div class="spot-live">
            <div><small>${t('spot.lv.time')}</small><b id="lv-time">—</b></div>
            <div><small>${t('spot.lv.pos')}</small><b id="lv-pos">${t('spot.noFix')}</b></div>
            <div><small>${t('spot.lv.dist')}</small><b id="lv-dist">—</b></div>
            <div><small>${t('spot.lv.head')}</small><b id="lv-head">—</b></div></div>
          <div class="cam-take">${camButton('pick-cam', t('cam.take'))}<p class="small muted">${t('cam.howSpot')}</p></div>
          <div class="spot-sensors"><p class="small muted gps" id="gps">${icon('pin')}<span>${t('scan.locating')}</span></p>
            <button type="button" class="btn sm ghost" id="compass-on" hidden>${t('spot.compassOn')}</button></div>
          <ul class="spot-queue" id="queue"></ul>
          <details class="spot-tips"><summary>${t('spot.tipsT')}</summary><ul>${[1, 2, 3, 4, 5, 6, 7].map((i) => `<li>${t(`spot.tip${i}`)}</li>`).join('')}</ul></details>`
          : `<p class="muted">${t('spot.viewOnly')}</p>`}
        </section>${r.field ? '</div>' : ''}
        <section class="spot-side">
          ${r.field ? '' : jobCard}
          <div class="card spot-link" id="link" hidden></div>
          <div class="card spot-place" id="place"></div>
          <div class="card"><header class="spot-h"><h3>${icon('img')}${t('spot.photos')}</h3><small class="muted" id="ph-count"></small></header><ol class="spot-photos" id="photos"></ol></div>
          <div class="card spot-steps" ${r.field ? 'hidden' : ''}><header class="spot-h"><h3>${icon('check')}${t('spot.steps')}</h3><small class="muted" id="steps-n"></small></header>
            <p class="small muted">${t(r.law === 'iea' ? 'spot.stepsIntroIea' : 'spot.stepsIntro')}</p><ol id="steps"></ol></div>
        </section>
      </div></div>`;
    const place = () => ({ lat: st.r.set.lat, lng: st.r.set.lng });

    const drawPlace = () => {
      const s = st.r.set;
      $('#place', v).innerHTML = `<header class="spot-h"><h3>${icon('pin')}${esc(s.title)}</h3>${isPro() && (isStaff() || isDetective()) ? `<a class="btn sm ghost" href="#/copy/spot/${s.id}">${icon('draft')}${t('cp.button')}</a>` : ''}${edit ? `<button type="button" class="btn sm ghost" id="ed-place">${icon('draft')}${t('a.edit')}</button>` : ''}</header>
        <p class="small">${st.r.case ? `${icon('cases')}${st.r.case.id ? `<a href="#/case/${st.r.case.id}">${esc(st.r.case.case_no)}</a>` : `<b>${esc(st.r.case.case_no)}</b>`} · ${esc(st.r.case.petitioner)} ${t('vs')} ${esc(st.r.case.respondent)}`
          : `${chip(t('det.independent'), 'amber')}${s.ref_no ? ` ${t('det.ref')}: <b>${esc(s.ref_no)}</b>` : ''}`}</p>
        ${s.address ? `<p class="small">${esc(s.address)}</p>` : ''}
        <p class="small">${hasPos(s) ? `${icon('pin')}<b>${s.lat.toFixed(6)}, ${s.lng.toFixed(6)}</b>${Number.isFinite(s.acc) ? ` ±${Math.round(s.acc)} m` : ''} · ${t(`spot.how.${s.how || 'typed'}`)} · ${mapLink(s)}`
          : `<span class="warn-txt">${icon('alert')}${t('spot.f.noLoc')}</span>`}</p>
        ${s.purpose ? `<p class="small muted">${esc(s.purpose)}</p>` : ''}${s.present ? `<p class="small muted">${t('spot.presentL')}: ${esc(s.present)}</p>` : ''}`;
      const eb = $('#ed-place', v);
      if (eb) eb.onclick = () => {
        const m = modal(t('spot.editPlace'), spotForm(s, { ref: !s.case_id && !st.r.field }), { wide: true });
        wireSpotForm($('#f-spot', m.el), s, async (body) => { await api('PATCH', `/api/spots/${setId}`, body); m.close(); await reload(); });
      };
    };
    // the job: for the person it is assigned to, the brief; for the lawyer, who has it and the form to (re)assign it
    const drawJob = async () => {
      const el = $('#job', v), s = st.r.set, a = st.r.assignee;
      if (st.r.field) {
        el.hidden = false;
        el.innerHTML = `<header class="spot-h"><h3>${icon('search')}${t('det.yourJob')}</h3>${s.due_date ? chip(t('det.dueOn', { d: fDate(s.due_date) }), 'blue') : ''}</header>
          ${s.brief ? `<p class="det-brief-full">${esc(s.brief)}</p>` : ''}
          <p class="small muted">${t('det.assignedBy', { who: esc(st.r.assigned_by ? st.r.assigned_by.name : '—'), when: s.assigned_at ? fTime(isoOf(s.assigned_at)) : '' })}</p>`;
        return;
      }
      el.hidden = !edit || !isStaff();
      if (el.hidden) return;
      if (!st.people) st.people = (await api('GET', `/api/spots/people?spot=${setId}`)).people;
      // anyone can be given the job, shown by name only: the chamber, the client of the case, people added before, or someone new
      const people = a && !st.people.some((p) => p.id === a.id) ? [...st.people, { id: a.id, name: a.name, group: 'others' }] : st.people;
      const grp = (g) => { const list = people.filter((p) => p.group === g); return list.length ? `<optgroup label="${t(`det.grp${g[0].toUpperCase()}${g.slice(1)}`)}">${list.map((p) => `<option value="${p.id}" ${a && a.id === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</optgroup>` : ''; };
      el.innerHTML = `<header class="spot-h"><h3>${icon('user')}${t('det.assign')}</h3>${a ? chip(esc(a.name), 'blue') : chip(t('det.nobody'), 'slate')}</header>
        <form class="form" id="f-assign">
          <label>${t('det.assignTo')}<select name="user_id"><option value="">${t('det.nobody')}</option>${grp('client')}${grp('chamber')}${grp('others')}
            <option value="new">${t('det.someone')}</option></select></label>
          <div class="det-new" hidden><div class="two"><label>${t('det.newName')}<input name="who_name" maxlength="120" autocomplete="off"></label>
            <label>${t('det.newPhone')}<input name="who_phone" type="tel" inputmode="numeric" placeholder="${t('f.mobilePh')}" autocomplete="off"></label></div>
            <p class="small muted">${t('det.newNote')}</p></div>
          <label>${t('det.brief')}<textarea name="brief" rows="3" maxlength="2000" placeholder="${t('det.briefPh')}">${esc(s.brief || '')}</textarea></label>
          <div class="two"><label>${t('det.due')}<input type="date" name="due_date" value="${s.due_date || ''}"></label>
            <div class="row-end"><button class="btn sm primary">${icon('check')}${t('det.assignBtn')}</button></div></div>
          ${a && st.r.assigned_by ? `<p class="small muted">${t('det.assignedBy', { who: esc(st.r.assigned_by.name), when: s.assigned_at ? fTime(isoOf(s.assigned_at)) : '' })}</p>` : ''}
        </form>`;
      const fa = $('#f-assign', el), fresh = $('.det-new', el);
      fa.user_id.onchange = () => { fresh.hidden = fa.user_id.value !== 'new'; fa.who_name.required = fa.who_phone.required = !fresh.hidden; if (!fresh.hidden) fa.who_name.focus(); };
      fa.onsubmit = async (e) => {
        e.preventDefault();
        const f = e.target;
        const who = f.user_id.value === 'new' ? { name: f.who_name.value, phone: f.who_phone.value, lang: S.lang } : { user_id: f.user_id.value ? Number(f.user_id.value) : null };
        try {
          const res = await api('POST', `/api/spots/${setId}/assign`, { ...who, brief: f.brief.value, due_date: f.due_date.value || null });
          toast(res.assigned_to ? t('det.assigned', { who: res.name }) : t('det.unassigned'));
          st.people = null;
          await reload();
        } catch (x) { toast(x.message); }
      };
    };
    const drawLink = async () => {
      const el = $('#link', v);
      el.hidden = Boolean(st.r.set.case_id) || !edit || st.r.field || !isStaff();
      if (el.hidden) return;
      if (!st.cases) st.cases = (await api('GET', '/api/cases?status=active')).cases;
      el.innerHTML = `<header class="spot-h"><h3>${icon('cases')}${t('det.link')}</h3></header><p class="small muted">${t('det.linkHelp')}</p>
        ${st.cases.length ? `<div class="loc-row"><select id="link-case">${st.cases.map((c) => `<option value="${c.id}">${esc(c.case_no)} · ${esc(c.petitioner)} ${t('vs')} ${esc(c.respondent)}</option>`).join('')}</select>
          <button type="button" class="btn sm primary" id="link-go">${t('det.linkBtn')}</button></div>` : `<p class="small muted">${t('det.noCases')}</p>`}`;
      const go2 = $('#link-go', el);
      if (go2) go2.onclick = async () => {
        go2.disabled = true;
        try {
          const res = await api('POST', `/api/spots/${setId}/link`, { case_id: Number($('#link-case', el).value) });
          const c = st.cases.find((x) => x.id === res.case_id);
          toast(t('det.linkedToast', { c: c ? c.case_no : '', n: res.moved }));
          await reload();
        } catch (x) { toast(x.message); go2.disabled = false; }
      };
    };
    // notes about a photograph: a caption, and as much as needed besides; spoken or typed
    function openNotes(id) {
      const p = st.r.photos.find((x) => x.id === id);
      if (!p) return;
      const m = modal(t('spot.notesT', { n: p.meta.n }), `<form class="form" id="f-notes">
          <label>${t('spot.capL')}<input name="caption" maxlength="300" value="${esc(p.meta.caption || '')}" placeholder="${t('spot.capPh')}"></label>
          <label>${t('spot.notes')}<textarea name="notes" rows="7" maxlength="4000" placeholder="${t('spot.notesPh')}">${esc(p.meta.notes || '')}</textarea></label>
          ${SpeechRec ? `<button type="button" class="btn sm ghost" id="n-mic">${icon('mic')}<span>${t('spot.speak')}</span></button>` : ''}
          ${p.meta.notes_by ? `<p class="small muted">${t('spot.d.notesBy', { who: esc(p.meta.notes_by), when: fSec(p.meta.notes_at) })}</p>` : ''}
          <div class="row-end"><button type="button" class="btn ghost" data-close>${t('spot.later')}</button><button class="btn primary">${icon('check')}${t('spot.notesSave')}</button></div></form>`, { wide: true });
      const f = $('#f-notes', m.el);
      let rec = null;
      const stopRec = () => { if (rec) { try { rec.stop(); } catch { /* stopped */ } rec = null; } };
      $$('[data-close]', m.el.parentElement).forEach((b) => b.addEventListener('click', stopRec));
      const mic = $('#n-mic', f);
      if (mic) mic.onclick = () => {
        if (rec) { stopRec(); mic.classList.remove('on'); $('span', mic).textContent = t('spot.speak'); return; }
        const lang = S.lang === 'hi' ? 'hi' : 'en';
        rec = new SpeechRec();
        rec.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
        rec.continuous = true;
        rec.interimResults = false;
        rec.onresult = (e) => {
          for (let i = e.resultIndex; i < e.results.length; i++) {
            if (e.results[i].isFinal) f.notes.value += spokenText(e.results[i][0].transcript, lang, f.notes.value);
          }
        };
        rec.onend = () => { rec = null; mic.classList.remove('on'); $('span', mic).textContent = t('spot.speak'); };
        try { rec.start(); mic.classList.add('on'); $('span', mic).textContent = t('spot.stop'); } catch { rec = null; }
      };
      f.onsubmit = async (e) => {
        e.preventDefault();
        stopRec();
        try {
          await api('PATCH', `/api/spots/${setId}/photos/${id}`, { caption: f.caption.value, notes: f.notes.value });
          m.close(); toast(t('spot.notesSaved')); await reload();
        } catch (x) { toast(x.message); }
      };
    }
    // everything recorded with a photograph, for anyone to read
    const details = (p) => {
      const m = p.meta, ex = m.exif || {}, rows = [];
      const add = (k, val) => { if (val) rows.push(`<dt>${t(`spot.d.${k}`)}</dt><dd>${val}</dd>`); };
      if (ex.taken) add('shutter', esc(`${ex.taken}${ex.subsec ? `.${ex.subsec}` : ''}${ex.offset ? ` (UTC${ex.offset})` : ''}`));
      add(ex.taken ? 'back' : 'taken', `${fSec(m.at)}${m.tz ? ` · ${esc(m.tz)}` : ''}`);
      add('received', fSec(m.received));
      if (Number.isFinite(m.clock_s)) add('clock', Math.abs(m.clock_s) <= 5 ? t('spot.d.clockOk', { n: Math.max(1, Math.abs(m.clock_s)) }) : t('spot.d.clockOff', { n: m.clock_s }));
      add('gps', hasPos(m) ? [`${m.lat.toFixed(6)}, ${m.lng.toFixed(6)}${Number.isFinite(m.acc) ? ` ±${Math.round(m.acc)} m` : ''}`,
        Number.isFinite(m.alt) ? `${t('spot.d.alt')} ${Math.round(m.alt)} m${Number.isFinite(m.alt_acc) ? ` ±${Math.round(m.alt_acc)} m` : ''}` : null,
        m.fix_at ? `${t('spot.d.fix')} ${fSec(m.fix_at)}` : null].filter(Boolean).join(' · ') : t('spot.noLoc'));
      if (Number.isFinite(m.heading)) add('compass', `${compassPt(m.heading)} ${Math.round(m.heading)}°${Number.isFinite(m.heading_acc) ? ` ±${Math.round(m.heading_acc)}°` : ''}`);
      else if (m.aim && Number.isFinite(m.aim.heading)) add('compass', `${compassPt(m.aim.heading)} ${Math.round(m.aim.heading)}° · ${t('spot.d.aim')}`);
      add('phone', [m.device, m.screen, m.lang, m.net, m.app].filter(Boolean).map(esc).join(' · '));
      if (m.file) add('file', [m.file.name ? esc(m.file.name) : null, m.file.time ? fSec(m.file.time) : null, size(p.size)].filter(Boolean).join(' · '));
      add('camera', [camName(ex), ex.lens, ex.settings].filter(Boolean).map(esc).join(' · '));
      if (ex.gps) add('camGps', `${ex.gps.lat.toFixed(6)}, ${ex.gps.lng.toFixed(6)}`);
      if (ex.all && ex.all.length) add('exif', t('spot.d.exifN', { n: ex.all.length }));
      add('sha256', `<span class="mono">${p.sha256}</span>`);
      add('sha1', m.sha1 ? `<span class="mono">${m.sha1}</span>` : '');
      add('md5', m.md5 ? `<span class="mono">${m.md5}</span>` : '');
      return `<details class="ph-details"><summary>${t('spot.d.title')}</summary><dl>${rows.join('')}</dl></details>`;
    };
    const photoLi = (p) => {
      const m = p.meta, ok = m.device_sha && m.device_sha === p.sha256;
      const d = hasPos(m) && hasPos(place()) ? distTo(place(), m) : null;
      const facing = Number.isFinite(m.heading) ? m.heading : m.aim && Number.isFinite(m.aim.heading) ? m.aim.heading : null;
      return `<li data-id="${p.id}" class="${m.left_out ? 'out' : ''}">
        <a class="ph" href="/api/documents/${p.id}" target="_blank" rel="noopener"><img loading="lazy" alt="${esc(t('spot.photoN', { n: m.n }))}" src="${st.local.get(p.id) || `/api/documents/${p.id}`}"></a>
        <div class="ph-body">
          <div class="ph-top"><b>${t('spot.photoN', { n: m.n })}</b>${m.left_out ? chip(t('spot.leftOut'), 'slate') : ok ? chip(t('spot.checked'), 'ok') : chip(t('spot.noCheck'), 'warn')}</div>
          ${m.caption ? `<p class="ph-cap">${esc(m.caption)}</p>` : ''}${m.notes ? `<p class="ph-notes">${esc(m.notes)}</p>` : ''}
          ${edit ? `<button type="button" class="btn sm ghost ph-notes-btn" data-notes>${icon('draft')}${t(m.caption || m.notes ? 'spot.editNotes' : 'spot.addNotes')}</button>` : ''}
          <small>${icon('clock')}${fSec(m.at)}</small>
          <small>${icon('pin')}${hasPos(m) ? `${mapLink(m)}${Number.isFinite(m.acc) ? ` ±${Math.round(m.acc)} m` : ''}${d ? ` · ${t('spot.fromPlace', { d: fmtDist(d.m), dir: compassPt(d.deg) })}` : ''}` : t('spot.noLoc')}${facing !== null ? ` · ${t('spot.facing', { d: Math.round(facing), dir: compassPt(facing) })}` : ''}</small>
          ${d && d.m > 500 ? `<small class="warn-txt">${icon('alert')}${t('spot.far', { d: fmtDist(d.m) })}</small>` : ''}
          <small class="mono" title="${p.sha256}">SHA-256 ${p.sha256.slice(0, 20)}…${p.sha256.slice(-8)}</small>
          ${edit && !st.r.report ? `<label class="inline-check small"><input type="checkbox" data-out ${m.left_out ? 'checked' : ''}> ${t('spot.leaveOut')}</label>` : ''}
          ${details(p)}
        </div></li>`;
    };
    const drawPhotos = () => {
      const ph = st.r.photos;
      $('#ph-count', v).textContent = String(ph.length);
      $('#photos', v).innerHTML = ph.length ? ph.map(photoLi).join('') : `<li class="muted small">${t('spot.noPhotos')}</li>`;
      $$('#photos li[data-id]', v).forEach((li) => {
        const id = Number(li.dataset.id);
        const nb = $('[data-notes]', li), out = $('[data-out]', li);
        if (nb) nb.onclick = () => openNotes(id);
        if (out) out.onchange = async () => { try { await api('PATCH', `/api/spots/${setId}/photos/${id}`, { left_out: out.checked }); await reload(); } catch (x) { toast(x.message); } };
      });
    };
    const stepsState = () => {
      const s = st.r.set, ph = st.r.photos.filter((p) => !p.meta.left_out), ch = s.checks || {};
      const auto = { place: hasPos(s), photos: ph.length > 0, checked: ph.length > 0 && ph.every((p) => p.meta.device_sha === p.sha256), report: Boolean(st.r.report) };
      return SPOT_STEPS.map(([k, manual]) => ({ k, manual, done: manual ? Boolean(ch[k]) : auto[k] }));
    };
    const drawSteps = () => {
      const list = stepsState(), rep = st.r.report;
      $('#steps-n', v).textContent = t('spot.stepsN', { n: list.filter((x) => x.done).length, of: list.length });
      const act = (k) => {
        if (k === 'place' && edit) return `<button type="button" class="btn sm ghost" data-act="place">${icon('pin')}${t('spot.setPlace')}</button>`;
        if (k === 'report') {
          return `${edit ? `<button type="button" class="btn sm ${rep ? 'ghost' : 'primary'}" data-act="report" ${st.r.photos.some((p) => !p.meta.left_out) ? '' : 'disabled'}>${icon('doc')}${t(rep ? 'spot.remake' : 'spot.make')}</button>` : ''}
            ${rep ? `<a class="btn sm" href="/api/documents/${rep.id}" target="_blank" rel="noopener">${icon('eye')}${t('spot.openReport')}</a>${isStaff() && st.r.set.case_id ? `<button type="button" class="btn sm" data-mail="${rep.id}" data-case="${st.r.set.case_id}">${icon('mail')}${t('mail.send')}</button>` : ''}<small class="mono">SHA-256 ${rep.sha256}</small>` : ''}
            ${rep && rep.independent && st.r.set.case_id ? `<small class="warn-txt">${t('det.remake')}</small>` : ''}`;
        }
        if ((k === 'signedA' || k === 'expertB') && rep) return `<a class="btn sm ghost" href="/api/documents/${rep.id}" target="_blank" rel="noopener">${icon('eye')}${t('spot.openCert')}</a>`;
        if (k === 'copied' && st.r.photos.length) return `<a class="btn sm" href="/api/spots/${setId}/originals.zip">${icon('download')}${t('spot.zip')}</a>`;
        if ((k === 'listed' || k === 'witness') && !st.r.set.case_id) return `<small class="muted">${t('det.needCase')}</small>`;
        if (k === 'listed' && edit) return `<button type="button" class="btn sm ghost" data-act="list">${icon('draft')}${t('docs.listDraft')}</button>`;
        if (k === 'witness' && edit && st.r.photos.length) return `<button type="button" class="btn sm ghost" data-act="affidavit">${icon('draft')}${t('spot.affidavit')}</button>`;
        return '';
      };
      $('#steps', v).innerHTML = list.map(({ k, manual, done }) => `<li class="${done ? 'done' : ''}">
        ${manual && edit ? `<label class="tick"><input type="checkbox" data-check="${k}" ${done ? 'checked' : ''}><span></span></label>` : `<span class="tick auto">${done ? icon('check') : ''}</span>`}
        <div><b>${t(`spot.s.${k}`)}</b><small>${t(`spot.s.${k}.h`)}</small><div class="step-act">${act(k)}</div></div></li>`).join('');
      $$('[data-check]', v).forEach((cb) => { cb.onchange = async () => { try { await api('PATCH', `/api/spots/${setId}`, { checks: { [cb.dataset.check]: cb.checked } }); await reload(); } catch (x) { toast(x.message); } }; });
      $$('[data-act]', v).forEach((b) => { b.onclick = () => stepAction(b.dataset.act, b); });
    };
    const reload = async (quiet) => { st.r = await api('GET', `/api/spots/${setId}`); if (!quiet) drawPhotos(); drawPlace(); drawSteps(); drawLink(); drawJob(); };
    async function stepAction(a, b) {
      const s = st.r.set, ph = st.r.photos.filter((p) => !p.meta.left_out);
      if (a === 'place') { $('#ed-place', v).click(); return; }
      if (a === 'list') { startDraft({ template: 'list_of_documents', provision: 'o-7-r-14', caseId: s.case_id }); return; }
      if (a === 'affidavit') {
        const times = ph.map((p) => p.meta.at).filter(Boolean).sort();
        const hm = (iso) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ(), hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
        const devs = [...new Set(ph.map((p) => camName(p.meta.exif) || p.meta.device || '').filter(Boolean))].join('; ');
        const rep = st.r.report;
        startDraft({ template: 'photo_affidavit', provision: 'bsa:s-63', caseId: s.case_id, values: {
          subject: { en: s.title, hi: s.title }, place_addr: { en: s.address || s.title, hi: s.address || s.title },
          date: times[0] ? localDate(new Date(times[0])) : '',
          time_from: times[0] ? hm(times[0]) : '', time_to: times.length ? hm(times[times.length - 1]) : '',
          count: String(ph.length), device: { en: devs, hi: devs },
          report: rep ? { en: `the spot evidence report (document ${rep.seq} of the case index, SHA-256 ${rep.sha256})`, hi: `स्थल साक्ष्य रिपोर्ट (प्रकरण सूची का दस्तावेज़ ${rep.seq}, SHA-256 ${rep.sha256})` } : '',
          hashes: ph.map((p) => `(${p.meta.n}) ${p.sha256}`).join('; '),
          present: { en: s.present || '', hi: s.present || '' },
        } });
        return;
      }
      if (a === 'report') {
        const art = {};
        const add = (k, txt, w, size) => { if (hasHindi(txt)) art[k] = textArt(txt, w, size); };
        add('title', s.title, 360, 9.5); add('address', s.address, 360, 9.5); add('purpose', s.purpose, 360, 9.5); add('present', s.present, 360, 9.5);
        for (const p of ph) { add(`c${p.id}`, p.meta.caption, 510, 10); add(`n${p.id}`, p.meta.notes, 510, 9); }
        b.disabled = true;
        try {
          const res = await api('POST', `/api/spots/${setId}/report`, { art });
          toast(t('spot.reportDone', { n: res.pages }));
          await reload();
        } catch (x) { toast(x.message); b.disabled = false; }
      }
    }
    drawPlace(); drawPhotos(); drawSteps(); drawLink(); drawJob();
    if (!edit) return;

    /* the location and the compass, shown live; the photo itself comes from the phone's camera */
    const gps = $('#gps span', v), qEl = $('#queue', v);
    const onOri = (e) => {
      let h = null;
      if (typeof e.webkitCompassHeading === 'number' && !Number.isNaN(e.webkitCompassHeading)) h = e.webkitCompassHeading;
      else if (e.absolute && typeof e.alpha === 'number') h = (360 - e.alpha) % 360;
      if (h !== null) { st.heading = h; st.headingAt = Date.now(); st.headingAcc = typeof e.webkitCompassAccuracy === 'number' && e.webkitCompassAccuracy >= 0 ? e.webkitCompassAccuracy : null; }
    };
    const stopAll = () => {
      clearInterval(st.timer);
      if (st.watch !== null && navigator.geolocation) navigator.geolocation.clearWatch(st.watch);
      window.removeEventListener('deviceorientationabsolute', onOri);
      window.removeEventListener('deviceorientation', onOri);
    };
    S.cleanup.push(stopAll);
    window.addEventListener('deviceorientationabsolute', onOri);
    window.addEventListener('deviceorientation', onOri);
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      const cb = $('#compass-on', v);
      cb.hidden = false;
      cb.onclick = async () => { try { if (await DeviceOrientationEvent.requestPermission() === 'granted') cb.hidden = true; } catch { /* refused */ } };
    }
    if (navigator.geolocation) {
      st.watch = navigator.geolocation.watchPosition((p) => {
        const c = p.coords;
        st.pos = { lat: c.latitude, lng: c.longitude, acc: c.accuracy, alt: c.altitude, altAcc: c.altitudeAccuracy, speed: c.speed, gh: c.heading, fix: p.timestamp, t: Date.now() };
        gps.innerHTML = `${t('scan.here')} ${st.pos.lat.toFixed(6)}, ${st.pos.lng.toFixed(6)} (±${Math.round(st.pos.acc)} m)`;
        tick();
      }, () => { st.pos = null; gps.textContent = t('spot.noLocation'); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
    } else gps.textContent = t('spot.noLocation');
    // what will be recorded with the next photo, shown at once and every second
    const tick = () => {
      $('#lv-time', v).textContent = new Intl.DateTimeFormat('en-GB', { timeZone: TZ(), hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date());
      const pos = $('#lv-pos', v);
      pos.textContent = st.pos ? `±${Math.round(st.pos.acc)} m` : t('spot.noFix');
      pos.classList.toggle('weak', !st.pos || st.pos.acc > 30);
      const d = st.pos && hasPos(place()) ? distTo(place(), st.pos) : null;
      $('#lv-dist', v).textContent = d ? `${fmtDist(d.m)} ${compassPt(d.deg)}` : '—';
      $('#lv-head', v).textContent = st.heading !== null && Date.now() - st.headingAt < 5000 ? `${compassPt(st.heading)} ${Math.round(st.heading)}°` : '—';
    };
    tick();
    st.timer = setInterval(tick, 1000);

    // what is recorded with a photo, at this instant
    const now = () => {
      const tnow = Date.now();
      const q = st.pos;
      const p = q ? { lat: q.lat, lng: q.lng, acc: q.acc, alt: q.alt, alt_acc: q.altAcc, gps_speed: q.speed, gps_heading: q.gh,
        fix_at: Number.isFinite(q.fix) ? new Date(q.fix).toISOString() : null, pos_age: Math.round((tnow - q.t) / 1000) } : {};
      const fresh = st.heading !== null && tnow - st.headingAt < 5000;
      return { ...p, heading: fresh ? Math.round(st.heading) : null, heading_acc: fresh ? st.headingAcc : null, device: deviceInfo(), ua: navigator.userAgent,
        screen: `${screen.width}x${screen.height}@${Math.round((window.devicePixelRatio || 1) * 10) / 10}`, lang: navigator.language,
        net: (navigator.connection && navigator.connection.effectiveType) || null, tz: (Intl.DateTimeFormat().resolvedOptions().timeZone || '').replace('Asia/Calcutta', 'Asia/Kolkata'),
        tz_offset: -new Date(tnow).getTimezoneOffset(), app: APP_VERSION, at: new Date(tnow).toISOString() };
    };
    const drawQueue = () => {
      qEl.innerHTML = st.queue.map((q, i) => `<li class="${q.state}"><img alt="" src="${q.url}"><span>${t(`spot.q.${q.state}`)}${q.sha ? `<small class="mono">SHA-256 ${q.sha.slice(0, 16)}…</small>` : ''}${q.err ? `<small>${esc(q.err)}</small>` : ''}</span>
        ${q.state === 'failed' ? `<button type="button" class="btn sm" data-retry="${i}">${t('spot.retry')}</button>` : ''}</li>`).join('');
      $$('[data-retry]', qEl).forEach((b) => { b.onclick = () => send(st.queue[Number(b.dataset.retry)]); });
    };
    async function send(q) {
      q.state = 'sending'; q.err = ''; drawQueue();
      const fd = new FormData();
      fd.append('photo', q.blob, q.name);
      fd.append('meta', JSON.stringify({ ...q.meta, sha: q.sha, sent_at: new Date().toISOString() }));
      try {
        const res = await api('POST', `/api/spots/${setId}/photos`, fd, true);
        st.local.set(res.id, q.url);
        st.queue = st.queue.filter((x) => x !== q);
        drawQueue();
        toast(res.duplicate ? t('spot.dup') : t('spot.sent', { n: res.n, t: fSec(res.received) }));
        await reload();
        if (!res.duplicate && $('#modal-root').hidden) openNotes(res.id);       // notes about it, while still on the spot
      } catch (x) { q.state = 'failed'; q.err = x.message; drawQueue(); }
    }
    async function addPhoto(blob, meta, name) {
      const q = { blob, meta, name, url: URL.createObjectURL(blob), state: 'hashing' };
      st.queue.push(q); drawQueue();
      try { q.sha = await shaOf(blob); } catch { q.state = 'failed'; q.err = t('spot.noHash'); drawQueue(); return; }
      await send(q);
    }
    // the photo comes from the phone's own camera, taken just now, and is hashed exactly as the camera made it
    const pc = $('#pick-cam', v);
    if (pc) pc.closest('label').addEventListener('click', () => {
      const tnow = Date.now(), q = st.pos, fresh = st.heading !== null && tnow - st.headingAt < 5000;
      st.aim = { at: new Date(tnow).toISOString(), ...(q ? { lat: q.lat, lng: q.lng, acc: q.acc } : {}), heading: fresh ? Math.round(st.heading) : null, heading_acc: fresh ? st.headingAcc : null };
    });
    if (pc) pc.onchange = (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      if (!freshPhoto(f)) { toast(t('cam.notFresh')); return; }
      const aim = st.aim && Date.now() - Date.parse(st.aim.at) < 10 * 60_000 ? st.aim : null;
      addPhoto(f, { ...now(), aim, model: UAH && UAH.model ? UAH.model : null, os: UAH && UAH.platform ? `${UAH.platform} ${UAH.platformVersion || ''}`.trim() : null,
        how: 'phone', file_name: f.name || null, file_type: f.type || null, file_size: f.size,
        file_time: f.lastModified ? new Date(f.lastModified).toISOString() : null }, f.name || 'photo.jpg');
    };
  }

  async function renderScan(caseId) {
    const v = shell('cases', t('scan.title'));
    if (!isPro2()) { v.innerHTML = upgradeHtml2(); return; }
    if (!isStaff()) { go(`#/docs/${caseId}`); return; }
    const c = (await api('GET', `/api/cases/${caseId}`)).case;
    const st = { pages: [], mode: store.get('ld-scan-mode') || 'doc', auto: store.get('ld-scan-edges') !== '0', pos: null, watch: null };
    v.innerHTML = `<div class="scan">
      <a class="back" href="#/docs/${caseId}">${icon('left')}${t('docs.title')} · ${esc(c.case_no)}</a>
      <div class="scan-grid">
        <section class="card scan-cam">
          <div class="cam-take">${icon('camera')}<p>${t('cam.howScan')}</p>${camButton('pick-cam', t('cam.takePage'))}</div>
          <div class="cam-bar">
            <div class="seg" role="tablist" id="mode">${['doc', 'bw', 'colour'].map((m) => `<button type="button" data-mode="${m}" class="${st.mode === m ? 'on' : ''}">${t(`scan.m.${m}`)}</button>`).join('')}</div>
          </div>
          <label class="inline-check auto-edges"><input type="checkbox" id="auto-edges" ${st.auto ? 'checked' : ''}> ${t('scan.autoEdges')}</label>
          <p class="small muted gps" id="gps">${icon('pin')}<span>${t('scan.locating')}</span></p>
        </section>
        <section class="card scan-side">
          <header><h3>${icon('doc')}${t('scan.pages')}</h3><small class="muted" id="pg-count">0</small></header>
          <ol class="thumbs" id="thumbs"><li class="muted small empty-th">${t('scan.noPages')}</li></ol>
          <p class="small muted" id="edge-note"></p>
          <form class="form" id="scan-form">
            <label>${t('scan.docTitle')}<input name="title" required maxlength="200" placeholder="${t('scan.titlePh')}"></label>
            <div class="two"><label>${t('docs.c.folder')}<select name="folder">${FOLDER_KEYS.map((f) => `<option value="${f}" ${f === 'evidence' ? 'selected' : ''}>${t(`fold.${f}`)}</option>`).join('')}</select></label>
              <label>${t('docs.c.date')}<input type="date" name="doc_date"></label></div>
            <label>${t('scan.lang')}<select name="lang"><option value="eng+hin">English + हिंदी</option><option value="eng">English</option><option value="hin">हिंदी</option></select></label>
            <label class="inline-check"><input type="checkbox" name="shared" value="1"> ${t('case.shareClient')}</label>
            <button class="btn primary block" id="make" disabled>${icon('doc')}${t('scan.make')}</button>
            <p class="small muted" id="make-status"></p>
          </form>
          <p class="small muted">${t('scan.note')}</p>
        </section>
      </div></div>`;
    const thumbs = $('#thumbs', v), make = $('#make', v);
    const gps = $('#gps span', v);
    const stopAll = () => { if (st.watch !== null && navigator.geolocation) navigator.geolocation.clearWatch(st.watch); };
    S.cleanup.push(stopAll);
    // where the photos are being taken (asked once; nothing is recorded if refused)
    if (navigator.geolocation) {
      st.watch = navigator.geolocation.watchPosition((p) => {
        st.pos = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy };
        gps.innerHTML = `${t('scan.here')} ${st.pos.lat.toFixed(5)}, ${st.pos.lng.toFixed(5)} (±${Math.round(st.pos.acc)} m)`;
      }, () => { st.pos = null; gps.textContent = t('scan.noLocation'); }, { enableHighAccuracy: true, maximumAge: 30000, timeout: 20000 });
    } else gps.textContent = t('scan.noLocation');
    const draw = () => {
      $('#pg-count', v).textContent = String(st.pages.length);
      make.disabled = !st.pages.length;
      thumbs.innerHTML = st.pages.length ? '' : `<li class="muted small empty-th">${t('scan.noPages')}</li>`;
      st.pages.forEach((p, i) => {
        const li = document.createElement('li');
        li.className = 'thumb';
        li.innerHTML = `<span class="pn">${i + 1}</span><div class="tb">
          <button type="button" class="icon-btn" data-a="left" aria-label="${t('docs.up')}">◀</button>
          <button type="button" class="icon-btn" data-a="rot" aria-label="${t('scan.rotate')}">⟳</button>
          <button type="button" class="icon-btn" data-a="edges" aria-label="${t('scan.edges')}" title="${t('scan.edges')}">⌗</button>
          <button type="button" class="icon-btn" data-a="del" aria-label="${t('scan.remove')}">✕</button></div>
          <small>${p.lat !== undefined ? icon('pin') : ''}${new Intl.DateTimeFormat(loc(), { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(p.at))}</small>`;
        li.prepend(p.canvas);
        li.onclick = (e) => {
          const a = e.target.closest('[data-a]');
          if (!a) return;
          if (a.dataset.a === 'del') st.pages.splice(i, 1);
          if (a.dataset.a === 'rot') { p.canvas = rotated(p.canvas); p.rot = (p.rot || 0) + 1; }
          if (a.dataset.a === 'edges') {
            edgeEditor(p, (raw, corners) => { p.corners = corners; p.canvas = processRaw(raw, corners, p.mode, p.rot); draw(); });
            return;
          }
          if (a.dataset.a === 'left' && i > 0) [st.pages[i - 1], st.pages[i]] = [st.pages[i], st.pages[i - 1]];
          draw();
        };
        thumbs.appendChild(li);
      });
    };
    const note = $('#edge-note', v);
    // a new page: the photo is kept (to adjust later), the page cut out of it when its edges are found
    const addPage = (raw, at, pos) => {
      const corners = st.auto ? detectPage(raw, raw.width, raw.height) : null;
      note.textContent = st.auto && !corners ? t('scan.noEdges') : '';
      const canvas = processRaw(raw, corners, st.mode);
      st.pages.push({ canvas, rawUrl: raw.toDataURL('image/jpeg', 0.85), corners, mode: st.mode, rot: 0, at, ...(pos ? { lat: pos.lat, lng: pos.lng, acc: pos.acc } : {}) });
      draw();
      thumbs.lastElementChild && thumbs.lastElementChild.scrollIntoView({ block: 'nearest', inline: 'end' });
    };
    // a page from the phone's camera, taken just now; its edges are found and it is straightened
    const pc = $('#pick-cam', v);
    if (pc) pc.onchange = async (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      if (!freshPhoto(f)) { toast(t('cam.notFresh')); return; }
      try {
        const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
        addPage(rawCanvas(bmp, bmp.width, bmp.height), new Date().toISOString(), st.pos);
      } catch { toast(t('scan.badImage')); }
    };
    $('#auto-edges', v).onchange = (e) => { st.auto = e.target.checked; store.set('ld-scan-edges', st.auto ? '1' : '0'); };
    $$('#mode [data-mode]', v).forEach((b) => { b.onclick = () => { st.mode = b.dataset.mode; store.set('ld-scan-mode', st.mode); $$('#mode [data-mode]', v).forEach((x) => x.classList.toggle('on', x === b)); }; });
    $('#scan-form', v).onsubmit = async (e) => {
      e.preventDefault();
      if (!st.pages.length) return;
      make.disabled = true;
      const status = $('#make-status', v);
      status.textContent = t('scan.uploading');
      const fd = new FormData(e.target);
      if (!fd.get('shared')) fd.set('shared', '0');
      for (const [i, p] of st.pages.entries()) {
        const blob = await new Promise((ok) => p.canvas.toBlob(ok, 'image/jpeg', 0.85));
        fd.append('pages', blob, `page-${i + 1}.jpg`);
      }
      fd.set('meta', JSON.stringify({ device: deviceInfo(), pages: st.pages.map(({ at, lat, lng, acc }) => ({ at, lat, lng, acc })) }));
      try {
        const res = await api('POST', `/api/cases/${caseId}/scans`, fd, true);
        stopAll();
        status.textContent = t('scan.working', { n: st.pages.length });
        for (let k = 0; k < 120; k++) {
          await new Promise((ok) => setTimeout(ok, 2500));
          const s2 = await api('GET', `/api/documents/${res.id}/status`);
          if (s2.status === 'ready') { toast(t('scan.done', { n: res.seq })); go(`#/docs/${caseId}`); return; }
          if (s2.status === 'failed') { toast(t('scan.failed')); go(`#/docs/${caseId}`); return; }
          if (!location.hash.startsWith(`#/scan/${caseId}`)) return;
        }
        go(`#/docs/${caseId}`);
      } catch (x) { toast(x.message); make.disabled = false; status.textContent = ''; }
    };
  }

  /* ---------------------------------------------------------------- narrator --- */
  // Speak the facts instead of typing them: the words go where the cursor was (a question on the left, or the
  // document itself), then the advocate corrects them. "Listen" reads the draft back for proof-reading.
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  const SPOKEN = {
    en: [[/\s*\b(full stop|period)\b\s*/gi, '. '], [/\s*\bcomma\b\s*/gi, ', '], [/\s*\bquestion mark\b\s*/gi, '? '], [/\s*\bsemicolon\b\s*/gi, '; '],
      [/\s*\bcolon\b\s*/gi, ': '], [/\s*\bopen bracket\b\s*/gi, ' ('], [/\s*\bclose bracket\b\s*/gi, ') '], [/\s*\b(hyphen|dash)\b\s*/gi, '-'],
      [/\s*\bslash\b\s*/gi, '/'], [/\s*\bnew paragraph\b\s*/gi, '\n\n'], [/\s*\bnew line\b\s*/gi, '\n']],
    hi: [[/\s*(पूर्ण विराम|पूर्णविराम)\s*/g, '। '], [/\s*(अल्प विराम|अल्पविराम)\s*/g, ', '], [/\s*(प्रश्नचिह्न|प्रश्न चिह्न|प्रश्न चिन्ह)\s*/g, '? '],
      [/\s*(नया अनुच्छेद|नया पैराग्राफ)\s*/g, '\n\n'], [/\s*(नई पंक्ति|नई लाइन)\s*/g, '\n'], [/\s*(full stop)\s*/gi, '। '], [/\s*(comma)\s*/gi, ', ']],
  };
  /** What was said, as text: spoken punctuation turned into marks, sentences capitalised, joined to what is already there. */
  function spokenText(said, lang, before) {
    let s = ` ${String(said).trim()} `;
    for (const [re, mark] of SPOKEN[lang === 'hi' ? 'hi' : 'en']) s = s.replace(re, mark);
    s = s.replace(/ +([.,;:?।)])/g, '$1').replace(/^ +/, '').replace(/ +\n/g, '\n').replace(/\n +/g, '\n').replace(/ {2,}/g, ' ').replace(/ +$/, '');   // the next phrase brings its own space
    if (lang !== 'hi') {
      s = s.replace(/([.?]\s+|\n)([a-z])/g, (m, a, b) => a + b.toUpperCase());
      if (!before || /[.?!]\s*$|\n\s*$|^\s*$/.test(before)) s = s.charAt(0).toUpperCase() + s.slice(1);
    }
    if (before && !/\s$/.test(before) && !/^[\s.,;:?।)]/.test(s)) s = ` ${s}`;
    return s;
  }

  function narrator(root, st, paper) {
    const btn = $('#ed-narrate', root), listenBtn = $('#ed-listen', root), panel = $('#narr', root);
    if (!btn) return;
    const live = $('#narr-live', panel), where = $('#narr-target', panel), langSel = $('#narr-lang', panel), engSel = $('#narr-engine', panel);
    langSel.value = st.lang === 'hi' ? 'hi-IN' : 'en-IN';
    engSel.value = store.get('ld-narr-engine') || (SpeechRec ? 'browser' : 'private');
    let target = null, range = null, rec = null, priv = null, active = false;
    const label = (el) => {
      if (!el) return t('narr.intoDoc');
      if (el === paper) return t('narr.intoDoc');
      const l = el.closest('label');
      return l ? l.childNodes[0].textContent.trim() : t('narr.intoField');
    };
    const setTarget = (el) => { target = el; where.textContent = t('narr.into', { where: label(el) }); };
    // remember where the cursor was: a question on the left, or a place in the document
    if (st.narrOff) st.narrOff();                  // the editor was drawn again (language switch): drop the old listeners
    const box = $('.editor', root);
    box.addEventListener('focusin', (e) => {
      const el = e.target;
      if (el.matches && el.matches('#ed-side textarea, #ed-side input[type=text]')) setTarget(el);
      else if (el === paper) setTarget(paper);
    });
    const onSel = () => {
      const sel = window.getSelection();
      if (sel.rangeCount && paper.contains(sel.anchorNode)) { range = sel.getRangeAt(0).cloneRange(); setTarget(paper); }
    };
    document.addEventListener('selectionchange', onSel);
    const firstFacts = () => $('#ed-side .ed-facts textarea', root) || $('#ed-side .ed-facts input[type=text]', root) || paper;

    const insert = (said) => {
      const el = target && document.body.contains(target) ? target : firstFacts();
      if (target !== el) setTarget(el);
      const lang = langSel.value.startsWith('hi') ? 'hi' : 'en';
      const tl = window.Translit;
      const was = tl ? tl.on : false;
      if (tl) tl.on = false;                       // narration is already in the right script
      try {
        if (el === paper) {
          paper.focus();
          const sel = window.getSelection();
          if (range && paper.contains(range.startContainer)) { sel.removeAllRanges(); sel.addRange(range); }
          const r0 = sel.rangeCount ? sel.getRangeAt(0) : null;
          const before = r0 && r0.startContainer.nodeType === 3 ? r0.startContainer.textContent.slice(0, r0.startOffset) : '';
          for (const part of spokenText(said, lang, before).split(/(\n\n|\n)/)) {
            if (part === '\n\n') document.execCommand('insertParagraph');
            else if (part === '\n') document.execCommand('insertLineBreak');
            else if (part) document.execCommand('insertText', false, part);
          }
          if (sel.rangeCount) range = sel.getRangeAt(0).cloneRange();
        } else {
          el.focus();
          const before = el.value.slice(0, el.selectionStart);
          const text = spokenText(said, lang, before).replace(/\n\n/g, el.tagName === 'INPUT' ? ' ' : '\n\n').replace(/\n/g, el.tagName === 'INPUT' ? ' ' : '\n');
          if (!document.execCommand('insertText', false, text)) {          // a browser without execCommand on inputs
            const a = el.selectionStart;
            el.setRangeText(text, a, el.selectionEnd, 'end');
            el.dispatchEvent(new Event('input', { bubbles: true }));
          }
        }
      } finally { if (tl) tl.on = was; }
    };

    const stop = () => {
      active = false;
      if (rec) { try { rec.stop(); } catch { /* already stopped */ } }
      if (priv) {
        const p = priv;
        priv = null;
        try { if (p.ws.readyState === 1) p.ws.send(JSON.stringify({ eof: 1 })); } catch { /* closed */ }
        setTimeout(() => { try { p.ws.close(); } catch { /* closed */ } }, 1500);
        p.stream.getTracks().forEach((tr) => tr.stop());
        p.ctx.close().catch(() => {});
      }
      panel.hidden = true;
      btn.classList.remove('on');
      btn.setAttribute('aria-pressed', 'false');
    };
    const shown = () => {
      active = true;
      panel.hidden = false;
      if (!target) setTarget(firstFacts());
      btn.classList.add('on');
      btn.setAttribute('aria-pressed', 'true');
    };
    // the private engine: the microphone is streamed to our own server and recognised there (Vosk)
    const startPrivate = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.AudioWorkletNode) { toast(t('narr.unsupported')); return; }
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } }); } catch { toast(t('narr.denied')); return; }
      const ctx = new AudioContext({ sampleRate: 16000 });
      try { await ctx.audioWorklet.addModule('/pcm-worklet.js?v=28'); } catch { stream.getTracks().forEach((tr) => tr.stop()); toast(t('narr.unsupported')); return; }
      const source = ctx.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(ctx, 'pcm-chunks');
      const mute = ctx.createGain();
      mute.gain.value = 0;
      node.connect(mute).connect(ctx.destination);
      const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/asr/`);
      ws.binaryType = 'arraybuffer';
      priv = { stream, ctx, ws };
      ws.onopen = () => ws.send(JSON.stringify({ lang: langSel.value.startsWith('hi') ? 'hi' : 'en' }));
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.ready) { source.connect(node); live.textContent = t('narr.listening'); }
        else if (m.partial !== undefined) live.textContent = m.partial || t('narr.listening');
        else if (m.text) insert(m.text);
        else if (m.error) { toast(t(m.error === 'busy' ? 'narr.busy' : 'narr.privateDown')); stop(); }
      };
      ws.onerror = () => { if (active) { toast(t('narr.privateDown')); stop(); } };
      ws.onclose = () => { if (active && priv && priv.ws === ws) stop(); };
      node.port.onmessage = (e) => { if (ws.readyState === 1) ws.send(e.data); };
      live.textContent = t('narr.connecting');
      shown();
    };
    const start = () => {
      if (engSel.value === 'private') { startPrivate(); return; }
      if (!SpeechRec) { toast(t('narr.unsupported')); return; }
      rec = new SpeechRec();
      rec.lang = langSel.value;
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (e) => {
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) insert(r[0].transcript); else interim += r[0].transcript;
        }
        live.textContent = interim || t('narr.listening');
      };
      rec.onerror = (e) => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { toast(t('narr.denied')); stop(); }
        else if (e.error === 'network') { toast(t('narr.network')); stop(); }
      };
      rec.onend = () => { if (active) { try { rec.start(); } catch { /* restarting */ } } };   // Chrome stops after a pause
      try { rec.start(); } catch { toast(t('narr.unsupported')); return; }
      live.textContent = t('narr.listening');
      shown();
    };
    btn.onclick = () => (active ? stop() : start());
    $('#narr-stop', panel).onclick = stop;
    langSel.onchange = () => { if (active) { stop(); start(); } };
    engSel.onchange = () => { store.set('ld-narr-engine', engSel.value); $('#narr-help', panel).textContent = t(engSel.value === 'private' ? 'narr.helpPrivate' : 'narr.help'); if (active) { stop(); start(); } };
    $('#narr-help', panel).textContent = t(engSel.value === 'private' ? 'narr.helpPrivate' : 'narr.help');

    // read the draft aloud, paragraph by paragraph
    let speaking = false;
    const quiet = () => { speaking = false; window.speechSynthesis && window.speechSynthesis.cancel(); listenBtn.classList.remove('on'); };
    listenBtn.onclick = () => {
      if (!window.speechSynthesis) { toast(t('narr.noVoice')); return; }
      if (speaking) { quiet(); return; }
      const parts = [...paper.querySelectorAll('p, td')].map((p) => p.innerText.trim()).filter(Boolean);
      const voices = window.speechSynthesis.getVoices();
      const want = st.lang === 'hi' ? 'hi' : 'en-IN';
      const voice = voices.find((x) => x.lang.replace('_', '-').startsWith(want)) || voices.find((x) => x.lang.startsWith(want.slice(0, 2)));
      speaking = true;
      listenBtn.classList.add('on');
      parts.forEach((txt, i) => {
        const u = new SpeechSynthesisUtterance(txt);
        u.lang = st.lang === 'hi' ? 'hi-IN' : 'en-IN';
        if (voice) u.voice = voice;
        u.rate = 0.95;
        if (i === parts.length - 1) u.onend = quiet;
        window.speechSynthesis.speak(u);
      });
    };
    st.narrOff = () => { stop(); quiet(); document.removeEventListener('selectionchange', onSel); st.narrOff = null; };
    S.cleanup.push(() => st.narrOff && st.narrOff());
  }

  /* -------------------------------------------------------------- the editor --- */
  const VAR_LABELS = {
    en: { next_date: 'next date', next_purpose: 'purpose of the hearing', heading: 'court', place: 'place', pet: 'petitioner', resp: 'respondent',
      deponent: 'deponent', advocate: 'advocate', enrolment: 'enrolment no.', free_dates_clause: '', property: 'suit property', suit_relief: 'relief claimed' },
    hi: { next_date: 'अगली तिथि', next_purpose: 'सुनवाई का प्रयोजन', heading: 'न्यायालय', place: 'स्थान', pet: 'याचिकाकर्ता', resp: 'प्रत्यर्थी',
      deponent: 'शपथकर्ता', advocate: 'अधिवक्ता', enrolment: 'पंजीयन क्रमांक', free_dates_clause: '', property: 'वादग्रस्त संपत्ति', suit_relief: 'अनुतोष' },
  };
  const condOk = (cond, st) => {
    if (!cond) return true;
    const [k, want] = cond.split('=');
    const f = st.T.fields.find((x) => x.key === k);
    const v = f ? fieldValue(f, st) : st.values[k];
    return want === undefined ? Boolean(v && String(v).trim()) : want.split('|').includes(v);   // 'how=sale|gift'
  };
  function fieldValue(f, st) {
    if (Object.prototype.hasOwnProperty.call(st.values, f.key)) return st.values[f.key];
    let d = f.default;
    if (typeof d === 'string' && d.startsWith('ctx:')) {
      const k = d.slice(4);
      d = k === 'away_reason' ? (st.ctx.away_reason ? st.ctx.away_reason[st.lang] : '') : k === 'provision_title' ? (st.prov ? st.prov.title : '')
        : k === 'provision_no' ? (st.prov ? st.prov.no : '') : k.split('.').reduce((o, p) => (o == null ? o : o[p]), st.ctx) || '';
      if (d && typeof d === 'object') d = pick(d, st.lang);
    } else d = pick(d, st.lang);
    return fillText(d || '', st, false);
  }
  function baseVars(st) {
    const L = st.lang, c = st.ctx, ov = st.values;
    const own = c.labels[L][c.our_side], other = c.labels[L][1 - c.our_side];
    const caveat = st.T.kind === 'caveat', plain = ['petition', 'certificate', 'letter', 'notice', 'list'].includes(st.T.kind);
    const court = String(c.case.court || '');
    const free = c.free_dates.map((d) => d[L]);
    const joinOr = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} ${L === 'hi' ? 'अथवा' : 'or'} ${list[list.length - 1]}` : list[0] || '');
    const p = st.prov;
    const s151 = !p || p.id === 's-151';
    const otherAct = Boolean(p && p.act && p.act !== 'cpc' && p.cite && p.cite.under);
    return {
      applicant: caveat ? (L === 'hi' ? 'कैविएटर' : 'Caveator') : plain ? own : `${own}/${L === 'hi' ? 'आवेदक' : 'Applicant'}`,
      opponent: plain ? other : `${other}/${L === 'hi' ? 'अनावेदक' : 'Non-applicant'}`,
      applicant_short: caveat ? (L === 'hi' ? 'कैविएटर' : 'Caveator') : own, opponent_short: other,
      case_kind: c.labels.kind[L], case_no: c.case.case_no,
      sections_word: /,|\band\b|&|एवं|तथा/.test(String(ov.offences ?? (st.prov ? st.prov.no : ''))) ? 'Sections' : 'Section',
      forum: /board of revenue/i.test(court) ? (L === 'hi' ? 'मंडल' : 'Board') : /tribunal/i.test(court) ? (L === 'hi' ? 'अधिकरण' : 'Tribunal') : /commission/i.test(court) ? (L === 'hi' ? 'आयोग' : 'Commission') : (L === 'hi' ? 'न्यायालय' : 'Court'),
      next_date: ov._next ?? (c.next ? c.next.text[L] : ''), next_purpose: c.next ? c.next.purpose_text[L] : '',
      free_dates_clause: free.length ? (L === 'hi' ? ` (अधिमानतः ${joinOr(free)})` : `, preferably on ${joinOr(free)}`) : '',
      today: c.today[L], place: ov._place ?? c.place[L],
      advocate: ov._advocate ?? c.advocate.name, enrolment: ov._enrolment ?? c.advocate.enrolment,
      provision_cite: p ? (otherAct ? p.cite.under : p.cite.full) : 'Section 151', provision_cite_hi: p ? (otherAct ? p.cite.underHi : p.cite.hi) : 'धारा 151',
      provision_under: otherAct ? p.cite.under : s151 ? 'Section 151 of the Code of Civil Procedure, 1908' : `${p.cite.full} read with Section 151 of the Code of Civil Procedure, 1908`,
      provision_under_hi: otherAct ? p.cite.underHi : s151 ? 'धारा 151 सिविल प्रक्रिया संहिता, 1908' : `${p.cite.hi} सहपठित धारा 151 सिविल प्रक्रिया संहिता, 1908`,
    };
  }
  /** Placeholders: template text, case values and the answers; unknown ones become a red [label] in the document. */
  function fillText(text, st, html = true, depth = 0) {
    const vars = st._vars || baseVars(st);
    const parts = String(text).split(/(\{\{\w+\}\})/);
    return parts.map((part) => {
      const m = /^\{\{(\w+)\}\}$/.exec(part);
      if (!m) return html ? esc(part) : part;
      const k = m[1];
      let v = vars[k];
      if (v === undefined) {
        const f = st.T.fields.find((x) => x.key === k);
        if (f && condOk(f.showIf, st)) {
          const raw = fieldValue(f, st);
          if (f.type === 'select') {
            const o = f.options.find((x) => x.value === raw);
            v = o ? (o.text ? (depth < 3 ? fillText(pick(o.text, st.lang), st, html, depth + 1) : '') : pick(o.label, st.lang)) : '';
            return v || (html ? `<span class="ph">[${esc(pick(f.label, st.lang))}]</span>` : '');
          }
          v = f.type === 'date' ? longDate(raw, st.lang) : raw;
          if (!v) return html ? `<span class="ph">[${esc(pick(f.label, st.lang))}]</span>` : `[${pick(f.label, st.lang)}]`;
          return html ? esc(v) : v;
        }
        // a variable carried by a chosen option (e.g. "Rule 3" for the side that died)
        for (const g of st.T.fields) {
          if (g.type !== 'select') continue;
          const o = g.options.find((x) => x.value === fieldValue(g, st));
          if (o && o.vars && o.vars[k]) return html ? esc(pick(o.vars[k], st.lang)) : pick(o.vars[k], st.lang);
        }
      }
      if (v === undefined || v === null || v === '') {
        if (k === 'free_dates_clause') return '';
        const label = VAR_LABELS[st.lang][k] ?? k.replace(/_/g, ' ');
        return html ? `<span class="ph">[${esc(label)}]</span>` : `[${label}]`;
      }
      return depth < 3 && /\{\{\w+\}\}/.test(v) ? fillText(v, st, html, depth + 1) : (html ? esc(v) : v);
    }).join('');
  }
  const keep = (list, st) => (list || []).filter((p) => typeof p === 'string' || condOk(p.if, st)).map((p) => (typeof p === 'string' ? p : p.text));
  const LETTERS = { en: 'abcdefghijklmnop'.split(''), hi: ['क', 'ख', 'ग', 'घ', 'ङ', 'च', 'छ', 'ज', 'झ', 'ञ', 'ट'] };

  /** The whole document, from the case, the answers and the template. */
  /** A complaint to the police: addressed to the SHO, no cause title, signed by the complainant. */
  function buildLetter(st, f) {
    const L = st.lang, hi = L === 'hi', T = st.T, c = st.ctx, ov = st.values;
    const under = f(pick(T.under, L));
    const body = keep(T.body[L] || T.body.en, st).map(f);
    const prayer = keep(T.prayer[L] || T.prayer.en, st).map(f);
    const who = ov._deponent ?? (c.deponent ? c.deponent[L] : '');
    const name = c.client ? c.client.name : '';
    return `<p class="d-para">${hi ? 'प्रति,' : 'To,'}<br>${hi ? 'थाना प्रभारी महोदय,' : 'The Station House Officer,'}<br>${f('{{police_station}}')}</p>
      <p class="d-para"><b>${hi ? 'विषय' : 'Subject'}:</b> ${hi ? `${under} के अंतर्गत दंडनीय अपराधों के संबंध में शिकायत एवं प्रथम सूचना रिपोर्ट दर्ज किए जाने बाबत।`
        : `Complaint regarding offences punishable under ${under}, and request for registration of an FIR.`}</p>
      <p class="d-para">${hi ? 'महोदय,' : 'Sir / Madam,'}</p>
      <p class="d-para">${hi ? `निवेदन है कि परिवादी ${who ? esc(who) : '<span class="ph">[परिवादी का विवरण]</span>'} निम्नानुसार निवेदन करता/करती है:—`
        : `The complainant, ${who ? esc(who) : '<span class="ph">[complainant\'s description]</span>'}, respectfully submits as under:—`}</p>
      ${body.map((p, i) => `<p class="d-para np"><span class="n">${i + 1}.</span>${p}</p>`).join('')}
      <p class="d-para">${hi ? 'अतः निवेदन है कि ' : 'It is, therefore, requested that you may kindly '}${prayer.join(' ')}</p>
      ${condOk('documents', st) ? `<p class="d-para"><b>${hi ? 'संलग्न' : 'Enclosures'}:</b> ${f('{{documents}}')}</p>` : ''}
      <div class="d-sign"><div>${hi ? 'स्थान' : 'Place'}: ${f('{{place}}')}<br>${hi ? 'दिनांक' : 'Date'}: ${f('{{today}}')}</div>
        <div class="d-right">${hi ? 'परिवादी' : 'Complainant'}<br><br><br>(${esc(name)})${c.client && c.client.phone ? `<br>${hi ? 'मोबाइल' : 'Mobile'}: ${esc(c.client.phone)}` : ''}</div></div>
      ${condOk('copy_sp=yes', st) ? `<p class="d-para">${hi ? `प्रतिलिपि: पुलिस अधीक्षक, ${f('{{place}}')} — सूचनार्थ एवं आवश्यक कार्यवाही हेतु।`
        : `Copy to: The Superintendent of Police, ${f('{{place}}')}, for information and necessary action.`}</p>` : ''}`;
  }

  /** A lawyer's notice to the other side (e.g. under Section 138 NI Act), signed by the advocate. */
  function buildNotice(st, f) {
    const L = st.lang, hi = L === 'hi', T = st.T, c = st.ctx, ov = st.values;
    const under = f(pick(T.under, L)), purpose = f(pick(T.purpose, L));
    const body = keep(T.body[L] || T.body.en, st).map(f);
    const prayer = keep(T.prayer[L] || T.prayer.en, st).map(f);
    const who = ov._deponent ?? (c.deponent ? c.deponent[L] : '');
    const whoHtml = who ? esc(who) : `<span class="ph">[${hi ? 'पक्षकार का विवरण' : 'client\'s description'}]</span>`;
    return `<p class="d-right">${hi ? 'दिनांक' : 'Date'}: ${f('{{today}}')}</p>
      <p class="d-title">${hi ? 'विधिक सूचना पत्र' : 'LEGAL NOTICE'}</p>
      <p class="d-para"><b>${hi ? 'पंजीकृत डाक / स्पीड पोस्ट द्वारा' : 'BY REGISTERED POST A.D. / SPEED POST'}</b></p>
      <p class="d-para">${hi ? 'प्रति,' : 'To,'}<br>${f('{{drawer}}').replace(/\n/g, '<br>')}</p>
      <p class="d-para"><b>${hi ? 'विषय' : 'Subject'}:</b> ${hi ? `${under} के अंतर्गत ${purpose} हेतु सूचना।` : `Notice under ${under} for ${purpose}.`}</p>
      <p class="d-para">${hi ? 'महोदय / महोदया,' : 'Sir / Madam,'}</p>
      <p class="d-para">${hi ? `मेरे पक्षकार ${whoHtml} (जिसे आगे "मेरा पक्षकार" कहा गया है) के निर्देशानुसार एवं उनकी ओर से आपको निम्नानुसार सूचित किया जाता है:—`
        : `Under the instructions of and on behalf of my client, ${whoHtml} (hereinafter "my client"), I hereby serve you with the following notice:—`}</p>
      ${body.map((p, i) => `<p class="d-para np"><span class="n">${i + 1}.</span>${p}</p>`).join('')}
      ${prayer.map((p) => `<p class="d-para">${p}</p>`).join('')}
      <p class="d-para">${hi ? 'इस सूचना पत्र की एक प्रति आगामी कार्यवाही हेतु मेरे कार्यालय में सुरक्षित रखी गई है।' : 'A copy of this notice is retained in my office for further action.'}</p>
      <div class="d-sign"><div></div><div class="d-right"><br><br>(${f('{{advocate}}')})<br>${hi ? 'अधिवक्ता' : 'Advocate'}<br>${hi ? 'पंजीयन क्रमांक' : 'Enrolment No.'} ${f('{{enrolment}}')}${c.advocate.chamber ? `<br>${esc(c.advocate.chamber)}` : ''}</div></div>`;
  }

  function buildDoc(st) {
    st._vars = baseVars(st);
    const L = st.lang, T = st.T, c = st.ctx, ov = st.values;
    const f = (s) => fillText(s, st);
    const hi = L === 'hi';
    const kind = T.kind || 'application';
    if (kind === 'letter') { const html = buildLetter(st, f); st._vars = null; return html; }
    if (kind === 'notice') { const html = buildNotice(st, f); st._vars = null; return html; }
    const head = (ov._heading ?? c.heading[L]).split('\n').filter(Boolean).map((line) => `<p class="d-head">${esc(line)}</p>`).join('');
    const own = c.our_side;
    const plain = kind === 'petition' || kind === 'certificate' || kind === 'list' || kind === 'affidavit';
    const lbl = (i) => (kind === 'caveat' ? (i === own ? (hi ? 'कैविएटर' : 'Caveator') : c.labels[L][i])
      : plain ? c.labels[L][i] : `${c.labels[L][i]}/${i === own ? (hi ? 'आवेदक' : 'Applicant') : (hi ? 'अनावेदक' : 'Non-applicant')}`);
    const pet = ov._pet ?? c.parties.pet[L], resp = ov._resp ?? c.parties.resp[L];
    const cause = (short) => `<table class="d-cause"><tr><td>${esc(short ? c.case.petitioner : pet)}</td><td class="d-lbl">…${esc(lbl(0))}</td></tr>
      <tr><td colspan="2" class="d-vs">${hi ? 'विरुद्ध' : 'Versus'}</td></tr>
      <tr><td>${esc(short ? c.case.respondent : resp)}</td><td class="d-lbl">…${esc(lbl(1))}</td></tr></table>`;
    const noNext = kind === 'caveat' || kind === 'certificate' || kind === 'list';
    const caseLine = `<p class="d-case"><span>${hi ? 'प्रकरण क्रमांक' : 'Case No.'}: ${esc(c.case.case_no)}</span>${noNext ? '' : `<span>${hi ? 'आगामी तिथि' : 'Next date'}: ${f('{{next_date}}')}</span>`}</p>`;
    const under = f(pick(T.under, L)), purpose = f(pick(T.purpose, L));
    const word = pick(T.titleWord, L);
    const title = kind === 'caveat' ? `<p class="d-title">${hi ? 'कैविएट' : 'CAVEAT UNDER'} ${under.toUpperCase()}</p>`
      : kind === 'certificate' ? `<p class="d-title">${hi ? `प्रमाण पत्र अंतर्गत ${under}` : `CERTIFICATE UNDER ${under.toUpperCase()}`}</p>`
        : kind === 'petition' ? (hi ? `<p class="d-title">${word || 'याचिका'} अंतर्गत ${under}</p><p class="d-subtitle">(${purpose} हेतु)</p>`
          : `<p class="d-title">${word || 'PETITION'} UNDER ${under.toUpperCase()} FOR ${purpose.toUpperCase()}</p>`)
          : hi ? `<p class="d-title">आवेदन पत्र अंतर्गत ${under}</p><p class="d-subtitle">(${purpose} हेतु)</p>`
            : `<p class="d-title">APPLICATION UNDER ${under.toUpperCase()} FOR ${purpose.toUpperCase()}</p>`;
    const body = keep(T.body[L] || T.body.en, st).map(f);
    const n = body.length;
    const numbered = body.map((p, i) => `<p class="d-para np"><span class="n">${i + 1}.</span>${p}</p>`).join('');
    if (kind === 'certificate') {
      const who = f('{{certifier}}');
      st._vars = null;
      return `${head}${caseLine}${cause(false)}${title}
        <p class="d-para">${hi ? `मैं, ${who}, प्रमाणित करता/करती हूँ कि:—` : `I, ${who}, do hereby certify as under:—`}</p>
        ${numbered}
        <div class="d-sign"><div>${hi ? 'स्थान' : 'Place'}: ${f('{{place}}')}<br>${hi ? 'दिनांक' : 'Date'}: ${f('{{today}}')}</div>
        <div class="d-right"><br><br>(${who})<br>${hi ? 'हस्ताक्षर' : 'Signature'}</div></div>`;
    }
    const forum = f('{{forum}}');
    const prayer = [...keep(T.prayer[L] || T.prayer.en, st).map(f),
      hi ? `अन्य कोई अनुतोष, जो माननीय ${forum} प्रकरण के तथ्यों एवं परिस्थितियों में उचित समझे, ${f('{{applicant_short}}')} को प्रदान किया जावे।`
        : `pass any other order which this Hon'ble ${forum} deems just and proper in the facts and circumstances of the case.`];
    const docWord = T.docWord ? pick(T.docWord, L) : kind === 'petition' ? (hi ? 'याचिका' : 'petition') : kind === 'caveat' ? (hi ? 'कैविएट' : 'caveat') : (hi ? 'आवेदन पत्र' : 'application');
    const deponentFull = ov._deponent ?? (c.deponent ? c.deponent[L] : '');
    const depName = c.deponent ? c.deponent.name : '';
    const sign = `<div class="d-sign"><div>${hi ? 'स्थान' : 'Place'}: ${f('{{place}}')}<br>${hi ? 'दिनांक' : 'Date'}: ${f('{{today}}')}</div>
      <div class="d-right">${f('{{applicant}}')}<br>${hi ? 'द्वारा अधिवक्ता' : 'Through counsel'}<br><br><br>(${f('{{advocate}}')})<br>${hi ? 'अधिवक्ता' : 'Advocate'}<br>${hi ? 'पंजीयन क्रमांक' : 'Enrolment No.'} ${f('{{enrolment}}')}${c.advocate.chamber ? `<br>${esc(c.advocate.chamber)}` : ''}</div></div>`;
    if (kind === 'affidavit') {          // an affidavit on its own (e.g. of the person who took photographs)
      const dep = deponentFull ? esc(deponentFull) : `<span class="ph">[${hi ? 'शपथकर्ता का विवरण' : 'deponent\'s description'}]</span>`;
      st._vars = null;
      return `${head}${caseLine}${cause(false)}
        <p class="d-title">${hi ? 'शपथ पत्र' : 'AFFIDAVIT'}</p><p class="d-subtitle">(${purpose})</p>
        <p class="d-para">${hi ? `मैं, ${dep}, शपथपूर्वक निम्नानुसार कथन करता/करती हूँ:—` : `I, ${dep}, do hereby solemnly affirm and state as under:—`}</p>
        ${numbered}
        <p class="d-right d-gap">${hi ? 'शपथकर्ता' : 'DEPONENT'}</p>
        <p class="d-sub">${hi ? 'सत्यापन' : 'VERIFICATION'}</p>
        <p class="d-para">${hi ? `मैं, उपरोक्त शपथकर्ता, सत्यापित करता/करती हूँ कि इस शपथ पत्र की कंडिका 1 से ${n} की बातें मेरी जानकारी में सत्य एवं सही हैं, इसका कोई भाग असत्य नहीं है तथा कुछ भी छिपाया नहीं गया है। आज दिनांक ${f('{{today}}')} को ${f('{{place}}')} में सत्यापित।`
          : `I, the deponent above-named, do hereby verify that the contents of paragraphs 1 to ${n} of this affidavit are true and correct to my knowledge, that no part of it is false and that nothing material has been concealed. Verified at ${f('{{place}}')} on ${f('{{today}}')}.`}</p>
        <p class="d-right">${hi ? 'शपथकर्ता' : 'DEPONENT'}</p>`;
    }
    if (kind === 'list') {
      const ff = T.fields.find((x) => x.key === 'folder');
      const want = ff ? fieldValue(ff, st) : 'all';
      const docs = (c.documents || []).filter((d) => want === 'all' || d.folder === want);
      const rows = docs.map((d, i) => `<tr><td>${i + 1}</td><td>${esc(d.title)}${d.exhibit ? ` (${esc(d.exhibit)})` : ''}</td><td>${d.doc_date ? esc(longDate(d.doc_date, L)) : '—'}</td>
        <td>${d.source === 'scan' ? (hi ? 'प्रति (स्कैन)' : 'Copy (scanned)') : (hi ? 'प्रति' : 'Copy')}</td><td>${d.pages || '—'}</td></tr>`).join('');
      st._vars = null;
      return `${head}${caseLine}${cause(false)}
        <p class="d-title">${hi ? 'दस्तावेज़ों की सूची' : 'LIST OF DOCUMENTS'}</p>
        <p class="d-subtitle">(${hi ? `${f('{{applicant_short}}')} की ओर से ${under} के अंतर्गत प्रस्तुत` : `filed on behalf of the ${f('{{applicant_short}}')} under ${under}`})</p>
        <table class="d-list"><thead><tr><th>${hi ? 'क्र.' : 'S. No.'}</th><th>${hi ? 'दस्तावेज़ का विवरण' : 'Description of the document'}</th><th>${hi ? 'दिनांक' : 'Date'}</th>
          <th>${hi ? 'मूल / प्रति' : 'Original / copy'}</th><th>${hi ? 'पृष्ठ' : 'Pages'}</th></tr></thead>
        <tbody>${rows || `<tr><td colspan="5"><span class="ph">[${hi ? 'दस्तावेज़ सूची में अभी कोई दस्तावेज़ नहीं' : 'no documents in the case\'s document index yet'}]</span></td></tr>`}</tbody></table>
        ${sign}`;
    }
    const verify = hi
      ? `<p class="d-sub">सत्यापन</p><p class="d-para">मैं, ${depName ? esc(depName) : '<span class="ph">[शपथकर्ता]</span>'}, ${f('{{applicant_short}}')}, सत्यापित करता/करती हूँ कि इस ${docWord} की कंडिका 1 से ${n} में वर्णित तथ्य मेरी जानकारी एवं विश्वास में सत्य हैं तथा कोई तथ्य छिपाया नहीं गया है। आज दिनांक ${f('{{today}}')} को ${f('{{place}}')} में सत्यापित।</p><p class="d-right">${f('{{applicant_short}}')}</p>`
      : `<p class="d-sub">VERIFICATION</p><p class="d-para">I, ${depName ? esc(depName) : '<span class="ph">[deponent]</span>'}, the ${f('{{applicant_short}}')} above-named, do hereby verify that the contents of paragraphs 1 to ${n} of this ${docWord} are true to my knowledge and belief, and that nothing material has been concealed. Verified at ${f('{{place}}')} on ${f('{{today}}')}.</p><p class="d-right">${f('{{applicant_short}}')}</p>`;
    const affidavit = !T.affidavit ? '' : `<div class="d-break"></div>${head}${caseLine}${cause(true)}
      <p class="d-title">${hi ? 'शपथ पत्र' : 'AFFIDAVIT'}</p>
      <p class="d-para">${hi ? `मैं, ${deponentFull ? esc(deponentFull) : '<span class="ph">[शपथकर्ता का विवरण]</span>'}, शपथपूर्वक निम्नानुसार कथन करता/करती हूँ:—`
        : `I, ${deponentFull ? esc(deponentFull) : '<span class="ph">[deponent\'s description]</span>'}, do hereby solemnly affirm and state as under:—`}</p>
      ${(hi ? [`यह कि मैं उपरोक्त प्रकरण में ${f('{{applicant_short}}')} हूँ तथा प्रकरण के तथ्यों से भली-भाँति परिचित हूँ।`,
        `यह कि संलग्न ${docWord} मेरे निर्देशानुसार मेरे अधिवक्ता द्वारा तैयार किया गया है, जिसे मुझे पढ़कर सुनाया एवं समझाया गया है; उसकी कंडिका 1 से ${n} में वर्णित तथ्य मेरी जानकारी में सत्य हैं।`,
        `यह कि ${docWord} की बातें संक्षिप्तता हेतु यहाँ दोहराई नहीं जा रही हैं तथा उन्हें इस शपथ पत्र का भाग माना जावे।`]
        : [`That I am the ${f('{{applicant_short}}')} in the above matter and am well acquainted with its facts; I am competent to swear this affidavit.`,
          `That the accompanying ${docWord} has been drafted by my counsel on my instructions. Its contents have been read over and explained to me in a language I understand, and the facts stated in paragraphs 1 to ${n} of it are true to my knowledge.`,
          `That the contents of the ${docWord} are not repeated here for the sake of brevity and may be read as part of this affidavit.`])
        .map((p, i) => `<p class="d-para np"><span class="n">${i + 1}.</span>${p}</p>`).join('')}
      <p class="d-right d-gap">${hi ? 'शपथकर्ता' : 'DEPONENT'}</p>
      <p class="d-sub">${hi ? 'सत्यापन' : 'VERIFICATION'}</p>
      <p class="d-para">${hi ? `मैं, उपरोक्त शपथकर्ता, सत्यापित करता/करती हूँ कि इस शपथ पत्र की कंडिका 1 से 3 की बातें मेरी जानकारी में सत्य एवं सही हैं, इसमें कुछ भी असत्य नहीं है तथा कोई तथ्य छिपाया नहीं गया है। आज दिनांक ${f('{{today}}')} को ${f('{{place}}')} में सत्यापित।`
        : `I, the deponent above-named, do hereby verify that the contents of paragraphs 1 to 3 of this affidavit are true and correct to my knowledge, that no part of it is false and that nothing material has been concealed. Verified at ${f('{{place}}')} on ${f('{{today}}')}.`}</p>
      <p class="d-right">${hi ? 'शपथकर्ता' : 'DEPONENT'}</p>`;
    st._vars = null;
    return `${head}${caseLine}${cause(false)}${title}
      <p class="d-para">${hi ? `माननीय महोदय,<br>${f('{{applicant}}')} की ओर से सादर निवेदन है कि:—` : `The ${f('{{applicant}}')} above-named most respectfully submits as under:—`}</p>
      ${numbered}
      <p class="d-sub">${hi ? 'प्रार्थना' : 'PRAYER'}</p>
      <p class="d-para">${hi ? `अतः माननीय ${forum} से विनम्र प्रार्थना है कि:—` : `It is, therefore, most respectfully prayed that this Hon'ble ${forum} may be pleased to:—`}</p>
      ${prayer.map((p, i) => `<p class="d-para np"><span class="n">(${LETTERS[L][i] || i + 1})</span>${p}</p>`).join('')}
      ${sign}${verify}${affidavit}`;
  }

  /** Allow only the markup the editor produces when a saved, hand-edited text is loaded. */
  function cleanHtml(html) {
    const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
    const OK = new Set(['P', 'DIV', 'SPAN', 'B', 'STRONG', 'I', 'EM', 'U', 'BR', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'SMALL', 'OL', 'UL', 'LI']);
    const walk = (node) => {
      for (const ch of [...node.childNodes]) {
        if (ch.nodeType === 3) continue;
        if (ch.nodeType !== 1 || !OK.has(ch.tagName)) { if (ch.nodeType === 1) { walk(ch); ch.replaceWith(...ch.childNodes); } else ch.remove(); continue; }
        for (const a of [...ch.attributes]) {
          const keepIt = (a.name === 'class' && /^[\w -]*$/.test(a.value)) || (a.name === 'colspan' && /^\d$/.test(a.value));
          if (!keepIt) ch.removeAttribute(a.name);
        }
        walk(ch);
      }
    };
    walk(doc.body.firstChild);
    return doc.body.firstChild.innerHTML;
  }

  /* ----------------------------------------- certified copy application (प्रमाणित प्रतिलिपि) --- */
  // #/copy, #/copy/<id>, #/copy/case/<caseId>, #/copy/spot/<spotId>. The application itself is always in Hindi with the
  // English column names, the way it is filed in Chhattisgarh's courts and revenue offices.
  const CP_DATE_LABELS = ['निर्णय तिथि/आदेश अभिलिखित दिनांक/नस्तीबद्ध दिनांक (Decision Date)', 'निर्णय तिथि (Decision Date)', 'निर्णय तिथि (Decision Date) / पेशी तिथि', 'पेशी तिथि (Hearing Date)', 'आदेश तिथि (Order Date)'];
  const dmy = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
  // revenue offices: the time limits for copies under s. 256 of the CG Land Revenue Code and the Lok Sewa Guarantee Act (the chamber's wording)
  const CP_REV_NOTE = 'नोट: छत्तीसगढ़ भू-राजस्व संहिता, 1959 की धारा 256 एवं छत्तीसगढ़ लोक सेवा गारंटी अधिनियम के विहित प्रावधानों के अंतर्गत कृपया वांछित प्रमाणित प्रतिलिपि साधारण श्रेणी में 7 से 15 दिवस अथवा तत्काल श्रेणी में 3 कार्य दिवसों के भीतर प्रदान करने का कष्ट करें; समयावधि व्यतीत होने पर अधिनियम के तहत वैधानिक अपील प्रस्तुत की जाएगी।';
  function copySheet(d, role = 'office') {
    const rows = d.rows.length ? d.rows : [{}];
    const cell = (x) => esc(x || '').replace(/\n/g, '<br>');
    // a case number or date never breaks across lines: too long for its column, it is written turned on its side,
    // as people do by hand on these forms (the narrow two-per-page columns hold fewer characters)
    // Column widths: two to a sheet, the case number and date are written turned (narrow columns); one to a sheet they
    // lie flat. The four text columns share the rest by how much each holds, never below a width their headings fit in.
    const two = d.per_page === 2;
    const lenOf = (k) => Math.max(...rows.map((r) => String(r[k] || '').length), 0);
    const numPct = two ? [7, 10] : [Math.min(16, Math.max(9, lenOf('case_no') * 0.75)), Math.min(11, Math.max(7, lenOf('date') * 0.75))];
    const textKeys = ['court', 'parties', 'wanted', 'purpose'];
    const weight = textKeys.map((k) => Math.pow(Math.max(lenOf(k), 12), 0.7));
    const rest = 100 - numPct[0] - numPct[1], floor = two ? 15 : 10;
    let pct = weight.map((w) => (w / weight.reduce((a, b) => a + b, 0)) * rest);
    const short = pct.filter((x) => x < floor).length;
    if (short) { const extra = pct.reduce((s, x) => s + Math.max(0, floor - x), 0); const big = pct.filter((x) => x >= floor).reduce((a, b) => a + b, 0);
      pct = pct.map((x) => (x < floor ? floor : x - (extra * x) / big)); }
    const cols = `<colgroup>${[...numPct, ...pct].map((x) => `<col style="width:${x.toFixed(1)}%">`).join('')}</colgroup>`;
    const fits = two ? { case_no: 0, date: 0 } : { case_no: 30, date: 16 };
    const num = (x, k) => (x && String(x).trim().length > fits[k] && !/\s/.test(String(x).trim())
      ? `<td class="cp-num rot"><span>${esc(x)}</span></td>` : `<td class="cp-num">${cell(x)}</td>`);
    const receipt = role === 'receipt';
    const box = (label, value = '') => `<td><b>${label}</b>${value ? `<span>${value}</span>` : ''}</td>`;
    return `<div class="cp-sheet ${d.per_page === 2 ? 'half' : ''} ${receipt ? 'receipt' : ''}">
      ${d.per_page === 2 ? `<div class="cp-copy">${receipt ? 'आवेदक प्रति – पावती (Applicant\'s copy – Receipt)' : 'कार्यालय प्रति (Office copy)'}</div>` : ''}
      ${d.urgent ? '<div class="cp-urgent">URGENT /अतिशीघ्र आवश्यकता</div>' : ''}
      <div class="cp-title">प्रमाणित प्रतिलिपि आवेदनपत्र</div>
      <div class="cp-to">${d.lines.filter((x) => x).map((x) => `<div>${esc(x)}</div>`).join('')}</div>
      <div class="cp-subj">प्रमाणित प्रतिलिपि प्राप्त करने बाबत।</div>
      <div class="cp-req">महोदय, निवेदन है कि मुझे निम्नलिखित प्रकरण की प्रमाणित प्रतिलिपि की ${d.urgent ? 'अतिशीघ्र आवश्यकता' : 'आवश्यकता'} है, जिसका विवरण निम्नानुसार है:</div>
      <table class="cp-t">${cols}<thead><tr>${['प्रकरण क्रमांक (Case No.)', d.date_label, 'न्यायालय', 'आवेदक/पक्षकारों के नाम (Names of the Parties)',
        'चाही गई प्रतिलिपि का विवरण', 'अभिप्राय (Purpose)'].map((h) => `<th><span>${esc(h)}</span></th>`).join('')}</tr></thead>
        <tbody>${rows.map((r) => `<tr>${num(r.case_no, 'case_no')}${num(r.date, 'date')}<td>${cell(r.court)}</td><td>${cell(r.parties)}</td><td>${cell(r.wanted)}</td><td>${cell(r.purpose)}</td></tr>`).join('')}
</tbody></table>
      ${d.rev_note ? `<div class="cp-revnote">* ${CP_REV_NOTE}</div>` : ''}
      ${receipt ? `<div class="cp-rcpt-by">आवेदक : ${esc(d.applicant || '')}${d.mobile ? ` · मोबाइल नं. ${esc(d.mobile)}` : ''}</div><div class="cp-foot">${d.ticket !== false ? `<div class="cp-stamp cp-note">रेवेन्यू टिकट मूल आवेदन (कार्यालय प्रति) पर संलग्न है।
          यह पावती प्रति है।<small>(Revenue ticket affixed on the submitted application. This is the receipt copy.)</small></div>` : ''}<table class="cp-ft cp-rcpt"><tr>${box('प्राप्ति दिनांक (Received on)')}<td class="cp-sign"><b>प्राप्तकर्ता के हस्ताक्षर एवं मुहर (Signature &amp; seal)</b></td></tr></table></div>
        `
      : `<div class="cp-foot">${d.ticket !== false ? '<div class="cp-stamp">रेवेन्यू टिकट <small>(Revenue Ticket)</small></div>' : ''}
        <table class="cp-ft"><tr><td><b>स्थान/दिनांक</b><span>${esc(d.place)}${d.place && d.date ? ', ' : ''}${esc(d.date)}</span></td>
          <td><b>मोबाइल नं.</b><span>${esc(d.mobile)}</span></td>
          <td class="cp-sign"><b>हस्ताक्षर (Signature)</b>${d.applicant ? `<small>(${esc(d.applicant)})</small>` : ''}</td></tr></table></div>`}
    </div>`;
  }

  /* ---- when a revenue office does not give the copy in time: the first appeal under the Lok Sewa Guarantee Act ---- */
  // the deadline from the submission date: ordinary 15 days (the upper limit in the note), urgent 3 working days (Sundays skipped)
  function copyDue(d) {
    if (!d.submitted_on) return null;
    const x = new Date(`${d.submitted_on}T00:00:00Z`);
    if (d.category === 'urgent') { let n = 0; while (n < 3) { x.setUTCDate(x.getUTCDate() + 1); if (x.getUTCDay() !== 0) n++; } }
    else x.setUTCDate(x.getUTCDate() + 15);
    return x.toISOString().slice(0, 10);
  }
  // where an application stands: draft, submitted (with its last day), late, appeal filed, received
  function copyStatus(x) {
    if (x.received_on) return { k: 'received', cls: 'ok', text: t('cp.st.received', { d: dmy(x.received_on) }) };
    if (x.appeal_on) return { k: 'appeal', cls: 'blue', text: t('cp.st.appeal', { d: dmy(x.appeal_on) }) };
    const due = copyDue(x);
    if (!due) return { k: 'draft', cls: '', text: t('cp.st.draft') };
    if (due < today()) return { k: 'late', cls: 'danger', text: t('cp.st.late', { d: dmy(due) }) };
    return { k: 'submitted', cls: 'amber', text: t('cp.st.submitted', { d: dmy(due) }) };
  }
  // a quick look at an application from the list: the eye button opens it, a second click closes it
  function copyPeek(x) {
    const p = x.peek || {};
    const st = copyStatus(x);
    const row = (label, v) => (v ? `<div><dt>${label}</dt><dd>${esc(v)}</dd></div>` : '');
    return `<button type="button" class="icon-btn cp-eye" aria-label="${t('cp.peek')}" title="${t('cp.peek')}">${icon('eye')}</button>
      <dl class="cp-peek">${row(t('cp.office'), p.office)}${row('प्रकरण क्रमांक', p.case_no)}${row('निर्णय तिथि', p.date)}
        ${row('पक्षकार', p.parties)}${row('चाही गई प्रतिलिपि', p.wanted)}${row('अभिप्राय', p.purpose)}
        <div><dt>${t('cp.peekSt')}</dt><dd>${esc(st.text)}${p.urgent ? ' · URGENT' : ''}${p.rows > 1 ? ` · ${t('cp.peekMore', { n: p.rows - 1 })}` : ''}</dd></div></dl>`;
  }
  // whom the appeal goes to, from the office the copy was asked of (the next officer up); otherwise the user chooses
  const APPEAL_TO = { tahsil: 'sdm', naib_tahsil: 'sdm', sdm: 'collector' };
  function appealOffice(offices, key) {
    if (!key || !key.includes('.')) return null;
    const [place, kind] = key.split('.');
    const up = APPEAL_TO[kind];
    if (!up) return null;
    return offices.find((o) => o.key === `${place}.${up}`) || offices.find((o) => o.key === `rajnandgaon.${up}`) || null;
  }
  function appealDoc(d, office) {
    const r = d.rows[0] || {};
    const due = copyDue(d);
    const to = (d.appeal_lines || []).filter(Boolean);
    const limit = d.category === 'urgent' ? 'तत्काल श्रेणी में 3 कार्य दिवस' : 'साधारण श्रेणी में 15 दिवस';
    const from = (d.lines || [])[1] || (office ? office.label : '');
    const line = (x) => esc(x || '').replace(/\n/g, '<br>');
    const blank = '..............................';
    return `<div class="ap-sheet">
      <div class="ap-title">प्रथम अपील</div>
      <div class="ap-sub">(छत्तीसगढ़ लोक सेवा गारंटी अधिनियम एवं छत्तीसगढ़ भू-राजस्व संहिता, 1959 की धारा 256 के अंतर्गत)</div>
      <div class="ap-to"><div>समक्ष,</div>${to.length ? to.map((x) => `<div>${esc(x)}</div>`).join('') : `<div>श्रीमान प्रथम अपील अधिकारी, ${blank}</div>`}</div>
      <p><b>अपीलार्थी :</b> ${esc(d.applicant || blank)}${d.mobile ? `, मोबाइल नं. ${esc(d.mobile)}` : ''}</p>
      <p><b>विषय :</b> प्रमाणित प्रतिलिपि निर्धारित समय-सीमा में प्रदान न किए जाने के विरुद्ध प्रथम अपील।</p>
      <p><b>संदर्भ :</b> प्रकरण क्रमांक ${line(r.case_no) || blank}${r.parties ? ` (${line(r.parties)})` : ''}; प्रतिलिपि हेतु आवेदन दिनांक ${d.submitted_on ? dmy(d.submitted_on) : blank}</p>
      <p>महोदय,</p>
      <ol class="ap-paras">
        <li>यह कि अपीलार्थी ने दिनांक ${d.submitted_on ? dmy(d.submitted_on) : blank} को ${esc(from)} की प्रतिलिपि शाखा में उक्त प्रकरण के संबंध में
          "${line(r.wanted) || 'प्रमाणित प्रतिलिपि'}" हेतु ${d.category === 'urgent' ? 'तत्काल' : 'साधारण'} श्रेणी में विधिवत आवेदन प्रस्तुत किया था, जिसकी पावती इस अपील के साथ संलग्न है।</li>
        <li>यह कि छत्तीसगढ़ भू-राजस्व संहिता, 1959 की धारा 256 एवं छत्तीसगढ़ लोक सेवा गारंटी अधिनियम के प्रावधानों के अंतर्गत उक्त प्रतिलिपि
          ${limit} के भीतर प्रदान की जानी थी, जिसकी अवधि दिनांक ${due ? dmy(due) : blank} को समाप्त हो चुकी है।</li>
        <li>यह कि आज दिनांक तक अपीलार्थी को वांछित प्रमाणित प्रतिलिपि प्रदान नहीं की गई है और न ही उसे प्रदान न करने का कोई कारण लिखित में सूचित किया गया है।</li>
        <li>यह कि उक्त प्रतिलिपि अपीलार्थी को ${line(r.purpose) || 'न्यायालयीन कार्यवाही हेतु'} अत्यंत आवश्यक है और विलंब से अपीलार्थी के हित प्रभावित हो रहे हैं।</li>
      </ol>
      <p><b>प्रार्थना :</b> अतः श्रीमान से निवेदन है कि संबंधित पदाभिहित अधिकारी को वांछित प्रमाणित प्रतिलिपि अविलंब प्रदान करने हेतु निर्देशित करने
        एवं अधिनियम के प्रावधानों के अनुसार समुचित कार्यवाही करने की कृपा करें।</p>
      <p><b>संलग्न :</b> 1. प्रतिलिपि आवेदन की पावती की छायाप्रति &nbsp; 2. ${d.appeal_more ? esc(d.appeal_more) : '—'}</p>
      <div class="ap-foot"><div>स्थान : ${esc(d.place || '')}<br>दिनांक : ${blank}</div>
        <div class="ap-sign">हस्ताक्षर अपीलार्थी<br>(${esc(d.applicant || '')})</div></div>
      <div class="ap-stamp">रेवेन्यू टिकट<br><small>₹ ${esc(d.appeal_ticket || '____')}</small></div>
    </div>`;
  }
  function appealSteps(d) {
    const to = (d.appeal_lines || []).filter(Boolean);
    const due = copyDue(d);
    return `<div class="ap-sheet ap-steps">
      <div class="ap-title">अपील जमा करने के निर्देश (केवल आपके लिए, कार्यालय में जमा न करें)</div>
      <ol>
        <li><b>कहाँ जमा करें:</b> ${to.length ? to.map((x) => esc(x.replace(/[,،\s]+$/, ''))).join(', ') : 'प्रथम अपील अधिकारी का कार्यालय (प्रतिलिपि जिस कार्यालय से माँगी थी, उससे उच्च अधिकारी)'} — आवक/अपील शाखा में।</li>
        <li><b>टिकट:</b> अपील के पहले पृष्ठ पर दिए स्थान पर ₹ ${d.appeal_ticket ? esc(d.appeal_ticket) : '____ (राशि कार्यालय से पुष्टि करें)'} का रेवेन्यू/कोर्ट फीस टिकट चिपकाएँ और उस पर हस्ताक्षर कर निरस्त करें।</li>
        <li><b>साथ में लगाएँ:</b> प्रतिलिपि आवेदन की पावती की छायाप्रति। मूल पावती अपने पास रखें।</li>
        <li><b>दो प्रतियाँ ले जाएँ:</b> एक कार्यालय में जमा करें; दूसरी पर प्राप्ति दिनांक, हस्ताक्षर और मुहर लगवाकर वापस लें। यही आपकी पावती है।</li>
        <li><b>कब तक:</b> समय-सीमा ${due ? `(${dmy(due)})` : ''} समाप्त होने के 30 दिन के भीतर (अवधि कार्यालय से पुष्टि करें)।</li>
        <li><b>उसके बाद:</b> अपील की पावती का फोटो इस ऐप में आवेदन के साथ रखें और अधिवक्ता को सूचित करें। प्रथम अपील पर भी समय में निर्णय न हो तो द्वितीय अपील होती है — अधिवक्ता से पूछें।</li>
      </ol>
    </div>`;
  }

  // The application is filed on A4 landscape. A page size set only while it prints, so the other drafts keep their own.
  function printLandscape(appeal = false) {
    const st = document.createElement('style');
    st.id = 'cp-page';
    st.textContent = appeal ? '@page { size: A4 portrait; margin: 0; }' : '@page { size: A4 landscape; margin: 0; }';
    document.body.classList.toggle('cp-appeal-mode', appeal);
    document.head.appendChild(st);
    const done = () => { st.remove(); document.body.classList.remove('cp-appeal-mode'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
    setTimeout(done, 1000);   // browsers that print without firing afterprint
  }
  async function renderCopy(a, b) {
    const v = shell('detective', t('cp.title'));
    if (!isPro()) { v.innerHTML = upgradeHtml(); return; }
    v.innerHTML = `<div class="loading">${t('loading')}</div>`;
    const id = /^\d+$/.test(a || '') ? Number(a) : null;
    const [base, saved, pre, cs] = await Promise.all([api('GET', '/api/copies'), id ? api('GET', `/api/copies/${id}`) : null,
      api('GET', `/api/copies/prefill${a === 'case' ? `?case=${Number(b)}` : a === 'spot' ? `?spot=${Number(b)}` : ''}`),
      isStaff() ? api('GET', '/api/cases?status=active') : { cases: [] }]);
    const cases = cs.cases || [];
    let offices = base.offices, favs = new Set(base.favs), tpls = base.templates;
    const st = { id, case_id: saved ? saved.request.case_id : pre.case ? pre.case.id : null, spot_id: saved ? saved.request.spot_id : pre.spot ? pre.spot.id : null,
      office_key: saved ? saved.request.office_key : null, title: saved ? saved.request.title : '' };
    const blankRow = () => ({ case_no: '', date: '', court: '', parties: '', wanted: base.wanted[0], purpose: '' });
    const d = saved ? saved.request.data : { urgent: true, lines: ['', '', ''], date_label: CP_DATE_LABELS[0], place: '', date: dmy(today()),
      mobile: pre.me.phone, applicant: pre.me.name, per_page: 1, rows: [blankRow()] };
    if (!saved && pre.case) {
      Object.assign(d.rows[0], { case_no: pre.case.case_no || '', court: pre.case.court || '',
        parties: [pre.case.petitioner, pre.case.respondent].filter(Boolean).join(' विरुद्ध ') });
    }
    if (!saved && pre.spot && pre.spot.ref_no && !d.rows[0].case_no) d.rows[0].case_no = pre.spot.ref_no;
    const office = () => offices.find((o) => o.key === st.office_key);
    const useOffice = (key) => {
      const was = office();
      st.office_key = key;
      const o = office();
      if (!o) return;
      d.lines = [...o.lines];
      d.place = o.place_hi || d.place;
      d.rev_note = o.group === 'revenue';
      for (const r of d.rows) if (!r.court || (was && r.court === was.court) || (pre.case && r.court === pre.case.court)) r.court = o.court;
    };
    if (!saved) { const first = [...favs].find((k) => offices.some((o) => o.key === k)); if (first) useOffice(first); }
    // a template fills everything but what changes each time: the case numbers, dates and parties already typed stay
    const applyTemplate = (tp) => {
      const keep = d.rows.map((r) => ({ case_no: r.case_no, date: r.date, parties: r.parties, purpose: r.template ? '' : r.purpose }));
      const x = JSON.parse(JSON.stringify(tp.data));
      for (const k of ['date_label', 'place', 'mobile', 'applicant']) if (!String(x[k] || '').trim()) delete x[k];   // never wipe what is already there
      Object.assign(d, x, { date: dmy(today()) });
      if (!d.date_label) d.date_label = CP_DATE_LABELS[0];
      d.rows = (x.rows.length ? x.rows : [blankRow()]).map((r, i) => ({ ...r, ...(keep[i] || {}), template: true }));
      st.fromTpl = true;
      if (keep.length > d.rows.length) d.rows.push(...keep.slice(d.rows.length).map((k) => ({ ...d.rows[0], ...k })));
      st.office_key = tp.office_key;
      store.set('ld-cp-tpl', String(tp.id));
    };
    if (!saved) { const last = tpls.find((x) => String(x.id) === store.get('ld-cp-tpl')); if (last) applyTemplate(last); }

    const optList = () => {
      const opt = (o) => `<option value="${esc(o.key)}" ${o.key === st.office_key ? 'selected' : ''}>${favs.has(o.key) ? '★ ' : ''}${esc(o.label)}</option>`;
      const fav = offices.filter((o) => favs.has(o.key));
      const groups = Object.entries(base.groups).map(([g, label]) => {
        const list = offices.filter((o) => o.group === g);
        return list.length ? `<optgroup label="${esc(label)}">${list.map(opt).join('')}</optgroup>` : '';
      }).join('');
      return `<option value="">${t('cp.pickOffice')}</option>${fav.length ? `<optgroup label="★ ${esc(t('cp.favs'))}">${fav.map(opt).join('')}</optgroup>` : ''}${groups}`;
    };
    const need = (x) => (st.fromTpl && !String(x || '').trim() ? 'cp-need' : '');   // after a template: what still has to be typed
    const rowHtml = (r, i) => `<fieldset class="cp-row" data-i="${i}"><legend>${t('cp.row', { n: i + 1 })}${d.rows.length > 1 ? ` <button type="button" class="btn sm ghost" data-del="${i}">${t('cp.delRow')}</button>` : ''}</legend>
      <div class="cp-grid">
        <label><span>प्रकरण क्रमांक (Case No.)</span><input data-k="case_no" value="${esc(r.case_no)}" class="${need(r.case_no)}"></label>
        <label><span>${esc(d.date_label)}</span><input data-k="date" value="${esc(r.date)}" placeholder="09/03/2026"></label>
        <label class="wide"><span>न्यायालय</span><textarea data-k="court" rows="2">${esc(r.court)}</textarea></label>
        <label class="wide"><span>आवेदक/पक्षकारों के नाम (Names of the Parties)</span><textarea data-k="parties" rows="2" class="${need(r.parties)}">${esc(r.parties)}</textarea></label>
        <label class="wide"><span>चाही गई प्रतिलिपि का विवरण</span><input data-k="wanted" list="cp-wanted" value="${esc(r.wanted)}"></label>
        <label class="wide"><span>अभिप्राय (Purpose)</span><input data-k="purpose" list="cp-purpose" value="${esc(r.purpose)}" class="${need(r.purpose)}" placeholder="${esc(base.purpose.slice(0, 3).join(' / '))}"></label>
      </div></fieldset>`;
    const pair = () => (d.per_page === 2 ? copySheet(d, 'office') + copySheet(d, 'receipt') : copySheet(d));
    const preview = () => { $('#cp-paper', v).innerHTML = pair(); $('#cp-print', v).className = `cp-print ${d.per_page === 2 ? 'two' : ''}`; $('#cp-print', v).innerHTML = pair(); };
    const draw = () => {
      const o = office();
      v.innerHTML = `<div class="cp-page">
        <div class="cp-bar">
          <a class="btn sm ghost" href="#/detective">${t('det.title')}</a>
          ${st.spot_id ? chip(t('cp.fromSpot'), 'amber') : ''}
          ${isStaff() ? `<label class="cp-link"><span class="small">${t('cp.linkQ')}</span><select id="cp-case"><option value="">${t('cp.independent')}</option>
            ${[...cases, ...(st.case_id && !cases.some((c) => c.id === st.case_id) ? [{ id: st.case_id, case_no: t('cp.linkedCase'), petitioner: '', respondent: '' }] : [])]
              .map((c) => `<option value="${c.id}" ${c.id === st.case_id ? 'selected' : ''}>${esc(c.case_no)}${c.petitioner ? ` · ${esc(c.petitioner)} ${t('vs')} ${esc(c.respondent)}` : ''}</option>`).join('')}</select></label>`
            : chip(st.case_id ? t('cp.linkedCase') : t('cp.independent'), st.case_id ? 'blue' : 'amber')}
          <span class="grow"></span>
          <button type="button" class="btn sm" id="cp-new">${t('cp.new')}</button>
          <button type="button" class="btn sm" id="cp-save">${t('a.save')}</button>
          <button type="button" class="btn sm primary" id="cp-printbtn">${icon('download')}${t('cp.print')}</button>
        </div>
        <div class="cp-grid2">
          <section class="card cp-form">
            <div class="cp-tpl"><select id="cp-tpl"><option value="">${t('cp.tplPick', { n: tpls.length })}</option>${tpls.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select>
              <button type="button" class="btn sm" id="cp-tplsave">${t('cp.tplSave')}</button>
              ${tpls.length ? `<button type="button" class="btn sm ghost" id="cp-tpldel">${t('cp.tplDel')}</button>` : ''}</div>
            <p class="small muted">${t('cp.tplHint')}</p>
            <h3>${t('cp.office')}</h3>
            <div class="cp-office"><select id="cp-office">${optList()}</select>
              <button type="button" class="btn sm ${o && favs.has(o.key) ? 'primary' : ''}" id="cp-fav" ${o ? '' : 'disabled'} title="${t('cp.favHint')}">${o && favs.has(o.key) ? '★' : '☆'} ${t('cp.fav')}</button>
              ${isStaff() ? `<button type="button" class="btn sm ghost" id="cp-add">${t('cp.addOffice')}</button>` : ''}
              ${o && o.group === 'own' && (o.created_by === S.me.user.id || isLead()) ? `<button type="button" class="btn sm ghost" id="cp-delo">${t('cp.delOffice')}</button>` : ''}</div>
            <p class="small muted">${t('cp.officeHint')}</p>
            <div class="cp-lines"><span class="small">${t('cp.to')}</span>${d.lines.map((x, i) => `<input class="cp-line" data-l="${i}" value="${esc(x)}">`).join('')}</div>
            <div class="cp-opts">
              <label class="check"><input type="checkbox" id="cp-urgent" ${d.urgent ? 'checked' : ''}> URGENT / अतिशीघ्र</label>
              <label class="check"><input type="checkbox" id="cp-ticket" ${d.ticket !== false ? 'checked' : ''}> ${t('cp.ticket')}</label>
              <label class="check"><input type="checkbox" id="cp-rev" ${d.rev_note ? 'checked' : ''}> ${t('cp.revNote')}</label>
              <label><span>${t('cp.dateCol')}</span><select id="cp-dlabel">${[...new Set([...CP_DATE_LABELS, d.date_label])].map((x) => `<option ${x === d.date_label ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
              <label><span>${t('cp.perPage')}</span><select id="cp-pp"><option value="1" ${d.per_page === 1 ? 'selected' : ''}>1</option><option value="2" ${d.per_page === 2 ? 'selected' : ''}>2</option></select></label>
            </div>
            <h3>${t('cp.rows')}</h3>
            <div id="cp-rows">${d.rows.map(rowHtml).join('')}</div>
            ${d.rows.length < 12 ? `<button type="button" class="btn sm" id="cp-addrow">+ ${t('cp.addRow')}</button>` : ''}
            <h3>${t('cp.footer')}</h3>
            <div class="cp-grid">
              <label><span>स्थान (Place)</span><input id="cp-place" value="${esc(d.place)}"></label>
              <label><span>दिनांक (Date)</span><input id="cp-date" value="${esc(d.date)}" placeholder="10/03/2026"></label>
              <label><span>मोबाइल नं.</span><input id="cp-mobile" value="${esc(d.mobile)}" inputmode="tel"></label>
              <label><span>${t('cp.applicant')}</span><input id="cp-app" value="${esc(d.applicant)}"></label>
            </div>
            <h3>${t('cp.ap.h')}</h3>
            <p class="small muted">${t('cp.ap.sub')}</p>
            <div class="cp-grid">
              <label><span>${t('cp.ap.submitted')}</span><input type="date" id="ap-sub" value="${esc(d.submitted_on || '')}"></label>
              <label><span>${t('cp.ap.cat')}</span><select id="ap-cat"><option value="ordinary" ${d.category !== 'urgent' ? 'selected' : ''}>${t('cp.ap.ordinary')}</option>
                <option value="urgent" ${d.category === 'urgent' ? 'selected' : ''}>${t('cp.ap.urgent')}</option></select></label>
            </div>
            <p id="ap-due" class="small"></p>
            <div class="cp-track">${(() => { const st = copyStatus(d); return st.k === 'draft' ? '' : chip(esc(st.text), st.cls); })()}
              ${!d.submitted_on ? `<button type="button" class="btn sm primary" id="tr-sub">${t('cp.tr.submit')}</button>` : ''}
              ${d.submitted_on && !d.received_on ? `<button type="button" class="btn sm" id="tr-rec">${t('cp.tr.received')}</button>` : ''}
              ${d.submitted_on && !d.received_on && !d.appeal_on && copyStatus(d).k === 'late' ? `<button type="button" class="btn sm" id="tr-ap">${t('cp.tr.appeal')}</button>` : ''}
              ${d.received_on || d.appeal_on ? `<button type="button" class="btn sm ghost" id="tr-undo">${t('cp.tr.undo')}</button>` : ''}</div>
            <div class="cp-grid">
              <label class="wide"><span>${t('cp.ap.to')}</span><select id="ap-office"><option value="">${t('cp.pickOffice')}</option>${offices.map((o) => `<option value="${esc(o.key)}" ${o.key === d.appeal_office ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select></label>
              <label class="wide"><span>${t('cp.to')}</span>${[0, 1, 2].map((i) => `<input class="ap-line" data-l="${i}" value="${esc((d.appeal_lines || [])[i] || '')}">`).join('')}</label>
              <label><span>${t('cp.ap.ticket')}</span><input id="ap-ticket" inputmode="decimal" value="${esc(d.appeal_ticket || '')}" placeholder="${t('cp.ap.ticketPh')}"></label>
              <label><span>${t('cp.ap.more')}</span><input id="ap-more" value="${esc(d.appeal_more || '')}"></label>
            </div>
            <button type="button" class="btn sm primary" id="ap-print">${t('cp.ap.print')}</button>
            <datalist id="cp-wanted">${base.wanted.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
            <datalist id="cp-purpose">${base.purpose.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
            ${base.requests.length ? `<h3>${t('cp.saved')}</h3><ul class="draft-list">${base.requests.slice(0, 10).map((r) => `<li><a href="#/copy/${r.id}"><b>${esc(r.title)}</b><small>${fTime(isoOf(r.updated_at))}</small></a></li>`).join('')}</ul>` : ''}
          </section>
          <section class="cp-paper-wrap"><p class="small muted">${t('cp.previewHint')}</p><div id="cp-paper" class="cp-paper"></div></section>
        </div>
        <div id="cp-print" class="cp-print"></div><div id="ap-print" class="ap-print"></div></div>`;
      preview();
      const first = $('.cp-need', v);
      if (first && window.matchMedia('(pointer:fine)').matches) first.focus();
      $('#cp-office', v).onchange = (e) => { useOffice(e.target.value); draw(); };
      if ($('#cp-case', v)) $('#cp-case', v).onchange = (e) => {
        st.case_id = Number(e.target.value) || null;
        const c = cases.find((x) => x.id === st.case_id);
        const r0 = d.rows[0];
        if (c && r0 && !r0.case_no.trim() && !r0.parties.trim()) {   // fill an empty first row from the case; never overwrite typing
          r0.case_no = c.case_no || ''; r0.parties = [c.petitioner, c.respondent].filter(Boolean).join(' विरुद्ध ');
          if (!office()) r0.court = c.court || r0.court;
        }
        toast(t(st.case_id ? 'cp.linked' : 'cp.unlinked')); draw();
      };
      $('#cp-tpl', v).onchange = (e) => { const tp = tpls.find((x) => String(x.id) === e.target.value); if (tp) { applyTemplate(tp); draw(); toast(t('cp.tplUsed', { name: tp.name })); } };
      $('#cp-tplsave', v).onclick = async () => {
        const o = office();
        const name = prompt(t('cp.tplName'), (tpls.find((x) => String(x.id) === store.get('ld-cp-tpl')) || {}).name || (o ? o.label : ''));
        if (!name || !name.trim()) return;
        const r = await api('POST', '/api/copies/templates', { ...d, rows: d.rows.map(({ template, ...x }) => x), name: name.trim(), office_key: st.office_key });
        tpls = (await api('GET', '/api/copies')).templates;
        const tp = tpls.find((x) => x.name === name.trim());
        if (tp) store.set('ld-cp-tpl', String(tp.id));
        toast(t(r.replaced ? 'cp.tplReplaced' : 'cp.tplSaved')); draw();
      };
      if ($('#cp-tpldel', v)) $('#cp-tpldel', v).onclick = async () => {
        const tp = tpls.find((x) => String(x.id) === $('#cp-tpl', v).value);
        if (!tp) { toast(t('cp.tplChoose')); return; }
        if (!confirm(t('cp.tplDelQ', { name: tp.name }))) return;
        await api('DELETE', `/api/copies/templates/${tp.id}`);
        tpls = tpls.filter((x) => x !== tp); draw();
      };
      $('#cp-fav', v).onclick = async () => {
        const on = !favs.has(st.office_key);
        await api('POST', '/api/copies/favs', { key: st.office_key, on });
        if (on) favs.add(st.office_key); else favs.delete(st.office_key);
        toast(t(on ? 'cp.favAdded' : 'cp.favRemoved')); draw();
      };
      if ($('#cp-add', v)) $('#cp-add', v).onclick = addOffice;
      if ($('#cp-delo', v)) $('#cp-delo', v).onclick = async () => {
        if (!confirm(t('cp.delOfficeQ'))) return;
        await api('DELETE', `/api/copies/offices/${office().id}`);
        const r = await api('GET', '/api/copies'); offices = r.offices; favs = new Set(r.favs); st.office_key = null; draw();
      };
      $$('.cp-line', v).forEach((x) => { x.oninput = () => { d.lines[Number(x.dataset.l)] = x.value; preview(); }; });
      $('#cp-urgent', v).onchange = (e) => { d.urgent = e.target.checked; preview(); };
      $('#cp-ticket', v).onchange = (e) => { d.ticket = e.target.checked; preview(); };
      $('#cp-rev', v).onchange = (e) => { d.rev_note = e.target.checked; preview(); };
      $('#cp-dlabel', v).onchange = (e) => { d.date_label = e.target.value; draw(); };
      $('#cp-pp', v).onchange = (e) => { d.per_page = Number(e.target.value); preview(); };
      $$('.cp-row', v).forEach((fs) => {
        const r = d.rows[Number(fs.dataset.i)];
        $$('[data-k]', fs).forEach((x) => { x.oninput = () => { r[x.dataset.k] = x.value; x.classList.toggle('cp-need', Boolean(need(x.value))); preview(); }; });
      });
      $$('[data-del]', v).forEach((x) => { x.onclick = () => { d.rows.splice(Number(x.dataset.del), 1); draw(); }; });
      if ($('#cp-addrow', v)) $('#cp-addrow', v).onclick = () => { const r = blankRow(); r.court = office() ? office().court : ''; d.rows.push(r); draw(); };
      for (const [sel, k] of [['#cp-place', 'place'], ['#cp-date', 'date'], ['#cp-mobile', 'mobile'], ['#cp-app', 'applicant']]) $(sel, v).oninput = (e) => { d[k] = e.target.value; preview(); };
      $('#cp-save', v).onclick = () => save();
      $('#cp-printbtn', v).onclick = async () => { await save(true); printLandscape(); };
      const showDue = () => {
        const due = copyDue(d), el = $('#ap-due', v);
        if (!due) { el.textContent = t('cp.ap.noDate'); el.className = 'small muted'; return; }
        const late = due < today();
        el.innerHTML = `${t('cp.ap.dueOn', { d: dmy(due) })}${late ? ` · <b>${t('cp.ap.late')}</b>` : ''}`;
        el.className = `small ${late ? 'warn-txt' : 'muted'}`;
      };
      showDue();
      const fillAppealTo = () => { if (d.appeal_lines && d.appeal_lines.some(Boolean)) return;
        const up = appealOffice(offices, st.office_key);
        if (up) { d.appeal_office = up.key; d.appeal_lines = ['श्रीमान प्रथम अपील अधिकारी,', up.lines[1], up.lines[2]]; } };
      $('#ap-sub', v).onchange = async (e) => { d.submitted_on = e.target.value; fillAppealTo(); await save(true); draw(); };
      const mark = (k, msg) => async () => { d[k] = today(); if (k === 'submitted_on') fillAppealTo(); await save(true); toast(t(msg)); draw(); };
      if ($('#tr-sub', v)) $('#tr-sub', v).onclick = mark('submitted_on', 'cp.tr.subDone');
      if ($('#tr-rec', v)) $('#tr-rec', v).onclick = mark('received_on', 'cp.tr.recDone');
      if ($('#tr-ap', v)) $('#tr-ap', v).onclick = mark('appeal_on', 'cp.tr.apDone');
      if ($('#tr-undo', v)) $('#tr-undo', v).onclick = async () => { if (d.received_on) d.received_on = ''; else d.appeal_on = ''; await save(true); draw(); };
      $('#ap-cat', v).onchange = (e) => { d.category = e.target.value; showDue(); };
      $('#ap-office', v).onchange = (e) => { const o = offices.find((x) => x.key === e.target.value); d.appeal_office = e.target.value;
        d.appeal_lines = o ? ['श्रीमान प्रथम अपील अधिकारी,', o.lines[1], o.lines[2]] : ['', '', '']; draw(); };
      $$('.ap-line', v).forEach((x) => { x.oninput = () => { d.appeal_lines = d.appeal_lines || ['', '', '']; d.appeal_lines[Number(x.dataset.l)] = x.value; }; });
      $('#ap-ticket', v).oninput = (e) => { d.appeal_ticket = e.target.value; };
      $('#ap-more', v).oninput = (e) => { d.appeal_more = e.target.value; };
      $('#ap-print', v).onclick = async () => {
        fillAppealTo();
        $('#ap-print', v).blur();
        $('.ap-print', v).innerHTML = appealDoc(d, office()) + appealSteps(d);
        await save(true); printLandscape(true);
      };
      $('#cp-new', v).onclick = () => { if (location.hash === '#/copy') route(); else go('#/copy'); };
    };
    async function save(quiet) {
      const body = { ...d, rows: d.rows.map(({ template, ...r }) => r), office_key: st.office_key, case_id: st.case_id, spot_id: st.spot_id, title: st.title };
      if (st.id) await api('PUT', `/api/copies/${st.id}`, body);
      else { const r = await api('POST', '/api/copies', body); st.id = r.id; history.replaceState(null, '', `#/copy/${r.id}`); }
      if (quiet !== true) toast(t('cp.saved1'));
    }
    function addOffice() {
      const m = modal(t('cp.addOffice'), `<form class="form" id="f-off">
        <label><span>${t('cp.o.label')}</span><input name="label" required placeholder="Tahsildar — Dongargaon"></label>
        <label><span>${t('cp.o.place')}</span><input name="place_hi" placeholder="डोंगरगांव"></label>
        <label><span>${t('cp.to')} 1</span><input name="l0" value="श्रीमान प्रभारी अधिकारी/नाजिर, प्रतिलिपि शाखा,"></label>
        <label><span>${t('cp.to')} 2</span><input name="l1" placeholder="श्रीमान तहसीलदार कार्यालय, डोंगरगांव"></label>
        <label><span>${t('cp.to')} 3</span><input name="l2" placeholder="जिला राजनांदगांव, छत्तीसगढ़, भारत"></label>
        <label><span>${t('cp.o.court')}</span><input name="court" placeholder="श्रीमान तहसीलदार महोदय डोंगरगांव"></label>
        <p class="small muted">${t('cp.o.note')}</p>
        <div class="form-foot"><button class="btn primary">${t('a.save')}</button></div></form>`);
      $('#f-off', m.el).onsubmit = async (e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.target));
        const r = await api('POST', '/api/copies/offices', { label: f.label, place_hi: f.place_hi, place: f.place_hi, lines: [f.l0, f.l1, f.l2], court: f.court });
        const all = await api('GET', '/api/copies'); offices = all.offices; favs = new Set(all.favs);
        m.close(); useOffice(r.key); draw();
      };
    }
    draw();
  }

  async function renderDraft(arg) {
    const v = shell('drafts', t('drafts.editor'));
    if (!isPro()) { v.innerHTML = upgradeHtml(); return; }
    v.innerHTML = `<div class="loading">${t('loading')}</div>`;
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    const tp = await getTemplates();
    const saved = arg && arg !== 'new' ? (await api('GET', `/api/drafts/${encodeURIComponent(arg)}`)).draft : null;
    const T = tp.templates.find((x) => x.id === (saved ? saved.template : params.get('t'))) || tp.templates.find((x) => x.id === 'general');
    const caseId = saved ? saved.case_id : Number(params.get('c'));
    const provision = saved ? saved.provision : params.get('p') || null;
    if (!caseId) { await startDraft({ template: T.id, provision }); return; }
    const [ctx, prov] = await Promise.all([api('GET', `/api/drafting/${caseId}`),
      provision ? api('GET', `/api/library/item/${encodeURIComponent(provision)}`).catch(() => null) : null]);
    const lang0 = saved ? saved.lang : (T.langs.includes(S.lang) ? S.lang : 'en');
    let pre = {};
    try { pre = params.get('v') ? JSON.parse(params.get('v')) : {}; } catch { pre = {}; }
    for (const [k, val] of Object.entries(pre)) { if (val && typeof val === 'object') pre[k] = val[lang0] ?? val.en; }
    const st = { T, ctx, prov, provision, id: saved ? saved.id : null, title: saved ? saved.title : null,
      lang: lang0, values: saved ? saved.fields || {} : pre,
      body: saved && saved.body ? cleanHtml(saved.body) : null, changed: false,
      status: saved ? saved.status || 'draft' : 'draft', approvedBy: saved ? saved.approved_by_name : null, approvedAt: saved ? saved.approved_at : null };
    drawEditor(v, st);
  }

  function drawEditor(v, st) {
    const T = st.T, c = st.ctx;
    const src = (k) => (k ? `<small class="src">${t(`src.${k}`)}</small>` : '');
    const titleText = () => st.title || `${fillText(pick(T.title, st.lang), st, false)} — ${c.case.case_no}`;
    const autoField = (key, label, value, type, source) => `<label class="auto">${esc(label)}${src(source)}
      ${type === 'textarea' ? `<textarea data-ov="${key}" rows="${value.length > 90 ? 4 : 2}">${esc(value)}</textarea>` : `<input type="text" data-ov="${key}" value="${esc(value)}">`}</label>`;
    const L = () => st.lang;
    const sidePanel = () => {
      const lab = c.labels[L()];
      const kind = T.kind || 'application', letter = kind === 'letter' || kind === 'notice', cert = kind === 'certificate';
      return `<section class="card ed-auto"><h3>${icon('check')}${t('dr.filled')}</h3>
        ${letter ? '' : autoField('_heading', t('dr.court'), st.values._heading ?? c.heading[L()], 'textarea', c.sources.heading)}
        ${letter ? '' : autoField('_pet', lab[0], st.values._pet ?? c.parties.pet[L()], 'textarea', c.sources.parties)}
        ${letter ? '' : autoField('_resp', lab[1], st.values._resp ?? c.parties.resp[L()], 'textarea', c.sources.parties)}
        ${kind === 'caveat' || letter || cert ? '' : autoField('_next', t('dr.next'), st.values._next ?? (c.next ? c.next.text[L()] : ''), 'text', c.sources.next)}
        ${cert ? '' : autoField('_deponent', kind === 'letter' ? t('dr.complainant') : kind === 'notice' ? t('dr.client') : t('dr.deponent'), st.values._deponent ?? (c.deponent ? c.deponent[L()] : ''), 'textarea', c.sources.deponent)}
        ${autoField('_place', t('dr.place'), st.values._place ?? c.place[L()], 'text', null)}
        ${kind === 'letter' || cert ? '' : autoField('_advocate', t('dr.advocate'), st.values._advocate ?? c.advocate.name, 'text', 'advocate')}
        ${kind === 'letter' || cert ? '' : autoField('_enrolment', t('dr.enrolment'), st.values._enrolment ?? c.advocate.enrolment, 'text', c.sources.advocate)}
        <button type="button" class="btn sm ghost" id="ed-casedet">${icon('edit')}${t('dr.editCase')}</button>
      </section>
      <section class="card ed-facts"><h3>${icon('edit')}${t('dr.facts')}</h3>
        ${T.fields.filter((f) => condOk(f.showIf, st)).map((f) => {
          const val = fieldValue(f, st);
          const lab = esc(pick(f.label, S.lang));
          if (f.type === 'select') return `<label>${lab}<select data-f="${f.key}">${f.options.map((o) => `<option value="${o.value}" ${o.value === val ? 'selected' : ''}>${esc(pick(o.label, S.lang))}</option>`).join('')}</select></label>`;
          if (f.type === 'date') return `<label>${lab}<input type="date" data-f="${f.key}" value="${esc(val)}"></label>`;
          if (f.type === 'textarea') return `<label>${lab}<textarea data-f="${f.key}" rows="3" placeholder="${esc(pick(f.placeholder, st.lang))}">${esc(val)}</textarea></label>`;
          return `<label>${lab}<input type="text" data-f="${f.key}" value="${esc(val)}" placeholder="${esc(pick(f.placeholder, st.lang))}"></label>`;
        }).join('') || `<p class="muted small">${t('dr.noFacts')}</p>`}
        ${T.hint ? `<p class="ed-hint">${icon('alert')}<span>${esc(pick(T.hint, S.lang === 'hi' && T.hint.hi ? 'hi' : 'en'))}</span></p>` : ''}
      </section>`;
    };
    v.innerHTML = `<div class="editor ${REG().id !== 'india' ? 'intl' : ''}">
      <div class="ed-bar">
        <a class="back" href="#/drafts">${icon('left')}${t('nav.drafts')}</a>
        <div class="ed-title"><b id="ed-name">${esc(titleText())}</b><small><a href="#/case/${c.case.id}">${esc(c.case.case_no)}</a> · ${esc(c.case.petitioner)} ${t('vs')} ${esc(c.case.respondent)}</small></div>
        <div class="ed-tools">
          ${T.langs.length > 1 ? `<div class="seg" role="tablist">${T.langs.map((l) => `<button type="button" data-dlang="${l}" class="${st.lang === l ? 'on' : ''}">${l === 'hi' ? 'हिंदी' : 'English'}</button>`).join('')}</div>` : ''}
          <button type="button" class="btn sm" id="ed-narrate" aria-pressed="false" title="${t('narr.tip')}">${icon('mic')}<span class="lbl">${t('narr.btn')}</span></button>
          <button type="button" class="btn sm" id="ed-listen" title="${t('narr.listenTip')}">${icon('speaker')}<span class="lbl">${t('narr.listen')}</span></button>
          <button type="button" class="btn sm" id="ed-hindi" aria-pressed="false" title="${t('dr.hindiTip')}">अ ${t('dr.hindiTyping')}</button>
          <button type="button" class="btn sm ${isPro3() ? '' : 'locked'}" id="ed-ai" title="${t('ai.btnTip')}">✦ <span class="lbl">${t('ai.btn')}</span>${isPro3() ? '' : ' <i class="pro-tag">PRO 3</i>'}</button>
          <button type="button" class="btn sm" id="ed-print">${icon('print')}<span class="lbl">${t('dr.print')}</span></button>
          <button type="button" class="btn sm" id="ed-word">${icon('download')}<span class="lbl">Word</span></button>
          <span id="ed-badge"></span>
          <button type="button" class="btn sm" id="ed-check" title="${t('chk.tip')}">${icon('check')}<span class="lbl">${t('chk.btn')}</span></button>
          <button type="button" class="btn primary sm" id="ed-save">${icon('check')}${t('a.save')}</button>
        </div>
      </div>
      <div class="ed-grid">
        <aside class="ed-side" id="ed-side">${sidePanel()}</aside>
        <div class="ed-paper-wrap">
          <div class="ed-status" id="ed-status"></div>
          <article class="paper ${st.lang === 'hi' ? 'hi' : ''}" id="paper" contenteditable="true" spellcheck="false" lang="${st.lang}"></article>
          <p class="small muted center">${t('dr.disclaimer')}</p>
        </div>
      </div>
      <div class="narr" id="narr" hidden aria-live="polite">
        <div class="narr-top"><span class="rec-dot"></span><b>${t('narr.title')}</b><small id="narr-target"></small>
          <select id="narr-lang" aria-label="${t('narr.lang')}"><option value="en-IN">English (India)</option><option value="hi-IN">हिंदी</option></select>
          <select id="narr-engine" aria-label="${t('narr.engine')}"><option value="browser">${t('narr.engBrowser')}</option><option value="private">${t('narr.engPrivate')}</option></select>
          <button type="button" class="btn sm" id="narr-stop">${t('narr.stop')}</button></div>
        <p class="narr-live" id="narr-live"></p>
        <p class="narr-help" id="narr-help">${t('narr.help')}</p>
      </div></div>`;
    const paper = $('#paper', v), status = $('#ed-status', v), side = $('#ed-side', v);
    const showStatus = () => {
      const missing = $$('.ph', paper).length;
      status.innerHTML = st.body
        ? `<span class="warn-txt">${icon('edit')}${t('dr.handEdited')}</span><button type="button" class="btn sm ghost" id="ed-rebuild">${t('dr.rebuild')}</button>`
        : missing ? `<span class="warn-txt">${icon('alert')}${t('dr.missing', { n: missing })}</span>` : `<span class="ok-txt">${icon('check')}${t('dr.complete')}</span>`;
      const rb = $('#ed-rebuild', status);
      if (rb) rb.onclick = () => { if (confirm(t('dr.rebuildConfirm'))) { st.body = null; st.changed = true; paint(); } };
      $('#ed-name', v).textContent = titleText();
    };
    const paint = () => {
      if (!st.body) paper.innerHTML = buildDoc(st);
      else if (!paper.innerHTML) paper.innerHTML = st.body;
      paper.lang = st.lang;
      paper.classList.toggle('hi', st.lang === 'hi');
      showStatus();
    };
    const wireSide = () => {
      $$('[data-f]', side).forEach((el) => {
        const ev = el.tagName === 'SELECT' || el.type === 'date' ? 'change' : 'input';
        el.addEventListener(ev, () => {
          st.values[el.dataset.f] = el.value;
          st.changed = true;
          const f = T.fields.find((x) => x.key === el.dataset.f);
          if (f && f.type === 'select' && T.fields.some((g) => g.showIf && g.showIf.startsWith(`${f.key}=`))) { side.innerHTML = sidePanel(); wireSide(); }
          if (!st.body) paint();
        });
      });
      $$('[data-ov]', side).forEach((el) => {
        el.addEventListener('input', () => { st.values[el.dataset.ov] = el.value; st.changed = true; if (!st.body) paint(); });
      });
      $('#ed-casedet', side).onclick = () => caseDraftingModal(c.case.id, async () => {
        st.ctx = await api('GET', `/api/drafting/${c.case.id}`);
        for (const k of ['_heading', '_pet', '_resp', '_deponent', '_place']) delete st.values[k];
        drawEditor(v, st);
      });
      if (window.Translit) window.Translit.attach(side);
    };
    paper.addEventListener('input', () => { st.body = paper.innerHTML; st.changed = true; showStatus(); });
    // AI (Pro 3): remember where the advocate was in the paper, then write there or rewrite what they selected
    const keepRange = () => { const sel = window.getSelection(); if (sel.rangeCount && paper.contains(sel.anchorNode)) st.range = sel.getRangeAt(0).cloneRange(); };
    paper.addEventListener('mouseup', keepRange);
    paper.addEventListener('keyup', keepRange);
    $('#ed-ai', v).onclick = () => {
      if (!isPro3()) { toast(t('err.plan3')); return; }
      keepRange();
      const r = st.range && paper.contains(st.range.commonAncestorContainer) ? st.range : null;
      const selected = r && !r.collapsed ? r.toString().trim() : '';
      const m = modal(t('ai.panel'), `<form class="form ai-panel" id="f-aid">
        ${selected ? `<div class="seg full" role="tablist"><button type="button" data-act="rewrite" class="on">${t('ai.rewrite')}</button><button type="button" data-act="write">${t('ai.write')}</button></div>
          <blockquote class="ai-sel">${esc(selected.length > 400 ? `${selected.slice(0, 400)}…` : selected)}</blockquote>` : ''}
        <label><span id="ai-ilab">${t(selected ? 'ai.howRewrite' : 'ai.what')}</span><textarea name="instruction" rows="3" placeholder="${t(selected ? 'ai.howPh' : 'ai.whatPh')}"></textarea></label>
        <div class="row-end"><button class="btn primary" id="ai-go">✦ ${t('ai.ask')}</button></div>
        <div class="ai-out" id="ai-out" hidden></div>
        <p class="small muted">${t('ai.check')}</p></form>`, { wide: true });
      const f = $('#f-aid', m.el), out = $('#ai-out', m.el);
      let act = selected ? 'rewrite' : 'write';
      $$('[data-act]', m.el).forEach((b) => { b.onclick = () => {
        act = b.dataset.act;
        $$('[data-act]', m.el).forEach((x) => x.classList.toggle('on', x === b));
        $('#ai-ilab', m.el).textContent = t(act === 'rewrite' ? 'ai.howRewrite' : 'ai.what');
        f.instruction.placeholder = t(act === 'rewrite' ? 'ai.howPh' : 'ai.whatPh');
      }; });
      const toHtml = (text) => text.split(/\n+/).map((l) => l.trim()).filter(Boolean).map((l) => `<p>${esc(l)}</p>`).join('');
      f.onsubmit = async (e) => {
        e.preventDefault();
        if (act === 'write' && !f.instruction.value.trim()) { f.instruction.focus(); return; }
        const go = $('#ai-go', m.el);
        go.disabled = true;
        out.hidden = false;
        out.innerHTML = `<p class="muted">${t('ai.thinking')}</p>`;
        try {
          const res = await api('POST', '/api/ai/draft', { case_id: c.case.id, action: act, instruction: f.instruction.value, selected: act === 'rewrite' ? selected : undefined,
            draft: paper.innerText.slice(0, 16000), lang: st.lang, title: titleText() });
          out.innerHTML = `<div class="ai-text">${toHtml(res.text)}</div><p class="small muted">${t('ai.by', { p: esc(res.provider), m: esc(res.model) })}</p>
            <div class="row-end"><button type="button" class="btn ghost" id="ai-no">${t('ai.discard')}</button>
            <button type="button" class="btn primary" id="ai-yes">${icon('check')}${t(act === 'rewrite' ? 'ai.replace' : 'ai.insert')}</button></div>`;
          $('#ai-no', out).onclick = () => m.close();
          $('#ai-yes', out).onclick = () => {
            const frag = document.createRange().createContextualFragment(toHtml(res.text));
            if (act === 'rewrite' && r) { r.deleteContents(); r.insertNode(frag); }
            else if (r) { r.collapse(false); const blk = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement;
              const p = blk.closest('p, li, div, h1, h2, h3, h4') || null;
              if (p && paper.contains(p) && p !== paper) p.after(frag); else paper.appendChild(frag); }
            else paper.appendChild(frag);
            st.body = paper.innerHTML; st.changed = true; st.range = null; showStatus();
            m.close();
            toast(t('ai.done'));
          };
        } catch (x) {
          out.innerHTML = `<p class="warn-txt">${esc(x.message)}</p>${['aiNotSet', 'aiNoKey'].includes(x.code) ? `<p><a href="#/me">${t('ai.setUp')}</a></p>` : ''}`;
        } finally { go.disabled = false; }
      };
      f.instruction.focus();
    };
    $$('[data-dlang]', v).forEach((b) => { b.onclick = () => {
      if (b.dataset.dlang === st.lang) return;
      if (st.body && !confirm(t('dr.rebuildConfirm'))) return;
      st.lang = b.dataset.dlang;
      st.body = null;
      for (const k of ['_heading', '_pet', '_resp', '_deponent', '_place', '_next']) delete st.values[k];
      st.changed = true;
      drawEditor(v, st);
    }; });
    const hb = $('#ed-hindi', v);
    const setHindi = (on) => { if (window.Translit) window.Translit.on = on; hb.classList.toggle('on', on); hb.setAttribute('aria-pressed', String(on)); store.set('ld-hindi-typing', on ? '1' : '0'); };
    hb.onclick = () => setHindi(!(window.Translit && window.Translit.on));
    setHindi(store.get('ld-hindi-typing') === '1' || (store.get('ld-hindi-typing') === null && st.lang === 'hi'));
    if (window.Translit) window.Translit.attach(v);
    // the draft's standing: Draft, Checked, Approved (by whom). Any change after approval withdraws it.
    const badge = () => {
      const b = $('#ed-badge', v);
      if (!b) return;
      b.innerHTML = st.status === 'approved' ? chip(`✓ ${t('chk.approved')}${st.approvedBy ? ` · ${esc(st.approvedBy)}` : ''}`, 'ok')
        : st.status === 'checked' ? chip(t('chk.checked'), 'blue') : chip(t('chk.draft'), 'slate');
    };
    badge();
    const saveDraft = async (quiet) => {
      const payload = { case_id: c.case.id, template: T.id, provision: st.provision, lang: st.lang, title: titleText(), fields: st.values, body: st.body };
      if (st.id) {
        const r = await api('PATCH', `/api/drafts/${st.id}`, payload);
        if (st.status === 'approved' && r.status === 'draft') toast(t('chk.withdrawn'));
        st.status = r.status || st.status;
      } else { const r = await api('POST', '/api/drafts', payload); st.id = r.id; st.status = 'draft'; history.replaceState(null, '', `#/draft/${r.id}`); }
      st.changed = false;
      badge();
      if (!quiet) toast(t('dr.saved'));
    };
    $('#ed-save', v).onclick = async () => { try { await saveDraft(); } catch (x) { toast(x.message); } };
    $('#ed-check', v).onclick = async () => {
      try { if (!st.id || st.changed) await saveDraft(true); } catch (x) { toast(x.message); return; }
      checkPanel();
    };
    // the checks, the second AI's opinion and the approval, all on the text exactly as it will print
    async function checkPanel() {
      const text = () => paper.innerText.replace(/\u00a0/g, ' ');
      const m = modal(t('chk.title'), `<div class="chk" id="chk"><p class="muted">${t('chk.running')}</p></div>`, { wide: true });
      const box = $('#chk', m.el);
      const lv = { error: ['danger', t('chk.lvError')], warn: ['amber', t('chk.lvWarn')], info: ['slate', t('chk.lvInfo')] };
      const list = (fs) => (fs.length ? `<ul class="chk-list">${fs.map((x) => `<li class="chk-${x.level}">${chip(lv[x.level][1], lv[x.level][0])} ${esc(x.text)}
        ${x.quote ? `<q>${esc(x.quote)}</q>` : ''}${x.basis ? `<small class="muted">${t('chk.basis')}: ${esc(x.basis)}</small>` : ''}</li>`).join('')}</ul>` : `<p class="ok-txt">${icon('check')}${t('chk.nothing')}</p>`);
      let check;
      const draw = () => {
        const own = check.own, ai = check.ai, errors = own ? own.counts.error : 1;
        const toAccept = (own ? own.counts.warn : 0) + (ai ? ai.findings.length : 0);
        const canApprove = ['senior', 'partner', 'junior'].includes(S.me.user.role);
        box.innerHTML = `<section><h4>1. ${t('chk.ownH')}</h4><p class="small muted">${t('chk.ownSub')}</p>${own ? list(own.findings) : ''}</section>
          <section><h4>2. ${t('chk.aiH')}</h4><p class="small muted">${t('chk.aiSub')}</p>
            ${ai ? `${list(ai.findings)}<p class="tiny muted">${t('chk.aiBy', { p: esc(ai.provider), m: esc(ai.model), who: esc(ai.by) })}</p>` : ''}
            ${isPro3() ? `<button type="button" class="btn sm" id="chk-ai">✦ ${t(ai ? 'chk.aiAgain' : 'chk.aiRun')}</button>` : `<p class="small muted">${t('chk.aiPro3')}</p>`}
            <p class="small" id="chk-aimsg"></p></section>
          <section><h4>3. ${t('chk.apH')}</h4>
            ${st.status === 'approved' ? `<p class="ok-txt">${icon('check')}${t('chk.apDone', { who: esc(st.approvedBy || ''), when: st.approvedAt ? fTime(isoOf(st.approvedAt)) : '' })}</p>
              ${canApprove ? `<button type="button" class="btn sm ghost" id="chk-un">${t('chk.unapprove')}</button>` : ''}`
            : !canApprove ? `<p class="small muted">${t('chk.apOnly')}</p>`
            : errors ? `<p class="warn-txt">${icon('alert')}${t('chk.apFix', { n: errors })}</p>`
            : `${toAccept ? `<label class="ai-accept"><input type="checkbox" id="chk-acc"><span>${t('chk.apAccept', { n: toAccept })}</span></label>` : ''}
              <p class="small muted">${t('chk.apNote')}</p><button type="button" class="btn primary" id="chk-ap">${icon('check')}${t('chk.approve')}</button>`}
            <p class="small warn-txt" id="chk-apmsg"></p></section>`;
        const aiB = $('#chk-ai', box);
        if (aiB) aiB.onclick = async () => {
          aiB.disabled = true; $('#chk-aimsg', box).textContent = t('chk.aiRunning');
          try { check = (await api('POST', `/api/drafts/${st.id}/aicheck`, { text: text() })).check; draw(); }
          catch (x) { aiB.disabled = false; $('#chk-aimsg', box).innerHTML = `<span class="warn-txt">${esc(x.message)}</span>${['aiNotSet', 'aiNoKey'].includes(x.code) ? ` <a href="#/me">${t('ai.setUp')}</a>` : ''}`; }
        };
        const ap = $('#chk-ap', box);
        if (ap) ap.onclick = async () => {
          const acc = $('#chk-acc', box);
          if (acc && !acc.checked) { $('#chk-apmsg', box).textContent = t('err.draftAcceptWarnings'); return; }
          try {
            const r = await api('POST', `/api/drafts/${st.id}/approve`, { text: text(), accept: Boolean(acc && acc.checked) });
            Object.assign(st, { status: 'approved', approvedBy: r.approved_by_name, approvedAt: new Date().toISOString() });
            badge(); toast(t('chk.approvedToast')); draw();
          } catch (x) { $('#chk-apmsg', box).textContent = x.message; }
        };
        const un = $('#chk-un', box);
        if (un) un.onclick = async () => { await api('POST', `/api/drafts/${st.id}/unapprove`); st.status = 'checked'; badge(); draw(); };
      };
      try {
        const r = await api('POST', `/api/drafts/${st.id}/check`, { text: text() });
        check = r.check; st.status = r.status; badge(); draw();
      } catch (x) { box.innerHTML = `<p class="warn-txt">${esc(x.message)}</p>`; }
    }
    $('#ed-print', v).onclick = () => window.print();
    $('#ed-word', v).onclick = () => {
      const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
        <head><meta charset="utf-8"><title>${esc(titleText())}</title><style>
        @page { size: 21cm 29.7cm; margin: 2cm 4cm 2cm 4cm; }
        body { font-family: 'Times New Roman', 'Nirmala UI', Mangal, serif; font-size: 14pt; line-height: 1.5; }
        p { margin: 0 0 10pt; text-align: justify; } .d-head, .d-title, .d-subtitle, .d-sub, .d-vs { text-align: center; font-weight: bold; }
        .d-case { font-weight: bold; } .d-right { text-align: right; } table.d-cause { width: 100%; border-collapse: collapse; }
        td.d-lbl { text-align: right; vertical-align: bottom; width: 30%; white-space: nowrap; } .ph { color: #c00; }
        table.d-list { width: 100%; border-collapse: collapse; } table.d-list th, table.d-list td { border: 1px solid #000; padding: 4pt; vertical-align: top; }
        .d-break { page-break-before: always; } .d-sign div { margin-top: 12pt; }
        </style></head><body>${paper.innerHTML}</body></html>`;
      const blob = new Blob(['﻿', html], { type: 'application/msword' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${titleText().replace(/[\\/:*?"<>|]+/g, '-').slice(0, 120)}.doc`;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    };
    wireSide();
    paint();
    narrator(v, st, paper);
  }

  /** The case's drafting details: presiding officer, place, party labels and descriptions, property. */
  async function caseDraftingModal(caseId, after) {
    const r = await api('GET', `/api/cases/${caseId}`);
    const c = r.case, p = r.clientProfile || {};
    const fld = (k, label, type = 'text', ph = '') => (type === 'textarea'
      ? `<label>${label}<textarea name="${k}" rows="2" placeholder="${esc(ph)}">${esc(c[k] || '')}</textarea></label>`
      : `<label>${label}<input name="${k}" value="${esc(c[k] || '')}" placeholder="${esc(ph)}"></label>`);
    const m = modal(t('dr.caseDetails', { case: esc(c.case_no) }), `<form class="form" id="f-cd">
      <p class="muted small">${t('dr.caseDetailsNote')}</p>
      <fieldset><legend>${t('dr.courtGroup')}</legend>
        <div class="two">${fld('judge', t('dr.judge'), 'text', t('dr.judgePh'))}${fld('judge_hi', t('dr.judgeHi'))}</div>
        <div class="two">${fld('court_place', t('dr.place'), 'text', 'Raipur')}${fld('court_place_hi', t('dr.placeHi'), 'text', 'रायपुर')}</div>
        ${fld('heading', t('dr.headingOverride'), 'textarea', t('dr.headingPh'))}
      </fieldset>
      <fieldset><legend>${t('dr.partiesGroup')}</legend>
        <div class="two">${fld('pet_label', t('dr.petLabel'), 'text', 'Plaintiff')}${fld('resp_label', t('dr.respLabel'), 'text', 'Defendant')}</div>
        ${fld('pet_detail', t('dr.petDetail'), 'textarea', t('dr.detailPh'))}${fld('resp_detail', t('dr.respDetail'), 'textarea', t('dr.detailPh'))}
        <div class="two">${fld('property', t('dr.property'), 'textarea')}${fld('property_hi', t('dr.propertyHi'), 'textarea')}</div>${fld('relief', t('dr.relief'))}
      </fieldset>
      ${c.client_id ? `<fieldset><legend>${t('dr.clientGroup', { name: esc(c.client_name) })}</legend>
        <div class="two"><label>${t('dr.relation')}<select name="p_relation"><option value="">—</option>${['S/o', 'D/o', 'W/o', 'H/o'].map((x) => `<option ${p.relation === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
        <label>${t('dr.relative')}<input name="p_relative" value="${esc(p.relative || '')}"></label></div>
        <div class="two"><label>${t('dr.age')}<input name="p_age" inputmode="numeric" value="${esc(p.age || '')}"></label><label>${t('dr.occupation')}<input name="p_occupation" value="${esc(p.occupation || '')}"></label></div>
        <label>${t('dr.address')}<textarea name="p_address" rows="2">${esc(p.address || '')}</textarea></label>
        <label>${t('dr.addressHi')}<textarea name="p_address_hi" rows="2">${esc(p.address_hi || '')}</textarea></label>
        <label>${t('dr.capacity')}<input name="p_capacity" value="${esc(p.capacity || '')}" placeholder="${t('dr.capacityPh')}"></label>
      </fieldset>` : ''}
      <div class="row-end"><button type="button" class="btn ghost" data-close>${t('a.cancel')}</button><button class="btn primary">${t('a.save')}</button></div></form>`, { wide: true });
    $('#f-cd', m.el).onsubmit = async (e) => {
      e.preventDefault();
      const all = Object.fromEntries(new FormData(e.target));
      const caseFields = {}, prof = {};
      for (const [k, val] of Object.entries(all)) { if (k.startsWith('p_')) prof[k.slice(2)] = val; else caseFields[k] = val; }
      try {
        await api('PATCH', `/api/cases/${caseId}`, caseFields);
        if (c.client_id) await api('PATCH', `/api/people/${c.client_id}/profile`, prof);
        m.close();
        toast(t('dr.detailsSaved'));
        if (after) after();
      } catch (x) { toast(x.message); }
    };
  }

  /* --------------------------------------------------------- client: my cases --- */
  async function renderMyCases() {
    const v = shell('my', t('nav.mycases'));
    v.innerHTML = `<div class="loading">${t('loading')}</div>`;
    const r = await api('GET', '/api/cases?status=all');
    const hs = (await api('GET', `/api/hearings?from=${today()}&to=${D.add(today(), 60)}`)).hearings;
    const first = S.me.user.name.split(' ')[0];
    v.innerHTML = `<div class="my">
      <div class="my-head"><h2>${t('my.hello', { name: esc(first) })}</h2><p class="muted">${t('my.sub')}</p></div>
      ${r.cases.map((c) => { const n = hs.find((h) => h.case_id === c.id && h.status === 'scheduled'); return `<a class="my-case" href="#/case/${c.id}" style="--c:${esc(c.lawyer_color)}">
        <div class="mc-top"><div><p class="eyebrow">${esc(c.case_type)}</p><h3>${esc(c.case_no)}</h3><p>${esc(parties(c))}</p></div>${chip(esc(stageL(c.stage)), c.status === 'disposed' ? 'slate' : 'blue')}</div>
        ${n ? `<div class="mc-next"><div class="next-date"><span>${fmt(n.hearing_date, { month: 'short' })}</span><b>${fmt(n.hearing_date, { day: 'numeric' })}</b><small>${fmt(n.hearing_date, { weekday: 'short' })}</small></div>
          <div><small>${t('case.next')}</small><b>${relDay(n.hearing_date)}${n.hearing_time ? ` · ${esc(n.hearing_time)}` : ''}</b><span>${esc(c.court)}${n.court_hall ? ` · ${esc(n.court_hall)}` : ''}</span><span>${esc(purposeL(n.purpose))}</span></div>
          ${n.vc_link ? `<span class="vc-pill">${icon('video')}${t('h.vcAvailable')}</span>` : ''}</div>`
          : `<p class="muted">${c.status === 'disposed' ? t('case.disposedNote') : t('my.noDate')}</p>`}
        <div class="mc-foot"><span class="who"><i style="background:${esc(c.lawyer_color)}">${initials(c.lawyer_name)}</i><span>${esc(c.lawyer_name)}</span></span><span class="link">${t('my.open')} ${icon('right')}</span></div></a>`; }).join('') || empty(t('my.none'), 'cases')}
    </div>`;
  }

  /* ----------------------------------------------------------------- alerts --- */
  async function renderAlerts() {
    const v = shell('alerts', t('nav.alerts'));
    v.innerHTML = `<div class="loading">${t('loading')}</div>`;
    const r = await api('GET', '/api/notifications');
    const kindIcon = { digest: 'calendar', reminder: 'bell', missed: 'alert', escalation: 'alert', deadline: 'clock', moved: 'swap', hearing: 'calendar', document: 'doc', message: 'sms', assigned: 'user', request: 'shield', proxy: 'plane', away: 'plane' };
    v.innerHTML = `<div class="alerts">
      <div class="alerts-head"><p class="muted">${t('alerts.sub')}</p>${S.me.unread ? `<button class="btn sm" id="read-all">${icon('check')}${t('alerts.readAll')}</button>` : ''}</div>
      ${r.notifications.length ? `<ul class="nlist">${r.notifications.map((n) => { const ch = n.channels || {}; return `<li class="note ${n.read_at ? '' : 'unread'} k-${esc(n.kind)}">
        <span class="n-ic">${icon(kindIcon[n.kind] || 'bell')}</span>
        <div class="n-main">
          <a href="${esc(n.link || '#/alerts')}" data-read="${n.id}"><b>${esc(n.title)}</b></a>
          ${n.body ? `<p>${esc(n.body)}</p>` : ''}
          <div class="n-ch"><small>${ago(n.created_at)}</small>${chip(`${icon('bell')}${t('ch.inapp')}`, 'slate')}
            ${ch.push && ch.push.devices ? chip(`${icon('push')}${t('ch.push', { n: ch.push.ok })}`, ch.push.ok ? 'ok' : 'slate') : ''}
            ${ch.email ? `<button class="chip ${ch.email.ok ? 'ok' : ''}" data-prev="${n.id}" data-k="email">${icon('mail')}${t('ch.email')}</button>` : ''}
            ${ch.sms ? `<button class="chip amber" data-prev="${n.id}" data-k="sms">${icon('sms')}${t('ch.sms')}</button>` : ''}
            ${ch.whatsapp ? `<button class="chip amber" data-prev="${n.id}" data-k="whatsapp">${icon('wa')}${t('ch.wa')}</button>` : ''}</div>
          <div class="preview" id="pv-${n.id}" hidden></div>
        </div></li>`; }).join('')}</ul>` : empty(t('alerts.none'), 'bell')}
    </div>`;
    $$('[data-prev]', v).forEach((b) => { b.onclick = () => {
      const n = r.notifications.find((x) => String(x.id) === b.dataset.prev);
      const k = b.dataset.k, c = n.channels[k], box = $(`#pv-${n.id}`);
      const head = k === 'email' ? t(c.ok ? 'pv.email' : 'pv.emailHeld', { to: esc(c.to || '') }) :k === 'sms' ? t('pv.sms', { to: esc(c.to || '') }) : t('pv.wa', { to: esc(c.to || '') });
      const same = box.dataset.k === k && !box.hidden;
      box.hidden = same;
      box.dataset.k = k;
      box.innerHTML = `<p class="pv-head">${head}</p>${k === 'email' && c.subject ? `<p class="pv-subj">${esc(c.subject)}</p>` : ''}<pre class="pv-${k}">${esc(c.text || '')}</pre>`;
    }; });
    $$('[data-read]', v).forEach((a) => { a.addEventListener('click', () => { api('POST', '/api/notifications/read', { id: Number(a.dataset.read) }).catch(() => {}); }); });
    const ra = $('#read-all');
    if (ra) ra.onclick = async () => { await api('POST', '/api/notifications/read'); await loadMe(); renderAlerts(); };
  }

  /* -------------------------------------------------------------- me / data --- */
  /* ---------------------------------------------------------------- accounts (Pro) --- */
  // The chamber's accounts: what each client owes on each case and each service (work without a case), the price list,
  // invoices and receipts. Seen by the head of chamber, the clerk and the advocates the head allows; a client sees their own.
  const canBill = () => Boolean(S.me && S.me.user.billing && isStaff());
  const money = (p) => `${REG().symbol}${(Number(p || 0) / 100).toLocaleString(REG().locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const kindL = (k) => t(`bill.k.${k}`);
  const kindTone = { fee: 'blue', service: 'blue', expense: 'amber', platform: 'slate', credit: 'green', payment: 'green' };
  const totalsHtml = (tt) => `<div class="bill-tiles">
      <div><small>${t('bill.charged')}</small><b>${money(tt.charged)}</b>${tt.expenses ? `<span>${t('bill.ofWhichExp', { x: money(tt.expenses) })}</span>` : ''}</div>
      <div><small>${t('bill.paid')}</small><b>${money(tt.paid + tt.credits)}</b>${tt.credits ? `<span>${t('bill.ofWhichCredit', { x: money(tt.credits) })}</span>` : ''}</div>
      <div class="${tt.balance > 0 ? 'due' : 'clear'}"><small>${tt.balance >= 0 ? t('bill.balance') : t('bill.advance')}</small><b>${money(Math.abs(tt.balance))}</b></div>
      ${tt.included ? `<div><small>${t('bill.included')}</small><b>${money(tt.included)}</b><span>${t('bill.includedNote')}</span></div>` : ''}</div>`;
  const lineRow = (l, staff) => `<tr class="${l.void ? 'void' : ''}">
      <td>${fmt(l.on_date, { day: 'numeric', month: 'short' })}</td>
      <td><b>${esc(l.description)}</b>${chip(kindL(l.kind), kindTone[l.kind])}${l.void ? ` <small class="warn-txt">${t('bill.voided', { r: esc(l.void_reason || '') })}</small>` : ''}
        ${l.kind === 'payment' ? `<small class="muted">${t(`bill.m.${l.method || 'other'}`)}${l.reference && staff ? ` · ${esc(l.reference)}` : ''}</small>` : ''}
        ${l.invoice_no ? `<small class="muted">${esc(l.invoice_no)}</small>` : ''}${staff && l.by ? `<small class="muted">${esc(l.by)}</small>` : ''}</td>
      <td class="num">${l.qty !== 1 ? `${l.qty} × ${money(l.rate)}` : ''}</td>
      <td class="num">${l.included ? `<span class="muted">${t('bill.inc')}</span>` : `${['payment', 'credit'].includes(l.kind) ? '−' : ''}${money(l.amount)}`}</td>
      <td class="acts">${l.proof ? `<a href="/api/billing/lines/${l.id}/proof" target="_blank" rel="noopener" title="${t('bill.proof')}">${icon('img')}</a>` : ''}
        ${l.receipt_no && !l.void ? `<a href="/api/billing/receipts/${l.id}.pdf" target="_blank" rel="noopener" title="${t('bill.receipt')} ${esc(l.receipt_no)}">${icon('doc')}</a>` : ''}
        ${staff && !l.void && !l.invoice_id ? `<button type="button" class="btn sm ghost" data-void="${l.id}" title="${t('bill.void')}">✕</button>` : ''}</td></tr>`;
  const linesTable = (ls, staff) => (ls.length ? `<div class="table-wrap"><table class="bill-lines"><thead><tr><th>${t('bill.date')}</th><th>${t('bill.item')}</th><th></th><th class="num">${t('bill.amount')}</th><th></th></tr></thead>
      <tbody>${ls.map((l) => lineRow(l, staff)).join('')}</tbody></table></div>` : `<p class="muted small">${t('bill.noLines')}</p>`);

  async function renderAccounts(sub, subId) {
    const v = shell('accounts', t(isClient() ? 'nav.myaccounts' : 'nav.accounts'));
    if (!isPro()) { v.innerHTML = upgradeHtml(); return; }
    v.innerHTML = `<div class="loading">${t('loading')}</div>`;
    if (isClient()) return renderMyAccounts(v);
    if (sub === 'client') return renderBillClient(v, Number(subId));
    const r = await api('GET', '/api/billing/clients');
    const owing = r.clients.filter((c) => c.balance > 0).sort((a, b) => b.balance - a.balance);
    const sum = (k) => r.clients.reduce((s, c) => s + c[k], 0);
    const isHead = S.me.user.role === 'senior';
    v.innerHTML = `<div class="bill-page">
      <section class="card"><header class="spot-h"><h3>${icon('wallet')}${t('bill.overview')}</h3>
        <button type="button" class="btn sm primary" id="new-matter">${icon('plus')}${t('bill.newMatter')}</button></header>
        ${totalsHtml({ charged: sum('charged'), paid: sum('paid'), credits: sum('credits'), balance: sum('balance'), included: 0, expenses: sum('expenses') })}</section>
      <section class="card"><header class="spot-h"><h3>${icon('user')}${t('bill.clients')}</h3><input type="search" id="bill-q" placeholder="${t('bill.search')}"></header>
        <ul class="bill-clients" id="bill-list">${(owing.length ? [...owing, ...r.clients.filter((c) => c.balance <= 0)] : r.clients).map((c) => `<li data-n="${esc(c.name.toLowerCase())}">
          <a href="#/accounts/client/${c.id}"><b>${esc(c.name)}</b><small>${t('bill.nCases', { n: c.cases })}${c.matters ? ` · ${t('bill.nMatters', { n: c.matters })}` : ''}</small>
          <span class="${c.balance > 0 ? 'due' : 'muted'}">${c.balance > 0 ? money(c.balance) : c.charged ? t('bill.settled') : '—'}</span></a></li>`).join('')}</ul></section>
      <section class="card" id="bill-report"></section>
      <section class="card" id="bill-outsource"></section>
      <section class="card" id="bill-payouts"></section>
      <section class="card" id="bill-upi"></section>
      ${isHead ? '<section class="card" id="bill-items"></section><section class="card" id="bill-people"></section>' : ''}
    </div>`;
    $('#bill-q', v).oninput = (e) => { const q = e.target.value.toLowerCase(); $$('#bill-list li', v).forEach((li) => { li.hidden = q && !li.dataset.n.includes(q); }); };
    $('#new-matter', v).onclick = () => newMatterModal(r.clients);
    drawReport($('#bill-report', v)); drawOutsource($('#bill-outsource', v), () => { drawPayouts($('#bill-payouts', v)); drawReport($('#bill-report', v)); }); drawPayouts($('#bill-payouts', v)); drawUpi($('#bill-upi', v), isHead);
    if (isHead) { drawItems($('#bill-items', v)); drawBillPeople($('#bill-people', v)); }
  }
  function newMatterModal(clients, clientId) {
    const m = modal(t('bill.newMatter'), `<form class="form" id="f-matter">
      <label>${t('bill.service')}<select name="service">${['spot', 'copies', 'retrieval', 'notice_serve', 'notice_reply', 'consultation', 'other'].map((x) => `<option value="${x}">${t(`bill.s.${x}`)}</option>`).join('')}</select></label>
      <label>${t('bill.matterTitle')}<input name="title" required maxlength="200" placeholder="${t('bill.matterPh')}"></label>
      <label>${t('bill.client')}<select name="client_id"><option value="">${t('bill.newClient')}</option>${clients.map((c) => `<option value="${c.id}" ${c.id === clientId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      <div class="two nc"><label>${t('bill.ncName')}<input name="name" maxlength="120"></label><label>${t('f.mobile')}<input name="phone" type="tel" inputmode="numeric" placeholder="${t('f.mobilePh')}"></label></div>
      <p class="small muted nc">${t('bill.ncNote')}</p>
      <div class="row-end"><button class="btn primary">${t('a.save')}</button></div></form>`);
    const f = $('#f-matter', m.el);
    const sync = () => $$('.nc', m.el).forEach((x) => { x.hidden = Boolean(f.client_id.value); });
    f.client_id.onchange = sync; sync();
    f.onsubmit = async (e) => {
      e.preventDefault();
      try {
        const res = await api('POST', '/api/billing/matters', { service: f.service.value, title: f.title.value, client_id: f.client_id.value || undefined, name: f.name.value, phone: f.phone.value });
        m.close(); go(`#/account/matter/${res.id}`);
      } catch (x) { toast(x.message); }
    };
  }
  async function renderBillClient(v, id) {
    const r = await api('GET', `/api/billing/clients/${id}`);
    const row = (href, title, sub, tt) => `<li><a href="${href}"><b>${esc(title)}</b><small>${sub}</small><span class="${tt.balance > 0 ? 'due' : 'muted'}">${tt.balance > 0 ? money(tt.balance) : tt.charged ? t('bill.settled') : '—'}</span></a></li>`;
    v.innerHTML = `<div class="bill-page">
      <a class="back" href="#/accounts">${icon('left')}${t('nav.accounts')}</a>
      <section class="card"><header class="spot-h"><h3>${icon('user')}${esc(r.client.name)}</h3><small class="muted">${esc(r.client.phone || '')}</small></header>${totalsHtml(r.totals)}</section>
      <section class="card"><header class="spot-h"><h3>${icon('cases')}${t('bill.casesH')}</h3></header>
        <ul class="bill-clients">${r.cases.map((c) => row(`#/account/case/${c.id}`, c.case_no, `${esc(c.petitioner)} ${t('vs')} ${esc(c.respondent)}`, c.totals)).join('') || `<li class="muted small">${t('bill.none')}</li>`}</ul></section>
      <section class="card"><header class="spot-h"><h3>${icon('wallet')}${t('bill.mattersH')}</h3><button type="button" class="btn sm" id="nm">${icon('plus')}${t('bill.newMatter')}</button></header>
        <ul class="bill-clients">${r.matters.map((m) => row(`#/account/matter/${m.id}`, m.title, `${t(`bill.s.${m.service}`)}${m.status === 'closed' ? ` · ${t('bill.closed')}` : ''}`, m.totals)).join('') || `<li class="muted small">${t('bill.none')}</li>`}</ul></section></div>`;
    $('#nm', v).onclick = () => newMatterModal([r.client], r.client.id);
  }

  async function renderAccount(type, id) {
    const v = shell('accounts', t('nav.accounts'));
    if (!isPro()) { v.innerHTML = upgradeHtml(); return; }
    const q = `${type === 'matter' ? 'matter' : 'case'}=${Number(id)}`;
    const [a, items] = await Promise.all([api('GET', `/api/billing/account?${q}`), api('GET', '/api/billing/items')]);
    const open = a.lines.filter((l) => !l.void && !l.invoice_id && !['payment', 'credit'].includes(l.kind));
    const items1 = items.items.filter((i) => i.active);
    v.innerHTML = `<div class="bill-page">
      <a class="back" href="#/accounts/client/${a.client.id}">${icon('left')}${esc(a.client.name)}</a>
      <section class="card"><header class="spot-h"><div><h3>${icon(a.type === 'case' ? 'cases' : 'wallet')}${esc(a.title)}</h3>
          <small class="muted">${a.type === 'matter' ? `${t(`bill.s.${a.service}`)} · ` : ''}${esc(a.client.name)}</small></div>
          ${a.type === 'case' ? `<a class="btn sm ghost" href="#/case/${a.id}">${t('bill.openCase')}</a>` : ''}</header>
        ${totalsHtml(a.totals)}</section>
      ${type === 'case' ? '<section class="card" id="bill-sugg" hidden></section>' : ''}
      <section class="card"><header class="spot-h"><h3>${icon('doc')}${t('bill.lines')}</h3>
          <div class="row">${open.length ? `<button type="button" class="btn sm primary" id="mk-inv">${t('bill.makeInvoice', { n: open.length })}</button>` : ''}</div></header>
        ${linesTable(a.lines, true)}
        ${a.invoices.length ? `<p class="small">${t('bill.invoices')}: ${a.invoices.map((i) => `<a href="/api/billing/invoices/${i.id}.pdf" target="_blank" rel="noopener">${esc(i.no)}</a> (${money(i.total)})`).join(' · ')}</p>` : ''}</section>
      <div class="spot-two">
        <section class="card"><h3>${icon('plus')}${t('bill.addCharge')}</h3>
          <form class="form" id="f-charge">
            <label>${t('bill.fromList')}<select name="item_id"><option value="">${t('bill.custom')}</option>${['fee', 'service', 'expense', 'platform'].map((k) => `<optgroup label="${kindL(k)}">${items1.filter((i) => i.kind === k)
              .map((i) => `<option value="${i.id}">${esc(S.lang === 'hi' && i.name_hi ? i.name_hi : i.name)}${i.rate ? ` · ${money(i.rate)}` : ''}${i.unit ? ` ${esc(i.unit)}` : ''}</option>`).join('')}</optgroup>`).join('')}</select></label>
            <div class="two"><label>${t('bill.kind')}<select name="kind">${['fee', 'service', 'expense', 'platform', 'credit'].map((k) => `<option value="${k}">${kindL(k)}</option>`).join('')}</select></label>
              <label>${t('bill.date')}<input type="date" name="on_date" value="${today()}"></label></div>
            <label>${t('bill.desc')}<input name="description" required maxlength="300"></label>
            <div class="two"><label>${t('bill.qty')}<input name="qty" type="number" min="0.01" step="0.01" value="1"></label><label>${t('bill.rate')}<input name="rate" inputmode="decimal" required placeholder="0.00"></label></div>
            <label class="ai-accept"><input type="checkbox" name="included"><span>${t('bill.incLabel')}</span></label>
            <label>${t('bill.proofL')}<input type="file" name="proof" accept="image/jpeg,image/png,application/pdf"></label>
            <input type="hidden" name="ref" value="">
            <div class="row-end"><button class="btn primary">${t('bill.addBtn')}</button></div></form></section>
        <section class="card"><h3>${icon('check')}${t('bill.addPayment')}</h3>
          <form class="form" id="f-pay">
            <div class="two"><label>${t('bill.amount')}<input name="rate" inputmode="decimal" required placeholder="0.00" value="${a.totals.balance > 0 ? (a.totals.balance / 100).toFixed(2) : ''}"></label>
              <label>${t('bill.date')}<input type="date" name="on_date" value="${today()}"></label></div>
            <div class="two"><label>${t('bill.method')}<select name="method">${['upi', 'cash', 'bank', 'cheque', 'card', 'other'].map((x) => `<option value="${x}">${t(`bill.m.${x}`)}</option>`).join('')}</select></label>
              <label>${t('bill.ref')}<input name="reference" maxlength="120" placeholder="${t('bill.refPh')}"></label></div>
            <label>${t('bill.desc')}<input name="description" required maxlength="300" value="${t('bill.payDefault')}"></label>
            <div class="row-end"><button class="btn primary">${t('bill.payBtn')}</button></div></form></section>
      </div></div>`;
    const fc = $('#f-charge', v);
    fc.item_id.onchange = () => {
      const it = items1.find((i) => String(i.id) === fc.item_id.value);
      if (!it) return;
      fc.kind.value = it.kind; fc.description.value = S.lang === 'hi' && it.name_hi ? it.name_hi : it.name;
      fc.rate.value = it.rate ? (it.rate / 100).toFixed(2) : ''; fc.included.checked = Boolean(it.included);
      if (!it.rate) fc.rate.focus();
    };
    const send = async (f, extra) => {
      const fd = new FormData(f);
      fd.set(type === 'matter' ? 'matter' : 'case', String(id));
      for (const [k, val] of Object.entries(extra)) fd.set(k, val);
      if (fd.get('proof') && !fd.get('proof').size) fd.delete('proof');
      try { const res = await api('POST', '/api/billing/lines', fd, true); toast(res.receipt_no ? t('bill.paidToast', { r: res.receipt_no }) : t('bill.addedToast')); renderAccount(type, id); } catch (x) { toast(x.message); }
    };
    fc.onsubmit = (e) => { e.preventDefault(); send(fc, { included: fc.included.checked ? 'true' : 'false' }); };
    const sg = $('#bill-sugg', v);
    if (sg) (async () => {
      const r = await api('GET', `/api/billing/suggestions?case=${Number(id)}`);
      if (!r.suggestions.length) return;
      sg.hidden = false;
      sg.innerHTML = `<header class="spot-h"><h3>${icon('alert')}${t('bill.suggH')}</h3><small class="muted">${t('bill.suggN', { n: r.suggestions.length })}</small></header>
        <p class="small muted">${t('bill.suggNote')}</p>
        <ul class="bill-sugg">${r.suggestions.map((x, i) => `<li><div><b>${esc(x.description)}</b><small class="muted">${fmt(x.on_date, { day: 'numeric', month: 'short', year: 'numeric' })} · ${kindL(x.kind)}</small></div>
          <span>${x.rate ? money(x.rate) : `<span class="muted">${t('bill.setRate')}</span>`}</span>
          <div class="row"><button type="button" class="btn sm primary" data-sadd="${i}">${t('bill.suggAdd')}</button><button type="button" class="btn sm ghost" data-sno="${i}">${t('bill.suggNo')}</button></div></li>`).join('')}</ul>`;
      $$('[data-sadd]', sg).forEach((b) => { b.onclick = async () => {
        const x = r.suggestions[Number(b.dataset.sadd)];
        if (!x.rate) {   // no rate in the price list: fill the form, the advocate types the amount
          fc.kind.value = x.kind; fc.description.value = x.description; fc.on_date.value = x.on_date; fc.rate.value = ''; fc.ref.value = x.ref;
          if (x.item_id) fc.item_id.value = String(x.item_id);
          fc.scrollIntoView({ block: 'start', behavior: 'smooth' }); fc.rate.focus(); return;
        }
        const fd = new FormData();
        for (const [k, val] of Object.entries({ case: id, kind: x.kind, description: x.description, rate: (x.rate / 100).toFixed(2), on_date: x.on_date, ref: x.ref, item_id: x.item_id || '' })) fd.set(k, String(val));
        try { await api('POST', '/api/billing/lines', fd, true); toast(t('bill.addedToast')); renderAccount(type, id); } catch (y) { toast(y.message); }
      }; });
      $$('[data-sno]', sg).forEach((b) => { b.onclick = async () => {
        await api('POST', '/api/billing/suggestions/dismiss', { case: Number(id), ref: r.suggestions[Number(b.dataset.sno)].ref });
        b.closest('li').remove();
        if (!$('li', sg)) sg.hidden = true;
      }; });
    })();
    const fp = $('#f-pay', v);
    fp.onsubmit = (e) => { e.preventDefault(); send(fp, { kind: 'payment' }); };
    const mi = $('#mk-inv', v);
    if (mi) mi.onclick = async () => {
      if (!confirm(t('bill.invConfirm', { n: open.length }))) return;
      try { const res = await api('POST', '/api/billing/invoices', { [type === 'matter' ? 'matter' : 'case']: Number(id) }); toast(t('bill.invToast', { no: res.no })); window.open(`/api/billing/invoices/${res.id}.pdf`, '_blank'); renderAccount(type, id); } catch (x) { toast(x.message); }
    };
    $$('[data-void]', v).forEach((b) => { b.onclick = async () => {
      const reason = prompt(t('bill.voidWhy'));
      if (!reason || !reason.trim()) return;
      try { await api('POST', `/api/billing/lines/${b.dataset.void}/void`, { reason }); renderAccount(type, id); } catch (x) { toast(x.message); }
    }; });
  }

  async function drawItems(el) {
    const r = await api('GET', '/api/billing/items');
    el.innerHTML = `<header class="spot-h"><h3>${icon('star')}${t('bill.priceList')}</h3><button type="button" class="btn sm" id="it-add">${icon('plus')}${t('bill.addItem')}</button></header>
      <p class="small muted">${t('bill.priceNote')}</p>
      <div class="table-wrap"><table class="bill-lines"><tbody>${r.items.map((i) => `<tr class="${i.active ? '' : 'void'}"><td><b>${esc(i.name)}</b>${i.name_hi ? `<small class="muted">${esc(i.name_hi)}</small>` : ''}</td>
        <td>${chip(kindL(i.kind), kindTone[i.kind])}</td><td class="num">${i.rate ? money(i.rate) : `<span class="muted">${t('bill.asPaid')}</span>`}${i.unit ? ` <small class="muted">${esc(i.unit)}</small>` : ''}</td>
        <td class="acts"><button type="button" class="btn sm ghost" data-it="${i.id}">${icon('edit')}</button></td></tr>`).join('')}</tbody></table></div>`;
    const edit = (it) => {
      const m = modal(t(it ? 'bill.editItem' : 'bill.addItem'), `<form class="form" id="f-it">
        <div class="two"><label>${t('bill.kind')}<select name="kind">${['fee', 'service', 'expense', 'platform'].map((k) => `<option value="${k}" ${it && it.kind === k ? 'selected' : ''}>${kindL(k)}</option>`).join('')}</select></label>
          <label>${t('bill.rate')}<input name="rate" inputmode="decimal" value="${it ? (it.rate / 100).toFixed(2) : ''}" placeholder="${t('bill.zeroAsPaid')}"></label></div>
        <label>${t('bill.itemName')}<input name="name" required maxlength="160" value="${esc(it ? it.name : '')}"></label>
        <label>${t('bill.itemNameHi')}<input name="name_hi" maxlength="160" value="${esc(it && it.name_hi ? it.name_hi : '')}"></label>
        <label>${t('bill.unit')}<input name="unit" maxlength="40" value="${esc(it && it.unit ? it.unit : '')}" placeholder="${t('bill.unitPh')}"></label>
        <label class="ai-accept"><input type="checkbox" name="included" ${it && it.included ? 'checked' : ''}><span>${t('bill.incDefault')}</span></label>
        ${it ? `<label class="ai-accept"><input type="checkbox" name="active" ${it.active ? 'checked' : ''}><span>${t('bill.inUse')}</span></label>` : ''}
        <div class="row-end"><button class="btn primary">${t('a.save')}</button></div></form>`);
      const f = $('#f-it', m.el);
      f.onsubmit = async (e) => {
        e.preventDefault();
        const body = { kind: f.kind.value, rate: f.rate.value || 0, name: f.name.value, name_hi: f.name_hi.value, unit: f.unit.value, included: f.included.checked, active: f.active ? f.active.checked : true };
        try { await api(it ? 'PATCH' : 'POST', it ? `/api/billing/items/${it.id}` : '/api/billing/items', body); m.close(); drawItems(el); } catch (x) { toast(x.message); }
      };
    };
    $('#it-add', el).onclick = () => edit(null);
    $$('[data-it]', el).forEach((b) => { b.onclick = () => edit(r.items.find((i) => String(i.id) === b.dataset.it)); });
  }
  async function drawBillPeople(el) {
    const r = await api('GET', '/api/billing/people');
    el.innerHTML = `<header class="spot-h"><h3>${icon('shield')}${t('bill.access')}</h3></header><p class="small muted">${t('bill.accessNote')}</p>
      <div class="toggles">${r.people.map((p) => `<label class="switch"><input type="checkbox" data-bp="${p.id}" ${p.billing ? 'checked' : ''} ${p.role === 'clerk' ? 'disabled' : ''}><span></span>${esc(p.name)} <small class="muted">${esc(roleL(p.role))}</small></label>`).join('')}</div>`;
    $$('[data-bp]', el).forEach((cb) => { cb.onchange = async () => { await api('PUT', `/api/billing/people/${cb.dataset.bp}`, { billing: cb.checked }); toast(t('me.saved')); }; });
  }

  async function drawReport(el) {
    const r = await api('GET', '/api/billing/report');
    const max = Math.max(1, ...r.months.map((m) => Math.max(m.charged, m.collected)));
    el.innerHTML = `<header class="spot-h"><h3>${icon('dashboard')}${t('bill.reportH')}</h3><a class="btn sm" href="/api/billing/export.csv">${icon('download')}${t('bill.csv')}</a></header>
      <div class="table-wrap"><table class="bill-lines bill-months"><thead><tr><th>${t('bill.month')}</th><th class="num">${t('bill.charged')}</th><th class="num">${t('bill.collected')}</th><th class="num">${t('bill.paidOut')}</th></tr></thead>
      <tbody>${r.months.slice().reverse().map((m) => `<tr><td>${fmt(`${m.month}-01`, { month: 'short', year: 'numeric' })}</td><td class="num">${m.charged ? money(m.charged) : '—'}</td>
        <td class="num"><span class="bar" style="--w:${Math.round((m.collected / max) * 100)}%"></span>${m.collected ? money(m.collected) : '—'}</td><td class="num">${m.paidOut ? money(m.paidOut) : '—'}</td></tr>`).join('')}</tbody></table></div>
      ${r.unbilled.length ? `<h4 class="tp-h">${t('bill.unbilledH')}</h4><ul class="bill-clients">${r.unbilled.map((l) => `<li><a href="#/account/${l.case_id ? 'case' : 'matter'}/${l.case_id || l.matter_id}">
        <b>${esc(l.description)}</b><small>${esc(l.case_no || l.title || '')} · ${fmt(l.on_date, { day: 'numeric', month: 'short' })}</small><span class="due">${money(l.amount)}</span></a></li>`).join('')}</ul>` : ''}`;
  }
  // Outsource: what each job outside the chamber costs, what has been paid to the professional, and what is charged on to the client
  async function drawOutsource(el, after) {
    const r = await api('GET', '/api/billing/outsource');
    await svcTypes().catch(() => null);
    const T = r.totals;
    const row = (j) => `<tr><td><b>${esc(j.title)}</b>
        <small class="muted">${j.kind === 'svc' ? esc(SVC ? svcL(svcType(j.svc_kind)) : j.label) : t(j.kind === 'spot' ? 'os.spot' : 'os.copy')} · ${j.payee ? `${icon('user')}${esc(j.payee)}` : `<span class="warn-txt">${t('os.noPayee')}</span>`}
          · ${j.case_id ? `${icon('cases')}${esc(j.case_no || '')}${j.client ? ` (${esc(j.client)})` : ''}` : t('cp.independent')}</small></td>
      <td class="num">${j.owed ? money(j.owed) : `<span class="muted">${t('os.noFee')}</span>`}${j.costs ? `<small class="muted">${t('os.feeCosts', { f: money(j.fee), c: money(j.costs) })}</small>` : ''}</td>
      <td class="num">${money(j.paid)}${j.due ? `<small class="due">${t('os.dueX', { x: money(j.due) })}</small>` : j.owed ? `<small class="ok-txt">${t('os.settled')}</small>` : ''}</td>
      <td class="num">${j.case_id ? money(j.charged) : '<span class="muted">—</span>'}</td>
      <td class="acts"><button type="button" class="btn sm ghost" data-osfee="${j.key}">${t('os.setFee')}</button>
        ${j.due && j.payee ? `<button type="button" class="btn sm" data-ospay="${j.key}">${t('os.pay')}</button>` : ''}
        ${j.case_id && j.owed > j.charged ? `<button type="button" class="btn sm ghost" data-oscharge="${j.key}">${t('os.charge')}</button>` : ''}</td></tr>`;
    el.innerHTML = `<header class="spot-h"><h3>${icon('search')}${t('os.title')}</h3><a class="btn sm ghost" href="#/outsource">${t('nav.detective')}</a></header>
      <p class="small muted">${t('os.note')}</p>
      <div class="os-kpis"><div><small>${t('os.k.owed')}</small><b>${money(T.owed)}</b></div><div><small>${t('os.k.paid')}</small><b>${money(T.paid)}</b></div>
        <div><small>${t('os.k.due')}</small><b class="${T.due ? 'due' : ''}">${money(T.due)}</b></div><div><small>${t('os.k.charged')}</small><b>${money(T.charged)}</b></div></div>
      ${r.jobs.length ? `<div class="table-wrap"><table class="bill-lines os-t"><thead><tr><th>${t('os.c.job')}</th><th class="num">${t('os.c.owed')}</th><th class="num">${t('os.c.paid')}</th>
        <th class="num">${t('os.c.charged')}</th><th></th></tr></thead><tbody>${r.jobs.map(row).join('')}</tbody></table></div>` : `<p class="muted small">${t('os.none')}</p>`}`;
    const job = (k) => r.jobs.find((x) => x.key === k);
    const url = (j) => `/api/billing/outsource/${j.kind}/${j.id}`;
    const rs = (p) => (p ? (p / 100).toFixed(2) : '');
    const refresh = () => { drawOutsource(el, after); if (after) after(); };
    $$('[data-osfee]', el).forEach((b) => { b.onclick = () => {
      const j = job(b.dataset.osfee);
      const m = modal(t('os.setFee'), `<form class="form" id="f-os"><p class="small"><b>${esc(j.title)}</b></p>
        <label>${t('bill.payee')}<select name="payee_id"><option value="">${t('bill.payeeOther')}</option>${r.people.map((p) => `<option value="${p.id}" ${p.id === j.payee_id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
        <label class="po-name">${t('bill.payeeName')}<input name="payee_name" maxlength="120" value="${esc(j.payee_id ? '' : j.payee || '')}"></label>
        <div class="two"><label>${t('os.fee')}<input name="fee" inputmode="decimal" value="${rs(j.fee)}" placeholder="500"></label>
          <label>${t('os.costs')}<input name="costs" inputmode="decimal" value="${rs(j.costs)}" placeholder="120"></label></div>
        <p class="small muted">${t('os.feeNote')}</p>
        <div class="row-end"><button class="btn primary">${t('a.save')}</button></div></form>`);
      const f = $('#f-os', m.el);
      const sync = () => { $('.po-name', m.el).hidden = Boolean(f.payee_id.value); };
      f.payee_id.onchange = sync; sync();
      f.onsubmit = async (e) => { e.preventDefault(); try { await api('PUT', url(j), Object.fromEntries(new FormData(f))); m.close(); refresh(); } catch (x) { toast(x.message); } };
    }; });
    $$('[data-ospay]', el).forEach((b) => { b.onclick = () => {
      const j = job(b.dataset.ospay);
      const m = modal(t('os.pay'), `<form class="form" id="f-ospay"><p class="small">${t('os.payTo', { p: esc(j.payee), job: esc(j.title) })}</p>
        <div class="two"><label>${t('bill.amount')}<input name="amount" inputmode="decimal" required value="${rs(j.due)}"></label><label>${t('bill.date')}<input type="date" name="on_date" value="${today()}"></label></div>
        <div class="two"><label>${t('bill.method')}<select name="method">${['cash', 'upi', 'bank', 'cheque', 'other'].map((x) => `<option value="${x}">${t(`bill.m.${x}`)}</option>`).join('')}</select></label>
          <label>${t('bill.ref')}<input name="reference" maxlength="120"></label></div>
        <div class="row-end"><button class="btn primary">${t('os.pay')}</button></div></form>`);
      $('#f-ospay', m.el).onsubmit = async (e) => { e.preventDefault(); try { await api('POST', `${url(j)}/pay`, Object.fromEntries(new FormData(e.target))); m.close(); toast(t('os.paid')); refresh(); } catch (x) { toast(x.message); } };
    }; });
    $$('[data-oscharge]', el).forEach((b) => { b.onclick = () => {
      const j = job(b.dataset.oscharge);
      const m = modal(t('os.charge'), `<form class="form" id="f-osch"><p class="small">${t('os.chargeTo', { c: esc(j.case_no || ''), cl: esc(j.client || '') })}</p>
        <label>${t('bill.amount')}<input name="amount" inputmode="decimal" required value="${rs(j.owed - j.charged)}"></label>
        <p class="small muted">${t('os.chargeNote')}</p>
        <div class="row-end"><button class="btn primary">${t('os.charge')}</button></div></form>`);
      $('#f-osch', m.el).onsubmit = async (e) => { e.preventDefault(); try { await api('POST', `${url(j)}/charge`, Object.fromEntries(new FormData(e.target))); m.close(); toast(t('os.charged')); refresh(); } catch (x) { toast(x.message); } };
    }; });
  }
  async function drawPayouts(el) {
    const r = await api('GET', '/api/billing/payouts');
    el.innerHTML = `<header class="spot-h"><h3>${icon('user')}${t('bill.payoutsH')}</h3><button type="button" class="btn sm" id="po-add">${icon('plus')}${t('bill.payoutAdd')}</button></header>
      <p class="small muted">${t('bill.payoutsNote')}</p>
      ${r.payouts.length ? `<div class="table-wrap"><table class="bill-lines"><tbody>${r.payouts.map((p) => `<tr class="${p.void ? 'void' : ''}"><td>${fmt(p.on_date, { day: 'numeric', month: 'short' })}</td>
        <td><b>${esc(p.payee_name)}</b><small class="muted">${esc(p.description)}${p.case_no ? ` · ${esc(p.case_no)}` : ''}</small>${p.void ? `<small class="warn-txt">${t('bill.voided', { r: esc(p.void_reason || '') })}</small>` : ''}</td>
        <td class="num">${money(p.amount)}<small class="muted">${t(`bill.m.${p.method || 'other'}`)}</small></td>
        <td class="acts">${p.void ? '' : `<button type="button" class="btn sm ghost" data-povoid="${p.id}" title="${t('bill.void')}">✕</button>`}</td></tr>`).join('')}</tbody></table></div>` : `<p class="muted small">${t('bill.none')}</p>`}`;
    $('#po-add', el).onclick = async () => {
      const cs = (await api('GET', '/api/cases?status=active')).cases;
      const m = modal(t('bill.payoutAdd'), `<form class="form" id="f-po">
        <label>${t('bill.payee')}<select name="payee_id"><option value="">${t('bill.payeeOther')}</option>${r.people.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label>
        <label class="po-name">${t('bill.payeeName')}<input name="payee_name" maxlength="120"></label>
        <label>${t('bill.payoutFor')}<input name="description" required maxlength="300" placeholder="${t('bill.payoutPh')}"></label>
        <label>${t('bill.payoutCase')}<select name="case_id"><option value="">—</option>${cs.map((c) => `<option value="${c.id}">${esc(c.case_no)}</option>`).join('')}</select></label>
        <div class="two"><label>${t('bill.amount')}<input name="amount" inputmode="decimal" required></label><label>${t('bill.date')}<input type="date" name="on_date" value="${today()}"></label></div>
        <div class="two"><label>${t('bill.method')}<select name="method">${['cash', 'upi', 'bank', 'cheque', 'other'].map((x) => `<option value="${x}">${t(`bill.m.${x}`)}</option>`).join('')}</select></label>
          <label>${t('bill.ref')}<input name="reference" maxlength="120"></label></div>
        <div class="row-end"><button class="btn primary">${t('a.save')}</button></div></form>`);
      const f = $('#f-po', m.el);
      const sync = () => { $('.po-name', m.el).hidden = Boolean(f.payee_id.value); };
      f.payee_id.onchange = sync; sync();
      f.onsubmit = async (e) => {
        e.preventDefault();
        try { await api('POST', '/api/billing/payouts', Object.fromEntries(new FormData(f))); m.close(); drawPayouts(el); toast(t('bill.addedToast')); } catch (x) { toast(x.message); }
      };
    };
    $$('[data-povoid]', el).forEach((b) => { b.onclick = async () => {
      const reason = prompt(t('bill.voidWhy'));
      if (!reason || !reason.trim()) return;
      await api('POST', `/api/billing/payouts/${b.dataset.povoid}/void`, { reason }); drawPayouts(el);
    }; });
  }
  async function drawUpi(el, isHead) {
    const r = await api('GET', '/api/billing/upi');
    el.innerHTML = `<header class="spot-h"><h3>${icon('wallet')}${t('bill.upiH')}</h3>${r.upi_id ? chip(t('ai.ready'), 'ok') : chip(t('ai.notSet'), 'slate')}</header>
      <p class="small muted">${t('bill.upiNote')}</p>
      ${isHead ? `<form class="form" id="f-upi"><div class="two"><label>${t('bill.upiId')}<input name="upi_id" value="${esc(r.upi_id)}" placeholder="name@okhdfcbank" spellcheck="false" autocomplete="off"></label>
        <label>${t('bill.upiName')}<input name="upi_name" value="${esc(r.upi_name)}" maxlength="80"></label></div>
        <div class="row-end"><button class="btn sm primary">${t('a.save')}</button></div></form>` : `<p><b>${esc(r.upi_id || '—')}</b> ${esc(r.upi_name)}</p>`}`;
    const f = $('#f-upi', el);
    if (f) f.onsubmit = async (e) => { e.preventDefault(); try { await api('PUT', '/api/billing/upi', Object.fromEntries(new FormData(f))); toast(t('me.saved')); drawUpi(el, isHead); } catch (x) { toast(x.message); } };
  }

  // the client's own accounts: each case, each service, and everything together
  async function renderMyAccounts(v) {
    const r = await api('GET', '/api/my/accounts');
    v.innerHTML = `<div class="bill-page">
      <section class="card"><header class="spot-h"><h3>${icon('wallet')}${t('bill.myTotal')}</h3></header>${totalsHtml(r.totals)}
        <p class="small muted">${t('bill.myNote')}</p></section>
      ${r.accounts.map((a) => `<details class="card bill-acc" ${a.totals.balance > 0 ? 'open' : ''}><summary><div><b>${esc(a.title)}</b>
          <small class="muted">${a.type === 'matter' ? t(`bill.s.${a.service}`) : t('bill.caseAcc')}</small></div>
          <span class="${a.totals.balance > 0 ? 'due' : 'muted'}">${a.totals.balance > 0 ? t('bill.dueX', { x: money(a.totals.balance) }) : a.totals.charged ? t('bill.settled') : '—'}</span></summary>
        ${totalsHtml(a.totals)}${a.totals.balance > 0 && r.upiLinks[`${a.type}:${a.id}`] ? `<div class="bill-upi">
          <img src="/api/billing/upi.svg?${a.type}=${a.id}" alt="${t('bill.upiQr')}" width="150" height="150">
          <div><a class="btn primary" href="${esc(r.upiLinks[`${a.type}:${a.id}`])}">${t('bill.payUpi', { x: money(a.totals.balance) })}</a>
            <p class="small muted">${t('bill.upiTo', { id: esc(r.upi.id), name: esc(r.upi.name) })}</p><p class="small muted">${t('bill.upiAfter')}</p></div></div>` : ''}
        ${linesTable(a.lines, false)}</details>`).join('') || `<section class="card"><p class="muted">${t('bill.none')}</p></section>`}
      ${r.invoices.length ? `<section class="card"><h3>${icon('doc')}${t('bill.invoices')}</h3><ul class="bill-clients">${r.invoices.map((i) => `<li><a href="/api/billing/invoices/${i.id}.pdf" target="_blank" rel="noopener">
        <b>${esc(i.no)}</b><small>${fmt(String(i.issued_on).slice(0, 10), { day: 'numeric', month: 'short', year: 'numeric' })}</small><span>${money(i.total)}</span></a></li>`).join('')}</ul></section>` : ''}
    </div>`;
  }

  // The chamber's agreements (Terms, the processing agreement for its region, privacy, subprocessors): the head accepts them
  async function drawLegal(el) {
    if (!el) return;
    const r = await api('GET', '/api/legal');
    const head = S.me.user.role === 'senior';
    const when = (iso) => fTime(isoOf(iso));
    const draw = (region) => {
      const docs = region === r.region ? r.docs : null;
      el.innerHTML = `<header class="spot-h"><h3>${icon('shield')}${t('legal.title')}</h3>${r.complete ? chip(t('legal.ok'), 'green') : chip(t('legal.needed'), 'amber')}</header>
        <p class="small muted">${t('legal.intro')}</p>
        ${head ? `<label>${t('legal.region')}<select id="lg-region">${r.regions.map((x) => `<option value="${x}" ${x === region ? 'selected' : ''}>${t(`legal.r.${x}`)}</option>`).join('')}</select></label>` : `<p><b>${t(`legal.r.${r.region}`)}</b></p>`}
        <ul class="legal-docs">${(docs || []).map((d) => `<li><a href="${d.url}" target="_blank" rel="noopener"><b>${esc(d.title)}</b></a>
          <small class="muted">${t('legal.version', { v: esc(d.version) })}</small>
          ${d.current ? `<small class="ok-txt">${icon('check')}${t('legal.acceptedBy', { who: esc(d.accepted.by || '—'), when: when(d.accepted.at) })}</small>`
            : d.accepted ? `<small class="warn-txt">${t('legal.newVersion')}</small>` : d.required ? `<small class="warn-txt">${t('legal.notYet')}</small>` : `<small class="muted">${t('legal.optional')}</small>`}
          <code class="small muted">SHA-256 ${d.sha256}</code></li>`).join('') || `<li class="muted small">${t('legal.pickRegion')}</li>`}</ul>
        ${head && docs && !r.complete ? `<form class="form" id="f-legal">
          ${region === 'us' ? `<label class="ai-accept"><input type="checkbox" name="baa"><span>${t('legal.baa')}</span></label>` : ''}
          <label class="ai-accept"><input type="checkbox" name="confirm" required><span>${t('legal.confirm')}</span></label>
          <div class="row-end"><button class="btn primary">${t('legal.accept')}</button></div></form>` : ''}
        ${head && r.complete ? `<div class="row-end"><button type="button" class="btn sm ghost" id="lg-record">${t('legal.record')}</button></div>` : ''}`;
      const sel = $('#lg-region', el);
      // another region: its documents and fingerprints, shown before anything is accepted
      if (sel) sel.onchange = async () => { Object.assign(r, await api('GET', `/api/legal?region=${sel.value}`)); draw(r.region); };
      const f = $('#f-legal', el);
      if (f) f.onsubmit = async (e) => {
        e.preventDefault();
        const seen = Object.fromEntries(r.docs.map((d) => [d.id, d.sha256]));
        try {
          const nr = await api('POST', '/api/legal/accept', { region, confirm: f.confirm.checked, baa: f.baa ? f.baa.checked : false, seen });
          Object.assign(r, nr); toast(t('legal.done')); draw(r.region);
        } catch (x) { toast(x.message); drawLegal(el); }
      };
      const rb = $('#lg-record', el);
      if (rb) rb.onclick = async () => {
        const rec = (await api('GET', '/api/legal/record')).record;
        modal(t('legal.record'), `<div class="table-wrap"><table class="bill-lines"><thead><tr><th>${t('bill.date')}</th><th>${t('legal.doc')}</th><th>${t('legal.who')}</th></tr></thead><tbody>
          ${rec.map((x) => `<tr><td>${when(x.accepted_at)}</td><td><b>${esc(x.doc)}</b> ${esc(x.version)}<small class="muted"><code>${x.sha256}</code></small></td>
          <td>${esc(x.name || '—')}<small class="muted">${esc(x.ip || '')}</small></td></tr>`).join('')}</tbody></table></div>`, { wide: true });
      };
    };
    draw(r.region);
  }

  // the LawSap connector: use LawSap from your own Claude (or ChatGPT Business, or the Gemini app where offered)
  /* Client access: let this case's client sign in to the client portal (and review their lawyer) */
  async function clientAccess(id) {
    let r;
    try { r = await api('GET', `/api/clients/${id}/access`); } catch (x) { toast(x.message); return; }
    const m = modal(t('ca.title', { name: esc(r.name) }), `<p class="small muted">${t('ca.intro')}</p>
      <form class="form" id="f-ca"><label>${t('f.email')}<input name="email" type="email" required value="${esc(r.email || '')}"></label>
        <p class="small">${r.access ? chip(t('ca.on'), 'ok') : chip(t('ca.off'), 'slate')}</p>
        <div class="row-end">${r.access ? `<button type="button" class="btn ghost" id="ca-off">${t('ca.revoke')}</button>` : ''}<button class="btn primary">${r.access ? t('ca.reset') : t('ca.give')}</button></div></form>
      <div id="ca-out"></div>`);
    $('#f-ca', m.el).onsubmit = async (e) => {
      e.preventDefault();
      try {
        const x = await api('POST', `/api/clients/${id}/access`, { email: e.target.email.value });
        const msg = t('ca.msg', { name: r.name, url: x.url || location.origin, email: x.email, pw: x.password });
        $('#ca-out', m.el).innerHTML = `<div class="card" style="margin-top:12px"><p class="small"><b>${t('ca.once')}</b></p><pre class="ca-pre">${esc(msg)}</pre>
          <div class="row-end"><button type="button" class="btn sm" id="ca-copy">${t('conn.copy')}</button>${navigator.share ? `<button type="button" class="btn sm" id="ca-share">${t('ca.share')}</button>` : ''}</div></div>`;
        $('#ca-copy', m.el).onclick = async () => { await navigator.clipboard.writeText(msg); toast(t('ca.copied')); };
        if ($('#ca-share', m.el)) $('#ca-share', m.el).onclick = () => navigator.share({ text: msg }).catch(() => {});
      } catch (x) { toast(x.message); }
    };
    if ($('#ca-off', m.el)) $('#ca-off', m.el).onclick = async () => { if (!confirm(t('ca.revokeQ'))) return; await api('DELETE', `/api/clients/${id}/access`); m.close(); toast(t('ca.revoked')); };
  }

  /* public profile at /@handle, listed in Find a lawyer (opt-in, facts only) */
  const starsTxt = (n) => '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n);
  async function drawDirCard(el) {
    let r;
    try { r = await api('GET', '/api/directory/me'); } catch { el.hidden = true; return; }
    const p = r.profile || { handle: r.suggest, ...r.defaults }, f = (k) => esc(p[k] == null ? '' : p[k]);
    const url = `${location.origin}/@${p.handle}`;
    el.innerHTML = `<header><h3>${icon('user')}${t('dir.title')}</h3>${r.profile && r.profile.published ? chip(t('dir.live'), 'ok') : chip(t('dir.hidden'), 'slate')}</header>
      <p class="small muted">${t(r.region === 'india' ? 'dir.introIn' : 'dir.intro')}</p>
      ${r.profile && r.profile.published ? `<p class="small"><a href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a></p>` : ''}
      ${r.profile ? `<div class="dir-photo"><img id="dir-img" alt="" ${r.profile.has_photo ? `src="/api/public/photo/${encodeURIComponent(r.profile.handle)}?t=${Date.now()}"` : 'hidden'}>
        <label class="btn sm">${icon('upload')}${t('dir.photo')}<input type="file" accept="image/*" id="dir-file" hidden></label>
        ${r.profile.has_photo ? `<button type="button" class="btn sm ghost" id="dir-nophoto">${t('dir.noPhoto')}</button>` : ''}<small class="muted">${t('dir.photoNote')}</small></div>` : ''}
      <form class="form" id="f-dir">
        <div class="two"><label>${t('dir.handle')}<input name="handle" value="${f('handle')}" required pattern="[a-z0-9][a-z0-9._]{1,28}[a-z0-9]" autocomplete="off"><small class="muted" id="dir-h"></small></label>
          <label>${t('dir.name')}<input name="name" value="${f('name')}" required></label></div>
        <label>${t('dir.headline')}<input name="headline" value="${f('headline')}" maxlength="160" placeholder="${t('dir.headlinePh')}"></label>
        <label>${t('dir.areas')}<input name="areas" value="${f('areas')}" placeholder="${t('dir.areasPh')}"></label>
        <div class="two"><label>${t('dir.city')}<input name="city" value="${f('city')}"></label><label>${t('dir.state')}<input name="state" value="${f('state')}"></label></div>
        <label>${t('dir.courts')}<input name="courts" value="${f('courts')}" placeholder="${t('dir.courtsPh')}"></label>
        <div class="two"><label>${t('dir.langs')}<input name="languages" value="${f('languages')}" placeholder="English, Hindi"></label><label>${t('dir.since')}<input name="since_year" value="${f('since_year')}" inputmode="numeric" maxlength="4"></label></div>
        <div class="two"><label>${t('dir.enrol')}<input name="enrolment" value="${f('enrolment')}"></label><label>${t('dir.bar')}<input name="bar" value="${f('bar')}"></label></div>
        <label>${t('dir.qual')}<input name="qualifications" value="${f('qualifications')}" placeholder="LL.B., LL.M."></label>
        <label>${t('dir.bio')}<textarea name="bio" rows="4" maxlength="3000">${f('bio')}</textarea></label>
        <div class="two"><label>${t('dir.email')}<input name="contact_email" type="email" value="${f('contact_email')}"></label><label>${t('dir.phone')}<input name="contact_phone" value="${f('contact_phone')}"></label></div>
        <label>${t('dir.address')}<input name="address" value="${f('address')}"></label>
        <label class="check"><input type="checkbox" name="published" ${p.published ? 'checked' : ''}> ${t('dir.publish')}</label>
        <p class="tiny muted">${t(r.region === 'india' ? 'dir.ruleIn' : 'dir.rule')}</p>
        <div class="row-end"><button class="btn primary">${t('a.save')}</button></div></form>
      <h4>${t('dir.reviews')} ${r.stats.n ? `<small class="muted">${r.stats.avg} / 5 · ${t('dir.nReviews', { n: r.stats.n })}</small>` : ''}</h4>
      <h4>${t('dir.enq')} ${r.enquiries.filter((x) => !x.seen).length ? chip(t('dir.nNew', { n: r.enquiries.filter((x) => !x.seen).length }), 'amber') : ''}</h4>
      ${r.enquiries.length ? `<ul class="rev-list">${r.enquiries.map((x) => `<li>${x.seen ? '' : chip(t('dir.new'), 'amber')} <b>${esc(x.name)}</b>${x.city ? ` · ${esc(x.city)}` : ''} <small class="muted">${new Date(x.created_at).toLocaleString()}</small>
        <p>${esc(x.message)}</p><p class="small">${x.email ? `<a href="mailto:${esc(x.email)}">${esc(x.email)}</a>` : ''}${x.email && x.phone ? ' · ' : ''}${x.phone ? `<a href="tel:${esc(x.phone)}">${esc(x.phone)}</a>` : ''}</p></li>`).join('')}</ul>` : `<p class="small muted">${t('dir.noEnq')}</p>`}
      ${r.reviews.length ? `<ul class="rev-list">${r.reviews.map((x) => `<li><span class="rev-stars">${starsTxt(x.stars)}</span> <small class="muted">${new Date(x.updated_at).toLocaleDateString()}</small>${x.body ? `<p>${esc(x.body)}</p>` : ''}</li>`).join('')}</ul>` : `<p class="small muted">${t('dir.noReviews')}</p>`}`;
    if (r.enquiries.some((x) => !x.seen)) api('POST', '/api/directory/enquiries/seen').catch(() => {});
    const file = $('#dir-file', el);
    if (file) file.onchange = async () => {
      const f0 = file.files[0]; if (!f0) return;
      try {
        const img = await createImageBitmap(f0);
        const side = Math.min(img.width, img.height), c = document.createElement('canvas'); c.width = c.height = 480;
        c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 480, 480);
        await api('PUT', '/api/directory/photo', { data: c.toDataURL('image/jpeg', 0.85) }); drawDirCard(el);
      } catch (x) { toast(x.message || t('err.photoBad')); }
    };
    if ($('#dir-nophoto', el)) $('#dir-nophoto', el).onclick = async () => { await api('PUT', '/api/directory/photo', { data: null }); drawDirCard(el); };
    const fm = $('#f-dir', el), hint = $('#dir-h', el);
    let tm;
    fm.handle.oninput = () => { clearTimeout(tm); tm = setTimeout(async () => { const h = fm.handle.value.trim().toLowerCase(); if (h.length < 3) { hint.textContent = ''; return; }
      try { const x = await api('GET', `/api/directory/handle/${encodeURIComponent(h)}`); hint.textContent = !x.valid ? t('dir.hBad') : x.free ? `✓ ${location.host}/@${x.handle}` : t('dir.hTaken'); } catch { /* ignore */ } }, 350); };
    fm.onsubmit = async (e) => {
      e.preventDefault();
      const b = Object.fromEntries(new FormData(fm)); b.published = fm.published.checked; b.handle = b.handle.trim().toLowerCase();
      try { await api('PUT', '/api/directory/me', b); toast(b.published ? t('dir.saved') : t('dir.savedOff')); drawDirCard(el); } catch (x) { toast(x.message); }
    };
  }
  /* a client reviews the lawyers handling their cases: once per lawyer, editable */
  async function drawRevCard(el) {
    let r;
    try { r = await api('GET', '/api/reviews/mine'); } catch { el.hidden = true; return; }
    if (!r.lawyers.length) { el.hidden = true; return; }
    el.innerHTML = `<header><h3>${icon('star')}${t('rev.title')}</h3></header><p class="small muted">${t('rev.intro')}</p>
      ${r.lawyers.map((l) => `<form class="form rev-f" data-l="${l.id}"><b>${esc(l.name)}</b>${l.handle ? ` <a class="small" href="/@${esc(l.handle)}" target="_blank" rel="noopener">@${esc(l.handle)}</a>` : ''}
        <div class="stars" role="radiogroup">${[1, 2, 3, 4, 5].map((n) => `<label><input type="radio" name="stars" value="${n}" required ${l.review && l.review.stars === n ? 'checked' : ''}><span>${icon('star')}</span></label>`).join('')}</div>
        <textarea name="body" rows="2" maxlength="1500" placeholder="${t('rev.ph')}">${esc(l.review && l.review.body ? l.review.body : '')}</textarea>
        <div class="row-end"><span class="muted small">${l.review ? t('rev.yours', { d: new Date(l.review.updated_at).toLocaleDateString() }) : t('rev.once')}</span><button class="btn primary">${l.review ? t('rev.update') : t('rev.send')}</button></div></form>`).join('')}`;
    $$('.rev-f', el).forEach((fm) => { fm.onsubmit = async (e) => {
      e.preventDefault();
      try { await api('PUT', `/api/reviews/${fm.dataset.l}`, { stars: Number(new FormData(fm).get('stars')), body: fm.body.value }); toast(t('rev.thanks')); drawRevCard(el); } catch (x) { toast(x.message); }
    }; });
  }

  async function drawConnCard(el) {
    if (!el) return;
    const r = await api('GET', '/api/connector').catch(() => ({ on: false }));
    if (!r.on) return;
    el.hidden = false;
    el.innerHTML = `<header><h3>${icon('swap')}${t('conn.title')}</h3></header><p class="small">${t('conn.intro')}</p>
      <label>${t('conn.url')}<div class="two"><input readonly value="${esc(r.url)}" id="conn-url"><button type="button" class="btn sm" id="conn-copy">${t('conn.copy')}</button></div></label>
      <ol class="small conn-steps"><li>${t('conn.s1')}</li><li>${t('conn.s2')}</li><li>${t('conn.s3')}</li></ol>
      <p class="tiny muted">${t('conn.note')}</p>
      <h4>${t('conn.mine')}</h4>${r.connections.length ? `<ul class="ai-usage">${r.connections.map((x) => `<li><b>${esc(x.name)}</b> · ${t('conn.since', { d: fTime(isoOf(x.since)) })}${x.last_used ? ` · ${t('conn.used', { d: fTime(isoOf(x.last_used)) })}` : ''}
        <button type="button" class="btn sm ghost" data-disc="${esc(x.client_id)}">${t('conn.disconnect')}</button></li>`).join('')}</ul>` : `<p class="small muted">${t('conn.none')}</p>`}`;
    $('#conn-copy', el).onclick = () => { navigator.clipboard?.writeText(r.url); toast(t('conn.copied')); };
    $$('[data-disc]', el).forEach((b) => { b.onclick = async () => { if (!confirm(t('conn.discConfirm'))) return; await api('DELETE', `/api/connector/${encodeURIComponent(b.dataset.disc)}`); drawConnCard(el); }; });
  }

  // Pro 3: the advocate's own AI for drafting. The key is typed once and never shown again, to anyone.
  async function drawAiCard(el) {
    if (!el) return;
    const head = (extra) => `<header><h3>${icon('draft')}${t('ai.title')}</h3>${extra}</header>`;
    if (!isPro3()) {
      el.innerHTML = `${head('<span class="pro-badge pro3">PRO 3</span>')}<p>${t('ai.pitch')}</p>
        ${S.me.demo && S.me.user.role === 'senior' ? `<button type="button" class="btn primary" data-plan="pro3">${t('pro3.demoSwitch')}</button>` : `<p class="small muted">${t('pro.ask')}</p>`}`;
      return;
    }
    const a = await api('GET', '/api/ai');
    const prov = a.provider || 'groq';
    const defModel = (p) => (a.providers.find((x) => x.id === p) || {}).model || '';
    const inc = a.included || { on: false }, own = a.hasKey && a.accepted;
    const num = (n) => Number(n || 0).toLocaleString(loc());
    const bar = (u, l) => `<div class="ai-meter"><i style="width:${Math.min(100, Math.round((100 * u) / (l || 1)))}%"></i></div>`;
    const incl = `<section class="ai-incl"><h4>✦ ${t('ai.inclH')}</h4>${inc.on ? `<p class="small">${t('ai.inclOn', { m: esc(inc.model) })}</p>
        <p class="small">${t('ai.inclMonth', { u: num(inc.month_used), l: num(inc.month_limit) })}</p>${bar(inc.month_used, inc.month_limit)}
        <p class="small muted">${t('ai.inclDay', { u: num(inc.day_used), l: num(inc.day_limit) })}</p>${own ? `<p class="small muted">${t('ai.inclOwn')}</p>` : ''}`
      : `<p class="small muted">${t('ai.inclOff')}</p>`}<p class="tiny muted">${t('ai.brand')}</p></section>
      <div id="ai-usage"></div><h4>${t('ai.ownH')}</h4>`;
    el.innerHTML = `${head(own || inc.on ? chip(t('ai.ready'), 'ok') : chip(t('ai.notSet'), 'slate'))}
      ${incl}<p class="small muted">${t('ai.intro')}</p>
      <form class="form" id="f-ai" autocomplete="off">
        <div class="two"><label>${t('ai.provider')}<select name="provider">${a.providers.map((p) => `<option value="${p.id}" ${p.id === prov ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
          <label class="ai-base" ${prov === 'other' ? '' : 'hidden'}>${t('ai.base')}<input name="base_url" value="${esc(a.base_url || '')}" placeholder="https://example.com/v1" spellcheck="false"></label></div>
        <label>${t('ai.key')}<input name="key" type="password" autocomplete="new-password" spellcheck="false" placeholder="${a.hasKey ? t('ai.keyKept') : t('ai.keyPh')}">
          <small>${t('ai.keyNote')}</small></label>
        <div class="two"><label>${t('ai.model')}<select name="model"><option value="${esc(a.model || defModel(prov))}">${esc(a.model || defModel(prov))}</option></select></label>
          <div class="row-end"><button type="button" class="btn sm" id="ai-test">${icon('check')}${t('ai.test')}</button></div></div>
        <p class="small" id="ai-msg" aria-live="polite"></p>
        <label class="ai-accept"><input type="checkbox" name="accept" ${a.accepted ? 'checked' : ''}><span>${t('ai.accept')}</span></label>
        ${S.me.demo ? `<p class="small warn-txt">${icon('alert')}${t('ai.demoNote')}</p>` : ''}
        <div class="row-end">${a.hasKey ? `<button type="button" class="btn sm ghost" id="ai-remove">${t('ai.remove')}</button>` : ''}<button class="btn sm primary">${t('a.save')}</button></div>
      </form>`;
    api('GET', '/api/ai/usage').then((u) => {
      const box = $('#ai-usage', el);
      if (!box || !inc.on) return;
      box.innerHTML = `<h4>${t('ai.usageH')}</h4>${u.people.length ? `<ul class="ai-usage">${u.people.map((x) => `<li><b>${esc(x.name || '')}</b> · ${num(x.uses)} ${t('ai.uses')} · ${num(x.tokens)} ${t('ai.tok')} <span class="muted">(${t(x.source === 'own' ? 'ai.srcOwn' : 'ai.srcIncl')})</span></li>`).join('')}</ul>`
        : `<p class="small muted">${t('ai.usageNone')}</p>`}`;
    }).catch(() => {});
    const f = $('#f-ai', el), msg = $('#ai-msg', el);
    const say = (text, ok) => { msg.className = `small ${ok ? 'ok-txt' : 'warn-txt'}`; msg.textContent = text; };
    const body = () => ({ provider: f.provider.value, key: f.key.value.trim() || undefined, base_url: f.base_url.value.trim() || undefined, model: f.model.value || undefined });
    f.provider.onchange = () => {
      $('.ai-base', el).hidden = f.provider.value !== 'other';
      const m = defModel(f.provider.value);
      f.model.innerHTML = `<option value="${esc(m)}">${esc(m || t('ai.modelAfterTest'))}</option>`;
      say('', true);
    };
    $('#ai-test', el).onclick = async (e) => {
      e.target.disabled = true;
      say(t('ai.testing'), true);
      try {
        const r = await api('POST', '/api/ai/test', body());
        const keep = f.model.value;
        const pickM = r.models.includes(keep) ? keep : r.models.includes(defModel(f.provider.value)) ? defModel(f.provider.value) : r.models[0] || keep;
        f.model.innerHTML = r.models.map((m) => `<option value="${esc(m)}" ${m === pickM ? 'selected' : ''}>${esc(m)}</option>`).join('') || `<option value="${esc(keep)}">${esc(keep)}</option>`;
        say(t('ai.testOk', { n: r.models.length }), true);
      } catch (x) { say(x.message, false); } finally { e.target.disabled = false; }
    };
    f.onsubmit = async (e) => {
      e.preventDefault();
      if (!f.accept.checked) { say(t('err.aiAccept'), false); return; }
      try {
        await api('PUT', '/api/ai', { ...body(), accept: true });
        toast(t('ai.saved'));
        drawAiCard(el);
      } catch (x) { say(x.message, false); }
    };
    const rm = $('#ai-remove', el);
    if (rm) rm.onclick = async () => { if (!confirm(t('ai.removeConfirm'))) return; await api('DELETE', '/api/ai'); toast(t('ai.removed')); drawAiCard(el); };
  }

  // the chamber's own people: the head of chamber adds partners, juniors and clerks, each with their own sign-in
  async function drawTeam(el) {
    const r = await api('GET', '/api/team');
    const head = S.me.user.role === 'senior';
    el.innerHTML = `<header><h3>${icon('user')}${t('team.title')}</h3></header>
      <p class="small muted">${t('team.sub')}</p>
      <ul class="team-list">${r.team.map((m) => `<li class="${m.active ? '' : 'muted'}"><i class="av" style="background:${esc(m.color || '#64748b')}">${initials(m.name)}</i>
        <span><b>${esc(m.name)}</b><small>${esc(roleL(m.role))} · ${esc(m.email || '')}${m.phone ? ` · ${esc(m.phone)}` : ''}${m.active ? '' : ` · ${t('team.off')}`}</small></span>
        ${head && m.role !== 'senior' ? `<span class="row"><button type="button" class="btn sm ghost" data-pw="${m.id}">${t('team.resetPw')}</button>
          <button type="button" class="btn sm ghost" data-act="${m.id}" data-on="${m.active ? 0 : 1}">${t(m.active ? 'team.disable' : 'team.enable')}</button></span>` : ''}</li>`).join('')}</ul>
      ${head ? `<form class="form" id="f-team"><h4>${t('team.add')}</h4>
        <div class="two"><label>${t('f.name')}<input name="name" required></label>
          <label>${t('team.role')}<select name="role">${['partner', 'junior', 'clerk'].map((x) => `<option value="${x}">${t(`role.${x}`)}</option>`).join('')}</select></label></div>
        <div class="two"><label>${t('f.email')}<input name="email" type="email" required></label><label>${t('f.mobile')}<input name="phone" type="tel" inputmode="numeric"></label></div>
        <label>${t('team.pw')}<input name="password" type="text" minlength="8" required autocomplete="off"><small>${t('team.pwNote')}</small></label>
        <div class="row-end"><button class="btn primary sm">${t('team.addBtn')}</button></div></form>` : ''}`;
    const f = $('#f-team', el);
    if (f) f.onsubmit = async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(f));
      try { await api('POST', '/api/team', fd); toast(t('team.added')); drawTeam(el); } catch (x) { toast(x.message); }
    };
    $$('[data-act]', el).forEach((b) => { b.onclick = async () => { try { await api('POST', `/api/team/${b.dataset.act}`, { active: b.dataset.on === '1' }); drawTeam(el); } catch (x) { toast(x.message); } }; });
    $$('[data-pw]', el).forEach((b) => { b.onclick = async () => {
      const pw = prompt(t('team.newPw'));
      if (!pw) return;
      try { await api('POST', `/api/team/${b.dataset.pw}`, { password: pw }); toast(t('team.pwSet')); } catch (x) { toast(x.message); }
    }; });
  }

  async function renderMe() {
    const u = S.me.user;
    const sub = S.me.subscription;
    const v = shell('me', isClient() ? t('nav.mydata') : t('nav.me'));
    const p = u.prefs || {};
    const c = S.me.consent || {};
    const pushState = !('serviceWorker' in navigator) || !('PushManager' in window) ? 'unsupported' : Notification.permission;
    v.innerHTML = `<div class="me">
      <section class="card profile">
        <i class="big-av" style="background:${esc(u.color || '#64748b')}">${initials(u.name)}</i>
        <div><h2>${esc(u.name)}</h2><p class="muted">${esc(roleL(u.role))}</p><p class="small">${esc(u.email || '')}${u.phone ? ` · ${esc(u.phone)}` : ''}</p></div>
        <button class="btn ghost" id="out">${icon('out')}${t('a.signout')}</button>
      </section>
      <div class="me-grid">
        <section class="card">
          <header><h3>${icon('user')}${t('me.prefs')}</h3></header>
          <div class="form">
            <label>${t('me.language')}<select id="lang"><option value="en" ${S.lang === 'en' ? 'selected' : ''}>English</option><option value="hi" ${S.lang === 'hi' ? 'selected' : ''}>हिंदी</option></select></label>
            <label>${t('me.theme')}<select id="theme">${['system', 'light', 'dark'].map((x) => `<option value="${x}" ${(p.theme || 'system') === x ? 'selected' : ''}>${t(`me.theme.${x}`)}</option>`).join('')}</select></label>
          </div>
        </section>
        <section class="card">
          <header><h3>${icon('bell')}${t('me.notifications')}</h3></header>
          <div class="push-box">
            <p>${pushState === 'granted' ? t('me.pushOn') : pushState === 'denied' ? t('me.pushDenied') : pushState === 'unsupported' ? t('me.pushUnsupported') : t('me.pushOff')}</p>
            <div class="row">${pushState !== 'unsupported' && pushState !== 'denied' ? `<button class="btn primary" id="push-on">${icon('push')}${pushState === 'granted' ? t('me.pushRefresh') : t('me.pushEnable')}</button>` : ''}
            ${pushState === 'granted' ? `<button class="btn" id="push-test">${t('me.pushTest')}</button>` : ''}</div>
            ${/iphone|ipad/i.test(navigator.userAgent) && !window.navigator.standalone ? `<p class="muted small">${t('me.iosHint')}</p>` : ''}
          </div>
          ${isClient() ? '' : `<div class="toggles">${(S.me.demo ? ['push', 'email', 'whatsapp', 'sms'] : ['push', 'email']).map((k) => `<label class="switch"><input type="checkbox" data-pref="${k}" ${k === 'sms' ? (p.sms ? 'checked' : '') : p[k] !== false ? 'checked' : ''}><span></span>${t(`me.ch.${k}`)}</label>`).join('')}</div>
          <p class="muted small">${t(S.me.demo ? 'me.channelsNote' : 'me.channelsReal')}</p>`}
        </section>
        <section class="card">
          <header><h3>${icon('install')}${t('me.app')}</h3></header>
          <p>${t('me.appText')}</p>
          <div class="row">${S.installEvt ? `<button class="btn primary" id="install">${icon('install')}${t('me.install')}</button>` : `<span class="muted small">${window.matchMedia('(display-mode: standalone)').matches ? t('me.installed') : t('me.installHint')}</span>`}</div>
        </section>
        ${isStaff() ? `<section class="card plan-card">
          <header><h3>${icon('star')}${t('plan.title')}</h3><span class="pro-badge ${S.me.plan === 'free' ? 'free' : ['pro2', 'pro3'].includes(S.me.plan) ? S.me.plan : ''}">${{ pro3: 'PRO 3', pro2: 'PRO 2', pro: 'PRO' }[S.me.plan] || 'E-DIARY'}</span></header>
          <p>${t({ pro3: 'plan.pro3Text', pro2: 'plan.pro2Text', pro: 'plan.proText' }[S.me.plan] || 'plan.freeText')}</p>
          ${S.me.demo && u.role === 'senior' ? `<div class="row plan-row">${[['free', 'plan.toFree'], ['pro', 'plan.toPro'], ['pro2', 'plan.toPro2'], ['pro3', 'plan.toPro3']].filter(([p]) => p !== S.me.plan)
            .map(([p, k]) => `<button type="button" class="btn ${p === 'pro3' ? 'primary' : ''}" data-plan="${p}">${t(k)}</button>`).join('')}</div>
          <p class="muted small">${t('plan.demoNote')}</p>` : ''}
        </section>` : ''}
        ${['senior', 'partner', 'junior'].includes(u.role) ? `<section class="card">
          <header><h3>${icon('draft')}${t('me.drafting')}</h3></header>
          <form class="form" id="f-enrol"><label>${t('dr.enrolment')}<input name="enrolment" value="${esc((u.profile || {}).enrolment || '')}" placeholder="CG/1234/2015"><small>${t('me.enrolmentNote')}</small></label>
            <div class="row-end"><button class="btn sm">${t('a.save')}</button></div></form>
        </section>` : ''}
        ${sub && u.role === 'senior' ? `<section class="card">
          <header><h3>${icon('star')}${t('plat.subTitle')}</h3></header>
          <p>${t('plat.paidUntil', { d: fDate(sub.paid_until) })}</p>
          <p class="small muted">${t('plat.subNote')}</p>
          <div class="row"><a class="btn primary" href="/account">${t('plat.manage')}</a></div>
        </section>` : ''}
        ${['senior', 'partner'].includes(u.role) && !S.me.demo ? '<section class="card span2" id="team-card"></section>' : ''}
        ${['senior', 'partner'].includes(u.role) && (REG().zones || []).length > 1 ? `<section class="card">
          <header><h3>${icon('calendar')}${t('tz.title')}</h3></header>
          <p class="small muted">${t('tz.sub')}</p>
          <form class="form" id="f-tz"><label>${t('tz.label')}<select name="timezone">${REG().zones.map((z) => `<option value="${z}" ${z === TZ() ? 'selected' : ''}>${esc(z.replace(/_/g, ' '))}</option>`).join('')}</select></label>
            <div class="row-end"><button class="btn sm">${t('a.save')}</button></div></form>
        </section>` : ''}
        ${isStaff() && !S.me.demo ? `<section class="card">
          <header><h3>${icon('shield')}${t('pw.title')}</h3></header>
          <form class="form" id="f-pw"><label>${t('pw.current')}<input name="current" type="password" autocomplete="current-password" required></label>
            <label>${t('pw.new')}<input name="password" type="password" autocomplete="new-password" minlength="8" required></label>
            <div class="row-end"><button class="btn sm">${t('a.save')}</button></div></form>
        </section>` : ''}
        ${isStaff() ? '<section class="card span2 ai-card" id="ai-card"></section><section class="card span2" id="conn-card" hidden></section>' : ''}
        ${['senior', 'partner', 'junior'].includes(S.me.user.role) ? '<section class="card span2" id="dir-card"></section>' : ''}
        ${isClient() ? '<section class="card span2" id="rev-card"></section>' : ''}
        ${isStaff() ? '<section class="card span2 legal-card" id="legal-card"></section>' : ''}
        ${isClient() ? `<section class="card span2" id="privacy">
          <header><h3>${icon('shield')}${t('me.privacy')}</h3><span class="muted small">${t('me.consentOn', { d: c.at ? ago(c.at) : '—' })}</span></header>
          <p>${t('me.privacyText')}</p>
          <div class="toggles">
            <label class="switch"><input type="checkbox" data-consent="docs" ${c.docs ? 'checked' : ''}><span></span>${t('consent.docs')}</label>
            ${['email', 'push', 'sms', 'whatsapp'].map((k) => `<label class="switch"><input type="checkbox" data-consent="${k}" ${c[k] ? 'checked' : ''}><span></span>${t(`consent.ch.${k}`)}</label>`).join('')}
          </div>
          <div class="row wrap">
            <a class="btn" href="/api/me/export">${icon('download')}${t('me.export')}</a>
            <button class="btn" data-req="correction">${t('me.reqCorrection')}</button>
            <button class="btn" data-req="deletion">${t('me.reqDeletion')}</button>
            <button class="btn ghost" data-req="grievance">${t('me.reqGrievance')}</button>
          </div>
          <p class="muted small">${t('me.grievanceOfficer')}</p>
        </section>` : ''}
        <section class="card ${isClient() ? '' : 'span2'}">
          <header><h3>${icon('star')}${t('me.feedback')}</h3></header>
          <form id="f-fb" class="form"><div class="stars" role="radiogroup">${[1, 2, 3, 4, 5].map((n) => `<label><input type="radio" name="score" value="${n}" required><span>${icon('star')}</span></label>`).join('')}</div>
            <textarea name="comment" rows="2" placeholder="${t('me.fbPh')}"></textarea>
            <div class="row-end"><span class="muted small">${t('me.fbPrivate')}</span><button class="btn primary">${t('a.send')}</button></div></form>
        </section>
      </div>
      <p class="muted small center">${t('me.hindiDraft')}</p>
    </div>`;
    $('#out').onclick = signOut;
    if ($('#team-card', v)) drawTeam($('#team-card', v));
    if ($('#f-pw', v)) $('#f-pw', v).onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      try { await api('POST', '/api/me/password', { current: f.current.value, password: f.password.value }); f.reset(); toast(t('pw.done')); } catch (x) { toast(x.message); }
    };
    drawAiCard($('#ai-card', v));
    drawConnCard($('#conn-card', v));
    if ($('#dir-card', v)) drawDirCard($('#dir-card', v));
    if ($('#rev-card', v)) drawRevCard($('#rev-card', v));
    drawLegal($('#legal-card', v));
    const fe = $('#f-enrol');
    if (fe) fe.onsubmit = async (e) => {
      e.preventDefault();
      const r = await api('PATCH', `/api/people/${u.id}/profile`, { enrolment: new FormData(fe).get('enrolment') });
      u.profile = r.profile;
      toast(t('me.saved'));
    };
    $('#lang').onchange = (e) => setLang(e.target.value);
    $('#theme').onchange = async (e) => {
      u.prefs = { ...u.prefs, theme: e.target.value };
      store.set('ld-theme', e.target.value);
      applyTheme();
      await api('PATCH', '/api/me', { prefs: { theme: e.target.value } });
    };
    $$('[data-pref]', v).forEach((cb) => { cb.onchange = async () => { await api('PATCH', '/api/me', { prefs: { [cb.dataset.pref]: cb.checked } }); u.prefs[cb.dataset.pref] = cb.checked; toast(t('me.saved')); }; });
    const po = $('#push-on');
    if (po) po.onclick = enablePush;
    const pt = $('#push-test');
    if (pt) pt.onclick = async () => { const r = await api('POST', '/api/push/test'); toast(r.ok ? t('me.pushSent', { n: r.ok }) : t('me.pushNone')); };
    const ins = $('#install');
    const ftz = $('#f-tz');
    if (ftz) ftz.onsubmit = async (e) => { e.preventDefault(); try { await api('PUT', '/api/chamber/timezone', { timezone: ftz.timezone.value }); await loadMe(); toast(t('tz.saved')); } catch (x) { toast(x.message); } };
    if (ins) ins.onclick = async () => { S.installEvt.prompt(); await S.installEvt.userChoice; S.installEvt = null; renderMe(); };
    $$('[data-consent]', v).forEach((cb) => { cb.onchange = async () => {
      if (cb.dataset.consent === 'docs' && !cb.checked && !confirm(t('me.withdrawDocsConfirm'))) { cb.checked = true; return; }
      const body = {};
      $$('[data-consent]', v).forEach((x) => { body[x.dataset.consent] = x.checked; });
      await api('POST', '/api/consent', body);
      await loadMe();
      toast(t('me.consentSaved'));
      if (!body.docs) go('#/consent');
    }; });
    $$('[data-req]', v).forEach((b) => { b.onclick = () => {
      const m = modal(t(`req.${b.dataset.req}`), `<form class="form" id="f-req"><label>${t('me.reqNote')}<textarea name="note" rows="4"></textarea></label>
        <p class="muted small">${t('me.reqInfo')}</p><div class="row-end"><button type="button" class="btn ghost" data-close>${t('a.cancel')}</button><button class="btn primary">${t('a.send')}</button></div></form>`);
      $('#f-req', m.el).onsubmit = async (e) => { e.preventDefault(); await api('POST', '/api/me/request', { kind: b.dataset.req, note: new FormData(e.target).get('note') }); m.close(); toast(t('me.reqSent')); };
    }; });
    $('#f-fb').onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      await api('POST', '/api/feedback', { score: Number(f.get('score')), comment: f.get('comment') });
      e.target.reset();
      toast(t('me.fbThanks'));
    };
  }

  async function signOut() {
    await api('POST', '/api/auth/logout').catch(() => {});
    S.me = null;
    S.cal = { view: null, anchor: null, filter: new Set() };
    go('#/login');
  }

  /* ----------------------------------------------------- install and push --- */
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); S.installEvt = e; });
  function urlB64(base64) {
    const pad = '='.repeat((4 - (base64.length % 4)) % 4);
    const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from([...raw].map((ch) => ch.charCodeAt(0)));
  }
  async function enablePush() {
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { toast(t('me.pushDenied')); return renderMe(); }
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64(S.me.vapidKey) });
      await api('POST', '/api/push/subscribe', { subscription: sub.toJSON() });
      toast(t('me.pushReady'));
      renderMe();
    } catch (e) { console.error(e); toast(t('me.pushFailed')); }
  }

  /* ------------------------------------------------------------------- boot --- */
  async function boot() {
    applyTheme();
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
      // a tapped notification asks an already-open window to show its page
      navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.go) location.hash = new URL(e.data.go).hash || '#/'; });
    }
    try { S.meta = await api('GET', '/api/meta'); } catch { S.meta = { purposes: {}, stages: {} }; }
    window.addEventListener('hashchange', route);
    await route();
  }
  boot();
})();
