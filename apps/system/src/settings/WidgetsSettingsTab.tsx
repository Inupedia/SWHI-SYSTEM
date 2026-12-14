import React, { useMemo, useState } from 'react';
import { Button, SettingsGroup, SettingsRow, Switch } from '@swhi/system-ui';
import type { UserPreferences, WidgetDefinition } from '@swhi/system-contracts';
import { ArrowDown, ArrowUp } from '@swhi/system-ui/icons';
import {
  getOrderedActiveWidgets,
  moveWidgetPreference,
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

  const handleMove = (instanceId: string, title: string, direction: 'up' | 'down', idx: number) => {
    const nextPos = direction === 'up' ? idx : idx + 2;
    onUpdatePreferences((prev) =>
      moveWidgetPreference(prev, effectiveWidgets, instanceId, direction)
    );
    setLiveStatus(`已将「${title}」移至第 ${nextPos} 位`);
  };

  return (
    <div className="space-y-6">
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveStatus}
      </div>

      {orderedActive.length > 0 && (
        <SettingsGroup title="已启用顺序">
          {orderedActive.map(({ item, def }, idx) => (
            <SettingsRow
              key={item.instanceId}
              label={`${idx + 1}. ${def.title}`}
              control={
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="xs"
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
                    size="xs"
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
              }
            />
          ))}
        </SettingsGroup>
      )}

      <SettingsGroup title="桌面小组件">
        {effectiveWidgets.map((def) => {
          const enabled = prefs.widgets.items.some((w) => w.widgetId === def.id);
          return (
            <SettingsRow
              key={def.id}
              label={def.title}
              control={
                <Switch
                  aria-label={`启用小组件：${def.title}`}
                  data-testid={`settings-widget-toggle-${def.id}`}
                  checked={enabled}
                  onCheckedChange={() =>
                    onUpdatePreferences((prev) =>
                      toggleWidgetPreference(prev, def.id, effectiveWidgets)
                    )
                  }
                />
              }
            />
          );
        })}
      </SettingsGroup>
    </div>
  );
};
