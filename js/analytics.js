// Vercel Web Analytics: counts visits (page, country, device), without cookies and without
// anything about the tickets or the people. Only on the published site, not when run locally.
if (!/^(localhost|127\.|\[::1\])/.test(location.hostname)) {
  window.va =
    window.va ||
    function () {
      (window.vaq = window.vaq || []).push(arguments);
    };
  const script = document.createElement('script');
  script.defer = true;
  script.src = '/_vercel/insights/script.js';
  document.head.append(script);
}
