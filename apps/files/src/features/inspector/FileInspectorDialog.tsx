import type { FileNode } from '@swhi/system-contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  ToneBadge,
} from '@swhi/system-ui';
import { Eye, Trash2 } from '@swhi/system-ui/icons';
import type { FileVersion, ResourceLink } from '../../api';
import { formatBytes } from '../../file-handlers';
import { FileGlyph } from '../browser/FileGlyph';
import { FileInspector } from './FileInspector';

export interface FileInspectorDialogProps {
  node: FileNode;
  location: string;
  isManagedLocation?: boolean;
  onPreview: () => void;
  onVersionUpload: (file: File) => void;
  onVersionPreview?: (version: FileVersion) => void;
  onVersionDownload: (version: FileVersion) => void;
  onOpenBusinessLink?: (link: ResourceLink) => void;
  onTrash?: () => void;
  onChange: () => Promise<void>;
  onClose: () => void;
}

export function FileInspectorDialog({
  node,
  location,
  isManagedLocation,
  onPreview,
  onVersionUpload,
  onVersionPreview,
  onVersionDownload,
  onOpenBusinessLink,
  onTrash,
  onChange,
  onClose,
}: FileInspectorDialogProps) {
  const canEdit = node.capabilities.includes('rename');
  const canPreview = node.capabilities.includes('preview');
  const canTrash = Boolean(onTrash && node.status === 'active' && node.capabilities.includes('trash'));

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        scrollable={false}
        className="flex max-h-[84dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[560px] sm:p-0"
        data-testid="file-inspector-dialog"
      >
        <DialogHeader className="shrink-0 border-b border-border/75 bg-surface-secondary/40 px-6 pb-4 pt-5 pr-14">
          <div className="flex items-start gap-3.5">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-border/80 bg-card shadow-soft">
              <FileGlyph kind={node.kind} extension={node.extension} className="size-6" />
            </div>
            <div className="min-w-0 flex-1">
              <DialogTitle className="break-words text-section-title font-semibold leading-snug text-foreground">
                {node.name}
              </DialogTitle>
              <DialogDescription asChild>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-muted-foreground">
                  <span className="tabular">
                    {node.kind === 'folder' ? '文件夹' : formatBytes(node.sizeBytes)}
                  </span>
                  {node.kind === 'file' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular font-medium text-foreground/80">V{node.version}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <ToneBadge tone={canEdit ? 'success' : 'warning'}>
                    {canEdit ? '可编辑' : '只读'}
                  </ToneBadge>
                  {(canPreview || canTrash) && (
                    <span className="ml-auto inline-flex items-center gap-1.5">
                      {canPreview && (
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          className="gap-1 px-2 text-caption"
                          onClick={() => {
                            onClose();
                            onPreview();
                          }}
                        >
                          <Eye className="size-3" aria-hidden="true" />
                          快速预览
                        </Button>
                      )}
                      {canTrash && onTrash && (
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          data-testid="inspector-btn-trash"
                          className="gap-1 border-danger/35 px-2 text-caption text-danger hover:bg-danger-soft hover:text-danger"
                          onClick={() => {
                            onClose();
                            onTrash();
                          }}
                        >
                          <Trash2 className="size-3" aria-hidden="true" />
                          移至回收站
                        </Button>
                      )}
                    </span>
                  )}
                </div>
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <FileInspector
          embedded
          defaultVersionsOpen={node.kind === 'file'}
          node={node}
          location={location}
          isManagedLocation={isManagedLocation}
          onPreview={() => {
            onClose();
            onPreview();
          }}
          onVersionUpload={onVersionUpload}
          onVersionPreview={onVersionPreview}
          onVersionDownload={onVersionDownload}
          onOpenBusinessLink={onOpenBusinessLink}
          onChange={onChange}
        />
      </DialogContent>
    </Dialog>
  );
}
