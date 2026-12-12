/* Runs before the page paints: apply the saved theme and language so there is no flash. */
(function () {
  try {
    var t = localStorage.getItem('ld-theme') || 'system';
    var dark = t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    var l = localStorage.getItem('ld-lang');
    if (l === 'hi' || l === 'en') document.documentElement.lang = l;
  } catch (e) { /* storage blocked: defaults apply */ }
})();
