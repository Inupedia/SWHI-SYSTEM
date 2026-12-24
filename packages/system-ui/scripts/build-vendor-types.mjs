#!/usr/bin/env node
/**
 * Emits TypeScript `.d.ts` declarations for verbatim vendored `bilalgursen/liquid-glass`
 * files into `packages/system-ui/dist/vendor/liquid-glass/`.
 *
 * Why: `src/vendor/liquid-glass/` is copied byte-for-byte from upstream (never modified)
 * and authored without `noUncheckedIndexedAccess`. Emitting isolated `.d.ts` declarations
 * lets consuming apps keep `noUncheckedIndexedAccess: true` while Vite/Vitest still load
 * the verbatim `.ts`/`.tsx` source via `#liquid-glass/*` package imports.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __filename = fileURLToPath(import.meta.url);
const PKG_DIR = path.resolve(path.dirname(__filename), '..');
const TSCONFIG_PATH = path.join(PKG_DIR, 'tsconfig.vendor.json');
const OUT_DIR = path.join(PKG_DIR, 'dist/vendor/liquid-glass');

const GLASS_DIALOG_DTS = `import type { ComponentProps, HTMLAttributes, ReactNode } from 'react';
import type { AlertDialogProps } from '@ui-sdk/react/alert-dialog';
import type { DialogClose, DialogContent, DialogDescription, DialogProps, DialogTitle, DialogTrigger } from '@ui-sdk/react/dialog';
import type { GlassButtonProps } from './glass-button';
import type { GlassCardProps } from './glass-card';

export { createAlertDialogController, createConfirm } from '@ui-sdk/react/alert-dialog';
export { createDialogController } from '@ui-sdk/react/dialog';

export type GlassDialogProps = (Omit<DialogProps, 'presentation'> & { alert?: false }) | (AlertDialogProps & { alert: true });

export type GlassDialogTriggerProps = {
  children?: ReactNode;
  asChild?: boolean;
  className?: string;
} & Pick<GlassButtonProps, 'material' | 'size' | 'icon' | 'iconPosition' | 'tint' | 'pull'> &
  Omit<ComponentProps<typeof DialogTrigger>, 'children' | 'className' | 'render'>;

export type GlassDialogContentProps = {
  children?: ReactNode;
  className?: string;
  dim?: number;
  tint?: number;
  blur?: number;
} & Pick<GlassCardProps, 'optics'> &
  Omit<ComponentProps<typeof DialogContent>, 'children' | 'className' | 'render'>;

export type GlassDialogCloseProps = {
  variant?: 'quiet' | 'solid' | 'destructive';
  className?: string;
} & Omit<ComponentProps<typeof DialogClose>, 'className' | 'render'>;

export declare function GlassDialog(props: GlassDialogProps): React.JSX.Element;
export declare function GlassDialogTrigger(props: GlassDialogTriggerProps): React.JSX.Element;
export declare function GlassDialogContent(props: GlassDialogContentProps): React.JSX.Element;
export declare function GlassDialogTitle(props: { className?: string } & Omit<ComponentProps<typeof DialogTitle>, 'className' | 'render'>): React.JSX.Element;
export declare function GlassDialogDescription(props: { className?: string } & Omit<ComponentProps<typeof DialogDescription>, 'className' | 'render'>): React.JSX.Element;
export declare function GlassDialogFooter(props: { children?: ReactNode; className?: string } & Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'className'>): React.JSX.Element;
export declare function GlassDialogClose(props: GlassDialogCloseProps): React.JSX.Element;
export default GlassDialog;
`;

fs.rmSync(OUT_DIR, { recursive: true, force: true });

const readRes = ts.readConfigFile(TSCONFIG_PATH, ts.sys.readFile);
if (readRes.error) {
  throw new Error(ts.flattenDiagnosticMessageText(readRes.error.messageText, '\n'));
}
const parsed = ts.parseJsonConfigFileContent(readRes.config, ts.sys, PKG_DIR);
const program = ts.createProgram({
  rootNames: parsed.fileNames,
  options: parsed.options,
});
const emitRes = program.emit();
const diagnostics = ts
  .getPreEmitDiagnostics(program)
  .concat(emitRes.diagnostics)
  .filter((diag) => {
    const file = diag.file?.fileName.replace(/\\/g, '/') ?? '';
    // Upstream glass-dialog.tsx triggers TS4078 on DialogTitle/DialogDescription re-referenced
    // in ComponentProps<typeof ...>; emit exact hand-verified glass-dialog.d.ts below.
    if (diag.code === 4078 && file.endsWith('/vendor/liquid-glass/glass-dialog.tsx')) {
      return false;
    }
    return true;
  });

if (diagnostics.length > 0) {
  const formatted = ts.formatDiagnosticsWithColorAndContext(diagnostics, {
    getCurrentDirectory: () => PKG_DIR,
    getCanonicalFileName: (f) => f,
    getNewLine: () => '\n',
  });
  console.error(formatted);
  process.exit(1);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, 'glass-dialog.d.ts'), GLASS_DIALOG_DTS, 'utf8');
