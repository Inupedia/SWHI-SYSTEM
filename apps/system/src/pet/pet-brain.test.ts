import { describe, expect, it } from 'vitest';
import {
  clampPetPosition,
  pickNextAutonomousPlan,
  resolvePetDropTarget,
  type PetEnvironmentSample,
} from './pet-brain';

const BASE_ENV: PetEnvironmentSample = {
  viewportWidth: 1440,
  viewportHeight: 900,
  petSize: 74,
  anchors: [
    { id: 'bamboo-grove', label: '翠竹林', xPct: 0.16, yPct: 0.68, actionLabel: '摇竹落叶' },
    { id: 'bamboo-shoot', label: '嫩笋墩', xPct: 0.8, yPct: 0.74, actionLabel: '啃嫩竹笋' },
  ],
  widgets: [
    {
      instanceId: 'w-clock',
      widgetId: 'system.clock',
      rect: { left: 40, top: 64, width: 164, height: 164 },
    },
  ],
  focusedWindowTitlebar: { left: 260, top: 80, width: 820, height: 40 },
  hasObstructingWindow: false,
  dockRect: { left: 480, top: 820, width: 480, height: 74 },
};

describe('DesktopPetStage spatial brain', () => {
  it('perches strictly on focused window titlebar or Dock rim when a window obstructs the desktop', () => {
    const obstructed: PetEnvironmentSample = { ...BASE_ENV, hasObstructingWindow: true };

    const onWindow = pickNextAutonomousPlan(obstructed, 0);
    expect(onWindow.habitat).toBe('window-edge');
    expect(onWindow.y).toBeLessThan(BASE_ENV.focusedWindowTitlebar!.top);

    const onDock = pickNextAutonomousPlan(obstructed, 1);
    expect(onDock.habitat).toBe('dock-edge');
    expect(onDock.y).toBeLessThan(BASE_ENV.dockRect!.top);
  });

  it('cycles across desktop widgets and interactive wallpaper anchors when desktop is unobstructed', () => {
    const widgetPlan = pickNextAutonomousPlan(BASE_ENV, 0);
    expect(widgetPlan.habitat).toBe('widget');
    expect(widgetPlan.targetId).toBe('w-clock');

    const anchorPlan = pickNextAutonomousPlan(BASE_ENV, 1);
    expect(anchorPlan.habitat).toBe('anchor');
    expect(anchorPlan.arrivalState).toBe('interact');
  });

  it('snaps dropped pet onto nearby widgets, window titlebars, or wallpaper anchors', () => {
    const widgetDrop = resolvePetDropTarget(110, 90, BASE_ENV);
    expect(widgetDrop.habitat).toBe('widget');
    expect(widgetDrop.targetId).toBe('w-clock');

    const titlebarDrop = resolvePetDropTarget(540, 88, BASE_ENV);
    expect(titlebarDrop.habitat).toBe('window-edge');

    const anchorDrop = resolvePetDropTarget(0.16 * 1440 + 10, 0.68 * 900 - 10, BASE_ENV);
    expect(anchorDrop.habitat).toBe('anchor');
    expect(anchorDrop.targetId).toBe('bamboo-grove');
  });

  it('clamps coordinates inside viewport safe bounds below menubar', () => {
    const clamped = clampPetPosition(-50, 0, 1280, 720, 74);
    expect(clamped.x).toBeGreaterThanOrEqual(45);
    expect(clamped.y).toBeGreaterThanOrEqual(36);
  });
});
