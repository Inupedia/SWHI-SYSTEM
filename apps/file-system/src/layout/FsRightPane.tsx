import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EditablePathBar,
  FsPaneToolbar,
} from '@swhi/system-ui';
import { ChevronDown } from '@swhi/system-ui/icons';
import { isEnterpriseBrowse } from '../config/fsNav';
import { menuSourceFromSection } from '../menu/buildFsMenu';
import type { FsBrowserState } from '../state/useFsBrowser';
import { BrowserStage } from '../views/BrowserStage';
import { FsStageBody, FsStageEmpty } from '../views/FsStageBody';

export interface FsRightPaneProps {
  browser: FsBrowserState;
  hiddenToolbarButtons?: readonly string[];
}

/** Right split pane — chrome parity with FsMainPane (path toolbar only). */
export function FsRightPane({ browser, hiddenToolbarButtons }: FsRightPaneProps) {
  return (
    <div className="fs-pane-surface flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <FsPaneToolbar
        canGoUp={browser.rightPathStack.length > 1}
        onGoUp={browser.goRightUp}
        onRefresh={() => void browser.loadRightDir(browser.rightParentId)}
        pathSlot={
          <EditablePathBar
            segments={browser.rightPathStack.map((p, index) => ({
              id: p.id ?? `right-${index}`,
              label: p.label,
              onActivate: () => browser.activateRightPathSegment(index),
            }))}
            onSubmitPath={(value) => {
              const segment = browser.rightPathStack.findIndex((p) => p.label === value);
              if (segment >= 0) browser.activateRightPathSegment(segment);
            }}
            historyMenu={
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" size="icon-sm" variant="ghost" aria-label="历史路径">
                    <ChevronDown className="size-3.5" aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="macos-popover-glass max-h-64 w-64">
                  {browser.rightPathStack.length === 0 ? (
                    <DropdownMenuItem disabled>暂无路径</DropdownMenuItem>
                  ) : (
                    browser.rightPathStack.map((item, index) => (
                      <DropdownMenuItem
                        key={item.id ?? `rp-${index}`}
                        onSelect={() => browser.activateRightPathSegment(index)}
                      >
                        {browser.rightPathStack
                          .slice(0, index + 1)
                          .map((p) => p.label)
                          .join(' / ')}
                      </DropdownMenuItem>
                    ))
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            }
          />
        }
        viewMode={browser.rightViewMode}
        onViewModeChange={browser.setRightViewMode}
        splitActive
        onToggleSplit={() => browser.setSplitLocal(false)}
        syncActive={browser.syncBrowsing}
        onToggleSync={() => browser.setSyncBrowsing(!browser.syncBrowsing)}
        compareActive={browser.compareActive}
        onToggleCompare={() => browser.setCompareActive(!browser.compareActive)}
        hiddenButtons={hiddenToolbarButtons}
        uploadDisabled
        newFolderDisabled
      />

      {browser.rightSection === 'local' || browser.rightSection === 'nas' ? (
        <FsStageBody>
          <FsStageEmpty title="右侧窗格" detail="选择企业空间目录以浏览。" />
        </FsStageBody>
      ) : (
        <BrowserStage
          viewMode={browser.rightViewMode === 'columns' ? 'details' : browser.rightViewMode}
          entries={browser.rightEntries}
          selectedIds={browser.rightSelectedIds}
          selectionCount={browser.rightSelectionCount}
          listLoading={browser.rightListLoading}
          listError={browser.rightListError}
          paneFocused={false}
          menuSource={menuSourceFromSection(browser.rightSection) ?? 'enterprise'}
          canWrite={isEnterpriseBrowse(browser.rightSection)}
          hasClipboard={Boolean(browser.clipboard)}
          splitActive={browser.splitLocal}
          peerCanWrite={isEnterpriseBrowse(browser.section)}
          dragSection={browser.rightSection}
          shelfDragEnabled={browser.rightSection !== 'trash'}
          compareMarks={browser.compareMarks}
          onActivate={browser.activateRightEntry}
          onOpen={(entry) => {
            if (entry.kind === 'folder') browser.openRightFolder(entry);
          }}
          onOpenTab={(entry) => browser.openFolderInNewTab(entry)}
          onOpenSplit={(entry) => browser.openFolderInSplit(entry)}
          onInspect={() => browser.setInspectorOpen(true)}
          onClearSelection={() => browser.clearRightSelection()}
          onRefresh={() => void browser.loadRightDir(browser.rightParentId)}
          onViewMode={browser.setRightViewMode}
        />
      )}
    </div>
  );
}
