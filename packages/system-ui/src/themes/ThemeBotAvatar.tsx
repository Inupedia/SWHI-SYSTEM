import * as React from 'react';
import type { BuiltinThemeId } from '@swhi/system-contracts';
import type {
  AvatarAction,
  AvatarExpression,
  AvatarPack,
  AvatarTrack,
  BotAvatarElement,
  BotAvatarStatic,
} from '@bot-avatar/core';
import type { BotAvatarProps } from '@bot-avatar/react';

export type ThemedAvatarId = Exclude<BuiltinThemeId, 'default'>;

export type ThemeBotExpression = AvatarExpression | 'shy' | 'peek' | 'confused';
export type ThemeBotAction = AvatarAction | 'curious';

type BotAvatarComponent = React.ForwardRefExoticComponent<
  BotAvatarProps & React.RefAttributes<BotAvatarElement>
>;

const PACK_LOADERS: Readonly<Record<ThemedAvatarId, () => Promise<{ default: AvatarPack }>>> = {
  panda: () =>
    import('../assets/themes/panda/shell/avatar-pack.json') as unknown as Promise<{
      default: AvatarPack;
    }>,
  shiba: () =>
    import('../assets/themes/shiba/shell/avatar-pack.json') as unknown as Promise<{
      default: AvatarPack;
    }>,
  jiangtun: () =>
    import('../assets/themes/jiangtun/shell/avatar-pack.json') as unknown as Promise<{
      default: AvatarPack;
    }>,
  'cyber-cat': () =>
    import('../assets/themes/cyber-cat/shell/avatar-pack.json') as unknown as Promise<{
      default: AvatarPack;
    }>,
  koi: () =>
    import('../assets/themes/koi/shell/avatar-pack.json') as unknown as Promise<{
      default: AvatarPack;
    }>,
};

const packCache = new Map<ThemedAvatarId, AvatarPack>();
let cachedComponent: BotAvatarComponent | null = null;
let componentPromise: Promise<BotAvatarComponent | null> | null = null;
let webglSupportCache: boolean | null = null;
let customExpressionsRegistered = false;

function hasWebGLSupport(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (webglSupportCache !== null) return webglSupportCache;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    webglSupportCache = Boolean(gl);
  } catch {
    webglSupportCache = false;
  }
  return webglSupportCache;
}

function ensureCustomBotAvatarConfig(): void {
  if (customExpressionsRegistered || typeof window === 'undefined') return;
  const api = (window as Window & { BotAvatar?: BotAvatarStatic }).BotAvatar;
  if (!api) return;
  customExpressionsRegistered = true;

  if (!api.expressions.shy) {
    api.expressions.shy = { lid: 0, bend: 0, cut: 0 };
  }
  if (!api.expressions.peek) {
    api.expressions.peek = { lid: 0.78, bend: 0, cut: 0 };
  }
  if (!api.expressions.confused) {
    api.expressions.confused = { lid: 0.88, bend: 0, cut: 0.72 };
  }
  if (!api.clips.curious) {
    api.clips.curious = {
      tracks: {
        roll: [
          [0, 0],
          [0.18, 9, 'out'],
          [0.58, 7],
          [0.88, 0, 'inOut'],
        ],
        yaw: [
          [0, 0],
          [0.2, -7, 'out'],
          [0.6, 5],
          [0.88, 0],
        ],
      },
    };
  }
}

async function loadBotAvatarComponent(): Promise<BotAvatarComponent | null> {
  if (cachedComponent) return cachedComponent;
  if (!hasWebGLSupport()) return null;
  if (!componentPromise) {
    componentPromise = import('@bot-avatar/react')
      .then((mod) => {
        ensureCustomBotAvatarConfig();
        cachedComponent = mod.BotAvatar as BotAvatarComponent;
        return cachedComponent;
      })
      .catch(() => null);
  }
  return componentPromise;
}

async function loadThemePack(themeId: ThemedAvatarId): Promise<AvatarPack | null> {
  const existing = packCache.get(themeId);
  if (existing) return existing;
  try {
    const mod = await PACK_LOADERS[themeId]();
    const pack = mod.default;
    packCache.set(themeId, pack);
    return pack;
  } catch {
    return null;
  }
}

export interface ThemeBotAvatarProps {
  themeId: ThemedAvatarId;
  fallbackSrc: string;
  size: number;
  track?: AvatarTrack;
  pose?: [number, number];
  idle?: [number, number];
  expression?: ThemeBotExpression;
  blink?: 'off';
  action?: ThemeBotAction;
  actionKey?: number | string;
  reduceMotion?: boolean;
  interactive?: boolean;
  className?: string;
  style?: React.CSSProperties;
  avatarRef?: React.Ref<BotAvatarElement>;
  onPoke?: () => void;
}

const POKE_CYCLE: readonly ThemeBotAction[] = ['happy', 'nod', 'blink'];

/**
 * Lazy-loaded 2.5D WebGL theme character powered by `@bot-avatar/react`.
 * - Zero bundle cost on native `default` theme (pack JSON & WebGL core load dynamically on demand).
 * - Graceful static `fallbackSrc` rendering during async load, SSR, or non-WebGL environments (e.g. jsdom).
 * - Strictly honors `reduceMotion` by locking head pose & disabling idle blink while keeping calm expressions.
 */
export const ThemeBotAvatar: React.FC<ThemeBotAvatarProps> = ({
  themeId,
  fallbackSrc,
  size,
  track = 'page',
  pose,
  idle = [8, -6],
  expression = 'neutral',
  blink,
  action,
  actionKey,
  reduceMotion = false,
  interactive = false,
  className,
  style,
  avatarRef,
  onPoke,
}) => {
  const [Component, setComponent] = React.useState<BotAvatarComponent | null>(() =>
    hasWebGLSupport() ? cachedComponent : null
  );
  const [pack, setPack] = React.useState<AvatarPack | null>(() => packCache.get(themeId) ?? null);
  const innerRef = React.useRef<BotAvatarElement | null>(null);
  const pokeCountRef = React.useRef(0);
  const lastActionKeyRef = React.useRef<number | string | undefined>(undefined);

  React.useImperativeHandle(avatarRef, () => innerRef.current as BotAvatarElement, [Component, pack]);

  React.useEffect(() => {
    if (!hasWebGLSupport()) return undefined;
    let active = true;
    const cached = packCache.get(themeId);
    if (cached) setPack(cached);
    void Promise.all([loadBotAvatarComponent(), loadThemePack(themeId)]).then(
      ([loadedComp, loadedPack]) => {
        if (!active) return;
        if (loadedComp) setComponent(() => loadedComp);
        if (loadedPack) setPack(loadedPack);
      }
    );
    return () => {
      active = false;
    };
  }, [themeId]);

  React.useEffect(() => {
    if (!action || actionKey === undefined || actionKey === lastActionKeyRef.current) return;
    if (!Component || !pack) return;
    const node = innerRef.current;
    if (!node || typeof node.play !== 'function') return;
    lastActionKeyRef.current = actionKey;
    if (reduceMotion) return;
    ensureCustomBotAvatarConfig();
    void node.play(action);
  }, [action, actionKey, reduceMotion, Component, pack]);

  const handleClick = React.useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (!interactive) return;
      event.stopPropagation();
      const node = innerRef.current;
      if (node && typeof node.play === 'function') {
        ensureCustomBotAvatarConfig();
        const nextAction = reduceMotion
          ? 'blink'
          : POKE_CYCLE[pokeCountRef.current % POKE_CYCLE.length]!;
        pokeCountRef.current += 1;
        void node.play(nextAction);
      }
      onPoke?.();
    },
    [interactive, reduceMotion, onPoke]
  );

  const effectivePose: [number, number] | undefined = reduceMotion ? (pose ?? [0, 0]) : pose;
  const effectiveBlink: 'off' | undefined = reduceMotion ? 'off' : blink;
  const wrapperStyle: React.CSSProperties = {
    width: `${size}px`,
    height: `${size}px`,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    userSelect: 'none',
    filter: 'drop-shadow(0 8px 16px rgba(0, 0, 0, 0.22))',
    ...style,
  };

  return (
    <div
      data-slot="theme-bot-avatar"
      data-theme-avatar={themeId}
      data-avatar-expression={expression}
      data-avatar-engine={Component && pack ? 'webgl' : 'fallback'}
      className={`${interactive ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none'} ${className ?? ''}`.trim()}
      style={wrapperStyle}
      onClick={interactive ? handleClick : undefined}
    >
      {Component && pack ? (
        <Component
          ref={innerRef}
          pack={pack}
          track={track}
          pose={effectivePose}
          idle={idle}
          expression={expression}
          blink={effectiveBlink}
          fallback={fallbackSrc}
          style={{
            display: 'block',
            width: `${size}px`,
            height: `${size}px`,
          }}
        />
      ) : (
        <img
          src={fallbackSrc}
          alt=""
          aria-hidden="true"
          draggable={false}
          style={{
            display: 'block',
            width: `${Math.round(size * 0.84)}px`,
            height: `${Math.round(size * 0.84)}px`,
            objectFit: 'contain',
            pointerEvents: 'none',
            userSelect: 'none',
          }}
        />
      )}
    </div>
  );
};
