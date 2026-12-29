import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkServiceMigrations } from './check-migrations.mjs';

describe('check-migrations gate', () => {
  it('passes on current repository migrations', () => {
    const res = checkServiceMigrations();
    expect(res).toEqual({ ok: true, errors: [] });
  });

  it('rejects new duplicate prefixes, skipped numbers, and cross-DB swhi_app grants', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'swhi-mig-gate-'));
    try {
      const dir = path.join(root, 'services', 'demo-api', 'migrations');
      mkdirSync(dir, { recursive: true });
      writeFileSync(path.join(dir, '0001_init.sql'), 'CREATE TABLE t1 (id int);');
      writeFileSync(path.join(dir, '0001_dup.sql'), 'CREATE TABLE t2 (id int);');
      writeFileSync(
        path.join(dir, '0003_skip_and_leak.sql'),
        'GRANT SELECT ON TABLE t1 TO swhi_app;'
      );

      const res = checkServiceMigrations(root);
      expect(res.ok).toBe(false);
      expect(res.errors.some((e) => e.includes('duplicate migration prefix 0001'))).toBe(true);
      expect(res.errors.some((e) => e.includes('missing sequential migration number 0002'))).toBe(
        true
      );
      expect(res.errors.some((e) => e.includes('platform role "swhi_app"'))).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
