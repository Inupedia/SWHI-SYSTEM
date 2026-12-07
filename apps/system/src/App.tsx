import React from 'react';
import { AppIcon, GlassPanel, WallpaperLayer } from '@swhi/system-ui';
import { LayoutGrid, Search, Settings, Sparkles } from 'lucide-react';

/**
 * Sprint 1 runnable desktop shell baseline.
 * Replaced with Headless Core bindings (S2), real Platform API auth (S3), and full Shell productization (S4-S6).
 */
export const App: React.FC = () => {
  const [now, setNow] = React.useState(() => new Date());

  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const formattedClock = now.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const formattedDate = now.toLocaleDateString('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  });

  return (
    <div className="relative h-screen w-screen overflow-hidden text-white">
      <WallpaperLayer wallpaperId="swhi-aurora" />

      {/* Top Menu Bar baseline */}
      <header
        className="fixed left-0 right-0 top-0 z-[500] flex h-7 items-center justify-between px-3 text-xs font-medium"
        style={{
          background: 'var(--swhi-menubar-bg)',
          color: 'var(--swhi-menubar-fg)',
          backdropFilter: 'blur(28px) saturate(180%)',
          WebkitBackdropFilter: 'blur(28px) saturate(180%)',
          borderBottom: '1px solid rgba(255,255,255,0.1)',
        }}
      >
        <div className="flex items-center gap-3">
          <span className="font-semibold tracking-wide">SWHI 工作空间</span>
          <span className="opacity-70">桌面</span>
        </div>
        <div className="flex items-center gap-3">
          <Search className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
          <Sparkles className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
          <span>
            {formattedDate} {formattedClock}
          </span>
        </div>
      </header>

      {/* Desktop Surface Baseline */}
      <main className="relative z-10 flex h-full w-full items-start p-8 pt-12">
        <GlassPanel className="w-64 p-4 text-white">
          <div className="text-xs uppercase tracking-wider text-white/60">SWHI System</div>
          <div className="mt-1 text-3xl font-light tracking-tight">{formattedClock}</div>
          <div className="mt-1 text-xs text-white/75">{formattedDate}</div>
        </GlassPanel>
      </main>

      {/* Floating Liquid Glass Dock Baseline */}
      <nav
        aria-label="程序坞"
        className="fixed bottom-3 left-1/2 z-[520] flex -translate-x-1/2 items-center gap-3 rounded-[22px] px-3.5 py-2.5"
        style={{
          background: 'var(--swhi-dock-bg)',
          border: '1px solid var(--swhi-dock-border)',
          backdropFilter: 'blur(48px) saturate(190%)',
          WebkitBackdropFilter: 'blur(48px) saturate(190%)',
          boxShadow:
            '0 18px 42px rgba(0,0,0,0.42), inset 0 1px 0 rgba(255,255,255,0.22), inset 0 -1px 0 rgba(0,0,0,0.2)',
        }}
      >
        <button
          type="button"
          className="flex flex-col items-center transition-transform hover:-translate-y-1.5"
          title="启动台"
        >
          <AppIcon icon="icon:launchpad" name="启动台" size={50} />
          <span className="sr-only">启动台</span>
        </button>
        <div className="h-10 w-px bg-white/20" />
        <button
          type="button"
          className="flex flex-col items-center transition-transform hover:-translate-y-1.5"
          title="系统设置"
        >
          <AppIcon icon="icon:settings" name="系统设置" size={50} />
          <span className="sr-only">系统设置</span>
        </button>
        <div className="hidden">
          <LayoutGrid />
          <Settings />
        </div>
      </nav>
    </div>
  );
};
