import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from '@swhi/system-ui/motion';
import { selectGrantedApps } from '@swhi/system-core';
import { AppIcon, SearchField } from '@swhi/system-ui';
import { LayoutGrid, Pin, PinOff } from '@swhi/system-ui/icons';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { EASE_APPLE, EASE_LAUNCHPAD, SPRING_POPOVER, SPRING_WINDOW, pickTransition } from '../motion/tokens';

const PAGE_SIZE = 24;

export const LaunchpadOverlay: React.FC = () => {
  const core = useSystemCore();
  const workspace = useWorkspace();
  const open = useSystemSelector((s) => s.activeOverlay === 'launchpad');
  const catalog = useSystemSelector((s) => s.catalog);
  const pinnedIds = useWorkspaceSnapshot((s) => s.preferences.dock.pinnedAppIds);
  const reduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);

  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const grantedApps = useMemo(
    () =>
      selectGrantedApps({
        catalog,
        instances: {},
        windows: {},
        focusedWindowId: null,
        nextZIndex: 20,
        workArea: core.getState().workArea,
        activeOverlay: 'launchpad',
        settingsOpen: false,
        settingsMinimized: false,
        activeContext: null,
        windowCommands: {},
      }),
    [catalog, core]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return grantedApps;
    return grantedApps.filter((entry) => {
      const m = entry.manifest;
      return (
        m.name.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.aliases.some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [grantedApps, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageItems = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setPage(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 80);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        core.setOverlay('none');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, core]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="launchpad-root"
          role="dialog"
          aria-modal="true"
          aria-label="启动台"
          data-testid="launchpad-overlay"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 1, pointerEvents: 'none', transition: { duration: reduceMotion ? 0.01 : 0.32 } }}
          className="fixed inset-0 z-[600] overflow-hidden text-white"
        >
          {/* Layer 1: Pure opacity-only backdrop (NEVER animates transform alongside backdrop-filter -> zero frame-1 stall) */}
          <motion.div
            aria-hidden="true"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0 }}
            transition={pickTransition(reduceMotion, { duration: 0.34, ease: EASE_APPLE })}
            onClick={() => core.setOverlay('none')}
            className="absolute inset-0"
            style={{
              background: 'rgba(8, 12, 22, 0.48)',
              backdropFilter: 'blur(30px) saturate(165%)',
              WebkitBackdropFilter: 'blur(30px) saturate(165%)',
              willChange: 'opacity',
            }}
          />

          {/* Layer 2: GPU-composited content zoom + staggered icon flight (zero backdrop-filter cost) */}
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, scale: 1.12 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={
              reduceMotion
                ? undefined
                : { opacity: 0, scale: 1.07, transition: { duration: 0.24, ease: EASE_APPLE } }
            }
            transition={pickTransition(reduceMotion, { duration: 0.36, ease: EASE_LAUNCHPAD })}
            onClick={(e) => {
              if (e.target === e.currentTarget) core.setOverlay('none');
            }}
            className="relative z-10 flex h-full w-full flex-col px-6 pb-28 pt-14"
            style={{ willChange: 'transform, opacity' }}
          >
            <motion.div
              initial={reduceMotion ? false : { opacity: 0, y: -14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: -10 }}
              transition={pickTransition(reduceMotion, { duration: 0.3, ease: EASE_APPLE })}
              className="mx-auto w-full max-w-sm"
            >
              <SearchField
                ref={inputRef}
                value={query}
                onChange={(v) => {
                  setQuery(v);
                  setPage(0);
                }}
                placeholder="搜索已授权应用…"
                aria-label="搜索启动台应用"
              />
            </motion.div>

            <div
              className="mx-auto mt-10 flex w-full max-w-5xl flex-1 flex-col items-center justify-start overflow-y-auto"
              onClick={(e) => {
                if (e.target === e.currentTarget) core.setOverlay('none');
              }}
            >
              {pageItems.length === 0 ? (
                <motion.div
                  data-testid="launchpad-empty"
                  initial={reduceMotion ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={pickTransition(reduceMotion, { duration: 0.28, ease: EASE_APPLE })}
                  className="mt-16 flex flex-col items-center text-center text-white/75"
                >
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/10">
                    <LayoutGrid className="h-8 w-8 text-white/60" aria-hidden="true" />
                  </div>
                  <p className="mt-4 text-base font-medium text-white">
                    {grantedApps.length === 0 ? '当前账号暂无已授权的业务应用' : `未找到匹配「${query}」的应用`}
                  </p>
                  <p className="mt-1.5 max-w-md text-xs text-white/60">
                    {grantedApps.length === 0
                      ? '应用目录由平台管理员按权限授予；如需访问业务系统，请联系管理员授权后刷新目录。'
                      : '尝试使用其他关键词、拼音别名或应用标识进行检索。'}
                  </p>
                </motion.div>
              ) : (
                <div className="grid w-full grid-cols-3 gap-x-6 gap-y-8 sm:grid-cols-4 md:grid-cols-6">
                  {pageItems.map((entry, idx) => {
                    const m = entry.manifest;
                    const pinned = pinnedIds.includes(m.id);
                    return (
                      <motion.div
                        key={m.id}
                        initial={reduceMotion ? false : { opacity: 0, scale: 0.62, y: 26 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={
                          reduceMotion
                            ? undefined
                            : { opacity: 0, scale: 0.72, y: 20, transition: { duration: 0.2, ease: EASE_APPLE } }
                        }
                        transition={pickTransition(reduceMotion, {
                          ...SPRING_WINDOW,
                          delay: Math.min(idx * 0.03, 0.24),
                        })}
                        className="group relative flex flex-col items-center"
                      >
                        <motion.button
                          type="button"
                          data-testid={`launchpad-app-${m.id}`}
                          whileHover={reduceMotion ? undefined : { scale: 1.09, y: -4 }}
                          whileTap={reduceMotion ? undefined : { scale: 0.93 }}
                          transition={pickTransition(reduceMotion, SPRING_POPOVER)}
                          onClick={() => core.launchApp(m.id)}
                          className="swhi-focus-ring flex flex-col items-center gap-2 rounded-2xl p-2"
                        >
                          <AppIcon icon={m.icon} name={m.name} size={68} accentColor={m.accentColor} />
                          <span className="max-w-[104px] truncate text-xs font-medium text-white drop-shadow">
                            {m.name}
                          </span>
                        </motion.button>
                        <button
                          type="button"
                          aria-label={pinned ? `取消固定 ${m.name}` : `固定 ${m.name} 到程序坞`}
                          title={pinned ? '取消固定到程序坞' : '固定到程序坞'}
                          onClick={(e) => {
                            e.stopPropagation();
                            workspace.togglePinApp(m.id);
                          }}
                          className="absolute right-2 top-1 rounded-full bg-black/50 p-1 text-white/75 opacity-0 transition-opacity hover:bg-black/80 hover:text-white group-focus-within:opacity-100 group-hover:opacity-100"
                        >
                          {pinned ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
                        </button>
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </div>

            {totalPages > 1 && (
              <div className="mt-4 flex justify-center gap-2">
                {Array.from({ length: totalPages }).map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    aria-label={`第 ${i + 1} 页`}
                    onClick={() => setPage(i)}
                    className={`h-2 w-2 rounded-full transition-all ${
                      i === safePage ? 'scale-125 bg-white' : 'bg-white/40 hover:bg-white/75'
                    }`}
                  />
                ))}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
