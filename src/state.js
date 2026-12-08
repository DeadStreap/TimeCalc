import { DEFAULTS } from './config.js';
import { addDays, combineDateTime, formatDateInput, spbNow } from './domain/time.js';

const SETTINGS_KEY = 'uspeyu.settings.v1';

export function loadSettings(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(SETTINGS_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    const prep = data?.prep;
    const buffer = data?.buffer;
    if (!Number.isInteger(prep) || prep < 0 || prep > 240) return null;
    if (!Number.isInteger(buffer) || buffer < 0 || buffer > 240) return null;
    return { prep, buffer };
  } catch {
    return null;
  }
}

export function saveSettings({ prep, buffer }, storage = globalThis.localStorage) {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify({ prep, buffer }));
  } catch {
    // Приватный режим может запрещать запись - расчёт всё равно работает.
  }
}

export function initialState({ now = spbNow(), settings = loadSettings() } = {}) {
  const deadline = combineDateTime(formatDateInput(now), DEFAULTS.time);
  const date = deadline && deadline <= now ? addDays(now, 1) : now;
  return {
    from: null,
    to: null,
    date: formatDateInput(date),
    time: DEFAULTS.time,
    prep: settings?.prep ?? DEFAULTS.prep,
    buffer: settings?.buffer ?? DEFAULTS.buffer,
  };
}
