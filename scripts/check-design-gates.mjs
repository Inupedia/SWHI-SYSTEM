#!/usr/bin/env node
/**
 * Static design-system gates for the platform refinement.
 * These checks fail closed when a required shell, token, or page contract disappears.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

const failures = [];

function requireIncludes(relativePath, needles) {
  const source = read(relativePath);
  for (const needle of needles) {
    if (!source.includes(needle)) {
      failures.push(`${relativePath} is missing ${JSON.stringify(needle)}`);
    }
  }
  return source;
}

const theme = requireIncludes('packages/system-ui/src/styles/theme.css', [
  '--domain-warning: var(--swhi-color-domain-flood-warning',
  '--domain-emergency: var(--swhi-color-domain-flood-emergency',
  '--color-domain-warning: var(--domain-warning)',
  '--text-display:',
  '--text-caption:',
]);
if (/--domain-warning:\s*var\(--primary/.test(theme) || /--domain-emergency:\s*var\(--accent/.test(theme)) {
  failures.push('domain warning colors must not alias accent or primary');
}

requireIncludes('packages/system-ui/src/patterns/domain.tsx', [
  'export function ProjectStatus',
  'export function ProjectPhase',
  'export function TaskProgress',
  'export function ApprovalTimeline',
  'export function EngineeringAlert',
  'export function GisLegend',
  'export function ObjectStatus',
  'bg-domain-emergency',
]);

const tables = requireIncludes('packages/system-ui/src/patterns/workspace.tsx', [
  'export function FilterPanel',
  'export { RecordTable as DataTable }',
  'export function onTableViewportKeyDown',
]);
if (tables.split('onTableViewportKeyDown(').length - 1 < 2) {
  failures.push('table keyboard scrolling must cover RecordTable and TableViewport');
}
const team = requireIncludes('apps/production-management/src/features/Team.tsx', ['<TableViewport']);
if (team.includes('<ScrollArea')) failures.push('team member list must use TableViewport');
requireIncludes('packages/system-ui/src/patterns/selection-list.tsx', ['onKeyDown: onTableViewportKeyDown']);
for (const page of [
  'apps/production-management/src/features/Workbench.tsx',
  'apps/production-management/src/features/Spatial.tsx',
  'apps/production-management/src/features/applications/ApplicationsIndex.tsx',
  'apps/production-management/src/features/Hours.tsx',
  'apps/production-management/src/features/Projects.tsx',
  'apps/production-management/src/features/TaskExecution.tsx',
  'apps/production-management/src/features/StandardForms.tsx',
  'apps/production-management/src/features/TaskDispatch.tsx',
]) {
  requireIncludes(page, ['onKeyDown: onTableViewportKeyDown']);
}
requireIncludes('apps/production-management/src/features/planning/WbsTree.tsx', [
  'onKeyDown: onTableViewportKeyDown',
  "'aria-label': 'WBS 目录滚动区域'",
]);
requireIncludes('apps/production-management/src/features/TaskExecution.tsx', [
  "task.state === '已完成' ? 'bg-success/70' : task.state.includes('修改') ? 'bg-warning/70' : 'bg-info/70'",
  "'aria-label': '任务甘特'",
]);
requireIncludes('apps/production-management/src/features/StandardForms.tsx', [
  '"aria-label": "标准表单目录"',
]);
requireIncludes('apps/production-management/src/features/TaskDispatch.tsx', [
  "'aria-label': '专业任务树滚动区域'",
]);
requireIncludes('apps/production-management/src/features/Hours.tsx', [
  "'aria-label': '工时批次详情'",
]);
const rawType = /\btext-(xs|sm|base)\b|text-\[10px\]/;
for (const overlay of [
  'apps/system/src/launchpad/LaunchpadOverlay.tsx',
  'apps/system/src/spotlight/SpotlightOverlay.tsx',
]) {
  if (rawType.test(read(overlay))) {
    failures.push(`${overlay} must use semantic typography tokens`);
  }
}
const rawStatus = /\btext-(xs|sm|base)\b|text-\[1[01]px\]|text-(rose|amber|emerald|sky|red)-|bg-(rose|amber|red)-/;
for (const surface of [
  'apps/system/src/widgets/WidgetRenderers.tsx',
  'apps/system/src/widgets/ProviderBackedWidgetView.tsx',
  'apps/system/src/widgets/WidgetGalleryDrawer.tsx',
  'packages/system-ui/src/app/layout/ActionBar.tsx',
  'apps/system/src/desktop/DesktopShell.tsx',
]) {
  if (rawStatus.test(read(surface))) {
    failures.push(`${surface} must use semantic type and status colors`);
  }
}
requireIncludes('apps/system/src/widgets/WidgetRenderers.tsx', [
  'text-success',
  'text-warning',
  'text-danger',
  'bg-danger-soft',
  'bg-primary',
]);
requireIncludes('packages/system-ui/src/app/layout/ActionBar.tsx', ['bg-warning-soft', 'text-warning']);
for (const fileSurface of [
  'apps/files/src/features/preview/PdfDocumentViewer.tsx',
  'apps/files/src/features/preview/CadViewer.tsx',
  'apps/files/src/features/preview/BimViewer.tsx',
  'apps/files/src/features/preview/WorksheetViewer.tsx',
  'apps/files/src/features/preview/ImageViewer.tsx',
  'apps/files/src/features/transfers/TransferDialog.tsx',
  'apps/files/src/features/mounts/NasConnectDialog.tsx',
  'apps/files/src/components/FileSharingDialog.tsx',
]) {
  if (/\btext-sm\b/.test(read(fileSurface))) {
    failures.push(`${fileSurface} must use semantic typography`);
  }
}
requireIncludes('apps/files/src/features/preview/DocumentViewer.tsx', ['text-body']);
for (const fileControl of [
  'apps/files/src/components/FileSharingDialog.tsx',
  'apps/files/src/features/file-operations/DestinationDialog.tsx',
  'apps/files/src/features/file-operations/BatchRenameDialog.tsx',
  'apps/files/src/features/local-files/LocalLocationsView.tsx',
  'apps/files/src/features/search/FileSearchDialog.tsx',
  'apps/files/src/features/preview/WorksheetViewer.tsx',
]) {
  const source = requireIncludes(fileControl, ['<SelectControl']);
  if (source.includes('<select')) failures.push(`${fileControl} must use SelectControl`);
}
const search = requireIncludes('apps/files/src/features/search/FileSearchDialog.tsx', ['<DatePicker']);
if (search.includes('type="date"')) failures.push('file search dates must use DatePicker');
const cad = requireIncludes('apps/files/src/features/preview/CadViewer.tsx', ['<Checkbox']);
if (cad.includes('type="checkbox"')) failures.push('CAD layers must use Checkbox');
requireIncludes('packages/system-ui/src/index.ts', ['RadioGroup']);
const nas = requireIncludes('apps/files/src/features/mounts/NasConnectDialog.tsx', ['<RadioGroup']);
if (nas.includes('type="radio"')) failures.push('NAS credentials must use RadioGroup');
requireIncludes('apps/production-management/src/features/ComponentShowcase.tsx', [
  '<RadioGroup',
  '<Status value="拒绝发布" />',
  '<Status value="在任" />',
]);
requireIncludes('apps/files/src/features/inspector/FileInspector.tsx', [
  '访问权限',
  "tone={node.capabilities.includes('rename') ? 'success' : 'warning'}",
  '<SelectControl',
]);
const fixedType = /text-\[[0-9.]+px\]/;
for (const chrome of [
  'packages/system-ui/src/app/layout/AppLayout.tsx',
  'packages/system-ui/src/app/layout/StudioLayout.tsx',
  'packages/system-ui/src/app/inspector/Inspector.tsx',
  'packages/system-ui/src/app/navigator/Navigator.tsx',
  'packages/system-ui/src/app/quick-look/QuickLook.tsx',
  'packages/system-ui/src/patterns/patterns.tsx',
  'packages/system-ui/src/primitives/SegmentedControl.tsx',
  'apps/production-management/src/app/QuickNavigation.tsx',
]) {
  if (fixedType.test(read(chrome))) {
    failures.push(`${chrome} must use semantic type so font scale applies`);
  }
}
requireIncludes('packages/system-ui/src/app/layout/StatePanel.tsx', ['text-warning', 'text-control', 'text-caption']);
requireIncludes('packages/system-ui/src/patterns/patterns.tsx', [
  'export function statusTone',
  "'拒绝发布'",
  "'在任'",
  "'校审中'",
]);
requireIncludes('apps/system/src/settings/AppearanceLivePreview.tsx', [
  'ProjectStatus',
  'EngineeringAlert',
  'GisLegend',
  'TaskProgress',
]);
requireIncludes('apps/production-management/src/features/Projects.tsx', ['<TaskProgress']);
requireIncludes('apps/production-management/src/features/ProjectSpace.tsx', ['<TaskProgress']);
requireIncludes('apps/production-management/src/features/commercial-outsourcing/OutsourcingDetailPanel.tsx', ['<TaskProgress']);
requireIncludes('apps/production-management/src/features/planning/PlanWorkflowPanel.tsx', ['<TaskProgress']);
requireIncludes('apps/production-management/src/features/planning/WbsTree.tsx', ["progress >= 100 ? 'bg-success' : 'bg-info'"]);
requireIncludes('packages/system-ui/src/styles/theme.css', [
  'html[data-reduce-motion="true"] *',
  '.swhi-reduce-motion *',
]);
requireIncludes('packages/system-ui/src/ui/input.tsx', ['max-sm:text-section-title']);
requireIncludes('packages/system-ui/src/ui/textarea.tsx', ['max-sm:text-section-title']);
if (/max-sm:text-base/.test(read('packages/system-ui/src/ui/input.tsx'))) {
  failures.push('inputs must keep a 16px semantic size on narrow screens');
}

requireIncludes('packages/system-ui/src/index.ts', ['WindowTitlebar', 'WindowControls', 'WindowResizeHandles']);
requireIncludes('packages/system-ui/src/windows/window-chrome.tsx', [
  'grid-cols-[auto_minmax(0,1fr)_auto]',
  'size-7',
]);
const dialog = requireIncludes('packages/system-ui/src/ui/dialog.tsx', ['z-[var(--z-dialog)]']);
const popover = requireIncludes('packages/system-ui/src/ui/popover.tsx', ['z-[var(--z-popover)]']);
if (/\bz-50\b/.test(dialog) || /\bz-50\b/.test(popover)) {
  failures.push('dialogs and popovers must stay above the dock');
}
requireIncludes('apps/system/src/windows/WindowLayer.tsx', [
  'paintZIndex={Math.min(480, 100 + zRank)}',
  'stableWindows.map',
]);
requireIncludes('packages/system-ui/src/styles/theme.css', ['--z-tooltip: 890;', '--z-popover: 880;', '--z-dialog: 860;', '--z-drag-overlay: 895;']);
requireIncludes('packages/system-ui/src/styles/desktop-glass.css', ['--z-mission-control: 605;', '--z-dock: 620;', '--z-switcher: 670;', '--z-lock: 900;']);
requireIncludes('DESIGN.md', ['`--z-dock` | `620`', '`--z-dialog` | `860`']);
requireIncludes('apps/system/src/settings/SettingsBody.tsx', [
  'useStackedSettingsNav', 'SETTINGS_STACKED_NAV_WIDTH', '@container/settings',
]);
requireIncludes('packages/system-ui/src/ui/tone-badge.tsx', ['data-slot="tone-badge"']);
requireIncludes('packages/system-ui/src/components/SettingsGroup.tsx', [
  '[&_[data-slot=tone-badge]]:shrink-0',
  '[&_[data-slot=tone-badge]]:whitespace-nowrap',
  'flex-wrap', 'max-w-full', '[overflow-wrap:anywhere]',
]);
walkNonTestSources(path.join(root, 'apps/system/src/settings'), (file, source) => {
  if (/(?:^|[\s"'`])(?:sm|md|lg|xl|2xl):(?:grid-cols-|col-span-)/m.test(source)) {
    failures.push(`${path.relative(root, file)} must size settings grids against their container`);
  }
});
const tooltip = requireIncludes('packages/system-ui/src/ui/tooltip.tsx', [
  'bg-popover',
  'text-popover-foreground',
  'text-caption',
  'z-[var(--z-tooltip)]',
]);
if (tooltip.includes('bg-primary')) failures.push('tooltip must use the popover surface, not the accent fill');
requireIncludes('packages/system-ui/src/styles/desktop-glass.css', [
  '.swhi-dock-glass',
  'html[data-material="frosted"]:not([data-reduce-transparency="true"]) .swhi-dock-glass',
  'html[data-material="solid"] .swhi-dock-glass',
  '.swhi-reduce-transparency .swhi-dock-glass',
]);
const dock = requireIncludes('apps/system/src/dock/Dock.tsx', [
  'swhi-dock-glass',
  'ContextMenuContent',
  'data-testid={`dock-suspend-${entry.app.manifest.id}`}',
]);
requireIncludes('apps/system/src/dock/DockTile.tsx', [
  'TooltipContent',
  '`${testId}-tooltip`',
]);
if (dock.includes('role="menu"')) {
  failures.push('dock context menu must use the shared ContextMenu');
}

const menuBar = requireIncludes('apps/system/src/menubar/MenuBar.tsx', [
  'data-testid="menubar-clock"',
  'data-testid="menubar-notifications"',
  'data-testid="menubar-ai-entry"',
  '未开放',
  'aria-expanded={activeOverlay === \'control-center\'}',
  'aria-controls="control-center-panel"',
  'aria-controls="notification-center-panel"',
  'aria-controls="intelligence-panel"',
  'max-w-[5.5rem] truncate',
  'sm:hidden">{clockTime}',
]);
if (menuBar.includes('>AI<')) failures.push('menubar AI entry must not present itself as an available product');

requireIncludes('apps/system/src/desktop/useShellPanelFocus.ts', ['export function useShellPanelFocus']);
requireIncludes('packages/system-ui/src/lib/focus-trap.ts', ['export function containTabKey']);
requireIncludes('apps/system/src/desktop/useModalFocusTrap.ts', ['export function useModalFocusTrap', 'containTabKey']);
requireIncludes('packages/system-ui/src/primitives/PreviewModal.tsx', ['containTabKey']);
requireIncludes('apps/files/src/components/QuickLookModal.tsx', ['<PreviewModal']);
requireIncludes('apps/system/src/launchpad/LaunchpadOverlay.tsx', ['useModalFocusTrap', 'id="launchpad-overlay"']);
requireIncludes('apps/system/src/spotlight/SpotlightOverlay.tsx', ['useModalFocusTrap']);
requireIncludes('apps/system/src/login/LockScreenOverlay.tsx', ['useModalFocusTrap', 'id="lock-screen"']);
requireIncludes('apps/system/src/desktop/DesktopShell.tsx', ['inert={locked || undefined}']);
requireIncludes('apps/system/src/dock/Dock.tsx', [
  'controls="launchpad-overlay"',
  'controls="spotlight-overlay"',
]);
for (const panel of [
  'apps/system/src/control-center/ControlCenterPanel.tsx',
  'apps/system/src/notifications/NotificationCenterPanel.tsx',
  'apps/system/src/intelligence/IntelligencePanel.tsx',
]) {
  requireIncludes(panel, ['useShellPanelFocus', 'aria-modal="false"', 'tabIndex={-1}']);
}
requireIncludes('apps/system/src/launchpad/launchpad-groups.ts', ['export function buildLaunchpadSections']);
requireIncludes('apps/system/src/spotlight/providers.ts', ['export function registerSpotlightProvider']);
requireIncludes('apps/files/src/App.tsx', [
  'aria-label="页面操作"',
  'aria-label="浏览工具"',
  '<FloatingActionBar',
  'ariaLabel="选中项操作"',
  'min-h-12 shrink-0',
  '<SideInspectorPanel',
  '<DropOverlay',
  '<StageTransition',
]);
requireIncludes('apps/files/src/components/QuickLookModal.tsx', ['min-h-14 shrink-0 flex-wrap']);
requireIncludes('docs/design/component-api.md', [
  'ProjectStatus', 'TaskProgress', 'ApprovalTimeline', 'EngineeringAlert', 'GisLegend', 'WindowTitlebar',
  'FilterPanel', 'DataTable', 'registerSpotlightProvider', 'ContextMenu', 'Tooltip', 'HoverCard', 'MiddleTruncate', 'containTabKey', 'isOverlayOpen', 'TableViewport',
]);
requireIncludes('DESIGN.md', ['text-display', 'text-caption']);

requireIncludes('apps/production-management/src/App.tsx', ['<SystemUIProvider']);
requireIncludes('apps/files/src/App.tsx', ['<AppShell']);
requireIncludes('apps/message/src/App.tsx', ['<AppShell']);
requireIncludes('apps/app-factory/src/App.tsx', ['<AppShell']);
requireIncludes('apps/dev-diagnostics/src/App.tsx', ['<AppShell', '<Breadcrumb', 'BreadcrumbPage']);
requireIncludes('apps/app-factory/src/components/StatusPill.tsx', ['ToneBadge']);
for (const authSurface of [
  'apps/system/src/login/LoginScreen.tsx',
  'apps/system/src/login/LockScreenOverlay.tsx',
]) {
  if (/\b(?:border|bg|text)-(?:red|amber)-\d{2,3}\b/.test(read(authSurface))) {
    failures.push(`${authSurface} must use semantic status tokens instead of raw red/amber palette classes`);
  }
}

const rawPalette = /\b(?:bg|text|border|fill)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/;
for (const fileColorSurface of [
  'apps/files/src/features/browser/FileGlyph.tsx',
  'apps/files/src/features/navigator/FilesSidebar.tsx',
  'apps/files/src/features/browser/NodesBrowser.tsx',
  'apps/files/src/features/file-operations/FileContextMenu.tsx',
  'packages/system-ui/src/magicui/dot-pattern.tsx',
]) {
  if (rawPalette.test(read(fileColorSurface))) {
    failures.push(`${fileColorSurface} must use semantic color tokens instead of raw Tailwind palette classes`);
  }
}
for (const scrollDialog of [
  'apps/files/src/components/FileSharingDialog.tsx',
  'apps/files/src/features/file-operations/BatchRenameDialog.tsx',
  'apps/files/src/features/file-operations/DestinationDialog.tsx',
  'apps/files/src/features/mounts/StorageLocationsDialog.tsx',
  'apps/files/src/features/transfers/TransferDialog.tsx',
]) {
  const source = requireIncludes(scrollDialog, ['<ScrollArea']);
  if (/\boverflow(?:-[xy])?-(?:auto|scroll)\b/.test(source)) {
    failures.push(`${scrollDialog} must use ScrollArea instead of raw overflow-auto`);
  }
}
for (const buttonSurface of [
  'apps/files/src/features/navigator/FilesBreadcrumb.tsx',
  'apps/files/src/features/inspector/FileInspector.tsx',
  'apps/files/src/features/preview/PdfDocumentViewer.tsx',
]) {
  const source = requireIncludes(buttonSurface, ['<Button']);
  if (source.includes('<button')) {
    failures.push(`${buttonSurface} must use shared Button instead of native <button>`);
  }
}
if (fs.existsSync(path.join(root, 'apps/production-management/DESIGN.md'))) {
  failures.push('apps/production-management/DESIGN.md is deprecated; use root DESIGN.md as the single source of truth');
}

requireIncludes('apps/system/src/menubar/MenuBar.tsx', ['DropdownMenu', 'DropdownMenuItem']);
if (read('apps/system/src/menubar/MenuBar.tsx').includes('role="menuitem"')) {
  failures.push('apps/system/src/menubar/MenuBar.tsx must use shared DropdownMenu instead of custom role="menuitem" buttons');
}
requireIncludes('apps/system/src/spotlight/SpotlightOverlay.tsx', ['<ScrollArea']);
requireIncludes('apps/system/src/launchpad/LaunchpadOverlay.tsx', ['data-testid="launchpad-pagination"']);
for (const overlayScroll of [
  'apps/system/src/launchpad/LaunchpadOverlay.tsx',
  'apps/system/src/spotlight/SpotlightOverlay.tsx',
]) {
  const source = read(overlayScroll);
  if (/\boverflow(?:-[xy])?-(?:auto|scroll)\b/.test(source)) {
    failures.push(`${overlayScroll} must not use raw overflow-y-auto`);
  }
}
for (const sharedButtonSurface of [
  'apps/system/src/notifications/NotificationCenterPanel.tsx',
  'apps/production-management/src/app/Shell.tsx',
]) {
  const source = requireIncludes(sharedButtonSurface, ['<Button']);
  if (source.includes('<button')) {
    failures.push(`${sharedButtonSurface} must use shared Button instead of native <button>`);
  }
}
if (read('apps/files/src/App.tsx').includes('@swhi/system-ui/sonner')) {
  failures.push('apps/files/src/App.tsx must use notify from @swhi/system-ui/lib/feedback instead of raw sonner');
}
requireIncludes('apps/production-management/src/app/Shell.tsx', ['<AppShell', 'AppShell']);
requireIncludes('apps/app-factory/src/App.tsx', ['<Breadcrumb', 'BreadcrumbPage']);
for (const confirmSurface of [
  'apps/app-factory/src/features/releases/ReleasesPanel.tsx',
  'apps/app-factory/src/features/conversation/JobTimeline.tsx',
]) {
  requireIncludes(confirmSurface, ['useConfirm']);
}
requireIncludes('packages/system-ui/src/index.ts', ['ToneBadge', 'notify', 'HoverCard', 'MiddleTruncate', 'isOverlayOpen', 'Empty']);
requireIncludes('services/app-factory/runner/src/validate.ts', [
  'SystemUIProvider',
  'Tailwind 原始色板类',
  'AnimatedDisclosure',
  'fixed inset-0',
]);
requireIncludes('services/app-factory/engineering/templates/app-template/.factory/verify.mjs', [
  'SystemUIProvider',
  'raw Tailwind palette colour class',
  'AnimatedDisclosure',
  'fixed inset-0',
]);

const appRoots = ['apps/system/src', 'apps/files/src', 'apps/message/src', 'apps/production-management/src', 'apps/app-factory/src', 'apps/dev-diagnostics/src'];
for (const shellCheckRoot of ['packages/system-ui/src', ...appRoots]) {
  walk(path.join(root, shellCheckRoot), (file, source) => {
    if (file.includes(`${path.sep}__tests__${path.sep}`) || /\.test\.[tj]sx?$/.test(file)) {
      return;
    }
    const rel = path.relative(root, file);
    if (/\bAuthStatusBadge\b|\bAppShellAuthBadge\b|\bauthBadge\b/.test(source)) {
      failures.push(`${rel} uses removed top-bar authBadge/AuthStatusBadge; keep user identity strictly in AppShellIdentityFooter`);
    }
    if (source.includes('SWHI 统一认证 ·')) {
      failures.push(`${rel} renders prohibited 'SWHI 统一认证 · ...' pill copy`);
    }
  });
}
for (const appRoot of appRoots) {
  walk(path.join(root, appRoot), (file, source) => {
    if (source.includes('dangerouslySetInnerHTML')) {
      failures.push(`${path.relative(root, file)} uses dangerouslySetInnerHTML`);
    }
  });
}

// UX 2.2 motion & control gates: the shell and shared primitives must animate explicit
// properties only, and single-choice switches must be a real SegmentedControl (radiogroup),
// never a Tabs list without tab panels.
for (const motionRoot of ['apps/system/src', 'packages/system-ui/src/ui', 'packages/system-ui/src/primitives', 'packages/system-ui/src/magicui']) {
  walk(path.join(root, motionRoot), (file, source) => {
    if (/\btransition-all\b/.test(source)) {
      failures.push(`${path.relative(root, file)} uses transition-all; list explicit transition properties`);
    }
  });
}
for (const tabsRoot of appRoots) {
  walk(path.join(root, tabsRoot), (file, source) => {
    if (source.includes('<TabsList') && !source.includes('<TabsContent') && !source.includes('ScrollableTabsContent')) {
      failures.push(`${path.relative(root, file)} uses TabsList without TabsContent; use SegmentedControl`);
    }
  });
}
// Primary results regions must tile their empty state across the whole region (`<Empty fill`),
// never a small card pinned to the top or bottom of an empty list.
for (const primaryEmpty of [
  'apps/production-management/src/features/Projects.tsx',
  'apps/production-management/src/features/TaskExecution.tsx',
  'apps/production-management/src/features/applications/ApplicationsIndex.tsx',
  'apps/production-management/src/features/Workbench.tsx',
  'apps/files/src/App.tsx',
  'apps/files/src/features/local-files/LocalLocationsView.tsx',
]) {
  if (!/<Empty\s+fill\b/.test(read(primaryEmpty))) {
    failures.push(`${primaryEmpty} must render its primary empty state with <Empty fill>`);
  }
}
requireIncludes('packages/system-ui/src/styles/theme.css', [
  '[data-slot="scroll-area-content"]:has(> [data-empty-fill])',
  '@utility touch-target',
  '.macos-header-glass[data-header-mode="floating"][data-scrolled="true"]',
]);
if (/\.macos-stage-surface\s*\{[^}]*color-mix\(/s.test(theme)) {
  failures.push('packages/system-ui/src/styles/theme.css must keep .macos-stage-surface strictly solid (no translucent glass on business content)');
}
requireIncludes('packages/system-ui/src/primitives/SegmentedControl.tsx', ['role="radiogroup"', 'border border-border/80']);
requireIncludes('packages/system-ui/src/styles/desktop-glass.css', [
  '[data-window-transition] .swhi-window-glass',
  '.swhi-window-body',
  '.swhi-glass-regular',
  '.swhi-glass-clear',
  '.swhi-menubar-glass[data-menubar-tone="dark"]',
  '.swhi-menubar-glass[data-menubar-tone="light"]',
  'html[data-high-contrast="true"] .swhi-menubar-glass',
  'box-shadow: var(--swhi-dock-shadow);',
]);
requireIncludes('apps/system/src/windows/WindowFrame.tsx', ['swhi-window-body']);
requireIncludes('apps/system/src/menubar/MenuBar.tsx', ['getWallpaperTopTone', 'data-menubar-tone']);
const launchpadOverlaySource = read('apps/system/src/launchpad/LaunchpadOverlay.tsx');
requireIncludes('apps/system/src/launchpad/LaunchpadOverlay.tsx', [
  'items-start',
  'justify-center',
  'content-start justify-items-center',
  'gridTemplateColumns',
  'computeLaunchpadGridMaxWidth',
]);
if (/ref=\{stageRef\}[\s\S]{0,220}\bitems-center\b/.test(launchpadOverlaySource)) {
  failures.push('apps/system/src/launchpad/LaunchpadOverlay.tsx stageRef must anchor Row-1 at top (items-start), not items-center');
}
if (/data-testid=\{`launchpad-page-[\s\S]{0,420}\bmy-auto\b/.test(launchpadOverlaySource)) {
  failures.push('apps/system/src/launchpad/LaunchpadOverlay.tsx launchpad-page wrapper must not use my-auto; keep Row-1 anchored beneath search bar');
}
requireIncludes('apps/system/src/control-center/ControlCenterPanel.tsx', ['swhi-glass-regular']);
requireIncludes('apps/system/src/spotlight/SpotlightOverlay.tsx', ['swhi-glass-clear']);
requireIncludes('apps/system/src/notifications/NotificationCenterPanel.tsx', ['swhi-glass-regular']);
if (/boxShadow:\s*['"]0 10px 30px/.test(read('apps/system/src/dock/Dock.tsx'))) {
  failures.push('apps/system/src/dock/Dock.tsx must not hardcode dark capsule boxShadow; consume --swhi-dock-shadow via .swhi-dock-glass');
}
requireIncludes('packages/system-ui/src/patterns/app-shell.tsx', ['data-scrolled=']);
requireIncludes('packages/system-theme/src/validation/validator.ts', [
  "'--swhi-shell-glass-regular': 'shell'", "'--swhi-shell-glass-clear': 'shell'",
  "'--swhi-shell-glass-frosted': 'shell'", "'--swhi-shell-dock-shadow': 'shell'",
  "'--swhi-radius-md': 'ui'", "'--swhi-control-height': 'ui'", "'--swhi-font-display': 'ui'", "'--swhi-motion-ease': 'ui'",
]);
requireIncludes('packages/system-ui/src/styles/theme-recipes.css', ['html[data-swhi-theme="panda"]', 'html[data-swhi-theme="shiba"]', 'html[data-swhi-theme="jiangtun"]', 'html[data-swhi-theme="cyber-cat"]', 'html[data-swhi-theme="koi"]']);

// Phase 4 hard SDK unification guardrails across all app source trees (excluding tests).
const pageSkeletonAppRoots = ['apps/files/src', 'apps/app-factory/src', 'apps/production-management/src', 'apps/dev-diagnostics/src'];
const businessAppRoots = [...pageSkeletonAppRoots, 'apps/message/src'];
const allUnifiedAppRoots = [...businessAppRoots, 'apps/system/src'];

const controlledUiTags = new Set([
  'Button', 'IconButton', 'Input', 'InputGroup', 'SearchInput',
  'SelectTrigger', 'SelectControl', 'SegmentedControl', 'TabsList', 'DatePicker', 'SplitButton',
]);
const buttonTitleCheckTags = new Set(['Button', 'IconButton', 'button']);
const rawControlTags = new Set(['select', 'input', 'button']);
const canvasWrapperTags = new Set(['WorkspaceTransition', 'AppPage']);
const manualControlHeightRe = /(?<![a-zA-Z0-9-])(?:h-(?:6|7|8|9|10|11|12|\[\d+px\])|size-(?:7|8|9|10))\b/;
const canvasBgOverrideRe = /(?<![a-zA-Z0-9-])bg-(?:card|white|canvas|background)\b/;

for (const tokenRoot of ['packages/system-ui/src', ...allUnifiedAppRoots]) {
  walkNonTestSources(path.join(root, tokenRoot), (file, source) => {
    const rel = path.relative(root, file);
    const cleaned = stripJsComments(source);
    if (!rel.startsWith(`packages${path.sep}system-ui${path.sep}src${path.sep}reui${path.sep}gantt${path.sep}`) && /\brounded-\[\d+px\]/.test(cleaned)) {
      failures.push(`${rel} uses hardcoded rounded-[Npx]; use concentric radius tokens (rounded-xs/sm/md/lg/xl or var(--swhi-radius-*))`);
    }
    if (/\bz-\[\d+\]/.test(cleaned)) {
      failures.push(`${rel} uses raw numeric z-[N]; use semantic z-[var(--z-*)] tokens`);
    }
  });
}

for (const appRoot of allUnifiedAppRoots) {
  const isSystemApp = appRoot === 'apps/system/src';
  walkNonTestSources(path.join(root, appRoot), (file, source) => {
    const rel = path.relative(root, file);
    const cleaned = stripJsComments(source);

    // 3. Ban deprecated SearchField everywhere & restrict GlassSearchField to apps/system/src only.
    if (/\bSearchField\b/.test(cleaned)) {
      failures.push(`${rel} references deprecated SearchField; use SearchInput (or GlassSearchField in apps/system/src)`);
    }
    if (!isSystemApp && /\bGlassSearchField\b/.test(cleaned)) {
      failures.push(`${rel} uses GlassSearchField outside apps/system/src; business apps must use SearchInput`);
    }

    const tags = file.endsWith('.tsx') ? findJsxOpeningTags(cleaned) : [];
    for (const tag of tags) {
      if (buttonTitleCheckTags.has(tag.name) && /\btitle\s*=/.test(tag.attrs)) {
        failures.push(`${rel}:${tag.line} uses native HTML title= on <${tag.name}>; use tooltip= or <Tooltip>`);
      }
    }

    if (isSystemApp) return;

    // 4. Ban deep @swhi/system-ui/patterns/* imports in business apps.
    if (/['"]@swhi\/system-ui\/patterns\/[^'"]+['"]/.test(cleaned)) {
      failures.push(`${rel} imports a deep @swhi/system-ui/patterns/* subpath; import from root @swhi/system-ui`);
    }

    // Scan JSX opening tags for rules 1, 2, and 5.
    if (file.endsWith('.tsx')) {
      for (const tag of tags) {
        // 1. Ban raw form controls in business apps.
        if (rawControlTags.has(tag.name)) {
          if (tag.name === 'select') {
            failures.push(`${rel}:${tag.line} uses raw <select>; use SelectControl or Select from @swhi/system-ui`);
          } else if (tag.name === 'input') {
            const isAllowedInput = /\btype\s*=\s*(?:["'](?:file|hidden)["']|\{\s*["'](?:file|hidden)["']\s*\})/.test(tag.attrs);
            if (!isAllowedInput) {
              failures.push(`${rel}:${tag.line} uses raw <input>; use Input or SearchInput from @swhi/system-ui (only type="file"|"hidden" permitted)`);
            }
          } else if (tag.name === 'button') {
            const isMarkedCustom = /\bdata-ui-surface\s*=\s*(?:["']custom-trigger["']|\{\s*["']custom-trigger["']\s*\})/.test(tag.attrs);
            if (!isMarkedCustom) {
              failures.push(`${rel}:${tag.line} uses raw <button>; use Button/IconButton from @swhi/system-ui or mark data-ui-surface="custom-trigger"`);
            }
          }
        }

        // 1b. Ban raw <details> and hand-rolled fixed inset-0 modal shells in business apps.
        if (tag.name === 'details') {
          failures.push(`${rel}:${tag.line} uses raw <details>; use AnimatedDisclosure or Collapsible from @swhi/system-ui`);
        }
        if (/\bfixed\s+inset-0\b/.test(tag.attrs)) {
          failures.push(`${rel}:${tag.line} uses hand-rolled fixed inset-0 overlay; use PreviewModal, Dialog, or DropOverlay from @swhi/system-ui`);
        }

        // 2. Ban manual height overrides on @swhi/system-ui controls.
        if (controlledUiTags.has(tag.name) && manualControlHeightRe.test(tag.attrs)) {
          failures.push(`${rel}:${tag.line} overrides <${tag.name}> height with manual h-6..12/h-[Npx]/size-7..10; use ControlSizeContext or size prop`);
        }

        // 5a. Ban page-level canvas background overrides on route/workspace wrappers.
        if (canvasWrapperTags.has(tag.name) && canvasBgOverrideRe.test(tag.attrs)) {
          failures.push(`${rel}:${tag.line} overrides <${tag.name}> canvas background (bg-card/bg-white/bg-canvas/bg-background); let AppShell/AppPage own the canvas surface`);
        }
      }
    }
  });
}

// 5b. Ban body { background... } overrides in business app index.css.
for (const cssRel of [
  'apps/files/src/index.css',
  'apps/message/src/index.css',
  'apps/app-factory/src/index.css',
  'apps/production-management/src/index.css',
  'apps/dev-diagnostics/src/index.css',
]) {
  const cssSource = read(cssRel).replace(/\/\*[\s\S]*?\*\//g, '');
  const bodyBlocks = cssSource.match(/(?:^|[},])\s*[^{}]*\bbody\b[^{]*\{[^}]*\}/gm) || [];
  for (const block of bodyBlocks) {
    if (/\bbackground(?:-color)?\s*:/i.test(block)) {
      failures.push(`${cssRel} overrides body background; inherit unified canvas tokens from @swhi/system-ui/theme.css`);
    }
  }
}

// 6. Enforce standard SDK page skeleton (<AppPage>, <PageHeader>, <PageToolbar>) across document/CRUD business apps.
for (const appRoot of pageSkeletonAppRoots) {
  let hasAppPage = false;
  let hasPageHeader = false;
  let hasPageToolbar = false;
  walkNonTestSources(path.join(root, appRoot), (file, source) => {
    if (!file.endsWith('.tsx')) return;
    const cleaned = stripJsComments(source);
    if (/<AppPage\b/.test(cleaned)) hasAppPage = true;
    if (/<PageHeader\b/.test(cleaned)) hasPageHeader = true;
    if (/<PageToolbar\b/.test(cleaned)) hasPageToolbar = true;
  });
  if (!hasAppPage) failures.push(`${appRoot} must mount route pages inside <AppPage>`);
  if (!hasPageHeader) failures.push(`${appRoot} must render page headings via <PageHeader>`);
  if (!hasPageToolbar) failures.push(`${appRoot} must render toolbar controls inside <PageToolbar>`);
}

if (failures.length > 0) {
  console.error('Design gates failed:');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log('Design gates passed (tokens, domain components, shell contracts, unified SDK guardrails, plain-text rendering).');

function stripJsComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

function isTestFile(fullPath, entryName) {
  if (/\.(?:test|spec)\.(?:ts|tsx)$/.test(entryName)) return true;
  return /(?:^|[\\/])__tests__(?:[\\/]|$)/.test(fullPath);
}

function walkNonTestSources(directory, visit) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '__tests__') continue;
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      walkNonTestSources(fullPath, visit);
      continue;
    }
    if (!entry.name.endsWith('.tsx') && !entry.name.endsWith('.ts')) continue;
    if (isTestFile(fullPath, entry.name)) continue;
    visit(fullPath, fs.readFileSync(fullPath, 'utf8'));
  }
}

function findJsxOpeningTags(source) {
  const tags = [];
  const len = source.length;
  let line = 1;
  let i = 0;

  while (i < len) {
    const ch = source[i];
    if (ch === '\n') {
      line += 1;
      i += 1;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      i += 1;
      while (i < len) {
        if (source[i] === '\\') {
          i += 2;
          continue;
        }
        if (source[i] === '\n') line += 1;
        if (source[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    if (ch === '<') {
      const prev = i > 0 ? source[i - 1] : '';
      // Avoid matching TypeScript generic arguments like Foo<Button> or comparisons a<b.
      const isGenericOrComparison = /[A-Za-z0-9_$)\]]/.test(prev);
      const match = !isGenericOrComparison
        ? source.slice(i + 1).match(/^([A-Za-z][A-Za-z0-9]*)(?=[\s/>])/)
        : null;
      if (match) {
        const name = match[1];
        const tagLine = line;
        const attrsStart = i + 1 + name.length;
        let j = attrsStart;
        let braceDepth = 0;
        let inQuote = null;
        let closed = false;
        while (j < len) {
          const c = source[j];
          if (inQuote) {
            if (c === '\\') {
              j += 2;
              continue;
            }
            if (c === inQuote) inQuote = null;
            j += 1;
            continue;
          }
          if (c === "'" || c === '"' || c === '`') {
            inQuote = c;
            j += 1;
            continue;
          }
          if (c === '{') {
            braceDepth += 1;
            j += 1;
            continue;
          }
          if (c === '}') {
            if (braceDepth > 0) braceDepth -= 1;
            j += 1;
            continue;
          }
          if (braceDepth === 0 && c === '>') {
            const rawAttrs = source.slice(attrsStart, j).replace(/\/$/, '');
            // Only keep attributes that do not themselves contain nested JSX tags,
            // while advancing `i` to `attrsStart` so nested JSX inside props (e.g. actions={<Button />}) is also scanned.
            const ownAttrs = stripNestedJsxProps(rawAttrs);
            tags.push({ name, attrs: ownAttrs, line: tagLine });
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
}

function stripNestedJsxProps(attrs) {
  // Replace `{ ... }` attribute values that contain JSX `<Tag` with `{}` so nested children
  // inside props like `actions={<Button className="bg-card" />}` are checked on the child, not the parent.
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
}

function walk(directory, visit) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath, visit);
      continue;
    }
    if (!entry.name.endsWith('.tsx') && !entry.name.endsWith('.ts')) continue;
    visit(fullPath, fs.readFileSync(fullPath, 'utf8'));
  }
}
