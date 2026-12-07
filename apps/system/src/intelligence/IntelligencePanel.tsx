import React, { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ShieldAlert, Sparkles, X } from 'lucide-react';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { SPRING_POPOVER, pickTransition } from '../motion/tokens';

/**
 * System-level built-in Intelligence entry (plan.md §1.2, §8.1, §10, T20).
 *  - Strictly NOT registered in App Registry, Dock business list, or Launchpad.
 *  - Makes ZERO LLM / external model network requests in Phase 1.
 *  - Only previews bounded WorkspaceContextRef if published by the active window.
 */
export const IntelligencePanel: React.FC = () => {
  const core = useSystemCore();
  const open = useSystemSelector((s) => s.activeOverlay === 'intelligence');
  const activeContext = useSystemSelector((s) => s.activeContext);
  const reduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        core.setOverlay('none');
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') core.setOverlay('none');
    };
    const t = window.setTimeout(() => document.addEventListener('mousedown', onDown), 0);
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, core]);

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          ref={panelRef}
          role="dialog"
          aria-label="SWHI 智能助手（尚未开放）"
          data-testid="intelligence-panel"
          initial={reduceMotion ? false : { opacity: 0, y: -10, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduceMotion ? undefined : { opacity: 0, y: -8, scale: 0.95 }}
          transition={pickTransition(reduceMotion, SPRING_POPOVER)}
          className="swhi-glass-strong fixed right-3 top-9 z-[680] w-[360px] max-w-[calc(100vw-24px)] rounded-3xl p-4 text-foreground"
          style={{ transformOrigin: 'top right', willChange: 'transform, opacity' }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-400 via-indigo-500 to-purple-500 text-white shadow">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <div className="text-sm font-semibold">SWHI 智能助手</div>
                <div className="text-[11px] font-medium text-amber-500 dark:text-amber-300">
                  当前阶段尚未开放
                </div>
              </div>
            </div>
            <button
              type="button"
              aria-label="关闭智能助手面板"
              onClick={() => core.setOverlay('none')}
              className="rounded-lg p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 rounded-2xl border border-border bg-secondary/50 p-3 text-xs leading-relaxed text-muted-foreground">
            <div className="flex items-center gap-1.5 font-semibold text-foreground">
              <ShieldAlert className="h-3.5 w-3.5 text-primary" />
              <span>第一阶段（Phase 1）安全说明</span>
            </div>
            <p className="mt-1.5">
              此入口为系统级预留能力，不属于业务应用目录。当前未接入任何大模型、RAG 或 Agent
              执行服务，不会发送任何外部模型网络请求。
            </p>
            <p className="mt-1.5">
              后续将经企业统一模型网关与受控沙箱（Agent Host）接入，并严格遵循分级授权与审计策略。
            </p>
          </div>

          {/* Bounded Context Reference Preview (read-only, never raw business files) */}
          <div className="mt-3 rounded-2xl border border-border bg-card/70 p-3 text-xs">
            <div className="font-semibold text-foreground">当前活动上下文引用（只读预览）</div>
            {activeContext ? (
              <div className="mt-1.5 space-y-0.5 text-muted-foreground" data-testid="intelligence-context-preview">
                <div>来源应用：{activeContext.appId}</div>
                <div>类型：{activeContext.context.type}</div>
                <div>标识：{activeContext.context.id}</div>
                {activeContext.context.label && <div>标题：{activeContext.context.label}</div>}
              </div>
            ) : (
              <div className="mt-1 text-muted-foreground">暂无活动窗口发布的受控上下文引用</div>
            )}
          </div>

          <div className="mt-3">
            <input
              type="text"
              disabled
              value=""
              placeholder="智能对话尚未开放（无模型请求）"
              aria-label="智能对话尚未开放"
              className="w-full cursor-not-allowed rounded-xl border border-border bg-muted/60 px-3 py-2 text-xs text-muted-foreground"
            />
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
};
