import type React from 'react';
import { PROTECTED_BASE_TOKENS } from '@swhi/system-theme';

const DARK_STATUS = PROTECTED_BASE_TOKENS.dark;

/**
 * Auth & lock cards always render on a dark glass surface even when the root
 * desktop theme is light. Scoping dark protected status tokens onto the card
 * subtree prevents light-mode opaque pastel fills (`#fff0f2` / `#fff5e3`) from
 * leaking through `--swhi-color-status-*` inheritance on `<html />`.
 */
export const AUTH_DARK_SURFACE_STYLE: React.CSSProperties = {
  '--swhi-color-status-warning': DARK_STATUS['--swhi-color-status-warning'],
  '--swhi-color-status-warning-soft': DARK_STATUS['--swhi-color-status-warning-soft'],
  '--swhi-color-status-danger': DARK_STATUS['--swhi-color-status-danger'],
  '--swhi-color-status-danger-soft': DARK_STATUS['--swhi-color-status-danger-soft'],
  '--swhi-color-status-destructive': DARK_STATUS['--swhi-color-status-destructive'],
  '--warning': DARK_STATUS['--swhi-color-status-warning'],
  '--warning-soft': DARK_STATUS['--swhi-color-status-warning-soft'],
  '--danger': DARK_STATUS['--swhi-color-status-danger'],
  '--danger-soft': DARK_STATUS['--swhi-color-status-danger-soft'],
  '--destructive': DARK_STATUS['--swhi-color-status-destructive'],
} as React.CSSProperties;
