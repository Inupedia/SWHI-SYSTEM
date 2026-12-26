import React from 'react';
import type { WorkArea } from '@swhi/system-contracts';
import {
  AnimatePresence,
  EASE_APPLE,
  MOTION_SPRINGS,
  motion,
  pickTransition,
} from '@swhi/system-ui/motion';
import { resolveEdgeSnapPreviewBounds, type EdgeSnapTarget } from './snap-detection';

export interface WindowSnapPreviewProps {
  target: EdgeSnapTarget | null;
  workArea: WorkArea;
  zIndex: number;
  reduceMotion: boolean;
  highContrast: boolean;
}

export const WindowSnapPreview: React.FC<WindowSnapPreviewProps> = ({
  target,
  workArea,
  zIndex,
  reduceMotion,
  highContrast,
}) => {
  const bounds = target ? resolveEdgeSnapPreviewBounds(target, workArea) : null;

  return (
    <AnimatePresence>
      {target && bounds && (
        <motion.div
          key="window-snap-preview"
          aria-hidden="true"
          data-testid="window-snap-preview"
          data-snap-target={target}
          initial={
            reduceMotion
              ? {
                  opacity: 1,
                  left: bounds.x,
                  top: bounds.y,
                  width: bounds.width,
                  height: bounds.height,
                }
              : {
                  opacity: 0,
                  scale: 0.97,
                  left: bounds.x,
                  top: bounds.y,
                  width: bounds.width,
                  height: bounds.height,
                }
          }
          animate={{
            opacity: 1,
            scale: 1,
            left: bounds.x,
            top: bounds.y,
            width: bounds.width,
            height: bounds.height,
          }}
          exit={
            reduceMotion
              ? undefined
              : {
                  opacity: 0,
                  scale: 0.98,
                  transition: { duration: 0.14, ease: EASE_APPLE },
                }
          }
          transition={pickTransition(reduceMotion, MOTION_SPRINGS.maximize)}
          style={{ position: 'fixed', zIndex }}
          className={`swhi-glass-clear pointer-events-none rounded-[var(--swhi-radius-window,16px)] ${
            highContrast
              ? 'border-2 border-primary bg-primary/20'
              : 'ring-2 ring-primary/45'
          }`}
        >
          <div className="h-full w-full rounded-[inherit] bg-primary/10" />
        </motion.div>
      )}
    </AnimatePresence>
  );
};
