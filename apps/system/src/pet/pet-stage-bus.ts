/**
 * Shared spatial & event bus bridging WallpaperLayer, WidgetBoard, WindowFrame, Dock, and DesktopPetStage.
 * Keeps all cross-layer desktop interactions decoupled, synchronous, and zero-allocation on idle frames.
 */

export interface StageRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface RegisteredWidgetSurface {
  instanceId: string;
  widgetId: string;
  rect: StageRect;
}

export interface WallpaperAnchorSignal {
  anchorId: string;
  label: string;
  actionLabel: string;
  x: number;
  y: number;
  source: 'user' | 'pet';
  seq: number;
}

export interface PetWidgetAlertSignal {
  instanceId: string;
  widgetId: string;
  reason: 'unread' | 'clock-chime' | 'data-bump';
  label: string;
  seq: number;
}

export interface PetStageSnapshot {
  /** Monotonic pulse map per wallpaper anchorId (triggers bamboo sway / ripples / pulse). */
  anchorPulses: Readonly<Record<string, number>>;
  /** Latest wallpaper hotspot interaction for the pet to react to. */
  lastAnchorSignal: WallpaperAnchorSignal | null;
  /** Currently perched widget instanceId (triggers spring squash & perch glow on that widget). */
  perchedWidgetId: string | null;
  /** Timestamp of the latest pet landing on a widget (re-triggers landing bounce). */
  perchLandingSeq: number;
  /** Currently dragged widget instanceId (triggers pet surprise jump & chase). */
  draggingWidgetId: string | null;
  /** Latest widget alert (e.g., hourly chime or unread message jump) for pet walk-over. */
  lastWidgetAlert: PetWidgetAlertSignal | null;
}

type Listener = () => void;

class DesktopPetStageBus {
  private widgetSurfaces = new Map<string, RegisteredWidgetSurface>();
  private listeners = new Set<Listener>();
  private seq = 0;

  private snapshot: PetStageSnapshot = {
    anchorPulses: {},
    lastAnchorSignal: null,
    perchedWidgetId: null,
    perchLandingSeq: 0,
    draggingWidgetId: null,
    lastWidgetAlert: null,
  };

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): PetStageSnapshot => this.snapshot;

  private emit(partial: Partial<PetStageSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...partial };
    this.listeners.forEach((fn) => fn());
  }

  registerWidgetSurface(surface: RegisteredWidgetSurface): void {
    this.widgetSurfaces.set(surface.instanceId, surface);
  }

  unregisterWidgetSurface(instanceId: string): void {
    this.widgetSurfaces.delete(instanceId);
    if (this.snapshot.perchedWidgetId === instanceId) {
      this.emit({ perchedWidgetId: null });
    }
  }

  getWidgetSurfaces(): RegisteredWidgetSurface[] {
    return Array.from(this.widgetSurfaces.values());
  }

  setDraggingWidget(instanceId: string | null): void {
    if (this.snapshot.draggingWidgetId === instanceId) return;
    this.emit({
      draggingWidgetId: instanceId,
      ...(instanceId && this.snapshot.perchedWidgetId === instanceId ? { perchedWidgetId: null } : {}),
    });
  }

  setPerchedWidget(instanceId: string | null): void {
    if (this.snapshot.perchedWidgetId === instanceId) return;
    this.emit({
      perchedWidgetId: instanceId,
      perchLandingSeq: instanceId ? this.snapshot.perchLandingSeq + 1 : this.snapshot.perchLandingSeq,
    });
  }

  triggerWallpaperAnchor(params: {
    anchorId: string;
    label: string;
    actionLabel: string;
    x: number;
    y: number;
    source: 'user' | 'pet';
  }): void {
    this.seq += 1;
    const prevCount = this.snapshot.anchorPulses[params.anchorId] ?? 0;
    this.emit({
      anchorPulses: {
        ...this.snapshot.anchorPulses,
        [params.anchorId]: prevCount + 1,
      },
      lastAnchorSignal: {
        ...params,
        seq: this.seq,
      },
    });
  }

  notifyWidgetAlert(params: {
    instanceId: string;
    widgetId: string;
    reason: 'unread' | 'clock-chime' | 'data-bump';
    label: string;
  }): void {
    this.seq += 1;
    this.emit({
      lastWidgetAlert: {
        ...params,
        seq: this.seq,
      },
    });
  }
}

export const desktopPetStageBus = new DesktopPetStageBus();
