import https from 'node:https';
import { RUSSIAN_CA } from '../api/_ca.js';
import { buildRoutesUrl } from '../src/api/transit.js';
import { normalizeItineraries } from '../src/domain/route.js';
import {
  addDays,
  combineDateTime,
  formatDateInput,
  formatSpbLocal,
  spbNow,
} from '../src/domain/time.js';

const CASES = [
  {
    name: 'Центр: Московский вокзал → Кировский завод',
    from: { lat: 59.92938, lon: 30.36231 },
    to: { lat: 59.8499, lon: 30.23977 },
  },
  {
    name: 'Кронштадт: Гостиный двор → Кронштадт',
    from: { lat: 59.92993, lon: 30.31015 },
    to: { lat: 60.00043, lon: 29.76888 },
  },
];

const start = combineDateTime(formatDateInput(addDays(spbNow(), 1)), '10:00');

function getJson(url) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, { ca: RUSSIAN_CA, timeout: 15000 }, (response) => {
      if (response.statusCode !== 200) {
        response.resume();
        reject(new Error(`HTTP ${response.statusCode}`));
        return;
      }

      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => {
        body += chunk;
        if (body.length > 8_000_000) {
          request.destroy(new Error('ответ слишком большой'));
        }
      });
      response.on('end', () => {
        try {
          resolve(JSON.parse(body));
        } catch {
          reject(new Error('ответ не JSON'));
        }
      });
    });

    request.on('timeout', () => request.destroy(new Error('таймаут')));
    request.on('error', reject);
  });
}

let failed = false;

for (const testCase of CASES) {
  // Приложение ходит через /api/transport; smoke проверяет официальный API напрямую.
  const url = buildRoutesUrl({ from: testCase.from, to: testCase.to, start }).replace(
    '/api/transport',
    'https://transport.orgp.spb.ru/transit-api-otp'
  );
  process.stdout.write(`\n${testCase.name}\n${url}\n`);

  try {
    const data = await getJson(url);
    if (data?.success !== true || !Array.isArray(data.result)) {
      throw new Error('в ответе нет success:true и result[]');
    }

    const trips = normalizeItineraries(data.result);
    if (!trips.length) throw new Error('API вернул 0 маршрутов');

    for (const trip of trips) {
      if (!trip.stages.length) throw new Error('маршрут без stages');
      if (!Number.isFinite(trip.durationMin) || trip.durationMin <= 0) {
        throw new Error('некорректная длительность маршрута');
      }
      const kinds = trip.stages.map((stage) => stage.kind).join(' → ');
      process.stdout.write(
        `${formatSpbLocal(trip.start)} → ${formatSpbLocal(trip.end)} · ` +
          `${trip.durationMin} мин · ${trip.transfers} пересадок\n` +
          `  ${kinds}\n`
      );
    }
  } catch (error) {
    failed = true;
    process.stderr.write(`ОШИБКА: ${error.message}\n`);
  }
}

if (failed) {
  process.stderr.write('\nSmoke-проверка не прошла: API или формат ответа изменились.\n');
  process.exit(1);
}

process.stdout.write('\nSmoke-проверка прошла: маршруты и формат ответа в порядке.\n');
