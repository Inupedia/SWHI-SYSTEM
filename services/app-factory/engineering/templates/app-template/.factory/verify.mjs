#!/usr/bin/env node
/**
 * Unified App Factory workspace verifier.
 *
 * Usage:
 *   node .factory/verify.mjs                  # acceptance + static + typecheck + tests + build
 *   node .factory/verify.mjs --acceptance-only
 *   node .factory/verify.mjs --design         # acceptance + design static checks only
 *   node .factory/verify.mjs --static         # acceptance + full static checks, no commands
 *   node .factory/verify.mjs --quick          # skip the production build
 *
 * Prints a compact JSON summary. Full logs live in .factory/verify-logs/.
 * No network, no model calls, no dependencies beyond the workspace toolchain.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const args = new Set(process.argv.slice(2));
const acceptanceOnly = args.has('--acceptance-only');
const designOnly = args.has('--design');
const staticOnly = args.has('--static');
const quick = args.has('--quick') || acceptanceOnly || designOnly || staticOnly;
const logsDir = path.join(root, '.factory', 'verify-logs');
const execHome = path.join(root, '.factory', 'exec-home');
mkdirSync(logsDir, { recursive: true });
mkdirSync(path.join(execHome, 'tmp'), { recursive: true });

const issues = [];
const summary = {};
function fail(scope, message) {
  issues.push(`${scope}: ${message}`);
}
function read(file) {
  try { return readFileSync(path.join(root, file), 'utf8'); } catch { return ''; }
}
function readJson(file) {
  try { return JSON.parse(read(file)); } catch { return null; }
}
function listFiles(dir, base = '') {
  const result = [];
  let entries = [];
  try { entries = readdirSync(path.join(root, dir, base), { withFileTypes: true }); } catch { return result; }
  for (const entry of entries) {
    if (['node_modules', 'dist', '.git', '.factory', 'vendor'].includes(entry.name)) continue;
    const rel = path.join(base, entry.name);
    if (entry.isDirectory()) result.push(...listFiles(dir, rel));
    else if (entry.isFile()) result.push(path.join(dir, rel));
  }
  return result;
}
function isFile(file) {
  try { return statSync(path.join(root, file)).isFile(); } catch { return false; }
}
function lastLines(text, count = 25) {
  return text.split(/\r?\n/).slice(-count).join('\n');
}

const job = readJson('.factory/job-context.json') || {};
const plan = read('.factory/plan.md');
const decisions = read('.factory/design-decisions.md');
const planReqs = new Set(plan.match(/REQ-[A-Z0-9-]+/g) || []);

const ACTIONS = new Set([
  'click', 'fill', 'press', 'holdKey', 'wait', 'select', 'check', 'reload',
  'expectVisible', 'expectHidden', 'expectText', 'expectValue', 'expectCount',
  'expectEqual', 'expectNumber', 'expectAttribute',
]);
const ASSERTIONS = new Set([
  'expectVisible', 'expectHidden', 'expectText', 'expectValue', 'expectCount',
  'expectEqual', 'expectNumber', 'expectAttribute',
]);
const SEVERITIES = new Set(['blocker', 'major', 'minor', 'note']);
const TARGETS = new Set(['role', 'label', 'text', 'testId', 'placeholder']);

function validateAcceptance() {
  const file = '.factory/acceptance-criteria.json';
  const criteria = readJson(file);
  const report = { ok: true, criteria: 0, assertions: 0, errors: [] };
  const error = (message) => { report.ok = false; report.errors.push(message); fail('acceptance', message); };
  if (!criteria) { error(`${file} is missing or not valid JSON`); return report; }
  if (criteria.schemaVersion !== 2) error('schemaVersion must be 2');
  if (criteria.jobId !== job.jobId) error('jobId must match .factory/job-context.json');
  if (criteria.requirementSha256 !== job.requirementSha256) error('requirementSha256 must match .factory/job-context.json');
  if (!Array.isArray(criteria.criteria) || criteria.criteria.length < 1 || criteria.criteria.length > 40) {
    error('criteria must contain 1–40 entries');
    return report;
  }
  report.criteria = criteria.criteria.length;
  const ids = new Set();
  const coveredReqs = new Set();
  let hasPostReloadAssertion = false;
  criteria.criteria.forEach((criterion, index) => {
    const at = `criteria[${index}]`;
    if (!criterion || typeof criterion !== 'object') { error(`${at} is not an object`); return; }
    if (!/^[A-Z][A-Z0-9]{1,15}-\d{2,4}$/.test(String(criterion.id || ''))) error(`${at}.id is invalid`);
    if (ids.has(criterion.id)) error(`${at}.id is duplicated`);
    ids.add(criterion.id);
    if (typeof criterion.statement !== 'string' || criterion.statement.length < 1 || criterion.statement.includes('FACTORY:TODO')) {
      error(`${at}.statement is empty or still a placeholder`);
    }
    if (!SEVERITIES.has(criterion.severity)) error(`${at}.severity is invalid`);
    const refs = Array.isArray(criterion.requirementRefs) ? criterion.requirementRefs : [];
    if (refs.length < 1 || refs.length > 12 || refs.some((ref) => !/^REQ-[A-Z0-9-]{1,32}$/.test(ref))) {
      error(`${at}.requirementRefs is invalid`);
    }
    for (const ref of refs) {
      coveredReqs.add(ref);
      if (!planReqs.has(ref)) error(`${at}.requirementRefs references ${ref}, which is not in plan.md`);
    }
    const steps = criterion.verification && criterion.verification.kind === 'browser' ? criterion.verification.steps : null;
    if (!Array.isArray(steps) || steps.length < 1 || steps.length > 18) {
      error(`${at}.verification.steps must contain 1–18 steps`);
      return;
    }
    let assertions = 0;
    steps.forEach((step, stepIndex) => {
      const stepAt = `${at}.steps[${stepIndex}]`;
      if (!step || !ACTIONS.has(step.action)) { error(`${stepAt}.action is invalid`); return; }
      if (ASSERTIONS.has(step.action)) assertions += 1;
      const targetRequired = step.action !== 'reload' && step.action !== 'wait' && !(step.action === 'holdKey' && !step.target);
      if (targetRequired) {
        const target = step.target;
        if (!target || !TARGETS.has(target.by)) error(`${stepAt}.target.by is invalid`);
        if (target && target.by === 'role' && (typeof target.role !== 'string' || typeof target.name !== 'string')) {
          error(`${stepAt}.target role needs role and name`);
        }
        if (target && target.by !== 'role' && typeof target.value !== 'string') error(`${stepAt}.target.value is required`);
      }
      if (step.action === 'wait' && (!Number.isInteger(step.durationMs) || step.durationMs < 50 || step.durationMs > 2000)) {
        error(`${stepAt}.durationMs must be an integer 50–2000`);
      }
      if (step.action === 'holdKey') {
        if (typeof step.value !== 'string' || step.value.length < 1 || step.value.length > 40) {
          error(`${stepAt}.value must be a non-empty key name`);
        }
        if (step.durationMs !== undefined && (!Number.isInteger(step.durationMs) || step.durationMs < 50 || step.durationMs > 1500)) {
          error(`${stepAt}.durationMs must be an integer 50–1500`);
        }
      }
      if (['fill', 'press', 'select', 'expectText', 'expectValue', 'expectEqual', 'expectAttribute'].includes(step.action) && typeof step.value !== 'string') {
        error(`${stepAt}.value must be a string`);
      }
      if (step.action === 'expectAttribute') {
        if (typeof step.attribute !== 'string' || !/^[a-zA-Z][a-zA-Z0-9:_-]*$/.test(step.attribute)) {
          error(`${stepAt}.attribute must be a valid attribute name`);
        }
      }
      if (step.action === 'expectText' || step.action === 'expectValue' || step.action === 'expectAttribute') {
        if (step.match && !['contains', 'exact', 'regex'].includes(step.match)) error(`${stepAt}.match is invalid`);
        if (step.match === 'regex') {
          try { new RegExp(step.value); } catch { error(`${stepAt}.value is not a valid regular expression`); }
        }
      }
      if (step.action === 'expectNumber') {
        if (typeof step.value !== 'number' || !Number.isFinite(step.value)) error(`${stepAt}.value must be a finite number`);
        if (step.tolerance !== undefined && (typeof step.tolerance !== 'number' || step.tolerance < 0)) error(`${stepAt}.tolerance must be >= 0`);
      }
      if (step.action === 'expectCount' && (!Number.isInteger(step.value) || step.value < 0 || step.value > 200)) {
        error(`${stepAt}.value must be an integer 0–200`);
      }
      if (step.action === 'check' && step.checked !== undefined && typeof step.checked !== 'boolean') error(`${stepAt}.checked must be boolean`);
      if (step.action === 'expectEqual' && step.field !== undefined && !['text', 'value'].includes(step.field)) error(`${stepAt}.field is invalid`);
    });
    if (steps.filter((step) => step.action === 'reload').length > 2) error(`${at} has more than two reload steps`);
    const lastReload = steps.map((step) => step?.action).lastIndexOf('reload');
    if (lastReload >= 0 && steps.slice(lastReload + 1).some((step) => ASSERTIONS.has(step?.action))) hasPostReloadAssertion = true;
    if (assertions === 0) error(`${at} has no assertion step`);
    report.assertions += assertions;
  });
  for (const ref of planReqs) {
    if (!coveredReqs.has(ref)) error(`plan requirement ${ref} has no acceptance criterion`);
  }
  if (job.requiresPersistence === true && !hasPostReloadAssertion) {
    error('persistence requires an assertion after reload');
  }
  summary.acceptance = report;
  return report;
}

const FORBIDDEN_IMPORT = /from\s+['"](?:antd|@mui\/[^'"]+|@chakra-ui\/[^'"]+|element-plus|@radix-ui\/[^'"]+|@base-ui\/[^'"]+|lucide-react|react-icons|@heroicons\/[^'"]+|framer-motion|motion|@animate-ui\/[^'"]+|tailwindcss|bootstrap|@mantine\/[^'"]+|sonner)['"]/;
const FORBIDDEN_CODE = [
  [/\beval\s*\(/, 'eval()'],
  [/new\s+Function\s*\(/, 'new Function()'],
  [/dangerouslySetInnerHTML/, 'dangerouslySetInnerHTML'],
  [/\.innerHTML\s*=/, 'innerHTML assignment'],
  [/document\.write\s*\(/, 'document.write()'],
  [/\bsrcdoc\s*=/, 'srcdoc'],
  [/XMLHttpRequest/, 'XMLHttpRequest'],
  [/new\s+WebSocket\s*\(/, 'WebSocket'],
  [/\bfetch\s*\(\s*['"]https?:/, 'remote fetch'],
];
function collectExports() {
  const index = read('vendor/@swhi/system-ui/src/index.ts');
  const names = new Set();
  for (const block of index.matchAll(/export\s*\{([^}]*)\}\s*from\s*['"][^'"]+['"]/g)) {
    for (const raw of block[1].split(',')) {
      const specifier = raw.trim();
      if (!specifier || specifier.startsWith('type ')) continue;
      const match = specifier.match(/^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/);
      if (match) names.add(match[2] || match[1]);
    }
  }
  return names;
}

function validateStatic(designOnly = false, staticOnly = false) {
  const report = { ok: true, components: [], errors: [] };
  const error = (message) => { report.ok = false; report.errors.push(message); fail('static', message); };
  if (plan.length < 500 || !/REQ-[A-Z0-9-]+/.test(plan)) error('.factory/plan.md is missing, too short, or has no REQ-* traceability');
  if (decisions.length < 200) error('.factory/design-decisions.md is missing or too short');
  // The trusted Runner freezes manifest identity; self-check does not own it.
  if (!designOnly && !staticOnly) {
    const manifest = readJson('app.manifest.json');
    if (!manifest) error('app.manifest.json is missing or invalid JSON');
    else {
      if (manifest.schemaVersion !== 1) error('manifest.schemaVersion must be 1');
      if (manifest.id !== job.appId) error(`manifest.id must be ${job.appId}`);
      if (manifest.version !== job.version) error(`manifest.version must be ${job.version}`);
      if (manifest.trustMode !== 'trusted_internal') error('manifest.trustMode must be trusted_internal');
      if (!Array.isArray(manifest.allowedOrigins) || manifest.allowedOrigins.length !== 1 || manifest.allowedOrigins[0] !== job.officialOrigin) {
        error('manifest.allowedOrigins must be exactly [officialOrigin]');
      }
      try {
        if (new URL(manifest.entry).origin !== job.officialOrigin) error('manifest.entry must use the official origin');
      } catch { error('manifest.entry is not a URL'); }
      const capabilities = Array.isArray(manifest.capabilities) ? [...manifest.capabilities].sort().join(',') : '';
      if (capabilities !== 'theme:read,window:title') error('manifest.capabilities must be exactly theme:read and window:title');
    }
  }

  const sourceFiles = listFiles('src').filter((file) => /\.(tsx?|jsx?)$/.test(file));
  const styleFiles = listFiles('src').filter((file) => /\.css$/.test(file));
  if (sourceFiles.length === 0) error('src/ has no TypeScript/JSX source');
  const exports = collectExports();
  const used = new Set();
  let themeBound = false;
  const CSS_COLOR_RE = /(?:#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})\b|\b(?:rgba?|hsla?)\s*\()/i;
  const CONTROLLED_UI_TAGS = new Set([
    'Button', 'IconButton', 'Input', 'InputGroup', 'SearchInput',
    'SelectTrigger', 'SelectControl', 'SegmentedControl', 'TabsList', 'DatePicker', 'SplitButton',
  ]);
  const MANUAL_CONTROL_HEIGHT_RE = /(?<![a-zA-Z0-9-])(?:h-(?:6|7|8|9|10|11|12|\[\d+px\])|size-(?:7|8|9|10))\b/;
  const CANVAS_WRAPPER_BG_RE = /(?<![a-zA-Z0-9-])bg-(?:card|white|canvas|background|surface|muted)\b/;
  const MAIN_CANVAS_BG_RE = /(?<![a-zA-Z0-9-])bg-(?:card|white|canvas|surface|muted)\b/;
  const FIXED_OVERLAY_RE = /(?:\bfixed\b[^"'`]*\binset-0\b|\binset-0\b[^"'`]*\bfixed\b)/;
  const stripComments = (code) => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
  const stripNestedJsxProps = (attrs) => {
    let out = '';
    let i = 0;
    while (i < attrs.length) {
      if (attrs[i] === '{') {
        let depth = 1;
        let j = i + 1;
        let q = null;
        while (j < attrs.length && depth > 0) {
          const c = attrs[j];
          if (q) {
            if (c === '\\') { j += 2; continue; }
            if (c === q) q = null;
            j += 1;
            continue;
          }
          if (c === "'" || c === '"' || c === '`') { q = c; j += 1; continue; }
          if (c === '{') depth += 1;
          else if (c === '}') depth -= 1;
          j += 1;
        }
        const expr = attrs.slice(i, j);
        out += /<[A-Za-z]/.test(expr) ? '{}' : expr;
        i = j;
        continue;
      }
      out += attrs[i];
      i += 1;
    }
    return out;
  };
  const findJsxOpeningTags = (code) => {
    const tags = [];
    const len = code.length;
    let i = 0;
    while (i < len) {
      const ch = code[i];
      if (ch === "'" || ch === '"' || ch === '`') {
        const quote = ch;
        i += 1;
        while (i < len) {
          if (code[i] === '\\') { i += 2; continue; }
          if (code[i] === quote) { i += 1; break; }
          i += 1;
        }
        continue;
      }
      if (ch === '<') {
        const prev = i > 0 ? code[i - 1] : '';
        const isGeneric = /[A-Za-z0-9_$)\]]/.test(prev);
        const match = !isGeneric ? code.slice(i + 1).match(/^([A-Za-z][A-Za-z0-9]*)(?=[\s/>])/) : null;
        if (match) {
          const name = match[1];
          const attrsStart = i + 1 + name.length;
          let j = attrsStart;
          let braceDepth = 0;
          let inQuote = null;
          let closed = false;
          while (j < len) {
            const c = code[j];
            if (inQuote) {
              if (c === '\\') { j += 2; continue; }
              if (c === inQuote) inQuote = null;
              j += 1;
              continue;
            }
            if (c === "'" || c === '"' || c === '`') { inQuote = c; j += 1; continue; }
            if (c === '{') { braceDepth += 1; j += 1; continue; }
            if (c === '}') { if (braceDepth > 0) braceDepth -= 1; j += 1; continue; }
            if (braceDepth === 0 && c === '>') {
              const rawAttrs = code.slice(attrsStart, j).replace(/\/$/, '');
              tags.push({ name, attrs: stripNestedJsxProps(rawAttrs) });
              i = attrsStart;
              closed = true;
              break;
            }
            j += 1;
          }
          if (closed) continue;
        }
      }
      i += 1;
    }
    return tags;
  };
  const hasJsxHardcodedColor = (code) => {
    const clean = stripComments(code);
    for (const match of clean.matchAll(/\b(?:className|style)\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\{([\s\S]*?)\}\}|\{`([^`]*)`\})/g)) {
      const body = match[1] || match[2] || match[3] || match[4] || '';
      if (CSS_COLOR_RE.test(body)) return true;
    }
    return false;
  };
  for (const file of [...sourceFiles, ...styleFiles]) {
    const content = read(file);
    const isSource = sourceFiles.includes(file);
    const isJsx = /\.(?:tsx|jsx)$/.test(file);
    const cleaned = stripComments(content);
    if (FORBIDDEN_IMPORT.test(content)) error(`${file} imports an unapproved UI library`);
    if (isSource && /['"]@swhi\/system-ui\/(?!theme\.css['"])[^'"\s]+['"]/.test(content)) {
      error(`${file} imports a private system-ui subpath`);
    }
    if (isSource) {
      for (const [pattern, label] of FORBIDDEN_CODE) if (pattern.test(content)) error(`${file} uses forbidden ${label}`);
      if (/\b(?:SearchField|GlassSearchField)\b/.test(cleaned)) {
        error(`${file} uses forbidden SearchField/GlassSearchField; use SearchInput from @swhi/system-ui`);
      }
      if (isJsx) {
        const native = cleaned.match(/<(button|input|select|textarea|dialog|progress|table)\b/);
        if (native) error(`${file} hand-writes native <${native[1]}>; use @swhi/system-ui`);
      }
      if (/useWorkspaceSession|bindWorkspaceTheme|bindStandaloneTheme/.test(content)) themeBound = true;
      const localToPublic = new Map();
      for (const declaration of content.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]@swhi\/system-ui['"]/g)) {
        for (const raw of declaration[1].split(',')) {
          const specifier = raw.trim();
          if (!specifier || specifier.startsWith('type ')) continue;
          const match = specifier.match(/^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/);
          if (!match) continue;
          const local = match[2] || match[1];
          localToPublic.set(local, match[1]);
          if (!exports.has(match[1])) error(`${file} imports ${match[1]}, which is not exported by the system-ui barrel`);
          else if (new RegExp(`<\\s*${local}\\b|createElement\\(\\s*${local}\\b`).test(content)) used.add(match[1]);
        }
      }
      if (isJsx) {
        let reportedRawDetails = false;
        let reportedFixedOverlay = false;
        for (const tag of findJsxOpeningTags(cleaned)) {
          const canonical = localToPublic.get(tag.name) || tag.name;
          if (tag.name === 'details' && !reportedRawDetails) {
            reportedRawDetails = true;
            error(`${file} hand-writes raw <details>; use AnimatedDisclosure or Collapsible from @swhi/system-ui`);
          }
          if (FIXED_OVERLAY_RE.test(tag.attrs) && !reportedFixedOverlay) {
            reportedFixedOverlay = true;
            error(`${file} hand-writes a fixed inset-0 overlay; use Dialog, PreviewModal, DropOverlay, SideInspectorPanel, or FloatingActionBar from @swhi/system-ui`);
          }
          if (CONTROLLED_UI_TAGS.has(canonical) && MANUAL_CONTROL_HEIGHT_RE.test(tag.attrs)) {
            error(`${file} overrides <${canonical}> height with manual h-6..12/h-[Npx]/size-7..10; use ControlSizeContext or size prop`);
          }
          if ((canonical === 'AppPage' || canonical === 'WorkspaceTransition') && CANVAS_WRAPPER_BG_RE.test(tag.attrs)) {
            error(`${file} adds page-level canvas bg-* override on <${canonical}>; let AppPage/theme.css own the canvas surface`);
          }
          if (tag.name === 'main' && MAIN_CANVAS_BG_RE.test(tag.attrs)) {
            error(`${file} adds page-level canvas bg-* override on <main>; let AppPage/theme.css own the canvas surface`);
          }
        }
      }
    }
    if (styleFiles.includes(file) && CSS_COLOR_RE.test(content)) {
      error(`${file} contains a hardcoded colour; use semantic tokens`);
    }
    if (styleFiles.includes(file)) {
      const bodyBlocks = cleaned.match(/(?:^|[},])\s*[^{}]*\bbody\b[^{]*\{[^}]*\}/gm) || [];
      for (const block of bodyBlocks) {
        if (/\bbackground(?:-color)?\s*:/i.test(block)) {
          error(`${file} overrides body background; inherit unified canvas surface from @swhi/system-ui/theme.css`);
        }
      }
    }
    if (isJsx && hasJsxHardcodedColor(content)) {
      error(`${file} contains a hardcoded colour in UI JSX className/style; use semantic tokens (put Canvas 2D palettes in pure .ts render modules)`);
    }
    if (isSource && /\b(?:bg|text|border|ring|from|to|via)-(?:(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}|white|black)\b/.test(content)) {
      error(`${file} uses a raw Tailwind palette colour class; use DESIGN.md semantic tokens instead`);
    }
    if (styleFiles.includes(file) && /(?:^|[,{\s])--(?:swhi-[\w-]+|background|foreground|primary|primary-foreground|accent|accent-foreground|border|ring)\s*:/m.test(content)) {
      error(`${file} redefines platform theme tokens`);
    }
  }
  const css = read('src/index.css');
  if (!/@import\s+["']@swhi\/system-ui\/theme\.css["']\s*;/.test(css)) error('src/index.css must import @swhi/system-ui/theme.css');
  if (!themeBound) error('app does not bind the shared host theme (useWorkspaceSession)');
  const appSources = sourceFiles.map((file) => read(file)).join('\n');
  if (/TabsTrigger/.test(appSources) && !/TabsContent/.test(appSources)) {
    error('TabsTrigger is used without TabsContent panels; use SegmentedControl or add TabsContent');
  }
  if (!/(?:\btext-(?:display|page-title|detail-title|section-title|body|control|supporting|caption|metric)\b|<PageHeader\b)/.test(appSources)) {
    error('app does not use DESIGN.md semantic typography scale classes');
  }
  if (!/(?:bg-(?:background|card|surface)|text-(?:foreground|muted-foreground)|var\(--(?:swhi-|background|foreground|primary|card)|<(?:AppPage|PageHeader|PageToolbar|ContentSurface)\b)/i.test(`${appSources}\n${css}`)) {
    error('app does not reference DESIGN.md/system-ui semantic surface or colour tokens');
  }
  const mainEntry = read('src/main.tsx');
  if (mainEntry && !/SystemUIProvider/.test(mainEntry)) {
    error('src/main.tsx must wrap the root app with SystemUIProvider from @swhi/system-ui');
  }
  report.components = [...used].sort();
  if (used.size === 0) error('no public system-ui component is rendered');
  if (!designOnly) {
    const tests = listFiles('tests').filter((file) => /\.test\.(ts|tsx|js|mjs)$/.test(file));
    if (tests.length === 0) error('tests/ has no *.test.ts(x) file');
  }
  summary.static = report;
  return report;
}

function runCommand(label, command, commandArgs, timeout = 240000) {
  const env = {
    PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
    HOME: execHome,
    TMPDIR: path.join(execHome, 'tmp'),
    LANG: process.env.LANG || 'C.UTF-8',
    NODE_ENV: 'production',
    CI: '1',
  };
  const started = Date.now();
  const result = spawnSync(command, commandArgs, {
    cwd: root,
    env,
    encoding: 'utf8',
    timeout,
    maxBuffer: 32 * 1024 * 1024,
  });
  const durationMs = Date.now() - started;
  const ok = result.status === 0 && !result.error;
  const logFile = path.join(logsDir, `${label}.log`);
  const text = `$ ${command} ${commandArgs.join(' ')}\nexit=${result.status} signal=${result.signal ?? ''} error=${result.error?.message ?? ''}\n\n${result.stdout || ''}\n${result.stderr || ''}`;
  writeFileSync(logFile, text, 'utf8');
  if (!ok) {
    const combined = `${result.stdout || ''}\n${result.stderr || ''}`.trim();
    console.log(`--- ${label} failed (exit ${result.status}) ---`);
    console.log(lastLines(combined, 25));
  }
  summary[label] = { ok, exitCode: result.status, durationMs, log: path.relative(root, logFile) };
  if (!ok) fail(label, `command failed with exit ${result.status}${result.error ? ` (${result.error.message})` : ''}`);
  return ok;
}

const startedAt = new Date().toISOString();
validateAcceptance();
if (!acceptanceOnly) {
  validateStatic(designOnly, staticOnly);
}
if (staticOnly) {
  if (isFile('node_modules/.bin/tsc')) runCommand('typecheck', './node_modules/.bin/tsc', ['--noEmit'], 180000);
}
if (!acceptanceOnly && !designOnly && !staticOnly) {
  if (isFile('node_modules/.bin/tsc')) runCommand('typecheck', './node_modules/.bin/tsc', ['--noEmit'], 180000);
  else fail('typecheck', 'node_modules/.bin/tsc is missing');
  if (isFile('node_modules/.bin/vitest')) {
    runCommand('tests', './node_modules/.bin/vitest', ['run'], 180000);
  } else {
    summary.tests = { ok: true, skipped: true, reason: 'vitest is executed by the trusted host verifier outside Landlock' };
  }
  if (!quick) {
    if (isFile('node_modules/.bin/vite')) runCommand('build', './node_modules/.bin/vite', ['build', '--logLevel', 'warn'], 240000);
    else fail('build', 'node_modules/.bin/vite is missing');
  }
}

const ok = issues.length === 0;
summary.ok = ok;
summary.mode = acceptanceOnly ? 'acceptance' : designOnly ? 'design' : staticOnly ? 'static' : quick ? 'quick' : 'full';
summary.issues = issues;
summary.startedAt = startedAt;
summary.finishedAt = new Date().toISOString();
console.log('=== VERIFY SUMMARY ===');
console.log(JSON.stringify(summary, null, 2));
process.exit(ok ? 0 : 1);
