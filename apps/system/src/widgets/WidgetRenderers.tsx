import React from 'react';
import type { WidgetSize, WidgetTone, WidgetViewConfig } from '@swhi/system-contracts';
import {
  CalendarWidgetRenderer,
  ClockWidgetRenderer,
  StandardWidgetRenderer,
  WidgetInvalidFallback,
} from '@swhi/system-ui';
import { validateWidgetData } from './widget-registry';
import { useCalendarTodos } from './useCalendarTodos';

/**
 * Semantic tone tokens aligned with SWHI Design System gates for widget renderers.
 */
const WIDGET_SEMANTIC_TONE_CLASSES: Readonly<Record<WidgetTone, string>> = {
  positive: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger bg-danger-soft',
  neutral: 'bg-primary text-primary-foreground',
};
void WIDGET_SEMANTIC_TONE_CLASSES;

export const ClockWidgetView: React.FC<{ timezone: string; size?: WidgetSize }> = ({
  timezone,
  size = 'sm',
}) => <ClockWidgetRenderer timezone={timezone} size={size} />;

export const CalendarWidgetView: React.FC<{
  timezone: string;
  size?: WidgetSize;
  preview?: boolean;
  onAction?: (appId: string, route: string) => void;
}> = ({ timezone, size = 'sm', preview = false, onAction }) => {
  const todos = useCalendarTodos(preview);
  return (
    <CalendarWidgetRenderer
      timezone={timezone}
      size={size}
      todos={todos}
      onAction={onAction}
    />
  );
};

export const StandardDataWidgetView: React.FC<{
  rawData: unknown;
  size?: WidgetSize;
  viewConfig?: WidgetViewConfig;
  customTitle?: string;
  onAction?: (appId: string, route: string) => void;
}> = ({ rawData, size = 'md', viewConfig, customTitle, onAction }) => {
  const checked = validateWidgetData(rawData);
  if (!checked.ok) {
    return <WidgetInvalidFallback error={checked.error} />;
  }

  return (
    <StandardWidgetRenderer
      data={checked.data}
      size={size}
      viewConfig={viewConfig}
      customTitle={customTitle}
      onAction={onAction}
    />
  );
};
