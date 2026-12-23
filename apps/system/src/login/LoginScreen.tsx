import React, { useEffect, useRef, useState } from 'react';
import { motion } from '@swhi/system-ui/motion';
import { BrandLogo, Button, Input } from '@swhi/system-ui';
import { ThemeAuthMascot, WallpaperLayer } from '@swhi/system-ui/desktop-themes';
import { Eye, EyeOff, Lock, LogIn } from '@swhi/system-ui/icons';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { PlatformApiError } from '../services/platform-api-client';
import { AUTH_DARK_SURFACE_STYLE } from './auth-surface';

export const LoginScreen: React.FC = () => {
  const workspace = useWorkspace();
  const themeId = useWorkspaceSnapshot((s) => s.preferences.themeId);
  const frameMascotEnabled = useWorkspaceSnapshot((s) => s.preferences.immersion.frameMascotEnabled);
  const highContrast = useWorkspaceSnapshot((s) => s.preferences.accessibility.highContrast);
  const resolvedTheme = useWorkspaceSnapshot((s) => s.resolvedTheme);
  const reduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const reduceTransparency = useWorkspaceSnapshot(
    (s) => s.preferences.accessibility.reduceTransparency || s.preferences.material === 'solid'
  );
  const banner = useWorkspaceSnapshot((s) => s.bannerMessage);

  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const passwordInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!login.trim() || !password) {
      setError('请输入员工账号与密码');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await workspace.login(login.trim(), password);
    } catch (err) {
      if (err instanceof PlatformApiError) {
        setError(err.message);
      } else {
        setError('无法连接认证服务，请稍后重试');
      }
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
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });

  const authMascotMode = error
    ? 'confused'
    : submitting
      ? 'happy'
      : passwordFocused || password.length > 0
        ? showPassword
          ? 'peek'
          : 'cover'
        : 'idle';
  const authGazeX = Math.max(-0.85, Math.min(0.85, (login.length / 16) * 1.6 - 0.8));

  return (
    <div className="relative flex h-screen w-screen flex-col items-center justify-between overflow-hidden px-4 py-12 text-white">
      <WallpaperLayer themeId={themeId} resolvedTheme={resolvedTheme} reduceMotion={reduceMotion} />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(6,10,20,0.28) 0%, rgba(6,10,20,0.08) 40%, rgba(6,10,20,0.48) 100%)',
        }}
      />

      {/* Top Date & Clock (ThanasOS LockScreen atmospheric typography) */}
      <motion.div
        initial={reduceMotion ? false : { opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45 }}
        className="relative z-10 mt-4 text-center"
      >
        <div className="text-control font-medium tracking-wide text-white/85">{dateLabel}</div>
        <div className="tabular mt-1 text-7xl font-extralight tracking-tight text-white drop-shadow-md sm:text-8xl">
          {clock}
        </div>
      </motion.div>

      {/* Enterprise Sign-in Card */}
      <motion.div
        initial={reduceMotion ? false : { opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.4, delay: 0.08 }}
        className="relative z-10 w-full max-w-[380px]"
      >
        <ThemeAuthMascot
          themeId={themeId}
          mode={authMascotMode}
          gazeX={authGazeX}
          enabled={frameMascotEnabled}
          reduceMotion={reduceMotion}
          highContrast={highContrast}
        />
        <div
          data-testid="login-card"
          data-reduce-transparency={reduceTransparency ? 'true' : undefined}
          style={AUTH_DARK_SURFACE_STYLE}
          className={`dark rounded-3xl border p-6 text-white shadow-2xl ${
            reduceTransparency
              ? 'border-white/20 bg-[#1c1c1e]'
              : 'border-white/15 bg-[#1c1c1e]/78 backdrop-blur-2xl'
          }`}
        >
          <div className="mb-5 flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white p-1.5 shadow-lg ring-1 ring-black/10">
              <BrandLogo className="h-full w-full" aria-label="InupediaOS 标识" />
            </div>
            <div>
              <h1 className="text-section-title font-semibold tracking-tight text-white">InupediaOS</h1>
              <p className="text-supporting text-white/70">SWHI 企业数字工作空间</p>
            </div>
          </div>

          {banner && (
            <div
              role="status"
              className="mb-4 rounded-xl border border-warning/30 bg-warning-soft px-3 py-2 text-supporting text-warning"
            >
              {banner.text}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5" aria-label="员工登录表单">
            <div className="space-y-1.5">
              <label htmlFor="swhi-login-account" className="block text-supporting font-medium text-white/80">
                账号
              </label>
              <Input
                id="swhi-login-account"
                name="login"
                autoComplete="username"
                autoFocus
                placeholder="输入员工登录账号"
                value={login}
                onChange={(e) => {
                  setLogin(e.target.value);
                  if (error) setError(null);
                }}
                disabled={submitting}
                className="border-white/20 bg-black/30 text-white placeholder:text-white/45"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="swhi-login-password" className="block text-supporting font-medium text-white/80">
                密码
              </label>
              <div className="relative">
                <Input
                  ref={passwordInputRef}
                  id="swhi-login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="输入密码"
                  value={password}
                  onFocus={() => setPasswordFocused(true)}
                  onBlur={() => setPasswordFocused(false)}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  disabled={submitting}
                  className="border-white/20 bg-black/30 pr-10 text-white placeholder:text-white/45"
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
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-danger/30 bg-danger-soft px-3 py-2 text-supporting text-danger"
              >
                {error}
              </div>
            )}

            <Button
              type="submit"
              size="lg"
              disabled={submitting}
              className="mt-1 w-full rounded-xl bg-primary text-white hover:bg-primary/90"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              {submitting ? '正在验证身份…' : '登录工作空间'}
            </Button>
          </form>
        </div>
      </motion.div>

      <footer className="relative z-10 flex items-center gap-2 text-supporting text-white/65">
        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
        <span>InupediaOS · Designed &amp; Developed by Inupedia</span>
      </footer>
    </div>
  );
};
