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

/** @type {Promise<NonNullable<Window['turnstile']>> | null} */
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

class Captcha {
  #box;
  #siteKey;
  #answer = '';
  /** Who is waiting for an answer: { resolve, reject }. */
  #waiting = [];
  /** @type {string | null} */
  #widget = null;
  #ready;

  constructor(box, siteKey) {
    this.#box = box;
    this.#siteKey = siteKey;
    this.#start();
  }

  /** Cloudflare's answer. Rejects if it cannot get one. */
  async token() {
    // If Cloudflare could not be reached (no signal), pressing again tries once more.
    await this.#ready.catch(() => this.#start());
    if (this.#answer) return this.#answer;
    return this.#nextAnswer();
  }

  reset() {
    this.#answer = '';
    this.#ready.then((turnstile) => this.#widget !== null && turnstile.reset(this.#widget)).catch(() => {});
  }

  #start() {
    this.#ready = loadTurnstile().then((turnstile) => {
      this.#widget = turnstile.render(this.#box, this.#options());
      return turnstile;
    });
    this.#ready.catch(() => {}); // token() is who tells
    return this.#ready;
  }

  #options() {
    return {
      sitekey: this.#siteKey,
      language: 'es',
      theme: 'auto',
      size: 'flexible',
      appearance: 'interaction-only',
      callback: (token) => this.#settle(token),
      'expired-callback': () => {
        this.#answer = '';
      },
      'error-callback': () => {
        this.#settle('');
        return true;
      },
    };
  }

  /** @param {string} answer  Empty: it failed. */
  #settle(answer) {
    this.#answer = answer;
    for (const { resolve, reject } of this.#waiting) {
      if (answer) resolve(answer);
      else reject(new Error('captcha failed'));
    }
    this.#waiting = [];
  }

  #nextAnswer() {
    return new Promise((resolve, reject) => {
      const entry = { resolve, reject };
      this.#waiting.push(entry);
      setTimeout(() => {
        if (!this.#waiting.includes(entry)) return;
        this.#waiting = this.#waiting.filter((w) => w !== entry);
        reject(new Error('captcha timed out'));
      }, WAIT_MS);
    });
  }
}

/**
 * Puts the check in a box. With no site key it does nothing and token() gives ''.
 * @param {HTMLElement} box
 * @param {string} siteKey
 */
export function mountCaptcha(box, siteKey) {
  box.replaceChildren();
  return siteKey ? new Captcha(box, siteKey) : { token: async () => '', reset() {} };
}
