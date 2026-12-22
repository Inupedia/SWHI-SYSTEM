declare module '@pm-preview-db' {
  import type { Database } from '@/types/domain'
  export function createDatabase(): Database
}
