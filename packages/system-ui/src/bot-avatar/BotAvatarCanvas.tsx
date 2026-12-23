import * as React from 'react';
import { getBotAvatarCacheKey, type BotAvatarSpec } from '@swhi/system-contracts';
import { cn } from '../lib/cn';
import { useEffectiveReduceMotion } from '../provider';
import type {
  BotAvatarActionName,
  BotAvatarElement,
  BotAvatarExpression,
} from '../vendor/bot-avatar-core';
import { getBotBackgroundHex, getHairPalette, getSkinToneHex } from './catalog';
import {
  composeBotAvatar,
  getCachedComposedBotAvatar,
  registerBotAvatarPack,
  type ComposedBotAvatar,
} from './compositor';

export type BotAvatarInteractiveMode = 'static' | 'hover' | 'page';

export interface BotAvatarActionTrigger {
  name: BotAvatarActionName;
  seq: number;
}

export interface BotAvatarCanvasProps {
  spec: BotAvatarSpec;
  label: string;
  decorative?: boolean;
  interactive?: BotAvatarInteractiveMode;
  expression?: BotAvatarExpression;
  pose?: readonly [number, number] | null;
  idle?: readonly [number, number];
  action?: BotAvatarActionTrigger | null;
  className?: string;
}

function formatAngles(angles: readonly [number, number]): string {
  return `${angles[0]} ${angles[1]}`;
}

export const BotAvatarCanvas: React.FC<BotAvatarCanvasProps> = ({
  spec,
  label,
  decorative = false,
  interactive = 'static',
  expression = 'neutral',
  pose = null,
  idle,
  action = null,
  className,
}) => {
  const reduceMotion = useEffectiveReduceMotion();
  const cacheKey = getBotAvatarCacheKey(spec);
  const [composed, setComposed] = React.useState<ComposedBotAvatar | null>(() =>
    getCachedComposedBotAvatar(spec)
  );
  const [coreReady, setCoreReady] = React.useState(false);
  const elRef = React.useRef<BotAvatarElement | null>(null);
  const lastActionSeqRef = React.useRef<number>(action?.seq ?? 0);

  const liveEnabled = interactive !== 'static' && !reduceMotion;
  const bgHex = getBotBackgroundHex(spec.background);

  React.useEffect(() => {
    let active = true;
    const syncCached = getCachedComposedBotAvatar(spec);
    if (syncCached) {
      setComposed(syncCached);
    }

    void composeBotAvatar(spec)
      .then(async (next) => {
        if (!active) return;
        setComposed(next);
        if (liveEnabled) {
          await registerBotAvatarPack(next);
          if (active) setCoreReady(true);
        }
      })
      .catch(() => {
        // Fallback placeholder remains rendered if image decode fails in headless/offline envs
      });

    return () => {
      active = false;
    };
  }, [cacheKey, liveEnabled, spec]);

  React.useEffect(() => {
    const el = elRef.current;
    if (!el || !liveEnabled || !coreReady || !composed) return;
    el.rig = composed.rigId;
    el.track = interactive === 'page' ? 'page' : 'hover';
    el.expression = expression;
    el.pose = pose ? formatAngles(pose) : null;
    if (idle) {
      el.idle = formatAngles(idle);
    }
  }, [composed, coreReady, expression, idle, interactive, liveEnabled, pose]);

  React.useEffect(() => {
    const el = elRef.current;
    if (!el || !liveEnabled || !coreReady || !action) return;
    if (action.seq === lastActionSeqRef.current) return;
    lastActionSeqRef.current = action.seq;
    void el.play(action.name).catch(() => {});
  }, [action, coreReady, liveEnabled]);

  const showLiveElement = liveEnabled && coreReady && composed !== null;
  const hairPreview = getHairPalette(spec.hairColor).base;
  const skinPreview = getSkinToneHex(spec.skinTone);

  return (
    <span
      data-slot="bot-avatar-surface"
      data-bot-interactive={liveEnabled ? interactive : 'static'}
      style={{ backgroundColor: bgHex }}
      className={cn(
        'relative grid size-full place-items-center overflow-hidden',
        className
      )}
    >
      {showLiveElement ? (
        React.createElement('bot-avatar', {
          ref: elRef,
          rig: composed.rigId,
          track: interactive === 'page' ? 'page' : 'hover',
          expression,
          ...(pose ? { pose: formatAngles(pose) } : {}),
          ...(idle ? { idle: formatAngles(idle) } : {}),
          fallback: composed.flatDataUrl,
          'aria-label': decorative ? undefined : label,
          role: decorative ? undefined : 'img',
          style: {
            width: '100%',
            height: '100%',
            display: 'block',
          },
        })
      ) : composed ? (
        <img
          src={composed.flatDataUrl}
          alt={decorative ? '' : label}
          draggable={false}
          className="size-full object-cover"
        />
      ) : (
        <svg
          viewBox="0 0 64 64"
          aria-label={decorative ? undefined : label}
          role={decorative ? undefined : 'img'}
          className="size-full"
        >
          <rect width="64" height="64" fill={bgHex} />
          <circle cx="32" cy="31" r="20" fill={hairPreview} />
          <circle cx="32" cy="35" r="14.5" fill={skinPreview} />
          <rect x="24" y="34" width="3.2" height="5.8" rx="1.6" fill="#26354D" />
          <rect x="36.8" y="34" width="3.2" height="5.8" rx="1.6" fill="#26354D" />
        </svg>
      )}
    </span>
  );
};
