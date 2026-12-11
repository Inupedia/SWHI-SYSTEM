import { useEffect, useState } from 'react';
import type { VersionAcceptance } from '@swhi/app-factory-contracts';
import { fetchVersionAcceptance, isAbortError } from '../../api';
import { ErrorNotice } from '../../components/ErrorNotice';
import { StatusPill } from '../../components/StatusPill';
import { GATE_KEYS, GATE_LABELS, gateStatusLabel, gateStatusTone } from '../creations/status';

export function AcceptanceReport({ creationId, versionId }: { creationId: string; versionId: string }) {
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState<VersionAcceptance | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void fetchVersionAcceptance(creationId, versionId, controller.signal)
      .then((value) => { if (!controller.signal.aborted) setReport(value); })
      .catch((caught) => {
        if (!controller.signal.aborted && !isAbortError(caught)) setError(caught);
      });
    return () => controller.abort();
  }, [open, creationId, versionId, attempt]);

  return (
    <details className="space-y-2" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer text-control font-medium">验收报告</summary>
      {open && (error ? (
        <ErrorNotice title="无法读取验收报告" error={error} onRetry={() => {
          setError(null);
          setAttempt((value) => value + 1);
        }} />
      ) : report ? (
        <div className="space-y-3 text-supporting">
          {report.qaReports.length > 0 && (
            <section>
              <h3 className="font-medium">浏览器测试</h3>
              {report.qaReports.map(({ engine, passed, failed, skipped }) => (
                <p key={engine}>{engine} · {passed} 项通过 · {failed} 项失败 · {skipped} 项跳过</p>
              ))}
            </section>
          )}
          {report.visualReport && (
            <section className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-medium">视觉审查</h3>
                <StatusPill tone={gateStatusTone(report.visualReport.verdict)}>
                  {gateStatusLabel(report.visualReport.verdict)}
                </StatusPill>
              </div>
              <p className="factory-text">{report.visualReport.notes}</p>
              {report.visualReport.findings.length > 0 && (
                <ul className="list-disc space-y-1 pl-4">
                  {report.visualReport.findings.map((finding) => (
                    <li key={finding.id} className="factory-text">{finding.summary}</li>
                  ))}
                </ul>
              )}
            </section>
          )}
          {report.release && GATE_KEYS.map((key) => (
            <section key={key} className="space-y-1">
              <h3 className="font-medium">{GATE_LABELS[key]}</h3>
              <ul className="space-y-1">
                {report.release?.gates[key].map((gate) => (
                  <li key={gate.id} className="flex flex-wrap items-center gap-1">
                    <StatusPill tone={gateStatusTone(gate.status)}>{gateStatusLabel(gate.status)}</StatusPill>
                    <span className="factory-text">{gate.detail || gate.id}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {!report.release && !report.visualReport && report.qaReports.length === 0 && (
            <p className="text-muted-foreground">此版本没有可查看的验收证据。</p>
          )}
        </div>
      ) : <p role="status" className="text-supporting text-muted-foreground">正在读取验收报告…</p>)}
    </details>
  );
}
