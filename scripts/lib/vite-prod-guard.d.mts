import type { Plugin } from 'vite';

export interface ProdMockGuardOptions {
  extraForbiddenPatterns?: RegExp[];
}

export function createProdMockGuardPlugin(options?: ProdMockGuardOptions): Plugin;
