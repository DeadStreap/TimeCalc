import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMinutes,
  combineDateTime,
  describeDay,
  floor5,
  formatDateInput,
  formatDuration,
  formatHM,
  formatSpbLocal,
  parseSpbDateTime,
  spbNow,
} from '../src/domain/time.js';

describe('spbNow', () => {
  it('показывает питерское время, а не пояс устройства', () => {
    const now = spbNow(new Date('2026-12-08T07:00:00Z'));
    expect(now.getFullYear()).toBe(2026);
    expect(now.getMonth()).toBe(11);
    expect(now.getDate()).toBe(8);
    expect(now.getHours()).toBe(10);
    expect(now.getMinutes()).toBe(0);
  });
});

describe('formatSpbLocal', () => {
  it('пишет локальное время без Z', () => {
    const date = parseSpbDateTime('2026-12-08T10:08:44');
    expect(formatSpbLocal(date)).toBe('2026-12-08T10:08:44');
    expect(formatSpbLocal(date)).not.toContain('Z');
  });
});

describe('parseSpbDateTime', () => {
  it('разбирает ISO без зоны', () => {
    const date = parseSpbDateTime('2026-12-08T10:08:44');
    expect(date.getHours()).toBe(10);
    expect(date.getMinutes()).toBe(8);
  });

  it('возвращает null на мусор', () => {
    expect(parseSpbDateTime('')).toBeNull();
    expect(parseSpbDateTime('завтра')).toBeNull();
  });
});

describe('combineDateTime', () => {
  it('собирает дату и время', () => {
    const date = combineDateTime('2026-12-08', '10:30');
    expect(formatHM(date)).toBe('10:30');
    expect(formatDateInput(date)).toBe('2026-12-08');
  });

  it('возвращает null, если поля пустые', () => {
    expect(combineDateTime('', '10:30')).toBeNull();
    expect(combineDateTime('2026-12-08', '')).toBeNull();
  });
});

describe('addMinutes', () => {
  it('переходит через полночь', () => {
    const date = parseSpbDateTime('2026-12-08T23:50:00');
    const next = addMinutes(date, 40);
    expect(formatSpbLocal(next)).toBe('2026-12-09T00:30:00');
  });

  it('идёт назад через полночь', () => {
    const date = parseSpbDateTime('2026-12-09T00:10:00');
    const prev = addMinutes(date, -20);
    expect(formatSpbLocal(prev)).toBe('2026-12-08T23:50:00');
  });
});

describe('addDays', () => {
  it('переходит через границу месяца', () => {
    const date = parseSpbDateTime('2026-12-31T10:00:00');
    expect(formatSpbLocal(addDays(date, 1))).toBe('2027-01-01T10:00:00');
  });
});

describe('floor5', () => {
  it('округляет вниз до пяти минут', () => {
    expect(floor5(9 * 60 + 3)).toBe(9 * 60);
    expect(floor5(9 * 60 + 5)).toBe(9 * 60 + 5);
    expect(floor5(9 * 60 + 59)).toBe(9 * 60 + 55);
  });
});

describe('formatDuration', () => {
  it('пишет минуты и часы', () => {
    expect(formatDuration(0)).toBe('0 мин');
    expect(formatDuration(42)).toBe('42 мин');
    expect(formatDuration(60)).toBe('1 ч');
    expect(formatDuration(80)).toBe('1 ч 20 мин');
  });
});

describe('describeDay', () => {
  it('различает сегодня и завтра', () => {
    const now = parseSpbDateTime('2026-12-08T10:00:00');
    expect(describeDay(parseSpbDateTime('2026-12-08T18:00:00'), now)).toBe('сегодня');
    expect(describeDay(parseSpbDateTime('2026-12-09T08:00:00'), now)).toBe('завтра');
  });
});
