/**
 * Прокси к официальным API СПб.
 *
 * Их сертификат выпущен Russian Trusted Root CA: браузеры и Node вне
 * российских доверенных сред его не принимают. Поэтому запросы идут через
 * эту функцию Vercel, которая доверяет только закреплённому корню и ходит
 * на фиксированные адреса. Открытым прокси она не является.
 */

export const UPSTREAMS = {
  'transport/routes': {
    url: 'https://transport.orgp.spb.ru/transit-api-otp/routes',
    params: [
      'fromLat',
      'fromLon',
      'toLat',
      'toLon',
      'transports',
      'startTime',
      'maxTransfers',
      'maxAccessEgressDuration',
    ],
    cache: 'public, s-maxage=30, stale-while-revalidate=60',
  },
  'placium/Address': {
    url: 'https://nts-admin.orgp.spb.ru/api/placium/Address',
    params: ['searchString', 'limit', 'custom', 'filter'],
    cache: 'public, s-maxage=3600, stale-while-revalidate=86400',
  },
};

/** Возвращает адрес апстрима и политику кэша или null для неизвестного пути. */
export function buildUpstream(pathname, searchParams) {
  const key = pathname.replace(/^\/api\//, '');
  const route = UPSTREAMS[key];
  if (!route) return null;

  const url = new URL(route.url);
  for (const name of route.params) {
    const value = searchParams.get(name);
    if (value !== null) url.searchParams.set(name, value);
  }
  return { url, cache: route.cache };
}
