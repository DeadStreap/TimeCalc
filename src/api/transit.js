import {
  MAX_ACCESS_MIN,
  MAX_TRANSFERS,
  TRANSIT_API,
  TRANSPORTS,
} from '../config.js';
import { formatSpbLocal } from '../domain/time.js';
import { getJson } from './http.js';

export function buildRoutesUrl({
  from,
  to,
  start,
  transports = TRANSPORTS,
  maxTransfers = MAX_TRANSFERS,
  maxAccessEgressDuration = MAX_ACCESS_MIN,
}) {
  if (!from || !to || !start) {
    throw new TypeError('Нужны from, to и start');
  }
  const params = new URLSearchParams({
    fromLat: String(from.lat),
    fromLon: String(from.lon),
    toLat: String(to.lat),
    toLon: String(to.lon),
    transports: transports.join(','),
    startTime: formatSpbLocal(start),
    maxTransfers: String(maxTransfers),
    maxAccessEgressDuration: String(maxAccessEgressDuration),
  });
  return `${TRANSIT_API}/routes?${params.toString()}`;
}

/** Сырые маршруты официального API. Пустой result и success:false - это «нет маршрута». */
export async function fetchItineraries({ from, to, start, signal, ...options }) {
  const url = buildRoutesUrl({ from, to, start, ...options });
  const data = await getJson(url, { signal });
  if (!data || data.success === false) return [];
  return Array.isArray(data.result) ? data.result : [];
}
