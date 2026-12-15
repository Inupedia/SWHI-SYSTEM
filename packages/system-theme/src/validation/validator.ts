import type { SemanticTokenTier } from '@swhi/system-contracts';
import {
  ThemePackageManifestSchema,
  isDtcgTokenLeaf,
  type DtcgTokenGroup,
  type DtcgTokenLeaf,
  type ThemePackage,
} from '../schema/dtcg.js';

/**
 * Canonical `--swhi-*` token allow-list mapped to its permission tier.
 * - `ui`: Safe for themes & accents to customize.
 * - `shell`: Desktop chrome & window glass/hairline surfaces.
 * - `status`: Operational alert semantics (success/warning/danger/info/neutral) — LOCKED against theme overrides.
 * - `domain`: Water conservancy / GIS / hydro engineering semantics — LOCKED against theme overrides.
 */
export const SWHI_TOKEN_TIERS: Readonly<Record<string, SemanticTokenTier>> = {
  // L2 UI Semantic Tokens
  '--swhi-color-surface-canvas': 'ui',
  '--swhi-color-surface-base': 'ui',
  '--swhi-color-surface-secondary': 'ui',
  '--swhi-color-surface-card': 'ui',
  '--swhi-color-surface-popover': 'ui',
  '--swhi-color-surface-muted': 'ui',
  '--swhi-color-text-primary': 'ui',
  '--swhi-color-text-secondary': 'ui',
  '--swhi-color-text-muted': 'ui',
  '--swhi-color-action-primary': 'ui',
  '--swhi-color-action-primary-hover': 'ui',
  '--swhi-color-action-on-primary': 'ui',
  '--swhi-color-action-secondary': 'ui',
  '--swhi-color-action-on-secondary': 'ui',
  '--swhi-color-accent-soft': 'ui',
  '--swhi-color-accent-foreground': 'ui',
  '--swhi-color-border-default': 'ui',
  '--swhi-color-border-input': 'ui',
  '--swhi-color-focus-ring': 'ui',
  '--swhi-color-motion-highlight': 'ui',

  // L3 Component & Sidebar Tokens
  '--swhi-color-sidebar-bg': 'ui',
  '--swhi-color-sidebar-fg': 'ui',
  '--swhi-color-sidebar-primary': 'ui',
  '--swhi-color-sidebar-on-primary': 'ui',
  '--swhi-color-sidebar-accent': 'ui',
  '--swhi-color-sidebar-accent-fg': 'ui',
  '--swhi-color-sidebar-border': 'ui',
  '--swhi-color-sidebar-ring': 'ui',

  // Standard Chart Series (theme-adaptable)
  '--swhi-color-chart-1': 'ui',
  '--swhi-color-chart-2': 'ui',
  '--swhi-color-chart-3': 'ui',
  '--swhi-color-chart-4': 'ui',
  '--swhi-color-chart-5': 'ui',
  '--swhi-color-chart-grid': 'ui',

  // L3 Shell Chrome Tokens
  '--swhi-shell-glass': 'shell',
  '--swhi-shell-glass-strong': 'shell',
  '--swhi-shell-glass-regular': 'shell',
  '--swhi-shell-glass-clear': 'shell',
  '--swhi-shell-glass-frosted': 'shell',
  '--swhi-shell-glass-border': 'shell',
  '--swhi-shell-glass-clear-border': 'shell',
  '--swhi-shell-glass-outline': 'shell',
  '--swhi-shell-menubar-bg': 'shell',
  '--swhi-shell-menubar-fg': 'shell',
  '--swhi-shell-dock-bg': 'shell',
  '--swhi-shell-dock-border': 'shell',
  '--swhi-shell-dock-shadow': 'shell',
  '--swhi-shell-window-chrome': 'shell',
  '--swhi-shell-window-chrome-inactive': 'shell',
  '--swhi-shell-window-surface': 'shell',
  '--swhi-shell-widget-bg': 'shell',
  '--swhi-shell-widget-border': 'shell',
  '--swhi-shell-widget-shadow': 'shell',
  '--swhi-shell-widget-blur': 'shell',
  '--swhi-shell-skin-hairline': 'shell',
  '--swhi-shell-sidebar-glow': 'shell',
  '--swhi-shell-header-sheen': 'shell',

  // Protected Status Semantic Tokens (mode-luminance only, never re-colored by holiday/brand themes)
  '--swhi-color-status-success': 'status',
  '--swhi-color-status-success-soft': 'status',
  '--swhi-color-status-warning': 'status',
  '--swhi-color-status-warning-soft': 'status',
  '--swhi-color-status-danger': 'status',
  '--swhi-color-status-danger-soft': 'status',
  '--swhi-color-status-destructive': 'status',
  '--swhi-color-status-on-destructive': 'status',
  '--swhi-color-status-info': 'status',
  '--swhi-color-status-info-soft': 'status',
  '--swhi-color-status-neutral': 'status',
  '--swhi-color-status-neutral-soft': 'status',

  // Protected Domain Semantic Tokens (Water Conservancy / GIS / Hydrological Engineering)
  '--swhi-color-domain-water': 'domain',
  '--swhi-color-domain-hydro-normal': 'domain',
  '--swhi-color-domain-flood-watch': 'domain',
  '--swhi-color-domain-flood-warning': 'domain',
  '--swhi-color-domain-flood-emergency': 'domain',
  '--swhi-color-domain-gis-selected': 'domain',
};

export const SAFE_SWHI_TOKEN_NAMES = new Set<string>(Object.keys(SWHI_TOKEN_TIERS));

/**
 * Legacy allow-listed CSS variables from v2.1 skins.ts retained for backward-compatible sanitization.
 */
export const SAFE_LEGACY_SKIN_VARS = new Set<string>([
  '--primary',
  '--primary-hover',
  '--ring',
  '--accent',
  '--accent-foreground',
  '--sidebar',
  '--sidebar-accent',
  '--sidebar-accent-foreground',
  '--sidebar-border',
  '--skin-hairline',
  '--skin-sidebar-glow',
  '--skin-header-sheen',
]);

const FORBIDDEN_CSS_PATTERNS = /url\s*\(|expression\s*\(|javascript:|@import|[;{}<>]|\\(?![0-9a-fA-F])/i;

const SAFE_TOKEN_VALUE_RE =
  /^(transparent|none|#[0-9a-fA-F]{3,8}|(rgb|rgba|hsl|hsla|oklab|oklch)\([0-9a-zA-Z.,%\s/+-]+\)|linear-gradient\([0-9a-zA-Z#.,%\s/+()-]+\)|radial-gradient\([0-9a-zA-Z#.,%\s/+()-]+\)(,\s*radial-gradient\([0-9a-zA-Z#.,%\s/+()-]+\))*)$/;

const SAFE_DIMENSION_RE = /^\d+(?:\.\d+)?(?:px|rem)$/;
const SHADOW_LENGTH = '(?:0|-?\\d+(?:\\.\\d+)?px)';
const SHADOW_COLOR =
  '(?:#[0-9a-fA-F]{3,8}|transparent|(?:rgb|rgba|hsl|hsla|oklab|oklch)\\([^)]+\\))';
const SAFE_SHADOW_LAYER_RE = new RegExp(
  `^(?:inset\\s+)?${SHADOW_LENGTH}(?:\\s+${SHADOW_LENGTH}){1,3}\\s+${SHADOW_COLOR}$`
);

function splitTopLevelCommas(value: string): string[] {
  const layers: string[] = [];
  let current = '';
  let depth = 0;
  for (const char of value) {
    if (char === '(') depth += 1;
    else if (char === ')') depth = Math.max(0, depth - 1);
    if (char === ',' && depth === 0) {
      layers.push(current.trim());
      current = '';
      continue;
    }
    current += char;
  }
  if (current.trim().length > 0) layers.push(current.trim());
  return layers;
}

export function isSafeTokenValue(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 240) return false;
  if (FORBIDDEN_CSS_PATTERNS.test(trimmed)) return false;
  if (SAFE_TOKEN_VALUE_RE.test(trimmed) || SAFE_DIMENSION_RE.test(trimmed)) return true;
  const layers = splitTopLevelCommas(trimmed);
  return layers.length > 0 && layers.length <= 4 && layers.every((layer) => SAFE_SHADOW_LAYER_RE.test(layer));
}

/**
 * Sanitizes incoming `--swhi-*` token records.
 * Rejects unknown names, unsafe CSS syntax (e.g. `url()`), and optionally blocks protected tiers.
 */
export function sanitizeThemeTokens(
  tokens?: Record<string, string> | null,
  options: { allowProtectedTiers?: boolean } = {}
): Record<string, string> {
  if (!tokens) return {};
  const allowProtected = options.allowProtectedTiers ?? false;
  const clean: Record<string, string> = {};

  for (const [key, rawValue] of Object.entries(tokens)) {
    const tier = SWHI_TOKEN_TIERS[key];
    if (!tier) continue;
    if (!allowProtected && (tier === 'status' || tier === 'domain')) {
      continue;
    }
    if (typeof rawValue !== 'string') continue;
    const trimmed = rawValue.trim();
    if (isSafeTokenValue(trimmed)) {
      clean[key] = trimmed;
    }
  }
  return clean;
}

/**
 * Backward-compatible sanitizer for legacy `skinTokens` overrides.
 */
export function sanitizeLegacySkinTokens(
  tokens?: Record<string, string> | null
): Record<string, string> {
  if (!tokens) return {};
  const clean: Record<string, string> = {};
  for (const [key, rawValue] of Object.entries(tokens)) {
    if (!SAFE_LEGACY_SKIN_VARS.has(key)) continue;
    if (typeof rawValue !== 'string') continue;
    const trimmed = rawValue.trim();
    if (trimmed.length > 0 && trimmed.length <= 160 && isSafeTokenValue(trimmed)) {
      clean[key] = trimmed;
    }
  }
  return clean;
}

export interface ThemeValidationResult {
  valid: boolean;
  errors: string[];
}

function collectDtcgLeaves(group: DtcgTokenGroup, pathPrefix: string, out: Array<{ path: string; leaf: DtcgTokenLeaf }>): void {
  for (const [key, val] of Object.entries(group)) {
    if (key.startsWith('$')) continue;
    const nextPath = pathPrefix ? `${pathPrefix}.${key}` : key;
    if (isDtcgTokenLeaf(val)) {
      out.push({ path: nextPath, leaf: val });
    } else if (typeof val === 'object' && val !== null) {
      collectDtcgLeaves(val, nextPath, out);
    }
  }
}

export function flattenDtcgGroup(
  group: DtcgTokenGroup,
  options: { allowProtectedTiers?: boolean } = {}
): Record<string, string> {
  const leaves: Array<{ path: string; leaf: DtcgTokenLeaf }> = [];
  collectDtcgLeaves(group, '', leaves);
  const raw: Record<string, string> = {};
  for (const { leaf } of leaves) {
    const cssVar = leaf.$extensions?.swhi?.cssVar;
    if (cssVar) {
      raw[cssVar] = leaf.$value;
    }
  }
  return sanitizeThemeTokens(raw, options);
}

/**
 * Validates a ThemePackage (manifest schema + DTCG token safety + status/domain protection).
 */
export function validateThemePackage(pkg: ThemePackage): ThemeValidationResult {
  const errors: string[] = [];
  const manifestCheck = ThemePackageManifestSchema.safeParse(pkg.manifest);
  if (!manifestCheck.success) {
    for (const issue of manifestCheck.error.issues) {
      errors.push(`manifest.${issue.path.join('.')}: ${issue.message}`);
    }
  }

  for (const mode of ['light', 'dark'] as const) {
    const leaves: Array<{ path: string; leaf: DtcgTokenLeaf }> = [];
    collectDtcgLeaves(pkg.modes[mode], mode, leaves);
    for (const { path, leaf } of leaves) {
      if (!isSafeTokenValue(leaf.$value)) {
        errors.push(`${path}: unsafe token value "${leaf.$value}"`);
      }
      const cssVar = leaf.$extensions?.swhi?.cssVar;
      if (cssVar) {
        const expectedTier = SWHI_TOKEN_TIERS[cssVar];
        if (!expectedTier) {
          errors.push(`${path}: unknown cssVar "${cssVar}"`);
        } else if (expectedTier === 'status' || expectedTier === 'domain') {
          errors.push(`${path}: theme package may not override protected ${expectedTier} token "${cssVar}"`);
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}
