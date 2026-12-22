import fs from 'node:fs';
import path from 'node:path';

/**
 * Verifies that living documentation (`AGENTS.md` and `docs/progress.md`) stays
 * synchronized with the actual workspace catalog:
 *  - Every app in `infra/apps.catalog.json` is listed in `AGENTS.md`
 *  - Every workspace service in `services/*` is listed in `AGENTS.md`
 *  - Every workspace package in `packages/*` is listed in `AGENTS.md`
 *  - `docs/progress.md` references the highest numbered `docs/adr/ADR-*.md`
 */
export function checkLivingDocsCompleteness(rootDir, violations) {
  const agentsPath = path.join(rootDir, 'AGENTS.md');
  if (fs.existsSync(agentsPath)) {
    const agentsContent = fs.readFileSync(agentsPath, 'utf8');

    const catalogPath = path.join(rootDir, 'infra', 'apps.catalog.json');
    if (fs.existsSync(catalogPath)) {
      try {
        const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
        const apps = Array.isArray(catalog?.apps) ? catalog.apps : [];
        for (const app of apps) {
          if (typeof app?.dir !== 'string' || !app.dir) continue;
          if (!agentsContent.includes(app.dir)) {
            violations.push({
              rule: 'docs-missing-app',
              file: 'AGENTS.md',
              line: 1,
              message: `Catalog app "${app.dir}" is not documented in AGENTS.md`,
            });
          }
        }
      } catch {
        // Invalid catalog JSON is validated by catalog-specific tests
      }
    }

    const servicesDir = path.join(rootDir, 'services');
    if (fs.existsSync(servicesDir) && fs.statSync(servicesDir).isDirectory()) {
      for (const entry of fs.readdirSync(servicesDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        if (!fs.existsSync(path.join(servicesDir, entry.name, 'package.json'))) continue;
        const rel = `services/${entry.name}`;
        if (!agentsContent.includes(rel)) {
          violations.push({
            rule: 'docs-missing-service',
            file: 'AGENTS.md',
            line: 1,
            message: `Workspace service "${rel}" is not documented in AGENTS.md`,
          });
        }
      }
    }

    const packagesDir = path.join(rootDir, 'packages');
    if (fs.existsSync(packagesDir) && fs.statSync(packagesDir).isDirectory()) {
      for (const entry of fs.readdirSync(packagesDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const pkgPath = path.join(packagesDir, entry.name, 'package.json');
        if (!fs.existsSync(pkgPath)) continue;
        let pkgName = null;
        try {
          pkgName = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))?.name ?? null;
        } catch {
          pkgName = null;
        }
        const rel = `packages/${entry.name}`;
        if (pkgName && !agentsContent.includes(pkgName) && !agentsContent.includes(rel)) {
          violations.push({
            rule: 'docs-missing-package',
            file: 'AGENTS.md',
            line: 1,
            message: `Workspace package "${pkgName}" (${rel}) is not documented in AGENTS.md`,
          });
        }
      }
    }
  }

  const progressPath = path.join(rootDir, 'docs', 'progress.md');
  const adrDir = path.join(rootDir, 'docs', 'adr');
  if (fs.existsSync(progressPath) && fs.existsSync(adrDir) && fs.statSync(adrDir).isDirectory()) {
    let maxAdr = 0;
    for (const entry of fs.readdirSync(adrDir)) {
      const m = entry.match(/^ADR-(\d+)/i);
      if (!m) continue;
      const num = Number.parseInt(m[1], 10);
      if (Number.isFinite(num) && num > maxAdr) maxAdr = num;
    }
    if (maxAdr > 0) {
      const progressContent = fs.readFileSync(progressPath, 'utf8');
      const expectedTag = `ADR-${String(maxAdr).padStart(3, '0')}`;
      if (!progressContent.includes(expectedTag)) {
        violations.push({
          rule: 'docs-stale-adr-index',
          file: 'docs/progress.md',
          line: 1,
          message: `docs/progress.md does not reference latest ADR "${expectedTag}"`,
        });
      }
    }
  }
}
