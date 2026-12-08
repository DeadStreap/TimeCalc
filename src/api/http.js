import { REQUEST_TIMEOUT_MS } from '../config.js';

export class ApiError extends Error {
  constructor(kind, message, options = {}) {
    super(message, options);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = options.status;
  }
}

/** GET JSON с таймаутом и отменой. Без кастомных заголовков: API не любит preflight. */
export async function getJson(url, { signal, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const forwardAbort = () => controller.abort();

  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', forwardAbort, { once: true });
  }

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new ApiError('http', `Сервис ответил ${response.status}`, {
        status: response.status,
      });
    }
    try {
      return await response.json();
    } catch (cause) {
      throw new ApiError('parse', 'Сервис вернул некорректный ответ', { cause });
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error.name === 'AbortError') {
      const aborted = Boolean(signal?.aborted) && !timedOut;
      throw new ApiError(aborted ? 'aborted' : 'timeout', aborted ? 'Запрос отменён' : 'Сервис не ответил вовремя', {
        cause: error,
      });
    }
    throw new ApiError('network', 'Нет связи с сервисом', { cause: error });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', forwardAbort);
  }
}
