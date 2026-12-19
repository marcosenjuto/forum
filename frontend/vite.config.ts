import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    proxy: {
      // La API es un Worker de Cloudflare: en desarrollo corre con `wrangler dev` en el puerto 8787.
      '/api': {
        target: process.env.VITE_PROXY_TARGET || 'http://localhost:8787',
        changeOrigin: true,
      },
    },
  },
  test: {
    css: false,
    // jsdom + tablas grandes: holgura para máquinas lentas y el primer import de cada ruta lazy.
    testTimeout: 60_000,
    projects: [
      {
        extends: true,
        // Lógica pura: sin DOM, arranca al instante.
        test: { name: 'unit', environment: 'node', include: ['src/**/*.test.ts'] },
      },
      {
        extends: true,
        // Tests de UI. El DOM (jsdom) se instala en el setup y no como `environment`: ver src/test/setup.dom.ts.
        test: { name: 'dom', environment: 'node', include: ['src/**/*.test.tsx'], setupFiles: ['./src/test/setup.dom.ts'] },
      },
      {
        extends: true,
        // Integración contra la API real. Solo corre con VITE_LIVE_API=1 (`npm run test:live`); si no, se saltea.
        test: {
          name: 'live',
          environment: 'node',
          include: ['src/**/*.live.tsx'],
          setupFiles: ['./src/test/setup.dom.ts'],
          env: { VITE_API_URL: process.env.VITE_LIVE_API_URL || 'http://localhost:8787/api/v1' },
        },
      },
    ],
  },
})
