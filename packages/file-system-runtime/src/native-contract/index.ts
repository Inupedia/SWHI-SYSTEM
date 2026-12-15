import { z } from 'zod';

/** Typed IPC contract for FS-N Companion / desktop shell (no Tauri in monorepo). */
export const NativeRuntimeContractSchema = z.object({
  protocol: z.literal('swhi.fs.native'),
  version: z.literal(1),
  methods: z.array(
    z.enum([
      'capabilities.get',
      'grant.pickDirectory',
      'grant.list',
      'grant.revoke',
      'fs.listDir',
      'fs.stat',
      'fs.readRange',
      'fs.write',
      'fs.rename',
      'fs.trash',
      'fs.purge',
      'watch.subscribe',
      'shell.openWith',
      'shell.reveal',
    ])
  ),
});
export type NativeRuntimeContract = z.infer<typeof NativeRuntimeContractSchema>;
