self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(clients.claim()));

// Closed-app alerts carry no content, so the line is fixed. An open app shows its own.
self.addEventListener('push', e => {
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const open = list.some(w => w.visibilityState === 'visible');
    // iOS drops a site that takes a push and shows nothing, so with the app open
    // show it silently and take it away again.
    return self.registration.showNotification('SoCloudyBro', { body: 'You have a new message', tag: 'scb-push', renotify: !open, silent: open })
      .then(() => open ? self.registration.getNotifications({ tag: 'scb-push' }).then(all => all.forEach(n => n.close())) : null);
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
