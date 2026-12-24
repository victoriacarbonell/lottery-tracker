/** When the cloud copy is brought up to date. How, in cloud.js. */
import { CloudError } from './cloud.js';

const MAX_RETRY_MS = 15 * 60_000;

/** One tab at a time, so two of them do not renew the session or upload at once. */
const oneTabAtATime = (work) =>
  globalThis.navigator?.locks ? navigator.locks.request('mis-loterias-cloud', work) : work();

/**
 * Keeps the cloud copy up to date: uploads a few seconds after the last change,
 * and again when the connection comes back if an upload failed. While it keeps failing it
 * waits longer each time, so it does not use up the battery or the data plan.
 */
export class Uploader {
  #deps;
  #delayMs;
  /** @type {{ account: import('./cloud.js').Account, key: CryptoKey } | null} */
  #target = null;
  /** @type {number | undefined} */
  #timer;
  #pending = false;
  /** @type {Promise<void> | null} */
  #running = null;
  #failures = 0;

  /**
   * @param {Object} deps
   * @param {() => object} deps.getState
   * @param {(result: { pending: boolean }) => void} deps.onUploaded  pending: something changed meanwhile.
   * @param {(error: CloudError) => void} deps.onFailed
   * @param {number} [deps.delayMs]
   */
  constructor({ delayMs = 4000, ...deps }) {
    this.#deps = deps;
    this.#delayMs = delayMs;
    addEventListener('online', () => this.#pending && this.#run());
  }

  /** Starts (or stops, with null) copying for this account and key. */
  use(account, key) {
    this.#target = account && key ? { account, key } : null;
    if (!this.#target) clearTimeout(this.#timer);
  }

  get active() {
    return Boolean(this.#target);
  }

  schedule() {
    if (!this.#target) return;
    this.#pending = true;
    this.#wait(this.#delayMs);
  }

  /** Uploads now; resolves when done, with everything up to this moment. */
  async now() {
    while (this.#running) await this.#running; // that one may have started before the last change
    this.#pending = true;
    await this.#run();
  }

  /** Looks for changes from other phones. With no connection it does nothing: there will be another time. */
  async pull() {
    if (!this.#target || this.#running) return this.#running;
    const target = this.#target;
    this.#running = oneTabAtATime(() => target.account.pull(target.key))
      .catch((error) => {
        if (target === this.#target && ['signedOut', 'key'].includes(error.reason)) this.#deps.onFailed(error);
      })
      .finally(() => {
        this.#running = null;
        if (this.#pending && this.#target) this.#wait(this.#delayMs);
      });
    return this.#running;
  }

  #wait(ms) {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.#run(), ms);
  }

  #run() {
    clearTimeout(this.#timer);
    if (!this.#target || this.#running) return this.#running;
    this.#pending = false;
    const target = this.#target;
    this.#running = oneTabAtATime(() => target.account.sync(this.#deps.getState, target.key))
      .then(
        () => this.#done(target),
        (error) => this.#failed(target, error),
      )
      .finally(() => this.#next());
    return this.#running;
  }

  #done(target) {
    this.#failures = 0;
    if (target === this.#target) this.#deps.onUploaded({ pending: this.#pending });
  }

  #failed(target, error) {
    if (target !== this.#target) return;
    this.#pending = true;
    this.#failures += 1;
    this.#deps.onFailed(error instanceof CloudError ? error : new CloudError('server'));
  }

  /** What to do after an upload: nothing, the changes made meanwhile, or another try. */
  #next() {
    this.#running = null;
    if (!this.#pending || !this.#target || navigator.onLine === false) return;
    this.#wait(this.#failures ? Math.min(MAX_RETRY_MS, this.#delayMs * 4 ** this.#failures) : this.#delayMs);
  }
}
