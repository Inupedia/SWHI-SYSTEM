import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { hashFile } from '../artifacts/store.js';
import type { AppFactoryConfig } from '../config/env.js';

const EXCLUDED = new Set([
  'node_modules',
  'vendor',
  'dist',
  'coverage',
  '.git',
  '.turbo',
  'test-results',
  '.DS_Store',
]);

/** Stable hash of the immutable template source (never its installed cache). */
export async function hashTemplateDirectory(root: string): Promise<string> {
  const hash = createHash('sha256');
  const walk = async (relative: string): Promise<void> => {
    const entries = await readdir(path.join(root, relative), { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (EXCLUDED.has(entry.name)) continue;
      const next = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await walk(next);
      else if (entry.isFile()) {
        hash.update(`${next}\0`);
        hash.update(await hashFile(path.join(root, next)));
      }
    }
  };
  await walk('');
  return hash.digest('hex');
}

export function sha256Text(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export type FactoryConfig = AppFactoryConfig;
