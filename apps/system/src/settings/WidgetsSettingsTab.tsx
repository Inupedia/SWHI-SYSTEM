import React, { useMemo, useState } from 'react';
import {
  Button,
  SegmentedControl,
  SettingsGroup,
  SettingsRow,
  Switch,
  WIDGET_SIZE_META,
  WIDGET_SIZE_ORDER,
} from '@swhi/system-ui';
import {
  resolveWidgetSize,
  type UserPreferences,
  type WidgetDefinition,
  type WidgetSize,
} from '@swhi/system-contracts';
import { ArrowDown, ArrowUp } from '@swhi/system-ui/icons';
import {
  getOrderedActiveWidgets,
  moveWidgetPreference,
  resizeWidgetPreference,
  toggleWidgetPreference,
} from './widget-order';

export interface WidgetsSettingsTabProps {
  prefs: UserPreferences;
  effectiveWidgets: readonly WidgetDefinition[];
  onUpdatePreferences: (updater: (prev: UserPreferences) => UserPreferences) => void;
}

export const WidgetsSettingsTab: React.FC<WidgetsSettingsTabProps> = ({
  prefs,
  effectiveWidgets,
  onUpdatePreferences,
}) => {
  const [liveStatus, setLiveStatus] = useState('');

  const orderedActive = useMemo(
    () => getOrderedActiveWidgets(prefs.widgets.items, effectiveWidgets),
    [prefs.widgets.items, effectiveWidgets]
  );

  const activeWidgetIds = useMemo(
    () => new Set(orderedActive.map(({ def }) => def.id)),
    [orderedActive]
  );

  const inactiveWidgets = useMemo(
    () => effectiveWidgets.filter((def) => !activeWidgetIds.has(def.id)),
    [effectiveWidgets, activeWidgetIds]
  );

  const handleMove = (instanceId: string, title: string, direction: 'up' | 'down', idx: number) => {
    const nextPos = direction === 'up' ? idx : idx + 2;
    onUpdatePreferences((prev) =>
      moveWidgetPreference(prev, effectiveWidgets, instanceId, direction)
    );
    setLiveStatus(`已将「${title}」移至第 ${nextPos} 位`);
  };

  const handleResize = (instanceId: string, title: string, nextSize: WidgetSize) => {
    onUpdatePreferences((prev) =>
      resizeWidgetPreference(prev, effectiveWidgets, instanceId, nextSize)
    );
    setLiveStatus(`已将「${title}」尺寸切换为 ${WIDGET_SIZE_META[nextSize].label}`);
  };

  return (
    <div className="space-y-6">
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveStatus}
      </div>

      {orderedActive.length > 0 && (
        <SettingsGroup title="已启用小组件">
          {orderedActive.map(({ item, def }, idx) => {
            const customLabel =
              typeof item.config.label === 'string' && item.config.label.trim().length > 0
                ? `${def.title} · ${item.config.label.trim()}`
                : def.title;
            const currentSize = resolveWidgetSize(item.size, def.allowedSizes, def.defaultSize);
            const allowedOrdered = WIDGET_SIZE_ORDER.filter((s) => def.allowedSizes.includes(s));

            return (
              <SettingsRow
                key={item.instanceId}
                label={`${idx + 1}. ${customLabel}`}
                htmlFor={`settings-switch-widget-${item.instanceId}`}
                control={
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {allowedOrdered.length > 1 && (
                      <SegmentedControl
                        size="md"
                        ariaLabel={`${def.title} 尺寸`}
                        value={currentSize}
                        onValueChange={(next) => handleResize(item.instanceId, def.title, next)}
                        options={allowedOrdered.map((sz) => ({
                          value: sz,
                          label: WIDGET_SIZE_META[sz].shortLabel,
                          testId: `settings-widget-size-${item.instanceId}-${sz}`,
                        }))}
                      />
                    )}
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="md"
                        variant="outline"
                        disabled={idx === 0}
                        aria-label={`上移 ${def.title}`}
                        data-testid={`settings-widget-move-up-${def.id}`}
                        onClick={() => handleMove(item.instanceId, def.title, 'up', idx)}
                      >
                        <ArrowUp size={13} aria-hidden="true" />
                        上移
                      </Button>
                      <Button
                        type="button"
                        size="md"
                        variant="outline"
                        disabled={idx === orderedActive.length - 1}
                        aria-label={`下移 ${def.title}`}
                        data-testid={`settings-widget-move-down-${def.id}`}
                        onClick={() => handleMove(item.instanceId, def.title, 'down', idx)}
                      >
                        <ArrowDown size={13} aria-hidden="true" />
                        下移
                      </Button>
                    </div>
                    <Switch
                      id={`settings-switch-widget-${item.instanceId}`}
                      aria-label={`启用小组件：${def.title}`}
                      data-testid={`settings-widget-toggle-${def.id}`}
                      checked
                      onCheckedChange={() =>
                        onUpdatePreferences((prev) =>
                          toggleWidgetPreference(prev, def.id, effectiveWidgets)
                        )
                      }
                    />
                  </div>
                }
              />
            );
          })}
        </SettingsGroup>
      )}

      {inactiveWidgets.length > 0 && (
        <SettingsGroup title="未启用小组件">
          {inactiveWidgets.map((def) => (
            <SettingsRow
              key={def.id}
              label={def.title}
              htmlFor={`settings-switch-widget-off-${def.id}`}
              control={
                <Switch
                  id={`settings-switch-widget-off-${def.id}`}
                  aria-label={`启用小组件：${def.title}`}
                  data-testid={`settings-widget-toggle-${def.id}`}
                  checked={false}
                  onCheckedChange={() =>
                    onUpdatePreferences((prev) =>
                      toggleWidgetPreference(prev, def.id, effectiveWidgets)
                    )
                  }
                />
              }
            />
          ))}
        </SettingsGroup>
      )}
    </div>
  );
};
