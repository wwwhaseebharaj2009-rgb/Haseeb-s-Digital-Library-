/* Notification click routing for Haseeb's Digital Library PWA */
self.addEventListener('notificationclick', (event) => {
  const notification = event.notification;
  const data = (notification && notification.data) || {};
  const targetUrl = typeof data.url === 'string' && data.url ? data.url : '/';

  if (notification && typeof notification.close === 'function') {
    notification.close();
  }

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          try {
            const clientOrigin = new URL(client.url).origin;
            if (clientOrigin === self.location.origin) {
              client.postMessage({
                type: 'HASEEB_NOTIFICATION_CLICK',
                payload: data,
              });
              if ('focus' in client) {
                return client.focus();
              }
            }
          } catch {
            // Continue searching remaining clients
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
