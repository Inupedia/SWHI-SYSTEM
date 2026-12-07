import type { Transition } from 'framer-motion';

/**
 * Calibrated Apple / macOS-inspired physics tokens shared across System Shell surfaces.
 * Always gate animations with `reduceMotion` accessibility preference.
 */
export const EASE_APPLE: [number, number, number, number] = [0.22, 1, 0.36, 1];
export const EASE_LAUNCHPAD: [number, number, number, number] = [0.2, 0.7, 0.2, 1];

export const SPRING_WINDOW: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 32,
  mass: 0.85,
};

export const SPRING_POPOVER: Transition = {
  type: 'spring',
  stiffness: 460,
  damping: 34,
  mass: 0.75,
};

export const SPRING_DRAWER: Transition = {
  type: 'spring',
  stiffness: 410,
  damping: 34,
  mass: 0.8,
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
