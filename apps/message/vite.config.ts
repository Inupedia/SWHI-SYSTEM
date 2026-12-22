import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { createProdMockGuardPlugin } from '../../scripts/lib/vite-prod-guard.mjs';

const messageApiTarget = process.env.VITE_DEV_API_TARGET || 'http://127.0.0.1:3005';

export default defineConfig({
  plugins: [react(), tailwindcss(), createProdMockGuardPlugin()],
  server: {
    host: '127.0.0.1',
    port: 5179,
    strictPort: true,
    proxy: {
      '/api': {
        target: messageApiTarget,
        changeOrigin: false,
      },
      '/health': {
        target: messageApiTarget,
        changeOrigin: false,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
