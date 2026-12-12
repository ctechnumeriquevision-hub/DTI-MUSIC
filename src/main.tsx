import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register service worker silently for Add-to-Home-Screen icon & standalone support
registerSW({ immediate: true });

// Suppress automatic browser install banners/ads while keeping native Add-to-Home-Screen menu working
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
});

createRoot(document.getElementById('root')!).render(<App />);
