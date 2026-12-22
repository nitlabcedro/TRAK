import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [react()],
  root: 'src/web',
  resolve: {
    alias: { '@shared': fileURLToPath(new URL('./src/shared', import.meta.url)) }
  },
  server: {
    // Porta própria: a 5173 é a padrão do Vite e outro projeto (um PWA) deixou
    // service worker nela. strictPort evita cair calado na 5181 e quebrar APP_URL.
    port: 5180,
    strictPort: true,
    // Aberto para a rede local: o motorista usa o app no celular, e é pelo Vite
    // que o celular chega à API (o proxy abaixo), então só esta porta precisa abrir.
    host: true,
    // Regex com barra final: '/api' sozinho também capturaria o módulo /api.ts do front.
    proxy: {
      '^/api/': {
        target: 'http://localhost:3333',
        // No `npm run dev` o Vite fica pronto antes da API. Em vez do 500 genérico,
        // responde 503 "iniciando": o front (api.ts) entende e tenta de novo.
        configure: proxy => {
          proxy.on('error', (_erro, _req, res) => {
            if (!('writeHead' in res) || res.headersSent || res.writableEnded) return;
            res.writeHead(503, { 'content-type': 'application/json', 'retry-after': '1' });
            res.end(JSON.stringify({ erro: 'A API ainda está iniciando. Tente de novo em instantes.' }));
          });
        }
      }
    }
  },
  build: { outDir: '../../dist/web', emptyOutDir: true }
});
