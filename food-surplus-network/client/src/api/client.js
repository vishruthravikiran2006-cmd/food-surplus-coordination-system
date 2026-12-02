/**
 * Tiny fetch wrapper around the Express API.
 *
 * - Adds the JWT from localStorage.
 * - Turns every failure into an Error with a human-readable message and a code.
 * - Never throws on abort (callers check err.name === 'AbortError').
 */
const BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
const TOKEN_KEY = 'fsn.token';
const USER_KEY = 'fsn.user';

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'REQUEST_FAILED', details = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const tokenStore = {
  get() {
    try {
      return localStorage.getItem(TOKEN_KEY) || '';
    } catch {
      return '';
    }
  },
  set(token) {
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* private mode — the session simply will not persist */
    }
  },
  getCachedUser() {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },
  setCachedUser(user) {
    try {
      if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
      else localStorage.removeItem(USER_KEY);
    } catch {
      /* ignore */
    }
  },
  clear() {
    this.set('');
    this.setCachedUser(null);
  },
};

let onUnauthorized = null;
/** The auth provider registers a handler so a 401 logs the user out cleanly. */
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

function buildUrl(path, query) {
  const url = `${BASE}${path.startsWith('/') ? path : `/${path}`}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v)) v.forEach((item) => params.append(k, String(item)));
    else params.append(k, String(v));
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

async function request(method, path, { body, query, signal, auth = true, timeout = 20000 } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth) {
    const token = tokenStore.get();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort('timeout'), timeout);
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  let res;
  try {
    res = await fetch(buildUrl(path, query), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    if (err.name === 'AbortError') {
      const abortedByCaller = signal?.aborted;
      if (abortedByCaller) {
        const e = new Error('Request cancelled.');
        e.name = 'AbortError';
        throw e;
      }
      throw new ApiError('The server took too long to respond. Please check that it is running and try again.', {
        code: 'TIMEOUT',
      });
    }
    throw new ApiError(
      'Cannot reach the Food Surplus server. Check that the backend is running (npm run dev) and your internet connection.',
      { code: 'NETWORK_ERROR' },
    );
  }
  clearTimeout(timer);

  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    if (res.status === 401 && auth) {
      tokenStore.clear();
      if (onUnauthorized) onUnauthorized();
    }
    const message =
      data?.error?.message ||
      data?.message ||
      (res.status === 403
        ? 'You do not have permission to do that.'
        : res.status === 404
          ? 'That item could not be found.'
          : `Request failed (${res.status}).`);
    throw new ApiError(message, {
      status: res.status,
      code: data?.error?.code || data?.code || 'REQUEST_FAILED',
      details: data?.error?.details || data?.details || null,
    });
  }

  return data ?? {};
}

export const http = {
  get: (path, opts) => request('GET', path, opts),
  post: (path, body, opts) => request('POST', path, { ...opts, body }),
  patch: (path, body, opts) => request('PATCH', path, { ...opts, body }),
  del: (path, opts) => request('DELETE', path, opts),
};

export { BASE as API_BASE };
