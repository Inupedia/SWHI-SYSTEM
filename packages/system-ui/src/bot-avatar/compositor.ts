import {
  getBotAvatarCacheKey,
  type BotAccessory,
  type BotAvatarSpec,
  type BotBlushStyle,
  type BotEyeStyle,
} from '@swhi/system-contracts';
import type { BotAvatarPack } from '../vendor/bot-avatar-core';
import {
  BOT_BACK_HAIR_ASSETS,
  BOT_FACE_ASSET_URL,
  BOT_FRONT_HAIR_ASSETS,
  BOT_HEADWEAR_ASSETS,
} from './assets';
import {
  buildBotAvatarRig,
  getBotBackgroundHex,
  getEyeColorHex,
  getHairPalette,
  getSkinToneHex,
} from './catalog';

export interface ComposedBotAvatar {
  key: string;
  rigId: string;
  pack: BotAvatarPack;
  flatDataUrl: string;
  backgroundHex: string;
}

const CANVAS_SIZE = 512;
const MAX_CACHE_ENTRIES = 64;

const imageCache = new Map<string, Promise<HTMLImageElement>>();
const composedCache = new Map<string, ComposedBotAvatar>();
const pendingCompositions = new Map<string, Promise<ComposedBotAvatar>>();

let coreLoaded = false;

export async function ensureBotAvatarCore(): Promise<void> {
  if (typeof window === 'undefined' || coreLoaded) return;
  await import('../vendor/bot-avatar-core.js');
  if (window.BotAvatar?.expressions && !window.BotAvatar.expressions.shy) {
    window.BotAvatar.expressions.shy = { lid: 0, bend: 0, cut: 0 };
  }
  coreLoaded = true;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function loadImage(url: string): Promise<HTMLImageElement> {
  const existing = imageCache.get(url);
  if (existing) return existing;
  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load bot-avatar layer: ${url}`));
    img.src = url;
  });
  imageCache.set(url, promise);
  return promise;
}

function makeCanvas(size = CANVAS_SIZE): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

/**
 * Luminance-preserving two-tone hair tinting:
 * Canonical assets use base slate (#6E7A8A, lum ~122) and shadow slate (#4A5568, lum ~86).
 */
function tintHairCanvas(
  img: HTMLImageElement,
  baseHex: string,
  shadowHex: string
): HTMLCanvasElement {
  const canvas = makeCanvas();
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;
  ctx.drawImage(img, 0, 0, CANVAS_SIZE, CANVAS_SIZE);
  const imgData = ctx.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE);
  const d = imgData.data;
  const [br, bg, bb] = hexToRgb(baseHex);
  const [sr, sg, sb] = hexToRgb(shadowHex);

  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3]!;
    if (a === 0) continue;
    const lum = 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;
    // Smooth ramp between shadow (~84) and base (~122)
    const t = Math.max(0, Math.min(1, (lum - 84) / 38));
    d[i] = Math.round(sr + (br - sr) * t);
    d[i + 1] = Math.round(sg + (bg - sg) * t);
    d[i + 2] = Math.round(sb + (bb - sb) * t);
  }
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

function tintFaceCanvas(
  img: HTMLImageElement,
  skinHex: string,
  blush: BotBlushStyle,
  accessory: BotAccessory
): HTMLCanvasElement {
  const canvas = makeCanvas();
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.drawImage(img, 0, 0, CANVAS_SIZE, CANVAS_SIZE);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
  ctx.globalCompositeOperation = 'source-over';

  if (blush !== 'none') {
    ctx.save();
    ctx.fillStyle = blush === 'soft' ? 'rgba(245, 168, 174, 0.88)' : 'rgba(240, 176, 162, 0.45)';
    for (const cx of [173.5, 337.5]) {
      ctx.beginPath();
      ctx.ellipse(cx, 350, 17, 8.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Facial skin-bound accessories (earrings, cheek band-aid, cat whiskers)
  if (accessory === 'earrings') {
    ctx.save();
    for (const cx of [104, 408]) {
      ctx.fillStyle = '#F3C669';
      ctx.beginPath();
      ctx.arc(cx, 344, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFDF7';
      ctx.beginPath();
      ctx.arc(cx - 1.5, 342.5, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (accessory === 'bandaid') {
    ctx.save();
    ctx.translate(345, 355);
    ctx.rotate(-0.22);
    ctx.fillStyle = '#F7C9A6';
    ctx.beginPath();
    ctx.roundRect(-18, -7, 36, 14, 7);
    ctx.fill();
    ctx.fillStyle = '#FCE4CF';
    ctx.fillRect(-7, -6.5, 14, 13);
    ctx.fillStyle = '#E1A47D';
    for (const dx of [-12, -9, 9, 12]) {
      ctx.beginPath();
      ctx.arc(dx, -2.5, 1.1, 0, Math.PI * 2);
      ctx.arc(dx, 2.5, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (accessory === 'whiskers') {
    ctx.save();
    ctx.strokeStyle = 'rgba(72, 62, 68, 0.72)';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    const drawSide = (dir: -1 | 1) => {
      const x0 = 256 + dir * 94;
      for (const [dy, tilt] of [
        [-6, -4],
        [4, 0],
        [14, 5],
      ] as const) {
        ctx.beginPath();
        ctx.moveTo(x0, 348 + dy);
        ctx.lineTo(x0 + dir * 28, 348 + dy + tilt);
        ctx.stroke();
      }
    };
    drawSide(-1);
    drawSide(1);
    ctx.restore();
  }

  return canvas;
}

function drawEyesCanvas(style: BotEyeStyle, colorHex: string): HTMLCanvasElement {
  const canvas = makeCanvas();
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const dims: Record<BotEyeStyle, { rx: number; ry: number; radius: number }> = {
    classic: { rx: 13.5, ry: 24.5, radius: 13.5 },
    bright: { rx: 15.5, ry: 27.5, radius: 15.5 },
    gentle: { rx: 14.5, ry: 17.5, radius: 14.5 },
    cool: { rx: 11.5, ry: 22.5, radius: 11.5 },
  };
  const { rx, ry, radius } = dims[style];
  const cy = 310.5;
  ctx.fillStyle = colorHex;
  for (const cx of [191.5, 319.5]) {
    ctx.beginPath();
    ctx.roundRect(cx - rx, cy - ry, rx * 2, ry * 2, radius);
    ctx.fill();
  }
  return canvas;
}

function drawEyewearOnContext(ctx: CanvasRenderingContext2D, accessory: BotAccessory): void {
  const cy = 310.5;
  const lx = 191.5;
  const rx = 319.5;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (accessory === 'roundGlasses') {
    const r = 42;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 6.5;
    for (const cx of [lx, rx]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(lx + r - 2, cy - 2);
    ctx.quadraticCurveTo(256, cy - 11, rx - r + 2, cy - 2);
    ctx.moveTo(lx - r, cy - 3);
    ctx.lineTo(124, cy - 6);
    ctx.moveTo(rx + r, cy - 3);
    ctx.lineTo(388, cy - 6);
    ctx.stroke();
  } else if (accessory === 'squareGlasses') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 7.5;
    for (const cx of [lx, rx]) {
      ctx.beginPath();
      ctx.roundRect(cx - 46, cy - 34, 92, 68, 16);
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(lx + 46, cy - 6);
    ctx.lineTo(rx - 46, cy - 6);
    ctx.moveTo(lx - 46, cy - 8);
    ctx.lineTo(122, cy - 10);
    ctx.moveTo(rx + 46, cy - 8);
    ctx.lineTo(390, cy - 10);
    ctx.stroke();
  } else if (accessory === 'goldGlasses') {
    ctx.fillStyle = 'rgba(255, 252, 240, 0.16)';
    ctx.strokeStyle = '#C99846';
    ctx.lineWidth = 5;
    for (const cx of [lx, rx]) {
      ctx.beginPath();
      ctx.roundRect(cx - 45, cy - 33, 90, 64, 18);
      ctx.fill();
      ctx.stroke();
    }
    ctx.lineWidth = 6.5;
    for (const cx of [lx, rx]) {
      ctx.beginPath();
      ctx.moveTo(cx - 43, cy - 30);
      ctx.lineTo(cx + 43, cy - 30);
      ctx.stroke();
    }
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(lx + 45, cy - 8);
    ctx.quadraticCurveTo(256, cy - 14, rx - 45, cy - 8);
    ctx.moveTo(lx - 45, cy - 8);
    ctx.lineTo(124, cy - 10);
    ctx.moveTo(rx + 45, cy - 8);
    ctx.lineTo(388, cy - 10);
    ctx.stroke();
  } else if (accessory === 'sunglasses') {
    ctx.fillStyle = '#181E2B';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 6;
    for (const cx of [lx, rx]) {
      ctx.beginPath();
      ctx.roundRect(cx - 48, cy - 32, 96, 66, 18);
      ctx.fill();
      ctx.stroke();
    }
    // Crisp flat lens sheen
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 7;
    for (const cx of [lx, rx]) {
      ctx.beginPath();
      ctx.moveTo(cx - 26, cy - 18);
      ctx.lineTo(cx - 6, cy + 16);
      ctx.stroke();
    }
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(lx + 46, cy - 8);
    ctx.lineTo(rx - 46, cy - 8);
    ctx.moveTo(lx - 48, cy - 10);
    ctx.lineTo(122, cy - 12);
    ctx.moveTo(rx + 48, cy - 10);
    ctx.lineTo(390, cy - 12);
    ctx.stroke();
  }

  ctx.restore();
}

function evictOldestIfFull(): void {
  if (composedCache.size < MAX_CACHE_ENTRIES) return;
  const oldestKey = composedCache.keys().next().value;
  if (!oldestKey) return;
  const evicted = composedCache.get(oldestKey);
  composedCache.delete(oldestKey);
  if (evicted && typeof window !== 'undefined' && window.BotAvatar) {
    window.BotAvatar.undefine(evicted.rigId);
  }
}

export function getCachedComposedBotAvatar(spec: BotAvatarSpec): ComposedBotAvatar | null {
  const key = getBotAvatarCacheKey(spec);
  return composedCache.get(key) ?? null;
}

export async function composeBotAvatar(spec: BotAvatarSpec): Promise<ComposedBotAvatar> {
  const key = getBotAvatarCacheKey(spec);
  const cached = composedCache.get(key);
  if (cached) return cached;

  const inflight = pendingCompositions.get(key);
  if (inflight) return inflight;

  const task = (async (): Promise<ComposedBotAvatar> => {
    const headwearUrl = spec.headwear !== 'none' ? BOT_HEADWEAR_ASSETS[spec.headwear] : null;
    const [faceImg, backImg, frontImg, headwearImg] = await Promise.all([
      loadImage(BOT_FACE_ASSET_URL),
      loadImage(BOT_BACK_HAIR_ASSETS[spec.backHair]),
      loadImage(BOT_FRONT_HAIR_ASSETS[spec.frontHair]),
      headwearUrl ? loadImage(headwearUrl) : Promise.resolve(null),
    ]);

    const hairPalette = getHairPalette(spec.hairColor);
    const skinHex = getSkinToneHex(spec.skinTone);
    const eyeHex = getEyeColorHex(spec.eyeColor);
    const bgHex = getBotBackgroundHex(spec.background);

    const backCanvas = tintHairCanvas(backImg, hairPalette.base, hairPalette.shadow);
    const faceCanvas = tintFaceCanvas(faceImg, skinHex, spec.blush, spec.accessory);
    const eyesCanvas = drawEyesCanvas(spec.eyeStyle, eyeHex);
    const hairCanvas = tintHairCanvas(frontImg, hairPalette.base, hairPalette.shadow);

    // Draw eyewear on front layer (above eyes with true 3D depth) and headwear on top of hair
    const hairCtx = hairCanvas.getContext('2d');
    if (hairCtx) {
      drawEyewearOnContext(hairCtx, spec.accessory);
      if (headwearImg) {
        hairCtx.drawImage(headwearImg, 0, 0, CANVAS_SIZE, CANVAS_SIZE);
      }
    }

    // Crisp flat 2D composite for static dense lists & instant first-paint fallback
    const flatCanvas = makeCanvas();
    const flatCtx = flatCanvas.getContext('2d');
    if (flatCtx) {
      flatCtx.fillStyle = bgHex;
      flatCtx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
      flatCtx.drawImage(backCanvas, 0, 0);
      flatCtx.drawImage(faceCanvas, 0, 0);
      flatCtx.drawImage(eyesCanvas, 0, 0);
      flatCtx.drawImage(hairCanvas, 0, 0);
    }

    const backDataUrl = backCanvas.toDataURL('image/webp', 0.9);
    const faceDataUrl = faceCanvas.toDataURL('image/webp', 0.9);
    const eyesDataUrl = eyesCanvas.toDataURL('image/webp', 0.95);
    const hairDataUrl = hairCanvas.toDataURL('image/webp', 0.9);
    const flatDataUrl = flatCanvas.toDataURL('image/webp', 0.9);

    const rigId = `swhi-${key}`;
    const pack: BotAvatarPack = {
      format: 'bot-avatar-pack',
      version: 1,
      name: rigId,
      rig: buildBotAvatarRig(spec),
      layers: {
        back: backDataUrl,
        face: faceDataUrl,
        hair: hairDataUrl,
        eyes: eyesDataUrl,
        flat: flatDataUrl,
      },
    };

    const result: ComposedBotAvatar = {
      key,
      rigId,
      pack,
      flatDataUrl,
      backgroundHex: bgHex,
    };

    evictOldestIfFull();
    composedCache.set(key, result);
    return result;
  })();

  pendingCompositions.set(key, task);
  try {
    return await task;
  } finally {
    pendingCompositions.delete(key);
  }
}

/** Ensures the composed pack is registered with the global WebGL `<bot-avatar>` registry. */
export async function registerBotAvatarPack(composed: ComposedBotAvatar): Promise<void> {
  await ensureBotAvatarCore();
  if (typeof window !== 'undefined' && window.BotAvatar) {
    window.BotAvatar.define(composed.rigId, composed.pack);
  }
}
