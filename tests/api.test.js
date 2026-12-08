import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, getJson } from '../src/api/http.js';
import { buildRoutesUrl, fetchItineraries } from '../src/api/transit.js';
import { parseSpbDateTime } from '../src/domain/time.js';

const routeArgs = {
  from: { lat: 59.93, lon: 30.31 },
  to: { lat: 59.85, lon: 30.24 },
  start: parseSpbDateTime('2026-12-08T10:00:00'),
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('buildRoutesUrl', () => {
  it('собирает параметры официального API', () => {
    const url = new URL(buildRoutesUrl(routeArgs), 'https://app.test');
    expect(url.origin + url.pathname).toBe('https://app.test/api/transport/routes');
    expect(url.searchParams.get('fromLat')).toBe('59.93');
    expect(url.searchParams.get('fromLon')).toBe('30.31');
    expect(url.searchParams.get('toLat')).toBe('59.85');
    expect(url.searchParams.get('toLon')).toBe('30.24');
    expect(url.searchParams.get('transports')).toBe('bus,trolley,tram,subway');
    expect(url.searchParams.get('maxTransfers')).toBe('3');
    expect(url.searchParams.get('maxAccessEgressDuration')).toBe('30');
  });

  it('отправляет локальное время СПб без Z', () => {
    const url = new URL(buildRoutesUrl(routeArgs), 'https://app.test');
    expect(url.searchParams.get('startTime')).toBe('2026-12-08T10:00:00');
    expect(url.searchParams.get('startTime')).not.toContain('Z');
  });

  it('бросает ошибку без точки или времени', () => {
    expect(() => buildRoutesUrl({ ...routeArgs, from: null })).toThrow(TypeError);
  });
});

describe('fetchItineraries', () => {
  it('возвращает [] при success:false', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({ success: false, result: [] }) }))
    );
    await expect(fetchItineraries(routeArgs)).resolves.toEqual([]);
  });

  it('возвращает сырые маршруты', async () => {
    const result = [{ sumTime: 100, startTime: '2026-12-08T10:00:00' }];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({ success: true, result }) }))
    );
    await expect(fetchItineraries(routeArgs)).resolves.toEqual(result);
  });
});

describe('getJson', () => {
  it('превращает HTTP-ошибку в ApiError http', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 500 })));
    const error = await getJson('https://example.test').catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.kind).toBe('http');
    expect(error.status).toBe(500);
  });

  it('различает сетевую ошибку', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('offline');
      })
    );
    const error = await getJson('https://example.test').catch((e) => e);
    expect(error.kind).toBe('network');
  });

  it('различает битый JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => {
          throw new SyntaxError('bad json');
        },
      }))
    );
    const error = await getJson('https://example.test').catch((e) => e);
    expect(error.kind).toBe('parse');
  });

  it('отменяется внешним AbortController', async () => {
    const controller = new AbortController();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url, { signal }) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => {
              const error = new Error('aborted');
              error.name = 'AbortError';
              reject(error);
            });
          })
      )
    );
    const promise = getJson('https://example.test', { signal: controller.signal });
    controller.abort();
    const error = await promise.catch((e) => e);
    expect(error.kind).toBe('aborted');
  });
});
