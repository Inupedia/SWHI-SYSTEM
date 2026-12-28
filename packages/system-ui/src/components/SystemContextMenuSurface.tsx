import * as React from 'react';
import type {
  SdkContextMenuEntry,
  SdkContextMenuIcon,
  SdkContextMenuLeafItem,
  SdkContextMenuTone,
} from '@swhi/system-contracts';
import {
  Check,
  ClipboardList,
  ClipboardPaste,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Focus,
  FolderPlus,
  FolderUp,
  Info,
  Layers,
  LayoutGrid,
  Link2,
  List,
  Mail,
  Maximize2,
  Minimize2,
  Palette,
  PanelLeft,
  PanelRight,
  Pencil,
  Plus,
  RefreshCw,
  Scissors,
  Search,
  Settings,
  Share2,
  Shrink,
  Sparkles,
  SquareCheckBig,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { cn } from '../lib/cn';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';

const ICON_COMPONENTS: Record<SdkContextMenuIcon, React.ComponentType<{ className?: string }>> = {
  cut: Scissors,
  copy: Copy,
  paste: ClipboardPaste,
  'clipboard-list': ClipboardList,
  'select-all': SquareCheckBig,
  trash: Trash2,
  edit: Pencil,
  search: Search,
  sparkles: Sparkles,
  'external-link': ExternalLink,
  link: Link2,
  mail: Mail,
  'layout-grid': LayoutGrid,
  palette: Palette,
  layers: Layers,
  eye: Eye,
  settings: Settings,
  minimize: Minimize2,
  maximize: Maximize2,
  restore: Shrink,
  'panel-left': PanelLeft,
  'panel-right': PanelRight,
  focus: Focus,
  close: X,
  'folder-plus': FolderPlus,
  upload: Upload,
  'folder-up': FolderUp,
  refresh: RefreshCw,
  list: List,
  grid: LayoutGrid,
  download: Download,
  share: Share2,
  star: Star,
  info: Info,
  plus: Plus,
  check: Check,
};

function toneClassName(tone?: SdkContextMenuTone): string | undefined {
  if (tone === 'destructive') {
    return 'text-destructive focus:bg-destructive/12 focus:text-destructive';
  }
  if (tone === 'warning') {
    return 'text-warning focus:bg-warning/12 focus:text-warning';
  }
  return undefined;
}

function renderIcon(icon?: SdkContextMenuIcon): React.ReactNode {
  if (!icon) return null;
  const IconComp = ICON_COMPONENTS[icon];
  if (!IconComp) return null;
  return <IconComp className="size-4 shrink-0" aria-hidden="true" />;
}

export interface SystemContextMenuSurfaceProps {
  open: boolean;
  anchor: { x: number; y: number } | null;
  items: readonly SdkContextMenuEntry[];
  onSelectItem: (itemId: string) => void;
  onOpenChange: (open: boolean) => void;
  ariaLabel?: string;
  testId?: string;
  className?: string;
  /** Suppress Radix close auto-focus on the 1x1 virtual trigger so focus returns cleanly to inputs or iframes. */
  preventCloseAutoFocus?: boolean;
}

/**
 * Controlled virtual-coordinate Liquid Glass context menu surface built on Radix DropdownMenu.
 * Integrates natively with Radix `FocusScope` + `DismissableLayer` stacks so right-clicking inside
 * an open `<Dialog>` preserves input text selection and `Escape` closes only the menu, not the dialog.
 */
export function SystemContextMenuSurface({
  open,
  anchor,
  items,
  onSelectItem,
  onOpenChange,
  ariaLabel = '系统上下文菜单',
  testId = 'system-context-menu',
  className,
  preventCloseAutoFocus = true,
}: SystemContextMenuSurfaceProps) {
  const effectiveOpen = open && anchor !== null && items.length > 0;

  const renderLeafItem = (entry: SdkContextMenuLeafItem, key: string) => {
    const toneClass = toneClassName(entry.tone);
    if (typeof entry.checked === 'boolean') {
      return (
        <DropdownMenuCheckboxItem
          key={key}
          checked={entry.checked}
          disabled={entry.disabled}
          data-menu-item-id={entry.id}
          className={cn('gap-2 rounded-lg', toneClass)}
          onSelect={() => onSelectItem(entry.id)}
        >
          {renderIcon(entry.icon)}
          <span className="min-w-0 flex-1 truncate">{entry.label}</span>
          {entry.shortcut ? <DropdownMenuShortcut>{entry.shortcut}</DropdownMenuShortcut> : null}
        </DropdownMenuCheckboxItem>
      );
    }

    return (
      <DropdownMenuItem
        key={key}
        disabled={entry.disabled}
        data-menu-item-id={entry.id}
        className={cn('gap-2', toneClass)}
        onSelect={() => onSelectItem(entry.id)}
      >
        {renderIcon(entry.icon)}
        <span className="min-w-0 flex-1 truncate">{entry.label}</span>
        {entry.shortcut ? <DropdownMenuShortcut>{entry.shortcut}</DropdownMenuShortcut> : null}
      </DropdownMenuItem>
    );
  };

  return (
    <DropdownMenu open={effectiveOpen} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <span
          aria-hidden="true"
          tabIndex={-1}
          data-slot="system-context-menu-anchor"
          className="pointer-events-none fixed size-px opacity-0"
          style={{
            left: `${Math.round(anchor?.x ?? 0)}px`,
            top: `${Math.round(anchor?.y ?? 0)}px`,
          }}
        />
      </DropdownMenuTrigger>
      {effectiveOpen ? (
        <DropdownMenuContent
          align="start"
          side="bottom"
          sideOffset={2}
          collisionPadding={8}
          aria-label={ariaLabel}
          data-testid={testId}
          data-slot="system-context-menu"
          className={cn('w-56', className)}
          onCloseAutoFocus={(event) => {
            if (preventCloseAutoFocus) {
              event.preventDefault();
            }
          }}
          onContextMenu={(event) => {
            event.preventDefault();
          }}
        >
          {items.map((entry, idx) => {
            if (entry.kind === 'separator') {
              return <DropdownMenuSeparator key={entry.id ?? `sep-${idx}`} />;
            }
            if (entry.kind === 'label') {
              return (
                <DropdownMenuLabel
                  key={entry.id ?? `lbl-${idx}`}
                  className="truncate text-caption font-normal text-muted-foreground"
                >
                  {entry.label}
                </DropdownMenuLabel>
              );
            }
            if (entry.kind === 'submenu') {
              return (
                <DropdownMenuSub key={entry.id}>
                  <DropdownMenuSubTrigger
                    disabled={entry.disabled}
                    data-menu-item-id={entry.id}
                    className="gap-2 rounded-lg px-2.5 py-1.5"
                  >
                    {renderIcon(entry.icon)}
                    <span className="min-w-0 flex-1 truncate">{entry.label}</span>
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="w-48">
                    {entry.children.map((child, childIdx) => {
                      if (child.kind === 'separator') {
                        return (
                          <DropdownMenuSeparator
                            key={child.id ?? `${entry.id}-sep-${childIdx}`}
                          />
                        );
                      }
                      if (child.kind === 'label') {
                        return (
                          <DropdownMenuLabel
                            key={child.id ?? `${entry.id}-lbl-${childIdx}`}
                            className="truncate text-caption font-normal text-muted-foreground"
                          >
                            {child.label}
                          </DropdownMenuLabel>
                        );
                      }
                      return renderLeafItem(child, child.id);
                    })}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              );
            }
            return renderLeafItem(entry, entry.id);
          })}
        </DropdownMenuContent>
      ) : null}
    </DropdownMenu>
  );
}
