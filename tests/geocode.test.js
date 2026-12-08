import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildNominatimUrl,
  buildPlaciumUrl,
  mapPlacium,
  resetNominatimThrottle,
  searchAddresses,
  searchLocal,
} from '../src/api/geocode.js';

const jsonResponse = (data) => ({ ok: true, json: async () => data });

beforeEach(() => {
  resetNominatimThrottle();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('searchLocal', () => {
  it('находит станцию метро без сети', () => {
    const items = searchLocal('Технолог');
    expect(items[0].name).toBe('Технологический институт');
    expect(items[0].kind).toBe('metro');
    expect(items[0].source).toBe('local');
  });

  it('находит популярное место', () => {
    const items = searchLocal('Пулково');
    expect(items[0].name).toBe('Аэропорт Пулково');
  });

  it('находит вуз по короткому названию', () => {
    const items = searchLocal('РГПУ Герцена');
    expect(items[0].name).toBe('РГПУ им. А. И. Герцена');
    expect(items[0].kind).toBe('uni');
  });

  it('ведёт СПбГУТ на Большевиков, а не на Мойку', () => {
    const items = searchLocal('СПбГУТ');
    expect(items[0].name).toBe('СПбГУТ (Большевиков, 22)');
    expect(items[0].lat).toBeCloseTo(59.901814);
    expect(items[0].lon).toBeCloseTo(30.491713);
  });

  it('находит вуз по полному названию', () => {
    const items = searchLocal('университет телекоммуникаций');
    expect(items[0].name).toBe('СПбГУТ (Большевиков, 22)');
  });

  it('возвращает пусто на короткий запрос', () => {
    expect(searchLocal('')).toEqual([]);
  });
});

describe('mapPlacium', () => {
  it('разбирает обычный адрес', () => {
    const item = mapPlacium({
      address:
        'Санкт-Петербург, Центральный район, Дворцовый округ, Казанский остров, Невский проспект, 20',
      geolat: 59.93635,
      geolon: 30.321102,
      data: {
        'addr:street': 'Невский проспект',
        'addr:housenumber': '20',
        'addr:city': 'Санкт-Петербург',
        'addr:district': 'Центральный район',
      },
    });
    expect(item.name).toBe('Невский проспект, 20');
    expect(item.sub).toBe('Санкт-Петербург, Центральный район');
    expect(item.kind).toBe('address');
  });

  it('разбирает остановку метро и полосу', () => {
    const item = mapPlacium({
      address:
        'Санкт-Петербург, Адмиралтейский район, метро Московско-Петроградская линия (Линия 2), остановка Технологический институт 1',
      geolat: 59.915188,
      geolon: 30.31748,
      data: {},
    });
    expect(item.name).toBe('Технологический институт');
    expect(item.kind).toBe('metro');
    expect(item.lines).toEqual([2]);
    expect(item.sub).toContain('линия 2');
  });

  it('отбрасывает запись без координат', () => {
    expect(mapPlacium({ address: 'что-то' })).toBeNull();
  });
});

describe('URL-ы геокодеров', () => {
  it('Placium передаёт регион и лимит', () => {
    const url = new URL(buildPlaciumUrl('Невский проспект 20'), 'https://app.test');
    expect(url.searchParams.get('searchString')).toBe('Невский проспект 20');
    expect(url.searchParams.get('custom')).toBe('true');
    expect(url.searchParams.get('filter')).toContain('Санкт-Петербург');
    expect(url.searchParams.get('limit')).toBe('8');
  });

  it('Nominatim просит русские подписи и рамку СПб', () => {
    const url = new URL(buildNominatimUrl('Кронштадт проспект Ленина 1'));
    expect(url.searchParams.get('format')).toBe('jsonv2');
    expect(url.searchParams.get('accept-language')).toBe('ru');
    expect(url.searchParams.get('viewbox')).toBe('29.4,60.2,30.8,59.7');
  });
});

describe('searchAddresses', () => {
  it('не идёт в Nominatim, если Placium что-то нашёл', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse([
        {
          address: 'Санкт-Петербург, Невский проспект, 20',
          geolat: 59.93635,
          geolon: 30.321102,
          data: { 'addr:street': 'Невский проспект', 'addr:housenumber': '20' },
        },
      ])
    );
    vi.stubGlobal('fetch', fetchMock);
    const items = await searchAddresses('Невский проспект 20');
    expect(items[0].source).toBe('placium');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('падает в Nominatim, если Placium пуст', async () => {
    const calls = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        calls.push(String(url));
        if (String(url).includes('placium')) return jsonResponse([]);
        return jsonResponse([
          {
            display_name: '1, проспект Ленина, Кронштадт, Санкт-Петербург, Россия',
            name: 'проспект Ленина, 1',
            lat: '60.0004934',
            lon: '29.7685877',
            osm_type: 'W',
            osm_id: 1,
          },
        ]);
      })
    );
    const items = await searchAddresses('Кронштадт проспект Ленина 1');
    expect(calls).toHaveLength(2);
    expect(calls[1]).toContain('nominatim');
    expect(items[0].source).toBe('nominatim');
    expect(items[0].lat).toBeCloseTo(60.0004934);
  });

  it('собирает понятное имя дома, если Nominatim не дал name', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        if (String(url).includes('placium')) return jsonResponse([]);
        return jsonResponse([
          {
            display_name: '1, проспект Ленина, Кронштадт, Санкт-Петербург, Россия',
            name: '',
            lat: '60.0004934',
            lon: '29.7685877',
            osm_type: 'W',
            osm_id: 2,
          },
        ]);
      })
    );
    const items = await searchAddresses('Кронштадт проспект Ленина 1');
    expect(items[0].name).toBe('проспект Ленина, 1');
    expect(items[0].sub).toContain('Кронштадт');
  });

  it('возвращает локальные подсказки, даже если сеть упала', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('offline');
      })
    );
    const items = await searchAddresses('Технолог');
    expect(items[0].name).toBe('Технологический институт');
  });

  it('бросает ошибку, если ничего не нашлось и сеть упала', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 503 }))
    );
    await expect(searchAddresses('Несуществующий адрес 999')).rejects.toMatchObject({
      kind: 'http',
    });
  });
});
