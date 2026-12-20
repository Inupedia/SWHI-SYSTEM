import {
  FILES_PICK_TIMEOUT_MS,
  FilesIntentCancelPayloadSchema,
  FilesIntentResolvePayloadSchema,
  FilesOpenPayloadSchema,
  FilesPickInputSchema,
  FilesPickResultSchema,
  FilesPickSubmissionResultSchema,
  FilesPreviewPayloadSchema,
  FilesRevealPayloadSchema,
  type FilesIntentCancelPayload,
  type FilesIntentResolvePayload,
  type FilesOpenPayload,
  type FilesPickInput,
  type FilesPickResult,
  type FilesPickSubmissionResult,
  type FilesPreviewPayload,
  type FilesRevealPayload,
} from '@swhi/system-contracts';
import { WorkspaceSdkError } from '../errors.js';
import {
  createFilesBridgeClient,
  type FilesBridgeClient,
  type FilesHttpTransportOptions,
} from '../transport/http-files-transport.js';
import type { RpcTransport } from '../transport/port-transport.js';

export interface FilesSdk extends FilesBridgeClient {
  pick(input: FilesPickInput & { purpose: 'submission' }): Promise<FilesPickSubmissionResult>;
  pick(input: FilesPickInput): Promise<FilesPickResult>;
  open(input: FilesOpenPayload): Promise<void>;
  preview(input: FilesPreviewPayload): Promise<void>;
  reveal(input: FilesRevealPayload): Promise<void>;
  /** Reserved for `files.workspace` to settle an active Host-brokered pick intent session. */
  resolveIntent(input: FilesIntentResolvePayload): Promise<void>;
  /** Reserved for `files.workspace` to cancel an active Host-brokered pick intent session. */
  cancelIntent(input: FilesIntentCancelPayload): Promise<void>;
}

export function createFilesModule(
  transport: RpcTransport,
  filesBridgeOptions?: FilesHttpTransportOptions
): FilesSdk {
  const filesHttp = createFilesBridgeClient(filesBridgeOptions);

  return {
    ...filesHttp,
    pick: (async (input: FilesPickInput) => {
      const parsed = FilesPickInputSchema.safeParse(input);
      if (!parsed.success) {
        throw new WorkspaceSdkError(
          'INVALID_ARGUMENT',
          parsed.error.issues[0]?.message ?? 'Invalid files.pick payload'
        );
      }
      const raw = await transport.request('files.pick', parsed.data, FILES_PICK_TIMEOUT_MS);
      if (parsed.data.purpose === 'submission') {
        return FilesPickSubmissionResultSchema.parse(raw);
      }
      return FilesPickResultSchema.parse(raw);
    }) as FilesSdk['pick'],
    async open(input: FilesOpenPayload) {
      const parsed = FilesOpenPayloadSchema.safeParse(input);
      if (!parsed.success) {
        throw new WorkspaceSdkError(
          'INVALID_ARGUMENT',
          parsed.error.issues[0]?.message ?? 'Invalid files.open payload'
        );
      }
      await transport.request('files.open', parsed.data);
    },
    async preview(input: FilesPreviewPayload) {
      const parsed = FilesPreviewPayloadSchema.safeParse(input);
      if (!parsed.success) {
        throw new WorkspaceSdkError(
          'INVALID_ARGUMENT',
          parsed.error.issues[0]?.message ?? 'Invalid files.preview payload'
        );
      }
      await transport.request('files.preview', parsed.data);
    },
    async reveal(input: FilesRevealPayload) {
      const parsed = FilesRevealPayloadSchema.safeParse(input);
      if (!parsed.success) {
        throw new WorkspaceSdkError(
          'INVALID_ARGUMENT',
          parsed.error.issues[0]?.message ?? 'Invalid files.reveal payload'
        );
      }
      await transport.request('files.reveal', parsed.data);
    },
    async resolveIntent(input: FilesIntentResolvePayload) {
      const parsed = FilesIntentResolvePayloadSchema.safeParse(input);
      if (!parsed.success) {
        throw new WorkspaceSdkError(
          'INVALID_ARGUMENT',
          parsed.error.issues[0]?.message ?? 'Invalid files.intent.resolve payload'
        );
      }
      await transport.request('files.intent.resolve', parsed.data);
    },
    async cancelIntent(input: FilesIntentCancelPayload) {
      const parsed = FilesIntentCancelPayloadSchema.safeParse(input);
      if (!parsed.success) {
        throw new WorkspaceSdkError(
          'INVALID_ARGUMENT',
          parsed.error.issues[0]?.message ?? 'Invalid files.intent.cancel payload'
        );
      }
      await transport.request('files.intent.cancel', parsed.data);
    },
  };
}
