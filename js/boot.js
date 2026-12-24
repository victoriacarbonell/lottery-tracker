// Applies the chosen text size and light or dark look before the first paint (see
// js/text-size.js and js/theme.js). A plain script in the <head>, not a module, so it runs
// before anything is drawn; in its own file so the security policy can forbid inline scripts.
try {
  const size = { grande: '118.75%', 'muy-grande': '137.5%', enorme: '156.25%' }[
    localStorage.getItem('decimos-text-size')
  ];
  if (size) document.documentElement.style.fontSize = size;
  const scheme = { light: 'light', dark: 'dark' }[localStorage.getItem('decimos-theme')];
  if (scheme) document.documentElement.style.colorScheme = scheme;
} catch {
  /* private mode: the usual look */
}
