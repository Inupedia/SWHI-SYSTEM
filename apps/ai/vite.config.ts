import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { createProdMockGuardPlugin } from '../../scripts/lib/vite-prod-guard.mjs';

const apiTarget = process.env.VITE_DEV_API_TARGET || 'http://127.0.0.1:3006';

export default defineConfig({
  plugins: [react(), tailwindcss(), createProdMockGuardPlugin()],
  server: {
    host: '127.0.0.1',
    port: 5180,
    strictPort: true,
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
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
  test: {
    environment: 'jsdom',
  },
});
