import React, { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from '@swhi/system-ui/motion';
import { CloseButton, Input } from '@swhi/system-ui';
import { Sparkles } from '@swhi/system-ui/icons';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { useShellPanelFocus } from '../desktop/useShellPanelFocus';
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
  useShellPanelFocus(open, panelRef);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('[data-overlay-trigger]')) return;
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
          id="intelligence-panel"
          role="dialog"
          aria-modal="false"
          aria-label="SWHI 智能助手（尚未开放）"
          tabIndex={-1}
          data-testid="intelligence-panel"
          initial={reduceMotion ? false : { opacity: 0, y: -10, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduceMotion ? undefined : { opacity: 0, y: -8, scale: 0.95 }}
          transition={pickTransition(reduceMotion, SPRING_POPOVER)}
          className="swhi-glass-regular fixed right-3 top-9 z-[680] w-[360px] max-w-[calc(100vw-24px)] rounded-3xl p-4 text-foreground outline-none"
          style={{ transformOrigin: 'top right', willChange: 'transform, opacity' }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-soft">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <div className="text-control font-semibold text-foreground">SWHI 智能助手</div>
                <div className="text-supporting font-medium text-warning">暂未开放</div>
              </div>
            </div>
            <CloseButton
              size="md"
              aria-label="关闭智能助手面板"
              onClick={() => core.setOverlay('none')}
            />
          </div>

          {/* Bounded Context Reference Preview */}
          <div className="mt-3 rounded-2xl border border-foreground/[0.08] bg-white/60 p-3 text-supporting dark:border-white/[0.10] dark:bg-white/[0.06]">
            <div className="font-semibold text-foreground">当前上下文</div>
            {activeContext ? (
              <div className="mt-1.5 space-y-0.5 text-muted-foreground" data-testid="intelligence-context-preview">
                <div>应用：{activeContext.appId}</div>
                <div>类型：{activeContext.context.type}</div>
                <div>标识：{activeContext.context.id}</div>
                {activeContext.context.label && <div>标题：{activeContext.context.label}</div>}
              </div>
            ) : (
              <div className="mt-1 text-muted-foreground">暂无活动窗口上下文</div>
            )}
          </div>

          <div className="mt-3">
            <Input
              type="text"
              inputSize="sm"
              disabled
              value=""
              placeholder="智能对话暂未开放"
              aria-label="智能对话暂未开放"
            />
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
};
