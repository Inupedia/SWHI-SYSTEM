import type { RefObject } from 'react';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EditablePathBar,
  FsPaneToolbar,
} from '@swhi/system-ui';
import { ChevronDown, PanelRight } from '@swhi/system-ui/icons';
import { FsPathContextMenu } from '../menu/FsPathContextMenu';
import type { FsBrowserState } from '../state/useFsBrowser';

export interface FsBrowseToolbarProps {
  browser: FsBrowserState;
  enterpriseBrowse: boolean;
  narrowInspector: boolean;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onPickUpload: (files: FileList | null) => void;
  hiddenToolbarButtons?: readonly string[];
}

/** Shared path/actions toolbar — spans main list + inspector when 拉通. */
export function FsBrowseToolbar({
  browser,
  enterpriseBrowse,
  narrowInspector,
  fileInputRef,
  onPickUpload,
  hiddenToolbarButtons,
}: FsBrowseToolbarProps) {
  return (
    <>
      <FsPaneToolbar
        canGoUp={browser.canGoUp}
        onGoUp={browser.goUp}
        onRefresh={() => void browser.loadDir(browser.currentParentId)}
        pathSlot={
          <FsPathContextMenu
            hasHistory={browser.canGoBack || browser.historyMenuItems.length > 0}
            locationLabel={browser.pathStack.map((p) => p.label).join(' / ') || '当前位置'}
            onClearHistory={() => browser.clearNavHistory()}
            onEditPath={() => {
              const editBtn = document.querySelector<HTMLButtonElement>(
                '[data-slot="editable-path-bar"] button[aria-label*="编辑路径"]'
              );
              editBtn?.click();
            }}
          >
            <EditablePathBar
              segments={browser.pathStack.map((p, index) => ({
                id: p.id ?? `root-${index}`,
                label: p.label,
                onActivate: () => browser.activatePathSegment(index),
              }))}
              onSubmitPath={(value) => {
                const match = browser.historyMenuItems.find((item) => item.label === value);
                if (match) {
                  browser.applyVisit(match.frame, { recordHistory: false });
                  return;
                }
                const segment = browser.pathStack.findIndex((p) => p.label === value);
                if (segment >= 0) browser.activatePathSegment(segment);
              }}
              historyMenu={
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" size="icon-sm" variant="ghost" aria-label="历史路径">
                      <ChevronDown className="size-3.5" aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="macos-popover-glass max-h-64 w-64">
                    {browser.historyMenuItems.length === 0 ? (
                      <DropdownMenuItem disabled>暂无历史</DropdownMenuItem>
                    ) : (
                      browser.historyMenuItems.map((item) => (
                        <DropdownMenuItem
                          key={item.id}
                          onSelect={() => browser.applyVisit(item.frame, { recordHistory: false })}
                        >
                          {item.label}
                        </DropdownMenuItem>
                      ))
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              }
            />
          </FsPathContextMenu>
        }
        viewMode={browser.viewMode}
        onViewModeChange={browser.setViewMode}
        splitActive={browser.splitLocal}
        onToggleSplit={() => browser.setSplitLocal((v) => !v)}
        syncActive={browser.syncBrowsing}
        onToggleSync={() => browser.setSyncBrowsing(!browser.syncBrowsing)}
        compareActive={browser.compareActive}
        onToggleCompare={() => browser.setCompareActive(!browser.compareActive)}
        hiddenButtons={hiddenToolbarButtons}
        onUpload={() => fileInputRef.current?.click()}
        uploadDisabled={!enterpriseBrowse}
        trailing={
          <Button
            type="button"
            size="icon-sm"
            variant={browser.inspectorOpen && !narrowInspector ? 'secondary' : 'ghost'}
            aria-label="检查器"
            aria-pressed={browser.inspectorOpen}
            disabled={narrowInspector}
            title={narrowInspector ? '窗口过窄，检查器已自动收起' : '切换检查器'}
            onClick={() => browser.setInspectorOpen((v) => !v)}
          >
            <PanelRight className="size-3.5" aria-hidden="true" />
          </Button>
        }
        newFolderDisabled
      />
      <input
        ref={fileInputRef}
        type="file"
        className="sr-only"
        onChange={(event) => void onPickUpload(event.target.files)}
      />
    </>
  );
}
