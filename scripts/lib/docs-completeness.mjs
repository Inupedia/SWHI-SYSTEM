import fs from 'node:fs';
import path from 'node:path';

/**
 * Verifies that living documentation (`AGENTS.md`, `docs/ops/deployment-and-recovery.md`,
 * `docs/progress.md`, and `docs/adr/ADR-*.md`) stays synchronized with the workspace:
 *  - Every app in `infra/apps.catalog.json` is listed in `AGENTS.md` and `docs/ops/deployment-and-recovery.md`
 *  - Every workspace service in `services/*` is listed in `AGENTS.md`
 *  - Every workspace package in `packages/*` is listed in `AGENTS.md`
 *  - `docs/progress.md` references the highest numbered `docs/adr/ADR-*.md`
 *  - Every `docs/adr/ADR-*.md` declares standardized `- **状态**：...` and `- **日期**：YYYY-MM-DD`
 */
const ADR_STATUS_RE = /^- \*\*状态\*\*：(已采纳|部分被 .+ 取代|已被 .+ 取代)$/m;
const ADR_DATE_RE = /^- \*\*日期\*\*：\d{4}-\d{2}-\d{2}$/m;

export function checkLivingDocsCompleteness(rootDir, violations) {
  const catalogPath = path.join(rootDir, 'infra', 'apps.catalog.json');
  let catalogApps = [];
  if (fs.existsSync(catalogPath)) {
    try {
      const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
      catalogApps = Array.isArray(catalog?.apps) ? catalog.apps : [];
    } catch {
      catalogApps = [];
    }
  }

  const agentsPath = path.join(rootDir, 'AGENTS.md');
  if (fs.existsSync(agentsPath)) {
    const agentsContent = fs.readFileSync(agentsPath, 'utf8');

    for (const app of catalogApps) {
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

  const opsDocPath = path.join(rootDir, 'docs', 'ops', 'deployment-and-recovery.md');
  if (catalogApps.length > 0 && fs.existsSync(opsDocPath)) {
    const opsContent = fs.readFileSync(opsDocPath, 'utf8');
    for (const app of catalogApps) {
      const key = typeof app?.key === 'string' && app.key ? app.key : null;
      const dir = typeof app?.dir === 'string' && app.dir ? app.dir : null;
      if (!key && !dir) continue;
      if ((key && opsContent.includes(`\`${key}\``)) || (dir && opsContent.includes(dir))) continue;
      violations.push({
        rule: 'docs-ops-missing-app',
        file: 'docs/ops/deployment-and-recovery.md',
        line: 1,
        message: `Catalog app "${key ?? dir}" is not documented in docs/ops/deployment-and-recovery.md`,
      });
    }
  }

  const progressPath = path.join(rootDir, 'docs', 'progress.md');
  const adrDir = path.join(rootDir, 'docs', 'adr');
  if (fs.existsSync(adrDir) && fs.statSync(adrDir).isDirectory()) {
    let maxAdr = 0;
    for (const entry of fs.readdirSync(adrDir)) {
      const m = entry.match(/^ADR-(\d+).*\.md$/i);
      if (!m) continue;
      const num = Number.parseInt(m[1], 10);
      if (Number.isFinite(num) && num > maxAdr) maxAdr = num;

      const adrRel = `docs/adr/${entry}`;
      const adrContent = fs.readFileSync(path.join(adrDir, entry), 'utf8');
      if (!ADR_STATUS_RE.test(adrContent) || !ADR_DATE_RE.test(adrContent)) {
        violations.push({
          rule: 'adr-metadata-format',
          file: adrRel,
          line: 1,
          message:
            'ADR must declare standardized "- **状态**：已采纳 | 部分被 ... 取代 | 已被 ... 取代" and "- **日期**：YYYY-MM-DD"',
        });
      }
    }
    if (maxAdr > 0 && fs.existsSync(progressPath)) {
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
