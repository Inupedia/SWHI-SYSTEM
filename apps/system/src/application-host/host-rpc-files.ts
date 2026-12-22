import {
  FilesIntentCancelPayloadSchema,
  FilesIntentResolvePayloadSchema,
  FilesOpenPayloadSchema,
  FilesPickInputSchema,
  FilesPreviewPayloadSchema,
  FilesRevealPayloadSchema,
} from '@swhi/system-contracts';
import { FILES_WORKSPACE_APP_ID, FilesIntentError } from './files-intent-router';
import type { HostRpcDispatchContext, HostRpcMethodRegistry } from './host-rpc-registry';

async function runFilesIntent(
  ctx: HostRpcDispatchContext,
  requestId: string,
  failureMessage: string,
  action: () => Promise<unknown> | unknown
): Promise<void> {
  try {
    const result = await action();
    if (ctx.isInactive()) return;
    ctx.replyOk(requestId, result);
  } catch (err) {
    if (ctx.isInactive()) return;
    if (err instanceof FilesIntentError) {
      ctx.replyError(requestId, err.code, err.message);
    } else {
      ctx.replyError(requestId, 'INTERNAL', failureMessage);
    }
  }
}

export function registerFilesRpcHandlers(registry: HostRpcMethodRegistry): void {
  registry.register('files.pick', async (ctx, requestId, payload) => {
    if (!ctx.handlers.onFilesPick) {
      ctx.replyError(requestId, 'NOT_SUPPORTED', 'Files picker routing is not configured on this Host');
      return;
    }
    const parsed = FilesPickInputSchema.safeParse(payload);
    if (!parsed.success) {
      ctx.replyError(
        requestId,
        'INVALID_ARGUMENT',
        parsed.error.issues[0]?.message ?? 'Invalid files.pick payload'
      );
      return;
    }
    await runFilesIntent(ctx, requestId, 'Host failed to process files.pick request', () =>
      ctx.handlers.onFilesPick!(parsed.data)
    );
  });

  registry.register('files.open', async (ctx, requestId, payload) => {
    if (!ctx.handlers.onFilesOpen) {
      ctx.replyError(requestId, 'NOT_SUPPORTED', 'Files open routing is not configured on this Host');
      return;
    }
    const parsed = FilesOpenPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      ctx.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid files.open payload');
      return;
    }
    await runFilesIntent(ctx, requestId, 'Host failed to process files.open request', async () => {
      await ctx.handlers.onFilesOpen!(parsed.data);
      return { ok: true };
    });
  });

  registry.register('files.preview', async (ctx, requestId, payload) => {
    if (!ctx.handlers.onFilesPreview) {
      ctx.replyError(requestId, 'NOT_SUPPORTED', 'Files preview routing is not configured on this Host');
      return;
    }
    const parsed = FilesPreviewPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      ctx.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid files.preview payload');
      return;
    }
    await runFilesIntent(ctx, requestId, 'Host failed to process files.preview request', async () => {
      await ctx.handlers.onFilesPreview!(parsed.data);
      return { ok: true };
    });
  });

  registry.register('files.reveal', async (ctx, requestId, payload) => {
    if (!ctx.handlers.onFilesReveal) {
      ctx.replyError(requestId, 'NOT_SUPPORTED', 'Files reveal routing is not configured on this Host');
      return;
    }
    const parsed = FilesRevealPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      ctx.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid files.reveal payload');
      return;
    }
    await runFilesIntent(ctx, requestId, 'Host failed to process files.reveal request', async () => {
      await ctx.handlers.onFilesReveal!(parsed.data);
      return { ok: true };
    });
  });

  registry.register('files.intent.resolve', async (ctx, requestId, payload) => {
    if (!ctx.canInvokeFilesBrokerHandler()) {
      ctx.replyError(
        requestId,
        'UNAUTHORIZED',
        `Files intent resolution is reserved for "${FILES_WORKSPACE_APP_ID}"`
      );
      return;
    }
    if (!ctx.handlers.onFilesIntentResolve) {
      ctx.replyError(requestId, 'NOT_SUPPORTED', 'Files intent resolution is not configured on this Host');
      return;
    }
    const parsed = FilesIntentResolvePayloadSchema.safeParse(payload);
    if (!parsed.success) {
      ctx.replyError(
        requestId,
        'INVALID_ARGUMENT',
        parsed.error.issues[0]?.message ?? 'Invalid files.intent.resolve payload'
      );
      return;
    }
    await runFilesIntent(ctx, requestId, 'Host failed to resolve file pick intent', async () => {
      await ctx.handlers.onFilesIntentResolve!(parsed.data);
      return { ok: true };
    });
  });

  registry.register('files.intent.cancel', async (ctx, requestId, payload) => {
    if (!ctx.canInvokeFilesBrokerHandler()) {
      ctx.replyError(
        requestId,
        'UNAUTHORIZED',
        `Files intent cancellation is reserved for "${FILES_WORKSPACE_APP_ID}"`
      );
      return;
    }
    if (!ctx.handlers.onFilesIntentCancel) {
      ctx.replyError(requestId, 'NOT_SUPPORTED', 'Files intent cancellation is not configured on this Host');
      return;
    }
    const parsed = FilesIntentCancelPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      ctx.replyError(
        requestId,
        'INVALID_ARGUMENT',
        parsed.error.issues[0]?.message ?? 'Invalid files.intent.cancel payload'
      );
      return;
    }
    await runFilesIntent(ctx, requestId, 'Host failed to cancel file pick intent', async () => {
      await ctx.handlers.onFilesIntentCancel!(parsed.data);
      return { ok: true };
    });
  });
}
