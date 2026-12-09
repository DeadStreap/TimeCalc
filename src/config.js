// Официальный API отдаёт CORS `*`, поэтому в проде браузер ходит в него
// напрямую. В dev - через Vite-прокси: обычные браузеры не доверяют
// Russian Trusted CA, которым подписан портал.
const DEV = import.meta.env.DEV;

export const TRANSIT_API = DEV
  ? '/api/transport'
  : 'https://transport.orgp.spb.ru/transit-api-otp';
export const PLACIUM_API = DEV
  ? '/api/placium/Address'
  : 'https://nts-admin.orgp.spb.ru/api/placium/Address';
export const NOMINATIM_API = 'https://nominatim.openstreetmap.org/search';

export const TRANSPORTS = ['bus', 'trolley', 'tram', 'subway'];
export const MAX_TRANSFERS = 3;
export const MAX_ACCESS_MIN = 30;

export const REQUEST_TIMEOUT_MS = 12000;
export const CACHE_TTL_MS = 60000;
export const NOMINATIM_MIN_INTERVAL_MS = 1000;
export const GEOCODE_LIMIT = 8;

export const DEFAULTS = {
  prep: 45,
  buffer: 15,
  time: '10:30',
};

export const PREP_CHOICES = [0, 15, 30, 45, 60, 90, 120];
export const BUFFER_CHOICES = [0, 5, 10, 15, 30];

export const RECENT_KEY = 'uspeyu.recent.v1';
export const RECENT_LIMIT = 6;
