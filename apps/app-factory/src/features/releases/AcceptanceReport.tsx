import { useEffect, useState } from 'react';
import type { VersionAcceptance } from '@swhi/app-factory-contracts';
import {
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Spinner,
} from '@swhi/system-ui';
import { ChevronDown, FileCheck2, MonitorCheck, ScanEye } from '@swhi/system-ui/icons';
import { fetchVersionAcceptance, isAbortError } from '../../api';
import { ErrorNotice } from '../../components/ErrorNotice';
import { StatusPill } from '../../components/StatusPill';
import { GATE_KEYS, GATE_LABELS, gateStatusLabel, gateStatusTone } from '../creations/status';

export function AcceptanceReport({
  creationId,
  versionId,
  versionLabel,
  defaultOpen = false,
}: {
  creationId: string;
  versionId: string;
  versionLabel?: string;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [report, setReport] = useState<VersionAcceptance | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open || report !== null) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    void fetchVersionAcceptance(creationId, versionId, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) {
          setReport(value);
          setError(null);
        }
      })
      .catch((caught) => {
        if (!controller.signal.aborted && !isAbortError(caught)) setError(caught);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [open, creationId, versionId, attempt, report]);

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="rounded-xl border border-border bg-surface-secondary/35">
      <CollapsibleTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="group h-10 w-full justify-between rounded-xl px-3 text-control font-medium text-foreground"
        >
          <span className="flex items-center gap-2">
            <FileCheck2 className="size-4 text-primary" aria-hidden="true" />
            <span>验收报告{versionLabel ? ` · v${versionLabel}` : ''}</span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className="size-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-180"
          />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="border-t border-border/70 p-3.5">
        {error ? (
          <ErrorNotice
            title="无法读取验收报告"
            error={error}
            onRetry={() => {
              setError(null);
              setReport(null);
              setAttempt((value) => value + 1);
            }}
          />
        ) : report ? (
          <div className="space-y-3.5 text-supporting">
            {report.qaReports.length > 0 && (
              <section className="space-y-2">
                <h3 className="flex items-center gap-1.5 font-semibold text-foreground">
                  <MonitorCheck className="size-3.5 text-primary" aria-hidden="true" />
                  双浏览器自动化验收
                </h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  {report.qaReports.map(({ engine, passed, failed, skipped }) => (
                    <div
                      key={engine}
                      className="rounded-lg border border-border bg-card px-3 py-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-medium capitalize text-foreground">{engine}</span>
                        <StatusPill tone={failed === 0 ? 'success' : 'danger'}>
                          {failed === 0 ? '全部通过' : `${failed} 项失败`}
                        </StatusPill>
                      </div>
                      <p className="mt-1 tabular-nums text-caption text-muted-foreground">
                        通过 {passed} · 失败 {failed} · 跳过 {skipped}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {report.visualReport && (
              <section className="space-y-1.5 rounded-lg border border-border bg-card p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 font-semibold text-foreground">
                    <ScanEye className="size-3.5 text-primary" aria-hidden="true" />
                    独立视觉审查
                  </h3>
                  <StatusPill tone={gateStatusTone(report.visualReport.verdict)}>
                    {gateStatusLabel(report.visualReport.verdict)}
                  </StatusPill>
                </div>
                <p className="factory-text text-muted-foreground">{report.visualReport.notes}</p>
                {report.visualReport.findings.length > 0 && (
                  <ul className="list-disc space-y-1 pl-4 text-foreground">
                    {report.visualReport.findings.map((finding) => (
                      <li key={finding.id} className="factory-text">
                        {finding.summary}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            {report.release && (
              <section className="space-y-2">
                {GATE_KEYS.map((key) => {
                  const stageGates = report.release?.gates[key] ?? [];
                  if (stageGates.length === 0) return null;
                  return (
                    <div key={key} className="space-y-1">
                      <h3 className="font-semibold text-foreground">{GATE_LABELS[key]}门禁</h3>
                      <ul className="space-y-1">
                        {stageGates.map((gate) => (
                          <li
                            key={gate.id}
                            className="flex items-start gap-2 rounded-lg border border-border/60 bg-card px-2.5 py-1.5"
                          >
                            <StatusPill tone={gateStatusTone(gate.status)}>
                              {gateStatusLabel(gate.status)}
                            </StatusPill>
                            <span className="factory-text text-muted-foreground">
                              {gate.detail || gate.id}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </section>
            )}

            {!report.release && !report.visualReport && report.qaReports.length === 0 && (
              <p className="text-muted-foreground">此版本没有可查看的验收证据。</p>
            )}
          </div>
        ) : loading ? (
          <p role="status" className="flex items-center gap-2 text-supporting text-muted-foreground">
            <Spinner aria-hidden="true" className="size-3.5" />
            正在读取验收报告…
          </p>
        ) : null}
      </CollapsibleContent>
    </Collapsible>
  );
}
