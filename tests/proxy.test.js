import { describe, expect, it } from 'vitest';
import { buildUpstream } from '../api/_upstream.js';

describe('buildUpstream', () => {
  it('маршруты идут на официальный API, лишние параметры отбрасываются', () => {
    const params = new URLSearchParams({
      fromLat: '59.93',
      startTime: '2026-12-09T10:00:00',
      evil: '1',
    });
    const { url } = buildUpstream('/api/transport/routes', params);
    expect(url.origin + url.pathname).toBe(
      'https://transport.orgp.spb.ru/transit-api-otp/routes'
    );
    expect(url.searchParams.get('fromLat')).toBe('59.93');
    expect(url.searchParams.get('startTime')).toBe('2026-12-09T10:00:00');
    expect(url.searchParams.has('evil')).toBe(false);
  });

  it('адреса идут на официальный Placium', () => {
    const params = new URLSearchParams({ searchString: 'Невский проспект 20', limit: '8' });
    const { url } = buildUpstream('/api/placium/Address', params);
    expect(url.origin + url.pathname).toBe(
      'https://nts-admin.orgp.spb.ru/api/placium/Address'
    );
    expect(url.searchParams.get('searchString')).toBe('Невский проспект 20');
  });

  it('неизвестный путь не проксируется', () => {
    expect(buildUpstream('/api/evil', new URLSearchParams())).toBeNull();
    expect(buildUpstream('/api/transport/evil', new URLSearchParams())).toBeNull();
  });
});
