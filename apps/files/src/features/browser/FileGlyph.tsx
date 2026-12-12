import { FileCode, FileImage, FileSpreadsheet, FileText, Film, Folder, Music } from '@swhi/system-ui/icons';

export function FileGlyph({
  kind,
  extension,
  className = 'h-4 w-4',
}: {
  kind: 'file' | 'folder';
  extension: string;
  className?: string;
}) {
  if (kind === 'folder') {
    return <Folder className={`${className} fill-primary/15 text-primary`} />;
  }
  const ext = extension.toLowerCase();
  if (ext === 'pdf') return <FileText className={`${className} text-danger`} />;
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext)) {
    return <FileImage className={`${className} text-success`} />;
  }
  if (['csv', 'tsv', 'xls', 'xlsx'].includes(ext)) {
    return <FileSpreadsheet className={`${className} text-success`} />;
  }
  if (['json', 'geojson', 'ts', 'tsx', 'js', 'sql', 'xml', 'yaml', 'yml'].includes(ext)) {
    return <FileCode className={`${className} text-warning`} />;
  }
  if (['mp4', 'webm'].includes(ext)) return <Film className={`${className} text-info`} />;
  if (['mp3', 'wav', 'ogg'].includes(ext)) return <Music className={`${className} text-info`} />;
  return <FileText className={`${className} text-primary`} />;
}
