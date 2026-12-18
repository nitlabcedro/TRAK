import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import './app.css';

// Esta aplicação não usa service worker. Se houver um registrado nesta origem,
// é de outro projeto que rodou na mesma porta (um PWA) e ele passaria a servir
// a página guardada dele no lugar desta. Remove e recarrega uma vez.
if ('serviceWorker' in navigator) {
  void navigator.serviceWorker.getRegistrations().then(async registros => {
    if (registros.length === 0) return;
    await Promise.all(registros.map(r => r.unregister()));
    const chaves = await caches.keys();
    await Promise.all(chaves.map(c => caches.delete(c)));
    window.location.reload();
  });
}

const raiz = document.getElementById('raiz');
if (!raiz) throw new Error('Elemento #raiz não encontrado.');

createRoot(raiz).render(
  <StrictMode>
    <App />
  </StrictMode>
);
