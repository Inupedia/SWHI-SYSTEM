import { useEffect, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Button, FeedbackModal, SelectControl } from '@swhi/system-ui';
import { Empty } from '@swhi/system-ui/patterns';

type CellRun = [start: number, count: number, text: string];
type RowRun = [start: number, count: number, cells: CellRun[]];
interface Sheet {
  name: string;
  rowCount: number;
  columnCount: number;
  rows: RowRun[];
}
interface Workbook {
  sheets: Sheet[];
  truncated: boolean;
}

const rowHeight = 32;
const columnWidth = 128;
const rowLabelWidth = 64;
const rowsPerPage = 10_000;

function locateRun<T extends [number, number, unknown]>(runs: T[], index: number): T | undefined {
  let low = 0;
  let high = runs.length - 1;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    const run = runs[middle]!;
    if (index < run[0]) high = middle - 1;
    else if (index >= run[0] + run[1]) low = middle + 1;
    else return run;
  }
}

function columnName(index: number): string {
  let name = '';
  for (let current = index + 1; current > 0; current = Math.floor((current - 1) / 26)) {
    name = String.fromCharCode(65 + ((current - 1) % 26)) + name;
  }
  return name;
}

function WorksheetGrid({ sheet, page }: { sheet: Sheet; page: number }) {
  const scroll = useRef<HTMLDivElement>(null);
  const offset = page * rowsPerPage;
  const rows = useVirtualizer({
    count: Math.min(rowsPerPage, Math.max(1, sheet.rowCount - offset)), getScrollElement: () => scroll.current,
    estimateSize: () => rowHeight, overscan: 8, useFlushSync: false,
  });
  const columns = useVirtualizer({
    count: Math.max(1, sheet.columnCount), getScrollElement: () => scroll.current, horizontal: true,
    estimateSize: () => columnWidth, overscan: 3, useFlushSync: false,
  });
  const displayedColumns = columns.getVirtualItems();

  return (
    <div ref={scroll} role="region" aria-label={`${sheet.name} 工作表数据`} tabIndex={0}
      className="relative min-h-32 flex-1 overflow-auto focus-visible:outline-none" data-testid="worksheet-scroll">
      <div role="table" aria-label={sheet.name} aria-rowcount={sheet.rowCount + 1} aria-colcount={sheet.columnCount + 1}
        className="relative" style={{ width: rowLabelWidth + columns.getTotalSize(), height: rowHeight + rows.getTotalSize() }}>
        <div role="row" aria-rowindex={1} className="sticky top-0 z-20 h-8 border-b border-border bg-muted text-caption text-muted-foreground">
          <span aria-hidden="true" className="sticky start-0 z-10 block h-full w-16 border-e bg-muted" />
          {displayedColumns.map((column) => (
            <span key={column.index} role="columnheader" aria-colindex={column.index + 2}
              className="absolute inset-y-0 grid place-items-center border-e border-border"
              style={{ insetInlineStart: rowLabelWidth + column.start, width: column.size }}>{columnName(column.index)}</span>
          ))}
        </div>
        {rows.getVirtualItems().map((row) => {
          const index = offset + row.index;
          const cells = locateRun(sheet.rows, index)?.[2] ?? [];
          return (
            <div key={index} role="row" aria-rowindex={index + 2} className="absolute inset-x-0 h-8 border-b border-border"
              style={{ top: rowHeight + row.start }}>
              <span role="rowheader" aria-colindex={1} className="sticky start-0 z-10 grid h-full w-16 place-items-center border-e bg-muted text-caption text-muted-foreground">
                {index + 1}
              </span>
              {displayedColumns.map((column) => {
                const text = locateRun(cells, column.index)?.[2] ?? '';
                return <span key={column.index} role="cell" aria-colindex={column.index + 2} title={text || undefined}
                  className="absolute inset-y-0 truncate border-e border-border px-2 py-1.5 text-control"
                  style={{ insetInlineStart: rowLabelWidth + column.start, width: column.size }}>{text}</span>;
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function WorksheetViewer({ url }: { url: string }) {
  const [workbook, setWorkbook] = useState<Workbook>();
  const [error, setError] = useState('');
  const [sheetIndex, setSheetIndex] = useState(0);
  const [page, setPage] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    void fetch(url, { credentials: 'include', signal: request.signal }).then(async (response) => {
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: { message?: string } } | null;
        throw new Error(body?.error?.message ?? '无法读取工作簿');
      }
      const result = await response.json() as Workbook;
      if (!request.signal.aborted) setWorkbook(result);
    }).catch((reason: unknown) => {
      if (!request.signal.aborted) setError(reason instanceof Error ? reason.message : '无法读取工作簿');
    });
    return () => request.abort();
  }, [url]);

  if (error) {
    return (
      <div className="flex flex-1 items-center justify-center p-5">
        <Empty fill title="无法读取工作簿" detail="请关闭预览后重试，或下载原文件到本地查看。" />
        <FeedbackModal open tone="error" title="无法读取工作簿" message={error} />
      </div>
    );
  }
  if (!workbook) return <p role="status" className="p-5">正在读取工作表…</p>;
  const sheet = workbook.sheets[sheetIndex];
  if (!sheet) return <p role="status" className="p-5 text-muted-foreground">工作簿没有可显示的工作表</p>;
  const pages = Math.max(1, Math.ceil(sheet.rowCount / rowsPerPage));

  return (
    <section className="flex min-h-0 flex-1 flex-col" data-testid="worksheet-viewer">
      <div className="flex flex-wrap items-center gap-3 border-b px-4 py-2 text-control">
        <label className="flex items-center gap-2">
          工作表
          <SelectControl
            label="工作表"
            size="wide"
            value={String(sheetIndex)}
            onChange={(value) => { setSheetIndex(Number(value)); setPage(0); }}
            options={workbook.sheets.map((item, index) => ({ value: String(index), label: item.name }))}
          />
        </label>
        <span className="text-muted-foreground">{sheet.rowCount} 行 · {sheet.columnCount} 列</span>
        {pages > 1 && <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>前一组行</Button>
          <span aria-live="polite">{page + 1} / {pages}</span>
          <Button type="button" variant="outline" size="sm" disabled={page + 1 === pages} onClick={() => setPage(page + 1)}>后一组行</Button>
        </div>}
      </div>
      {workbook.truncated && <p role="status" className="border-b px-4 py-2 text-caption text-muted-foreground">工作簿超出在线预览容量，部分单元格已省略。完整数据请查看原文件。</p>}
      <WorksheetGrid key={`${sheetIndex}:${page}`} sheet={sheet} page={page} />
    </section>
  );
}
