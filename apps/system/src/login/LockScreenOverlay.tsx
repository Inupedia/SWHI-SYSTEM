import React, { useEffect, useRef, useState } from 'react';
import { useModalFocusTrap } from '../desktop/useModalFocusTrap';
import { motion } from '@swhi/system-ui/motion';
import { BrandLogo, Button, Input, WallpaperLayer } from '@swhi/system-ui';
import { Lock, LogOut, Unlock } from '@swhi/system-ui/icons';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { PlatformApiError } from '../services/platform-api-client';

export const LockScreenOverlay: React.FC = () => {
  const workspace = useWorkspace();
  const user = useWorkspaceSnapshot((s) => s.session?.user ?? null);
  const wallpaperId = useWorkspaceSnapshot((s) => s.preferences.wallpaperId);
  const reduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);

  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const rootRef = useRef<HTMLDivElement>(null);
  useModalFocusTrap(true, rootRef);

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError('请输入密码以解锁');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await workspace.unlock(password);
      setPassword('');
    } catch (err) {
      if (err instanceof PlatformApiError) {
        setError(err.message);
      } else {
        setError('解锁失败，请稍后重试');
      }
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

  return (
    <motion.div
      ref={rootRef}
      id="lock-screen"
      role="dialog"
      aria-modal="true"
      aria-label="应用隐私锁屏"
      tabIndex={-1}
      initial={reduceMotion ? false : { opacity: 0, y: -24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className="fixed inset-0 z-[900] flex flex-col items-center justify-between overflow-hidden px-4 py-12 text-white outline-none"
    >
      <WallpaperLayer wallpaperId={wallpaperId} />
      <div className="pointer-events-none absolute inset-0 bg-black/45 backdrop-blur-xl" />

      <div className="relative z-10 mt-6 text-center">
        <div className="text-control font-medium text-white/80">{dateLabel}</div>
        <div className="tabular mt-1 text-7xl font-extralight tracking-tight text-white">{clock}</div>
      </div>

      <div className="relative z-10 w-full max-w-[360px] rounded-3xl border border-white/15 bg-[#12151d]/80 p-6 text-white shadow-2xl backdrop-blur-2xl">
        <div className="mb-4 flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white p-2 shadow-lg ring-1 ring-white/25">
            <BrandLogo className="h-full w-full" aria-label="InupediaOS 标识" />
          </div>
          <div className="mt-2.5 text-section-title font-semibold">{user?.displayName ?? '当前用户'}</div>
          <div className="mt-0.5 flex items-center gap-1.5 text-supporting text-white/65">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>InupediaOS 隐私锁屏 · 服务端会话已锁定</span>
          </div>
        </div>

        <form onSubmit={handleUnlock} className="space-y-3">
          <Input
            id="swhi-unlock-password"
            type="password"
            autoFocus
            autoComplete="current-password"
            placeholder="输入密码重新验证身份"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={submitting}
            className="border-white/20 bg-black/35 text-white placeholder:text-white/45"
          />
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-400/40 bg-red-500/20 px-3 py-1.5 text-supporting text-red-100"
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
          <button
            type="button"
            onClick={() => void workspace.logout()}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg px-3 py-1.5 text-supporting text-white/75 hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            退出当前账号
          </button>
        </div>
      </div>

      <div className="relative z-10 text-supporting text-white/60">
        InupediaOS · by Inupedia · 锁屏仅保护本工作空间会话，不替代操作系统锁屏
      </div>
    </motion.div>
  );
};
