import React from 'react';
import {
  cn,
  IconButton,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@swhi/system-ui';
import {
  AppWindow,
  Briefcase,
  ListTodo,
  PlusCircle,
} from '@swhi/system-ui/icons';

export type ResourceInsertKind = 'task' | 'project' | 'app';

const RESOURCE_MENU_ITEMS: readonly {
  type: ResourceInsertKind;
  label: string;
  cmd: string;
  Icon: typeof ListTodo;
  tone: string;
}[] = [
  {
    type: 'task',
    label: '引用任务',
    cmd: '/task',
    Icon: ListTodo,
    tone: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
  },
  {
    type: 'project',
    label: '引用项目',
    cmd: '/project',
    Icon: Briefcase,
    tone: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300',
  },
  {
    type: 'app',
    label: '引用应用',
    cmd: '/app',
    Icon: AppWindow,
    tone: 'bg-orange-500/12 text-orange-700 dark:text-orange-300',
  },
];

export interface ResourceInsertMenuProps {
  disabled: boolean;
  onBeforeOpen: () => void;
  onSelect: (kind: ResourceInsertKind) => void;
}

export function ResourceInsertMenu({
  disabled,
  onBeforeOpen,
  onSelect,
}: ResourceInsertMenuProps) {
  const [open, setOpen] = React.useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <IconButton
          type="button"
          size="sm"
          variant={open ? 'secondary' : 'ghost'}
          aria-label="引用任务、项目或应用"
          tooltip="引用任务、项目或应用 (/)"
          disabled={disabled}
          onClick={onBeforeOpen}
        >
          <PlusCircle className="size-[19px]" />
        </IconButton>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        sideOffset={8}
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="w-52 space-y-0.5 p-1.5"
      >
        {RESOURCE_MENU_ITEMS.map(({ type, label, cmd, Icon, tone }) => (
          <button
            key={type}
            type="button"
            data-ui-surface="custom-trigger"
            onClick={() => {
              setOpen(false);
              onSelect(type);
            }}
            className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-control transition-colors hover:bg-muted/80"
          >
            <span className={cn('flex size-6 shrink-0 items-center justify-center rounded-md', tone)}>
              <Icon className="size-3.5" />
            </span>
            <span className="flex-1 font-medium text-foreground">{label}</span>
            <span className="font-mono text-caption text-muted-foreground">{cmd}</span>
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
