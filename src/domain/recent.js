import { RECENT_KEY, RECENT_LIMIT } from '../config.js';
import { combineDateTime, formatDateInput, spbNow } from './time.js';

const isPoint = (point) =>
  point &&
  typeof point.name === 'string' &&
  Number.isFinite(Number(point.lat)) &&
  Number.isFinite(Number(point.lon));

const cleanPoint = (point) => ({
  name: point.name.slice(0, 300),
  lat: Number(point.lat),
  lon: Number(point.lon),
});

const pairKey = (from, to) =>
  `${from.lat.toFixed(5)},${from.lon.toFixed(5)}|${to.lat.toFixed(5)},${to.lon.toFixed(5)}`;

const cleanMinutes = (value, fallback) => {
  const minutes = Number(value);
  return Number.isInteger(minutes) && minutes >= 0 && minutes <= 240 ? minutes : fallback;
};

function cleanEntry(raw) {
  if (!raw || !isPoint(raw.from) || !isPoint(raw.to)) return null;
  if (typeof raw.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(raw.time)) return null;
  const when = combineDateTime(raw.date, raw.time);
  if (!when || formatDateInput(when) !== raw.date) return null;
  return {
    from: cleanPoint(raw.from),
    to: cleanPoint(raw.to),
    date: raw.date,
    time: raw.time,
    prep: cleanMinutes(raw.prep, 45),
    buffer: cleanMinutes(raw.buffer, 15),
    savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : '',
  };
}

export function loadRecent(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(RECENT_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.map(cleanEntry).filter(Boolean).slice(0, RECENT_LIMIT);
  } catch {
    return [];
  }
}

export function saveRecent(items, storage = globalThis.localStorage) {
  try {
    storage?.setItem(RECENT_KEY, JSON.stringify(items.slice(0, RECENT_LIMIT)));
  } catch {
    // История не критична: приватный режим просто её не сохранит.
  }
}

export function addRecent(items, entry, limit = RECENT_LIMIT) {
  const clean = cleanEntry(entry);
  if (!clean) return items;
  const key = pairKey(clean.from, clean.to);
  return [clean, ...items.filter((item) => pairKey(item.from, item.to) !== key)].slice(
    0,
    limit
  );
}

export function clearRecent(storage = globalThis.localStorage) {
  try {
    storage?.removeItem(RECENT_KEY);
  } catch {
    // см. saveRecent
  }
}

/** Вчерашняя дата из истории при восстановлении заменяется на сегодня. */
export function dateForRestore(date, now = spbNow()) {
  const today = formatDateInput(now);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && date < today ? today : date;
}
