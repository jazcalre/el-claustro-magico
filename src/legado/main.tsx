// Entrada propia de El Legado Mágico (/legado/…): página, manifiesto, ícono y service worker separados del Claustro.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { LegadoApp } from './Legado';
import '../styles.css';
import './legado.css';

// Android: guardamos el pedido de instalación nativo para el botón «Guardar como app».
addEventListener('beforeinstallprompt', (e: any) => { e.preventDefault(); window.__lgPrompt = e; dispatchEvent(new Event('legado-prompt')); });

createRoot(document.getElementById('root')!).render(<LegadoApp />);

// Service worker con alcance /legado/ (no toca el del Claustro). Solo en la web publicada.
if ('serviceWorker' in navigator && (__APP_ENV__ === 'production' || __APP_ENV__ === 'preview')) {
  addEventListener('load', () => navigator.serviceWorker.register('/legado/sw.js', { scope: '/legado/' }).catch(() => {}));
}
