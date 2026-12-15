import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import {
  DEFAULT_USER_PREFERENCES,
  UserPreferencesSchema,
} from '@swhi/system-contracts';
import type { PlatformApiConfig } from '../config/env.js';
import { requireUnlockedSession } from '../middleware/session.js';
import {
  ApiErrorEnvelopeSchema,
  RevisionConflictErrorSchema,
  UpdatePreferencesRequestSchema,
  UserPreferencesEnvelopeSchema,
} from '../schemas.js';

export function registerPreferencesRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    '/api/v1/me/preferences',
    {
      schema: {
        tags: ['Preferences'],
        summary: 'Get current user desktop preferences and revision',
        operationId: 'getMyPreferences',
        security: [{ sessionCookie: [] }],
        response: {
          200: UserPreferencesEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireUnlockedSession(request, reply, config, false)) return reply;
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;

      const res = await pool.query<{
        schema_version: number;
        revision: number;
        preferences: unknown;
        updated_at: Date;
      }>(
        `SELECT schema_version, revision, preferences, updated_at
         FROM user_preferences
         WHERE user_id = $1`,
        [session.userId]
      );

      const row = res.rows[0];
      if (!row) {
        const inserted = await pool.query<{
          revision: number;
          updated_at: Date;
        }>(
          `INSERT INTO user_preferences (user_id, schema_version, revision, preferences)
           VALUES ($1, 1, 1, $2::jsonb)
           ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id
           RETURNING revision, updated_at`,
          [session.userId, JSON.stringify(DEFAULT_USER_PREFERENCES)]
        );
        reply.header('ETag', `"${inserted.rows[0]!.revision}"`);
        return reply.code(200).send({
          schemaVersion: 1,
          revision: inserted.rows[0]!.revision,
          preferences: DEFAULT_USER_PREFERENCES,
          updatedAt: new Date(inserted.rows[0]!.updated_at).toISOString(),
        });
      }

      const safePrefs = UserPreferencesSchema.catch(DEFAULT_USER_PREFERENCES).parse(row.preferences);
      reply.header('ETag', `"${row.revision}"`);
      return reply.code(200).send({
        schemaVersion: 1,
        revision: row.revision,
        preferences: safePrefs,
        updatedAt: new Date(row.updated_at).toISOString(),
      });
    }
  );

  typedApp.put(
    '/api/v1/me/preferences',
    {
      schema: {
        tags: ['Preferences'],
        summary: 'Update current user desktop preferences with optimistic revision concurrency',
        operationId: 'updateMyPreferences',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: UpdatePreferencesRequestSchema,
        response: {
          200: UserPreferencesEnvelopeSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          409: RevisionConflictErrorSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireUnlockedSession(request, reply, config, true)) return reply;
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;
      const { preferences, expectedRevision } = request.body;

      // Ensure row exists first
      await pool.query(
        `INSERT INTO user_preferences (user_id, schema_version, revision, preferences)
         VALUES ($1, 1, 1, $2::jsonb)
         ON CONFLICT (user_id) DO NOTHING`,
        [session.userId, JSON.stringify(DEFAULT_USER_PREFERENCES)]
      );

      // Optimistic concurrency update (plan.md §9.3, §9.5, T16)
      const updated = await pool.query<{
        revision: number;
        preferences: unknown;
        updated_at: Date;
      }>(
        `UPDATE user_preferences
         SET preferences = $1::jsonb,
             revision = revision + 1,
             updated_at = now()
         WHERE user_id = $2 AND revision = $3
         RETURNING revision, preferences, updated_at`,
        [JSON.stringify(preferences), session.userId, expectedRevision]
      );

      if (updated.rowCount === 0) {
        const current = await pool.query<{ revision: number; updated_at: Date }>(
          `SELECT revision, updated_at FROM user_preferences WHERE user_id = $1`,
          [session.userId]
        );
        return reply.code(409).send({
          error: {
            code: 'REVISION_CONFLICT',
            message: 'Preferences have been modified elsewhere; reload and retry',
            requestId: request.id,
          },
          currentRevision: current.rows[0]?.revision ?? 1,
        });
      }

      const row = updated.rows[0]!;
      reply.header('ETag', `"${row.revision}"`);
      return reply.code(200).send({
        schemaVersion: 1,
        revision: row.revision,
        preferences,
        updatedAt: new Date(row.updated_at).toISOString(),
      });
    }
  );
}
