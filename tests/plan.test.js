import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/http.js';
import { chooseLatest, findBestTrip } from '../src/domain/plan.js';
import {
  formatHM,
  formatSpbLocal,
  minutesBetween,
  parseSpbDateTime,
} from '../src/domain/time.js';

const trip = (start, end) => {
  const from = parseSpbDateTime(start);
  const to = parseSpbDateTime(end);
  return {
    start: from,
    end: to,
    durationMin: minutesBetween(from, to),
    stages: [{ kind: 'metro' }],
  };
};

function fetchByTime(table) {
  const calls = [];
  const fetchTrips = vi.fn(async (start) => {
    calls.push(formatSpbLocal(start));
    const value = table[formatHM(start)];
    return typeof value === 'function' ? value() : value || [];
  });
  return { fetchTrips, calls };
}

const at = (iso) => parseSpbDateTime(iso);

describe('chooseLatest', () => {
  it('берёт самый поздний выезд, который успевает', () => {
    const trips = [
      trip('2026-12-08T09:40:00', '2026-12-08T10:10:00'),
      trip('2026-12-08T09:50:00', '2026-12-08T10:20:00'),
      trip('2026-12-08T10:00:00', '2026-12-08T10:40:00'),
    ];
    const best = chooseLatest(trips, at('2026-12-08T10:30:00'));
    expect(formatHM(best.start)).toBe('09:50');
  });

  it('возвращает null, если никто не успевает', () => {
    expect(chooseLatest([trip('2026-12-08T10:00:00', '2026-12-08T10:40:00')], at('2026-12-08T10:30:00'))).toBeNull();
  });
});

describe('findBestTrip', () => {
  it('находит маршрут, подъём и выход', async () => {
    const { fetchTrips, calls } = fetchByTime({
      '07:15': [trip('2026-12-08T09:00:00', '2026-12-08T09:28:00')],
      '09:45': [
        trip('2026-12-08T09:47:00', '2026-12-08T10:12:00'),
        trip('2026-12-08T10:00:00', '2026-12-08T10:40:00'),
      ],
    });

    const result = await findBestTrip({
      deadline: at('2026-12-08T10:30:00'),
      prep: 45,
      buffer: 15,
      now: at('2026-12-08T08:00:00'),
      fetchTrips,
    });

    expect(result.status).toBe('ok');
    expect(formatHM(result.trip.start)).toBe('09:47');
    expect(formatHM(result.wake)).toBe('09:00');
    expect(formatHM(result.departure)).toBe('09:45');
    expect(result.leaveNow).toBeNull();
    expect(calls).toEqual(['2026-12-08T07:15:00', '2026-12-08T09:45:00']);
  });

  it('выбирает самый поздний из нескольких вариантов', async () => {
    const { fetchTrips } = fetchByTime({
      '07:30': [trip('2026-12-08T09:00:00', '2026-12-08T09:20:00')],
      '10:08': [
        trip('2026-12-08T10:10:00', '2026-12-08T10:20:00'),
        trip('2026-12-08T10:15:00', '2026-12-08T10:25:00'),
        trip('2026-12-08T10:20:00', '2026-12-08T10:40:00'),
      ],
    });

    const result = await findBestTrip({
      deadline: at('2026-12-08T10:30:00'),
      prep: 0,
      buffer: 0,
      now: at('2026-12-08T08:00:00'),
      fetchTrips,
    });

    expect(result.status).toBe('ok');
    expect(formatHM(result.trip.start)).toBe('10:15');
    expect(formatHM(result.wake)).toBe('10:15');
    expect(formatHM(result.departure)).toBe('10:15');
  });

  it('делает повторный запрос на 15 минут раньше при промахе', async () => {
    const { fetchTrips, calls } = fetchByTime({
      '07:30': [trip('2026-12-08T09:00:00', '2026-12-08T09:20:00')],
      '10:08': [],
      '09:53': [trip('2026-12-08T09:55:00', '2026-12-08T10:20:00')],
    });

    const result = await findBestTrip({
      deadline: at('2026-12-08T10:30:00'),
      prep: 0,
      buffer: 0,
      now: at('2026-12-08T08:00:00'),
      fetchTrips,
    });

    expect(result.status).toBe('ok');
    expect(formatHM(result.trip.start)).toBe('09:55');
    expect(calls).toHaveLength(3);
  });

  it('сообщает, что выйти уже не успели, и показывает маршрут сейчас', async () => {
    const { fetchTrips } = fetchByTime({
      '07:30': [trip('2026-12-08T09:00:00', '2026-12-08T09:45:00')],
      '09:43': [trip('2026-12-08T09:47:00', '2026-12-08T10:12:00')],
      '09:55': [trip('2026-12-08T09:55:00', '2026-12-08T10:42:00')],
    });

    const result = await findBestTrip({
      deadline: at('2026-12-08T10:30:00'),
      prep: 45,
      buffer: 0,
      now: at('2026-12-08T09:55:00'),
      fetchTrips,
    });

    expect(result.status).toBe('late-departure');
    expect(formatHM(result.wake)).toBe('09:00');
    expect(formatHM(result.departure)).toBe('09:45');
    expect(formatHM(result.leaveNow.end)).toBe('10:42');
  });

  it('мягко предупреждает, что вставать было пора, но выйти ещё можно', async () => {
    const { fetchTrips } = fetchByTime({
      '07:30': [trip('2026-12-08T09:00:00', '2026-12-08T09:45:00')],
      '09:43': [trip('2026-12-08T09:47:00', '2026-12-08T10:12:00')],
      '09:20': [trip('2026-12-08T09:20:00', '2026-12-08T09:45:00')],
    });

    const result = await findBestTrip({
      deadline: at('2026-12-08T10:30:00'),
      prep: 45,
      buffer: 0,
      now: at('2026-12-08T09:20:00'),
      fetchTrips,
    });

    expect(result.status).toBe('late-wake');
    expect(formatHM(result.trip.start)).toBe('09:47');
    expect(formatHM(result.leaveNow.end)).toBe('09:45');
  });

  it('если выйти сейчас - ещё успеваешь, хотя плановый выезд пропущен', async () => {
    const { fetchTrips } = fetchByTime({
      '07:15': [trip('2026-12-08T09:00:00', '2026-12-08T09:20:00')],
      '09:53': [trip('2026-12-08T10:00:00', '2026-12-08T10:20:00')],
      '09:38': [],
      '09:55': [trip('2026-12-08T09:55:00', '2026-12-08T10:25:00')],
    });

    const result = await findBestTrip({
      deadline: at('2026-12-08T10:30:00'),
      prep: 45,
      buffer: 15,
      now: at('2026-12-08T09:55:00'),
      fetchTrips,
    });

    expect(result.status).toBe('now-ok');
    expect(formatHM(result.trip.end)).toBe('10:25');
    expect(formatHM(result.wake)).toBe('09:10');
    expect(result.planned).toBeNull();
  });

  it('если выйти сейчас - всё равно опоздаешь', async () => {
    const { fetchTrips } = fetchByTime({
      '07:15': [trip('2026-12-08T09:00:00', '2026-12-08T09:20:00')],
      '09:53': [trip('2026-12-08T10:00:00', '2026-12-08T10:20:00')],
      '09:38': [],
      '09:55': [trip('2026-12-08T09:55:00', '2026-12-08T10:42:00')],
    });

    const result = await findBestTrip({
      deadline: at('2026-12-08T10:30:00'),
      prep: 45,
      buffer: 15,
      now: at('2026-12-08T09:55:00'),
      fetchTrips,
    });

    expect(result.status).toBe('late');
    expect(formatHM(result.trip.end)).toBe('10:42');
    expect(result.planned).toBeNull();
  });

  it('возвращает no-route, если пробный запрос пуст', async () => {
    const { fetchTrips, calls } = fetchByTime({ '07:15': [] });
    const result = await findBestTrip({
      deadline: at('2026-12-08T10:30:00'),
      prep: 45,
      buffer: 15,
      now: at('2026-12-08T08:00:00'),
      fetchTrips,
    });
    expect(result.status).toBe('no-route');
    expect(calls).toHaveLength(1);
  });

  it('не роняет расчёт, если запрос «сейчас» упал', async () => {
    const { fetchTrips } = fetchByTime({
      '07:30': [trip('2026-12-08T09:00:00', '2026-12-08T09:45:00')],
      '09:43': [trip('2026-12-08T09:47:00', '2026-12-08T10:12:00')],
      '09:55': () => {
        throw new ApiError('network', 'offline');
      },
    });

    const result = await findBestTrip({
      deadline: at('2026-12-08T10:30:00'),
      prep: 45,
      buffer: 0,
      now: at('2026-12-08T09:55:00'),
      fetchTrips,
    });

    expect(result.status).toBe('late-departure');
    expect(result.leaveNow).toBeNull();
  });

  it('поддерживает нулевые сборы и запас', async () => {
    const { fetchTrips } = fetchByTime({
      '07:30': [trip('2026-12-08T09:00:00', '2026-12-08T09:45:00')],
      '09:43': [trip('2026-12-08T09:47:00', '2026-12-08T10:12:00')],
    });

    const result = await findBestTrip({
      deadline: at('2026-12-08T10:30:00'),
      prep: 0,
      buffer: 0,
      now: at('2026-12-08T08:00:00'),
      fetchTrips,
    });

    expect(result.status).toBe('ok');
    expect(formatHM(result.wake)).toBe('09:45');
    expect(formatHM(result.departure)).toBe('09:45');
  });

  it('работает через полночь', async () => {
    const { fetchTrips } = fetchByTime({
      '21:30': [trip('2026-12-08T23:50:00', '2026-12-09T00:25:00')],
      '23:53': [trip('2026-12-08T23:55:00', '2026-12-09T00:25:00')],
    });

    const result = await findBestTrip({
      deadline: at('2026-12-09T00:30:00'),
      prep: 0,
      buffer: 0,
      now: at('2026-12-08T22:00:00'),
      fetchTrips,
    });

    expect(result.status).toBe('ok');
    expect(formatSpbLocal(result.trip.end)).toBe('2026-12-09T00:25:00');
    expect(formatHM(result.wake)).toBe('23:55');
  });
});
