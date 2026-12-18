import React from 'react';
import type { StorageLocation } from '@swhi/system-contracts';
import { ScrollArea } from '@swhi/system-ui';
import {
  buildPreviewTargetFromResolvedReference,
  type ReferenceIntentRoute,
} from '../intents/files-intent';
import {
  ReferenceResolvingView,
  ReferenceRevealRestrictedView,
  ReferenceUnavailableView,
} from '../intents/ReferenceDirectViews';
import type { ReferenceViewState } from '../intents/useReferenceIntent';
import type { PreviewTarget } from '../preview/types';

export interface FilesReferenceStageProps {
  referenceView: ReferenceViewState;
  locationsById: ReadonlyMap<string, StorageLocation>;
  onRetryIntent: (intent: ReferenceIntentRoute) => void;
  onOpenDirectPreview: (target: PreviewTarget, mode: 'quick' | 'document') => void;
  onDirectDownload: (url: string, fileName: string) => void;
  onBackToBrowse: (navigateHome: boolean) => void;
}

export const FilesReferenceStage: React.FC<FilesReferenceStageProps> = ({
  referenceView,
  locationsById,
  onRetryIntent,
  onOpenDirectPreview,
  onDirectDownload,
  onBackToBrowse,
}) => {
  if (referenceView.status === 'resolving') {
    return <ReferenceResolvingView />;
  }

  if (referenceView.status === 'unavailable') {
    return (
      <ScrollArea className="min-h-0 flex-1" contentClassName="p-4">
        <ReferenceUnavailableView
          reason={referenceView.reason}
          message={referenceView.message}
          resourceId={referenceView.intent?.ref.resourceId}
          versionId={
            referenceView.intent?.ref.revision.mode === 'pinned'
              ? referenceView.intent.ref.revision.versionId
              : undefined
          }
          onRetry={referenceView.intent ? () => onRetryIntent(referenceView.intent!) : undefined}
          onBackToBrowse={() => onBackToBrowse(false)}
        />
      </ScrollArea>
    );
  }

  return (
    <ScrollArea className="min-h-0 flex-1" contentClassName="p-4">
      <ReferenceRevealRestrictedView
        resolved={referenceView.resolved}
        onPreview={() => {
          const target = buildPreviewTargetFromResolvedReference(
            referenceView.resolved,
            locationsById
          );
          onOpenDirectPreview(target, 'document');
        }}
        onDownload={() => {
          const target = buildPreviewTargetFromResolvedReference(
            referenceView.resolved,
            locationsById
          );
          if (target.directDownloadUrl) {
            onDirectDownload(target.directDownloadUrl, target.name);
          }
        }}
        onBackToBrowse={() => onBackToBrowse(true)}
      />
    </ScrollArea>
  );
};
