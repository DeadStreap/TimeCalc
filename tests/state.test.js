import { describe, expect, it } from 'vitest';
import { initialState, loadSettings, saveSettings } from '../src/state.js';
import { formatDateInput, parseSpbDateTime } from '../src/domain/time.js';

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value),
    removeItem: (key) => map.delete(key),
    dump: () => Object.fromEntries(map),
  };
}

describe('loadSettings', () => {
  it('возвращает null без настроек', () => {
    expect(loadSettings(fakeStorage())).toBeNull();
  });

  it('читает нули как валидные значения', () => {
    const storage = fakeStorage({
      'uspeyu.settings.v1': JSON.stringify({ prep: 0, buffer: 0 }),
    });
    expect(loadSettings(storage)).toEqual({ prep: 0, buffer: 0 });
  });

  it('отбрасывает мусор и отрицательные значения', () => {
    for (const value of [
      'не json',
      JSON.stringify({ prep: -5, buffer: 15 }),
      JSON.stringify({ prep: 45, buffer: 999 }),
      JSON.stringify({ prep: '45', buffer: 15 }),
      JSON.stringify({}),
    ]) {
      expect(loadSettings(fakeStorage({ 'uspeyu.settings.v1': value }))).toBeNull();
    }
  });

  it('не падает, если хранилище запрещено', () => {
    const storage = {
      getItem() {
        throw new Error('denied');
      },
    };
    expect(loadSettings(storage)).toBeNull();
  });
});

describe('saveSettings', () => {
  it('сохраняет и читает обратно, включая нули', () => {
    const storage = fakeStorage();
    saveSettings({ prep: 0, buffer: 5 }, storage);
    expect(loadSettings(storage)).toEqual({ prep: 0, buffer: 5 });
  });

  it('не падает при запрете записи', () => {
    expect(() =>
      saveSettings({ prep: 45, buffer: 15 }, {
        setItem() {
          throw new Error('denied');
        },
      })
    ).not.toThrow();
  });
});

describe('initialState', () => {
  it('ставит сегодня, если время ещё не прошло', () => {
    const state = initialState({
      now: parseSpbDateTime('2026-12-08T09:00:00'),
      settings: null,
    });
    expect(state.date).toBe('2026-12-08');
    expect(state.time).toBe('10:30');
    expect(state.prep).toBe(45);
    expect(state.buffer).toBe(15);
    expect(state.from).toBeNull();
    expect(state.to).toBeNull();
  });

  it('переносит на завтра, если время прошло', () => {
    const state = initialState({
      now: parseSpbDateTime('2026-12-08T23:00:00'),
      settings: null,
    });
    expect(state.date).toBe('2026-12-09');
  });

  it('сохраняет нулевые сборы и запас', () => {
    const state = initialState({
      now: parseSpbDateTime('2026-12-08T09:00:00'),
      settings: { prep: 0, buffer: 0 },
    });
    expect(state.prep).toBe(0);
    expect(state.buffer).toBe(0);
    expect(formatDateInput(parseSpbDateTime(`${state.date}T00:00:00`))).toBe(state.date);
  });
});
