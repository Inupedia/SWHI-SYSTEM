import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { DiscoveredModel, ModelSettingsResponse } from '@swhi/app-factory-contracts';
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
import { ApiKeyField } from '../features/settings/ApiKeyField';
import { ConnectionForm } from '../features/settings/ConnectionForm';
import { ConnectionSummaryView } from '../features/settings/ConnectionSummaryView';
import { ModelPickerField } from '../features/settings/ModelPickerField';
import { ProviderPickerGrid } from '../features/settings/ProviderPickerGrid';
import { VisualConnectionSection } from '../features/settings/VisualConnectionSection';
import {
  buildInitialDraft,
  canonicalUrl,
  getSubmitBlockerHint,
  isConnectionDraftDirty,
  pickFallbackModel,
  sortDiscoveredModels,
  validateConnectionDraft,
} from '../features/settings/model-settings-utils';

function renderWithProvider(node: React.ReactElement): string {
  return renderToStaticMarkup(<SystemUIProvider>{node}</SystemUIProvider>);
}

function makeSavedSettings(
  overrides: Partial<NonNullable<ModelSettingsResponse['settings']>> = {}
): NonNullable<ModelSettingsResponse['settings']> {
  return {
    provider: 'qwen',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen3-coder-plus',
    visualModel: 'qwen3-vl-plus',
    reasoningModel: null,
    hasApiKey: true,
    visualConnection: null,
    updatedAt: '2026-12-12T10:00:00.000Z',
    ...overrides,
  };
}

const SAMPLE_MODELS: DiscoveredModel[] = [
  { id: 'z-dev-model', ownedBy: 'vendor-a', supportsVisionHint: false, supportsReasoningHint: false },
  { id: 'a-vision-vl', ownedBy: 'vendor-a', supportsVisionHint: true, supportsReasoningHint: false },
  { id: 'm-reasoner-r1', ownedBy: 'vendor-b', supportsVisionHint: false, supportsReasoningHint: true },
];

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

describe('Stage 4: sidebar count prop, authBadge, and detail loading skeleton', () => {
  it('renders AppShellNavItem count pill and authBadge cleanly inside AppShell', () => {
    const htmlWithCount = renderWithProvider(
      <AppShell
        appTitle="应用工厂"
        appSubtitle="SWHI 原生应用工坊"
        appIcon={<span aria-hidden="true">F</span>}
        breadcrumb={<span>创建应用</span>}
        authBadge={{ label: 'SWHI 统一认证', tone: 'success', testId: 'factory-auth-badge' }}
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

    expect(htmlWithCount).toContain('data-slot="auth-status-badge"');
    expect(htmlWithCount).toContain('data-testid="factory-auth-badge"');
    expect(htmlWithCount).toContain('SWHI 统一认证');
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
    expect(appSource).toContain('<AlertDialog');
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

describe('Stage 4: decomposed ModelSettings logic and views', () => {
  it('builds initial drafts from saved settings or qwen defaults and canonicalizes URLs', () => {
    const fresh = buildInitialDraft(null);
    expect(fresh.provider).toBe('qwen');
    expect(fresh.useSeparateVisual).toBe(false);

    const saved = buildInitialDraft(
      makeSavedSettings({
        provider: 'deepseek',
        baseUrl: 'https://api.deepseek.com/v1',
        model: 'deepseek-chat',
        visualModel: 'qwen3-vl-plus',
        reasoningModel: 'deepseek-reasoner',
        visualConnection: {
          provider: 'qwen',
          baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
          hasApiKey: true,
        },
      })
    );
    expect(saved.provider).toBe('deepseek');
    expect(saved.reasoningModel).toBe('deepseek-reasoner');
    expect(saved.useSeparateVisual).toBe(true);
    expect(saved.visualProvider).toBe('qwen');

    expect(canonicalUrl('custom', '  https://llm.example.com/v1/// ')).toBe('https://llm.example.com/v1');
    expect(canonicalUrl('qwen', 'ignored')).toContain('dashscope');
  });

  it('tracks dirty state, sorts/filters discovered models, and picks sensible fallback models', () => {
    const initial = buildInitialDraft(makeSavedSettings());
    expect(isConnectionDraftDirty(initial, initial, '', '')).toBe(false);
    expect(isConnectionDraftDirty(initial, initial, 'sk-new-secret-key', '')).toBe(true);
    expect(isConnectionDraftDirty({ ...initial, model: 'qwen-max' }, initial, '', '')).toBe(true);

    const visionSorted = sortDiscoveredModels(SAMPLE_MODELS, 'vision', '');
    expect(visionSorted[0]?.id).toBe('a-vision-vl');

    const reasoningSorted = sortDiscoveredModels(SAMPLE_MODELS, 'reasoning', '');
    expect(reasoningSorted[0]?.id).toBe('m-reasoner-r1');

    const filtered = sortDiscoveredModels(SAMPLE_MODELS, 'dev', 'vendor-b');
    expect(filtered.map((m) => m.id)).toEqual(['m-reasoner-r1']);

    expect(pickFallbackModel(SAMPLE_MODELS, 'a-vision-vl', 'vision')).toBeNull();
    expect(pickFallbackModel(SAMPLE_MODELS, 'missing-model', 'vision')).toBe('a-vision-vl');
    expect(pickFallbackModel(SAMPLE_MODELS, 'missing-model', 'dev')).toBe('z-dev-model');
  });

  it('validates connection drafts and produces clear field errors and submit blocker hints', () => {
    const initial = buildInitialDraft(null);
    expect(getSubmitBlockerHint(initial, '', false)).toContain('API Key');
    expect(getSubmitBlockerHint(initial, 'sk-12345678', false)).toBeNull();

    const missingKey = validateConnectionDraft({
      draft: initial,
      apiKey: '',
      visualApiKey: '',
      canReusePrimaryKey: false,
      canReuseVisualKey: false,
    });
    expect(missingKey.ok).toBe(false);
    if (!missingKey.ok) {
      expect(missingKey.fieldErrors.apiKey).toContain('API Key');
    }

    const customMissingUrl = validateConnectionDraft({
      draft: { ...initial, provider: 'custom', baseUrl: '   ' },
      apiKey: 'sk-valid-key-123456',
      visualApiKey: '',
      canReusePrimaryKey: false,
      canReuseVisualKey: false,
    });
    expect(customMissingUrl.ok).toBe(false);
    if (!customMissingUrl.ok) {
      expect(customMissingUrl.fieldErrors.baseUrl).toContain('HTTPS');
    }

    const separateVisualMissingKey = validateConnectionDraft({
      draft: {
        ...initial,
        provider: 'deepseek',
        useSeparateVisual: true,
        visualProvider: 'qwen',
      },
      apiKey: 'sk-valid-primary-123456',
      visualApiKey: '',
      canReusePrimaryKey: false,
      canReuseVisualKey: false,
    });
    expect(separateVisualMissingKey.ok).toBe(false);
    if (!separateVisualMissingKey.ok) {
      expect(separateVisualMissingKey.fieldErrors.visualApiKey).toContain('独立视觉服务商');
    }

    const valid = validateConnectionDraft({
      draft: initial,
      apiKey: '',
      visualApiKey: '',
      canReusePrimaryKey: true,
      canReuseVisualKey: false,
    });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.data.provider).toBe('qwen');
      expect(valid.data.visualConnection).toBeNull();
    }
  });

  it('renders decomposed ModelSettings sub-components cleanly without jargon', () => {
    const summaryHtml = renderWithProvider(
      <ConnectionSummaryView
        current={makeSavedSettings({ reasoningModel: 'qwq-plus' })}
        savedNotice
        onEdit={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(summaryHtml).toContain('模型连通性测试通过');
    expect(summaryHtml).toContain('qwen3-coder-plus');
    expect(summaryHtml).toContain('qwq-plus');
    expect(summaryHtml).toContain('API Key 已加密保存');
    expect(summaryHtml).not.toContain('AES-256-GCM');

    const providersHtml = renderWithProvider(
      <ProviderPickerGrid selectedProvider="deepseek" onSelect={vi.fn()} />
    );
    expect(providersHtml).toContain('aria-pressed="true"');
    expect(providersHtml).toContain('纯文本');
    expect(providersHtml).toContain('支持视觉');

    const apiKeyHtml = renderWithProvider(
      <ApiKeyField
        id="test-key"
        label="API Key"
        value=""
        onChange={vi.fn()}
        canReuseSaved
        savedBadgeLabel="已保存密钥 · 留空继续沿用"
        placeholderWhenSaved="留空沿用"
        placeholderWhenEmpty="请输入"
        showLabel="显示 API Key"
        hideLabel="隐藏 API Key"
      />
    );
    expect(apiKeyHtml).toContain('已保存密钥 · 留空继续沿用');
    expect(apiKeyHtml).toContain('aria-label="显示 API Key"');

    const pickerHtml = renderWithProvider(
      <ModelPickerField
        id="dev-model"
        label="开发与编码模型"
        value="z-dev-model"
        onChange={vi.fn()}
        models={SAMPLE_MODELS}
        prefer="dev"
      />
    );
    expect(pickerHtml).toContain('手动输入模型 ID');

    const visualWarningHtml = renderWithProvider(
      <VisualConnectionSection
        draft={{ ...buildInitialDraft(null), provider: 'deepseek', useSeparateVisual: false }}
        visualCanonicalUrl="https://dashscope.aliyuncs.com/compatible-mode/v1"
        visualApiKey=""
        canReuseVisualKey={false}
        needsVisionWarning
        activeVisualModels={[]}
        visualDiscovering={false}
        visualDiscoverInfo={null}
        visualDiscoverError={null}
        fieldErrors={{}}
        saving={false}
        onToggleSeparateVisual={vi.fn()}
        onEnableRecommendedVisual={vi.fn()}
        onSelectVisualProvider={vi.fn()}
        onChangeVisualBaseUrl={vi.fn()}
        onChangeVisualApiKey={vi.fn()}
        onChangeVisualModel={vi.fn()}
        onDiscoverVisualModels={vi.fn()}
      />
    );
    expect(visualWarningHtml).toContain('DeepSeek 官方接口暂不支持图片视觉验收');
    expect(visualWarningHtml).toContain('一键启用独立视觉服务商');
    expect(visualWarningHtml).not.toContain('Ship 阶段');

    const formHtml = renderWithProvider(
      <ConnectionForm
        current={null}
        saving={false}
        onSaving={vi.fn()}
        onDirtyChange={vi.fn()}
        onSaved={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    expect(formHtml).toContain('请先填写 API Key 后再测试连通并保存。');
    expect(formHtml).toContain('测试连通并保存');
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
