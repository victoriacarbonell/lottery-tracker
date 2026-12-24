/** What is set in Ayuda, kept on this phone: text size, look and vibration. */
import { $ } from '../shared/utils.js';
import { canVibrate, vibrationOn, setVibration } from '../shared/haptics.js';
import { initTextSize } from './text-size.js';
import { initTheme } from './theme.js';

export function initSettings() {
  initTextSize();
  initTheme();
  $('#vibrateCard').hidden = !canVibrate();
  $('#vibrate').checked = vibrationOn();
  $('#vibrate').addEventListener('change', (event) => setVibration(event.target.checked));
}
