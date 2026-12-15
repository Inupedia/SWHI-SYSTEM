import type { Transition } from 'motion/react';

/**
 * Unified Motion Design System tokens shared by System Shell (@swhi/system),
 * all first-party apps, and App Factory generated applications.
 *
 * Always gate animations with `reduceMotion` accessibility preference or
 * MotionConfig `reducedMotion="user"`.
 */
export const MOTION_DURATIONS = {
  press: 0.1,
  tooltip: 0.14,
  collapseLabel: 0.14,
  dismiss: 0.15,
  feedback: 0.16,
  menu: 0.16,
  stage: 0.18,
  close: 0.18,
  view: 0.2,
  spotlight: 0.24,
  collapse: 0.28,
  maximize: 0.28,
  open: 0.3,
  launchpad: 0.32,
  notification: 0.34,
  minimize: 0.4,
} as const;

export const MOTION_EASINGS = {
  apple: [0.22, 1, 0.36, 1] as [number, number, number, number],
  collapse: [0.22, 1, 0.36, 1] as [number, number, number, number],
  collapseLabel: [0.23, 1, 0.32, 1] as [number, number, number, number],
  dismiss: [0.32, 0.16, 0.68, 0.52] as [number, number, number, number],
  launchpad: [0.2, 0.7, 0.2, 1] as [number, number, number, number],
  genie: [0.32, 0.72, 0, 1] as [number, number, number, number],
  easeOut: [0.16, 1, 0.3, 1] as [number, number, number, number],
  exit: [0.32, 0.16, 0.68, 0.52] as [number, number, number, number],
} as const;

export const MOTION_SPRINGS = {
  press: {
    type: 'spring' as const,
    stiffness: 520,
    damping: 34,
  },
  window: {
    type: 'spring' as const,
    stiffness: 330,
    damping: 29,
    mass: 0.88,
  },
  maximize: {
    type: 'spring' as const,
    stiffness: 360,
    damping: 32,
    mass: 0.82,
  },
  popover: {
    type: 'spring' as const,
    stiffness: 360,
    damping: 28,
    mass: 0.82,
  },
  drawer: {
    type: 'spring' as const,
    stiffness: 340,
    damping: 32,
    mass: 0.88,
  },
  reflow: {
    type: 'spring' as const,
    stiffness: 420,
    damping: 36,
    mass: 0.82,
  },
  selection: {
    type: 'spring' as const,
    stiffness: 460,
    damping: 36,
    mass: 0.75,
  },
  dockMagnify: {
    mass: 0.12,
    stiffness: 240,
    damping: 18,
  },
  dockAutoHide: {
    type: 'spring' as const,
    stiffness: 310,
    damping: 30,
    mass: 0.85,
  },
  notification: {
    type: 'spring' as const,
    stiffness: 380,
    damping: 30,
    mass: 0.85,
  },
  missionControl: {
    type: 'spring' as const,
    stiffness: 300,
    damping: 28,
    mass: 0.9,
  },
} as const;

/* Backward-compatible named tokens for System Shell */
export const EASE_APPLE: [number, number, number, number] = MOTION_EASINGS.apple;
export const EASE_LAUNCHPAD: [number, number, number, number] = MOTION_EASINGS.launchpad;
export const EASE_GENIE: [number, number, number, number] = MOTION_EASINGS.genie;
export const EASE_DISMISS: [number, number, number, number] = MOTION_EASINGS.dismiss;

export const SPRING_PRESS: Transition = MOTION_SPRINGS.press;
export const SPRING_WINDOW: Transition = MOTION_SPRINGS.window;
export const SPRING_POPOVER: Transition = MOTION_SPRINGS.popover;
export const SPRING_DRAWER: Transition = MOTION_SPRINGS.drawer;
export const SPRING_REFLOW: Transition = MOTION_SPRINGS.reflow;
export const SPRING_DOCK_MAGNIFY = MOTION_SPRINGS.dockMagnify;

export const INSTANT_TRANSITION: Transition = {
  duration: 0.01,
};

export const REDUCED_OPACITY_TRANSITION: Transition = {
  duration: 0.08,
  ease: MOTION_EASINGS.apple,
};

export const motionTransitions = {
  press: { duration: MOTION_DURATIONS.press, ease: MOTION_EASINGS.apple },
  pressSpring: MOTION_SPRINGS.press,
  tooltip: { duration: MOTION_DURATIONS.tooltip, ease: MOTION_EASINGS.apple },
  feedback: { duration: MOTION_DURATIONS.feedback, ease: MOTION_EASINGS.apple },
  dismiss: { duration: MOTION_DURATIONS.dismiss, ease: MOTION_EASINGS.dismiss },
  collapse: { duration: MOTION_DURATIONS.collapse, ease: MOTION_EASINGS.collapse },
  collapseLabel: { duration: MOTION_DURATIONS.collapseLabel, ease: MOTION_EASINGS.collapseLabel },
  drawer: MOTION_SPRINGS.drawer,
  reflow: MOTION_SPRINGS.reflow,
  window: MOTION_SPRINGS.window,
  menu: { duration: MOTION_DURATIONS.menu, ease: MOTION_EASINGS.apple },
  stage: { duration: MOTION_DURATIONS.stage, ease: MOTION_EASINGS.apple },
  view: { duration: MOTION_DURATIONS.view, ease: MOTION_EASINGS.apple },
  exit: { duration: MOTION_DURATIONS.dismiss, ease: MOTION_EASINGS.dismiss },
  reveal: { duration: 0.22, ease: MOTION_EASINGS.apple },
  metric: { duration: 0.32, ease: MOTION_EASINGS.easeOut },
  spotlight: MOTION_SPRINGS.popover,
  windowOpen: MOTION_SPRINGS.window,
  windowClose: { duration: MOTION_DURATIONS.close, ease: MOTION_EASINGS.dismiss },
  windowMaximize: MOTION_SPRINGS.maximize,
  windowMinimize: { duration: MOTION_DURATIONS.minimize, ease: MOTION_EASINGS.genie },
  launchpad: { duration: MOTION_DURATIONS.launchpad, ease: MOTION_EASINGS.launchpad },
  notification: MOTION_SPRINGS.notification,
  selection: MOTION_SPRINGS.selection,
} satisfies Record<string, Transition>;

export function pickTransition(reduceMotion: boolean, normal: Transition): Transition {
  return reduceMotion ? INSTANT_TRANSITION : normal;
}
