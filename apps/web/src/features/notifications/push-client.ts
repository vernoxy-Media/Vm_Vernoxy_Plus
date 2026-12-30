import { getAccessToken } from '@vernoxy-pulse/api-client';

/** Desktop notifications (Web Push) for when the app is not open. Everything here is best effort. */

export type PushState = 'unsupported' | 'blocked' | 'off' | 'on' | 'unavailable';

interface PushConfig {
  enabled: boolean;
  public_key: string | null;
}

function authHeaders(): Record<string, string> {
  const token = getAccessToken();
  const h: Record<string, string> = { 'X-Requested-With': 'pulse-web', 'Content-Type': 'application/json' };
  if (token) h['Authorization'] = `Bearer ${token}`;
  return h;
}

/**
 * "Turn off" is remembered per person in this browser. The browser itself keeps its permission, so without this the
 * next page load would quietly register it again. Someone else who signs in here keeps their own choice.
 */
const offKey = (empId: number) => `pulse:desktop-notifications:off:${empId}`;

function turnedOff(empId: number): boolean {
  try {
    return localStorage.getItem(offKey(empId)) === '1';
  } catch {
    return false;
  }
}

function rememberChoice(empId: number, off: boolean): void {
  try {
    if (off) localStorage.setItem(offKey(empId), '1');
    else localStorage.removeItem(offKey(empId));
  } catch {
    /* storage is blocked: the choice lasts until the next page load */
  }
}

export function pushSupported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

async function loadConfig(): Promise<PushConfig | null> {
  try {
    const res = await fetch('/api/v1/push/config', { headers: authHeaders(), credentials: 'include' });
    if (!res.ok) return null;
    return (await res.json()) as PushConfig;
  } catch {
    return null;
  }
}

function keyToBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const padded = base64Url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64Url.length / 4) * 4, '=');
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function toBase64Url(buf: ArrayBuffer | null): string {
  if (!buf) return '';
  let s = '';
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration('/');
  return existing ?? navigator.serviceWorker.register('/sw.js', { scope: '/' });
}

/** Tells the server about this browser (safe to repeat; it refreshes the stored keys). */
async function sendToServer(sub: PushSubscription): Promise<boolean> {
  const json = sub.toJSON();
  const p256dh = json.keys?.p256dh ?? toBase64Url(sub.getKey('p256dh'));
  const auth = json.keys?.auth ?? toBase64Url(sub.getKey('auth'));
  try {
    const res = await fetch('/api/v1/push/subscriptions', {
      method: 'POST',
      headers: authHeaders(),
      credentials: 'include',
      body: JSON.stringify({ endpoint: sub.endpoint, p256dh, auth }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function currentPushState(empId: number): Promise<PushState> {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  if (turnedOff(empId)) return 'off';
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = await reg?.pushManager.getSubscription();
    if (sub && Notification.permission === 'granted') return 'on';
  } catch {
    /* treated as off */
  }
  return 'off';
}

/** Asks for permission (must come from a click) and subscribes this browser. */
export async function enablePush(empId: number): Promise<PushState> {
  if (!pushSupported()) return 'unsupported';
  const config = await loadConfig();
  if (!config?.enabled || !config.public_key) return 'unavailable';
  const permission = await Notification.requestPermission();
  if (permission === 'denied') return 'blocked';
  if (permission !== 'granted') return 'off';
  try {
    const reg = await registration();
    await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(config.public_key) }));
    if (!(await sendToServer(sub))) return 'unavailable';
    rememberChoice(empId, false);
    return 'on';
  } catch {
    return 'unavailable';
  }
}

export async function disablePush(empId: number): Promise<PushState> {
  if (!pushSupported()) return 'unsupported';
  rememberChoice(empId, true);
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await fetch('/api/v1/push/subscriptions', {
        method: 'DELETE',
        headers: authHeaders(),
        credentials: 'include',
        body: JSON.stringify({ endpoint: sub.endpoint }),
      }).catch(() => undefined);
      await sub.unsubscribe();
    }
  } catch {
    /* already off */
  }
  return 'off';
}

/**
 * Ends this browser's subscription and clears what is on the screen. The next person to sign in gets a new address, so
 * notifications still on their way to the previous person are dropped instead of being shown to someone else.
 */
async function forgetThisBrowser(reg: ServiceWorkerRegistration, sub: PushSubscription | null): Promise<void> {
  for (const n of await reg.getNotifications()) n.close();
  await sub?.unsubscribe();
}

/**
 * For a session that ended by itself (expired, or signed out elsewhere): this browser stops getting notifications.
 * Asks the server first, so a slow or unreachable server does not switch notifications off for a signed-in person.
 */
export async function detachPushIfSignedOut(): Promise<void> {
  if (!pushSupported()) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = await reg?.pushManager.getSubscription();
    if (!reg || !sub) return;
    const res = await fetch('/api/v1/auth/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'pulse-web' }, credentials: 'include' });
    if (res.status === 401) await forgetThisBrowser(reg, sub);
  } catch {
    /* tried again the next time the app opens */
  }
}

/**
 * On sign-out: removes this browser from the person's notification list on the server, so a signed-out browser gets
 * nothing. Must run before the sign-out request, while the access token is still valid. The browser keeps its
 * permission, so the next sign-in registers it again quietly (syncPushSilently). Never throws; gives up after 3s.
 */
export async function detachPushOnLogout(): Promise<void> {
  if (!pushSupported()) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = await reg?.pushManager.getSubscription();
    if (!reg || !sub) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    await fetch('/api/v1/push/subscriptions', {
      method: 'DELETE',
      headers: authHeaders(),
      credentials: 'include',
      body: JSON.stringify({ endpoint: sub.endpoint }),
      signal: ctrl.signal,
    }).catch(() => undefined);
    clearTimeout(timer);
    await forgetThisBrowser(reg, sub);
  } catch {
    /* nothing to remove */
  }
}

/**
 * On every sign-in: if the person already allowed notifications, quietly keep this browser registered (and tied to them).
 * For a person who turned them off it makes sure nothing is left, also of whoever used this browser before.
 */
export async function syncPushSilently(empId: number): Promise<void> {
  if (!pushSupported() || Notification.permission !== 'granted') return;
  if (turnedOff(empId)) {
    try {
      const reg = await navigator.serviceWorker.getRegistration('/');
      await (await reg?.pushManager.getSubscription())?.unsubscribe();
    } catch {
      /* tried again on the next page load */
    }
    return;
  }
  const config = await loadConfig();
  if (!config?.enabled || !config.public_key) return;
  try {
    const reg = await registration();
    await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(config.public_key) }));
    await sendToServer(sub);
  } catch {
    /* try again next time */
  }
}
