import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { createProdMockGuardPlugin } from '../../scripts/lib/vite-prod-guard.mjs'

const apiTarget =
  process.env.API_PROXY_TARGET ?? process.env.VITE_DEV_API_TARGET ?? 'http://127.0.0.1:3002'

export default defineConfig(({ mode }) => ({
  base: '/',
  plugins: [react(), tailwindcss(), createProdMockGuardPlugin()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@pm-preview-db': fileURLToPath(
        new URL(
          mode === 'production' ? './src/services/empty-database.ts' : './src/mocks/database.ts',
          import.meta.url,
        ),
      ),
      '@pm-preview-stores': fileURLToPath(
        new URL(
          mode === 'production'
            ? './src/services/empty-preview-stores.ts'
            : './src/mocks/preview-stores.ts',
          import.meta.url,
        ),
      ),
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
}))
