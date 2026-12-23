import * as React from 'react';
import type { UserAvatarSpec, WaterlineAvatarSpec } from '@swhi/system-contracts';
import {
  BotAvatarCanvas,
  type BotAvatarActionTrigger,
  type BotAvatarInteractiveMode,
} from '../bot-avatar/BotAvatarCanvas';
import { cn } from '../lib/cn';
import type { BotAvatarExpression } from '../vendor/bot-avatar-core';

// Centers in the original 1536 × 1024 proof. Keep a small inset inside each printed circle.
const portraitCenters: Record<WaterlineAvatarSpec['portrait'], [number, number]> = {
  current: [216, 249], spring: [584, 249], summit: [936, 249], sunset: [1316, 249],
  survey: [216, 634], iris: [584, 634], forest: [936, 634], tide: [1316, 634],
};
const waterlineSheet = new URL('./waterline-v1.webp', import.meta.url).href;

function portraitStyle(portrait: WaterlineAvatarSpec['portrait']): React.CSSProperties {
  const [x, y] = portraitCenters[portrait];
  const diameter = 340;
  const width = 1536;
  const height = 1024;
  return {
    backgroundImage: `url("${waterlineSheet}")`,
    backgroundSize: `${(100 * width) / diameter}% ${(100 * height) / diameter}%`,
    backgroundPosition: `${(100 * (x - diameter / 2)) / (width - diameter)}% ${(100 * (y - diameter / 2)) / (height - diameter)}%`,
  };
}

const AVATAR_TONES = [
  'bg-primary/14 text-primary',
  'bg-info/14 text-info',
  'bg-success/14 text-success',
  'bg-warning/16 text-warning',
  'bg-accent text-accent-foreground',
] as const;

export function getAvatarToneClass(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length]!;
}

/**
 * Returns a crisp non-wrapping initial for avatar fallback badges (1 CJK char or 1-2 Latin letters)
 * so compact stacks and mention pills never wrap or clip.
 */
export function getAvatarMonogram(name: string | null | undefined): string {
  const clean = (name ?? '').trim();
  if (!clean) return '?';
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2 && /^[A-Za-z0-9]/.test(words[0]!) && /^[A-Za-z0-9]/.test(words[1]!)) {
    return `${words[0]![0] ?? ''}${words[1]![0] ?? ''}`.toUpperCase();
  }
  if (/^[A-Za-z0-9]/.test(clean)) {
    return clean.slice(0, 2).toUpperCase();
  }
  return Array.from(clean)[0] ?? '?';
}

export type UserAvatarSize = '2xs' | 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
export type UserAvatarPresence = 'online' | 'busy' | 'away' | 'offline';

const SIZE_CLASSES: Record<UserAvatarSize, string> = {
  '2xs': 'size-5 text-caption',
  xs: 'size-6 text-caption',
  sm: 'size-7 text-caption',
  md: 'size-8 text-supporting',
  lg: 'size-9 text-control',
  xl: 'size-12 text-section-title',
  '2xl': 'size-16 text-page-title',
};

const PRESENCE_DOT_SIZES: Record<UserAvatarSize, string> = {
  '2xs': 'size-1.5',
  xs: 'size-2',
  sm: 'size-2',
  md: 'size-2.5',
  lg: 'size-2.5',
  xl: 'size-3',
  '2xl': 'size-3.5',
};

const PRESENCE_TONES: Record<UserAvatarPresence, string> = {
  online: 'bg-success',
  busy: 'bg-danger',
  away: 'bg-warning',
  offline: 'bg-muted-foreground/50',
};

export interface UserAvatarProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** Persisted user avatar specification (2.5D Bot, Waterline or monogram). */
  avatar?: UserAvatarSpec | null;
  /** User display name used for alt text and monogram fallback. */
  displayName?: string | null;
  /** Stable identifier (userId / login) for deterministic monogram background color. */
  seed?: string | null;
  /** Visual dimension preset (default `'lg'` = 36px). */
  size?: UserAvatarSize;
  /** Outer contour: circular (default) or macOS rounded square. */
  shape?: 'circle' | 'rounded';
  /** Optional presence indicator dot anchored to bottom-right. */
  presence?: UserAvatarPresence;
  /** Optional class override for the monogram fallback surface. */
  toneClassName?: string;
  /** When true, marks the avatar as decorative (`aria-hidden`) for screen readers. */
  decorative?: boolean;
  /**
   * 2.5D Bot Avatar interactivity tier (default `'static'` for dense lists & small surfaces).
   * Use `'hover'` for focal cards/headers/footers and `'page'` for Login/Lock/Editor hero previews.
   */
  interactive?: BotAvatarInteractiveMode;
  /** Held expression when rendering an interactive 2.5D Bot Avatar. */
  botExpression?: BotAvatarExpression;
  /** Fixed gaze `[yaw, pitch]` override for an interactive 2.5D Bot Avatar (null follows pointer). */
  botPose?: readonly [number, number] | null;
  /** Idle gaze `[yaw, pitch]` when pointer is outside tracking zone. */
  botIdle?: readonly [number, number];
  /** One-shot animation trigger (`nod` / `shake` / `blink` / `happy` / `angry`) keyed by `seq`. */
  botAction?: BotAvatarActionTrigger | null;
}

export const UserAvatar = React.forwardRef<HTMLSpanElement, UserAvatarProps>(
  (
    {
      avatar,
      displayName,
      seed,
      size = 'lg',
      shape = 'circle',
      presence,
      toneClassName,
      decorative = false,
      interactive = 'static',
      botExpression,
      botPose,
      botIdle,
      botAction,
      className,
      ...props
    },
    ref
  ) => {
    const label = (displayName ?? '').trim();
    const accessibleLabel = label ? `${label}的头像` : '用户头像';
    const shapeClass = shape === 'rounded' ? 'rounded-xl' : 'rounded-full';
    const waterline = avatar?.kind === 'waterline' ? avatar : null;
    const bot = avatar?.kind === 'bot' ? avatar : null;
    const toneClass =
      toneClassName ?? getAvatarToneClass((seed ?? label) || 'swhi-user');

    return (
      <span
        ref={ref}
        data-slot="user-avatar"
        data-avatar-kind={avatar?.kind ?? 'monogram'}
        aria-hidden={decorative ? true : undefined}
        className={cn(
          'relative inline-flex shrink-0 select-none items-center justify-center align-middle',
          SIZE_CLASSES[size],
          shapeClass,
          className
        )}
        {...props}
      >
        <span
          className={cn(
            'grid size-full place-items-center overflow-hidden font-semibold leading-none',
            shapeClass,
            waterline || bot
              ? 'bg-muted/40 ring-1 ring-inset ring-foreground/10 dark:ring-white/15'
              : toneClass
          )}
        >
          {waterline ? (
            <span
              role="img"
              aria-label={accessibleLabel}
              className="size-full rounded-full"
              style={portraitStyle(waterline.portrait)}
            />
          ) : bot ? (
            <BotAvatarCanvas
              spec={bot}
              label={accessibleLabel}
              decorative={decorative}
              interactive={interactive}
              expression={botExpression}
              pose={botPose}
              idle={botIdle}
              action={botAction}
            />
          ) : (
            <span role="img" aria-label={label || '用户头像'}>
              {getAvatarMonogram(label)}
            </span>
          )}
        </span>
        {presence && (
          <span
            data-slot="user-avatar-presence"
            data-presence={presence}
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute -bottom-0.5 -right-0.5 rounded-full ring-2 ring-background',
              PRESENCE_DOT_SIZES[size],
              PRESENCE_TONES[presence]
            )}
          />
        )}
      </span>
    );
  }
);
UserAvatar.displayName = 'UserAvatar';

export interface AvatarGroupItem {
  id: string;
  displayName: string;
  avatar?: UserAvatarSpec | null;
}

export interface AvatarGroupProps extends React.HTMLAttributes<HTMLDivElement> {
  items: readonly AvatarGroupItem[];
  max?: number;
  size?: Extract<UserAvatarSize, '2xs' | 'xs' | 'sm' | 'md'>;
}

export const AvatarGroup = React.forwardRef<HTMLDivElement, AvatarGroupProps>(
  ({ items, max = 4, size = 'xs', className, ...props }, ref) => {
    const visible = items.slice(0, max);
    const overflow = Math.max(0, items.length - visible.length);
    return (
      <div
        ref={ref}
        data-slot="avatar-group"
        className={cn('inline-flex items-center -space-x-1.5', className)}
        {...props}
      >
        {visible.map((item) => (
          <UserAvatar
            key={item.id}
            avatar={item.avatar}
            displayName={item.displayName}
            seed={item.id || item.displayName}
            size={size}
            title={item.displayName}
            className="ring-2 ring-background"
          />
        ))}
        {overflow > 0 && (
          <span
            className={cn(
              'tabular inline-flex shrink-0 items-center justify-center rounded-full bg-muted font-medium text-muted-foreground ring-2 ring-background',
              SIZE_CLASSES[size]
            )}
            aria-label={`另外 ${overflow} 位成员`}
          >
            +{overflow}
          </span>
        )}
      </div>
    );
  }
);
AvatarGroup.displayName = 'AvatarGroup';
