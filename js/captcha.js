/**
 * Cloudflare Turnstile, the "not a robot" check that Supabase asks for when someone creates a
 * user or signs in (it stops programs from filling the database with fake users). Almost
 * always it is invisible: it only shows a box to tick when Cloudflare is unsure.
 *
 * Cloudflare's script is loaded only when the user dialog opens, never on a normal visit.
 * Each answer (token) works once and for about five minutes, so the check is reset after
 * every attempt.
 */
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const WAIT_MS = 30_000;

let loading = null;

/** Loads Cloudflare's script once. */
function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('no turnstile')));
    script.onerror = () => {
      loading = null; // try again next time, for example once there is connection
      script.remove();
      reject(new Error('turnstile did not load'));
    };
    document.head.append(script);
  });
  return loading;
}

/**
 * Puts the check in a box. Returns { token, reset }; token() waits for Cloudflare's answer
 * and rejects if it cannot get one. With no site key it does nothing and token() gives ''.
 * @param {HTMLElement} box
 * @param {string} siteKey
 */
export function mountCaptcha(box, siteKey) {
  box.replaceChildren();
  if (!siteKey) return { token: async () => '', reset() {} };
  let answer = '';
  let failed = false;
  let waiting = [];
  let widget = null;
  const settle = () => {
    for (const { resolve, reject } of waiting) failed ? reject(new Error('captcha failed')) : resolve(answer);
    waiting = [];
  };
  const start = () => loadTurnstile().then((turnstile) => {
    widget = turnstile.render(box, {
      sitekey: siteKey,
      language: 'es',
      theme: 'auto',
      size: 'flexible',
      appearance: 'interaction-only',
      callback: (token) => { answer = token; failed = false; settle(); },
      'expired-callback': () => { answer = ''; },
      'error-callback': () => { answer = ''; failed = true; settle(); return true; },
    });
    return turnstile;
  });
  let ready = start();
  ready.catch(() => {});
  return {
    async token() {
      // If Cloudflare could not be reached (no signal), pressing again tries once more.
      await ready.catch(() => (ready = start()));
      if (answer) return answer;
      failed = false;
      return new Promise((resolve, reject) => {
        const entry = { resolve, reject };
        waiting.push(entry);
        setTimeout(() => {
          if (!waiting.includes(entry)) return;
          waiting = waiting.filter((w) => w !== entry);
          reject(new Error('captcha timed out'));
        }, WAIT_MS);
      });
    },
    reset() {
      answer = '';
      ready.then((turnstile) => widget !== null && turnstile.reset(widget)).catch(() => {});
    },
  };
}
