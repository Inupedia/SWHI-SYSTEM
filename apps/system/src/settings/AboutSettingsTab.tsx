import React from 'react';
import { BrandLogo, SettingsGroup, SettingsRow } from '@swhi/system-ui';
import type { RuntimeCapabilities } from '@swhi/system-runtime';

export interface AboutSettingsTabProps {
  runtimeKind: string;
  capabilities: RuntimeCapabilities | null;
}

export const AboutSettingsTab: React.FC<AboutSettingsTabProps> = ({
  runtimeKind,
  capabilities,
}) => (
  <div className="space-y-4">
    <div className="surface-frame flex items-center gap-4 p-5">
      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-card p-2 shadow-soft ring-1 ring-border">
        <BrandLogo className="h-full w-full" aria-label="InupediaOS" />
      </div>
      <div>
        <h2 className="text-detail-title font-semibold tracking-tight text-foreground">
          InupediaOS
        </h2>
        <p className="text-supporting text-muted-foreground">
          Designed &amp; Developed by Inupedia
        </p>
      </div>
    </div>
    <SettingsGroup title="系统信息">
      <SettingsRow
        label="系统名称"
        control={<span className="text-control font-semibold text-foreground">InupediaOS</span>}
      />
      <SettingsRow
        label="作者"
        control={<span className="text-control font-medium text-primary">Inupedia</span>}
      />
      <SettingsRow
        label="版本"
        control={<span className="font-mono text-control text-muted-foreground">v0.2.0</span>}
      />
      <SettingsRow
        label="运行环境"
        control={
          <span className="font-mono text-control text-muted-foreground">{runtimeKind}</span>
        }
      />
      <SettingsRow
        label="本地能力"
        control={
          <span className="font-mono text-supporting text-muted-foreground">
            {capabilities
              ? `FS:${String(capabilities.localFilesystem)} · Proc:${String(capabilities.localProcess)} · Sandbox:${String(capabilities.localSandbox)}`
              : '检测中…'}
          </span>
        }
      />
    </SettingsGroup>
  </div>
);
