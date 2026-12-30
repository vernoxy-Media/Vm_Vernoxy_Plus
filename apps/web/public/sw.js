/* Vernoxy Pulse service worker: shows desktop notifications when the app is not open. */
/* eslint-disable no-restricted-globals */

/** From this many waiting notifications on, they become one summary instead of a pile. */
const GROUP_FROM = 3;
const SUMMARY_TAG = 'pulse-summary';
const SUMMARY_LINES = 4;
const MAX_ITEMS = 99;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

async function show(item) {
  // When the app is open and in front, it already shows its own in-app notification
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  if (windows.some((w) => w.visibilityState === 'visible' && w.focused)) return;

  const waiting = await self.registration.getNotifications();
  const summary = waiting.find((n) => n.tag === SUMMARY_TAG);
  const singles = waiting.filter((n) => n.data && n.data.item);
  // A newer notification about the same thing (same tag) takes the place of the older one
  const items = [...((summary && summary.data.items) || []), ...singles.map((n) => n.data.item)]
    .filter((i) => !item.tag || i.tag !== item.tag)
    .concat(item)
    .slice(-MAX_ITEMS);

  if (!summary && items.length < GROUP_FROM) {
    await self.registration.showNotification(item.title, {
      body: item.body,
      icon: '/favicon.png',
      badge: '/favicon.png',
      tag: item.tag || undefined,
      renotify: Boolean(item.tag),
      data: { url: item.url, item },
    });
    return;
  }

  const newestFirst = items.slice().reverse();
  const lines = newestFirst.slice(0, SUMMARY_LINES).map((i) => i.title);
  if (items.length > SUMMARY_LINES) lines.push(`and ${items.length - SUMMARY_LINES} more`);
  await self.registration.showNotification(items.length === 1 ? item.title : `${items.length} new notifications`, {
    body: lines.join('\n'),
    icon: '/favicon.png',
    badge: '/favicon.png',
    tag: SUMMARY_TAG,
    renotify: true,
    data: { url: '/', items },
    actions: [
      { action: 'open', title: 'View all' },
      { action: 'close', title: 'Close all' },
    ],
  });
  singles.forEach((n) => n.close());
}

// One at a time: notifications that arrive together must each see the ones before them
let queue = Promise.resolve();

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'Vernoxy Pulse', body: event.data ? event.data.text() : '' };
  }
  const item = { title: data.title || 'Vernoxy Pulse', body: data.body || '', url: data.url || '/', tag: data.tag || '' };
  const shown = queue.then(() => show(item));
  queue = shown.catch(() => undefined);
  event.waitUntil(shown);
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'close') return;
  const isSummary = event.notification.tag === SUMMARY_TAG;
  const target = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
      for (const w of windows) {
        if (new URL(w.url).origin === self.location.origin) {
          await w.focus();
          if (isSummary) {
            // The list of everything is the bell: open it where the person already is
            w.postMessage({ type: 'pulse:open-notifications' });
          } else if ('navigate' in w) {
            try {
              await w.navigate(target);
            } catch {
              /* a page that cannot be navigated stays where it is */
            }
          }
          return undefined;
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
