import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register service worker so DTI MUSIC can be installed on mobile & desktop home screens
registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(<App />);
