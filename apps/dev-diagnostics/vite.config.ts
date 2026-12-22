import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { createProdMockGuardPlugin } from '../../scripts/lib/vite-prod-guard.mjs';

const apiTarget = process.env.VITE_DEV_API_TARGET || 'http://127.0.0.1:3001';

export default defineConfig({
  plugins: [react(), tailwindcss(), createProdMockGuardPlugin()],
  server: {
    host: '127.0.0.1',
    port: 5178,
    strictPort: true,
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: false,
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
});
