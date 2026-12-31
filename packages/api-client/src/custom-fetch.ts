import { getAccessToken, setAccessToken, broadcastLogout } from './token-storage';

let refreshPromise: Promise<string | null> | null = null;

/** The API's answer when somebody may not use the app from this network (see the auth module's network rule). */
export const NETWORK_BLOCKED_CODE = 'NETWORK_ACCESS_BLOCKED';
export const NETWORK_BLOCKED_EVENT = 'pulse:network-blocked';

interface ProblemBody {
  code?: string;
  detail?: string;
}

/** Set while the session cannot be restored because of the network: the person is blocked, not signed out. */
let blockedProblem: ProblemBody | null = null;

/** Tells the app to show the "office network only" screen. */
export function announceNetworkBlocked(problem?: ProblemBody) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NETWORK_BLOCKED_EVENT, { detail: { message: problem?.detail } }));
  }
}

const isBlocked = (body: unknown): body is ProblemBody => (body as ProblemBody | null)?.code === NETWORK_BLOCKED_CODE;

export async function restoreSession(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const res = await fetch('/api/v1/auth/refresh', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'pulse-web',
        },
        credentials: 'include',
      });

      blockedProblem = null;
      if (!res.ok) {
        setAccessToken(null);
        const body: unknown = res.status === 403 ? await res.json().catch(() => null) : null;
        if (isBlocked(body)) {
          blockedProblem = body;
          announceNetworkBlocked(body);
        }
        return null;
      }

      const data = await res.json();
      if (data.access_token) {
        setAccessToken(data.access_token);
        return data.access_token;
      }
      return null;
    } catch {
      setAccessToken(null);
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

function isTokenExpired(token: string): boolean {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return true;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload =
      typeof atob !== 'undefined'
        ? atob(base64)
        : Buffer.from(base64, 'base64').toString('utf-8');
    const payload = JSON.parse(jsonPayload);
    // Refresh if expiring within 15 seconds
    return typeof payload.exp === 'number' && Date.now() >= payload.exp * 1000 - 15000;
  } catch {
    return false;
  }
}

/** The access token, renewed first when it is missing or about to run out. */
export async function getFreshAccessToken(): Promise<string | null> {
  const token = getAccessToken();
  return token && !isTokenExpired(token) ? token : restoreSession();
}

export async function customFetch<T>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const isAuthRoute =
    url.includes('/auth/login') ||
    url.includes('/auth/refresh') ||
    url.includes('/auth/password/forgot') ||
    url.includes('/auth/password/reset');

  let token = getAccessToken();

  // Proactively restore session if token is missing or expired before opening stream/upload
  if ((!token || isTokenExpired(token)) && !isAuthRoute) {
    const restored = await restoreSession();
    if (restored) {
      token = restored;
    } else if (blockedProblem) {
      throw blockedProblem;
    }
  }

  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'pulse-web');
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  // Single-flight refresh on 401 (excluding public endpoints)
  if (response.status === 401 && !isAuthRoute) {
    const newToken = await restoreSession();
    if (newToken) {
      // Retry once with new token
      headers.set('Authorization', `Bearer ${newToken}`);
      const retryResponse = await fetch(url, {
        ...options,
        headers,
        credentials: 'include',
      });

      if (retryResponse.status === 204) {
        return undefined as unknown as T;
      }

      if (!retryResponse.ok) {
        let errorData;
        try {
          errorData = await retryResponse.json();
        } catch {
          errorData = { message: retryResponse.statusText };
        }
        throw errorData;
      }

      return (await readBody(retryResponse)) as T;
    } else if (blockedProblem) {
      throw blockedProblem;
    } else {
      broadcastLogout();
    }
  }

  if (response.status === 204) {
    return undefined as unknown as T;
  }

  if (!response.ok) {
    let errorData;
    try {
      errorData = await response.json();
    } catch {
      errorData = { message: response.statusText, status: response.status };
    }
    // The sign-in page shows its own message
    if (!isAuthRoute && isBlocked(errorData)) announceNetworkBlocked(errorData);
    throw errorData;
  }

  return (await readBody(response)) as T;
}

/** Success responses with an empty body (e.g. 200 from a DELETE) resolve to undefined instead of a JSON error. */
async function readBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text.trim()) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
