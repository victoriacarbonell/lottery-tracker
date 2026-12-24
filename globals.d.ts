/** What the page has that TypeScript does not know about: npm run typecheck. */
interface Window {
  /** Cloudflare Turnstile (js/cloud/captcha.js). */
  turnstile?: {
    render(box: HTMLElement, options: object): string;
    reset(widget: string): void;
  };
  /** Vercel Web Analytics (js/analytics.js). */
  va?: (...args: unknown[]) => void;
  vaq?: unknown[];
}

interface Navigator {
  /** iPhone: opened from the home screen. */
  standalone?: boolean;
}
