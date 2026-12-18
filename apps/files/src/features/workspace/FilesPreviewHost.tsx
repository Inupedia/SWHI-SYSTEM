import React, { lazy, Suspense } from 'react';
import { PreviewModal, Spinner } from '@swhi/system-ui';
import { QuickLookModal } from '../../components/QuickLookModal';
import type { useFilePreview } from '../preview/useFilePreview';

const DocumentViewer = lazy(() =>
  import('../preview/DocumentViewer').then((module) => ({ default: module.DocumentViewer }))
);

export interface FilesPreviewHostProps {
  preview: ReturnType<typeof useFilePreview>;
  onDownload: () => void;
}

export const FilesPreviewHost: React.FC<FilesPreviewHostProps> = ({ preview, onDownload }) => {
  if (preview.previewMode === 'document' && preview.previewTarget) {
    return (
      <Suspense
        fallback={
          <PreviewModal
            open
            onOpenChange={() => {}}
            ariaLabel="正在打开文件查看器"
            closeOnBackdropClick={false}
            closeOnEscape={false}
            panelClassName="h-auto w-auto rounded-xl px-5 py-3 sm:rounded-xl"
          >
            <div role="status" className="flex items-center gap-2 text-control text-foreground">
              <Spinner aria-hidden="true" />
              正在打开文件查看器…
            </div>
          </PreviewModal>
        }
      >
        <DocumentViewer
          target={preview.previewTarget}
          onDownload={onDownload}
          onFrame={preview.rememberPreviewFrame}
          onClose={preview.closePreview}
          onImageStep={preview.stepImage}
        />
      </Suspense>
    );
  }

  return (
    <QuickLookModal
      target={preview.previewTarget}
      onDownload={onDownload}
      onFrame={preview.rememberPreviewFrame}
      onOpenViewer={() => preview.setPreviewMode('document')}
      onStepItem={preview.stepQuickLook}
      canStepPrev={preview.canStepQuickLookPrev}
      canStepNext={preview.canStepQuickLookNext}
      onClose={preview.closePreview}
    />
  );
};
