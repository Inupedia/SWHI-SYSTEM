import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from '@swhi/system-ui/motion';
import {
  AnimatedDisclosure,
  Button,
  CloseButton,
  Input,
  MOTION_SPRINGS,
  REDUCED_OPACITY_TRANSITION,
  SPRING_DRAWER,
  ScrollArea,
  motionTransitions,
  pickTransition,
  useEffectiveReduceMotion,
} from '@swhi/system-ui';
import { Bell, CheckCheck, ExternalLink, Plus, RefreshCw } from '@swhi/system-ui/icons';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { useShellPanelFocus } from '../desktop/useShellPanelFocus';

export const NotificationCenterPanel: React.FC = () => {
  const core = useSystemCore();
  const workspace = useWorkspace();

  const open = useSystemSelector((s) => s.activeOverlay === 'notifications');
  const notifications = useWorkspaceSnapshot((s) => s.notifications);
  const unreadCount = useWorkspaceSnapshot((s) => s.unreadCount);
  const error = useWorkspaceSnapshot((s) => s.notificationsError);
  const prefReduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const systemReduceMotion = useEffectiveReduceMotion();
  const reduceMotion = systemReduceMotion || prefReduceMotion;
  const timezone = useWorkspaceSnapshot((s) => s.session?.timezone ?? 'Asia/Shanghai');

  const [composeOpen, setComposeOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [composeError, setComposeError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const panelRef = useRef<HTMLDivElement>(null);
  useShellPanelFocus(open, panelRef);

  useEffect(() => {
    if (!open) {
      setComposeOpen(false);
      setComposeError(null);
      return;
    }
    setNow(new Date());
    const tick = window.setInterval(() => setNow(new Date()), 15_000);
    void workspace.refreshNotifications();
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
      window.clearInterval(tick);
      window.clearTimeout(t);
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, core, workspace]);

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
  const todayKey = now.toLocaleDateString('en-CA', { timeZone: timezone });

  const formatNotificationTime = (iso: string) => {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    const dayKey = dt.toLocaleDateString('en-CA', { timeZone: timezone });
    if (dayKey === todayKey) {
      return dt.toLocaleTimeString('zh-CN', {
        timeZone: timezone,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
    }
    return dt.toLocaleString('zh-CN', {
      timeZone: timezone,
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  };

  const handleCreateSelfNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setSubmitting(true);
    setComposeError(null);
    try {
      await workspace.createNotification({ title: title.trim(), body: body.trim() });
      setTitle('');
      setBody('');
      setComposeOpen(false);
    } catch (err) {
      setComposeError(err instanceof Error ? err.message : '发送提醒失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          ref={panelRef}
          id="notification-center-panel"
          role="dialog"
          aria-modal="false"
          aria-label="通知中心"
          tabIndex={-1}
          data-testid="notification-center-panel"
          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, x: 28, scale: 0.98 }}
          animate={{
            opacity: 1,
            x: 0,
            scale: 1,
            transition: reduceMotion ? REDUCED_OPACITY_TRANSITION : SPRING_DRAWER,
          }}
          exit={
            reduceMotion
              ? { opacity: 0, transition: REDUCED_OPACITY_TRANSITION }
              : { opacity: 0, x: 24, scale: 0.98, transition: motionTransitions.dismiss }
          }
          className="swhi-glass-regular fixed right-3 top-9 z-[680] flex max-h-[calc(100vh-110px)] w-[360px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-3xl text-foreground outline-none"
          style={{ transformOrigin: 'top right', willChange: 'transform, opacity' }}
        >
          {/* Clock Header */}
          <div className="border-b border-foreground/10 px-5 pb-3 pt-4 text-center">
            <div className="text-supporting text-muted-foreground">{dateText}</div>
            <div className="tabular mt-0.5 text-display font-light">{clock}</div>
          </div>

          {/* Action Toolbar */}
          <div className="flex items-center justify-between border-b border-foreground/10 px-4 py-2 text-control">
            <span className="font-semibold">
              通知中心 {unreadCount > 0 ? `(${unreadCount})` : ''}
            </span>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                title="新建提醒"
                aria-label="新建提醒"
                onClick={() => setComposeOpen((o) => !o)}
                className="text-muted-foreground"
              >
                <Plus size={15} />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                title="刷新通知"
                aria-label="刷新通知"
                onClick={() => void workspace.refreshNotifications()}
                className="text-muted-foreground"
              >
                <RefreshCw size={15} />
              </Button>
              {unreadCount > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  data-testid="notifications-read-all"
                  onClick={() => void workspace.markAllNotificationsRead()}
                  className="text-primary"
                >
                  <CheckCheck size={14} />
                  全部已读
                </Button>
              )}
              <CloseButton
                size="sm"
                aria-label="关闭通知中心"
                onClick={() => core.setOverlay('none')}
              />
            </div>
          </div>

          {/* Optional Self-Reminder Composer */}
          <AnimatedDisclosure open={composeOpen} reduceMotion={reduceMotion}>
            <form
              aria-label="新建提醒表单"
              onSubmit={handleCreateSelfNote}
              className="space-y-2 border-b border-border bg-foreground/[0.04] p-3 dark:bg-white/[0.04]"
            >
              <div className="space-y-1">
                <label
                  htmlFor="notification-reminder-title"
                  className="block text-caption font-medium text-muted-foreground"
                >
                  提醒标题
                </label>
                <Input
                  id="notification-reminder-title"
                  inputSize="xs"
                  aria-label="提醒标题"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="提醒标题"
                  maxLength={80}
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="notification-reminder-body"
                  className="block text-caption font-medium text-muted-foreground"
                >
                  提醒内容
                </label>
                <Input
                  id="notification-reminder-body"
                  inputSize="xs"
                  aria-label="提醒内容"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="提醒内容"
                  maxLength={280}
                />
              </div>
              {composeError && (
                <div role="alert" className="rounded-lg bg-danger-soft px-2.5 py-1.5 text-caption text-danger">
                  {composeError}
                </div>
              )}
              <div className="flex justify-end gap-1.5">
                <Button
                  size="xs"
                  variant="ghost"
                  type="button"
                  onClick={() => {
                    setComposeOpen(false);
                    setComposeError(null);
                  }}
                >
                  取消
                </Button>
                <Button size="xs" type="submit" disabled={submitting || !title.trim() || !body.trim()}>
                  {submitting ? '发送中…' : '发送'}
                </Button>
              </div>
            </form>
          </AnimatedDisclosure>

          {/* Notifications List */}
          <ScrollArea className="min-h-0 flex-1" contentClassName="p-3">
            {error && (
              <div
                role="alert"
                data-testid="notifications-error-banner"
                className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-danger/25 bg-danger-soft px-3 py-2 text-supporting text-danger"
              >
                <span className="min-w-0 flex-1 break-words">{error}</span>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  data-testid="notifications-retry"
                  onClick={() => void workspace.refreshNotifications()}
                  className="shrink-0"
                >
                  <RefreshCw size={12} aria-hidden="true" />
                  重试
                </Button>
              </div>
            )}

            {notifications.length === 0 ? (
              <div
                data-testid="notifications-empty"
                className="flex flex-col items-center justify-center py-10 text-center text-muted-foreground"
              >
                <Bell className="h-7 w-7 opacity-40" />
                <div className="mt-2 text-control font-medium">暂无通知</div>
              </div>
            ) : (
              <div className="space-y-2">
                <AnimatePresence initial={false} mode="popLayout">
                  {notifications.map((n) => {
                    const unread = !n.readAt;
                    return (
                      <motion.article
                        key={n.id}
                        layout={reduceMotion ? false : 'position'}
                        initial={reduceMotion ? false : { opacity: 0, x: 20, scale: 0.97 }}
                        animate={{ opacity: 1, x: 0, scale: 1 }}
                        exit={
                          reduceMotion
                            ? { opacity: 0, transition: REDUCED_OPACITY_TRANSITION }
                            : {
                                opacity: 0,
                                x: 48,
                                scale: 0.94,
                                transition: motionTransitions.dismiss,
                              }
                        }
                        transition={pickTransition(reduceMotion, MOTION_SPRINGS.notification)}
                        drag={reduceMotion ? false : 'x'}
                        dragConstraints={{ left: 0, right: 0 }}
                        dragElastic={0.45}
                        onDragEnd={(_event, info) => {
                          if (Math.abs(info.offset.x) >= 72 || Math.abs(info.velocity.x) >= 420) {
                            if (unread) {
                              void workspace.markNotificationRead(n.id, true);
                            }
                          }
                        }}
                        data-testid={`notification-item-${n.id}`}
                        className={`rounded-2xl border p-3 transition-colors ${
                          unread
                            ? 'border-primary/35 bg-primary/12'
                            : 'border-foreground/[0.08] bg-white/60 dark:border-white/[0.10] dark:bg-white/[0.06]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-supporting text-muted-foreground">
                          <span className="truncate font-semibold">{n.sourceLabel}</span>
                          <time className="tabular shrink-0" dateTime={n.createdAt}>
                            {formatNotificationTime(n.createdAt)}
                          </time>
                        </div>
                        <h4 className="mt-1 text-control font-semibold text-foreground">{n.title}</h4>
                        <p className="mt-0.5 break-words text-supporting leading-relaxed text-muted-foreground">
                          {n.body}
                        </p>
                        <div className="mt-2 flex items-center justify-between gap-2">
                          {n.action ? (
                            <Button
                              type="button"
                              variant="link"
                              size="xs"
                              data-testid={`notification-action-${n.id}`}
                              onClick={() => {
                                if (unread) void workspace.markNotificationRead(n.id, true);
                                workspace.openDeepLink(n.action!.appId, n.action!.route);
                                core.setOverlay('none');
                              }}
                              className="h-auto gap-1 px-0 py-0.5 text-supporting font-medium"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              {n.action.label}
                            </Button>
                          ) : (
                            <span />
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            onClick={() => void workspace.markNotificationRead(n.id, unread)}
                            className="h-auto px-1.5 py-0.5 text-supporting text-muted-foreground hover:text-foreground"
                          >
                            {unread ? '标为已读' : '标为未读'}
                          </Button>
                        </div>
                      </motion.article>
                    );
                  })}
                </AnimatePresence>
              </div>
            )}
          </ScrollArea>
        </motion.aside>
      )}
    </AnimatePresence>
  );
};
