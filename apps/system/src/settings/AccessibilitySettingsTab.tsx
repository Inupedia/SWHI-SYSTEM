import React from 'react';
import { Button, SettingsGroup, SettingsRow, Switch } from '@swhi/system-ui';
import type { UserPreferences } from '@swhi/system-contracts';
import { RotateCcw } from '@swhi/system-ui/icons';
import {
  isReduceTransparencyActive,
  toggleReduceTransparencyPreferences,
} from './appearance-preset';

export interface AccessibilitySettingsTabProps {
  prefs: UserPreferences;
  onUpdatePreferences: (updater: (prev: UserPreferences) => UserPreferences) => void;
  onRequestReset: () => void;
}

export const AccessibilitySettingsTab: React.FC<AccessibilitySettingsTabProps> = ({
  prefs,
  onUpdatePreferences,
  onRequestReset,
}) => (
  <div className="space-y-6">
    <SettingsGroup title="视觉与动态">
      <SettingsRow
        label="高对比度"
        htmlFor="settings-switch-high-contrast"
        control={
          <Switch
            id="settings-switch-high-contrast"
            aria-label="高对比度"
            data-testid="settings-high-contrast"
            checked={prefs.accessibility.highContrast}
            onCheckedChange={(checked) =>
              onUpdatePreferences((p) => ({
                ...p,
                accessibility: { ...p.accessibility, highContrast: checked },
              }))
            }
          />
        }
      />
      <SettingsRow
        label="减弱动态效果"
        htmlFor="settings-switch-reduce-motion"
        control={
          <Switch
            id="settings-switch-reduce-motion"
            aria-label="减弱动态效果"
            data-testid="settings-reduce-motion"
            checked={prefs.accessibility.reduceMotion}
            onCheckedChange={(checked) =>
              onUpdatePreferences((p) => ({
                ...p,
                accessibility: { ...p.accessibility, reduceMotion: checked },
              }))
            }
          />
        }
      />
      <SettingsRow
        label="降低毛玻璃透明度"
        htmlFor="settings-switch-reduce-transparency"
        control={
          <Switch
            id="settings-switch-reduce-transparency"
            aria-label="降低毛玻璃透明度"
            data-testid="settings-reduce-transparency"
            checked={isReduceTransparencyActive(prefs)}
            onCheckedChange={(checked) =>
              onUpdatePreferences((p) => toggleReduceTransparencyPreferences(p, checked))
            }
          />
        }
      />
    </SettingsGroup>

    <SettingsGroup title="偏好重置">
      <SettingsRow
        label="恢复默认偏好"
        control={
          <Button type="button" size="md" variant="outline" onClick={onRequestReset}>
            <RotateCcw size={15} />
            恢复默认
          </Button>
        }
      />
    </SettingsGroup>
  </div>
);
