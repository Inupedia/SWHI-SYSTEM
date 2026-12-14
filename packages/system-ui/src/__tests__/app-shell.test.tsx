import fs from 'node:fs';
import path from 'node:path';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LazyMotion, domMax } from 'motion/react';
import {
  AppLayout,
  AppShell,
  AppShellBrand,
  AppShellCollapsibleSection,
  AppShellIdentityFooter,
  AppShellNavGroup,
  AppShellNavItem,
  Inspector,
  Navigator,
  Progress,
  StageTransition,
  StudioLayout,
  TooltipProvider,
} from '../index';

function renderWithProviders(node: React.ReactElement): string {
  return renderToStaticMarkup(
    <LazyMotion features={domMax}>
      <TooltipProvider>{node}</TooltipProvider>
    </LazyMotion>
  );
}

describe('AppShell header, authBadge, and scrollStage contracts', () => {
  it('renders authBadge in the top bar right cluster alongside headerRight', () => {
    const html = renderWithProviders(
      <AppShell
        appTitle="应用工厂"
        appSubtitle="SWHI 原生应用工坊"
        appIcon={<span data-testid="brand-icon" />}
        breadcrumb={<span>工作台</span>}
        authBadge={{
          label: 'SWHI 统一认证',
          tone: 'success',
          testId: 'factory-auth-badge',
          dataAuthMode: 'sso',
        }}
        headerRight={<button type="button">工厂设置</button>}
        renderNavigation={() => null}
      >
        <div>stage</div>
      </AppShell>
    );

    expect(html).toContain('data-slot="auth-status-badge"');
    expect(html).toContain('data-testid="factory-auth-badge"');
    expect(html).toContain('data-auth-mode="sso"');
    expect(html).toContain('SWHI 统一认证');
    expect(html).toContain('工厂设置');

    // Auth badge and headerRight share the same right cluster container
    const badgeIdx = html.indexOf('data-testid="factory-auth-badge"');
    const rightIdx = html.indexOf('工厂设置');
    expect(badgeIdx).toBeGreaterThan(-1);
    expect(rightIdx).toBeGreaterThan(badgeIdx);
  });

  it('omits authBadge cleanly when null or undefined and supports warning/neutral tones', () => {
    const withoutBadge = renderWithProviders(
      <AppShell
        appTitle="文件资源"
        appIcon={<span />}
        breadcrumb={<span>文件</span>}
        authBadge={null}
        renderNavigation={() => null}
      >
        <div>files</div>
      </AppShell>
    );
    expect(withoutBadge).not.toContain('data-slot="auth-status-badge"');

    const warningBadge = renderWithProviders(
      <AppShell
        appTitle="生产项目管理"
        appIcon={<span />}
        breadcrumb={<span>工作台</span>}
        authBadge={{ label: '演示数据', tone: 'warning', testId: 'demo-auth-badge' }}
        renderNavigation={() => null}
      >
        <div>pm</div>
      </AppShell>
    );
    expect(warningBadge).toContain('data-testid="demo-auth-badge"');
    expect(warningBadge).toContain('bg-warning-soft');
    expect(warningBadge).toContain('text-warning');
  });

  it('defaults to docked glass header regardless of scrollStage and supports explicit headerMode="floating"', () => {
    const defaultScrollHtml = renderWithProviders(
      <AppShell
        appTitle="应用工厂"
        appIcon={<span />}
        breadcrumb={<span>创建</span>}
        scrollStage
        renderNavigation={() => null}
      >
        <div>scroll content</div>
      </AppShell>
    );
    expect(defaultScrollHtml).toContain('data-slot="app-shell-header"');
    expect(defaultScrollHtml).toContain('data-header-mode="docked"');
    expect(defaultScrollHtml).toContain('macos-header-glass');
    expect(defaultScrollHtml).not.toContain('absolute inset-x-0 top-0');
    expect(defaultScrollHtml).toContain('<main id="main" tabindex="-1" data-print-main="true" class="macos-stage-surface');

    const dockedNoScrollHtml = renderWithProviders(
      <AppShell
        appTitle="文件资源"
        appIcon={<span />}
        breadcrumb={<span>个人空间</span>}
        scrollStage={false}
        renderNavigation={() => null}
      >
        <div>split stage</div>
      </AppShell>
    );
    expect(dockedNoScrollHtml).toContain('data-slot="app-shell-header"');
    expect(dockedNoScrollHtml).toContain('data-header-mode="docked"');
    expect(dockedNoScrollHtml).toContain('macos-header-glass');
    expect(dockedNoScrollHtml).toContain('z-20');
    expect(dockedNoScrollHtml).not.toContain('absolute inset-x-0 top-0');
    expect(dockedNoScrollHtml).toContain('<main id="main" tabindex="-1" data-print-main="true" class="macos-stage-surface');

    const explicitFloatingHtml = renderWithProviders(
      <AppShell
        appTitle="应用工厂"
        appIcon={<span />}
        breadcrumb={<span>创建</span>}
        headerMode="floating"
        scrollStage
        renderNavigation={() => null}
      >
        <div>scroll content</div>
      </AppShell>
    );
    expect(explicitFloatingHtml).toContain('data-slot="app-shell-header"');
    expect(explicitFloatingHtml).toContain('data-header-mode="floating"');
    expect(explicitFloatingHtml).toContain('data-scrolled="false"');
    expect(explicitFloatingHtml).toContain('absolute inset-x-0 top-0');
    expect(explicitFloatingHtml).toContain('pt-14');

    const subHeaderHtml = renderWithProviders(
      <AppShell
        appTitle="生产项目管理"
        appIcon={<span />}
        breadcrumb={<span>工作台</span>}
        headerMode="floating"
        scrollStage
        subHeader={<div data-testid="scenario-bar">场景栏</div>}
        renderNavigation={() => null}
      >
        <div>content</div>
      </AppShell>
    );
    expect(subHeaderHtml).toContain('data-header-mode="docked"');
    expect(subHeaderHtml).toContain('data-testid="scenario-bar"');
  });
});

describe('AppShellNavItem and AppShellNavGroup contracts', () => {
  it('supports button mode, active state, and expanded count pill (with 99+ capping)', () => {
    const html = renderWithProviders(
      <AppShellNavGroup label="工作空间" first>
        <AppShellNavItem
          icon={<span data-testid="nav-icon" />}
          label="我的工作台"
          active
          count={7}
          testId="nav-workbench"
          onClick={() => {}}
        />
        <AppShellNavItem
          icon={<span />}
          label="待审批"
          count={128}
          onClick={() => {}}
        />
      </AppShellNavGroup>
    );

    expect(html).toContain('<button type="button"');
    expect(html).toContain('data-slot="app-shell-nav-item"');
    expect(html).toContain('data-active="true"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain('bg-sidebar-accent');
    expect(html).toContain('focus-visible:outline-2');
    expect(html).toContain('data-slot="app-shell-nav-count"');
    expect(html).toContain('>7<');
    expect(html).toContain('>99+<');
  });

  it('supports asChild router links with active pill, count, ariaCurrent override, and busy state', () => {
    const html = renderWithProviders(
      <AppShellNavItem
        asChild
        icon={<span data-testid="link-icon" />}
        label="任务办理"
        active
        count={4}
        ariaCurrent="location"
        busy
        testId="nav-execution"
      >
        <a href="/projects/p1/stages/s1/execution" className="custom-router-link" />
      </AppShellNavItem>
    );

    expect(html).toContain('<a ');
    expect(html).not.toContain('<button');
    expect(html).toContain('href="/projects/p1/stages/s1/execution"');
    expect(html).toContain('custom-router-link');
    expect(html).toContain('data-slot="app-shell-nav-item"');
    expect(html).toContain('data-testid="nav-execution"');
    expect(html).toContain('aria-current="location"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('bg-sidebar-accent');
    expect(html).toContain('focus-visible:outline-2');
    expect(html).toContain('任务办理');
    expect(html).toContain('data-slot="app-shell-nav-count"');
    expect(html).toContain('>4<');
  });

  it('wraps collapsed nav items (button and asChild) in Radix Tooltip with count and avoids native title', () => {
    const collapsedButtonHtml = renderWithProviders(
      <AppShellNavItem
        icon={<span />}
        label="我的工作台"
        collapsed
        count={5}
        testId="nav-collapsed-btn"
        onClick={() => {}}
      />
    );

    expect(collapsedButtonHtml).toContain('data-state="closed"');
    expect(collapsedButtonHtml).toContain('aria-label="我的工作台（5）"');
    expect(collapsedButtonHtml).toContain('data-slot="app-shell-nav-count"');
    expect(collapsedButtonHtml).toContain('>5<');
    expect(collapsedButtonHtml).not.toMatch(/\stitle="/);

    const collapsedLinkHtml = renderWithProviders(
      <AppShellNavItem
        asChild
        icon={<span />}
        label="全部项目"
        collapsed
        count={12}
        active
        testId="nav-collapsed-link"
      >
        <a href="/projects" />
      </AppShellNavItem>
    );

    expect(collapsedLinkHtml).toContain('<a ');
    expect(collapsedLinkHtml).not.toContain('<button');
    expect(collapsedLinkHtml).toContain('href="/projects"');
    expect(collapsedLinkHtml).toContain('data-state="closed"');
    expect(collapsedLinkHtml).toContain('aria-label="全部项目（12）"');
    expect(collapsedLinkHtml).toContain('data-slot="app-shell-nav-count"');
    expect(collapsedLinkHtml).toContain('>12<');
    expect(collapsedLinkHtml).not.toMatch(/\stitle="/);

    // Inspect the TooltipContent slot in source to confirm collapsed tooltips display label + count pill
    const source = fs.readFileSync(
      path.resolve(import.meta.dirname, '../patterns/app-shell.tsx'),
      'utf8'
    );
    expect(source).toContain('data-slot="app-shell-nav-tooltip-count"');
    expect(source).toContain('<TooltipContent side="right"');
  });

  it('renders clear visual group separators when AppShellNavGroup is collapsed', () => {
    const html = renderWithProviders(
      <>
        <AppShellNavGroup label="常用位置" collapsed first>
          <AppShellNavItem icon={<span />} label="最近使用" collapsed onClick={() => {}} />
        </AppShellNavGroup>
        <AppShellNavGroup label="企业空间" collapsed>
          <AppShellNavItem icon={<span />} label="项目资料" collapsed onClick={() => {}} />
        </AppShellNavGroup>
      </>
    );

    expect(html).toContain('data-slot="app-shell-nav-group"');
    expect(html).toContain('data-collapsed="true"');
    expect(html).toContain('role="separator"');
    expect(html).toContain('data-slot="app-shell-nav-separator"');
    // Only the second group renders a separator; the first group does not
    expect(html.match(/data-slot="app-shell-nav-separator"/g)?.length).toBe(1);
    // Fixed h-6 group header guarantees 0px vertical jump across collapse/expand
    expect(html).toContain('h-6');
  });

  it('keeps icons locked on the x=32px axis with mounted labels and smooth 180deg chevron when collapsed', () => {
    const collapsedShell = renderWithProviders(
      <AppShell
        appTitle="应用工厂"
        appSubtitle="原生工坊"
        appIcon={<span data-testid="brand-icon" />}
        breadcrumb={<span>工作台</span>}
        collapsed
        user={{ displayName: '张三', login: 'zhangsan' }}
        renderNavigation={(isCollapsed) => (
          <AppShellNavGroup label="导航" collapsed={isCollapsed} first>
            <AppShellNavItem
              icon={<span data-testid="nav-icon" />}
              label="概览"
              collapsed={isCollapsed}
              badge={<span>NEW</span>}
              onClick={() => {}}
            />
          </AppShellNavGroup>
        )}
      >
        <div>stage</div>
      </AppShell>
    );

    // Sidebar uses 280ms collapse token and smooth 180deg chevron rotation
    expect(collapsedShell).toContain('duration-(--motion-collapse)');
    expect(collapsedShell).toContain('rotate-180');
    // No frame-0 justify-center px-0 horizontal icon jumps
    expect(collapsedShell).not.toContain('justify-center px-0');
    // Labels remain mounted with aria-hidden + pointer-events-none for smooth two-stage fade
    expect(collapsedShell).toContain('data-slot="app-shell-brand-text"');
    expect(collapsedShell).toContain('data-slot="app-shell-nav-label"');
    expect(collapsedShell).toContain('data-slot="app-shell-nav-badge"');
    expect(collapsedShell).toContain('data-slot="app-shell-identity-text"');
    expect(collapsedShell).toContain('aria-hidden="true"');
    expect(collapsedShell).toContain('max-w-0');

    const footerExpanded = renderWithProviders(
      <AppShellIdentityFooter user={{ displayName: '李四', login: 'lisi' }} collapsed={false} />
    );
    expect(footerExpanded).toContain('pl-1');
    expect(footerExpanded).toContain('delay-[90ms]');
  });

  it('renders AppShellCollapsibleSection with smooth grid-rows collapse and inert accessibility', () => {
    const expanded = renderWithProviders(
      <AppShellCollapsibleSection collapsed={false}>
        <div>近期应用</div>
      </AppShellCollapsibleSection>
    );
    expect(expanded).toContain('data-slot="app-shell-collapsible-section"');
    expect(expanded).toContain('data-state="expanded"');
    expect(expanded).toContain('grid-rows-[1fr]');
    expect(expanded).toContain('opacity-100');
    expect(expanded).not.toContain('aria-hidden="true"');

    const collapsed = renderWithProviders(
      <AppShellCollapsibleSection collapsed>
        <div>近期应用</div>
      </AppShellCollapsibleSection>
    );
    expect(collapsed).toContain('data-state="collapsed"');
    expect(collapsed).toContain('grid-rows-[0fr]');
    expect(collapsed).toContain('opacity-0');
    expect(collapsed).toContain('aria-hidden="true"');
    expect(collapsed).toContain('inert=""');
  });

  it('renders AppShellBrand with asChild link composition locked to the 32px icon axis and collapsible AppShellNavGroup without DOM swap', () => {
    const brandHtml = renderWithProviders(
      <AppShellBrand
        asChild
        title="生产项目管理"
        subtitle="工程勘测与设计"
        icon={<span>L</span>}
        collapsed
      >
        <a href="/workbench" aria-label="生产项目管理，返回工作台" />
      </AppShellBrand>
    );
    expect(brandHtml).toContain('<a ');
    expect(brandHtml).toContain('data-slot="app-shell-brand"');
    expect(brandHtml).toContain('pl-3.5');
    expect(brandHtml).toContain('data-slot="app-shell-brand-text"');
    expect(brandHtml).toContain('aria-hidden="true"');

    const groupClosedExpanded = renderWithProviders(
      <AppShellNavGroup label="策划与组织" collapsible open={false} collapsed={false}>
        <AppShellNavItem icon={<span>O</span>} label="项目概况" />
      </AppShellNavGroup>
    );
    expect(groupClosedExpanded).toContain('data-slot="app-shell-nav-group-trigger"');
    expect(groupClosedExpanded).toContain('aria-expanded="false"');
    expect(groupClosedExpanded).toContain('data-state="collapsed"');

    const groupInIconRail = renderWithProviders(
      <AppShellNavGroup label="策划与组织" collapsible open={false} collapsed>
        <AppShellNavItem icon={<span>O</span>} label="项目概况" collapsed />
      </AppShellNavGroup>
    );
    expect(groupInIconRail).toContain('data-slot="app-shell-nav-separator"');
    expect(groupInIconRail).toContain('data-state="expanded"');
    expect(groupInIconRail).toContain('data-slot="app-shell-nav-item"');

    const progressHtml = renderWithProviders(
      <Progress value={100} aria-label="完成 100%" indicatorClassName="bg-success" />
    );
    expect(progressHtml).toContain('data-slot="progress"');
    expect(progressHtml).toContain('bg-success');

    const stageHtml = renderWithProviders(
      <StageTransition transitionKey="v1" role="region" aria-label="页面工作区">
        <div>stage</div>
      </StageTransition>
    );
    expect(stageHtml).toContain('data-slot="stage-transition"');
    expect(stageHtml).toContain('role="region"');
    expect(stageHtml).toContain('aria-label="页面工作区"');
  });
});

describe('Legacy packages/system-ui/src/app/* ScrollArea & deprecation hygiene', () => {
  it('uses shared ScrollArea instead of bare overflow-auto in retained legacy app layouts', () => {
    const layoutHtml = renderToStaticMarkup(
      <AppLayout
        navigator={
          <Navigator>
            <div>nav</div>
          </Navigator>
        }
        inspector={
          <Inspector title="属性">
            <div>props</div>
          </Inspector>
        }
      >
        <div>canvas</div>
      </AppLayout>
    );
    expect(layoutHtml).toContain('data-scroll-area=""');
    expect(layoutHtml).not.toMatch(/\boverflow(?:-[xy])?-auto\b/);

    const studioHtml = renderToStaticMarkup(
      <StudioLayout>
        <div>studio canvas</div>
      </StudioLayout>
    );
    expect(studioHtml).toContain('data-scroll-area=""');
    expect(studioHtml).not.toMatch(/\boverflow(?:-[xy])?-auto\b/);

    for (const rel of [
      '../app/layout/AppLayout.tsx',
      '../app/layout/StudioLayout.tsx',
      '../app/inspector/Inspector.tsx',
      '../app/navigator/Navigator.tsx',
      '../app/quick-look/QuickLook.tsx',
    ]) {
      const src = fs.readFileSync(path.resolve(import.meta.dirname, rel), 'utf8');
      expect(src).toContain('@deprecated');
      expect(src).toContain('<ScrollArea');
      expect(src).not.toMatch(/\boverflow(?:-[xy])?-(?:auto|scroll)\b/);
    }
  });
});
