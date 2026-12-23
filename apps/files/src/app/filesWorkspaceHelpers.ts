import type { FilesPickPurpose, StorageLocation } from '@swhi/system-contracts';
import type { Directory, smartViewLabels } from '../features/navigator/useFilesNavigation';
import type { LocalMountState } from '../local-fs';

export const defaultSortLabels: Partial<Record<keyof typeof smartViewLabels, string>> = {
  shared: '按共享时间',
  recent: '按访问时间',
  trash: '按删除时间',
};

export function triggerDirectDownload(url: string, fileName: string): void {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
}

export function buildSortOptions(
  defaultSortLabel: string | undefined,
  section: Directory
): { value: string; label: string }[] {
  const opts: { value: string; label: string }[] = [];
  if (defaultSortLabel) opts.push({ value: 'view-default', label: defaultSortLabel });
  if (section.kind === 'smart' && section.view === 'search') {
    opts.push({ value: 'relevance', label: '相关性' });
  }
  opts.push(
    { value: 'name', label: '按名称' },
    { value: 'updated', label: '按更新时间' },
    { value: 'size', label: '按大小' }
  );
  return opts;
}

export function resolveCurrentPageTitle(params: {
  section: Directory;
  localMount?: LocalMountState;
  breadcrumbs: ReadonlyArray<{ id: string | null; name: string }>;
  currentLocation: StorageLocation | null;
}): string {
  const { section, localMount, breadcrumbs, currentLocation } = params;
  if (section.kind === 'local') {
    return localMount ? `本地电脑 · ${localMount.rootName}` : '本地电脑';
  }
  if (section.kind === 'smart') {
    return section.label;
  }
  if (breadcrumbs.length > 0) {
    return breadcrumbs[breadcrumbs.length - 1]!.name;
  }
  return currentLocation?.name ?? '文件资源';
}

export function resolvePickerIneligibleHint(
  pickerSession: { purpose: FilesPickPurpose } | null,
  section: Directory,
  currentLocation: StorageLocation | null
): string | null {
  if (!pickerSession) return null;
  if (section.kind === 'local') {
    return pickerSession.purpose === 'submission'
      ? '正式提资不支持本地电脑目录中的未托管文件，请切换到企业托管空间。'
      : '本地电脑目录中的文件未托管，请切换到企业托管空间进行选择。';
  }
  if (section.kind === 'smart' && section.view === 'trash') {
    return '回收站中的非活跃文件不可选择，请切换到企业托管空间。';
  }
  if (section.kind === 'location' && currentLocation?.mode === 'external_ro') {
    return pickerSession.purpose === 'submission'
      ? '正式提资仅支持企业托管空间活跃文件，不支持 NAS 只读来源。'
      : 'NAS 只读来源暂不支持生成跨应用引用，请切换到企业托管空间。';
  }
  return null;
}
