import { Button, FileGlyph } from '@swhi/system-ui';
import { formatBytes, formatModified, typeLabelFor } from '../lib/format';
import { FolderContentsPreview } from '../preview/FolderContentsPreview';
import { PreviewViewport } from '../preview/PreviewViewport';
import { useFsPreview } from '../preview/useFsPreview';
import type { FsBrowserState } from '../state/useFsBrowser';

export interface FsInspectorPanelProps {
  browser: FsBrowserState;
  onPreview: () => void;
}

export function FsInspectorPanel({ browser, onPreview }: FsInspectorPanelProps) {
  const single =
    browser.selectionCount === 1 ? browser.selectedEntry ?? null : null;
  const isFolder = single?.kind === 'folder';

  const preview = useFsPreview({
    entry: single && !isFolder ? single : null,
    localMounts: browser.localMounts,
    openEnterprise: browser.openEnterprisePreview,
    enabled: Boolean(single && !isFolder),
  });

  return (
    <aside
      className="flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden"
      data-testid="fs-inspector"
      aria-label="检查器"
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {browser.selectionCount === 0 ? (
          <div className="flex min-h-0 flex-1 items-center justify-center px-3">
            <p className="text-center text-control text-muted-foreground">选择要预览的项目</p>
          </div>
        ) : browser.selectionCount > 1 ? (
          <div className="flex flex-col gap-2 p-2">
            <p className="text-control font-medium text-foreground tabular">
              已选 {browser.selectionCount} 项
            </p>
            <p className="text-caption tabular text-muted-foreground">
              合计 {formatBytes(browser.selectedBytes)}
            </p>
            <Button size="sm" variant="ghost" onClick={browser.addSelectedToShelf}>
              全部暂存
            </Button>
          </div>
        ) : browser.selectedEntry ? (
          <>
            <div className="min-h-[11rem] max-h-[45%] shrink-0 overflow-hidden border-b border-border/40">
              {isFolder && single ? (
                <FolderContentsPreview
                  folder={single}
                  listDirPreview={browser.listDirPreview}
                />
              ) : (
                <PreviewViewport source={preview} compact />
              )}
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-auto p-2">
              <div className="flex items-center gap-2.5">
                <FileGlyph
                  kind={browser.selectedEntry.kind}
                  name={browser.selectedEntry.name}
                  mimeType={browser.selectedEntry.mimeType}
                  size="lg"
                />
                <div className="min-w-0">
                  <div className="truncate text-control font-semibold text-foreground">
                    {browser.selectedEntry.name}
                  </div>
                  <div className="text-caption text-muted-foreground">
                    {typeLabelFor(browser.selectedEntry)}
                  </div>
                </div>
              </div>
              <dl className="grid grid-cols-[4.5rem_1fr] gap-x-2 gap-y-1.5 text-caption">
                <dt className="text-muted-foreground">修改</dt>
                <dd className="text-foreground">
                  {formatModified(browser.selectedEntry.modifiedAt)}
                </dd>
                <dt className="text-muted-foreground">大小</dt>
                <dd className="tabular text-foreground">
                  {browser.selectedEntry.kind === 'folder'
                    ? '—'
                    : formatBytes(browser.selectedEntry.sizeBytes)}
                </dd>
                <dt className="text-muted-foreground">类型</dt>
                <dd className="truncate text-foreground">
                  {browser.selectedEntry.mimeType ?? typeLabelFor(browser.selectedEntry)}
                </dd>
              </dl>
              <div className="flex flex-wrap gap-1">
                {browser.selectedEntry.kind === 'file' ? (
                  <Button size="sm" variant="secondary" onClick={onPreview}>
                    快览
                  </Button>
                ) : null}
                <Button size="sm" variant="ghost" onClick={browser.addSelectedToShelf}>
                  暂存
                </Button>
              </div>
            </div>
          </>
        ) : null}
      </div>
    </aside>
  );
}
