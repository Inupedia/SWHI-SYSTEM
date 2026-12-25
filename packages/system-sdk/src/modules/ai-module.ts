import {
  AiAvailabilitySchema,
  AiOpenHubPayloadSchema,
  type AiAvailability,
  type AiOpenHubPayload,
} from '@swhi/system-contracts';
import { WorkspaceSdkError } from '../errors.js';
import {
  createAiBridgeClient,
  type AiBridgeClient,
  type AiHttpTransportOptions,
} from '../transport/http-ai-transport.js';
import type { RpcTransport } from '../transport/port-transport.js';

export interface AiSdk extends AiBridgeClient {
  /** Queries whether AI is configured and enabled for the current app under platform policy. */
  getAvailability(): Promise<AiAvailability>;
  /** Opens or focuses the standalone `ai.workspace` hub at an optional relative route. */
  openHub(input?: AiOpenHubPayload): Promise<void>;
}

export function createAiModule(
  transport: RpcTransport,
  aiBridgeOptions?: AiHttpTransportOptions
): AiSdk {
  const aiHttp = createAiBridgeClient(aiBridgeOptions);

  return {
    ...aiHttp,
    async getAvailability() {
      const raw = await transport.request('ai.getAvailability');
      return AiAvailabilitySchema.parse(raw);
    },
    async openHub(input: AiOpenHubPayload = {}) {
      const parsed = AiOpenHubPayloadSchema.safeParse(input);
      if (!parsed.success) {
        throw new WorkspaceSdkError(
          'INVALID_ARGUMENT',
          parsed.error.issues[0]?.message ?? 'Invalid ai.openHub payload'
        );
      }
      await transport.request('ai.openHub', parsed.data);
    },
  };
}
