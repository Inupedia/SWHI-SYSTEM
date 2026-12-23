import React from 'react';
import type { UserAvatarSpec } from '@swhi/system-contracts';
import {
  BrandLogo,
  cn,
  UserAvatar,
  type BotAvatarActionTrigger,
  type BotAvatarExpression,
} from '@swhi/system-ui';

export interface AuthCardAvatarMedallionProps {
  /** Custom avatar to show (bot / waterline, or monogram on LockScreen). Null falls back to BrandLogo. */
  avatar?: UserAvatarSpec | null;
  /** Optional display name (used on LockScreen for monogram/a11y; omitted on unauthenticated LoginScreen). */
  displayName?: string | null;
  /** Optional seed for deterministic monogram tone on LockScreen. */
  seed?: string | null;
  /** When true, always renders UserAvatar (including monogram) instead of falling back to BrandLogo. */
  allowMonogramFallback?: boolean;
  reduceTransparency?: boolean;
  botExpression?: BotAvatarExpression;
  botPose?: readonly [number, number] | null;
  botAction?: BotAvatarActionTrigger | null;
  testId?: string;
}

/**
 * Top-center circular avatar medallion that protrudes as a crisp semicircle dome
 * above the Login / Lock card's upper border while keeping the full circular avatar
 * cleanly framed inside.
 */
export const AuthCardAvatarMedallion: React.FC<AuthCardAvatarMedallionProps> = ({
  avatar,
  displayName,
  seed,
  allowMonogramFallback = false,
  reduceTransparency = false,
  botExpression = 'neutral',
  botPose = null,
  botAction = null,
  testId = 'auth-avatar-medallion',
}) => {
  const showAvatar =
    (avatar != null && avatar.kind !== 'monogram') ||
    (allowMonogramFallback && Boolean(displayName));

  return (
    <div
      data-testid={testId}
      data-medallion-mode={showAvatar ? (avatar?.kind ?? 'monogram') : 'brand'}
      className={cn(
        'dark pointer-events-auto absolute left-1/2 top-0 z-20 flex size-24 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border p-1.5 shadow-2xl transition-transform duration-300',
        reduceTransparency
          ? 'border-white/25 bg-card'
          : 'border-white/20 bg-card/90 backdrop-blur-2xl'
      )}
    >
      <div className="relative size-full overflow-hidden rounded-full ring-1 ring-white/20">
        {showAvatar ? (
          <UserAvatar
            avatar={avatar}
            displayName={displayName ?? '用户'}
            seed={seed ?? displayName ?? 'swhi-user'}
            interactive="page"
            botExpression={botExpression}
            botPose={botPose}
            botIdle={[8, -4]}
            botAction={botAction}
            className="size-full text-page-title"
          />
        ) : (
          <div
            data-testid="auth-medallion-brand"
            className="flex size-full items-center justify-center rounded-full bg-white p-3 shadow-inner"
          >
            <BrandLogo className="size-full" aria-label="InupediaOS 标识" />
          </div>
        )}
      </div>
    </div>
  );
};
