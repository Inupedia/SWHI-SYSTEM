import React from 'react';
import { cn } from '@swhi/system-ui';

const TONE_MAP: Record<string, string> = {
  正常推进: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  已完成: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  已发布: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  核对可安排: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  可安排: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  已派发: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25',
  已确认: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25',
  执行中: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25',
  进行中: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25',
  审查中: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/25',
  待审查: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/25',
  已回复待审查: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/25',
  已复核关闭: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  需关注: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  待负荷核对: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  待核对: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  校核修改中: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  审查修改中: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  需协调: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25',
  进度预警: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25',
  逾期预警: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25',
  原则性: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25',
  紧急: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25',
  时间重叠: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25',
  待修改: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25',
};

export const StatusPill: React.FC<{ label: string; className?: string }> = ({ label, className }) => (
  <span
    className={cn(
      'inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-none',
      TONE_MAP[label] ?? 'border-border bg-secondary text-muted-foreground',
      className
    )}
  >
    {label}
  </span>
);
