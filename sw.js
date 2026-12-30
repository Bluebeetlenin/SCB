self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(clients.claim()));

// Closed-app alerts carry no content, so the line is fixed. An open app shows its own.
self.addEventListener('push', e => {
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    if (list.some(w => w.visibilityState === 'visible')) return;
    return self.registration.showNotification('SoCloudyBro', { body: 'You have a new message', tag: 'scb-push', renotify: true });
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const convoKey = e.notification.data && e.notification.data.convoKey;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const win = list[0];
    if (!win) return clients.openWindow('/');
    if (convoKey) win.postMessage({ type: 'open-chat', convoKey });
    return win.focus();
  }));
});
