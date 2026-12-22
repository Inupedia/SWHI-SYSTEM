import type {
  AppearanceSupportLevel,
  ControlDensity,
  SdkThemeState,
  ThemeImmersionPreferences,
} from '@swhi/system-contracts';
import type { ResolvedThemeSnapshot } from '@swhi/system-theme';

export interface ThemeAdapterContext {
  /** Override target DOM root (defaults to `document.documentElement`). */
  root?: HTMLElement | null;
  /** Whether the document is currently hosted inside a SWHI desktop iframe. */
  isHosted?: boolean;
}

export interface ThemeAdapter {
  readonly name: string;
  apply(snapshot: ResolvedThemeSnapshot, context?: ThemeAdapterContext): void;
  dispose?(): void;
}

export interface ThemeClientLike {
  readonly theme: {
    get(): Promise<SdkThemeState>;
    subscribe(listener: (next: SdkThemeState) => void): () => void;
  };
}

export interface BindWorkspaceThemeOptions {
  adapter: ThemeAdapter;
  /** Optional local override of appearance support level (normally controlled by Host manifest). */
  support?: AppearanceSupportLevel;
  /** Optional target root element for DOM adapters. */
  root?: HTMLElement | null;
  /** Invoked after each applied theme snapshot. */
  onApplied?: (snapshot: ResolvedThemeSnapshot) => void;
  /** Invoked if initial `theme.get()` fails (fallback default theme is still applied). */
  onError?: (error: unknown) => void;
}

export interface BindStandaloneThemeOptions {
  adapter: ThemeAdapter;
  themeId?: string;
  root?: HTMLElement | null;
  onApplied?: (snapshot: ResolvedThemeSnapshot) => void;
}

export interface AntDesignThemeConfig {
  algorithm: 'default' | 'dark';
  token: {
    colorPrimary: string;
    colorPrimaryHover: string;
    colorBgBase: string;
    colorBgLayout: string;
    colorBgContainer: string;
    colorBgElevated: string;
    colorTextBase: string;
    colorTextSecondary: string;
    colorBorder: string;
    colorBorderSecondary: string;
    colorSuccess: string;
    colorWarning: string;
    colorError: string;
    colorInfo: string;
    borderRadius: number;
    borderRadiusSM: number;
    borderRadiusLG: number;
    fontSize: number;
    fontFamily: string;
    controlHeight: number;
    controlHeightSM: number;
  };
  components: {
    Layout: {
      bodyBg: string;
      siderBg: string;
      headerBg: string;
    };
    Menu: {
      itemSelectedBg: string;
      itemSelectedColor: string;
    };
  };
}

export interface CustomThemeVisualPayload {
  revision: number;
  resolvedTheme: 'light' | 'dark';
  themeId: string;
  material: ResolvedThemeSnapshot['material'];
  density: ControlDensity;
  fontScale: ResolvedThemeSnapshot['fontScale'];
  immersion: ThemeImmersionPreferences;
  reducedMotion: boolean;
  highContrast: boolean;
  tokens: Readonly<Record<string, string>>;
  typography: {
    sans: string;
    display: string;
    mono: string;
  };
  chartPalette: readonly string[];
  statusColors: {
    success: string;
    warning: string;
    danger: string;
    info: string;
    neutral: string;
  };
  domainColors: {
    water: string;
    hydroNormal: string;
    floodWatch: string;
    floodWarning: string;
    floodEmergency: string;
    gisSelected: string;
  };
}
