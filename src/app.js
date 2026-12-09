import { CACHE_TTL_MS } from './config.js';
import { fetchItineraries } from './api/transit.js';
import { findBestTrip } from './domain/plan.js';
import {
  addRecent,
  clearRecent,
  dateForRestore,
  loadRecent,
  saveRecent,
} from './domain/recent.js';
import { normalizeItineraries } from './domain/route.js';
import {
  addDays,
  combineDateTime,
  formatDateInput,
  formatSpbLocal,
  spbNow,
} from './domain/time.js';
import { initialState } from './state.js';
import { createForm } from './ui/form.js';
import { createRecent } from './ui/recent.js';
import {
  renderError,
  renderIdle,
  renderNoRoute,
  renderPlan,
  renderValidation,
  setResultBusy,
} from './ui/result.js';

const SETTING_MIN = 0;
const SETTING_MAX = 240;
const COMPUTE_DEBOUNCE_MS = 350;

const clampSetting = (value) =>
  Number.isInteger(value) && value >= SETTING_MIN && value <= SETTING_MAX ? value : null;

const isDate = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = combineDateTime(value, '00:00');
  return Boolean(date) && formatDateInput(date) === value;
};

const isTime = (value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

function readUrlValues(search = globalThis.location?.search || '') {
  const params = new URLSearchParams(search);
  const values = {};

  for (const key of ['from', 'to']) {
    const raw = params.get(key);
    if (!raw) continue;
    const [lat, lon] = raw.split(',').map(Number);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    values[key] = {
      name: params.get(`${key}Name`) || `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
      lat,
      lon,
    };
  }

  const date = params.get('date');
  if (date && isDate(date)) values.date = date;
  const time = params.get('time');
  if (time && isTime(time)) values.time = time;

  const prep = params.get('prep');
  if (prep !== null) {
    const value = clampSetting(Number(prep));
    if (value !== null) values.prep = value;
  }
  const buffer = params.get('buf');
  if (buffer !== null) {
    const value = clampSetting(Number(buffer));
    if (value !== null) values.buffer = value;
  }

  return values;
}

function writeUrl(state) {
  if (typeof history === 'undefined' || !history.replaceState) return;
  const params = new URLSearchParams();
  if (state.from) {
    params.set('from', `${state.from.lat},${state.from.lon}`);
    params.set('fromName', state.from.name);
  }
  if (state.to) {
    params.set('to', `${state.to.lat},${state.to.lon}`);
    params.set('toName', state.to.name);
  }
  if (state.date) params.set('date', state.date);
  if (state.time) params.set('time', state.time);
  params.set('prep', String(state.prep));
  params.set('buf', String(state.buffer));
  const query = params.toString();
  history.replaceState(null, '', `${globalThis.location.pathname}${query ? `?${query}` : ''}`);
}

function errorMessage(error) {
  if (error?.kind === 'timeout') return 'Сервис не ответил вовремя. Попробуйте ещё раз.';
  if (error?.kind === 'http') return `Сервис вернул ошибку ${error.status}. Попробуйте позже.`;
  if (error?.kind === 'parse') return 'Сервис вернул неожиданный ответ. Попробуйте позже.';
  return (
    'Не удалось связаться с сервисом маршрутов. Проверьте интернет, ' +
    'откройте маршрут в картах или попробуйте Yandex Browser: остальные ' +
    'браузеры не доверяют сертификату портала.'
  );
}

export function initApp(doc = document) {
  const formElement = doc.querySelector('#form');
  const result = doc.querySelector('#result');
  const recentSection = doc.querySelector('#recent');
  const recentList = doc.querySelector('#recent-chips');
  const recentClear = doc.querySelector('#recent-clear');

  const state = initialState();
  Object.assign(state, readUrlValues());

  const form = createForm({
    root: formElement,
    state,
    onChange: () => scheduleCompute(),
  });

  let recentItems = loadRecent();

  const recentUi = createRecent({
    section: recentSection,
    list: recentList,
    clearButton: recentClear,
    onSelect: restoreRecent,
    onClear: clearHistory,
  });

  recentUi.render(recentItems);

  let timer = null;
  let controller = null;
  let seq = 0;
  const tripCache = new Map();

  async function fetchTripsCached({ start, from, to, signal }) {
    const key = `${from.lat.toFixed(5)},${from.lon.toFixed(5)}|${to.lat.toFixed(5)},${to.lon.toFixed(5)}|${formatSpbLocal(start)}`;
    const cached = tripCache.get(key);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.trips;

    const raw = await fetchItineraries({ from, to, start, signal });
    const trips = normalizeItineraries(raw);
    tripCache.set(key, { at: Date.now(), trips });
    if (tripCache.size > 60) tripCache.delete(tripCache.keys().next().value);
    return trips;
  }

  function scheduleCompute(delay = COMPUTE_DEBOUNCE_MS) {
    clearTimeout(timer);
    seq += 1;
    controller?.abort();
    controller = null;
    setResultBusy(result, false);
    timer = setTimeout(computeNow, delay);
  }

  async function computeNow() {
    clearTimeout(timer);
    controller?.abort();
    const myController = new AbortController();
    controller = myController;
    const mySeq = ++seq;

    const state = { ...form.getState() };
    const deadline = form.getDeadline();

    if (!state.from && !state.to) {
      renderIdle(result);
      return;
    }
    if (!deadline) {
      renderValidation(result, 'Укажите дату и время прибытия.');
      return;
    }
    if (!state.from) {
      renderValidation(result, 'Выберите «Откуда» из подсказок.');
      return;
    }
    if (!state.to) {
      renderValidation(result, 'Выберите «Куда» из подсказок.');
      return;
    }

    setResultBusy(result, true);

    try {
      const now = spbNow();
      const plan = await findBestTrip({
        deadline,
        prep: state.prep,
        buffer: state.buffer,
        now,
        fetchTrips: (start) =>
          fetchTripsCached({
            start,
            from: state.from,
            to: state.to,
            signal: myController.signal,
          }),
      });

      if (mySeq !== seq) return;

      renderPlan(result, {
        plan,
        deadline,
        prep: state.prep,
        buffer: state.buffer,
        from: state.from,
        to: state.to,
        onTomorrow: goTomorrow,
      });
      writeUrl(state);

      if (plan.trip) {
        recentItems = addRecent(recentItems, {
          from: state.from,
          to: state.to,
          date: state.date,
          time: state.time,
          prep: state.prep,
          buffer: state.buffer,
          savedAt: new Date().toISOString(),
        });
        saveRecent(recentItems);
        recentUi.render(recentItems);
      }
    } catch (error) {
      if (mySeq !== seq || error?.kind === 'aborted') return;
      renderError(result, {
        message: errorMessage(error),
        from: state.from,
        to: state.to,
        onRetry: () => scheduleCompute(0),
      });
    } finally {
      if (mySeq === seq) setResultBusy(result, false);
    }
  }

  function goTomorrow() {
    const state = form.getState();
    const base = combineDateTime(state.date, state.time) || spbNow();
    form.setValues({ date: formatDateInput(addDays(base, 1)) });
    scheduleCompute(0);
  }

  function restoreRecent(item) {
    form.setValues({
      from: item.from,
      to: item.to,
      date: dateForRestore(item.date),
      time: item.time,
      prep: item.prep,
      buffer: item.buffer,
    });
    scheduleCompute(0);
  }

  function clearHistory() {
    clearRecent();
    recentItems = [];
    recentUi.render(recentItems);
  }

  if (state.from || state.to) computeNow();
  else renderIdle(result);
}
