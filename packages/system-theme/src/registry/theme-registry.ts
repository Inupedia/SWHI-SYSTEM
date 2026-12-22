import type { ThemeId } from '@swhi/system-contracts';
import type { ThemePackage } from '../schema/dtcg.js';
import { BUILTIN_THEME_PACKAGES } from '../themes/builtin.js';
import { validateThemePackage } from '../validation/validator.js';

export const DEFAULT_THEME_ID = 'jingwei' as const;

export class ThemeRegistry {
  private readonly packages = new Map<string, ThemePackage>();

  constructor(options: { includeBuiltins?: boolean } = {}) {
    if (options.includeBuiltins !== false) {
      for (const pkg of BUILTIN_THEME_PACKAGES) {
        this.packages.set(pkg.manifest.id, pkg);
      }
    }
  }

  register(pkg: ThemePackage): void {
    const check = validateThemePackage(pkg);
    if (!check.valid) {
      throw new Error(
        `Invalid theme package "${pkg.manifest?.id ?? 'unknown'}": ${check.errors.join('; ')}`
      );
    }
    this.packages.set(pkg.manifest.id, pkg);
  }

  unregister(themeId: ThemeId): boolean {
    if (themeId === DEFAULT_THEME_ID) return false;
    return this.packages.delete(themeId);
  }

  has(themeId: string): boolean {
    return this.packages.has(themeId);
  }

  get(themeId?: string | null): ThemePackage {
    if (themeId && this.packages.has(themeId)) {
      return this.packages.get(themeId)!;
    }
    return this.packages.get(DEFAULT_THEME_ID) ?? BUILTIN_THEME_PACKAGES[0]!;
  }

  list(): readonly ThemePackage[] {
    return Array.from(this.packages.values());
  }
}

export const defaultThemeRegistry = new ThemeRegistry();
