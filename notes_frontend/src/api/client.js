/**
 * Fetch-based API client for the Notes backend.
 *
 * Design goals:
 * - Centralize base URL + JSON parsing + error normalization
 * - Support AbortController + request timeout
 * - Keep it tiny and dependency-free
 */

const DEFAULT_TIMEOUT_MS = 15000;

/** @typedef {{ message: string, status?: number, details?: any }} ApiError */

/**
 * PUBLIC_INTERFACE
 * Create an API error object with normalized shape.
 * @param {string} message
 * @param {number | undefined} status
 * @param {any} details
 * @returns {ApiError}
 */
export function makeApiError(message, status, details) {
  return { message, status, details };
}

/**
 * PUBLIC_INTERFACE
 * Resolves the API base URL.
 *
 * Use REACT_APP_API_BASE_URL when provided (CRA env convention). Otherwise default to
 * localhost backend on port 3000 (this repo's Express default).
 *
 * In CRA development, when `proxy` is configured in package.json, callers may set:
 *   REACT_APP_API_BASE_URL=
 * (empty string) to use relative URLs that will be proxied by the dev server.
 *
 * NOTE: If your backend runs on a different port, set:
 *   REACT_APP_API_BASE_URL=http://localhost:XXXX
 *
 * @returns {string}
 */
export function getApiBaseUrl() {
  const fromEnv = process.env.REACT_APP_API_BASE_URL;

  // If env var is provided (including empty string), honor it.
  // Empty string is useful when CRA proxy is configured, making requests go to /notes etc.
  const base = fromEnv !== undefined ? String(fromEnv) : 'http://localhost:3000';
  return base.replace(/\/+$/, '');
}

/**
 * PUBLIC_INTERFACE
 * Low-level JSON request helper.
 * @param {string} path API path starting with "/"
 * @param {RequestInit & { timeoutMs?: number }} [options]
 * @returns {Promise<any>}
 */
export async function requestJson(path, options = {}) {
  const baseUrl = getApiBaseUrl();
  const url = `${baseUrl}${path}`;

  const timeoutMs = typeof options.timeoutMs === 'number' ? options.timeoutMs : DEFAULT_TIMEOUT_MS;

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  // Allow callers to pass their own AbortSignal as well; if so, we "race" them.
  // Easiest approach: if they passed a signal, abort our controller when theirs aborts.
  if (options.signal) {
    const externalSignal = options.signal;
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
    });

    const contentType = res.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');

    const payload = isJson ? await res.json().catch(() => null) : await res.text().catch(() => '');

    if (!res.ok) {
      const message =
        (payload && payload.error) ||
        (payload && payload.message) ||
        `Request failed with status ${res.status}`;
      throw makeApiError(message, res.status, payload);
    }

    return payload;
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw makeApiError('Request timed out or was cancelled.', undefined, err);
    }
    if (err?.message && err?.status) {
      // already normalized ApiError
      throw err;
    }
    throw makeApiError('Network error. Please try again.', undefined, err);
  } finally {
    window.clearTimeout(timeoutId);
  }
}
