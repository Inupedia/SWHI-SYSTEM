import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import type { GateResult, RunnerJobSpec } from './types.js';
import { hashFile, writeJson } from './workspace.js';

const FORBIDDEN_IMPORT =
  /from\s+['"](?:antd|@mui\/[^'"]+|@chakra-ui\/[^'"]+|element-plus|@radix-ui\/[^'"]+|@base-ui\/[^'"]+|lucide-react|react-icons|@heroicons\/[^'"]+|framer-motion|motion|@animate-ui\/[^'"]+|tailwindcss|bootstrap|@mantine\/[^'"]+)['"]/;
const FORBIDDEN_CODE = [
  { pattern: /\beval\s*\(/, reason: '禁止 eval()' },
  { pattern: /new\s+Function\s*\(/, reason: '禁止 new Function()' },
  { pattern: /dangerouslySetInnerHTML/, reason: '禁止 dangerouslySetInnerHTML' },
  { pattern: /\.innerHTML\s*=/, reason: '禁止 innerHTML 赋值' },
  { pattern: /document\.write\s*\(/, reason: '禁止 document.write' },
  { pattern: /\bsrcdoc\s*=/, reason: '禁止 srcdoc' },
  { pattern: /XMLHttpRequest/, reason: '禁止 XHR 网络请求' },
  { pattern: /new\s+WebSocket\s*\(/, reason: '禁止 WebSocket' },
  { pattern: /\bfetch\s*\(\s*['"]https?:/, reason: '禁止远程 fetch' },
  { pattern: /navigator\.sendBeacon/, reason: '禁止 sendBeacon' },
];
const SECRET_PATTERNS = [/sk-[A-Za-z0-9]{20,}/, /DEEPSEEK_API_KEY/, /FACTORY_RUNNER_TOKEN/];

const ALLOWED_RUNTIME_DEPS = new Set([
  'react',
  'react-dom',
  '@swhi/system-ui',
  '@swhi/system-sdk',
  '@swhi/system-contracts',
  '@swhi/system-theme',
  '@swhi/system-theme-adapters',
]);
const ALLOWED_DEV_DEPS = new Set([
  'vite',
  '@vitejs/plugin-react',
  'typescript',
  'vitest',
  '@types/react',
  '@types/react-dom',
  '@types/node',
  'tailwindcss',
  '@tailwindcss/vite',
  '@vitest/coverage-v8',
]);

const AppManifestLiteSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string(),
  version: z.string(),
  name: z.string().trim().min(1).max(80),
  description: z.string().max(300).default(''),
  aliases: z.array(z.string()).max(12).default([]),
  icon: z.string().min(1).max(256),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  category: z.string().default('utilities'),
  trustMode: z.string().default('trusted_internal'),
  entry: z.string().url(),
  allowedOrigins: z.array(z.string().url()).min(1).max(8),
  defaultRoute: z.string().default('/'),
  window: z
    .object({
      defaultMode: z.enum(['normal', 'maximized']).default('normal'),
      defaultWidth: z.number().int().min(320).max(3840).default(960),
      defaultHeight: z.number().int().min(240).max(2160).default(640),
      minWidth: z.number().int().min(320).max(1920).default(360),
      minHeight: z.number().int().min(240).max(1200).default(320),
      singleton: z.boolean().default(true),
      resizable: z.boolean().default(true),
      maximizable: z.boolean().default(true),
    })
    .passthrough(),
  sandbox: z
    .object({
      allowSameOrigin: z.boolean().default(true),
      allowForms: z.boolean().default(true),
    })
    .passthrough()
    .default({ allowSameOrigin: true, allowForms: true }),
  appearance: z.record(z.string(), z.unknown()).default({}),
  capabilities: z.array(z.string()).max(16).default([]),
  widgets: z.array(z.unknown()).max(6).default([]),
  sdkVersion: z
    .object({ min: z.number().int(), max: z.number().int() })
    .default({ min: 1, max: 1 }),
});
export type AppManifestLite = z.infer<typeof AppManifestLiteSchema>;

async function listFiles(root: string, base = ''): Promise<string[]> {
  const result: string[] = [];
  const entries = await readdir(path.join(root, base), { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (['node_modules', 'dist', '.git', '.factory'].includes(entry.name)) continue;
    const next = path.join(base, entry.name);
    if (entry.isDirectory()) result.push(...(await listFiles(root, next)));
    else if (entry.isFile()) result.push(next);
  }
  return result;
}

export interface StaticValidation {
  gates: GateResult[];
  passed: boolean;
  issues: string[];
  skillsImported: boolean;
}

export async function validateDesign(
  workspace: string,
  _spec: RunnerJobSpec
): Promise<StaticValidation> {
  const issues: string[] = [];
  const gates: GateResult[] = [];
  const planPath = path.join(workspace, '.factory/plan.md');
  const plan = await readFile(planPath, 'utf8').catch(() => '');
  const planOk =
    plan.length >= 500 &&
    plan.includes('CAL-01') &&
    plan.includes('UI-01') &&
    plan.includes('验收') &&
    !plan.includes('FACTORY:TODO');
  gates.push({
    id: 'AF-07',
    status: planOk ? 'pass' : 'fail',
    detail: planOk ? 'plan.md 含需求追踪与验收映射' : 'plan.md 缺失或未关联验收 ID',
    evidence: ['.factory/plan.md'],
  });
  if (!planOk) issues.push('plan.md 缺失、过短或未关联 CAL/UI 验收 ID');

  const criteriaPath = path.join(workspace, '.factory/acceptance-criteria.json');
  let criteriaIds: string[] = [];
  let criteriaComplete = false;
  try {
    const raw = JSON.parse(await readFile(criteriaPath, 'utf8')) as { criteria?: unknown };
    if (Array.isArray(raw.criteria)) {
      const criteria = raw.criteria as Array<Record<string, unknown>>;
      criteriaIds = criteria
        .map((item) => item?.id)
        .filter((id): id is string => typeof id === 'string');
      criteriaComplete = criteria.every(
        (item) =>
          typeof item.statement === 'string' &&
          !item.statement.includes('FACTORY:TODO') &&
          typeof item.evidenceMethod === 'string' &&
          !item.evidenceMethod.includes('FACTORY:TODO')
      );
    }
  } catch {
    // handled below
  }
  const requiredIds = [
    ...Array.from({ length: 24 }, (_, index) => `CAL-${String(index + 1).padStart(2, '0')}`),
    ...Array.from({ length: 14 }, (_, index) => `UI-${String(index + 1).padStart(2, '0')}`),
  ];
  const missing = requiredIds.filter((id) => !criteriaIds.includes(id));
  const criteriaOk = missing.length === 0 && criteriaComplete;
  gates.push({
    id: 'AC-01',
    status: criteriaOk ? 'pass' : 'fail',
    detail: criteriaOk
      ? `验收标准覆盖 ${requiredIds.length} 个公开验收 ID`
      : missing.length > 0
        ? `验收标准缺少 ${missing.slice(0, 8).join(', ')}${missing.length > 8 ? '…' : ''}`
        : '验收标准仍含 FACTORY:TODO 占位内容',
    evidence: ['.factory/acceptance-criteria.json'],
  });
  if (missing.length > 0) issues.push(`acceptance-criteria.json 缺少 ${missing.length} 个验收 ID`);
  if (!criteriaComplete) issues.push('acceptance-criteria.json 仍有 FACTORY:TODO 占位内容');

  const prototypePath = path.join(workspace, '.factory/prototype/index.html');
  const prototypeInfo = await stat(prototypePath).catch(() => null);
  const prototypeHtml = await readFile(prototypePath, 'utf8').catch(() => '');
  const prototypeOk = Boolean(
    prototypeInfo && prototypeInfo.size > 500 && !prototypeHtml.includes('FACTORY:TODO')
  );
  gates.push({
    id: 'PROTOTYPE-01',
    status: prototypeOk ? 'pass' : 'fail',
    detail: prototypeOk
      ? '原型 index.html 可独立打开'
      : prototypeInfo
        ? '原型仍是 FACTORY:TODO 骨架'
        : '缺少可运行原型',
    evidence: ['.factory/prototype/index.html'],
  });
  if (!prototypeInfo) issues.push('缺少 .factory/prototype/index.html');
  else if (!prototypeOk) issues.push('原型仍是 FACTORY:TODO 骨架');

  const decisionsPath = path.join(workspace, '.factory/design-decisions.md');
  const decisions = await readFile(decisionsPath, 'utf8').catch(() => '');
  const decisionsOk = decisions.length > 200 && !decisions.includes('FACTORY:TODO');
  gates.push({
    id: 'DESIGN-DOCS',
    status: decisionsOk ? 'pass' : 'fail',
    detail: decisionsOk ? '设计决策记录完整' : 'design-decisions.md 缺失或仍是占位内容',
    evidence: ['.factory/design-decisions.md'],
  });
  if (!decisionsOk) issues.push('design-decisions.md 缺失或仍是 FACTORY:TODO 占位内容');

  const sourceFiles = (await listFiles(workspace)).filter((file) =>
    /\.(tsx?|jsx?|css|html)$/.test(file)
  );
  const skillsImported = (
    await Promise.all(
      sourceFiles.map(async (file) => (await readFile(path.join(workspace, file), 'utf8')).includes('@swhi/system-ui'))
    )
  ).some(Boolean);
  gates.push({
    id: 'UI-01',
    status: skillsImported ? 'pass' : 'fail',
    detail: skillsImported ? '原型/源码复用 @swhi/system-ui' : '未引用 @swhi/system-ui',
    evidence: ['.factory/prototype/index.html'],
  });
  if (!skillsImported) issues.push('没有引用 @swhi/system-ui');

  return { gates, passed: gates.every((gate) => gate.status === 'pass'), issues, skillsImported };
}

export interface StaticBuildValidation {
  gates: GateResult[];
  issues: string[];
  manifest: AppManifestLite | null;
}

export async function prepareFormalManifest(
  workspace: string,
  spec: RunnerJobSpec,
  artifactDir: string
): Promise<{ manifest: AppManifestLite; sha256: string; path: string }> {
  const rawPath = path.join(workspace, 'app.manifest.json');
  const raw = JSON.parse(await readFile(rawPath, 'utf8').catch(() => '{}')) as Record<string, unknown>;
  const windowConfig =
    raw.window && typeof raw.window === 'object' ? (raw.window as Record<string, unknown>) : {};
  const icon =
    typeof raw.icon === 'string' &&
    (/^icon:[a-z0-9-]+$/.test(raw.icon) || /^https?:\/\//.test(raw.icon))
      ? raw.icon
      : 'icon:tools';
  const accentColor =
    typeof raw.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.accentColor)
      ? raw.accentColor
      : undefined;
  const manifest = AppManifestLiteSchema.parse({
    schemaVersion: 1,
    ...raw,
    id: spec.appId,
    version: spec.version,
    icon,
    accentColor,
    entry: `${spec.officialOrigin}/`,
    allowedOrigins: [spec.officialOrigin],
    trustMode: 'trusted_internal',
    capabilities: ['theme:read', 'window:title'],
    defaultRoute: '/',
    category: 'utilities',
    window: {
      ...windowConfig,
      defaultWidth: Math.min(1280, Math.max(480, Number(windowConfig.defaultWidth ?? 960))),
      defaultHeight: Math.min(960, Math.max(360, Number(windowConfig.defaultHeight ?? 680))),
      minWidth: Math.min(640, Math.max(360, Number(windowConfig.minWidth ?? 400))),
      minHeight: Math.min(720, Math.max(300, Number(windowConfig.minHeight ?? 360))),
    },
    sandbox: { allowSameOrigin: true, allowForms: true },
    appearance: { support: 'full' },
    sdkVersion: { min: 1, max: 1 },
  });
  await writeJson(rawPath, manifest);
  const formalPath = path.join(artifactDir, 'app.manifest.json');
  await writeJson(formalPath, manifest);
  const sha256 = await hashFile(formalPath);
  return { manifest, sha256, path: formalPath };
}

export async function staticValidateBuild(
  workspace: string,
  spec: RunnerJobSpec
): Promise<StaticBuildValidation> {
  const issues: string[] = [];
  const gates: GateResult[] = [];
  const pkg = await readFile(path.join(workspace, 'package.json'), 'utf8')
    .then((text) => JSON.parse(text) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    })
    .catch(() => null);
  if (!pkg) {
    issues.push('package.json 缺失或非法');
  } else {
    for (const name of Object.keys(pkg.dependencies ?? {})) {
      if (!ALLOWED_RUNTIME_DEPS.has(name)) issues.push(`未批准的运行时依赖：${name}`);
    }
    for (const name of Object.keys(pkg.devDependencies ?? {})) {
      if (!ALLOWED_DEV_DEPS.has(name)) issues.push(`未批准的开发依赖：${name}`);
    }
  }

  const manifestPath = path.join(workspace, 'app.manifest.json');
  const rawManifest = JSON.parse(await readFile(manifestPath, 'utf8').catch(() => '{}')) as unknown;
  const manifestCheck = AppManifestLiteSchema.safeParse(rawManifest);
  if (manifestCheck.success) {
    const manifest = manifestCheck.data;
    if (manifest.id !== spec.appId) issues.push('Manifest id 与分配值不一致');
    if (manifest.version !== spec.version) issues.push('Manifest version 与分配值不一致');
    if (new URL(manifest.entry).origin !== spec.officialOrigin) issues.push('Manifest entry 不在分配 Origin');
    if (manifest.allowedOrigins.length !== 1 || manifest.allowedOrigins[0] !== spec.officialOrigin) {
      issues.push('Manifest allowedOrigins 必须只包含分配 Origin');
    }
    if (manifest.trustMode !== 'trusted_internal') issues.push('Manifest trustMode 非法');
  } else {
    issues.push('app.manifest.json 缺失或结构非法');
  }

  const files = (await listFiles(workspace))
    .filter((file) => !/^(vendor|dist|node_modules|\.factory)\//.test(file))
    .filter((file) => /\.(tsx?|jsx?|css|html)$/.test(file));
  if (files.length === 0) issues.push('没有可构建的源码');
  let usesSystemUi = false;
  for (const file of files) {
    const content = await readFile(path.join(workspace, file), 'utf8');
    if (content.includes('@swhi/system-ui')) usesSystemUi = true;
    if (FORBIDDEN_IMPORT.test(content)) issues.push(`${file} 引入了未经批准的 UI 库`);
    for (const rule of FORBIDDEN_CODE) {
      if (rule.pattern.test(content)) issues.push(`${file}: ${rule.reason}`);
    }
    for (const secret of SECRET_PATTERNS) {
      if (secret.test(content)) issues.push(`${file} 含疑似凭据`);
    }
  }
  if (!usesSystemUi) issues.push('业务源码没有复用 @swhi/system-ui');

  const testFiles = files.filter((file) => file.startsWith('tests/') || file.includes('.test.'));
  if (testFiles.length === 0) issues.push('缺少 tests/ 单元测试');

  let displayContract = false;
  for (const file of files) {
    const content = await readFile(path.join(workspace, file), 'utf8');
    if (content.includes('calc-display')) {
      displayContract = true;
      break;
    }
  }
  if (!displayContract) issues.push('结果区域缺少 data-testid="calc-display" 契约');

  const manifestOk = !issues.some((issue) => issue.includes('Manifest') || issue.includes('manifest'));
  gates.push({
    id: 'BUILD-01',
    status: issues.length === 0 ? 'pass' : 'fail',
    detail:
      issues.length === 0
        ? '静态合规检查通过：依赖、组件入口、危险能力、Manifest 与测试'
        : issues.slice(0, 6).join('；'),
    evidence: ['package.json', 'app.manifest.json', 'src/'],
  });
  gates.push({
    id: 'BUILD-04',
    status: manifestOk ? 'pass' : 'fail',
    detail: manifestOk ? '正式 Manifest 字段由服务端分配并冻结' : 'Manifest 校验失败',
    evidence: ['app.manifest.json'],
  });

  return {
    gates,
    issues,
    manifest: manifestCheck.success ? manifestCheck.data : null,
  };
}

export async function hashSourceTree(root: string): Promise<string> {
  const { hashTree } = await import('./workspace.js');
  return hashTree(root);
}
