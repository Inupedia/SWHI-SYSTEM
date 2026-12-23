import fs from 'node:fs';
import path from 'node:path';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { sanitizeThemeTokens } from '@swhi/system-theme';
import { cn } from '../lib/cn';
import {
  ThemeAuthMascot,
  ThemePreviewMascot,
  ThemeSpotlightChrome,
  ThemeWindowChrome,
  getWallpaperTopTone,
} from '../desktop-themes';
import { THEME_CORE_EMOJIS, ThemedEmoji, renderTextWithThemedEmojis } from '../themed-emoji';
import { THEME_EMOJI_ASSETS, getThemeEmojiSrc } from '../themes/emoji-registry';
import { THEME_VISUAL_PACKS, getThemeVisualPack } from '../themes/registry';
import {
  AppPage,
  Button,
  ContentSurface,
  ControlSizeProvider,
  DatePicker,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuTrigger,
  GlassSearchField,
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
  IconButton,
  Input,
  InputGroup,
  InputGroupInput,
  MiddleTruncate,
  PageBody,
  PageHeader,
  PageToolbar,
  SearchInput,
  SegmentedControl,
  Select,
  SelectControl,
  SelectTrigger,
  SelectValue,
  SplitButton,
  Tabs,
  TabsList,
  TabsTrigger,
  ToolbarButtonGroup,
  ToolbarFilterPopover,
  ToolbarGroup,
  ToolbarOverflowMenu,
  ToolbarSeparator,
  WindowTitlebar,
  buttonVariants,
  inputGroupVariants,
  inputVariants,
  isOverlayOpen,
  segmentedControlVariants,
  selectTriggerVariants,
  splitButtonVariants,
  splitMiddleTruncate,
  tabsListVariants,
  type ControlSize,
} from '../index';
import { SegmentedControl as PatternSegmentedControl } from '../patterns/patterns';

const CUSTOM_FONT_SIZES = [
  'text-display',
  'text-page-title',
  'text-detail-title',
  'text-section-title',
  'text-body',
  'text-control',
  'text-supporting',
  'text-caption',
  'text-metric',
] as const;

const SEMANTIC_TEXT_COLORS = [
  'text-foreground',
  'text-muted-foreground',
  'text-primary',
  'text-primary-foreground',
  'text-accent-foreground',
  'text-sidebar-foreground',
  'text-sidebar-accent-foreground',
  'text-success',
  'text-warning',
  'text-danger',
  'text-info',
  'text-neutral',
] as const;

describe('@swhi/system-ui cn() token consistency', () => {
  it('preserves every custom typography scale token when paired with semantic text colors in either order', () => {
    for (const sizeToken of CUSTOM_FONT_SIZES) {
      for (const colorToken of SEMANTIC_TEXT_COLORS) {
        const sizeFirst = cn(sizeToken, colorToken).split(/\s+/);
        expect(sizeFirst).toContain(sizeToken);
        expect(sizeFirst).toContain(colorToken);

        const colorFirst = cn(colorToken, sizeToken).split(/\s+/);
        expect(colorFirst).toContain(sizeToken);
        expect(colorFirst).toContain(colorToken);
      }
    }
  });

  it('keeps SWHI auth badge typography (text-supporting) intact alongside text-success', () => {
    const merged = cn(
      'inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-supporting font-medium leading-none',
      'border-success/25 bg-success-soft text-success'
    );
    expect(merged.split(/\s+/)).toContain('text-supporting');
    expect(merged.split(/\s+/)).toContain('text-success');
  });

  it('allows custom typography tokens to override each other cleanly without dropping text color', () => {
    const merged = cn('text-control text-muted-foreground', 'text-supporting', 'text-success');
    const classes = merged.split(/\s+/);
    expect(classes).not.toContain('text-control');
    expect(classes).not.toContain('text-muted-foreground');
    expect(classes).toContain('text-supporting');
    expect(classes).toContain('text-success');
  });

  it('keeps caption typography beside protected domain colors', () => {
    const merged = cn('text-caption text-domain-warning', 'bg-domain-emergency');
    const classes = merged.split(/\s+/);
    expect(classes).toContain('text-caption');
    expect(classes).toContain('text-domain-warning');
    expect(classes).toContain('bg-domain-emergency');
  });

  it('merges custom shadow tokens without retaining stale shadows', () => {
    expect(cn('shadow-soft', 'shadow-float')).toBe('shadow-float');
    expect(cn('shadow-card', 'shadow-none')).toBe('shadow-none');
    expect(cn('shadow-none', 'shadow-modal')).toBe('shadow-modal');
  });

  it('lets a later z-index replace the shared dialog layer', () => {
    expect(cn('z-[var(--z-dialog)]', 'z-[660]')).toBe('z-[660]');
    expect(cn('z-[660]', 'z-[var(--z-dialog)]')).toBe('z-[var(--z-dialog)]');
  });
});

describe('@swhi/system-ui control height parity', () => {
  const EXPECTED_HEIGHT: Record<ControlSize, string> = {
    xs: 'h-(--control-height-xs)',
    sm: 'h-(--control-height-sm)',
    default: 'h-(--control-height)',
  };

  const EXPECTED_SQUARE: Record<ControlSize, string> = {
    xs: 'size-(--control-height-xs)',
    sm: 'size-(--control-height-sm)',
    default: 'size-(--control-height)',
  };

  const EXPECTED_RADIUS: Record<ControlSize, string> = {
    xs: 'rounded-sm',
    sm: 'rounded-md',
    default: 'rounded-md',
  };

  it('keeps every control variant builder aligned on exact 32/36/40px height tokens and radius parity', () => {
    for (const size of ['xs', 'sm', 'default'] as const) {
      const expectedHeight = EXPECTED_HEIGHT[size];
      const expectedRadius = EXPECTED_RADIUS[size];

      const outputs = [
        ['buttonVariants', buttonVariants({ size })],
        ['inputVariants(size)', inputVariants({ size })],
        ['inputGroupVariants', inputGroupVariants({ size })],
        ['selectTriggerVariants', selectTriggerVariants({ size })],
        ['segmentedControlVariants', segmentedControlVariants({ size })],
        ['tabsListVariants', tabsListVariants({ size })],
        ['splitButtonVariants', splitButtonVariants({ size })],
      ] as const;

      for (const [name, classStr] of outputs) {
        const tokens = cn(classStr).split(/\s+/);
        expect(tokens, `${name}(${size}) height`).toContain(expectedHeight);
        expect(tokens, `${name}(${size}) radius`).toContain(expectedRadius);
        expect(classStr, `${name}(${size}) must not use min-h-`).not.toContain('min-h-');
      }

      const iconVariant = size === 'default' ? 'icon' : (`icon-${size}` as const);
      const iconTokens = cn(buttonVariants({ size: iconVariant })).split(/\s+/);
      expect(iconTokens, `buttonVariants(${iconVariant}) square size`).toContain(EXPECTED_SQUARE[size]);
      expect(iconTokens, `buttonVariants(${iconVariant}) radius`).toContain(expectedRadius);
    }
  });

  it('merges InputGroupInput h-full cleanly over Input control-height tokens via cn()', () => {
    for (const size of ['xs', 'sm', 'default'] as const) {
      const merged = cn(inputVariants({ size }), 'h-full').split(/\s+/);
      expect(merged).toContain('h-full');
      expect(merged).not.toContain(EXPECTED_HEIGHT[size]);
    }
  });

  it('keeps SegmentedControl outer-box fixed (no min-h-, no inner h-8) with h-full radio buttons across all sizes', () => {
    const options = [
      { value: 'list', label: '列表' },
      { value: 'grid', label: '网格' },
    ] as const;

    for (const [propSize, expectedSize] of [
      ['xs', 'xs'],
      ['sm', 'sm'],
      ['default', 'default'],
      ['md', 'default'],
    ] as const) {
      const html = renderToStaticMarkup(
        React.createElement(SegmentedControl, {
          ariaLabel: '视图切换',
          value: 'list',
          onValueChange: () => {},
          options,
          size: propSize,
        })
      );
      expect(html).toContain(`data-control-size="${expectedSize}"`);
      expect(html).toContain(EXPECTED_HEIGHT[expectedSize]);
      expect(html).toContain(EXPECTED_RADIUS[expectedSize]);
      expect(html).not.toContain('min-h-');
      expect(html).not.toMatch(/\bh-8\b/);
      // Every radio button uses h-full so outer height never overflows
      const radioButtons = html.match(/<button[^>]*role="radio"[^>]*>/g) ?? [];
      expect(radioButtons.length).toBe(2);
      for (const btn of radioButtons) {
        expect(btn).toContain('h-full');
      }
    }
  });

  it('renders every rendered control component with matching height and radius across xs / sm / default', () => {
    for (const size of ['xs', 'sm', 'default'] as const) {
      const expectedHeight = EXPECTED_HEIGHT[size];
      const expectedSquare = EXPECTED_SQUARE[size];
      const expectedRadius = EXPECTED_RADIUS[size];

      const buttonHtml = renderToStaticMarkup(React.createElement(Button, { size }, '操作'));
      expect(buttonHtml).toContain(expectedHeight);
      expect(buttonHtml).toContain(expectedRadius);

      const iconBtnHtml = renderToStaticMarkup(
        React.createElement(IconButton, { size, 'aria-label': '刷新' }, 'R')
      );
      expect(iconBtnHtml).toContain(expectedSquare);
      expect(iconBtnHtml).toContain(expectedRadius);

      const inputHtml = renderToStaticMarkup(React.createElement(Input, { size, 'aria-label': '名称' }));
      expect(inputHtml).toContain(expectedHeight);
      expect(inputHtml).toContain(expectedRadius);

      const groupHtml = renderToStaticMarkup(
        React.createElement(
          InputGroup,
          { size },
          React.createElement(InputGroupInput, { 'aria-label': '输入' })
        )
      );
      expect(groupHtml).toContain(expectedHeight);
      expect(groupHtml).toContain(expectedRadius);

      const searchHtml = renderToStaticMarkup(
        React.createElement(SearchInput, { size, value: '', onChange: () => {}, placeholder: '搜索文件' })
      );
      expect(searchHtml).toContain(expectedHeight);
      expect(searchHtml).toContain(expectedRadius);

      const selectHtml = renderToStaticMarkup(
        React.createElement(
          Select,
          null,
          React.createElement(SelectTrigger, { size, 'aria-label': '排序' }, React.createElement(SelectValue, { placeholder: '排序' }))
        )
      );
      expect(selectHtml).toContain(expectedHeight);
      expect(selectHtml).toContain(expectedRadius);

      const tabsHtml = renderToStaticMarkup(
        React.createElement(
          Tabs,
          { defaultValue: 'a' },
          React.createElement(
            TabsList,
            { size },
            React.createElement(TabsTrigger, { value: 'a' }, '标签 A')
          )
        )
      );
      expect(tabsHtml).toContain(expectedHeight);
      expect(tabsHtml).toContain(expectedRadius);

      const dateHtml = renderToStaticMarkup(
        React.createElement(DatePicker, { size, 'aria-label': '截止日期' })
      );
      expect(dateHtml).toContain(expectedHeight);
      expect(dateHtml).toContain(expectedRadius);

      const splitHtml = renderToStaticMarkup(
        React.createElement(SplitButton, {
          size,
          menuContent: React.createElement('div', null, '上传文件夹'),
          children: '上传',
        })
      );
      expect(splitHtml).toContain(expectedHeight);
      expect(splitHtml).toContain(expectedRadius);
    }
  });

  it('propagates ControlSize automatically through ControlSizeProvider, PageToolbar, and PageHeader', () => {
    const DummyIcon = () => React.createElement('span', { 'aria-hidden': true }, 'I');

    const toolbarHtml = renderToStaticMarkup(
      React.createElement(PageToolbar, {
        start: React.createElement(SegmentedControl, {
          ariaLabel: '状态筛选',
          value: 'all',
          onValueChange: () => {},
          options: [
            { value: 'all', label: '全部' },
            { value: 'done', label: '已完成' },
          ],
        }),
        search: React.createElement(SearchInput, { value: '', onChange: () => {}, placeholder: '搜索…' }),
        filters: React.createElement(
          ToolbarGroup,
          null,
          React.createElement(SelectControl, {
            label: '排序',
            width: 'compact',
            value: 'name',
            onChange: () => {},
            options: [{ value: 'name', label: '按名称' }],
          }),
          React.createElement(DatePicker, { 'aria-label': '日期' })
        ),
        end: React.createElement(
          ToolbarGroup,
          null,
          React.createElement(PatternSegmentedControl, {
            label: '视图',
            value: 'list',
            onChange: () => {},
            options: [['list', '列表', DummyIcon]],
          }),
          React.createElement(ToolbarSeparator, null),
          React.createElement(Button, { variant: 'outline' }, '导出'),
          React.createElement(IconButton, { variant: 'outline', 'aria-label': '更多' }, 'M'),
          React.createElement(SplitButton, {
            menuContent: React.createElement('div', null, '选项'),
            children: '上传',
          })
        ),
      })
    );

    expect(toolbarHtml).toContain('data-slot="page-toolbar"');
    expect(toolbarHtml).toContain('data-control-size="sm"');
    // Every nested control inherited sm (36px) without manual size props
    expect(toolbarHtml).not.toContain('data-control-size="default"');
    expect(toolbarHtml).not.toContain('data-control-size="xs"');
    expect(toolbarHtml).toContain('h-(--control-height-sm)');
    expect(toolbarHtml).toContain('size-(--control-height-sm)');

    // Compact & comfortable density propagation
    const compactToolbarHtml = renderToStaticMarkup(
      React.createElement(
        PageToolbar,
        { density: 'compact', variant: 'standalone' },
        React.createElement(Button, { variant: 'outline' }, '紧凑操作')
      )
    );
    expect(compactToolbarHtml).toContain('data-control-size="xs"');
    expect(compactToolbarHtml).toContain('h-(--control-height-xs)');

    // PageHeader wraps actions in ControlSizeProvider value="sm"
    const headerHtml = renderToStaticMarkup(
      React.createElement(PageHeader, {
        title: '全部项目',
        description: '查看授权项目与进度',
        actions: React.createElement(Button, null, '发起立项'),
      })
    );
    expect(headerHtml).toContain('data-slot="page-header"');
    expect(headerHtml).toContain('data-slot="page-header-actions"');
    expect(headerHtml).toContain('data-control-size="sm"');
    expect(headerHtml).toContain('h-(--control-height-sm)');

    // Direct ControlSizeProvider overrides default for nested Input + TabsList
    const providerHtml = renderToStaticMarkup(
      React.createElement(
        ControlSizeProvider,
        { value: 'xs' },
        React.createElement(Input, { 'aria-label': '行内编辑' }),
        React.createElement(
          Tabs,
          { defaultValue: 't1' },
          React.createElement(TabsList, null, React.createElement(TabsTrigger, { value: 't1' }, 'T1'))
        )
      )
    );
    expect(providerHtml).toContain('h-(--control-height-xs)');
    expect(providerHtml).toContain('rounded-sm');
  });

  it('renders unified AppPage, ContentSurface, PageBody, and GlassSearchField cleanly', () => {
    const pageHtml = renderToStaticMarkup(
      React.createElement(
        AppPage,
        { layout: 'viewport', width: 'contained' },
        React.createElement(PageHeader, { title: '我的应用', size: 'compact' }),
        React.createElement(
          ContentSurface,
          { variant: 'card' },
          React.createElement(PageBody, { padding: 'default' }, '内容区')
        )
      )
    );
    expect(pageHtml).toContain('data-slot="app-page"');
    expect(pageHtml).toContain('data-layout="viewport"');
    expect(pageHtml).toContain('max-w-6xl');
    expect(pageHtml).toContain('text-detail-title');
    expect(pageHtml).toContain('data-slot="content-surface"');
    expect(pageHtml).toContain('rounded-lg border border-border/85 bg-card shadow-soft');
    expect(pageHtml).toContain('data-slot="page-body"');

    const glassSearchHtml = renderToStaticMarkup(
      React.createElement(GlassSearchField, { value: '', onChange: () => {} })
    );
    expect(glassSearchHtml).toContain('data-slot="glass-search-field"');
    const themeCss = fs.readFileSync(path.resolve(__dirname, '../styles/theme.css'), 'utf8');
    expect(themeCss).toContain('--control-height-xs: var(--swhi-control-height-xs, 2rem);');
    expect(themeCss).toContain('--control-height-sm: var(--swhi-control-height-sm, 2.25rem);');
    expect(themeCss).toContain('--control-height: var(--swhi-control-height, 2.5rem);');
    expect(themeCss).toContain('--canvas: var(--swhi-color-surface-canvas, #ffffff);');
    expect(themeCss).toContain('--sidebar: var(--swhi-color-sidebar-bg, #232325);');
  });

  it('preserves text-control on primary and outline Buttons alongside text color variants and unified border-input', () => {
    const primary = cn(buttonVariants({ variant: 'default' })).split(/\s+/);
    expect(primary).toContain('text-control');
    expect(primary).toContain('text-primary-foreground');

    const outline = cn(buttonVariants({ variant: 'outline' })).split(/\s+/);
    expect(outline).toContain('text-control');
    expect(outline).toContain('text-foreground');
    expect(outline).toContain('border-input');
  });

  it('protects PageToolbar single-row search width, non-wrapping ToolbarGroup, and renders ToolbarFilterPopover / ToolbarOverflowMenu / ToolbarButtonGroup with inherited ControlSize', () => {
    const html = renderToStaticMarkup(
      React.createElement(PageToolbar, {
        collapseBelow: 860,
        start: () =>
          React.createElement(
            ToolbarButtonGroup,
            { 'aria-label': '周期切换' },
            React.createElement(IconButton, { variant: 'outline', 'aria-label': '上一周期' }, '<'),
            React.createElement(Button, { variant: 'outline' }, '今天'),
            React.createElement(IconButton, { variant: 'outline', 'aria-label': '下一周期' }, '>')
          ),
        search: React.createElement(SearchInput, { value: '', onChange: () => {}, placeholder: '搜索事项' }),
        filters: () =>
          React.createElement(
            ToolbarGroup,
            null,
            React.createElement(SelectControl, {
              label: '类型',
              width: 'narrow',
              value: '',
              onChange: () => {},
              options: [{ value: '', label: '全部类型' }],
            }),
            React.createElement(
              ToolbarFilterPopover,
              { label: '筛选', activeCount: 2, onReset: () => {} },
              React.createElement('div', null, '筛选表单')
            )
          ),
        end: () =>
          React.createElement(
            ToolbarOverflowMenu,
            { label: '更多操作' },
            React.createElement('div', null, '导出')
          ),
      })
    );

    expect(html).toContain('data-slot="page-toolbar-search"');
    expect(html).toContain('min-w-[10.5rem]');
    expect(html).toContain('data-slot="toolbar-group"');
    expect(html).toContain('flex-nowrap');
    expect(html).toContain('data-slot="toolbar-button-group"');
    expect(html).toContain('data-toolbar-filter-trigger=""');
    expect(html).toContain('筛选，已启用 2 项');
    expect(html).toContain('data-toolbar-overflow-trigger=""');
    expect(html).toContain('w-[124px]');
    // All nested toolbar buttons inherit sm (36px)
    expect(html).toContain('h-(--control-height-sm)');
    expect(html).toContain('size-(--control-height-sm)');
    expect(html).not.toContain('data-control-size="default"');
  });

  it('pins DialogHeader + close button strictly above DialogContent ScrollArea so scrollbar never collides with X', () => {
    const dialogSource = fs.readFileSync(path.resolve(__dirname, '../ui/dialog.tsx'), 'utf8');
    // Verify structural three-zone ordering inside scrollable DialogContent:
    // 1. dialog-header-bar (with dialog-close inside) -> 2. ScrollArea -> 3. dialog-footer-bar
    const headerBarIdx = dialogSource.indexOf('data-slot="dialog-header-bar"');
    const headerCloseIdx = dialogSource.indexOf('data-slot="dialog-close"', headerBarIdx);
    const scrollAreaIdx = dialogSource.indexOf('<ScrollArea', headerBarIdx);
    const footerBarIdx = dialogSource.indexOf('data-slot="dialog-footer-bar"', scrollAreaIdx);

    expect(headerBarIdx).toBeGreaterThan(-1);
    expect(headerCloseIdx).toBeGreaterThan(headerBarIdx);
    expect(scrollAreaIdx).toBeGreaterThan(headerCloseIdx);
    expect(footerBarIdx).toBeGreaterThan(scrollAreaIdx);
    // Fallback offset when no DialogHeader is provided keeps scrollbar strictly below the close button
    expect(dialogSource).toContain('[--scroll-header-height:48px]');
    // Exports remain valid React components
    expect(Dialog).toBeDefined();
    expect(DialogContent).toBeDefined();
    expect(DialogHeader).toBeDefined();
    expect(DialogTitle).toBeDefined();
    expect(DialogDescription).toBeDefined();
    expect(DialogFooter).toBeDefined();
    expect(dialogSource).toContain('rounded-xl');
    expect(dialogSource).not.toContain('rounded-3xl');
  });

  it('supports Button/IconButton tooltip forwarding inside DropdownMenuTrigger, MiddleTruncate extension preservation, HoverCard, and isOverlayOpen', () => {
    const triggerHtml = renderToStaticMarkup(
      React.createElement(
        DropdownMenu,
        null,
        React.createElement(
          DropdownMenuTrigger,
          { asChild: true },
          React.createElement(IconButton, { 'aria-label': '更多操作', tooltip: '更多操作' }, '…')
        )
      )
    );
    expect(triggerHtml).toContain('data-slot="button"');
    expect(triggerHtml).toContain('aria-haspopup="menu"');
    expect(triggerHtml).not.toMatch(/\stitle="/);

    const splitDwg = splitMiddleTruncate('东干渠除险加固工程施工图设计_v3_终版.dwg');
    expect(splitDwg.head + splitDwg.tail).toBe('东干渠除险加固工程施工图设计_v3_终版.dwg');
    expect(splitDwg.tail.endsWith('.dwg')).toBe(true);

    const mtHtml = renderToStaticMarkup(
      React.createElement(MiddleTruncate, {
        text: '东干渠除险加固工程施工图设计_v3_终版.dwg',
        className: 'block text-control',
      })
    );
    expect(mtHtml).toContain('data-slot="middle-truncate"');
    expect(mtHtml).toContain('flex');
    expect(mtHtml).not.toMatch(/class="[^"]*\bblock\b/);
    expect(mtHtml).toContain('.dwg');

    const hcHtml = renderToStaticMarkup(
      React.createElement(
        HoverCard,
        null,
        React.createElement(HoverCardTrigger, { asChild: true }, React.createElement('span', null, '@张三')),
        React.createElement(HoverCardContent, null, '详情')
      )
    );
    expect(hcHtml).toContain('@张三');
    expect(typeof isOverlayOpen).toBe('function');
  });
});

describe('@swhi/system-ui widget material tokens', () => {
  it('paints widget glass from theme-engine shell tokens instead of hardcoded colors', () => {
    const css = fs.readFileSync(path.resolve(__dirname, '../styles/desktop-glass.css'), 'utf8');
    const block = css.match(/\.swhi-widget-glass\s*\{([^}]+)\}/)?.[1] ?? '';
    expect(block).toContain('background: var(--swhi-widget-bg)');
    expect(block).toContain('border: 1px solid var(--swhi-widget-border)');
    expect(block).toContain('box-shadow: var(--swhi-widget-shadow)');
    expect(block).toContain('blur(var(--swhi-widget-blur))');
    expect(block).not.toMatch(/background:\s*rgba\(/);
  });

  it('paints dock glass shadow from theme tokens and keeps business window/stage surfaces solid', () => {
    const desktopCss = fs.readFileSync(path.resolve(__dirname, '../styles/desktop-glass.css'), 'utf8');
    const dockBlock = desktopCss.match(/\.swhi-dock-glass\s*\{([^}]+)\}/)?.[1] ?? '';
    expect(dockBlock).toContain('background: var(--swhi-dock-bg)');
    expect(dockBlock).toContain('border: 1px solid var(--swhi-dock-border)');
    expect(dockBlock).toContain('box-shadow: var(--swhi-dock-shadow)');

    const windowBlock = desktopCss.match(/\.swhi-window-glass\s*\{([^}]+)\}/)?.[1] ?? '';
    expect(windowBlock).not.toContain('backdrop-filter');

    const titlebarBlock = desktopCss.match(/\.swhi-titlebar-glass\s*\{([^}]+)\}/)?.[1] ?? '';
    expect(titlebarBlock).toContain('backdrop-filter:');

    const themeCss = fs.readFileSync(path.resolve(__dirname, '../styles/theme.css'), 'utf8');
    expect(themeCss).toContain('@utility touch-target');
    expect(themeCss).not.toMatch(/\.macos-stage-surface\s*\{[^}]*color-mix\(/s);
  });

  it('derives wallpaper-adaptive MenuBar ink tones across all 5 dynamic themes and day/night modes', () => {
    for (const id of ['default', 'panda', 'shiba', 'jiangtun', 'cyber-cat', 'koi'] as const) {
      expect(getWallpaperTopTone(id, 'light')).toBe('light');
      expect(getWallpaperTopTone(id, 'dark')).toBe('dark');
    }
  });
});

describe('@swhi/system-ui Liquid Glass CSS LightningCSS safety', () => {
  it('places -webkit-backdrop-filter before standard backdrop-filter in all glass stylesheets', () => {
    for (const file of ['theme.css', 'desktop-glass.css', 'theme-recipes.css', 'theme-effects.css']) {
      const css = fs.readFileSync(path.resolve(__dirname, '../styles', file), 'utf8');
      const blocks = css.split('}');
      for (const block of blocks) {
        const stdIdx = block.indexOf('backdrop-filter:');
        const webkitIdx = block.indexOf('-webkit-backdrop-filter:');
        if (stdIdx !== -1 && webkitIdx !== -1) {
          // Ensure `-webkit-backdrop-filter` precedes standard `backdrop-filter` (not the substring inside `-webkit-`)
          const standaloneStdIdx = block.search(/(?<!-webkit-)backdrop-filter:/);
          expect(
            standaloneStdIdx,
            `${file} block must place standard backdrop-filter AFTER -webkit-backdrop-filter`
          ).toBeGreaterThan(webkitIdx);
        }
      }
    }
  });
});

describe('@swhi/system-ui Theme System v3 visual packs, recipes, emojis & token sanitization', () => {
  it('registers native macOS 26 default plus 5 themed packs with 18 bespoke chat emojis each', () => {
    const ids = ['default', 'panda', 'shiba', 'jiangtun', 'cyber-cat', 'koi'] as const;
    expect(Object.keys(THEME_VISUAL_PACKS)).toEqual(ids);
    expect(Object.keys(THEME_EMOJI_ASSETS)).toEqual(ids);
    expect(THEME_VISUAL_PACKS.default.isNative).toBe(true);
    expect(THEME_VISUAL_PACKS.default.anchors).toEqual([]);
    expect(THEME_EMOJI_ASSETS.default).toBeNull();
    // Prototype-chain keys must never resolve as valid theme packs or emoji maps
    expect(getThemeVisualPack('toString').id).toBe('default');
    expect(getThemeVisualPack('constructor').id).toBe('default');
    expect(getThemeEmojiSrc('toString', '👍')).toBeNull();
    expect(getThemeEmojiSrc('constructor', '👍')).toBeNull();

    const nativeEmojiHtml = renderToStaticMarkup(
      React.createElement(ThemedEmoji, { emoji: '👍', themeId: 'default', enabled: true, size: 22 })
    );
    expect(nativeEmojiHtml).toContain('data-slot="themed-emoji-native"');
    expect(nativeEmojiHtml).not.toContain('<img');

    for (const id of ids) {
      if (id === 'default') continue;
      const pack = THEME_VISUAL_PACKS[id];
      expect(pack.anchors.length).toBeGreaterThanOrEqual(3);
      for (const emoji of THEME_CORE_EMOJIS) {
        const html = renderToStaticMarkup(
          React.createElement(ThemedEmoji, { emoji, themeId: id, enabled: true, size: 22 })
        );
        expect(html).toContain(`data-theme-emoji="${id}"`);
        expect(html).toContain('<img');
        expect(html).toContain('.webp');
        // Illustrated theme emojis render larger than base default glyph size so artwork details remain legible
        expect(html).toContain('width:31px');
      }
    }
    const mixed = renderToStaticMarkup(
      React.createElement(
        'div',
        null,
        renderTextWithThemedEmojis('干得好👍喝杯茶☕', { themeId: 'panda', enabled: true })
      )
    );
    expect(mixed).toContain('干得好');
    expect(mixed).toContain('喝杯茶');
    expect(mixed).toContain('data-theme-emoji="panda"');

    // Variation Selector-16 (\uFE0F) variants typed by OS emoji pickers (e.g. ☕️) must also resolve cleanly
    const vs16Direct = renderToStaticMarkup(
      React.createElement(ThemedEmoji, { emoji: '☕\uFE0F', themeId: 'panda', enabled: true, size: 22 })
    );
    expect(vs16Direct).toContain('data-slot="themed-emoji"');
    expect(vs16Direct).toContain('data-theme-emoji="panda"');
    expect(vs16Direct).toContain('<img');

    const vs16Mixed = renderToStaticMarkup(
      React.createElement(
        'div',
        null,
        renderTextWithThemedEmojis('喝杯☕\uFE0F赞👍\uFE0F', { themeId: 'shiba', enabled: true })
      )
    );
    expect(vs16Mixed).toContain('data-theme-emoji="shiba"');
    expect(vs16Mixed).toContain('data-emoji-char="☕"');
    expect(vs16Mixed).toContain('</span>赞<span');
    expect(vs16Mixed).not.toContain('</span>\uFE0F');

    // Fitzpatrick skin-tone modifiers must stay intact as native Unicode (never split off an orphaned modifier)
    const skinToneMixed = renderToStaticMarkup(
      React.createElement(
        'div',
        null,
        renderTextWithThemedEmojis('收到 👍\u{1F3FB} 好的', { themeId: 'panda', enabled: true })
      )
    );
    expect(skinToneMixed).not.toContain('data-slot="themed-emoji"');
    expect(skinToneMixed).toContain('👍\u{1F3FB}');
  });

  it('allows safe v3 tokens and blocks CSS injection or protected tier overrides', () => {
    const clean = sanitizeThemeTokens({
      '--swhi-color-action-primary': '#157347',
      '--swhi-radius-md': '12px',
      '--swhi-font-display': '"SWHI Noto Serif SC", Georgia, serif',
      '--swhi-color-status-danger': '#00ff00',
      '--swhi-color-action-primary-hover': 'url(javascript:alert(1))',
      '--evil-var': 'red',
    });
    expect(clean).toEqual({
      '--swhi-color-action-primary': '#157347',
      '--swhi-radius-md': '12px',
      '--swhi-font-display': '"SWHI Noto Serif SC", Georgia, serif',
    });
  });

  it('wires signature recipes for all 5 dynamic themes without breaking solid stage surfaces', () => {
    const recipes = fs.readFileSync(path.resolve(__dirname, '../styles/theme-recipes.css'), 'utf8');
    expect(recipes).toContain('html[data-swhi-theme="panda"]');
    expect(recipes).toContain('html[data-swhi-theme="shiba"]');
    expect(recipes).toContain('html[data-swhi-theme="jiangtun"]');
    expect(recipes).toContain('html[data-swhi-theme="cyber-cat"]');
    expect(recipes).toContain('html[data-swhi-theme="koi"]');
  });
});

describe('@swhi/system-ui appearance polish regressions', () => {
  it('removes static window top color bars and disables Progressive Blur / scroll fade by default', () => {
    const titlebarHtml = renderToStaticMarkup(React.createElement(WindowTitlebar, { title: '系统设置' }));
    expect(titlebarHtml).not.toContain('swhi-window-skin-hairline');

    const scrollAreaSource = fs.readFileSync(path.resolve(__dirname, '../ui/scroll-area.tsx'), 'utf8');
    expect(scrollAreaSource).toContain('showFade = false');

    const sidebarSource = fs.readFileSync(path.resolve(__dirname, '../ui/sidebar.tsx'), 'utf8');
    expect(sidebarSource).toContain('progressiveBlur = false');
    expect(sidebarSource).toContain("edgeStyle = 'none'");
  });

  it('renders ear-free shell chrome, Spotlight peek, and Auth peek only for optional themed skins while keeping default skinless', () => {
    // Native macOS 26 `default` renders zero themed shell chrome, Spotlight peek, or Auth mascot
    expect(
      renderToStaticMarkup(
        React.createElement(ThemeWindowChrome, { themeId: 'default', focused: true, enabled: true })
      )
    ).toBe('');
    expect(
      renderToStaticMarkup(
        React.createElement(ThemeSpotlightChrome, {
          themeId: 'default',
          gazeX: 0,
          gazeY: 0,
          mood: 'idle',
          enabled: true,
        })
      )
    ).toBe('');
    expect(
      renderToStaticMarkup(
        React.createElement(ThemeAuthMascot, { themeId: 'default', mode: 'cover', enabled: true })
      )
    ).toBe('');
    expect(
      renderToStaticMarkup(
        React.createElement(ThemePreviewMascot, { themeId: 'default', enabled: true })
      )
    ).toBe('');

    const pandaFrame = renderToStaticMarkup(
      React.createElement(ThemeWindowChrome, { themeId: 'panda', focused: true, enabled: true })
    );
    expect(pandaFrame).toContain('data-theme-skin="panda"');
    expect(pandaFrame).toContain('swhi-theme-frame-ring');
    expect(pandaFrame).not.toContain('window-focused-ears');
    expect(pandaFrame).not.toContain('<img');

    const unfocusedFrame = renderToStaticMarkup(
      React.createElement(ThemeWindowChrome, { themeId: 'panda', focused: false, enabled: true })
    );
    expect(unfocusedFrame).toBe('');

    const spotlightHtml = renderToStaticMarkup(
      React.createElement(ThemeSpotlightChrome, {
        themeId: 'cyber-cat',
        gazeX: 0.4,
        gazeY: -0.2,
        mood: 'found',
        enabled: true,
      })
    );
    expect(spotlightHtml).toContain('data-slot="theme-spotlight-peek"');
    expect(spotlightHtml).toContain('data-slot="theme-spotlight-aura"');
    expect(spotlightHtml).toContain('data-slot="theme-bot-avatar"');
    expect(spotlightHtml).toContain('data-avatar-expression="happy"');

    const authCoverHtml = renderToStaticMarkup(
      React.createElement(ThemeAuthMascot, { themeId: 'shiba', mode: 'cover', enabled: true })
    );
    expect(authCoverHtml).toContain('data-auth-mode="cover"');
    expect(authCoverHtml).toContain('data-slot="theme-bot-avatar"');
    expect(authCoverHtml).toContain('data-avatar-expression="shy"');

    const previewMascotHtml = renderToStaticMarkup(
      React.createElement(ThemePreviewMascot, { themeId: 'koi', enabled: true })
    );
    expect(previewMascotHtml).toContain('data-testid="preview-theme-mascot"');
    expect(previewMascotHtml).toContain('data-theme-avatar="koi"');

    // Accessibility & focus-mode toggles suppress decorative overlays cleanly
    expect(
      renderToStaticMarkup(
        React.createElement(ThemeWindowChrome, { themeId: 'panda', focused: true, highContrast: true })
      )
    ).toBe('');
    expect(
      renderToStaticMarkup(
        React.createElement(ThemeWindowChrome, { themeId: 'panda', focused: true, enabled: false })
      )
    ).toBe('');
  });
});
