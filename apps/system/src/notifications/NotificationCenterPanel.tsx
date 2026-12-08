import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from '@swhi/system-ui/motion';
import { Button, CloseButton, Input } from '@swhi/system-ui';
import { Bell, CheckCheck, ExternalLink, Plus, RefreshCw } from '@swhi/system-ui/icons';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { SPRING_DRAWER, pickTransition } from '../motion/tokens';

export const NotificationCenterPanel: React.FC = () => {
  const core = useSystemCore();
  const workspace = useWorkspace();

  const open = useSystemSelector((s) => s.activeOverlay === 'notifications');
  const notifications = useWorkspaceSnapshot((s) => s.notifications);
  const unreadCount = useWorkspaceSnapshot((s) => s.unreadCount);
  const error = useWorkspaceSnapshot((s) => s.notificationsError);
  const reduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const timezone = useWorkspaceSnapshot((s) => s.session?.timezone ?? 'Asia/Shanghai');

  const [composeOpen, setComposeOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    void workspace.refreshNotifications();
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
  }, [open, core, workspace]);

  const now = new Date();
  const clock = now.toLocaleTimeString('zh-CN', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const dateText = now.toLocaleDateString('zh-CN', {
    timeZone: timezone,
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });

  const handleCreateSelfNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setSubmitting(true);
    try {
      await workspace.createNotification({ title: title.trim(), body: body.trim() });
      setTitle('');
      setBody('');
      setComposeOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          ref={panelRef}
          role="dialog"
          aria-label="通知中心"
          data-testid="notification-center-panel"
          initial={reduceMotion ? false : { opacity: 0, x: 28, scale: 0.98 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={reduceMotion ? undefined : { opacity: 0, x: 24, scale: 0.98 }}
          transition={pickTransition(reduceMotion, SPRING_DRAWER)}
          className="swhi-glass-strong fixed right-3 top-9 z-[680] flex max-h-[calc(100vh-110px)] w-[360px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-3xl text-foreground"
          style={{ transformOrigin: 'top right', willChange: 'transform, opacity' }}
        >
          {/* Clock Header */}
          <div className="border-b border-border px-5 pb-3 pt-4 text-center">
            <div className="text-xs text-muted-foreground">{dateText}</div>
            <div className="mt-0.5 text-4xl font-light tracking-tight tabular-nums">{clock}</div>
          </div>

          {/* Action Toolbar */}
          <div className="flex items-center justify-between border-b border-border px-4 py-2 text-xs">
            <span className="font-semibold">
              通知中心 {unreadCount > 0 ? `(${unreadCount} 未读)` : ''}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="新建个人提醒"
                aria-label="新建个人提醒"
                onClick={() => setComposeOpen((o) => !o)}
                className="inline-flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground transition-all duration-150 hover:bg-foreground/10 hover:text-foreground active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
              </button>
              <button
                type="button"
                title="刷新通知"
                aria-label="刷新通知"
                onClick={() => void workspace.refreshNotifications()}
                className="inline-flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground transition-all duration-150 hover:bg-foreground/10 hover:text-foreground active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={2.2} />
              </button>
              {unreadCount > 0 && (
                <button
                  type="button"
                  data-testid="notifications-read-all"
                  onClick={() => void workspace.markAllNotificationsRead()}
                  className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium text-primary transition-colors duration-150 hover:bg-foreground/10"
                >
                  <CheckCheck className="h-3.5 w-3.5" strokeWidth={2.2} />
                  全部已读
                </button>
              )}
              <CloseButton
                size="sm"
                aria-label="关闭通知中心"
                onClick={() => core.setOverlay('none')}
              />
            </div>
          </div>

          {/* Optional Self-Reminder Composer */}
          {composeOpen && (
            <form
              onSubmit={handleCreateSelfNote}
              className="space-y-2 border-b border-border bg-secondary/40 p-3"
            >
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="提醒标题（纯文本）"
                maxLength={80}
                className="h-8 text-xs"
              />
              <Input
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="提醒内容"
                maxLength={280}
                className="h-8 text-xs"
              />
              <div className="flex justify-end gap-1.5">
                <Button size="sm" variant="ghost" type="button" onClick={() => setComposeOpen(false)}>
                  取消
                </Button>
                <Button size="sm" type="submit" disabled={submitting}>
                  发送提醒
                </Button>
              </div>
            </form>
          )}

          {/* Notifications List */}
          <div className="flex-1 overflow-y-auto p-3">
            {error && (
              <div className="mb-2 rounded-xl bg-destructive/15 px-3 py-2 text-xs text-destructive">
                {error}
              </div>
            )}

            {notifications.length === 0 ? (
              <div
                data-testid="notifications-empty"
                className="flex flex-col items-center justify-center py-10 text-center text-muted-foreground"
              >
                <Bell className="h-7 w-7 opacity-40" />
                <div className="mt-2 text-xs font-medium">暂无系统或应用通知</div>
                <div className="mt-1 text-[11px] opacity-75">
                  仅展示真实持久化消息，不显示虚假业务提醒
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {notifications.map((n) => {
                  const unread = !n.readAt;
                  return (
                    <article
                      key={n.id}
                      data-testid={`notification-item-${n.id}`}
                      className={`rounded-2xl border p-3 transition-colors ${
                        unread
                          ? 'border-primary/40 bg-primary/10'
                          : 'border-border bg-secondary/40 opacity-85'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                        <span className="truncate font-semibold uppercase tracking-wide">
                          {n.sourceLabel}
                        </span>
                        <time className="shrink-0 tabular-nums">
                          {new Date(n.createdAt).toLocaleTimeString('zh-CN', {
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: false,
                          })}
                        </time>
                      </div>
                      <h4 className="mt-1 text-xs font-semibold text-foreground">{n.title}</h4>
                      <p className="mt-0.5 break-words text-xs leading-relaxed text-muted-foreground">
                        {n.body}
                      </p>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        {n.action ? (
                          <button
                            type="button"
                            data-testid={`notification-action-${n.id}`}
                            onClick={() => {
                              if (unread) void workspace.markNotificationRead(n.id, true);
                              workspace.openDeepLink(n.action!.appId, n.action!.route);
                              core.setOverlay('none');
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                          >
                            <ExternalLink className="h-3 w-3" />
                            {n.action.label}
                          </button>
                        ) : (
                          <span />
                        )}
                        <button
                          type="button"
                          onClick={() => void workspace.markNotificationRead(n.id, unread)}
                          className="text-[11px] text-muted-foreground hover:text-foreground"
                        >
                          {unread ? '标为已读' : '标为未读'}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
};
