import { randomUUID } from 'node:crypto';
import {
  PublishPlatformSyncEventInputSchema,
  type PublishPlatformSyncEventInput,
} from '@swhi/system-contracts';
import { createServiceAuthHeaders } from './platform-auth.js';

export interface PlatformEventPublisherConfig {
  platformApiInternalUrl: string;
  serviceId: string;
  serviceSecret: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  onError?: (error: unknown, input: PublishPlatformSyncEventInput) => void;
}

export interface PlatformEventPublisher {
  publish(input: PublishPlatformSyncEventInput): Promise<boolean>;
  publishFireAndForget(input: PublishPlatformSyncEventInput): void;
}

export const NOOP_PLATFORM_EVENT_PUBLISHER: PlatformEventPublisher = {
  async publish() {
    return false;
  },
  publishFireAndForget() {},
};

export function createPlatformEventPublisher(
  config: PlatformEventPublisherConfig
): PlatformEventPublisher {
  const baseUrl = config.platformApiInternalUrl.replace(/\/+$/, '');
  const headers = createServiceAuthHeaders(config.serviceId, config.serviceSecret);
  const timeoutMs = config.timeoutMs ?? 2_500;
  const fetchFn = config.fetchImpl ?? fetch;

  return {
    async publish(input: PublishPlatformSyncEventInput): Promise<boolean> {
      const candidate: PublishPlatformSyncEventInput = {
        ...input,
        eventId: input.eventId ?? randomUUID(),
      };
      const parsed = PublishPlatformSyncEventInputSchema.safeParse(candidate);
      if (!parsed.success) {
        config.onError?.(parsed.error, input);
        return false;
      }

      try {
        const res = await fetchFn(`${baseUrl}/api/v1/internal/events/publish`, {
          method: 'POST',
          headers,
          redirect: 'manual',
          body: JSON.stringify(parsed.data),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) {
          config.onError?.(
            new Error(`Platform event publish failed with HTTP ${res.status}`),
            parsed.data
          );
          return false;
        }
        return true;
      } catch (err) {
        config.onError?.(err, parsed.data);
        return false;
      }
    },

    publishFireAndForget(input: PublishPlatformSyncEventInput): void {
      void this.publish(input);
    },
  };
}
