import { lazy, Suspense } from 'react';
import type { PreviewFrame } from './preview-frame';
import type { PreviewTarget } from './types';

const CadViewer = lazy(() => import('./CadViewer').then((module) => ({ default: module.CadViewer })));
const BimViewer = lazy(() => import('./BimViewer').then((module) => ({ default: module.BimViewer })));

export function EngineeringViewer({ kind, target, compact, onFrame }: {
  kind: 'cad' | 'bim';
  target: PreviewTarget;
  compact?: boolean;
  onFrame?: PreviewFrame;
}) {
  const Viewer = kind === 'cad' ? CadViewer : BimViewer;
  return <Suspense fallback={<p role="status" className="flex min-h-0 flex-1 items-center justify-center p-5 text-control text-muted-foreground">正在加载工程查看器…</p>}>
    <Viewer key={target.id} target={target} compact={compact} onFrame={onFrame} />
  </Suspense>;
}
