import { useEffect, useMemo, useState } from 'react';
import type { FsPreviewSource } from '../useFsPreview';
import { loadPreviewBytes } from '../officeBytes';

const MAX_ROWS = 500;
const MAX_COLS = 40;

type SheetTable = {
  name: string;
  rows: string[][];
  truncated: boolean;
  totalRows: number;
  totalCols: number;
};

export function SheetPreview({
  source,
  compact = false,
}: {
  source: FsPreviewSource;
  compact?: boolean;
}) {
  const [sheets, setSheets] = useState<SheetTable[]>([]);
  const [active, setActive] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSheets([]);
    setActive(0);

    void (async () => {
      try {
        const XLSX = await import('xlsx');
        const bytes = await loadPreviewBytes(source);
        if (cancelled) return;
        const wb = XLSX.read(bytes, { type: 'array', dense: true });
        const parsed: SheetTable[] = wb.SheetNames.map((name) => {
          const sheet = wb.Sheets[name];
          if (!sheet) {
            return { name, rows: [], truncated: false, totalRows: 0, totalCols: 0 };
          }
          const aoa = XLSX.utils.sheet_to_json<(string | number | boolean | null)[]>(sheet, {
            header: 1,
            raw: false,
            defval: '',
          }) as unknown[][];
          const totalRows = aoa.length;
          const totalCols = aoa.reduce(
            (max, row) => Math.max(max, Array.isArray(row) ? row.length : 0),
            0
          );
          const sliceRows = aoa.slice(0, MAX_ROWS).map((row) => {
            const cells = Array.isArray(row) ? row : [];
            return Array.from({ length: Math.min(totalCols, MAX_COLS) }, (_, i) => {
              const v = cells[i];
              return v == null ? '' : String(v);
            });
          });
          return {
            name,
            rows: sliceRows,
            truncated: totalRows > MAX_ROWS || totalCols > MAX_COLS,
            totalRows,
            totalCols,
          };
        });
        if (!cancelled) {
          setSheets(parsed);
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '无法解析表格');
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [source]);

  const current = sheets[active] ?? null;
  const rowLimit = compact ? 40 : MAX_ROWS;
  const visibleRows = useMemo(
    () => current?.rows.slice(0, rowLimit) ?? [],
    [current, rowLimit]
  );

  if (loading) {
    return <p className="p-3 text-center text-caption text-muted-foreground">正在解析表格…</p>;
  }
  if (error) {
    return <p className="p-3 text-center text-caption text-muted-foreground">{error}</p>;
  }
  if (!current) {
    return <p className="p-3 text-center text-caption text-muted-foreground">空工作簿</p>;
  }

  return (
    <div
      className={
        compact
          ? 'flex max-h-48 min-h-[8rem] flex-col overflow-hidden'
          : 'flex min-h-0 flex-1 flex-col overflow-hidden'
      }
      data-testid="sheet-preview"
    >
      {sheets.length > 1 ? (
        <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-border/40 px-1 py-1">
          {sheets.map((s, i) => (
            <button
              key={s.name}
              type="button"
              className={
                i === active
                  ? 'rounded-sm bg-muted px-2 py-0.5 text-caption font-medium text-foreground'
                  : 'rounded-sm px-2 py-0.5 text-caption text-muted-foreground hover:bg-muted/60'
              }
              onClick={() => setActive(i)}
            >
              {s.name}
            </button>
          ))}
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-max min-w-full border-collapse text-caption">
          <tbody>
            {visibleRows.map((row, ri) => (
              <tr key={ri} className="border-b border-border/30">
                <td className="sticky left-0 bg-muted/40 px-1.5 py-0.5 text-muted-foreground tabular">
                  {ri + 1}
                </td>
                {row.map((cell, ci) => (
                  <td
                    key={ci}
                    className="max-w-[12rem] truncate px-1.5 py-0.5 text-foreground"
                    title={cell}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {current.truncated || (compact && current.rows.length > rowLimit) ? (
        <p className="shrink-0 border-t border-border/40 px-2 py-1 text-caption text-muted-foreground">
          已截断显示（最多 {MAX_ROWS} 行 × {MAX_COLS} 列
          {current.totalRows || current.totalCols
            ? `；原表约 ${current.totalRows}×${current.totalCols}`
            : ''}
          ）
        </p>
      ) : null}
    </div>
  );
}
