import { Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@swhi/system-ui';

export interface FilesLoadingSkeletonProps {
  mode: 'list' | 'grid';
  count?: number;
}

const LIST_NAME_WIDTHS = ['w-44', 'w-56', 'w-36', 'w-52', 'w-40', 'w-48', 'w-32', 'w-44'] as const;

export function FilesLoadingSkeleton({ mode, count }: FilesLoadingSkeletonProps) {
  if (mode === 'grid') {
    const cards = count ?? 10;
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="正在加载文件列表"
        data-testid="files-loading-skeleton"
        data-mode="grid"
        className="grid flex-1 grid-cols-2 content-start gap-3 p-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
      >
        <span className="sr-only">正在加载文件列表</span>
        {Array.from({ length: cards }, (_, index) => (
          <div
            key={index}
            aria-hidden="true"
            className="flex flex-col items-center rounded-xl border border-border bg-card p-3"
          >
            <Skeleton className="mb-2.5 h-14 w-14 rounded-lg" />
            <Skeleton className="h-3.5 w-3/4 rounded" />
            <Skeleton className="mt-2 h-3 w-1/2 rounded" />
          </div>
        ))}
      </div>
    );
  }

  const rows = count ?? 8;
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="正在加载文件列表"
      data-testid="files-loading-skeleton"
      data-mode="list"
      className="min-h-0 flex-1 overflow-hidden"
    >
      <span className="sr-only">正在加载文件列表</span>
      <Table containerProps={null} aria-hidden="true">
        <TableHeader>
          <TableRow>
            <TableHead>名称</TableHead>
            <TableHead className="hidden w-28 md:table-cell">大小</TableHead>
            <TableHead className="hidden w-36 lg:table-cell">类型 / 状态</TableHead>
            <TableHead className="hidden w-40 sm:table-cell">更新时间</TableHead>
            <TableHead className="w-32 text-right">操作</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {Array.from({ length: rows }, (_, index) => (
            <TableRow key={index} className="h-11 hover:bg-transparent">
              <TableCell>
                <div className="flex items-center gap-2.5">
                  <Skeleton className="size-4 shrink-0 rounded" />
                  <Skeleton className={`h-3.5 rounded ${LIST_NAME_WIDTHS[index % LIST_NAME_WIDTHS.length]}`} />
                </div>
              </TableCell>
              <TableCell className="hidden md:table-cell">
                <Skeleton className="h-3.5 w-14 rounded" />
              </TableCell>
              <TableCell className="hidden lg:table-cell">
                <Skeleton className="h-3.5 w-16 rounded" />
              </TableCell>
              <TableCell className="hidden sm:table-cell">
                <Skeleton className="h-3.5 w-24 rounded" />
              </TableCell>
              <TableCell className="text-right">
                <div className="inline-flex items-center gap-1.5">
                  <Skeleton className="size-6 rounded-md" />
                  <Skeleton className="size-6 rounded-md" />
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
