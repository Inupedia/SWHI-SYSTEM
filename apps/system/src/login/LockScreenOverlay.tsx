import React, { useEffect, useRef, useState } from 'react';
import { useModalFocusTrap } from '../desktop/useModalFocusTrap';
import { motion } from '@swhi/system-ui/motion';
import {
  Button,
  EASE_APPLE,
  Input,
  MOTION_DURATIONS,
  REDUCED_OPACITY_TRANSITION,
  motionTransitions,
  useEffectiveReduceMotion,
  type BotAvatarActionTrigger,
  type BotAvatarExpression,
} from '@swhi/system-ui';
import { WallpaperLayer } from '@swhi/system-ui/desktop-themes';
import { Eye, EyeOff, Lock, LogOut, Unlock } from '@swhi/system-ui/icons';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { PlatformApiError } from '../services/platform-api-client';
import { AUTH_DARK_SURFACE_STYLE } from './auth-surface';
import { AuthCardAvatarMedallion } from './AuthCardAvatarMedallion';

export const LockScreenOverlay: React.FC = () => {
  const workspace = useWorkspace();
  const user = useWorkspaceSnapshot((s) => s.session?.user ?? null);
  const themeId = useWorkspaceSnapshot((s) => s.preferences.themeId);
  const resolvedTheme = useWorkspaceSnapshot((s) => s.resolvedTheme);
  const prefReduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const systemReduceMotion = useEffectiveReduceMotion();
  const reduceMotion = systemReduceMotion || prefReduceMotion;
  const reduceTransparency = useWorkspaceSnapshot(
    (s) => s.preferences.accessibility.reduceTransparency || s.preferences.material === 'solid'
  );

  const [password, setPassword] = useState('');
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [botAction, setBotAction] = useState<BotAvatarActionTrigger | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  useModalFocusTrap(true, rootRef);

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError('请输入密码以解锁');
      setBotAction((prev) => ({ name: 'shake', seq: (prev?.seq ?? 0) + 1 }));
      return;
    }
    setSubmitting(true);
    setError(null);
    setBotAction((prev) => ({ name: 'nod', seq: (prev?.seq ?? 0) + 1 }));
    try {
      await workspace.unlock(password);
      setPassword('');
    } catch (err) {
      if (err instanceof PlatformApiError) {
        setError(err.message);
      } else {
        setError('解锁失败，请稍后重试');
      }
      setBotAction((prev) => ({ name: 'shake', seq: (prev?.seq ?? 0) + 1 }));
      window.requestAnimationFrame(() => {
        passwordInputRef.current?.focus();
        passwordInputRef.current?.select();
      });
    } finally {
      setSubmitting(false);
    }
  };

  const clock = now.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const dateLabel = now.toLocaleDateString('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });

  const passwordPrivacyActive = passwordFocused || password.length > 0;
  const botExpression: BotAvatarExpression = error
    ? 'angry'
    : submitting
      ? 'happy'
      : passwordPrivacyActive && !showPassword
        ? 'shy'
        : 'neutral';
  const botPose: readonly [number, number] | null =
    passwordPrivacyActive && !error && !submitting
      ? showPassword
        ? [0, 8]
        : [15, -10]
      : null;

  return (
    <motion.div
      ref={rootRef}
      id="lock-screen"
      role="dialog"
      aria-modal="true"
      aria-label="应用隐私锁屏"
      tabIndex={-1}
      initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -18, scale: 1.01 }}
      animate={{
        opacity: 1,
        y: 0,
        scale: 1,
        transition: reduceMotion
          ? REDUCED_OPACITY_TRANSITION
          : { duration: MOTION_DURATIONS.view, ease: EASE_APPLE },
      }}
      exit={
        reduceMotion
          ? { opacity: 0, transition: REDUCED_OPACITY_TRANSITION }
          : { opacity: 0, y: -12, transition: motionTransitions.dismiss }
      }
      className="fixed inset-0 z-[var(--z-lock)] flex flex-col items-center justify-between overflow-hidden px-4 py-12 text-white outline-none"
    >
      <WallpaperLayer themeId={themeId} resolvedTheme={resolvedTheme} reduceMotion={reduceMotion} />
      <div
        className={`pointer-events-none absolute inset-0 ${
          reduceTransparency ? 'bg-black/80' : 'bg-black/45 backdrop-blur-xl'
        }`}
      />

      <div className="relative z-10 mt-6 text-center">
        <div className="text-control font-medium text-white/80">{dateLabel}</div>
        <div className="tabular mt-1 text-7xl font-extralight tracking-tight text-white">{clock}</div>
      </div>

      <div className="relative z-10 mt-10 w-full max-w-[360px]">
        <AuthCardAvatarMedallion
          avatar={user?.avatar}
          displayName={user?.displayName}
          seed={user?.id || user?.login}
          allowMonogramFallback
          reduceTransparency={reduceTransparency}
          botExpression={botExpression}
          botPose={botPose}
          botAction={botAction}
          testId="lock-avatar-medallion"
        />
        <div
          data-testid="lock-screen-card"
          data-reduce-transparency={reduceTransparency ? 'true' : undefined}
          style={AUTH_DARK_SURFACE_STYLE}
          className={`dark rounded-3xl border px-6 pb-6 pt-15 text-white shadow-2xl ${
            reduceTransparency
              ? 'border-white/20 bg-[#1c1c1e]'
              : 'border-white/15 bg-[#1c1c1e]/80 backdrop-blur-2xl'
          }`}
        >
          <div className="mb-4 flex flex-col items-center text-center">
            <div className="text-section-title font-semibold">{user?.displayName ?? '当前用户'}</div>
            {user && (
              <div className="mt-0.5 text-caption text-white/60">
                @{user.enterpriseLogin ?? user.login}
              </div>
            )}
            <div className="mt-1 flex items-center gap-1.5 text-supporting text-white/65">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>InupediaOS 隐私锁屏 · 服务端会话已锁定</span>
            </div>
          </div>

          <form onSubmit={handleUnlock} className="space-y-3">
            <div className="relative">
              <Input
                ref={passwordInputRef}
                id="swhi-unlock-password"
                type={showPassword ? 'text' : 'password'}
                autoFocus
                autoComplete="current-password"
                placeholder="输入密码重新验证身份"
                aria-label="解锁密码"
                value={password}
                onFocus={() => setPasswordFocused(true)}
                onBlur={() => setPasswordFocused(false)}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                disabled={submitting}
                className="border-white/20 bg-black/35 pr-10 text-white placeholder:text-white/45"
              />
              <button
                type="button"
                aria-label={showPassword ? '隐藏密码' : '显示密码'}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((v) => !v)}
                disabled={submitting}
                className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-white/65 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
              >
                {showPassword ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
              </button>
            </div>
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-1.5 text-supporting text-danger"
              >
                {error}
              </div>
            )}
            <Button type="submit" disabled={submitting} className="w-full rounded-xl">
              <Unlock className="h-4 w-4" aria-hidden="true" />
              {submitting ? '正在验证…' : '解锁工作空间'}
            </Button>
          </form>

          <div className="mt-4 flex justify-center border-t border-white/15 pt-3">
            <Button
              type="button"
              variant="ghost"
              size="md"
              onClick={() => void workspace.logout()}
              className="text-supporting text-white/75 hover:bg-white/10 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              退出当前账号
            </Button>
          </div>
        </div>
      </div>

      <div className="relative z-10 text-supporting text-white/60">
        InupediaOS · by Inupedia · 锁屏仅保护本工作空间会话，不替代操作系统锁屏
      </div>
    </motion.div>
  );
};
