import type { Transition } from '@swhi/system-ui/motion';

/**
 * Calibrated Apple / macOS-inspired physics tokens shared across System Shell surfaces.
 * Tuned for clearly perceptible, silky ~280-380ms settle (never abrupt 100ms snaps).
 * Always gate animations with `reduceMotion` accessibility preference.
 */
export const EASE_APPLE: [number, number, number, number] = [0.22, 1, 0.36, 1];
export const EASE_LAUNCHPAD: [number, number, number, number] = [0.2, 0.7, 0.2, 1];
export const EASE_GENIE: [number, number, number, number] = [0.32, 0.72, 0, 1];

export const SPRING_WINDOW: Transition = {
  type: 'spring',
  stiffness: 330,
  damping: 29,
  mass: 0.88,
};

export const SPRING_POPOVER: Transition = {
  type: 'spring',
  stiffness: 340,
  damping: 28,
  mass: 0.85,
};

export const SPRING_DRAWER: Transition = {
  type: 'spring',
  stiffness: 320,
  damping: 29,
  mass: 0.9,
};

export const SPRING_DOCK_MAGNIFY = {
  mass: 0.12,
  stiffness: 260,
  damping: 18,
} as const;

export const INSTANT_TRANSITION: Transition = {
  duration: 0.01,
};

export function pickTransition(reduceMotion: boolean, normal: Transition): Transition {
  return reduceMotion ? INSTANT_TRANSITION : normal;
}
