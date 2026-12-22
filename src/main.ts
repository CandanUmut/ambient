import './styles/fonts.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/stage.css';
import './styles/clock.css';
import './styles/controls.css';
import './styles/sheet.css';
import './styles/welcome.css';
import { registerSW } from 'virtual:pwa-register';
import { startApp } from './app';

const { busy } = startApp();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  // When a new version is ready, apply it the next time the page is hidden (screen off, tab
  // switched), so the reload is never seen. Until then the current version keeps running. While
  // sound is playing behind another tab, or a sleep timer runs, it waits until Hearth is closed.
  let pending = false;
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      pending = true;
    },
  });
  document.addEventListener('visibilitychange', () => {
    if (pending && document.visibilityState === 'hidden' && !busy()) void updateSW(true);
  });
  window.addEventListener('pagehide', () => {
    if (pending) void updateSW(true);
  });
}
