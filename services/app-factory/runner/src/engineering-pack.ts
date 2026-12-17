import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { RunnerJobSpec } from './types.js';

interface ExportEntry {
  name: string;
  module: string;
}

function parseExports(indexSource: string): ExportEntry[] {
  const entries: ExportEntry[] = [];
  for (const block of indexSource.matchAll(/export\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)) {
    const modulePath = block[2]!;
    for (const raw of block[1]!.split(',')) {
      const specifier = raw.trim();
      if (!specifier || specifier.startsWith('type ')) continue;
      const match = specifier.match(/^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/);
      if (!match) continue;
      entries.push({ name: match[2] ?? match[1]!, module: modulePath });
    }
  }
  return entries;
}

function groupFor(modulePath: string): string {
  if (modulePath.startsWith('./ui/')) return '基础控件（ui/*）';
  if (modulePath.startsWith('./patterns/')) return '页面范式（patterns/*）';
  if (modulePath.startsWith('./app/')) return '应用骨架（app/*）';
  if (modulePath.startsWith('./primitives/')) return '桌面基础件（primitives/*）';
  if (modulePath.startsWith('./windows/')) return '窗口（windows/*）';
  if (modulePath.startsWith('./components/')) return '平台组件（components/*）';
  if (modulePath.startsWith('./lib/')) return '工具（lib/*）';
  if (modulePath.startsWith('./magicui/')) return '视觉增强（magicui/*）';
  return '其他';
}

const RECIPES = `
## 高频用法（按需查看 vendor 源文件确认完整 props）

\`\`\`tsx
import {
  Button, Input, Label, Textarea, Checkbox, Switch,
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
  Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter,
  Tabs, TabsList, TabsTrigger, TabsContent,
  Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
  AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction,
  Table, TableHeader, TableBody, TableRow, TableHead, TableCell,
  EmptyState, EmptyHeader, EmptyTitle, EmptyDescription, EmptyContent,
  Badge, ToneBadge, Progress, Separator, ScrollArea, Alert, AlertTitle, AlertDescription,
  Field, FieldLabel, FieldDescription, FieldError, FieldGroup,
  AppPage, PageHeader, PageToolbar, ContentSurface, SearchInput, IconButton, SplitButton,
  SegmentedControl, AppLayout, AppToolbar, StudioLayout, StatePanel, notify,
} from '@swhi/system-ui';
\`\`\`

- 表单：\`Field\` + \`FieldLabel\` + \`Input\`/\`Textarea\`/\`Select\`；错误用 \`FieldError\`，不要手写原生 \`<input>\`/\`<select>\`/\`<textarea>\`。
- 列表与滚动：\`Card\` 或 \`Item\`；长列表或局部滚动区用 \`ScrollArea\`；空态用 \`EmptyState\` 或 \`StatePanel\`；语义状态用 \`ToneBadge\`（neutral/success/warning/danger/info/brand）；进度用 \`Progress\`。
- 数据表：使用 \`Table\` + \`TableHeader\`/\`TableBody\`/\`TableRow\`/\`TableHead\`/\`TableCell\`，不要手写原生 \`<table>\`。
- 模式切换与反馈：\`Tabs\`（必须配 \`TabsContent\`）或 \`SegmentedControl\`；搜索一律用 \`SearchInput\`（禁止使用桌面壳专属 \`GlassSearchField\` 或已移除的旧名 \`SearchField\`）；破坏性/二次确认必须用 \`AlertDialog\`（支持 \`AlertDialogAction variant="destructive"\`）；表单弹窗用 \`Dialog\`；轻量提示用 \`notify.success/info/error\`（不要引入 \`sonner\`）。
- 页面骨架与控件高度：业务工作区统一使用 \`AppPage\` + \`PageHeader\` + \`PageToolbar\` + \`ContentSurface\`；工具栏控件高度由 \`ControlSizeContext\` 统一驱动，禁止在 \`Button\`/\`IconButton\`/\`Input\`/\`SearchInput\`/\`SelectTrigger\`/\`SelectControl\`/\`SegmentedControl\`/\`TabsList\`/\`DatePicker\`/\`SplitButton\` 上手写 \`h-6..12\`/\`h-[Npx]\`/\`size-7..10\`，禁止在 \`AppPage\`/\`WorkspaceTransition\` 或 \`body\` 上覆盖画布背景色。
- 画布/编辑器优先用 \`StudioLayout\` + \`Navigator\` + \`Inspector\` + \`ActionBar\`。
- 颜色与排印：严禁硬编码 hex/rgb/hsl 或 Tailwind 原始色板类（如 \`bg-blue-500\`、\`text-gray-500\`、\`bg-white\`），必须使用语义 token 与语义字阶（\`text-page-title\`、\`text-section-title\`、\`text-body\`、\`text-control\`、\`text-supporting\`、\`text-metric\`）。
- 所有交互控件必须有可访问名称；仅图标按钮用 \`aria-label\`。稳定测试点用 \`data-testid\`。

## 读取源码的规则

只读你实际要用的那一个模块文件（例如 \`vendor/@swhi/system-ui/src/ui/select.tsx\`），
不要遍历整个 \`vendor/\` 或 \`node_modules/\`。公共 barrel 是唯一导入入口。
`;

export async function writeComponentIndex(workspace: string): Promise<void> {
  const indexPath = path.join(workspace, 'vendor/@swhi/system-ui/src/index.ts');
  const source = await readFile(indexPath, 'utf8').catch(() => '');
  if (!source) return;
  const entries = parseExports(source);
  const groups = new Map<string, Map<string, Set<string>>>();
  for (const entry of entries) {
    const group = groupFor(entry.module);
    if (!groups.has(group)) groups.set(group, new Map());
    const modules = groups.get(group)!;
    if (!modules.has(entry.module)) modules.set(entry.module, new Set());
    modules.get(entry.module)!.add(entry.name);
  }
  const lines = [
    '# Public component index (generated from vendor/@swhi/system-ui/src/index.ts)',
    '',
    'Import every symbol from the public barrel `@swhi/system-ui`. This index lists',
    'the exported symbols and their source module; open only the module you need for',
    'exact props. Never import from `@swhi/system-ui/ui/...` or any internal path.',
    '',
  ];
  const order = [
    '基础控件（ui/*）',
    '页面范式（patterns/*）',
    '应用骨架（app/*）',
    '桌面基础件（primitives/*）',
    '窗口（windows/*）',
    '平台组件（components/*）',
    '工具（lib/*）',
    '视觉增强（magicui/*）',
    '其他',
  ];
  for (const group of order) {
    const modules = groups.get(group);
    if (!modules) continue;
    lines.push(`## ${group}`, '');
    for (const [modulePath, names] of modules) {
      lines.push(`- ${[...names].sort().join(', ')} — \`${modulePath}\``);
    }
    lines.push('');
  }
  lines.push(RECIPES.trim(), '');
  await mkdir(path.join(workspace, '.factory'), { recursive: true });
  await writeFile(path.join(workspace, '.factory/component-index.md'), lines.join('\n'), 'utf8');
}

export async function writeAcceptanceExample(
  workspace: string,
  spec: RunnerJobSpec
): Promise<void> {
  const criteria = {
    schemaVersion: 2,
    jobId: spec.jobId,
    requirementSha256: spec.requirementSha256,
    criteria: [
      {
        id: 'EX-01',
        statement: 'Creating a record shows the entered value in the list',
        requirementRefs: ['REQ-01'],
        severity: 'blocker',
        verification: {
          kind: 'browser',
          steps: [
            { action: 'fill', target: { by: 'testId', value: 'record-name' }, value: '示例记录' },
            { action: 'click', target: { by: 'role', role: 'button', name: '添加' } },
            { action: 'expectText', target: { by: 'testId', value: 'record-list' }, value: '示例记录', match: 'contains' },
          ],
        },
      },
      {
        id: 'EX-02',
        statement: 'Toggling status changes the visible state and count',
        requirementRefs: ['REQ-02'],
        severity: 'major',
        verification: {
          kind: 'browser',
          steps: [
            { action: 'check', target: { by: 'role', role: 'checkbox', name: '完成 示例记录' }, checked: true },
            { action: 'expectCount', target: { by: 'testId', value: 'completed-record' }, value: 1 },
          ],
        },
      },
      {
        id: 'EX-03',
        statement: 'Records persist after a reload and can be removed',
        requirementRefs: ['REQ-03'],
        severity: 'blocker',
        verification: {
          kind: 'browser',
          steps: [
            { action: 'reload' },
            { action: 'expectText', target: { by: 'testId', value: 'record-list' }, value: '示例记录', match: 'contains' },
            { action: 'click', target: { by: 'role', role: 'button', name: '删除 示例记录' } },
            { action: 'expectHidden', target: { by: 'text', value: '示例记录' } },
          ],
        },
      },
    ],
  };
  await writeFile(
    path.join(workspace, '.factory/acceptance-example.json'),
    `${JSON.stringify(criteria, null, 2)}\n`,
    'utf8'
  );
}

export async function writeEngineeringPack(
  workspace: string,
  spec: RunnerJobSpec
): Promise<void> {
  await writeComponentIndex(workspace);
  await writeAcceptanceExample(workspace, spec);
}
