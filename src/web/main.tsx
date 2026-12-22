import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import './app.css';

// PWA: o service worker deste projeto é /sw.js (src/web/public/sw.js), que só
// mostra a página offline quando falta rede. Um service worker com outro script
// nesta origem é de outro projeto que rodou na mesma porta: ele passaria a servir
// a página guardada dele no lugar desta, então sai, com os caches dele, e a
// página recarrega uma vez. Só registra em contexto seguro (HTTPS ou localhost):
// fora disso o navegador nem oferece a API.
const SCRIPT_SW = '/sw.js';
if ('serviceWorker' in navigator) {
  void (async () => {
    const registros = await navigator.serviceWorker.getRegistrations();
    const alheios = registros.filter(r => {
      const script = (r.active ?? r.waiting ?? r.installing)?.scriptURL;
      return !script || new URL(script).pathname !== SCRIPT_SW;
    });
    if (alheios.length > 0) {
      await Promise.all(alheios.map(r => r.unregister()));
      const chaves = await caches.keys();
      await Promise.all(chaves.filter(c => !c.startsWith('trak-')).map(c => caches.delete(c)));
      window.location.reload();
      return;
    }
    await navigator.serviceWorker.register(SCRIPT_SW, { scope: '/' });
  })().catch(erro => console.warn('Service worker não registrado:', erro));
}

const raiz = document.getElementById('raiz');
if (!raiz) throw new Error('Elemento #raiz não encontrado.');

createRoot(raiz).render(
  <StrictMode>
    <App />
  </StrictMode>
);
