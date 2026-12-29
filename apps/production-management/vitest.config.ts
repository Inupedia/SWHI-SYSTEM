import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@pm-preview-db': fileURLToPath(new URL('./src/mocks/database.ts', import.meta.url)),
      '@pm-preview-stores': fileURLToPath(new URL('./src/mocks/preview-stores.ts', import.meta.url)),
    },
  },
  test: {
    exclude: ['**/node_modules/**', '**/dist/**', '**/dist-server/**', '**/.git/**'],
  },
})
