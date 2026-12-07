import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import {
  DEFAULT_USER_PREFERENCES,
  UpdatePreferencesRequestSchema,
  UserPreferencesEnvelopeSchema,
  UserPreferencesSchema,
} from '@swhi/system-contracts';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';
import { requireUnlockedSession } from '../middleware/session.js';

export function registerPreferencesRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig
): void {
  app.get('/api/v1/me/preferences', async (request, reply) => {
    const session = requireUnlockedSession(request, reply, config, false);
    if (!session) return;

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
      return reply.code(200).send(
        UserPreferencesEnvelopeSchema.parse({
          schemaVersion: 1,
          revision: inserted.rows[0]!.revision,
          preferences: DEFAULT_USER_PREFERENCES,
          updatedAt: new Date(inserted.rows[0]!.updated_at).toISOString(),
        })
      );
    }

    const safePrefs = UserPreferencesSchema.catch(DEFAULT_USER_PREFERENCES).parse(row.preferences);
    reply.header('ETag', `"${row.revision}"`);
    return reply.code(200).send(
      UserPreferencesEnvelopeSchema.parse({
        schemaVersion: 1,
        revision: row.revision,
        preferences: safePrefs,
        updatedAt: new Date(row.updated_at).toISOString(),
      })
    );
  });

  app.put('/api/v1/me/preferences', async (request, reply) => {
    const session = requireUnlockedSession(request, reply, config, true);
    if (!session) return;

    const parsed = UpdatePreferencesRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendApiError(
        reply,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid preferences payload',
        request.id
      );
    }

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
      [JSON.stringify(parsed.data.preferences), session.userId, parsed.data.expectedRevision]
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
    return reply.code(200).send(
      UserPreferencesEnvelopeSchema.parse({
        schemaVersion: 1,
        revision: row.revision,
        preferences: parsed.data.preferences,
        updatedAt: new Date(row.updated_at).toISOString(),
      })
    );
  });
}
