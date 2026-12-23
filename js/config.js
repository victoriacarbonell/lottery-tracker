/**
 * Supabase project that keeps the automatic copies (see supabase/lottery-backups.sql).
 * Leave both empty to turn the automatic copy off: the app then works only on the device.
 * The publishable key is meant to be public: row level security lets each signed-in
 * person reach only their own copy. Never put the secret or service_role key here.
 * captcha is the public Cloudflare Turnstile site key (see js/captcha.js); its secret key
 * goes only in Supabase (Authentication → Attack Protection). Empty = no check.
 */
export const CLOUD = {
  url: 'https://lieonvmasbahcaumssiw.supabase.co',
  key: 'sb_publishable_WlAXefs8CBQ45nUmKQR_sw_HV9Ny8-h',
  captcha: '0x4AAAAAAG-lLYHxFM7zx3rg',
};
