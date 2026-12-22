import React from 'react';
import { AppIcon, Button } from '@swhi/system-ui';
import { X } from '@swhi/system-ui/icons';
import { useMissionControl } from '../mission-control/MissionControlContext';

export interface MissionControlWindowOverlayProps {
  targetId: string;
  testIdSuffix: string;
  title: string;
  dirty?: boolean;
  icon: string;
  accentColor?: string;
  onSelect: () => void;
  onClose: () => void;
}

/**
 * Shared Live Mission Control interactive selection overlay rendered on top of
 * real scaled windows (`WindowFrame` and `SettingsWindow`).
 */
export const MissionControlWindowOverlay: React.FC<MissionControlWindowOverlayProps> = ({
  targetId,
  testIdSuffix,
  title,
  dirty = false,
  icon,
  accentColor,
  onSelect,
  onClose,
}) => {
  const missionControl = useMissionControl();

  return (
    <div
      data-mission-card="true"
      data-testid={`mission-control-live-${testIdSuffix}`}
      onMouseEnter={() => missionControl.setHoveredId(targetId)}
      onMouseLeave={() =>
        missionControl.setHoveredId(
          missionControl.hoveredId === targetId ? null : missionControl.hoveredId
        )
      }
      className="group absolute inset-0 z-50 flex flex-col justify-between rounded-[var(--swhi-radius-window,16px)]"
    >
      <button
        type="button"
        aria-label={`切换到窗口 ${title}`}
        data-testid={`mission-control-select-${testIdSuffix}`}
        onClick={onSelect}
        className="h-full w-full cursor-pointer rounded-[var(--swhi-radius-window,16px)] bg-transparent focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary"
      />
      <Button
        type="button"
        variant="secondary"
        size="icon-sm"
        aria-label={`关闭窗口 ${title}`}
        tooltip={`关闭 ${title}`}
        data-testid={`mission-control-close-${testIdSuffix}`}
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        className="absolute -left-2.5 -top-2.5 z-10 size-8 rounded-full border border-border bg-card/95 text-foreground opacity-0 shadow-float transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-destructive hover:text-destructive-foreground"
      >
        <X className="size-4" aria-hidden="true" />
      </Button>
      <div className="pointer-events-none absolute -bottom-11 left-1/2 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-white/20 bg-black/75 px-3.5 py-1.5 text-supporting font-medium text-white shadow-float backdrop-blur-md">
        <AppIcon icon={icon} name={title} size={20} accentColor={accentColor} />
        <span>
          {dirty ? '● ' : ''}
          {title}
        </span>
      </div>
    </div>
  );
};
