import { describe, expect, it } from 'vitest';
import {
  normalizeItineraries,
  normalizeItinerary,
} from '../src/domain/route.js';
import { formatHM } from '../src/domain/time.js';
import center from './fixtures/route-center.json';
import kronstadt from './fixtures/route-kronstadt.json';
import walk from './fixtures/route-walk.json';
import empty from './fixtures/route-empty.json';

describe('normalizeItinerary', () => {
  it('разбирает реальный маршрут из центра', () => {
    const items = normalizeItineraries(center.result);
    expect(items).toHaveLength(11);

    const first = items[0];
    expect(formatHM(first.start)).toBe('10:01');
    expect(formatHM(first.end)).toBe('10:51');
    expect(first.durationMin).toBe(50);
    expect(first.transfers).toBe(1);
    expect(first.stages.map((stage) => stage.kind)).toEqual([
      'walk',
      'pathway',
      'metro',
      'transfer',
      'trolley',
      'walk',
    ]);
    expect(first.stages.at(-1).end.getTime()).toBe(first.end.getTime());
    expect(first.path.length).toBeGreaterThan(0);
    expect(first.stages[0].path[0][0]).toBeCloseTo(59.9, 0);
  });

  it('сохраняет названия остановок метро', () => {
    const [first] = normalizeItineraries(center.result);
    const metro = first.stages.find((stage) => stage.kind === 'metro');
    expect(metro.routeNumber).toBe('1');
    expect(metro.fromStop).toBe('Пл. Восстания');
    expect(metro.toStop).toBeTruthy();
    expect(metro.lineColor).toMatch(/^#/);
    expect(metro.stopsCount).toBeGreaterThan(1);
  });

  it('учитывает ожидание на пересадке', () => {
    const [first] = normalizeItineraries(center.result);
    const transfer = first.stages.find((stage) => stage.kind === 'transfer');
    expect(transfer.waitMin).toBe(3);
    expect(transfer.durationMin).toBe(9);
  });

  it('разбирает пеший маршрут', () => {
    const items = normalizeItineraries(walk.result);
    expect(items).toHaveLength(1);
    expect(items[0].stages).toHaveLength(1);
    expect(items[0].stages[0].kind).toBe('walk');
    expect(items[0].durationMin).toBe(6);
    expect(items[0].transfers).toBe(0);
  });

  it('разбирает маршрут в Кронштадт', () => {
    const items = normalizeItineraries(kronstadt.result);
    expect(items.length).toBeGreaterThan(1);
    const bus = items[0].stages.find((stage) => stage.kind === 'bus');
    expect(bus.routeNumber).toBe('101Э');
    expect(bus.durationMin).toBe(50);
    expect(bus.fromStop).toBeTruthy();
    expect(bus.toStop).toBeTruthy();
  });

  it('возвращает [] при success:false', () => {
    expect(normalizeItineraries(empty.result)).toEqual([]);
  });

  it('отбрасывает битые записи', () => {
    expect(normalizeItinerary({})).toBeNull();
    expect(
      normalizeItinerary({
        startTime: '2026-12-08T10:00:00',
        endTime: '2026-12-08T09:00:00',
        stages: [],
      })
    ).toBeNull();
    expect(
      normalizeItinerary({
        startTime: '2026-12-08T10:00:00',
        endTime: '2026-12-08T10:10:00',
        stages: [],
      })
    ).toBeNull();
  });
});
