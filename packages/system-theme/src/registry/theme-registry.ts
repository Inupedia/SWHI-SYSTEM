import type { ThemeId, ThemePresetId } from '@swhi/system-contracts';
import type { ThemePackage, ThemePreset } from '../schema/dtcg.js';
import { BUILTIN_THEME_PACKAGES, BUILTIN_THEME_PRESETS } from '../themes/builtin.js';
import { validateThemePackage } from '../validation/validator.js';

export class ThemeRegistry {
  private readonly packages = new Map<string, ThemePackage>();
  private readonly presets = new Map<string, ThemePreset>();

  constructor(options: { includeBuiltins?: boolean } = {}) {
    if (options.includeBuiltins !== false) {
      for (const pkg of BUILTIN_THEME_PACKAGES) {
        this.packages.set(pkg.manifest.id, pkg);
      }
      for (const preset of BUILTIN_THEME_PRESETS) {
        this.presets.set(preset.id, preset);
      }
    }
  }

  register(pkg: ThemePackage): void {
    const check = validateThemePackage(pkg);
    if (!check.valid) {
      throw new Error(`Invalid theme package "${pkg.manifest?.id ?? 'unknown'}": ${check.errors.join('; ')}`);
    }
    this.packages.set(pkg.manifest.id, pkg);
  }

  unregister(themeId: ThemeId): boolean {
    if (themeId === 'default') return false;
    return this.packages.delete(themeId);
  }

  has(themeId: string): boolean {
    return this.packages.has(themeId);
  }

  get(themeId?: string | null): ThemePackage {
    if (themeId && this.packages.has(themeId)) {
      return this.packages.get(themeId)!;
    }
    return this.packages.get('default') ?? BUILTIN_THEME_PACKAGES[0]!;
  }

  list(): readonly ThemePackage[] {
    return Array.from(this.packages.values());
  }

  registerPreset(preset: ThemePreset): void {
    this.presets.set(preset.id, preset);
  }

  getPreset(presetId?: ThemePresetId | string | null): ThemePreset | undefined {
    if (!presetId) return undefined;
    return this.presets.get(presetId);
  }

  listPresets(): readonly ThemePreset[] {
    return Array.from(this.presets.values());
  }
}

export const defaultThemeRegistry = new ThemeRegistry();
