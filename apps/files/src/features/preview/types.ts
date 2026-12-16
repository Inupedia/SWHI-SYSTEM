export interface PreviewTarget {
  id: string;
  name: string;
  extension: string;
  mimeType: string;
  sizeBytes: number;
  sourceLabel: string;
  readOnly: boolean;
  /** Authorized HTTP URL (Range 206 supported) OR local Blob Object URL */
  contentUrl: string;
  /** Optional direct download URL (e.g. pinned version content endpoint with `?download=1`). */
  directDownloadUrl?: string;
  allowDownload?: boolean;
  officePreviewUrl?: string;
  worksheetPreviewUrl?: string;
  drawingPreviewUrl?: string;
  thumbnailKey?: string;
  isLocalFile?: boolean;
  localFile?: File;
  resourceRefJson?: string;
  sha256?: string | null;
  versionId?: string;
}
