/* LawSap - country chooser on lawsap.com: remember the choice (a cookie nginx reads), then go to that country's site */
document.querySelectorAll('.country-pick').forEach((a) => {
  a.addEventListener('click', () => {
    document.cookie = `ld_region=${a.dataset.region}; Max-Age=31536000; Path=/; Secure; SameSite=Lax`;
  });
});
