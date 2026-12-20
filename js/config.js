/**
 * Supabase project that keeps the automatic copies (see supabase/lottery-backups.sql).
 * Leave both empty to turn the automatic copy off: the app then works only on the device.
 * The publishable (anon) key is meant to be public; the database only lets it call the
 * three backup functions, never read the table.
 */
export const CLOUD = {
  url: '',
  key: '',
};
