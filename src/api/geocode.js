import {
  GEOCODE_LIMIT,
  NOMINATIM_API,
  NOMINATIM_MIN_INTERVAL_MS,
  PLACIUM_API,
} from '../config.js';
import { LINE_BY_N, STATIONS } from '../data/metro.js';
import { PLACES } from '../data/places.js';
import { ApiError, getJson } from './http.js';

const KIND_LABEL = {
  address: 'Адрес',
  area: 'Район или город',
  landmark: 'Достопримечательность',
  mall: 'Торговый центр',
  metro: 'Метро',
  park: 'Парк',
  plane: 'Аэропорт',
  stadium: 'Стадион',
  stop: 'Остановка транспорта',
  train: 'Вокзал',
  uni: 'Университет',
};

const REGION_FILTER = JSON.stringify([
  { 'addr:region': 'Санкт-Петербург' },
  { 'addr:region': 'Ленинградская область' },
]);

const norm = (value) =>
  String(value || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ')
    .trim();

/** Локальные станции и популярные места: работают без сети и первыми в списке. */
export function searchLocal(query, limit = 4) {
  const q = norm(query);
  if (!q) return [];

  const scored = [];
  for (const station of STATIONS) {
    const name = norm(station.name);
    if (!name.includes(q)) continue;
    const rank = name.startsWith(q) ? 0 : name.split(/[\s-]+/).some((w) => w.startsWith(q)) ? 1 : 2;
    scored.push({
      rank,
      item: {
        id: `station:${station.name}`,
        name: station.name,
        sub: `Метро · ${station.lines.map((n) => `линия ${n}`).join(', ')}`,
        lat: station.lat,
        lon: station.lon,
        kind: 'metro',
        lines: [...station.lines],
        source: 'local',
      },
    });
  }

  for (const place of PLACES) {
    const searchable = norm([place.name, ...(place.aliases || [])].join(' '));
    if (!searchable.includes(q)) continue;
    const rank = searchable.startsWith(q)
      ? 0
      : searchable.split(/[\s-]+/).some((w) => w.startsWith(q))
        ? 1
        : 2;
    scored.push({
      rank: rank + 0.5,
      item: {
        id: `place:${place.name}`,
        name: place.name,
        sub: KIND_LABEL[place.kind] || 'Место',
        lat: place.lat,
        lon: place.lon,
        kind: place.kind,
        source: 'local',
      },
    });
  }

  scored.sort((a, b) => a.rank - b.rank || a.item.name.localeCompare(b.item.name, 'ru'));
  return scored.slice(0, limit).map((x) => x.item);
}

/** Ответ Placium → элемент подсказки. */
export function mapPlacium(raw) {
  const address = String(raw?.address || '').trim();
  const lat = Number(raw?.geolat);
  const lon = Number(raw?.geolon);
  if (!address || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;

  const data = raw.data || {};
  const stopMatch = /остановка\s+(.+)$/.exec(address);
  if (stopMatch) {
    const name = stopMatch[1].replace(/\s+\d{1,2}$/, '').trim();
    if (!name) return null;
    const lineNumbers = [
      ...new Set([...address.matchAll(/Линия\s+(\d+)/g)].map((m) => Number(m[1]))),
    ];
    const isMetro = /метро\s+.*линия/.test(address);
    return {
      id: `stop:${lat.toFixed(5)},${lon.toFixed(5)}`,
      name,
      sub: isMetro
        ? `Метро${lineNumbers.length ? ` · линия ${lineNumbers.join(', ')}` : ''}`
        : KIND_LABEL.stop,
      lat,
      lon,
      kind: isMetro ? 'metro' : 'stop',
      lines: lineNumbers,
      source: 'placium',
    };
  }

  const street = data['addr:street'];
  const house = data['addr:housenumber'];
  const name = street ? `${street}${house ? `, ${house}` : ''}` : address.split(',')[0].trim();
  const sub = [data['addr:city'] || data['addr:region'], data['addr:district']]
    .filter(Boolean)
    .join(', ');
  return {
    id: `addr:${lat.toFixed(5)},${lon.toFixed(5)}`,
    name,
    sub: sub || KIND_LABEL.address,
    lat,
    lon,
    kind: 'address',
    source: 'placium',
  };
}

export function buildPlaciumUrl(query, limit = GEOCODE_LIMIT) {
  const params = new URLSearchParams({
    searchString: query,
    limit: String(limit),
    custom: 'true',
    filter: REGION_FILTER,
  });
  return `${PLACIUM_API}?${params.toString()}`;
}

export async function searchPlacium(query, { signal } = {}) {
  const data = await getJson(buildPlaciumUrl(query), { signal });
  if (!Array.isArray(data)) return [];
  return data.map(mapPlacium).filter(Boolean);
}

export function buildNominatimUrl(query, limit = GEOCODE_LIMIT) {
  const params = new URLSearchParams({
    q: query,
    format: 'jsonv2',
    limit: String(limit),
    'accept-language': 'ru',
    countrycodes: 'ru',
    viewbox: '29.4,60.2,30.8,59.7',
    bounded: '0',
  });
  return `${NOMINATIM_API}?${params.toString()}`;
}

function mapNominatim(raw) {
  const lat = Number(raw?.lat);
  const lon = Number(raw?.lon);
  const label = String(raw?.display_name || '').trim();
  if (!label || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const parts = label.split(',').map((part) => part.trim());
  // У домов Nominatim отдаёт name: "" и display_name: "1, проспект Ленина, ...".
  const houseFirst = !raw.name && /^\d+[A-Za-zА-Яа-я/-]*$/.test(parts[0]);
  const rest = parts.slice(houseFirst ? 2 : 1);
  const fallbackName = houseFirst
    ? `${parts[1] || ''}, ${parts[0]}`.replace(/^, /, '')
    : parts[0];
  return {
    id: `osm:${raw.osm_type || 'x'}${raw.osm_id || `${lat},${lon}`}`,
    name: raw.name || fallbackName,
    sub: rest.slice(0, 2).join(', ') || KIND_LABEL.address,
    lat,
    lon,
    kind: 'address',
    source: 'nominatim',
  };
}

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new ApiError('aborted', 'Запрос отменён'));
      return;
    }
    const cleanup = () => signal?.removeEventListener('abort', onAbort);
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      cleanup();
      reject(new ApiError('aborted', 'Запрос отменён'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

let lastNominatimAt = 0;

/** Сброс троттлинга - для тестов. */
export function resetNominatimThrottle() {
  lastNominatimAt = 0;
}

export async function searchNominatim(query, { signal } = {}) {
  const waitMs = lastNominatimAt + NOMINATIM_MIN_INTERVAL_MS - Date.now();
  if (waitMs > 0) await delay(waitMs, signal);
  lastNominatimAt = Date.now();

  const data = await getJson(buildNominatimUrl(query), { signal });
  if (!Array.isArray(data)) return [];
  return data.map(mapNominatim).filter(Boolean);
}

/** Слияние подсказок: метро/остановки по названию, адреса - по координатам. */
export function dedupePlaces(items) {
  const out = [];
  const seen = new Map();
  for (const item of items) {
    const key =
      item.kind === 'metro' || item.kind === 'stop'
        ? `${item.kind}:${norm(item.name)}`
        : `${Number(item.lat).toFixed(5)},${Number(item.lon).toFixed(5)}`;
    const existing = seen.get(key);
    if (existing) {
      if (item.lines?.length) {
        existing.lines = [...new Set([...(existing.lines || []), ...item.lines])];
      }
      continue;
    }
    const copy = { ...item, lines: item.lines ? [...item.lines] : undefined };
    seen.set(key, copy);
    out.push(copy);
  }
  return out;
}

/**
 * Подсказки адресов: локальные → Placium → Nominatim (только если Placium пуст).
 * Локальные результаты не теряем, если сеть упала.
 */
export async function searchAddresses(query, { signal, limit = GEOCODE_LIMIT } = {}) {
  const q = String(query || '').trim();
  if (q.length < 2) return searchLocal(q, limit);

  const local = searchLocal(q, 4);
  let remote = [];
  let failure = null;

  try {
    remote = await searchPlacium(q, { signal });
  } catch (error) {
    if (error?.kind === 'aborted') throw error;
    failure = error;
  }

  if (!remote.length) {
    try {
      remote = await searchNominatim(q, { signal });
    } catch (error) {
      if (error?.kind === 'aborted') throw error;
      failure = failure || error;
    }
  }

  const items = dedupePlaces([...local, ...remote]).slice(0, limit);
  if (!items.length && failure) throw failure;
  return items;
}
