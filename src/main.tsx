import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(<App />);

// Registrar el service worker solo en la web publicada (no en la vista previa de Claude ni en local).
if ('serviceWorker' in navigator && (__APP_ENV__ === 'production' || __APP_ENV__ === 'preview')) {
  addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
