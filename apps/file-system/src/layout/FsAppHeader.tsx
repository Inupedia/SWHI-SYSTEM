import {
  ArkeIcon,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@swhi/system-ui';
import { Upload } from '@swhi/system-ui/icons';
import type { Mode } from '../route';
import type { FsBrowserState } from '../state/useFsBrowser';
import { FsOpsQueuePopover } from './FsOpsQueuePopover';

export interface FsAppHeaderProps {
  title: string;
  mode: Mode;
  browser: FsBrowserState;
  narrowSidebar: boolean;
  onOpenSidebar: () => void;
  opsOpen: boolean;
  onOpsOpenChange: (open: boolean) => void;
  enterpriseBrowse: boolean;
  onUploadClick: () => void;
  onOpenPalette: () => void;
  onOpenLayoutEditor?: () => void;
  intentBusy: boolean;
  sdkReady: boolean;
  capabilitiesNote?: string;
  onConfirmPick?: () => void;
  onCancelPick?: () => void;
}

/**
 * Arke-like app chrome: history nav only + trailing ops/more.
 * Search lives on the pane toolbar (not this header).
 */
export function FsAppHeader({
  title,
  mode,
  browser,
  narrowSidebar,
  onOpenSidebar,
  opsOpen,
  onOpsOpenChange,
  enterpriseBrowse,
  onUploadClick,
  onOpenPalette,
  onOpenLayoutEditor,
  intentBusy,
  sdkReady,
  capabilitiesNote,
  onConfirmPick,
  onCancelPick,
}: FsAppHeaderProps) {
  return (
    <header
      className="macos-header-glass flex h-9 shrink-0 items-center gap-1 px-1.5 shadow-[inset_0_-1px_0_0_color-mix(in_oklab,var(--border)_55%,transparent)]"
      aria-label={title}
    >
      <div className="flex shrink-0 items-center gap-0.5">
        {narrowSidebar ? (
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label="打开导航"
            onClick={onOpenSidebar}
          >
            <ArkeIcon name="menu" className="text-muted-foreground" />
          </Button>
        ) : null}
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-label="后退"
          disabled={!browser.canGoBack}
          onClick={browser.goBack}
        >
          <ArkeIcon name="arrow-left" className="text-foreground" />
        </Button>
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-label="前进"
          disabled={!browser.canGoForward}
          onClick={browser.goForward}
        >
          <ArkeIcon name="arrow-right" className="text-foreground" />
        </Button>
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-label="上级目录"
          disabled={!browser.canGoUp}
          onClick={browser.goUp}
        >
          <ArkeIcon name="arrow-up" className="text-foreground" />
        </Button>
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-label="刷新"
          onClick={() => void browser.loadDir(browser.currentParentId)}
        >
          <ArkeIcon name="refresh" className="text-foreground" />
        </Button>
      </div>

      <div className="min-w-0 flex-1" aria-hidden />

      <div className="flex shrink-0 items-center gap-0.5">
        {mode === 'picker' ? (
          <>
            <Button
              variant="ghost"
              size="sm"
              disabled={intentBusy || !sdkReady}
              onClick={onCancelPick}
              data-testid="fs-picker-cancel"
            >
              取消
            </Button>
            <Button
              size="sm"
              disabled={intentBusy || !sdkReady}
              onClick={onConfirmPick}
              data-testid="fs-picker-confirm"
            >
              确认
            </Button>
          </>
        ) : null}
        <FsOpsQueuePopover
          open={opsOpen}
          onOpenChange={onOpsOpenChange}
          tasks={browser.opTasks}
          onClearFinished={browser.clearFinishedOps}
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" size="icon-sm" variant="ghost" aria-label="更多">
              <ArkeIcon name="more" className="text-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="macos-popover-glass">
            {enterpriseBrowse ? (
              <DropdownMenuItem onSelect={onUploadClick}>
                <Upload className="size-3.5" aria-hidden="true" />
                上传
              </DropdownMenuItem>
            ) : null}
            {mode !== 'picker' ? (
              <DropdownMenuItem onSelect={onOpenPalette}>命令面板</DropdownMenuItem>
            ) : null}
            {onOpenLayoutEditor ? (
              <DropdownMenuItem onSelect={onOpenLayoutEditor}>编辑布局</DropdownMenuItem>
            ) : null}
            {capabilitiesNote ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem disabled>{capabilitiesNote}</DropdownMenuItem>
                <DropdownMenuItem disabled>
                  {mode}
                  {sdkReady ? ' · SDK' : ''}
                  {browser.splitLocal ? ' · 双窗格' : ''}
                </DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
