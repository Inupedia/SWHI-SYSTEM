import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  AppShell,
  AppShellNavGroup,
  AppShellNavItem,
  SystemUIProvider,
} from '@swhi/system-ui';
import {
  describeDraftOverwrite,
  shouldConfirmDraftOverwrite,
} from '../features/conversation/draft-overwrite';
import { CreationDetailSkeleton } from '../features/creations/CreationDetailSkeleton';
import { CreationsList } from '../features/creations/CreationsList';

function renderWithProvider(node: React.ReactElement): string {
  return renderToStaticMarkup(<SystemUIProvider>{node}</SystemUIProvider>);
}

describe('Stage 4: draft overwrite guard for featured scenarios and recreate', () => {
  it('only requires confirmation when existing draft is non-empty and differs from target', () => {
    const scenarioPrompt = '创建一个工程物资库存台账应用';
    expect(shouldConfirmDraftOverwrite('', scenarioPrompt)).toBe(false);
    expect(shouldConfirmDraftOverwrite('   \n\t  ', scenarioPrompt)).toBe(false);
    expect(shouldConfirmDraftOverwrite(`  ${scenarioPrompt}  `, scenarioPrompt)).toBe(false);
    expect(shouldConfirmDraftOverwrite('我写了一半的自定义需求', scenarioPrompt)).toBe(true);
  });

  it('produces source-specific AlertDialog copy for featured scenario vs recreate', () => {
    const scenarioCopy = describeDraftOverwrite({
      requirement: '创建一个计算器',
      source: 'scenario',
      label: '多功能科学计算器',
    });
    expect(scenarioCopy.title).toBe('覆盖当前正在编写的需求？');
    expect(scenarioCopy.description).toContain('「多功能科学计算器」');

    const recreateCopy = describeDraftOverwrite({
      requirement: '原需求',
      source: 'recreate',
    });
    expect(recreateCopy.title).toBe('覆盖当前正在编写的需求？');
    expect(recreateCopy.description).toContain('原任务需求');
  });
});

describe('Stage 4: sidebar count prop and detail loading skeleton', () => {
  it('renders AppShellNavItem count pill cleanly inside AppShell without legacy authBadge', () => {
    const htmlWithCount = renderWithProvider(
      <AppShell
        appTitle="应用工厂"
        appSubtitle="SWHI 原生应用工坊"
        appIcon={<span aria-hidden="true">F</span>}
        breadcrumb={<span>创建应用</span>}
        renderNavigation={(collapsed) => (
          <AppShellNavGroup label="工坊" first collapsed={collapsed}>
            <AppShellNavItem
              icon={<span aria-hidden="true">*</span>}
              label="我的应用"
              count={7}
              collapsed={collapsed}
              testId="factory-nav-apps"
            />
          </AppShellNavGroup>
        )}
      >
        <div>content</div>
      </AppShell>
    );

    expect(htmlWithCount).not.toContain('data-slot="auth-status-badge"');
    expect(htmlWithCount).not.toContain('SWHI 统一认证');
    expect(htmlWithCount).toContain('data-slot="app-shell-nav-count"');
    expect(htmlWithCount).toContain('>7</span>');
    expect(htmlWithCount).not.toContain('我的应用 (7)');

    const htmlZeroCount = renderWithProvider(
      <AppShell
        appTitle="应用工厂"
        appIcon={<span aria-hidden="true">F</span>}
        breadcrumb={<span>创建应用</span>}
        renderNavigation={(collapsed) => (
          <AppShellNavGroup label="工坊" first collapsed={collapsed}>
            <AppShellNavItem
              icon={<span aria-hidden="true">*</span>}
              label="我的应用"
              count={0}
              collapsed={collapsed}
            />
          </AppShellNavGroup>
        )}
      >
        <div>content</div>
      </AppShell>
    );
    expect(htmlZeroCount).not.toContain('data-slot="app-shell-nav-count"');
  });

  it('renders layout-stable CreationDetailSkeleton matching header, timeline, and delivery panels', () => {
    const html = renderWithProvider(<CreationDetailSkeleton />);
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('data-testid="creation-detail-skeleton"');
    expect(html).toContain('animate-pulse');
    expect(html).toContain('sm:grid-cols-3');
    expect(html).toContain('@4xl:grid-cols-[minmax(0,1.35fr)_minmax(20rem,25rem)]');
  });

  it('enforces App.tsx above-the-fold hierarchy, count prop, overwrite guard, skeleton, and copy hygiene', () => {
    const appSource = fs.readFileSync(path.resolve(import.meta.dirname, '../App.tsx'), 'utf8');
    const previewSource = fs.readFileSync(
      path.resolve(import.meta.dirname, '../features/preview/PreviewPanel.tsx'),
      'utf8'
    );
    const timelineSource = fs.readFileSync(
      path.resolve(import.meta.dirname, '../features/conversation/JobTimeline.tsx'),
      'utf8'
    );
    const listSource = fs.readFileSync(
      path.resolve(import.meta.dirname, '../features/creations/CreationsList.tsx'),
      'utf8'
    );
    const detailSource = fs.readFileSync(
      path.resolve(import.meta.dirname, '../features/creations/CreationDetail.tsx'),
      'utf8'
    );

    // Phase 2 SDK page skeleton & PageToolbar contracts
    expect(appSource).toContain('<AppPage layout="scroll" width="narrow">');
    expect(appSource).toContain('<AppPage layout="scroll" width="contained">');
    expect(appSource).toContain('<PageHeader');
    expect(appSource).toContain('<ContentSurface variant="plain"');
    expect(listSource).toContain('<PageToolbar');
    expect(listSource).toContain('variant="standalone"');
    expect(listSource).toContain('<SearchInput');
    expect(listSource).toContain("<SegmentedControl<'grid' | 'list'>");
    expect(listSource).not.toContain('SearchField');
    expect(detailSource).toContain('<AppPage layout="scroll" width="contained"');
    expect(detailSource).toContain('<PageHeader');
    expect(detailSource).toContain('<ContentSurface variant="plain"');

    // Sidebar uses AppShellNavItem count prop instead of hardcoded label string
    expect(appSource).toContain('label="我的应用"');
    expect(appSource).toContain('count={list.creations.length}');
    expect(appSource).not.toContain('我的应用 (${list.creations.length})');

    // AuthBadge omitted in normal hosted mode
    expect(appSource).not.toContain('SWHI 统一认证');

    // Detail loading state uses Skeleton instead of single-line Spinner
    expect(appSource).toContain('<CreationDetailSkeleton />');
    expect(appSource).not.toContain('正在加载应用详情…');

    // Featured scenario cards pass through overwrite confirmation guard
    expect(appSource).toContain('onClick={() => handleSelectScenario(scenario)}');
    expect(appSource).toContain('shouldConfirmDraftOverwrite');
    expect(appSource).toContain('useConfirm');
    expect(appSource).toContain('确认覆盖');

    // Capability boundary collapsed into Popover disclosure so composer sits above the fold
    expect(appSource).toContain('<Popover>');
    expect(appSource).toContain('data-testid="factory-scope-trigger"');
    expect(appSource).not.toContain('最适合交付的场景');

    // Copy hygiene across App, PreviewPanel, and JobTimeline (no internal engineering jargon)
    for (const source of [appSource, previewSource, timelineSource]) {
      expect(source).not.toContain('Design 阶段');
      expect(source).not.toContain('双浏览器');
      expect(source).not.toContain('独立静态制品');
      expect(source).not.toContain('浏览器沙箱');
      expect(source).not.toContain('AES-256-GCM');
    }
  });
});

describe('Stage 4: centralized AI Center handoff & CreationsList toolbar', () => {
  it('delegates model and budget governance to centralized ai.workspace via SDK ai.openHub', () => {
    const appSource = fs.readFileSync(path.resolve(import.meta.dirname, '../App.tsx'), 'utf8');
    expect(appSource).not.toContain('ModelSettingsDialog');
    expect(appSource).toContain('fetchFactoryAiStatus');
    expect(appSource).toContain('sdkClient.ai.openHub');
    expect(appSource).toContain('data-testid="factory-open-ai-hub"');
  });

  it('renders CreationsList PageToolbar with uniform 36px (sm) SearchInput and SegmentedControls', () => {
    const html = renderWithProvider(
      <CreationsList
        creations={[
          {
            id: 'c-1',
            appId: 'app.calc',
            title: '科学计算器',
            state: 'active',
            installedVersion: '1.0.0',
            versionCount: 1,
            latestVersion: {
              id: 'v-1',
              version: '1.0.0',
              status: 'approved',
              sourceSha256: null,
              artifactSha256: null,
              origin: null,
              gates: null,
              createdAt: '2026-12-12T10:00:00.000Z',
              approvedAt: null,
              installedAt: null,
              rollbackEligible: false,
            },
            activeJob: null,
            catalogRevision: 1,
            createdAt: '2026-12-12T10:00:00.000Z',
            updatedAt: '2026-12-12T10:00:00.000Z',
          },
        ]}
        loading={false}
        error={null}
        onSelect={vi.fn()}
        onRefresh={vi.fn()}
        filter="all"
        onFilterChange={vi.fn()}
      />
    );
    expect(html).toContain('data-slot="page-toolbar"');
    expect(html).toContain('data-variant="standalone"');
    expect(html).toContain('data-control-size="sm"');
    expect(html).toContain('data-search-input=""');
    expect(html).not.toContain('data-slot="glass-search-field"');
    expect(html).toContain('aria-label="筛选我的应用"');
    expect(html).toContain('aria-label="切换应用视图"');
    expect(html).toContain('data-slot="stage-transition"');
    expect(html).toContain('app-lift');

    const appSource = fs.readFileSync(path.resolve(import.meta.dirname, '../App.tsx'), 'utf8');
    const listSource = fs.readFileSync(
      path.resolve(import.meta.dirname, '../features/creations/CreationsList.tsx'),
      'utf8'
    );
    const timelineSource = fs.readFileSync(
      path.resolve(import.meta.dirname, '../features/conversation/JobTimeline.tsx'),
      'utf8'
    );
    expect(appSource).toContain('<AppShellCollapsibleSection');
    expect(appSource).toContain('<StageTransition');
    expect(listSource).toContain('AnimatePresence mode="popLayout"');
    expect(listSource).toContain('motionTransitions.reflow');
    expect(listSource).toContain('useEffectiveReduceMotion');
    expect(timelineSource).toContain('useEffectiveReduceMotion');
    expect(timelineSource).toContain('<Progress');
  });
});
