import { BusinessEventBatchResponseSchema } from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { FileApiConfig } from '../config/env.js';
import {
  acknowledgeOutboxCursor,
  outboxRowToBusinessEvent,
  readOutboxEvents,
} from '../events/outbox.js';
import {
  ApiErrorEnvelopeSchema,
  InternalOutboxAckBodySchema,
  InternalOutboxAckResponseSchema,
  InternalOutboxEventsResponseSchema,
  InternalOutboxQuerySchema,
} from '../schemas.js';
import { requireProviderToken } from './providers.js';

export function registerInternalOutboxRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  // Internal durable outbox pull/replay endpoint for Message, PM, Knowledge Indexer, and DSH Agents
  typedApp.get(
    '/api/v1/internal/outbox/events',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'Pull durable ordered PostgreSQL Transactional Outbox events for cross-app consumers',
        operationId: 'listInternalOutboxEvents',
        querystring: InternalOutboxQuerySchema,
        response: {
          200: InternalOutboxEventsResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireProviderToken(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const { consumerId, afterSeq, eventTypes, locationId, limit } = request.query;
      const parsedTypes = eventTypes
        ? eventTypes
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean)
        : undefined;
      const res = await readOutboxEvents(pool, {
        consumerId,
        afterSeq,
        eventTypes: parsedTypes,
        locationId,
        limit,
      });
      return reply.code(200).send({
        events: res.events,
        cursorSeq: res.cursorSeq,
      });
    }
  );

  // Internal durable consumer cursor checkpoint acknowledgement
  typedApp.post(
    '/api/v1/internal/outbox/ack',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'Advance a durable cross-app consumer cursor in fs_event_consumer_cursors',
        operationId: 'ackInternalOutboxCursor',
        body: InternalOutboxAckBodySchema,
        response: {
          200: InternalOutboxAckResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireProviderToken(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const ack = await acknowledgeOutboxCursor(
        pool,
        request.body.consumerId,
        request.body.lastSeq
      );
      return reply.code(200).send({
        ok: true as const,
        consumerId: ack.consumerId,
        lastSeq: ack.lastSeq,
      });
    }
  );

  // Canonical BusinessEvent projection of durable PostgreSQL Outbox events
  typedApp.get(
    '/api/v1/internal/outbox/business-events',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'Pull durable outbox events projected into canonical BusinessEvent envelopes',
        operationId: 'listInternalBusinessEvents',
        querystring: InternalOutboxQuerySchema,
        response: {
          200: BusinessEventBatchResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireProviderToken(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const { consumerId, afterSeq, eventTypes, locationId, limit } = request.query;
      const parsedTypes = eventTypes
        ? eventTypes
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean)
        : undefined;
      const res = await readOutboxEvents(pool, {
        consumerId,
        afterSeq,
        eventTypes: parsedTypes,
        locationId,
        limit,
      });
      return reply.code(200).send({
        events: res.rows.map(outboxRowToBusinessEvent),
        cursorSeq: res.cursorSeq,
      });
    }
  );
}
