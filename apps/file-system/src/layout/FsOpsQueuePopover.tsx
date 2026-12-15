import { ArkeIcon, Button, Popover, PopoverContent, PopoverTrigger } from '@swhi/system-ui';
import type { FsBrowserState } from '../state/useFsBrowser';

export interface FsOpsQueuePopoverProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tasks: FsBrowserState['opTasks'];
  onClearFinished: () => void;
}

/** Demo-level ops queue flyout — icon-only trigger (Arke: queue does not crowd the title bar). */
export function FsOpsQueuePopover({
  open,
  onOpenChange,
  tasks,
  onClearFinished,
}: FsOpsQueuePopoverProps) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          className="relative"
          data-testid="fs-ops-center"
          aria-label={tasks.length > 0 ? `传输队列（${tasks.length}）` : '传输队列'}
          title="传输队列"
        >
          <ArkeIcon name="history" className="text-foreground" />
          {tasks.length > 0 ? (
            <span className="absolute -right-0.5 -top-0.5 grid min-w-3.5 place-items-center rounded-full bg-primary px-0.5 text-[9px] leading-none text-primary-foreground tabular">
              {tasks.length > 9 ? '9+' : tasks.length}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="macos-popover-glass w-80">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-control font-medium">操作队列</span>
          <Button size="sm" variant="ghost" onClick={onClearFinished}>
            清除完成
          </Button>
        </div>
        {tasks.length === 0 ? (
          <p className="text-supporting text-muted-foreground">暂无任务</p>
        ) : (
          <ul className="flex max-h-56 flex-col gap-2 overflow-auto">
            {tasks.map((task) => (
              <li key={task.id} className="rounded-lg border border-border/60 px-2 py-1.5">
                <div className="truncate text-control text-foreground">{task.label}</div>
                <div className="text-caption tabular text-muted-foreground">
                  {task.kind} · {task.status} · {Math.round(task.progress * 100)}%
                </div>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
