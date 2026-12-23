export type BotAvatarLight = readonly [number, number, number];

export interface BotAvatarRig {
  schemaVersion?: number;
  light?: readonly number[];
  shade?: number;
  [key: string]: unknown;
}

export interface BotAvatarPack {
  format: 'bot-avatar-pack';
  version: number;
  name?: string;
  rig: BotAvatarRig;
  layers: {
    face: string;
    back?: string;
    hair?: string;
    eyes?: string;
    flat?: string;
  };
  meta?: Record<string, unknown>;
}

export type BotAvatarExpression = 'neutral' | 'happy' | 'angry' | 'shy';
export type BotAvatarActionName = 'blink' | 'nod' | 'shake' | 'happy' | 'angry';

export interface BotAvatarElement extends HTMLElement {
  rig: string | null;
  pack: string | null;
  track: 'hover' | 'page' | null;
  pose: string | null;
  idle: string | null;
  light: string | null;
  shade: string | null;
  src: string | null;
  eyes: string | null;
  hair: string | null;
  back: string | null;
  fallback: string | null;
  expression: string | null;
  blink: 'off' | null;
  play(action: string): Promise<void>;
}

export interface BotAvatarStatic {
  define(id: string, pack: BotAvatarPack): void;
  undefine(id: string): void;
  readonly rigs: Record<string, BotAvatarRig>;
  readonly clips: Record<string, unknown>;
  readonly expressions: Record<string, { lid: number; bend: number; cut: number }>;
}

declare global {
  interface Window {
    BotAvatar?: BotAvatarStatic;
  }
}
