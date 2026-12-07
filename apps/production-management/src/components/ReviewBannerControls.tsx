import React from 'react';
import { FlaskConical } from 'lucide-react';
import { useS01UiStore, type ReviewScenario } from '../stores/ui-store';
import { useS01Workspace } from '../bootstrap/workspace';

const SCENARIOS: Array<{ id: ReviewScenario; label: string }> = [
  { id: 'normal', label: '正常' },
  { id: 'empty', label: '空状态' },
  { id: 'loading', label: '加载中' },
  { id: 'error', label: '错误态' },
  { id: 'forbidden', label: '无权限' },
];

/**
 * Compact, honest Round 1 design-review indicator (clearly marking Mock Adapter data)
 * plus one-click state switcher for verifying empty/loading/error/forbidden states live.
 */
export const ReviewBannerControls: React.FC = () => {
  const { hostMode } = useS01Workspace();
  const scenario = useS01UiStore((s) => s.scenario);
  const setScenario = useS01UiStore((s) => s.setScenario);

  return (
    <div className="flex items-center gap-1.5">
      <span
        data-testid="s01-mock-badge"
        title="第一轮设计评审使用独立 Mock Repository，不替代生产 API"
        className="hidden items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300 xl:inline-flex"
      >
        <FlaskConical className="h-3 w-3" aria-hidden="true" />
        <span>评审演示数据 · Mock</span>
      </span>

      <select
        aria-label="切换评审状态"
        data-testid="s01-scenario-select"
        value={scenario}
        onChange={(e) => setScenario(e.target.value as ReviewScenario)}
        className="h-7 rounded-lg border border-border bg-background px-2 text-[11px] text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {SCENARIOS.map((s) => (
          <option key={s.id} value={s.id}>
            状态：{s.label}
          </option>
        ))}
      </select>

      <span
        data-testid="s01-host-status"
        className={`hidden h-2 w-2 rounded-full sm:inline-block ${
          hostMode === 'hosted' ? 'bg-emerald-500' : 'bg-slate-400'
        }`}
        title={hostMode === 'hosted' ? '已接入 SWHI System SDK 宿主' : '独立预览模式'}
      />
    </div>
  );
};
