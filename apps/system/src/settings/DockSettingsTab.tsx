import React from 'react';
import { SegmentedControl, SettingsGroup, SettingsRow, Slider, Switch } from '@swhi/system-ui';
import type { DockPosition, MinimizeEffect, UserPreferences } from '@swhi/system-contracts';

export interface DockSettingsTabProps {
  prefs: UserPreferences;
  minimizeEffect: MinimizeEffect;
  onUpdatePreferences: (updater: (prev: UserPreferences) => UserPreferences) => void;
}

export const DockSettingsTab: React.FC<DockSettingsTabProps> = ({
  prefs,
  minimizeEffect,
  onUpdatePreferences,
}) => {
  const edgeSnap = prefs.windows?.edgeSnap ?? true;
  const tileGap = prefs.windows?.tileGap ?? true;

  return (
    <div className="space-y-6">
      <SettingsGroup title="程序坞">
        <SettingsRow
          label="位置"
          control={
            <SegmentedControl<DockPosition>
              ariaLabel="程序坞位置"
              value={prefs.dock.position}
              onValueChange={(position) =>
                onUpdatePreferences((p) => ({
                  ...p,
                  dock: { ...p.dock, position },
                }))
              }
              options={[
                { value: 'bottom', label: '底部', testId: 'settings-dock-pos-bottom' },
                { value: 'left', label: '左侧', testId: 'settings-dock-pos-left' },
                { value: 'right', label: '右侧', testId: 'settings-dock-pos-right' },
              ]}
            />
          }
        />
        <SettingsRow
          label="图标尺寸"
          control={
            <div className="flex items-center gap-3">
              <Slider
                aria-label="程序坞图标尺寸"
                min={44}
                max={72}
                step={2}
                value={[prefs.dock.iconSize]}
                onValueChange={(vals) => {
                  const next = vals[0];
                  if (typeof next === 'number') {
                    onUpdatePreferences((p) => ({
                      ...p,
                      dock: { ...p.dock, iconSize: next },
                    }));
                  }
                }}
                className="w-36"
              />
              <span className="tabular w-10 text-right font-mono text-supporting text-muted-foreground">
                {prefs.dock.iconSize}px
              </span>
            </div>
          }
        />
        <SettingsRow
          label="悬停放大"
          htmlFor="settings-switch-dock-magnification"
          control={
            <Switch
              id="settings-switch-dock-magnification"
              aria-label="悬停放大"
              checked={prefs.dock.magnification}
              onCheckedChange={(checked) =>
                onUpdatePreferences((p) => ({
                  ...p,
                  dock: { ...p.dock, magnification: checked },
                }))
              }
            />
          }
        />
        <SettingsRow
          label="自动隐藏"
          htmlFor="settings-switch-dock-autohide"
          control={
            <Switch
              id="settings-switch-dock-autohide"
              aria-label="自动隐藏"
              data-testid="settings-dock-autohide"
              checked={prefs.dock.autoHide}
              onCheckedChange={(checked) =>
                onUpdatePreferences((p) => ({
                  ...p,
                  dock: { ...p.dock, autoHide: checked },
                }))
              }
            />
          }
        />
        <SettingsRow
          label="最小化效果"
          control={
            <SegmentedControl<MinimizeEffect>
              ariaLabel="窗口最小化效果"
              value={minimizeEffect}
              onValueChange={(effect) =>
                onUpdatePreferences((p) => ({
                  ...p,
                  dock: { ...p.dock, minimizeEffect: effect },
                }))
              }
              options={[
                { value: 'scale', label: '缩放效果', testId: 'settings-dock-effect-scale' },
                { value: 'genie', label: '神奇效果', testId: 'settings-dock-effect-genie' },
              ]}
            />
          }
        />
      </SettingsGroup>

      <SettingsGroup title="窗口与视图">
        <SettingsRow
          label="拖拽至屏幕边缘自动分屏"
          htmlFor="settings-switch-window-edgesnap"
          control={
            <Switch
              id="settings-switch-window-edgesnap"
              aria-label="拖拽至屏幕边缘自动分屏"
              data-testid="settings-window-edgesnap"
              checked={edgeSnap}
              onCheckedChange={(checked) =>
                onUpdatePreferences((p) => ({
                  ...p,
                  windows: { ...(p.windows ?? { edgeSnap: true, tileGap: true }), edgeSnap: checked },
                }))
              }
            />
          }
        />
        <SettingsRow
          label="平铺窗口保留边距"
          htmlFor="settings-switch-window-tilegap"
          control={
            <Switch
              id="settings-switch-window-tilegap"
              aria-label="平铺窗口保留边距"
              data-testid="settings-window-tilegap"
              checked={tileGap}
              onCheckedChange={(checked) =>
                onUpdatePreferences((p) => ({
                  ...p,
                  windows: { ...(p.windows ?? { edgeSnap: true, tileGap: true }), tileGap: checked },
                }))
              }
            />
          }
        />
      </SettingsGroup>
    </div>
  );
};
