#!/usr/bin/env node
/**
 * Copies generated declaration files from src/generated/**\/*.d.ts into dist/generated/
 * so downstream packages consuming built dist/*.d.ts resolve re-exported OpenAPI types cleanly.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC_GENERATED = path.join(PKG_DIR, 'src', 'generated');
const DIST_GENERATED = path.join(PKG_DIR, 'dist', 'generated');

function copyDtsRecursive(srcDir, dstDir) {
  if (!fs.existsSync(srcDir)) return 0;
  let copied = 0;
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copied += copyDtsRecursive(srcPath, dstPath);
    } else if (entry.isFile() && entry.name.endsWith('.d.ts')) {
      fs.mkdirSync(dstDir, { recursive: true });
      fs.copyFileSync(srcPath, dstPath);
      copied += 1;
    }
  }
  return copied;
}

copyDtsRecursive(SRC_GENERATED, DIST_GENERATED);
