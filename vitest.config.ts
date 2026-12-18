import { defineConfig } from 'vitest/config';
import { fileURLToPath, URL } from 'node:url';

// Config própria: o vite.config.ts tem root em src/web (o front) e não enxerga
// os testes do núcleo compartilhado.
export default defineConfig({
  resolve: {
    alias: { '@shared': fileURLToPath(new URL('./src/shared', import.meta.url)) }
  },
  test: {
    globals: true,
    include: ['src/**/*.test.ts'],
    environment: 'node'
  }
});
