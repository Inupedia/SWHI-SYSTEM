import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vitest/config'

const apiTarget =
  process.env.API_PROXY_TARGET ?? process.env.VITE_DEV_API_TARGET ?? 'http://127.0.0.1:3002'

export default defineConfig({
  base: '/',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5177,
    strictPort: true,
    host: '127.0.0.1',
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: false,
        timeout: 0,
        proxyTimeout: 0,
      },
      '/health': {
        target: apiTarget,
        changeOrigin: false,
      },
    },
  },
  test: {
    exclude: ['**/node_modules/**', '**/dist/**', '**/dist-server/**', '**/.git/**'],
  },
})
