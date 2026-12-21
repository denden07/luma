import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './globals.css'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const staticBase = import.meta.env.VITE_R2_STATIC_BASE_URL;
    const workerUrl = staticBase ? `/service-worker.js?static=${encodeURIComponent(staticBase)}` : '/service-worker.js';
    navigator.serviceWorker.register(workerUrl).catch((error) => {
      console.error('Service worker registration failed:', error);
    });
  });
} else if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((registrations) => {
    registrations.forEach((registration) => registration.unregister());
  });
}
