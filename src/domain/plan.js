import { addMinutes, floorTo5Minutes, spbNow } from './time.js';

const PROBE_WINDOW_MIN = 180;
const RETRY_EARLIER_MIN = 15;
const SAFETY_MIN = 2;

/** Самый поздний выезд, который ещё успевает к mustArrive. */
export function chooseLatest(itineraries, mustArrive) {
  let best = null;
  for (const trip of itineraries) {
    if (trip.end > mustArrive) continue;
    if (
      !best ||
      trip.start > best.start ||
      (trip.start.getTime() === best.start.getTime() && trip.end < best.end)
    ) {
      best = trip;
    }
  }
  return best;
}

/** Маршрут «если выйти сейчас»: самый ранний приезд, при равенстве - более поздний выход. */
export function chooseLeaveNow(itineraries, deadline) {
  if (!itineraries.length) return null;
  const sorted = [...itineraries].sort((a, b) => a.end - b.end || b.start - a.start);
  return sorted.find((trip) => trip.end <= deadline) || sorted[0];
}

async function fetchLeaveNow(fetchTrips, now, deadline) {
  let trips;
  try {
    trips = await fetchTrips(now);
  } catch (error) {
    if (error?.kind === 'aborted') throw error;
    return null;
  }
  return chooseLeaveNow(trips, deadline);
}

function statusOf(best, now, wake, deadline, leaveNow) {
  if (best) {
    if (best.start <= now) return 'late-departure';
    if (wake < now) return 'late-wake';
    return 'ok';
  }
  if (!leaveNow) return 'late';
  return leaveNow.end <= deadline ? 'now-ok' : 'late';
}

/**
 * Подбирает поездку под дедлайн. API не умеет arriveBy, поэтому:
 * пробный запрос → оценка длительности → запрос около нужного выезда →
 * при промахе ещё на 15 минут раньше. «Выйти сейчас» - отдельный запрос.
 */
export async function findBestTrip({
  deadline,
  prep = 0,
  buffer = 0,
  now = spbNow(),
  fetchTrips,
}) {
  const safePrep = Math.max(0, Number(prep) || 0);
  const mustArrive = addMinutes(deadline, -Math.max(0, Number(buffer) || 0));

  const probe = await fetchTrips(addMinutes(mustArrive, -PROBE_WINDOW_MIN));
  if (!probe.length) {
    return {
      status: 'no-route',
      trip: null,
      planned: null,
      leaveNow: null,
      wake: null,
      departure: null,
      mustArrive,
    };
  }

  const durations = probe.map((trip) => trip.durationMin).filter(Number.isFinite);
  const fastest = durations.length ? Math.max(1, Math.min(...durations)) : 30;
  const candidateStart = addMinutes(mustArrive, -fastest - SAFETY_MIN);

  let best = chooseLatest(await fetchTrips(candidateStart), mustArrive);
  if (!best) {
    best = chooseLatest(
      await fetchTrips(addMinutes(candidateStart, -RETRY_EARLIER_MIN)),
      mustArrive
    );
  }

  if (best) {
    const departure = floorTo5Minutes(best.start);
    const wake = floorTo5Minutes(addMinutes(best.start, -safePrep));
    const leaveNow =
      best.start <= now || wake < now
        ? await fetchLeaveNow(fetchTrips, now, deadline)
        : null;
    return {
      status: statusOf(best, now, wake, deadline, leaveNow),
      trip: best,
      planned: best,
      leaveNow,
      wake,
      departure,
      mustArrive,
    };
  }

  const leaveNow = await fetchLeaveNow(fetchTrips, now, deadline);
  const base = {
    trip: leaveNow,
    planned: null,
    leaveNow,
    wake: null,
    departure: null,
    mustArrive,
  };
  if (!leaveNow) {
    return { ...base, status: 'late' };
  }
  base.departure = floorTo5Minutes(leaveNow.start);
  base.wake = floorTo5Minutes(addMinutes(leaveNow.start, -safePrep));
  return { ...base, status: statusOf(null, now, base.wake, deadline, leaveNow) };
}
