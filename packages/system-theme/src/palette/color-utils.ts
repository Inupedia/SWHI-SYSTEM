export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface HslColor {
  h: number;
  s: number;
  l: number;
}

const HEX6_RE = /^#([0-9a-fA-F]{6})$/;
const HEX3_RE = /^#([0-9a-fA-F]{3})$/;

export function parseHex(hex: string): RgbColor | null {
  const trimmed = hex.trim();
  const m6 = HEX6_RE.exec(trimmed);
  if (m6) {
    const raw = m6[1]!;
    return {
      r: parseInt(raw.slice(0, 2), 16),
      g: parseInt(raw.slice(2, 4), 16),
      b: parseInt(raw.slice(4, 6), 16),
    };
  }
  const m3 = HEX3_RE.exec(trimmed);
  if (m3) {
    const raw = m3[1]!;
    return {
      r: parseInt(raw[0]! + raw[0]!, 16),
      g: parseInt(raw[1]! + raw[1]!, 16),
      b: parseInt(raw[2]! + raw[2]!, 16),
    };
  }
  return null;
}

export function rgbToHex({ r, g, b }: RgbColor): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

export function rgbToHsl({ r, g, b }: RgbColor): HslColor {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;

  if (max === min) {
    return { h: 0, s: 0, l };
  }

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) {
    h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
  } else if (max === gn) {
    h = ((bn - rn) / d + 2) / 6;
  } else {
    h = ((rn - gn) / d + 4) / 6;
  }

  return { h: h * 360, s, l };
}

export function hslToRgb({ h, s, l }: HslColor): RgbColor {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = Math.max(0, Math.min(1, s));
  const ln = Math.max(0, Math.min(1, l));

  if (sn === 0) {
    const v = Math.round(ln * 255);
    return { r: v, g: v, b: v };
  }

  const hue2rgb = (p: number, q: number, t: number): number => {
    let tn = t;
    if (tn < 0) tn += 1;
    if (tn > 1) tn -= 1;
    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
    if (tn < 1 / 2) return q;
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
    return p;
  };

  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  return {
    r: Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    g: Math.round(hue2rgb(p, q, hn) * 255),
    b: Math.round(hue2rgb(p, q, hn - 1 / 3) * 255),
  };
}

export function mixHex(hexA: string, hexB: string, weightB: number): string {
  const a = parseHex(hexA);
  const b = parseHex(hexB);
  if (!a || !b) return hexA;
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex({
    r: a.r * (1 - w) + b.r * w,
    g: a.g * (1 - w) + b.g * w,
    b: a.b * (1 - w) + b.b * w,
  });
}

export function hexToRgba(hex: string, alpha: number): string {
  const rgb = parseHex(hex);
  if (!rgb) return `rgba(10, 95, 214, ${alpha})`;
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Number(a.toFixed(3))})`;
}

/** WCAG 2.1 relative luminance. */
export function getRelativeLuminance(hex: string): number {
  const rgb = parseHex(hex);
  if (!rgb) return 0;
  const linearize = (channel: number): number => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linearize(rgb.r) + 0.7152 * linearize(rgb.g) + 0.0722 * linearize(rgb.b);
}

/** WCAG 2.1 contrast ratio between two hex colors (1.0 - 21.0). */
export function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = getRelativeLuminance(hexA);
  const lumB = getRelativeLuminance(hexB);
  const bright = Math.max(lumA, lumB);
  const dark = Math.min(lumA, lumB);
  return (bright + 0.05) / (dark + 0.05);
}

/**
 * Adjusts lightness of `seedHex` until it achieves at least `minContrast` against `againstHex`.
 */
export function ensureMinContrast(
  seedHex: string,
  againstHex: string,
  minContrast = 4.5,
  preferDirection?: 'darker' | 'lighter'
): string {
  const rgb = parseHex(seedHex);
  if (!rgb) return seedHex;
  if (getContrastRatio(seedHex, againstHex) >= minContrast) {
    return rgbToHex(rgb);
  }
  const hsl = rgbToHsl(rgb);
  const bgLum = getRelativeLuminance(againstHex);
  const dir = preferDirection ?? (bgLum > 0.5 ? 'darker' : 'lighter');

  let candidate = hsl.l;
  for (let step = 1; step <= 48; step += 1) {
    candidate = dir === 'darker' ? Math.max(0.06, hsl.l - step * 0.02) : Math.min(0.94, hsl.l + step * 0.02);
    const nextHex = rgbToHex(hslToRgb({ h: hsl.h, s: hsl.s, l: candidate }));
    if (getContrastRatio(nextHex, againstHex) >= minContrast) {
      return nextHex;
    }
  }
  return dir === 'darker' ? '#111827' : '#f8fafc';
}

export interface DerivedAccentTokens {
  primary: string;
  primaryHover: string;
  onPrimary: string;
  ring: string;
  accentSoft: string;
  accentForeground: string;
  sidebarPrimary: string;
  sidebarAccent: string;
  sidebarAccentForeground: string;
  sidebarRing: string;
  motionHighlight: string;
}

/**
 * Derives an accessible, mode-aware set of UI action & selection tokens from any 6-digit seed color.
 * Guarantees WCAG AA >= 4.5:1 contrast for button label (`onPrimary` on `primary`) and
 * soft accent label (`accentForeground` on `accentSoft`).
 */
export function deriveAccentTokens(
  seedHex: string,
  mode: 'light' | 'dark',
  surfaceBgHex: string
): DerivedAccentTokens {
  const safeSeed = parseHex(seedHex) ? seedHex : '#0a5fd6';
  const hsl = rgbToHsl(parseHex(safeSeed)!);

  if (mode === 'light') {
    const primary = ensureMinContrast(safeSeed, '#ffffff', 4.5, 'darker');
    const primaryHsl = rgbToHsl(parseHex(primary)!);
    const primaryHover = rgbToHex(
      hslToRgb({ h: primaryHsl.h, s: primaryHsl.s, l: Math.max(0.14, primaryHsl.l - 0.07) })
    );
    const onPrimary = getContrastRatio('#ffffff', primary) >= 4.5 ? '#ffffff' : '#0f172a';
    const accentSoft = mixHex('#ffffff', primary, 0.11);
    const accentForeground = ensureMinContrast(primary, accentSoft, 4.6, 'darker');
    const sidebarAccent = mixHex('#ffffff', primary, 0.13);
    const sidebarAccentForeground = ensureMinContrast(primary, sidebarAccent, 4.6, 'darker');
    const motionHighlight = rgbToHex(
      hslToRgb({ h: hsl.h, s: Math.min(0.95, hsl.s + 0.1), l: 0.72 })
    );
    return {
      primary,
      primaryHover,
      onPrimary,
      ring: primary,
      accentSoft,
      accentForeground,
      sidebarPrimary: primary,
      sidebarAccent,
      sidebarAccentForeground,
      sidebarRing: primary,
      motionHighlight,
    };
  }

  // Dark mode: lift luminance so actions pop cleanly on dark surfaces while maintaining >=4.5:1 with label
  const baseDarkPrimary = rgbToHex(
    hslToRgb({
      h: hsl.h,
      s: Math.min(0.88, Math.max(0.42, hsl.s)),
      l: Math.max(0.46, Math.min(0.58, hsl.l < 0.42 ? 0.52 : hsl.l)),
    })
  );
  const whiteContrast = getContrastRatio('#ffffff', baseDarkPrimary);
  const primary =
    whiteContrast >= 4.5
      ? baseDarkPrimary
      : ensureMinContrast(baseDarkPrimary, '#ffffff', 4.5, 'darker');
  const primaryHsl = rgbToHsl(parseHex(primary)!);
  const primaryHover = rgbToHex(
    hslToRgb({ h: primaryHsl.h, s: primaryHsl.s, l: Math.min(0.64, primaryHsl.l + 0.06) })
  );
  const onPrimary = getContrastRatio('#ffffff', primary) >= 4.5 ? '#ffffff' : '#0f172a';
  const accentSoft = mixHex(surfaceBgHex, primary, 0.24);
  const accentForeground = ensureMinContrast(
    rgbToHex(hslToRgb({ h: hsl.h, s: Math.min(0.9, hsl.s + 0.08), l: 0.78 })),
    accentSoft,
    4.6,
    'lighter'
  );
  const sidebarAccent = mixHex(surfaceBgHex, primary, 0.26);
  const sidebarAccentForeground = ensureMinContrast(accentForeground, sidebarAccent, 4.6, 'lighter');
  const ring = ensureMinContrast(
    rgbToHex(hslToRgb({ h: hsl.h, s: Math.min(0.9, hsl.s + 0.08), l: 0.66 })),
    surfaceBgHex,
    3.2,
    'lighter'
  );
  const motionHighlight = rgbToHex(
    hslToRgb({ h: hsl.h, s: Math.min(0.92, hsl.s + 0.08), l: 0.66 })
  );

  return {
    primary,
    primaryHover,
    onPrimary,
    ring,
    accentSoft,
    accentForeground,
    sidebarPrimary: primaryHover,
    sidebarAccent,
    sidebarAccentForeground,
    sidebarRing: ring,
    motionHighlight,
  };
}
