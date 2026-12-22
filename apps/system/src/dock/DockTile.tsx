import React, { useCallback, useEffect } from 'react';
import { AppIcon, ContextMenu, ContextMenuTrigger, Tooltip, TooltipContent, TooltipTrigger } from '@swhi/system-ui';
import {
  AnimatePresence, EASE_APPLE, MOTION_SPRINGS, motion, registerShellAnchor, useSpring,
  type MotionValue,
} from '@swhi/system-ui/motion';

interface DockDividerProps {
  isVertical: boolean;
  baseSize: number;
  targetShift: MotionValue<number>;
}

export const DockDivider: React.FC<DockDividerProps> = ({ isVertical, baseSize, targetShift }) => {
  const smoothShift = useSpring(targetShift, MOTION_SPRINGS.dockMagnify);

  return (
    <motion.div
      aria-hidden="true"
      className="relative z-10 shrink-0 self-center rounded-full bg-foreground/20 dark:bg-white/22"
      style={
        isVertical
          ? { height: 1, width: Math.round(baseSize * 0.68), margin: '6px 0', y: smoothShift }
          : { width: 1, height: Math.round(baseSize * 0.68), margin: '0 6px', x: smoothShift }
      }
    />
  );
};

interface DockTileProps {
  anchorId: string;
  label: string;
  icon: string;
  accentColor?: string;
  size: number;
  targetScale: MotionValue<number>;
  targetShift: MotionValue<number>;
  dockPosition: 'bottom' | 'left' | 'right';
  reduceMotion: boolean;
  running?: boolean;
  minimized?: boolean;
  suspended?: boolean;
  bouncing?: boolean;
  /** App window is still loading: keep bouncing (macOS style) until it is ready. */
  launching?: boolean;
  badgeCount?: number;
  testId?: string;
  expanded?: boolean;
  controls?: string;
  onClick: () => void;
  menu?: React.ReactNode;
  onMenuOpenChange?: (open: boolean) => void;
}

export const DockTile: React.FC<DockTileProps> = ({
  anchorId,
  label,
  icon,
  accentColor,
  size,
  targetScale,
  targetShift,
  dockPosition,
  reduceMotion,
  running,
  minimized,
  suspended,
  bouncing,
  launching,
  badgeCount = 0,
  testId,
  expanded,
  controls,
  onClick,
  menu,
  onMenuOpenChange,
}) => {
  const isVertical = dockPosition === 'left' || dockPosition === 'right';

  // Register the LIVE visible icon button (inside the scaled container) so minimize/restore
  // targets the exact rendered visual center even while magnified or displaced
  const setButtonAnchorRef = useCallback(
    (node: HTMLButtonElement | null) => {
      registerShellAnchor(anchorId, node);
    },
    [anchorId]
  );

  useEffect(() => {
    return () => {
      registerShellAnchor(anchorId, null);
    };
  }, [anchorId]);

  const tooltipSide = dockPosition === 'left' ? 'right' : dockPosition === 'right' ? 'left' : 'top';

  const transformOrigin =
    dockPosition === 'left'
      ? '0% 50%'
      : dockPosition === 'right'
        ? '100% 50%'
        : '50% 100%';

  const dotPosClass =
    dockPosition === 'left'
      ? '-left-2 top-1/2 -translate-y-1/2'
      : dockPosition === 'right'
        ? '-right-2 top-1/2 -translate-y-1/2'
        : '-bottom-[7px] left-1/2 -translate-x-1/2';

  const isBouncing = (bouncing || launching) && !reduceMotion;
  const bounceAnimate = isBouncing
    ? dockPosition === 'left'
      ? { x: [0, 14, 0, 6, 0], y: 0 }
      : dockPosition === 'right'
        ? { x: [0, -14, 0, -6, 0], y: 0 }
        : { x: 0, y: [0, -16, 0, -7, 0] }
    : { x: 0, y: 0 };

  const tile = (
    <motion.div
      className="relative z-10 flex shrink-0 items-center justify-center overflow-visible"
      style={{
        width: size,
        height: size,
        x: isVertical ? 0 : targetShift,
        y: isVertical ? targetShift : 0,
      }}
    >
      <motion.div
        className="h-full w-full"
        style={{
          scale: targetScale,
          transformOrigin,
        }}
      >
        <Tooltip>
          <TooltipTrigger asChild>
            <motion.button
              ref={setButtonAnchorRef}
              type="button"
              data-testid={testId}
              aria-label={label}
              aria-expanded={expanded}
              aria-controls={controls}
              onClick={onClick}
              initial={false}
              animate={bounceAnimate}
              whileTap={reduceMotion ? undefined : { scale: 0.91 }}
              transition={
                isBouncing
                  ? {
                      duration: 0.58,
                      times: [0, 0.28, 0.54, 0.78, 1],
                      ease: EASE_APPLE,
                      // Loop until the window reports ready; settle via the idle transition below
                      repeat: launching ? Infinity : 0,
                      repeatDelay: 0.08,
                    }
                  : { duration: 0.18, ease: EASE_APPLE }
              }
              className="swhi-focus-ring relative h-full w-full rounded-[22.5%] p-0"
            >
              <AppIcon icon={icon} name={label} size={size} fluid accentColor={accentColor} />
              {badgeCount > 0 ? (
                <span
                  data-testid={testId ? `${testId}-badge` : undefined}
                  aria-label={`${badgeCount} 条未读`}
                  className="tabular pointer-events-none absolute -right-1.5 -top-1.5 z-20 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-destructive px-1 text-caption font-semibold leading-none text-destructive-foreground shadow-soft ring-2 ring-background/80"
                >
                  {badgeCount > 99 ? '99+' : badgeCount}
                </span>
              ) : null}
            </motion.button>
          </TooltipTrigger>
          <TooltipContent
            side={tooltipSide}
            sideOffset={12}
            data-testid={testId ? `${testId}-tooltip` : undefined}
            className="pointer-events-none whitespace-nowrap"
          >
            {badgeCount > 0 ? `${label}（${badgeCount > 99 ? '99+' : badgeCount} 条未读）` : label}
          </TooltipContent>
        </Tooltip>
      </motion.div>

      {/* macOS running indicator dot tucked neatly inside Dock baseline */}
      <AnimatePresence>
        {running && (
          <motion.span
            aria-hidden="true"
            initial={reduceMotion ? false : { scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={reduceMotion ? undefined : { scale: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE_APPLE }}
            className={`pointer-events-none absolute ${dotPosClass} h-1 w-1 rounded-full ${
              suspended
                ? 'bg-transparent ring-2 ring-warning'
                : minimized
                  ? 'bg-muted-foreground/55'
                  : 'bg-foreground'
            }`}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );

  if (!menu) return tile;
  return (
    <ContextMenu onOpenChange={onMenuOpenChange}>
      <ContextMenuTrigger asChild>{tile}</ContextMenuTrigger>
      {menu}
    </ContextMenu>
  );
};
