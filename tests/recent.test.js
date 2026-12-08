import { describe, expect, it } from 'vitest';
import {
  addRecent,
  clearRecent,
  dateForRestore,
  loadRecent,
  saveRecent,
} from '../src/domain/recent.js';
import { parseSpbDateTime } from '../src/domain/time.js';

const point = (name, lat = 59.93, lon = 30.31) => ({ name, lat, lon });

const entry = (over = {}) => ({
  from: point('Московский вокзал'),
  to: point('Технологический институт', 59.916, 30.318),
  date: '2026-12-08',
  time: '10:30',
  prep: 45,
  buffer: 15,
  savedAt: '2026-12-08T09:00:00.000Z',
  ...over,
});

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value),
    removeItem: (key) => map.delete(key),
    raw: () => map.get('uspeyu.recent.v1'),
  };
}

describe('addRecent', () => {
  it('добавляет маршрут в начало', () => {
    const items = addRecent([], entry());
    expect(items).toHaveLength(1);
    expect(items[0].from.name).toBe('Московский вокзал');
  });

  it('не дублирует пару, а поднимает её наверх с новыми данными', () => {
    const first = entry();
    const second = entry({
      from: point('Балтийский вокзал', 59.9, 30.3),
      to: point('Пулково', 59.8, 30.27),
    });
    const updated = entry({ time: '11:00' });
    const items = addRecent(addRecent([], first), second);
    const result = addRecent(items, updated);
    expect(result).toHaveLength(2);
    expect(result[0].time).toBe('11:00');
    expect(result[0].from.name).toBe(first.from.name);
  });

  it('держит не больше шести записей', () => {
    let items = [];
    for (let i = 0; i < 8; i += 1) {
      items = addRecent(
        items,
        entry({ from: point(`Точка ${i}`, 59.9 + i / 100, 30.3), time: `0${i}:00` })
      );
    }
    expect(items).toHaveLength(6);
    expect(items[0].from.name).toBe('Точка 7');
  });

  it('игнорирует битую запись', () => {
    expect(addRecent([], { from: 'нет' })).toEqual([]);
    expect(addRecent([], entry({ from: { name: 'x', lat: 'нет', lon: 1 } }))).toEqual([]);
  });
});

describe('loadRecent', () => {
  it('читает валидные записи и отбрасывает битые', () => {
    const storage = fakeStorage({
      'uspeyu.recent.v1': JSON.stringify([
        entry(),
        { from: null },
        entry({ date: '08.12.2026' }),
        entry({ to: point('Дом', 59.95, 30.4), time: '09:00' }),
      ]),
    });
    const items = loadRecent(storage);
    expect(items).toHaveLength(2);
    expect(items[1].time).toBe('09:00');
  });

  it('возвращает [] на битый JSON', () => {
    expect(loadRecent(fakeStorage({ 'uspeyu.recent.v1': '{oops' }))).toEqual([]);
  });

  it('не падает, если хранилище запрещено', () => {
    expect(
      loadRecent({
        getItem() {
          throw new Error('denied');
        },
      })
    ).toEqual([]);
  });
});

describe('saveRecent и clearRecent', () => {
  it('сохраняет и очищает историю', () => {
    const storage = fakeStorage();
    saveRecent([entry()], storage);
    expect(loadRecent(storage)).toHaveLength(1);
    clearRecent(storage);
    expect(loadRecent(storage)).toEqual([]);
  });

  it('не падает при запрете записи', () => {
    expect(() =>
      saveRecent([entry()], {
        setItem() {
          throw new Error('denied');
        },
      })
    ).not.toThrow();
    expect(() =>
      clearRecent({
        removeItem() {
          throw new Error('denied');
        },
      })
    ).not.toThrow();
  });
});

describe('dateForRestore', () => {
  const now = parseSpbDateTime('2026-12-08T10:00:00');

  it('вчерашнюю дату заменяет на сегодня', () => {
    expect(dateForRestore('2026-12-07', now)).toBe('2026-12-08');
  });

  it('сегодняшнюю и будущую оставляет', () => {
    expect(dateForRestore('2026-12-08', now)).toBe('2026-12-08');
    expect(dateForRestore('2026-12-09', now)).toBe('2026-12-09');
  });
});
