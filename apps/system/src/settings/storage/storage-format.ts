import React from 'react';
import { ToneBadge } from '@swhi/system-ui';

export function formatStorageBytes(bytes?: number): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes < 1024 * 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  return `${(bytes / (1024 * 1024 * 1024 * 1024)).toFixed(2)} TB`;
}

export function renderStorageStatusBadge(
  status?: 'online' | 'degraded' | 'offline'
): React.ReactNode {
  if (status === 'online') return React.createElement(ToneBadge, { tone: 'success', children: '在线' });
  if (status === 'degraded') {
    return React.createElement(ToneBadge, { tone: 'warning', children: '降级' });
  }
  return React.createElement(ToneBadge, { tone: 'danger', children: '离线' });
}
