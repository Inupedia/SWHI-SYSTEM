import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { selectGrantedApps } from '@swhi/system-core';
import { AppIcon } from '@swhi/system-ui';
import {
  ArrowRight,
  LayoutGrid,
  Lock,
  LogOut,
  Minimize2,
  Moon,
  RefreshCw,
  Search,
  Settings,
  Sun,
} from 'lucide-react';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { EASE_APPLE, SPRING_POPOVER, pickTransition } from '../motion/tokens';

interface SpotlightResultItem {
  id: string;
  kind: 'app' | 'command';
  title: string;
  subtitle: string;
  keywords: string[];
  iconToken?: string;
  accentColor?: string;
  Icon?: React.ComponentType<{ className?: string }>;
  execute: () => void;
}

export const SpotlightOverlay: React.FC = () => {
  const core = useSystemCore();
  const workspace = useWorkspace();
  const open = useSystemSelector((s) => s.activeOverlay === 'spotlight');
  const catalog = useSystemSelector((s) => s.catalog);
  const resolvedTheme = useWorkspaceSnapshot((s) => s.resolvedTheme);
  const reduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const prevFocusedRef = useRef<HTMLElement | null>(null);

  const allItems = useMemo<SpotlightResultItem[]>(() => {
    const granted = selectGrantedApps({
      catalog,
      instances: {},
      windows: {},
      focusedWindowId: null,
      nextZIndex: 20,
      workArea: core.getState().workArea,
      activeOverlay: 'spotlight',
      settingsOpen: false,
      activeContext: null,
    });

    const appItems: SpotlightResultItem[] = granted.map((entry) => ({
      id: `app:${entry.manifest.id}`,
      kind: 'app',
      title: entry.manifest.name,
      subtitle: entry.manifest.description || entry.manifest.id,
      keywords: [entry.manifest.name, entry.manifest.id, entry.manifest.description, ...entry.manifest.aliases],
      iconToken: entry.manifest.icon,
      accentColor: entry.manifest.accentColor,
      execute: () => {
        core.launchApp(entry.manifest.id);
      },
    }));

    const commands: SpotlightResultItem[] = [
      {
        id: 'cmd:settings',
        kind: 'command',
        title: '系统设置',
        subtitle: '外观、壁纸、程序坞与账户会话配置',
        keywords: ['设置', 'shezhi', 'settings', 'preferences', '偏好', '主题', '壁纸'],
        Icon: Settings,
        execute: () => {
          core.setOverlay('none');
          core.setSettingsOpen(true);
        },
      },
      {
        id: 'cmd:launchpad',
        kind: 'command',
        title: '打开启动台',
        subtitle: '浏览全部已授权业务应用',
        keywords: ['启动台', 'qidongtai', 'launchpad', 'apps', '应用'],
        Icon: LayoutGrid,
        execute: () => core.setOverlay('launchpad'),
      },
      {
        id: 'cmd:toggle-theme',
        kind: 'command',
        title: resolvedTheme === 'dark' ? '切换为浅色外观' : '切换为深色外观',
        subtitle: '立即切换系统主题并持久化至用户偏好',
        keywords: ['主题', 'zhuti', 'theme', 'dark', 'light', '深色', '浅色'],
        Icon: resolvedTheme === 'dark' ? Sun : Moon,
        execute: () => {
          workspace.updatePreferences((prev) => ({
            ...prev,
            theme: resolvedTheme === 'dark' ? 'light' : 'dark',
          }));
          core.setOverlay('none');
        },
      },
      {
        id: 'cmd:show-desktop',
        kind: 'command',
        title: '显示桌面',
        subtitle: '最小化全部已打开窗口',
        keywords: ['桌面', 'zhuomian', 'desktop', 'minimize', '最小化'],
        Icon: Minimize2,
        execute: () => {
          core.minimizeAllWindows();
          core.setOverlay('none');
        },
      },
      {
        id: 'cmd:refresh-catalog',
        kind: 'command',
        title: '刷新应用目录',
        subtitle: '向平台服务同步最新授权应用',
        keywords: ['刷新', 'shuaxin', 'refresh', 'catalog', '同步'],
        Icon: RefreshCw,
        execute: () => {
          void workspace.refreshCatalog();
          core.setOverlay('none');
        },
      },
      {
        id: 'cmd:lock',
        kind: 'command',
        title: '锁定屏幕',
        subtitle: '服务端锁定当前会话，需密码重新解锁',
        keywords: ['锁屏', 'suoping', 'lock', 'privacy'],
        Icon: Lock,
        execute: () => {
          core.setOverlay('none');
          void workspace.lock();
        },
      },
      {
        id: 'cmd:logout',
        kind: 'command',
        title: '退出登录',
        subtitle: '撤销当前会话并清理本地敏感状态',
        keywords: ['退出', 'tuichu', 'logout', 'signout'],
        Icon: LogOut,
        execute: () => {
          core.setOverlay('none');
          void workspace.logout();
        },
      },
    ];

    return [...appItems, ...commands];
  }, [catalog, core, workspace, resolvedTheme]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems.slice(0, 8);
    return allItems.filter((item) =>
      item.keywords.some((kw) => kw.toLowerCase().includes(q))
    );
  }, [allItems, query]);

  useEffect(() => {
    if (open) {
      prevFocusedRef.current = document.activeElement as HTMLElement | null;
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 40);
    } else if (prevFocusedRef.current) {
      prevFocusedRef.current.focus?.();
      prevFocusedRef.current = null;
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        core.setOverlay('none');
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => Math.min(Math.max(0, results.length - 1), i + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter' && results[activeIndex]) {
        e.preventDefault();
        results[activeIndex]!.execute();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, results, activeIndex, core]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="spotlight-root"
          role="dialog"
          aria-modal="true"
          aria-label="Spotlight 全局搜索"
          data-testid="spotlight-overlay"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 1, pointerEvents: 'none', transition: { duration: reduceMotion ? 0.01 : 0.24 } }}
          className="fixed inset-0 z-[650] flex items-start justify-center px-4 pt-[16vh]"
        >
          {/* Separate opacity-only backdrop so GPU never stalls on frame 1 */}
          <motion.div
            aria-hidden="true"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0 }}
            transition={pickTransition(reduceMotion, { duration: 0.24, ease: EASE_APPLE })}
            onClick={() => core.setOverlay('none')}
            className="absolute inset-0"
            style={{
              background: 'rgba(6, 10, 18, 0.26)',
              backdropFilter: 'blur(14px) saturate(140%)',
              WebkitBackdropFilter: 'blur(14px) saturate(140%)',
              willChange: 'opacity',
            }}
          />

          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: -22, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              reduceMotion
                ? undefined
                : { opacity: 0, y: -12, scale: 0.95, transition: { duration: 0.16, ease: EASE_APPLE } }
            }
            transition={pickTransition(reduceMotion, SPRING_POPOVER)}
            onClick={(e) => e.stopPropagation()}
            className="swhi-glass-strong relative z-10 w-full max-w-2xl overflow-hidden rounded-[26px] text-foreground"
            style={{ transformOrigin: 'top center', willChange: 'transform, opacity' }}
          >
            <div className="flex h-[58px] items-center gap-3 px-5">
              <Search className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索已授权应用或系统命令…（支持中英文/拼音）"
                aria-label="Spotlight 搜索框"
                data-testid="spotlight-input"
                className="flex-1 bg-transparent text-base text-foreground placeholder:text-muted-foreground focus:outline-none"
              />
              <kbd className="rounded-md border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground">
                ESC
              </kbd>
            </div>

            <div className="max-h-[52vh] overflow-y-auto border-t border-border p-2">
              {results.length === 0 ? (
                <div className="px-4 py-6 text-center text-sm text-muted-foreground">
                  未找到与「{query}」匹配的已授权应用或系统命令
                </div>
              ) : (
                <ul role="listbox" aria-label="搜索结果" className="space-y-0.5">
                  {results.map((item, idx) => {
                    const active = idx === activeIndex;
                    return (
                      <li key={item.id} role="option" aria-selected={active}>
                        <button
                          type="button"
                          data-testid={`spotlight-item-${item.id}`}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => item.execute()}
                          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors ${
                            active
                              ? 'bg-primary text-primary-foreground'
                              : 'text-foreground hover:bg-secondary/70'
                          }`}
                        >
                          {item.iconToken ? (
                            <AppIcon
                              icon={item.iconToken}
                              name={item.title}
                              size={34}
                              accentColor={item.accentColor}
                            />
                          ) : item.Icon ? (
                            <div
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                active ? 'bg-white/20' : 'bg-secondary'
                              }`}
                            >
                              <item.Icon className="h-4 w-4" />
                            </div>
                          ) : null}
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-medium">{item.title}</div>
                            <div
                              className={`truncate text-xs ${
                                active ? 'text-primary-foreground/80' : 'text-muted-foreground'
                              }`}
                            >
                              {item.subtitle}
                            </div>
                          </div>
                          <span
                            className={`text-[10px] uppercase tracking-wider ${
                              active ? 'text-primary-foreground/75' : 'text-muted-foreground'
                            }`}
                          >
                            {item.kind === 'app' ? '应用' : '命令'}
                          </span>
                          <ArrowRight
                            className={`h-4 w-4 ${active ? 'opacity-100' : 'opacity-0'}`}
                            aria-hidden="true"
                          />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
