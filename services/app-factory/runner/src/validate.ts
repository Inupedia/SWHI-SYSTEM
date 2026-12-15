import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import ts from 'typescript';
import { AcceptanceCriteriaSchema, ASSERTION_ACTIONS, type GateResult, type RunnerJobSpec } from './types.js';
import { hashFile, writeJson } from './workspace.js';
import { resolveEffectiveRequirementText } from './prompts.js';

const FORBIDDEN_IMPORT =
  /from\s+['"](?:antd|@mui\/[^'"]+|@chakra-ui\/[^'"]+|element-plus|@radix-ui\/[^'"]+|@base-ui\/[^'"]+|lucide-react|react-icons|@heroicons\/[^'"]+|framer-motion|motion|@animate-ui\/[^'"]+|tailwindcss|bootstrap|@mantine\/[^'"]+|sonner)['"]/;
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

const ALLOWED_APP_CATEGORIES = new Set([
  'productivity',
  'engineering',
  'operations',
  'analytics',
  'communication',
  'utilities',
  'testing',
]);

const CATEGORY_ALIASES: Record<string, string> = {
  game: 'utilities',
  games: 'utilities',
  gaming: 'utilities',
  entertainment: 'utilities',
  education: 'utilities',
  lifestyle: 'utilities',
  tools: 'utilities',
  tool: 'utilities',
  other: 'utilities',
  general: 'utilities',
  office: 'productivity',
  notes: 'productivity',
  todo: 'productivity',
  tasks: 'productivity',
  dev: 'engineering',
  developer: 'engineering',
  hydrology: 'engineering',
  cad: 'engineering',
  data: 'analytics',
  charts: 'analytics',
  bi: 'analytics',
  finance: 'analytics',
  ops: 'operations',
  admin: 'operations',
  monitoring: 'operations',
  chat: 'communication',
  mail: 'communication',
  social: 'communication',
};

function normalizeAppCategory(raw: unknown): string {
  if (typeof raw !== 'string') return 'utilities';
  const normalized = raw.trim().toLowerCase();
  if (ALLOWED_APP_CATEGORIES.has(normalized)) return normalized;
  return CATEGORY_ALIASES[normalized] ?? 'utilities';
}

const CSS_COLOR_LITERAL_RE = /(?:#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})\b|\b(?:rgba?|hsla?)\s*\()/i;
const SVG_COLOR_ATTRS = new Set(['fill', 'stroke', 'stopColor', 'floodColor', 'lightingColor']);

function hasHardcodedUiColorInJsx(ast: ts.SourceFile): boolean {
  let found = false;
  const checkNodeForColor = (node: ts.Node) => {
    if (found) return;
    if (ts.isStringLiteralLike(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (CSS_COLOR_LITERAL_RE.test(node.text)) {
        found = true;
        return;
      }
    } else if (ts.isTemplateExpression(node)) {
      if (CSS_COLOR_LITERAL_RE.test(node.head.text)) {
        found = true;
        return;
      }
      for (const span of node.templateSpans) {
        if (CSS_COLOR_LITERAL_RE.test(span.literal.text)) {
          found = true;
          return;
        }
      }
    }
    ts.forEachChild(node, checkNodeForColor);
  };
  const visit = (node: ts.Node) => {
    if (found) return;
    if (ts.isJsxAttribute(node) && ts.isIdentifier(node.name)) {
      const attrName = node.name.text;
      if (attrName === 'style' || attrName === 'className') {
        if (node.initializer) checkNodeForColor(node.initializer);
      } else if (!SVG_COLOR_ATTRS.has(attrName) && attrName === 'color') {
        if (node.initializer) checkNodeForColor(node.initializer);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(ast);
  return found;
}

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
    if (['node_modules', 'dist', '.git', '.factory', 'vendor'].includes(entry.name)) continue;
    const next = path.join(base, entry.name);
    if (entry.isDirectory()) result.push(...(await listFiles(root, next)));
    else if (entry.isFile()) result.push(next);
  }
  return result;
}

function hasSubstantiveDesignPolicy(markdown: string, titlePattern: RegExp): boolean {
  const body = markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\s*/, '');
  const headings = [...body.matchAll(/^##\s+(.+)$/gm)];
  return headings.some((heading, index) => {
    const title = heading[1] ?? '';
    if (!titlePattern.test(title)) return false;
    const start = heading.index ?? 0;
    const end = headings[index + 1]?.index ?? body.length;
    const section = body.slice(start, end);
    return section.length >= 240 && /(?:^\|.*\|$|^[-*] |^\d+\. )/m.test(section) && /(?:\*\*|`)/.test(section);
  });
}

async function sharedUiCompliance(
  workspace: string,
  referencesRoot: string
): Promise<string[]> {
  const issues: string[] = [];
  const appPath = path.join(workspace, 'src/App.tsx');
  const cssPath = path.join(workspace, 'src/index.css');
  const app = await readFile(appPath, 'utf8').catch(() => '');
  const workspaceFiles = await listFiles(workspace);
  const sourceFiles = workspaceFiles.filter((file) => /^src\/.*\.(?:tsx?|jsx?)$/.test(file));
  const styles = await Promise.all(workspaceFiles.filter((file) => /^src\/.*\.css$/.test(file)).map(async (file) => [file, await readFile(path.join(workspace, file), 'utf8')] as const));
  const sources = await Promise.all(sourceFiles.map(async (file) => [file, await readFile(path.join(workspace, file), 'utf8')] as const));
  const css = await readFile(cssPath, 'utf8').catch(() => '');
  const designRules = await readFile(path.join(referencesRoot, 'DESIGN.md'), 'utf8').catch(() => '');
  const componentApi = await readFile(
    path.join(workspace, 'vendor/@swhi/system-ui/src/index.ts'),
    'utf8'
  ).catch(() => '');
  const hasSharedUiDeclaration = /^shared_package:\s*["']?@swhi\/system-ui["']?\s*$/m.test(designRules);
  const designSections = [
    /架构|architecture/i,
    /排印|typography/i,
    /控件|component/i,
    /主题系统|theme system/i,
    /新应用|integration/i,
    /验证基线|validation/i,
  ];
  if (!hasSharedUiDeclaration || designSections.some((pattern) => !hasSubstantiveDesignPolicy(designRules, pattern))) {
    issues.push('共享 DESIGN.md 缺少系统 UI、主题、排印、控件、应用接入或验证的实质规则章节');
  }
  if (app.length < 100 || app.includes('app-placeholder') || app.includes('等待生成')) {
    issues.push('src/App.tsx 缺失或仍为模板占位内容');
  }
  const exported = new Set<string>();
  const componentIndex = ts.createSourceFile('index.ts', componentApi, ts.ScriptTarget.Latest);
  for (const declaration of componentIndex.statements) {
    if (!ts.isExportDeclaration(declaration) || declaration.isTypeOnly ||
        !declaration.exportClause || !ts.isNamedExports(declaration.exportClause) ||
        !declaration.moduleSpecifier || !ts.isStringLiteral(declaration.moduleSpecifier) ||
        !declaration.moduleSpecifier.text.startsWith('.')) continue;
    for (const element of declaration.exportClause.elements) {
      if (!element.isTypeOnly) exported.add(element.name.text);
    }
  }

  const nativeControls = new Set(['button', 'input', 'select', 'textarea', 'dialog', 'progress', 'table']);
  const controlledUiComponents = new Set([
    'Button',
    'IconButton',
    'Input',
    'InputGroup',
    'SearchInput',
    'SelectTrigger',
    'SelectControl',
    'SegmentedControl',
    'TabsList',
    'DatePicker',
    'SplitButton',
  ]);
  const forbiddenSearchComponents = new Set(['SearchField', 'GlassSearchField']);
  const manualControlHeightRe = /(?<![a-zA-Z0-9-])(?:h-(?:6|7|8|9|10|11|12|\[\d+px\])|size-(?:7|8|9|10))\b/;
  const canvasWrapperBgRe = /(?<![a-zA-Z0-9-])bg-(?:card|white|canvas|background|surface|muted)\b/;
  const mainCanvasBgRe = /(?<![a-zA-Z0-9-])bg-(?:card|white|canvas|surface|muted)\b/;
  const fixedOverlayRe = /(?:\bfixed\b[\s\S]*\binset-0\b|\binset-0\b[\s\S]*\bfixed\b)/;

  const collectClassNameText = (node: ts.Node): string[] => {
    const chunks: string[] = [];
    const walkClassNode = (current: ts.Node) => {
      if (ts.isStringLiteralLike(current) || ts.isNoSubstitutionTemplateLiteral(current)) {
        chunks.push(current.text);
      } else if (ts.isTemplateExpression(current)) {
        chunks.push(current.head.text);
        for (const span of current.templateSpans) {
          walkClassNode(span.expression);
          chunks.push(span.literal.text);
        }
        return;
      }
      ts.forEachChild(current, walkClassNode);
    };
    walkClassNode(node);
    return chunks;
  };

  let usesPublicComponent = false;
  let hardcodedUiColorFound = false;
  for (const [sourcePath, source] of sources) {
    const ast = ts.createSourceFile(sourcePath, source, ts.ScriptTarget.Latest);
    const isJsxFile = /\.(?:tsx|jsx)$/.test(sourcePath);
    if (isJsxFile && !hardcodedUiColorFound && hasHardcodedUiColorInJsx(ast)) {
      hardcodedUiColorFound = true;
    }
    const importedComponents = new Set<string>();
    const localToPublic = new Map<string, string>();
    const reportedForbiddenSearch = new Set<string>();
    for (const declaration of ast.statements) {
      if (!ts.isImportDeclaration(declaration) || !ts.isStringLiteral(declaration.moduleSpecifier)) continue;
      const moduleName = declaration.moduleSpecifier.text;
      if (moduleName.startsWith('@swhi/system-ui/') && moduleName !== '@swhi/system-ui/theme.css') {
        issues.push(sourcePath + ' 只能从 @swhi/system-ui 公共 barrel 导入控件');
      }
      const clause = declaration.importClause;
      if (moduleName !== '@swhi/system-ui' || !clause || clause.isTypeOnly) continue;
      if (clause.name || (clause.namedBindings && !ts.isNamedImports(clause.namedBindings))) {
        issues.push(sourcePath + ' 必须使用 system-ui 公共组件的具名导入');
      }
      if (!clause.namedBindings || !ts.isNamedImports(clause.namedBindings)) continue;
      for (const element of clause.namedBindings.elements) {
        if (element.isTypeOnly) continue;
        const publicName = (element.propertyName ?? element.name).text;
        localToPublic.set(element.name.text, publicName);
        if (forbiddenSearchComponents.has(publicName)) {
          if (!reportedForbiddenSearch.has(publicName)) {
            reportedForbiddenSearch.add(publicName);
            issues.push(
              `${sourcePath} 禁止使用 ${publicName}；业务应用搜索控件请统一使用 @swhi/system-ui 的 SearchInput`
            );
          }
          continue;
        }
        if (exported.has(publicName)) importedComponents.add(element.name.text);
        else issues.push(sourcePath + ' 引入了 system-ui 未公开导出的 ' + publicName);
      }
    }

    const reportedControls = new Set<string>();
    const reportedHeightOverrides = new Set<string>();
    const reportedCanvasOverrides = new Set<string>();
    let reportedRawDetails = false;
    let reportedFixedOverlay = false;
    const checkNative = (name: string) => {
      if (name === 'details') {
        if (!reportedRawDetails) {
          reportedRawDetails = true;
          issues.push(
            `${sourcePath} 手写了原生 <details>；折叠披露请统一使用 @swhi/system-ui 的 AnimatedDisclosure 或 Collapsible`
          );
        }
        return;
      }
      if (!nativeControls.has(name) || reportedControls.has(name)) return;
      reportedControls.add(name);
      issues.push(sourcePath + ' 手写了原生 <' + name + '>；基础控件必须来自 @swhi/system-ui');
    };
    const visit = (node: ts.Node) => {
      if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && ts.isIdentifier(node.tagName)) {
        const tagName = node.tagName.text;
        const canonical = localToPublic.get(tagName) ?? tagName;
        checkNative(tagName);
        if (forbiddenSearchComponents.has(canonical) && !reportedForbiddenSearch.has(canonical)) {
          reportedForbiddenSearch.add(canonical);
          issues.push(
            `${sourcePath} 禁止使用 ${canonical}；业务应用搜索控件请统一使用 @swhi/system-ui 的 SearchInput`
          );
        }
        if (importedComponents.has(tagName)) usesPublicComponent = true;

        const classNameChunks: string[] = [];
        for (const prop of node.attributes.properties) {
          if (ts.isJsxAttribute(prop) && ts.isIdentifier(prop.name) && prop.name.text === 'className' && prop.initializer) {
            classNameChunks.push(...collectClassNameText(prop.initializer));
          }
        }
        const classNameText = classNameChunks.join(' ');
        if (fixedOverlayRe.test(classNameText) && !reportedFixedOverlay) {
          reportedFixedOverlay = true;
          issues.push(
            `${sourcePath} 在 <${tagName}> 上手写了 fixed inset-0 浮层/遮罩；请统一使用 @swhi/system-ui 的 Dialog、PreviewModal、DropOverlay、SideInspectorPanel 或 FloatingActionBar`
          );
        }
        if (
          controlledUiComponents.has(canonical) &&
          manualControlHeightRe.test(classNameText) &&
          !reportedHeightOverrides.has(canonical)
        ) {
          reportedHeightOverrides.add(canonical);
          issues.push(
            `${sourcePath} 在 <${canonical}> 上手写了 h-6..12/h-[Npx]/size-7..10 高度覆盖；控件高度由 ControlSizeContext 或 size 属性统一管理`
          );
        }
        if (
          (canonical === 'AppPage' || canonical === 'WorkspaceTransition') &&
          canvasWrapperBgRe.test(classNameText) &&
          !reportedCanvasOverrides.has(canonical)
        ) {
          reportedCanvasOverrides.add(canonical);
          issues.push(
            `${sourcePath} 在 <${canonical}> 上手写了页面级画布 bg-* 覆盖；请交给 AppPage 与 theme.css 统一渲染画布`
          );
        }
        if (tagName === 'main' && mainCanvasBgRe.test(classNameText) && !reportedCanvasOverrides.has('main')) {
          reportedCanvasOverrides.add('main');
          issues.push(
            `${sourcePath} 在 <main> 上手写了页面级画布 bg-* 覆盖；请交给 AppPage 与 theme.css 统一渲染画布`
          );
        }
      }
      if (ts.isCallExpression(node) && node.arguments[0]) {
        const callee = node.expression;
        const isCreateElement = (ts.isIdentifier(callee) && callee.text === 'createElement') ||
          (ts.isPropertyAccessExpression(callee) && callee.name.text === 'createElement');
        if (isCreateElement) {
          const element = node.arguments[0];
          if (ts.isStringLiteral(element)) checkNative(element.text);
          if (ts.isIdentifier(element) && importedComponents.has(element.text)) usesPublicComponent = true;
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(ast);
  }
  if (!usesPublicComponent) {
    issues.push('App 源码没有渲染从真实 @swhi/system-ui 公共 barrel 导入的组件');
  }
  const appSources = sources.map(([, source]) => source).join('\n');
  if (/['"]@swhi\/system-ui\/(?!theme\.css['"])[^'"\s]+['"]/.test(appSources)) {
    issues.push('App 只能从 @swhi/system-ui 公共 barrel 导入控件');
  }
  if (!/useWorkspaceSession|bindWorkspaceTheme|bindStandaloneTheme/.test(appSources)) {
    issues.push('App 未通过共享主题适配器绑定宿主主题（useWorkspaceSession / bindWorkspaceTheme）');
  }
  if (/TabsTrigger/.test(appSources) && !/TabsContent/.test(appSources)) {
    issues.push('Tabs 使用了 TabsTrigger 但没有 TabsContent 面板；筛选切换应使用 SegmentedControl 或补齐 TabsContent');
  }
  if (!/(?:\btext-(?:display|page-title|detail-title|section-title|body|control|supporting|caption|metric)\b|<PageHeader\b)/.test(appSources)) {
    issues.push('App 未使用 DESIGN.md 定义的语义字阶');
  }
  if (!/@import\s+["']@swhi\/system-ui\/theme\.css["']\s*;/.test(css)) {
    issues.push('src/index.css 未引入共享 system-ui theme.css');
  }
  const allStyles = styles.map(([, content]) => content).join('\n');
  const stylesWithoutComments = allStyles.replace(/\/\*[\s\S]*?\*\//g, '');
  const bodyCssBlocks = stylesWithoutComments.match(/(?:^|[},])\s*[^{}]*\bbody\b[^{]*\{[^}]*\}/gm) ?? [];
  if (bodyCssBlocks.some((block) => /\bbackground(?:-color)?\s*:/i.test(block))) {
    issues.push('App 样式覆盖了 body 页面画布背景；请直接继承 @swhi/system-ui/theme.css 的统一画布 token');
  }
  if (CSS_COLOR_LITERAL_RE.test(allStyles) || hardcodedUiColorFound) {
    issues.push('App 源码含硬编码颜色（CSS 或 JSX UI 样式中），请使用 DESIGN.md 规定的语义 token；Canvas 2D / SVG 画面调色板请放在独立 .ts 渲染模块中');
  }
  if (/\b(?:bg|text|border|ring|from|to|via)-(?:(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}|white|black)\b/.test(appSources)) {
    issues.push('App 源码使用了 Tailwind 原始色板类（如 bg-blue-500 / text-gray-500 / bg-white），请使用 DESIGN.md 规定的语义色 token');
  }
  const mainEntry = await readFile(path.join(workspace, 'src/main.tsx'), 'utf8').catch(() => '');
  if (mainEntry && !/SystemUIProvider/.test(mainEntry)) {
    issues.push('src/main.tsx 必须使用 @swhi/system-ui 的 SystemUIProvider 包裹应用根组件');
  }
  if (/(?:^|[,{\s])--(?:swhi-[\w-]+|background|foreground|primary|primary-foreground|accent|accent-foreground|border|ring)\s*:/m.test(allStyles)) {
    issues.push('App 样式重定义了平台全局主题 token');
  }
  if (!/(?:bg-(?:background|card|surface)|text-(?:foreground|muted-foreground)|var\(--(?:swhi-|background|foreground|primary|card)|<(?:AppPage|PageHeader|PageToolbar|ContentSurface)\b)/i.test(`${appSources}\n${css}`)) {
    issues.push('App 未引用 DESIGN.md/system-ui 语义色或表面 token');
  }
  return issues;
}

export interface StaticValidation {
  gates: GateResult[];
  passed: boolean;
  issues: string[];
  skillsImported: boolean;
}

export async function validateDesign(
  workspace: string,
  spec: RunnerJobSpec,
  referencesRoot: string
): Promise<StaticValidation> {
  const issues: string[] = [];
  const gates: GateResult[] = [];
  const planPath = path.join(workspace, '.factory/plan.md');
  const plan = await readFile(planPath, 'utf8').catch(() => '');
  const planOk =
    plan.length >= 500 &&
    /REQ-[A-Z0-9-]+/.test(plan) &&
    /验收|acceptance/i.test(plan) &&
    !plan.includes('FACTORY:TODO');
  gates.push({
    id: 'AF-07',
    status: planOk ? 'pass' : 'fail',
    detail: planOk ? 'plan.md 含需求追踪与验收映射' : 'plan.md 缺失或未关联需求编号/验收标准',
    evidence: ['.factory/plan.md'],
  });
  if (!planOk) issues.push('plan.md 缺失、过短或未关联 REQ-* 与动态验收标准');

  const criteriaPath = path.join(workspace, '.factory/acceptance-criteria.json');
  let criteriaParsed: ReturnType<typeof AcceptanceCriteriaSchema.safeParse> | null = null;
  try {
    criteriaParsed = AcceptanceCriteriaSchema.safeParse(
      JSON.parse(await readFile(criteriaPath, 'utf8'))
    );
  } catch {
    criteriaParsed = null;
  }
  const criteria = criteriaParsed?.success ? criteriaParsed.data : null;
  const criteriaRefs = criteria?.criteria.flatMap((criterion) => criterion.requirementRefs) ?? [];
  const planReqs = new Set(plan.match(/REQ-[A-Z0-9-]+/g) ?? []);
  const untracedRefs = [...new Set(criteriaRefs.filter((ref) => !planReqs.has(ref)))];
  const coveredReqs = new Set(criteriaRefs);
  const uncoveredReqs = [...planReqs].filter((ref) => !coveredReqs.has(ref));
  const criteriaOk = Boolean(
    criteria &&
      criteria.jobId === spec.jobId &&
      criteria.requirementSha256 === spec.requirementSha256 &&
      !criteria.criteria.some((criterion) => ['SYS-01', 'SYS-02', 'SYS-03', 'SYS-04', 'SYS-05', 'SYS-06', 'CSP-01', 'SDK-01', 'AF-14', 'UI-MATRIX'].includes(criterion.id)) &&
      untracedRefs.length === 0 &&
      uncoveredReqs.length === 0 &&
      criteria.criteria.every((criterion) => !criterion.statement.includes('FACTORY:TODO'))
  );
  gates.push({
    id: 'AC-01',
    status: criteriaOk ? 'pass' : 'fail',
    detail: criteriaOk
      ? `验收标准通过 schema 校验，含 ${criteria?.criteria.length ?? 0} 条需求追踪标准`
      : !criteria
        ? '验收标准 JSON 缺失或不符合 AcceptanceCriteriaSchema'
        : criteria.jobId !== spec.jobId || criteria.requirementSha256 !== spec.requirementSha256
          ? '验收标准未绑定当前 Job 与冻结需求摘要'
          : untracedRefs.length > 0
            ? `验收标准引用了计划中不存在的需求：${untracedRefs.slice(0, 6).join(', ')}`
            : uncoveredReqs.length > 0
              ? `计划需求缺少验收标准：${uncoveredReqs.slice(0, 6).join(', ')}`
              : '验收标准含保留 ID 或 FACTORY:TODO 占位内容',
    evidence: ['.factory/acceptance-criteria.json'],
  });
  if (!criteriaOk) issues.push('acceptance-criteria.json 缺失、未绑定需求或与计划追踪不一致');

  const effectiveRequirement = resolveEffectiveRequirementText(spec);
  const needsPersistence = /重新加载|刷新|关闭窗口|持久|保留/.test(effectiveRequirement);
  const hasPostReloadAssertion = Boolean(
    criteria?.criteria.some((criterion) => {
      const steps = criterion.verification.steps;
      const lastReload = steps.map((step) => step.action).lastIndexOf('reload');
      return lastReload >= 0 && steps.slice(lastReload + 1).some((step) =>
        (ASSERTION_ACTIONS as readonly string[]).includes(step.action)
      );
    })
  );
  const persistenceIssue = needsPersistence && !hasPostReloadAssertion;
  gates.push({
    id: 'AC-02',
    status: persistenceIssue ? 'fail' : 'pass',
    detail: persistenceIssue
      ? '需求或修改意见要求重新加载/持久化，但没有验收标准使用 reload 后断言'
      : '验收标准包含需求要求的持久化 reload 场景（如适用）',
    evidence: ['.factory/acceptance-criteria.json'],
  });
  if (persistenceIssue) issues.push('需求要求持久化，但验收标准没有 reload 后断言');

  if (spec.mode === 'refine') {
    const baseCriteriaRaw = await readFile(
      path.join(workspace, '.factory/base-acceptance-criteria.json'),
      'utf8'
    ).catch(() => '');
    if (baseCriteriaRaw) {
      let baseCount = 0;
      try {
        const parsedBase = JSON.parse(baseCriteriaRaw) as { criteria?: unknown[] };
        baseCount = Array.isArray(parsedBase.criteria) ? parsedBase.criteria.length : 0;
      } catch {
        baseCount = 0;
      }
      const nextCount = criteria?.criteria.length ?? 0;
      const decisionsText = await readFile(path.join(workspace, '.factory/design-decisions.md'), 'utf8').catch(() => '');
      const mentionsRemoval = /移除|删除|替换|废弃|合并|remove|replace|consolidat/i.test(decisionsText);
      const regressionDropped = baseCount >= 2 && nextCount < Math.max(2, Math.ceil(baseCount * 0.5)) && !mentionsRemoval;
      if (regressionDropped) {
        issues.push(
          `迭代修改后的验收标准数量明显少于基线版本（${nextCount} < ${baseCount}），且 design-decisions.md 未说明废弃或合并原因；请保留原有核心功能的回归验收`
        );
        const acGate = gates.find((gate) => gate.id === 'AC-01');
        if (acGate) {
          acGate.status = 'fail';
          acGate.detail = `迭代验收缺少基线回归覆盖（当前 ${nextCount} 条，基线 ${baseCount} 条）`;
        }
      }
    }
  }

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

  const uiIssues = await sharedUiCompliance(workspace, referencesRoot);
  const skillsImported = uiIssues.length === 0;
  gates.push({
    id: 'SYS-UI-01',
    status: skillsImported ? 'pass' : 'fail',
    detail: skillsImported ? 'React App 使用共享 system-ui 公共组件与语义 token' : uiIssues.slice(0, 4).join('；'),
    evidence: ['src/App.tsx', 'src/index.css', 'vendor/@swhi/system-ui/src/index.ts', 'DESIGN.md'],
  });
  issues.push(...uiIssues);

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
  const name =
    typeof raw.name === 'string' && raw.name.trim().length > 0
      ? raw.name.trim().slice(0, 80)
      : '未命名应用';
  const description =
    typeof raw.description === 'string' ? raw.description.trim().slice(0, 300) : '';
  const aliases = Array.isArray(raw.aliases)
    ? raw.aliases
        .filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)
        .map((entry) => entry.trim().slice(0, 40))
        .slice(0, 12)
    : [];
  const manifest = AppManifestLiteSchema.parse({
    schemaVersion: 1,
    id: spec.appId,
    version: spec.version,
    name,
    description,
    aliases,
    icon,
    ...(accentColor ? { accentColor } : {}),
    entry: `${spec.officialOrigin}/__gw/app/`,
    allowedOrigins: [spec.officialOrigin],
    trustMode: 'trusted_internal',
    capabilities: ['theme:read', 'window:title'],
    defaultRoute: '/',
    category: normalizeAppCategory(raw.category),
    window: {
      defaultMode: windowConfig.defaultMode === 'maximized' ? 'maximized' : 'normal',
      defaultWidth: Math.min(1280, Math.max(480, Math.round(Number(windowConfig.defaultWidth ?? 960)) || 960)),
      defaultHeight: Math.min(960, Math.max(360, Math.round(Number(windowConfig.defaultHeight ?? 680)) || 680)),
      minWidth: Math.min(640, Math.max(360, Math.round(Number(windowConfig.minWidth ?? 400)) || 400)),
      minHeight: Math.min(720, Math.max(300, Math.round(Number(windowConfig.minHeight ?? 360)) || 360)),
      singleton: typeof windowConfig.singleton === 'boolean' ? windowConfig.singleton : true,
      resizable: typeof windowConfig.resizable === 'boolean' ? windowConfig.resizable : true,
      maximizable: typeof windowConfig.maximizable === 'boolean' ? windowConfig.maximizable : true,
    },
    sandbox: { allowSameOrigin: true, allowForms: true },
    appearance: {
      support: 'full',
      tokenVersion: 1,
      supportedModes: ['light', 'dark'],
      supportsDensity: true,
    },
    widgets: [],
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
  spec: RunnerJobSpec,
  referencesRoot: string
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
  const uiIssues = await sharedUiCompliance(workspace, referencesRoot);
  for (const file of files) {
    const content = await readFile(path.join(workspace, file), 'utf8');
    if (FORBIDDEN_IMPORT.test(content)) issues.push(`${file} 引入了未经批准的 UI 库`);
    for (const rule of FORBIDDEN_CODE) {
      if (rule.pattern.test(content)) issues.push(`${file}: ${rule.reason}`);
    }
    for (const secret of SECRET_PATTERNS) {
      if (secret.test(content)) issues.push(`${file} 含疑似凭据`);
    }
  }
  issues.push(...uiIssues);

  const testFiles = files.filter((file) => file.startsWith('tests/') || file.includes('.test.'));
  if (testFiles.length === 0) issues.push('缺少 tests/ 单元测试');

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
