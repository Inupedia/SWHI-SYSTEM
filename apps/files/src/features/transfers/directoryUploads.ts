export interface UploadSource {
  directories: string[];
  file?: File;
}

export function filesToUpload(files: FileList | File[], relativePaths = false): UploadSource[] {
  return Array.from(files, (file) => ({
    file,
    directories: relativePaths ? file.webkitRelativePath.split('/').filter(Boolean).slice(0, -1) : [],
  }));
}

async function readDroppedEntry(entry: FileSystemEntry, directories: string[], sources: UploadSource[]): Promise<void> {
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
    sources.push({ file, directories });
    return;
  }
  const path = [...directories, entry.name];
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  let empty = true;
  // Chromium returns directory entries in batches. Only an empty batch marks the end.
  for (;;) {
    const entries = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
    if (entries.length === 0) break;
    empty = false;
    for (const child of entries) await readDroppedEntry(child, path, sources);
  }
  if (empty) sources.push({ directories: path });
}

export async function readDroppedUploads(transfer: DataTransfer): Promise<UploadSource[]> {
  const sources: UploadSource[] = [];
  const items = Array.from(transfer.items).filter((item) => item.kind === 'file');
  // The drag data store is only readable while the drop event is being dispatched.
  const dropped = items.map((item) => ({ entry: item.webkitGetAsEntry?.(), file: item.getAsFile() }));
  if (!dropped.some(({ entry }) => entry)) return filesToUpload(transfer.files);

  for (const { entry, file } of dropped) {
    if (entry) await readDroppedEntry(entry, [], sources);
    else if (file) sources.push({ file, directories: [] });
  }
  return sources;
}
