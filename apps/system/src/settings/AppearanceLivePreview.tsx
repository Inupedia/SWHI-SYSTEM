import React, { useState } from 'react';
import type { FestiveId, UserPreferences } from '@swhi/system-contracts';
import {
  CONTROL_DENSITY_OPTIONS,
  SURFACE_MATERIAL_OPTIONS,
  defaultThemeRegistry,
  getFestiveOverlayById,
} from '@swhi/system-theme';
import {
  Button,
  Input,
  SegmentedControl,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ThemeAtmosphereLayer,
  ThemeFrameEffect,
  getWallpaperById,
  getWallpaperPreviewBackground,
  getWallpaperTopTone,
} from '@swhi/system-ui';
import { FileText, FolderKanban, Layers, Plus, Search, ShieldAlert } from '@swhi/system-ui/icons';
import { EngineeringAlert, GisLegend, ProjectPhase, ProjectStatus, TaskProgress } from '@swhi/system-ui/patterns/domain';

export interface AppearanceLivePreviewProps {
  prefs: UserPreferences;
  resolvedTheme: 'light' | 'dark';
  festiveId?: FestiveId | null;
}

type PreviewScene = 'desktop' | 'files' | 'business';

/**
 * Live preview built from real system-ui controls.
 * Desktop shows shell chrome, real WebP wallpaper, and active festive overlay.
 * Files and business scenes stay on solid surfaces so glass remains a shell material.
 */
export const AppearanceLivePreview: React.FC<AppearanceLivePreviewProps> = ({
  prefs,
  resolvedTheme,
  festiveId = null,
}) => {
  const [scene, setScene] = useState<PreviewScene>('desktop');
  const wallpaper = getWallpaperById(prefs.wallpaperId);
  const themePkg = defaultThemeRegistry.get(prefs.themeId);
  const effectiveMaterialId = prefs.accessibility.reduceTransparency ? 'solid' : prefs.material;
  const materialOption =
    SURFACE_MATERIAL_OPTIONS.find((item) => item.id === effectiveMaterialId) ??
    SURFACE_MATERIAL_OPTIONS[0]!;
  const densityOption =
    CONTROL_DENSITY_OPTIONS.find((item) => item.id === prefs.density) ??
    CONTROL_DENSITY_OPTIONS[1]!;
  const festive = getFestiveOverlayById(festiveId);
  const sceneLabel = scene === 'desktop' ? '桌面' : scene === 'files' ? '文件' : '业务';

  return (
    <div data-testid="appearance-live-preview" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl<PreviewScene>
          ariaLabel="预览场景"
          value={scene}
          onValueChange={setScene}
          options={[
            { value: 'desktop', label: '桌面', testId: 'appearance-scene-desktop' },
            { value: 'files', label: '文件', testId: 'appearance-scene-files' },
            { value: 'business', label: '业务', testId: 'appearance-scene-business' },
          ]}
        />
        <p className="tabular text-caption text-muted-foreground">
          {themePkg.manifest.name} · {resolvedTheme === 'dark' ? '深色' : '浅色'} · {densityOption.name} ·{' '}
          {materialOption.name}
          {festive ? ` · ${festive.shortName}` : ''}
          {prefs.accessibility.highContrast ? ' · 高对比度' : ''} · {sceneLabel}
        </p>
      </div>

      {scene === 'desktop' ? (
        <DesktopScene
          wallpaper={wallpaper}
          resolvedTheme={resolvedTheme}
          themeId={prefs.themeId}
          festiveId={festiveId}
          reduceMotion={prefs.accessibility.reduceMotion}
          highContrast={prefs.accessibility.highContrast}
        />
      ) : scene === 'files' ? (
        <FilesScene wallpaperName={wallpaper.name} />
      ) : (
        <BusinessScene />
      )}
    </div>
  );
};

function DesktopScene({
  wallpaper,
  resolvedTheme,
  themeId,
  festiveId,
  reduceMotion,
  highContrast,
}: {
  wallpaper: ReturnType<typeof getWallpaperById>;
  resolvedTheme: 'light' | 'dark';
  themeId: string;
  festiveId: FestiveId | null;
  reduceMotion: boolean;
  highContrast: boolean;
}) {
  const menubarTone = getWallpaperTopTone(wallpaper, resolvedTheme);
  const festive = getFestiveOverlayById(festiveId);
  return (
    <div className="relative overflow-hidden rounded-2xl border border-border">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={getWallpaperPreviewBackground(wallpaper, resolvedTheme)}
      />
      {festive && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{ background: festive.backdropTint[resolvedTheme] }}
        />
      )}
      <ThemeAtmosphereLayer
        themeId={themeId}
        festiveId={festiveId}
        reduceMotion={reduceMotion}
        highContrast={highContrast}
        compact
      />
      <div className="relative z-10 flex min-h-[220px] flex-col gap-3 p-3 @[38rem]/settings:p-4">
        <div
          data-menubar-tone={menubarTone}
          className="swhi-menubar-glass flex h-7 items-center justify-between rounded-lg px-2.5 text-caption"
        >
          <span className="font-semibold">InupediaOS</span>
          <span className="tabular font-medium">09:41</span>
        </div>
        <div
          className="swhi-window-glass relative flex-1 rounded-[var(--swhi-radius-window,16px)] border text-foreground shadow-modal"
          style={{ borderColor: 'var(--swhi-glass-outline)' }}
        >
          <div className="overflow-hidden rounded-[inherit]">
            <div
              data-slot="window-titlebar"
              className="swhi-titlebar-glass flex h-8 items-center gap-1.5 border-b border-border/80 px-3"
            >
              <span className="size-2.5 rounded-full" style={{ background: 'var(--swhi-traffic-red)' }} />
              <span className="size-2.5 rounded-full" style={{ background: 'var(--swhi-traffic-yellow)' }} />
              <span className="size-2.5 rounded-full" style={{ background: 'var(--swhi-traffic-green)' }} />
              <span data-slot="window-title" className="ml-2 text-caption font-medium">
                生产项目管理
              </span>
            </div>
            <div className="swhi-window-body px-4 py-5">
              <p className="text-section-title font-semibold text-foreground">项目工作台</p>
              <p className="mt-1 text-caption text-muted-foreground">{wallpaper.name}</p>
            </div>
          </div>
          <ThemeFrameEffect
            themeId={themeId}
            festiveId={festiveId}
            variant="preview"
            focused
            reduceMotion={reduceMotion}
            highContrast={highContrast}
          />
        </div>
        <div className="swhi-dock-glass relative mx-auto flex items-center gap-2 rounded-[var(--swhi-radius-dock,22px)] px-3 py-2">
          <ThemeFrameEffect
            themeId={themeId}
            festiveId={festiveId}
            variant="dock"
            focused
            reduceMotion={reduceMotion}
            highContrast={highContrast}
          />
          <DockGlyph icon={<FolderKanban size={16} />} label="项目" />
          <DockGlyph icon={<Layers size={16} />} label="文件" />
          <DockGlyph icon={<ShieldAlert size={16} />} label="监测" />
        </div>
      </div>
    </div>
  );
}

function DockGlyph({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <span className="flex size-9 items-center justify-center rounded-xl bg-card text-foreground shadow-soft" title={label}>
      {icon}
      <span className="sr-only">{label}</span>
    </span>
  );
}

function FilesScene({ wallpaperName }: { wallpaperName: string }) {
  const files = [
    { name: '可研报告.pdf', meta: 'PDF · 2.4 MB', selected: true },
    { name: '地形图.dxf', meta: 'CAD · 18 MB', selected: false },
    { name: '测站照片', meta: '文件夹 · 36 项', selected: false },
  ];
  return (
    <div className="grid overflow-hidden rounded-2xl border border-border bg-card @[38rem]/settings:grid-cols-[148px_minmax(0,1fr)_168px]">
      <div className="hidden flex-col gap-1 border-r border-sidebar-border bg-sidebar p-2.5 text-sidebar-foreground @[38rem]/settings:flex">
        <div
          data-slot="app-shell-nav-item"
          data-active="true"
          className="rounded-lg bg-sidebar-accent px-2.5 py-1.5 text-caption font-semibold text-sidebar-accent-foreground"
        >
          项目资料
        </div>
        <div className="px-2.5 py-1.5 text-caption text-sidebar-foreground/80">企业 NAS</div>
        <div className="mt-auto truncate px-1 text-caption text-muted-foreground">{wallpaperName}</div>
      </div>
      <div className="bg-background p-3">
        <div className="mb-3 flex items-center gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md border border-input bg-card px-2.5 text-caption text-muted-foreground">
            <Search size={13} aria-hidden="true" />
            <span className="truncate py-1.5">搜索当前目录</span>
          </div>
        </div>
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {files.map((file) => (
            <li
              key={file.name}
              className={`flex items-center justify-between gap-3 px-3 py-2 ${
                file.selected ? 'bg-accent text-accent-foreground' : 'text-foreground'
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                <FileText size={14} aria-hidden="true" />
                <span className="truncate text-control">{file.name}</span>
              </span>
              <span
                className={`shrink-0 text-caption ${file.selected ? 'text-accent-foreground' : 'text-muted-foreground'}`}
              >
                {file.meta}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <aside className="border-t border-border bg-surface-secondary p-3 @[38rem]/settings:border-t-0 @[38rem]/settings:border-l">
        <p className="text-caption font-medium text-muted-foreground">预览</p>
        <p className="mt-2 truncate text-control font-medium text-foreground">可研报告.pdf</p>
        <p className="mt-1 text-caption text-muted-foreground">只读 · 已同步</p>
      </aside>
    </div>
  );
}

function BusinessScene() {
  return (
    <div
      data-slot="card"
      className="space-y-3 rounded-2xl border border-border bg-background p-3 @[38rem]/settings:p-4"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="min-w-[180px] flex-1 space-y-1">
          <span className="text-caption text-muted-foreground">项目名称</span>
          <Input size="sm" readOnly tabIndex={-1} value="骨干水库汛期巡检" />
        </label>
        <Button type="button" size="sm" tabIndex={-1}>
          <Plus size={14} aria-hidden="true" />
          新建项目
        </Button>
      </div>
      <Table containerProps={null}>
        <TableHeader>
          <TableRow>
            <TableHead>项目</TableHead>
            <TableHead>阶段</TableHead>
            <TableHead>状态</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>骨干水库汛期巡检</TableCell>
            <TableCell><ProjectPhase name="校审" current /></TableCell>
            <TableCell><ProjectStatus value="进行中" /></TableCell>
          </TableRow>
          <TableRow>
            <TableCell>东干渠加固</TableCell>
            <TableCell><ProjectPhase name="施工" /></TableCell>
            <TableCell><ProjectStatus value="待审批" /></TableCell>
          </TableRow>
          <TableRow>
            <TableCell>下游堤防</TableCell>
            <TableCell><ProjectPhase name="应急" /></TableCell>
            <TableCell><ProjectStatus value="拒绝发布" /></TableCell>
          </TableRow>
        </TableBody>
      </Table>
      <TaskProgress value={64} />
      <EngineeringAlert level="emergency">下游堤防监测值超过险情线，现场以归口数据为准。</EngineeringAlert>
      <GisLegend
        items={[
          { id: 'water', label: '工程范围', swatch: 'water' },
          { id: 'warning', label: '预警', swatch: 'warning' },
          { id: 'emergency', label: '险情', swatch: 'emergency' },
        ]}
      />
    </div>
  );
}
