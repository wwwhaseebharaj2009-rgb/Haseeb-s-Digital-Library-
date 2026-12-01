import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (!import.meta.env.PROD) {
    // Clean up any leftover dev service worker caches so dev preview never shows stale builds
    navigator.serviceWorker.getRegistrations().then((regs) => {
      regs.forEach((reg) => void reg.unregister());
    });
    if ('caches' in window) {
      caches.keys().then((keys) => {
        keys
          .filter((k) => k.includes('workbox') || k.includes('pages'))
          .forEach((k) => void caches.delete(k));
      });
    }
  } else {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let refreshing = false;

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || refreshing) return;
      refreshing = true;
      window.location.reload();
    });

    registerSW({
      immediate: true,
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        void registration.update().catch(() => {});

        const checkForUpdates = () => {
          if (document.visibilityState === 'visible') {
            void registration.update().catch(() => {});
          }
        };
        document.addEventListener('visibilitychange', checkForUpdates);
      },
    });
  }
}

createRoot(document.getElementById('root')!).render(<App />);
