import { FileGlyph } from '@swhi/system-ui';
import type { FsEntry } from '@swhi/file-system-contracts';

export function OfficeLegacyStub({ entry }: { entry: FsEntry }) {
  const local = entry.id.startsWith('local:') || entry.sourceKind === 'local_browser';
  const message = local
    ? '旧版 Office 格式（doc/ppt 等）无法在浏览器直接预览；请另存为 docx/pptx，或待企业转换服务接入。'
    : '旧版 Office 格式转换预览待接入（FS-S5）；请另存为 docx/pptx。';

  return (
    <div className="flex h-full min-h-[8rem] flex-col items-center justify-center gap-2 px-3 py-6">
      <FileGlyph kind="file" name={entry.name} mimeType={entry.mimeType} size="lg" />
      <p className="text-center text-caption text-muted-foreground">{message}</p>
    </div>
  );
}
