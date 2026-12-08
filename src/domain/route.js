import { LINE_BY_N } from '../data/metro.js';
import { addSeconds, minutesBetween, parseSpbDateTime } from './time.js';

const STAGE_TYPE = {
  walk: { kind: 'walk', title: 'Пешком' },
  subway: { kind: 'metro', title: 'Метро' },
  bus: { kind: 'bus', title: 'Автобус' },
  trolley: { kind: 'trolley', title: 'Троллейбус' },
  tram: { kind: 'tram', title: 'Трамвай' },
  transfer: { kind: 'transfer', title: 'Пересадка' },
  pathwaytransfer: { kind: 'pathway', title: 'Переход' },
};

function stagePath(rawPath) {
  if (!Array.isArray(rawPath)) return [];
  const points = [];
  for (const point of rawPath) {
    const lat = Number(point?.latitude);
    const lon = Number(point?.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lon)) points.push([lat, lon]);
  }
  return points;
}

function normalizeStage(raw, start, end, durationSec) {
  const info = STAGE_TYPE[raw?.type] || { kind: 'transit', title: 'Транспорт' };
  const durationMin = Math.max(0, Math.round(durationSec / 60));
  const stops = Array.isArray(raw.stops) ? raw.stops : [];
  const lineNumber = info.kind === 'metro' ? String(raw.routeNumber || '') : '';
  return {
    kind: info.kind,
    title: info.title,
    routeNumber: raw.routeNumber ? String(raw.routeNumber) : '',
    lineColor: LINE_BY_N[lineNumber]?.color || '',
    fromStop: stops[0]?.stopName || '',
    toStop: stops[stops.length - 1]?.stopName || '',
    stopsCount: stops.length,
    distanceM: Math.round(Number(raw.distance) || 0),
    durationSec,
    durationMin,
    waitMin: Math.round((Number(raw.waitTime) || 0) / 60),
    start,
    end,
    path: stagePath(raw.path),
  };
}

/** Сырой маршрут API → данные для UI. Битые записи отбрасываются. */
export function normalizeItinerary(raw) {
  const start = parseSpbDateTime(raw?.startTime);
  const end = parseSpbDateTime(raw?.endTime);
  if (!start || !end || end < start || !Array.isArray(raw.stages)) return null;

  const stages = [];
  let cursor = start;
  for (const rawStage of raw.stages) {
    const seconds = Math.round(
      Math.max(0, Number(rawStage?.time) || 0) + Math.max(0, Number(rawStage?.waitTime) || 0)
    );
    const stageEnd = addSeconds(cursor, seconds);
    const stage = normalizeStage(rawStage, cursor, stageEnd, seconds);
    if (stage.durationSec > 0 || stage.kind === 'transfer' || stage.kind === 'pathway') {
      stages.push(stage);
    }
    cursor = stageEnd;
  }

  if (!stages.length) return null;

  const path = [];
  for (const stage of stages) path.push(...stage.path);

  return {
    id: `${raw.startTime}|${raw.endTime}|${raw.stages.length}`,
    start,
    end,
    durationMin: Math.max(1, minutesBetween(start, end)),
    transfers:
      Number.isFinite(raw.numTransfers)
        ? Number(raw.numTransfers)
        : stages.filter((stage) => stage.kind === 'transfer').length,
    distanceM: Math.round(Number(raw.sumDistance) || 0),
    stages,
    path,
  };
}

export function normalizeItineraries(rawList) {
  if (!Array.isArray(rawList)) return [];
  return rawList.map(normalizeItinerary).filter(Boolean);
}
