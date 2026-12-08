import https from 'node:https';
import { RUSSIAN_CA } from './_ca.js';
import { buildUpstream } from './_upstream.js';

const MAX_BODY_BYTES = 8_000_000;
const TIMEOUT_MS = 12_000;

/** Общий обработчик прокси для фиксированных функций в api/. */
export default function handler(req, res) {
  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.setHeader('allow', 'GET');
    res.end('Method Not Allowed');
    return;
  }

  const incoming = new URL(req.url, 'http://localhost');
  const upstream = buildUpstream(incoming.pathname, incoming.searchParams);
  if (!upstream) {
    res.statusCode = 404;
    res.end('Not Found');
    return;
  }

  const request = https.get(
    upstream.url,
    { ca: RUSSIAN_CA, timeout: TIMEOUT_MS },
    (response) => {
      if (response.statusCode !== 200) {
        response.resume();
        res.statusCode = 502;
        res.end('Upstream error');
        return;
      }

      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => {
        body += chunk;
        if (body.length > MAX_BODY_BYTES) {
          request.destroy(new Error('response too large'));
        }
      });
      response.on('end', () => {
        if (res.writableEnded) return;
        res.statusCode = 200;
        res.setHeader('content-type', 'application/json; charset=utf-8');
        res.setHeader('cache-control', upstream.cache);
        res.end(body);
      });
    }
  );

  request.on('timeout', () => request.destroy(new Error('upstream timeout')));
  request.on('error', () => {
    if (res.writableEnded) return;
    res.statusCode = 502;
    res.end('Upstream unavailable');
  });
}
