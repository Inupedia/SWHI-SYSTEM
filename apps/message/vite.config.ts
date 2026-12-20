import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const messageApiTarget = process.env.VITE_DEV_API_TARGET || 'http://127.0.0.1:3004';
const platformApiTarget = process.env.VITE_DEV_PLATFORM_API_TARGET || 'http://127.0.0.1:3001';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: '127.0.0.1',
    port: 5179,
    strictPort: true,
    proxy: {
      '/api/v1/collaboration': {
        target: platformApiTarget,
        changeOrigin: false,
      },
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
