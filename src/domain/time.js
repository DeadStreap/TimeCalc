export const SPB_TZ = 'Europe/Moscow';

const partsFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: SPB_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

const pad2 = (n) => String(n).padStart(2, '0');

/** Компоненты текущего момента в часовом поясе Санкт-Петербурга. */
export function spbParts(date = new Date()) {
  const parts = {};
  for (const part of partsFormatter.formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour,
    minute: parts.minute,
    second: parts.second,
  };
}

/**
 * «Сейчас» по часам Санкт-Петербурга в виде Date, у которого локальные
 * get-методы совпадают с питерскими. Так вся арифметика идёт по настенным
 * часам, а не по поясу устройства.
 */
export function spbNow(date = new Date()) {
  const p = spbParts(date);
  return new Date(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, 0);
}

export function formatHM(date) {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function formatHMS(date) {
  return `${formatHM(date)}:${pad2(date.getSeconds())}`;
}

/** Строка для API: локальное время СПб без часового пояса. */
export function formatSpbLocal(date) {
  return (
    `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}` +
    `T${formatHMS(date)}`
  );
}

/** Разбирает ISO без зоны как настенное время СПб (в компонентах устройства). */
export function parseSpbDateTime(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(iso || ''));
  if (!m) return null;
  const date = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0), 0);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function combineDateTime(dateStr, timeStr) {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr || '');
  const tm = /^(\d{2}):(\d{2})$/.exec(timeStr || '');
  if (!dm || !tm) return null;
  const date = new Date(+dm[1], +dm[2] - 1, +dm[3], +tm[1], +tm[2], 0, 0);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDateInput(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function addMinutes(date, minutes) {
  const next = new Date(date.getTime());
  next.setMinutes(next.getMinutes() + minutes);
  return next;
}

export function addSeconds(date, seconds) {
  const next = new Date(date.getTime());
  next.setSeconds(next.getSeconds() + seconds);
  return next;
}

export function addDays(date, days) {
  const next = new Date(date.getTime());
  next.setDate(next.getDate() + days);
  return next;
}

export function minutesBetween(from, to) {
  return Math.round((to.getTime() - from.getTime()) / 60000);
}

export function floor5(minutes) {
  return Math.floor(minutes / 5) * 5;
}

/** Округляет время вниз до пяти минут: рекомендуемый выход и подъём. */
export function floorTo5Minutes(date) {
  const next = new Date(date.getTime());
  next.setMinutes(floor5(next.getMinutes()), 0, 0);
  return next;
}

export function isSameDay(a, b) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** «45 мин», «1 ч 20 мин». */
export function formatDuration(totalMinutes) {
  const minutes = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} мин`;
  if (m === 0) return `${h} ч`;
  return `${h} ч ${m} мин`;
}

/** «сегодня» / «завтра» / «8 декабря» для подписи даты. */
export function describeDay(date, now = spbNow()) {
  if (isSameDay(date, now)) return 'сегодня';
  if (isSameDay(date, addDays(now, 1))) return 'завтра';
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' }).format(date);
}
