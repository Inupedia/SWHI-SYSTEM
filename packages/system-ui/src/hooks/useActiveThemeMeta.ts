import { useEffect, useState } from 'react';
import { BUILTIN_THEME_IDS, type BuiltinThemeId } from '@swhi/system-contracts';

export interface ActiveThemeDomState {
  themeId: BuiltinThemeId;
  resolvedTheme: 'light' | 'dark';
  emojiEnabled: boolean;
  frameMascotEnabled: boolean;
  cursorEnabled: boolean;
  petEnabled: boolean;
  highContrast: boolean;
  reduceMotion: boolean;
}

const VALID_THEMES = new Set<string>(BUILTIN_THEME_IDS);

function readDomThemeState(): ActiveThemeDomState {
  if (typeof document === 'undefined') {
    return {
      themeId: 'panda',
      resolvedTheme: 'dark',
      emojiEnabled: true,
      frameMascotEnabled: true,
      cursorEnabled: true,
      petEnabled: true,
      highContrast: false,
      reduceMotion: false,
    };
  }
  const root = document.documentElement;
  const rawId = root.getAttribute('data-swhi-theme') ?? root.getAttribute('data-theme-id') ?? 'panda';
  const themeId: BuiltinThemeId = VALID_THEMES.has(rawId) ? (rawId as BuiltinThemeId) : 'panda';
  const resolvedTheme =
    root.getAttribute('data-theme') === 'light' || !root.classList.contains('dark')
      ? 'light'
      : 'dark';
  const highContrast = root.getAttribute('data-high-contrast') === 'true';
  const reduceMotion = root.getAttribute('data-reduce-motion') === 'true';

  return {
    themeId,
    resolvedTheme,
    emojiEnabled: root.getAttribute('data-swhi-emoji') !== 'off',
    frameMascotEnabled: !highContrast && root.getAttribute('data-swhi-frame-mascot') !== 'off',
    cursorEnabled: !highContrast && root.getAttribute('data-swhi-cursor') !== 'off',
    petEnabled: !highContrast && root.getAttribute('data-swhi-pet') !== 'off',
    highContrast,
    reduceMotion,
  };
}

/**
 * Observes `document.documentElement` theme attributes written by `@swhi/system-theme-adapters`.
 * Enables zero-boilerplate reactive skinning (e.g. themed chat emojis, window controls) inside
 * both the host shell and cross-origin embedded app iframes.
 */
export function useActiveThemeMeta(): ActiveThemeDomState {
  const [state, setState] = useState<ActiveThemeDomState>(readDomThemeState);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const sync = () => {
      const next = readDomThemeState();
      setState((prev) =>
        prev.themeId === next.themeId &&
        prev.resolvedTheme === next.resolvedTheme &&
        prev.emojiEnabled === next.emojiEnabled &&
        prev.frameMascotEnabled === next.frameMascotEnabled &&
        prev.cursorEnabled === next.cursorEnabled &&
        prev.petEnabled === next.petEnabled &&
        prev.highContrast === next.highContrast &&
        prev.reduceMotion === next.reduceMotion
          ? prev
          : next
      );
    };

    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: [
        'class',
        'data-theme',
        'data-theme-id',
        'data-swhi-theme',
        'data-swhi-emoji',
        'data-swhi-frame-mascot',
        'data-swhi-cursor',
        'data-swhi-pet',
        'data-high-contrast',
        'data-reduce-motion',
      ],
    });
    return () => observer.disconnect();
  }, []);

  return state;
}
