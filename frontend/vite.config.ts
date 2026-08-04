import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    host: '0.0.0.0',
    proxy: {
      '/api': {
        // Use Docker service name when running in container
        target: process.env.VITE_PROXY_TARGET || 'http://backend:3001',
        changeOrigin: true,
      },
    },
  },
})
