import React, { useEffect, useRef, useState } from 'react';
import { useEffectiveReduceMotion } from '@swhi/system-ui';
import { ThemeClickParticleGlyph } from '@swhi/system-ui/desktop-themes';
import { useWorkspaceSnapshot } from '../bindings/useWorkspace';

interface ClickBurstParticle {
  id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  rot: number;
  size: number;
}

const BURST_VECTORS = [
  { dx: -22, dy: -24, rot: -32, size: 15 },
  { dx: 20, dy: -26, rot: 28, size: 14 },
  { dx: -16, dy: 14, rot: -18, size: 12 },
  { dx: 22, dy: 12, rot: 36, size: 13 },
] as const;

/**
 * Passive GPU-composited click micro-particles across the System Shell.
 * Never intercepts pointer events and automatically turns off under Focus/ReduceMotion/HighContrast.
 */
export const ShellClickParticles: React.FC = () => {
  const themeId = useWorkspaceSnapshot((s) => s.preferences.themeId);
  const frameMascotEnabled = useWorkspaceSnapshot(
    (s) => s.preferences.immersion.frameMascotEnabled
  );
  const highContrast = useWorkspaceSnapshot((s) => s.preferences.accessibility.highContrast);
  const prefReduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const locked = useWorkspaceSnapshot((s) => s.session?.status === 'locked');
  const systemReduceMotion = useEffectiveReduceMotion();
  const reduceMotion = systemReduceMotion || prefReduceMotion;

  const active =
    themeId !== 'default' && frameMascotEnabled && !highContrast && !reduceMotion && !locked;
  const [particles, setParticles] = useState<ClickBurstParticle[]>([]);
  const nextIdRef = useRef(0);

  useEffect(() => {
    if (!active) {
      setParticles([]);
      return;
    }

    const timers = new Set<number>();
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const batch: ClickBurstParticle[] = BURST_VECTORS.map((vec) => {
        nextIdRef.current += 1;
        return {
          id: nextIdRef.current,
          x: e.clientX,
          y: e.clientY,
          dx: vec.dx,
          dy: vec.dy,
          rot: vec.rot,
          size: vec.size,
        };
      });
      const batchIds = new Set(batch.map((p) => p.id));
      setParticles((prev) => [...prev.slice(-12), ...batch]);
      const t = window.setTimeout(() => {
        timers.delete(t);
        setParticles((prev) => prev.filter((p) => !batchIds.has(p.id)));
      }, 360);
      timers.add(t);
    };

    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      timers.forEach((t) => window.clearTimeout(t));
      timers.clear();
    };
  }, [active]);

  if (!active || particles.length === 0) return null;

  return (
    <div
      aria-hidden="true"
      data-slot="shell-click-particles"
      className="pointer-events-none fixed inset-0 z-[var(--z-click-fx)] overflow-hidden"
    >
      {particles.map((p) => (
        <span
          key={p.id}
          className="swhi-click-particle"
          style={
            {
              left: p.x,
              top: p.y,
              '--fx-dx': `${p.dx}px`,
              '--fx-dy': `${p.dy}px`,
              '--fx-rot': `${p.rot}deg`,
            } as React.CSSProperties
          }
        >
          <ThemeClickParticleGlyph themeId={themeId} size={p.size} />
        </span>
      ))}
    </div>
  );
};
