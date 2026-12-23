import type { FileNode } from '@swhi/system-contracts';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@swhi/system-ui';
import type { FileVersion, ResourceLink } from '../../api';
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
  onChange,
  onClose,
}: FileInspectorDialogProps) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="sm:max-w-lg" data-testid="file-inspector-dialog">
        <DialogHeader>
          <DialogTitle>简介与版本</DialogTitle>
          <DialogDescription className="truncate">{node.name}</DialogDescription>
        </DialogHeader>
        <div className="max-h-[70vh] flex flex-col">
          <FileInspector
            embedded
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
        </div>
      </DialogContent>
    </Dialog>
  );
}
