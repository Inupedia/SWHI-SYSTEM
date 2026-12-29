import type { QueryableDb } from '@swhi/service-kit';
import type { AiApiConfig } from '../config/env.js';

interface MemSession {
  id: string;
  token_hash: string;
  platform_business_session_id: string;
  user_id: string;
  user_login: string;
  user_display_name: string;
  user_roles: string[];
  granted_capabilities: string[];
  expires_at: Date;
  last_verified_at: Date;
  revoked_at: Date | null;
}

interface QueryResultShape<T> {
  command: string;
  rowCount: number;
  oid: number;
  fields: never[];
  rows: T[];
}

export function createInMemoryAiDb(): QueryableDb {
  const sessions: MemSession[] = [];
  let modelSettings: Record<string, unknown> | null = null;
  const policies = new Map<string, Record<string, unknown>>();
  const agents = new Map<string, Record<string, unknown>>();
  const agentVersions = new Map<string, Array<Record<string, unknown>>>();
  const skills = new Map<string, Record<string, unknown>>();
  const skillVersions = new Map<string, Array<Record<string, unknown>>>();
  const mcpRuns = new Map<string, Record<string, unknown>>();
  const shortCreds = new Map<string, Record<string, unknown>>();
  const leases = new Map<string, Record<string, unknown>>();
  const ledger: Array<Record<string, unknown>> = [];
  const audits: Array<Record<string, unknown>> = [];
  const threads = new Map<string, Record<string, unknown>>();
  const messages: Array<Record<string, unknown>> = [];
  const taskContexts = new Map<string, Record<string, unknown>>();
  const taskRuns = new Map<string, Record<string, unknown>>();
  const teamRuns = new Map<string, Record<string, unknown>>();
  const teamTasks = new Map<string, Record<string, unknown>>();

  function result<T>(rows: T[], rowCount?: number): QueryResultShape<T> {
    return {
      command: 'SELECT',
      rowCount: rowCount ?? rows.length,
      oid: 0,
      fields: [],
      rows,
    };
  }

  return {
    async query<T extends Record<string, unknown> = Record<string, unknown>>(
      rawSql: string,
      values: unknown[] = []
    ) {
      const sql = rawSql.replace(/\s+/g, ' ').trim();

      if (sql === 'SELECT 1') {
        return result([{ '?column?': 1 } as unknown as T]) as never;
      }

      if (sql.startsWith('INSERT INTO ai_business_sessions')) {
        sessions.push({
          id: String(values[0]),
          token_hash: String(values[1]),
          platform_business_session_id: String(values[2]),
          user_id: String(values[3]),
          user_login: String(values[4]),
          user_display_name: String(values[5]),
          user_roles: JSON.parse(String(values[6])),
          granted_capabilities: JSON.parse(String(values[7])),
          expires_at: values[8] as Date,
          last_verified_at: new Date(),
          revoked_at: null,
        });
        return result<T>([], 1) as never;
      }

      if (sql.includes('FROM ai_business_sessions WHERE token_hash = $1')) {
        const hash = String(values[0]);
        const found = sessions.find(
          (s) => s.token_hash === hash && s.revoked_at === null && s.expires_at.getTime() > Date.now()
        );
        return result(found ? ([found] as unknown as T[]) : []) as never;
      }

      if (sql.startsWith('UPDATE ai_business_sessions SET last_verified_at')) {
        return result<T>([], 1) as never;
      }
      if (sql.startsWith('UPDATE ai_business_sessions SET revoked_at')) {
        const s = sessions.find((x) => x.id === String(values[0]));
        if (s) s.revoked_at = new Date();
        return result<T>([], 1) as never;
      }

      if (sql.includes('FROM ai_model_settings WHERE singleton')) {
        return result(modelSettings ? ([modelSettings] as unknown as T[]) : []) as never;
      }

      if (sql.startsWith('INSERT INTO ai_model_settings')) {
        modelSettings = {
          provider: values[0],
          base_url: values[1],
          model: values[2],
          visual_model: values[3],
          reasoning_model: values[4],
          encrypted_key: values[5],
          visual_provider: values[6],
          visual_base_url: values[7],
          visual_encrypted_key: values[8],
          updated_at: new Date(),
        };
        return result([modelSettings] as unknown as T[], 1) as never;
      }

      if (sql.includes('FROM ai_app_policies')) {
        return result(Array.from(policies.values()) as unknown as T[]) as never;
      }

      if (sql.startsWith('INSERT INTO ai_app_policies')) {
        const row = {
          app_id: String(values[0]),
          label: String(values[1]),
          description: String(values[2]),
          enabled: Boolean(values[3]),
          allowed_roles: JSON.parse(String(values[4])),
          max_model_calls_per_task: Number(values[5]),
          max_tokens_per_task: Number(values[6]),
          soft_tokens_per_task: Number(values[7]),
          daily_token_limit: Number(values[8]),
          deadline_minutes: Number(values[9]),
          on_budget_exceeded: String(values[10]),
          updated_at: new Date(),
        };
        policies.set(row.app_id, row);
        return result([row] as unknown as T[], 1) as never;
      }

      if (sql.includes('FROM ai_agents')) {
        if (sql.includes('WHERE slug = $1')) {
          const found = agents.get(String(values[0]));
          return result(found ? ([found] as unknown as T[]) : []) as never;
        }
        return result(Array.from(agents.values()) as unknown as T[]) as never;
      }

      if (sql.startsWith('INSERT INTO ai_agents')) {
        const isFullGovernanceInsert = values.length >= 20;
        const row = isFullGovernanceInsert
          ? {
              id: String(values[0]),
              slug: String(values[1]),
              name: String(values[2]),
              description: String(values[3]),
              category: String(values[4]),
              role: String(values[5]),
              system_prompt: String(values[6]),
              scope: String(values[7] ?? 'org'),
              owner_user_id: values[8] ?? null,
              owner_login: values[9] ?? null,
              publish_status: String(values[10] ?? 'published'),
              allowed_app_ids: JSON.parse(String(values[11] ?? '[]')),
              tool_policy: String(values[12] ?? 'all_authorized'),
              allowed_tool_ids: JSON.parse(String(values[13] ?? '[]')),
              skill_slugs: JSON.parse(String(values[14] ?? '[]')),
              allowed_child_agent_slugs: JSON.parse(String(values[15] ?? '[]')),
              max_delegation_depth: Number(values[16] ?? 0),
              deliverables: JSON.parse(String(values[17] ?? '[]')),
              starters: JSON.parse(String(values[18] ?? '[]')),
              current_version: Number(values[19] ?? 1),
              content_sha256: String(values[20] ?? ''),
              storage_rel_path: values[21] ?? null,
              enabled: Boolean(values[22]),
              built_in: false,
              updated_at: new Date(),
            }
          : {
              id: String(values[0]),
              slug: String(values[1]),
              name: String(values[2]),
              description: String(values[3]),
              category: String(values[4]),
              role: String(values[5]),
              system_prompt: String(values[6]),
              scope: 'org',
              owner_user_id: null,
              owner_login: null,
              publish_status: 'published',
              allowed_app_ids: JSON.parse(String(values[7])),
              tool_policy: String(values[8] ?? 'all_authorized'),
              allowed_tool_ids: JSON.parse(String(values[9] ?? '[]')),
              skill_slugs: [],
              allowed_child_agent_slugs: [],
              max_delegation_depth: 0,
              deliverables: JSON.parse(String(values[10] ?? '[]')),
              starters: JSON.parse(String(values[11] ?? '[]')),
              current_version: 1,
              content_sha256: '',
              enabled: Boolean(values[12]),
              built_in: values[13] !== undefined ? Boolean(values[13]) : true,
              updated_at: new Date(),
            };
        agents.set(row.slug, row);
        return result([row] as unknown as T[], 1) as never;
      }

      if (sql.startsWith('UPDATE ai_agents SET scope = $2')) {
        const found = agents.get(String(values[0]));
        if (!found) return result<T>([]) as never;
        found.scope = String(values[1]);
        found.publish_status = String(values[2]);
        if (values[3]) found.storage_rel_path = String(values[3]);
        found.updated_at = new Date();
        return result([found] as unknown as T[], 1) as never;
      }

      if (sql.startsWith('DELETE FROM ai_agents WHERE slug = $1')) {
        const existing = agents.get(String(values[0]));
        if (existing && !existing.built_in) {
          agents.delete(String(values[0]));
          return result<T>([], 1) as never;
        }
        return result<T>([], 0) as never;
      }

      if (sql.startsWith('INSERT INTO ai_agent_versions')) {
        const slug = String(values[2]);
        const list = agentVersions.get(slug) ?? [];
        list.push({
          id: String(values[0]),
          agent_id: String(values[1]),
          slug,
          version: Number(values[3]),
          snapshot: JSON.parse(String(values[4])),
          content_sha256: String(values[5]),
          summary: String(values[6]),
          storage_rel_path: values[7] ?? null,
          created_by_user_id: values[8] ?? null,
          created_by_login: values[9] ?? null,
          created_at: new Date(),
        });
        agentVersions.set(slug, list);
        return result<T>([], 1) as never;
      }

      if (sql.includes('FROM ai_agent_versions WHERE slug = $1')) {
        const list = [...(agentVersions.get(String(values[0])) ?? [])].sort(
          (a, b) => Number(b.version) - Number(a.version)
        );
        if (sql.includes('AND version = $2')) {
          const ver = Number(values[1]);
          return result(list.filter((v) => Number(v.version) === ver) as unknown as T[]) as never;
        }
        return result(list as unknown as T[]) as never;
      }

      if (sql.includes('FROM ai_skills')) {
        return result(Array.from(skills.values()) as unknown as T[]) as never;
      }

      if (sql.startsWith('INSERT INTO ai_skills')) {
        const isBuiltinToggle = values.length <= 10;
        const row = isBuiltinToggle
          ? {
              id: String(values[0]),
              slug: String(values[1]),
              name: String(values[2]),
              description: String(values[3]),
              scope: 'org',
              owner_user_id: null,
              owner_login: null,
              publish_status: 'published',
              declared_tools: JSON.parse(String(values[4])),
              instructions_markdown: String(values[5]),
              reference_files: JSON.parse(String(values[6])),
              current_version: 1,
              content_sha256: String(values[7]),
              storage_rel_path: null,
              enabled: Boolean(values[8]),
              built_in: true,
              updated_at: new Date(),
            }
          : {
              id: String(values[0]),
              slug: String(values[1]),
              name: String(values[2]),
              description: String(values[3]),
              scope: String(values[4]),
              owner_user_id: values[5] ?? null,
              owner_login: values[6] ?? null,
              publish_status: String(values[7]),
              declared_tools: JSON.parse(String(values[8])),
              instructions_markdown: String(values[9]),
              reference_files: JSON.parse(String(values[10])),
              current_version: Number(values[11]),
              content_sha256: String(values[12]),
              storage_rel_path: values[13] ?? null,
              enabled: Boolean(values[14]),
              built_in: false,
              updated_at: new Date(),
            };
        skills.set(row.slug, row);
        return result([row] as unknown as T[], 1) as never;
      }

      if (sql.startsWith('UPDATE ai_skills SET scope = $2')) {
        const found = skills.get(String(values[0]));
        if (!found) return result<T>([]) as never;
        found.scope = String(values[1]);
        found.publish_status = String(values[2]);
        if (values[3]) found.storage_rel_path = String(values[3]);
        found.updated_at = new Date();
        return result([found] as unknown as T[], 1) as never;
      }

      if (sql.startsWith('DELETE FROM ai_skills WHERE slug = $1')) {
        const existing = skills.get(String(values[0]));
        if (existing && !existing.built_in) {
          skills.delete(String(values[0]));
          return result<T>([], 1) as never;
        }
        return result<T>([], 0) as never;
      }

      if (sql.startsWith('INSERT INTO ai_skill_versions')) {
        const slug = String(values[2]);
        const list = skillVersions.get(slug) ?? [];
        list.push({
          id: String(values[0]),
          skill_id: String(values[1]),
          slug,
          version: Number(values[3]),
          snapshot: JSON.parse(String(values[4])),
          content_sha256: String(values[5]),
          summary: String(values[6]),
          storage_rel_path: values[7] ?? null,
          created_by_user_id: values[8] ?? null,
          created_by_login: values[9] ?? null,
          created_at: new Date(),
        });
        skillVersions.set(slug, list);
        return result<T>([], 1) as never;
      }

      if (sql.includes('FROM ai_skill_versions WHERE slug = $1')) {
        const list = [...(skillVersions.get(String(values[0])) ?? [])].sort(
          (a, b) => Number(b.version) - Number(a.version)
        );
        if (sql.includes('AND version = $2')) {
          const ver = Number(values[1]);
          return result(list.filter((v) => Number(v.version) === ver) as unknown as T[]) as never;
        }
        return result(list as unknown as T[]) as never;
      }

      if (sql.startsWith('INSERT INTO ai_mcp_runs')) {
        const isRuntimeDirectInsert = sql.includes('VALUES ( $1, $1, NULL, 0,');
        const row = isRuntimeDirectInsert
          ? {
              run_id: String(values[0]),
              root_run_id: String(values[0]),
              parent_run_id: null,
              delegation_depth: 0,
              actor_user_id: String(values[1]),
              actor_login: values[2] ?? null,
              caller_app_id: String(values[3]),
              agent_slug: String(values[4]),
              agent_version: Number(values[5]),
              skill_versions: JSON.parse(String(values[6])),
              runtime_version: '0.4.0-rc.1',
              policy_version: 'adr-040-v1',
              audience_scope: JSON.parse(String(values[7])),
              allowed_tool_ids: JSON.parse(String(values[8])),
              active_context: values[9] ? JSON.parse(String(values[9])) : null,
              available_actions: JSON.parse(String(values[10] ?? '[]')),
              hard_caps: JSON.parse(String(values[11])),
              usage_counters: JSON.parse(String(values[12])),
              actor_proof:
                values.length >= 15 && values[13] ? JSON.parse(String(values[13])) : null,
              status: 'active',
              deadline_at: (values.length >= 15 ? values[14] : values[13]) as Date,
            }
          : {
              run_id: String(values[0]),
              root_run_id: String(values[1]),
              parent_run_id: values[2] ?? null,
              delegation_depth: Number(values[3]),
              actor_user_id: String(values[4]),
              actor_login: values[5] ?? null,
              caller_app_id: String(values[6]),
              agent_slug: String(values[7]),
              agent_version: Number(values[8]),
              skill_versions: JSON.parse(String(values[9])),
              runtime_version: '0.4.0-rc.1',
              policy_version: 'adr-040-v1',
              audience_scope: JSON.parse(String(values[10])),
              allowed_tool_ids: JSON.parse(String(values[11])),
              active_context: values.length >= 16 && values[12] ? JSON.parse(String(values[12])) : null,
              available_actions:
                values.length >= 16 ? JSON.parse(String(values[13] ?? '[]')) : [],
              hard_caps: JSON.parse(String(values.length >= 16 ? values[14] : values[12])),
              actor_proof:
                values.length >= 17 && values[15] ? JSON.parse(String(values[15])) : null,
              usage_counters: {
                toolCalls: 0,
                mutationPlans: 0,
                modelCalls: 0,
                inputTokens: 0,
                outputTokens: 0,
                totalTokens: 0,
              },
              status: 'active',
              deadline_at: (
                values.length >= 17 ? values[16] : values.length >= 16 ? values[15] : values[13]
              ) as Date,
            };
        mcpRuns.set(row.run_id, row);
        return result([row] as unknown as T[], 1) as never;
      }

      if (sql.includes('FROM ai_mcp_runs WHERE run_id = $1')) {
        const found = mcpRuns.get(String(values[0]));
        return result(found ? ([found] as unknown as T[]) : []) as never;
      }

      if (sql.startsWith('UPDATE ai_mcp_runs SET audience_scope = $2')) {
        const found = mcpRuns.get(String(values[0]));
        if (found) {
          found.audience_scope = JSON.parse(String(values[1]));
          found.allowed_tool_ids = JSON.parse(String(values[2]));
          found.active_context = values[3] ? JSON.parse(String(values[3])) : null;
          found.available_actions = JSON.parse(String(values[4]));
          found.hard_caps = JSON.parse(String(values[5]));
          found.usage_counters = JSON.parse(String(values[6]));
          found.status = 'active';
          found.deadline_at = values[7] as Date;
          if (values.length >= 9) {
            found.actor_proof = values[8] ? JSON.parse(String(values[8])) : null;
          }
        }
        return result<T>([], 1) as never;
      }

      if (sql.startsWith('UPDATE ai_mcp_runs SET allowed_tool_ids = $2')) {
        const found = mcpRuns.get(String(values[0]));
        if (found) {
          found.allowed_tool_ids = JSON.parse(String(values[1]));
          if (values.length >= 3 && values[2]) {
            found.actor_proof = JSON.parse(String(values[2]));
          }
          found.status = 'active';
        }
        return result<T>([], 1) as never;
      }

      if (sql.startsWith('UPDATE ai_mcp_runs SET usage_counters = jsonb_build_object')) {
        const found = mcpRuns.get(String(values[0]));
        if (!found) return result<T>([], 0) as never;
        const prev = (found.usage_counters ?? {
          toolCalls: 0,
          mutationPlans: 0,
          modelCalls: 0,
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
        }) as {
          toolCalls: number;
          mutationPlans: number;
          modelCalls: number;
          inputTokens: number;
          outputTokens: number;
          totalTokens: number;
        };
        if (sql.includes('AND COALESCE')) {
          const planDelta = Number(values[1] ?? 0);
          const maxToolCalls = Number(values[2] ?? 0);
          const maxMutationPlans = Number(values[3] ?? 0);
          if (
            prev.toolCalls >= maxToolCalls ||
            (planDelta > 0 && prev.mutationPlans >= maxMutationPlans)
          ) {
            return result<T>([], 0) as never;
          }
          found.usage_counters = {
            ...prev,
            toolCalls: prev.toolCalls + 1,
            mutationPlans: prev.mutationPlans + planDelta,
          };
          return result([{ usage_counters: found.usage_counters } as unknown as T], 1) as never;
        }
        found.usage_counters = {
          ...prev,
          modelCalls: prev.modelCalls + 1,
          inputTokens: prev.inputTokens + Number(values[1] ?? 0),
          outputTokens: prev.outputTokens + Number(values[2] ?? 0),
          totalTokens: prev.totalTokens + Number(values[3] ?? 0),
        };
        return result([{ usage_counters: found.usage_counters } as unknown as T], 1) as never;
      }

      if (sql.startsWith('UPDATE ai_mcp_runs SET usage_counters = $2')) {
        const found = mcpRuns.get(String(values[0]));
        if (found) found.usage_counters = JSON.parse(String(values[1]));
        return result<T>([], 1) as never;
      }

      if (sql.startsWith("UPDATE ai_mcp_runs SET status = 'paused_for_approval'")) {
        const found = mcpRuns.get(String(values[0]));
        if (found) found.status = 'paused_for_approval';
        return result<T>([], 1) as never;
      }

      if (sql.startsWith('UPDATE ai_mcp_runs SET status = $2')) {
        const found = mcpRuns.get(String(values[0]));
        if (found && found.status !== 'paused_for_approval') {
          found.status = String(values[1]);
        }
        return result<T>([], 1) as never;
      }

      if (sql.startsWith("UPDATE ai_mcp_runs SET status = 'failed'")) {
        const found = mcpRuns.get(String(values[0]));
        if (found) found.status = 'failed';
        return result<T>([], 1) as never;
      }

      if (sql.startsWith('INSERT INTO ai_short_credentials')) {
        shortCreds.set(String(values[0]), {
          token_hash: String(values[0]),
          run_id: String(values[1]),
          purpose: 'mcp_tools',
          expires_at: values[2] as Date,
          revoked_at: null,
        });
        shortCreds.set(String(values[3]), {
          token_hash: String(values[3]),
          run_id: String(values[1]),
          purpose: 'model_proxy',
          expires_at: values[2] as Date,
          revoked_at: null,
        });
        return result<T>([], 2) as never;
      }

      if (sql.includes('FROM ai_short_credentials WHERE token_hash = $1')) {
        const found = shortCreds.get(String(values[0]));
        return result(found ? ([found] as unknown as T[]) : []) as never;
      }

      if (sql.startsWith('INSERT INTO ai_leases')) {
        const row = {
          id: String(values[0]),
          token_hash: String(values[1]),
          caller_app_id: String(values[2]),
          external_ref: String(values[3]),
          actor_user_id: String(values[4]),
          actor_login: values[5] ?? null,
          status: 'active',
          budget: JSON.parse(String(values[6])),
          usage: JSON.parse(String(values[7])),
          connection_snapshot: JSON.parse(String(values[8])),
          expires_at: values[9] as Date,
          access_token_expires_at: (values[10] ?? values[9]) as Date,
        };
        leases.set(row.id, row);
        return result<T>([], 1) as never;
      }

      if (sql.includes('FROM ai_leases WHERE token_hash = $1')) {
        const hash = String(values[0]);
        const found = Array.from(leases.values()).find((l) => l.token_hash === hash);
        return result(found ? ([found] as unknown as T[]) : []) as never;
      }

      if (sql.includes('FROM ai_leases WHERE id = $1')) {
        const found = leases.get(String(values[0]));
        return result(found ? ([found] as unknown as T[]) : []) as never;
      }

      if (sql.startsWith('UPDATE ai_leases SET token_hash = $2, connection_snapshot = $3')) {
        const found = leases.get(String(values[0]));
        if (found) {
          found.token_hash = String(values[1]);
          found.connection_snapshot = JSON.parse(String(values[2]));
          found.access_token_expires_at = values[3] as Date;
        }
        return result<T>([], 1) as never;
      }

      if (sql.startsWith('UPDATE ai_leases SET token_hash = $2')) {
        const found = leases.get(String(values[0]));
        if (found) {
          found.token_hash = String(values[1]);
          found.status = 'active';
          found.budget = JSON.parse(String(values[2]));
          found.connection_snapshot = JSON.parse(String(values[3]));
          found.expires_at = values[4] as Date;
          found.access_token_expires_at = (values[5] ?? values[4]) as Date;
        }
        return result<T>([], 1) as never;
      }

      if (sql.startsWith('UPDATE ai_leases SET status = $2')) {
        const found = leases.get(String(values[0]));
        if (found) found.status = String(values[1]);
        return result<T>([], 1) as never;
      }

      if (sql.startsWith('UPDATE ai_leases SET usage = jsonb_build_object')) {
        const found = leases.get(String(values[0]));
        if (sql.includes('RETURNING id')) {
          // Atomic reserveAiLeaseModelCall
          if (!found || found.status !== 'active' || (found.expires_at as Date).getTime() <= Date.now()) {
            return result<T>([], 0) as never;
          }
          const maxCalls = Number(values[1] ?? 0);
          const safeTokens = Number(values[2] ?? 0);
          const prev = found.usage as {
            modelCalls: number;
            inputTokens: number;
            outputTokens: number;
            totalTokens: number;
          };
          if ((maxCalls > 0 && prev.modelCalls >= maxCalls) || (safeTokens > 0 && prev.totalTokens >= safeTokens)) {
            return result<T>([], 0) as never;
          }
          found.usage = {
            ...prev,
            modelCalls: prev.modelCalls + 1,
          };
          return result([{ id: found.id } as unknown as T], 1) as never;
        }
        // addAiLeaseTokens
        if (found) {
          const prev = found.usage as {
            modelCalls: number;
            inputTokens: number;
            outputTokens: number;
            totalTokens: number;
          };
          found.usage = {
            modelCalls: prev.modelCalls,
            inputTokens: prev.inputTokens + Number(values[1]),
            outputTokens: prev.outputTokens + Number(values[2]),
            totalTokens: prev.totalTokens + Number(values[3]),
          };
        }
        return result<T>([], 1) as never;
      }

      if (sql.includes("FROM ai_leases WHERE status = 'active'")) {
        const counts = new Map<string, number>();
        for (const l of leases.values()) {
          if (l.status === 'active') {
            const k = String(l.caller_app_id);
            counts.set(k, (counts.get(k) ?? 0) + 1);
          }
        }
        return result(
          Array.from(counts.entries()).map(([caller_app_id, active_leases]) => ({
            caller_app_id,
            active_leases,
          })) as unknown as T[]
        ) as never;
      }

      if (sql.startsWith('INSERT INTO ai_usage_ledger')) {
        ledger.push({
          id: String(values[0]),
          caller_app_id: String(values[1]),
          lease_id: values[2],
          actor_user_id: values[3],
          actor_login: values[4],
          correlation_id: values[5],
          model: String(values[6]),
          role: String(values[7]),
          model_calls: Number(values[8]),
          input_tokens: Number(values[9]),
          output_tokens: Number(values[10]),
          total_tokens: Number(values[11]),
          duration_ms: Number(values[12]),
          outcome: String(values[13]),
          error_code: values[14],
          created_at: new Date(),
        });
        return result<T>([], 1) as never;
      }

      if (sql.includes('SUM(total_tokens)') && sql.includes('WHERE caller_app_id = $1')) {
        const caller = String(values[0]);
        const sum = ledger
          .filter((x) => x.caller_app_id === caller)
          .reduce((acc, x) => acc + Number(x.total_tokens || 0), 0);
        return result([{ used: sum }] as unknown as T[]) as never;
      }

      if (sql.includes('FROM ai_usage_ledger GROUP BY caller_app_id')) {
        const map = new Map<
          string,
          {
            caller_app_id: string;
            call_count: number;
            task_count: number;
            input_tokens: number;
            output_tokens: number;
            total_tokens: number;
          }
        >();
        for (const row of ledger) {
          const k = String(row.caller_app_id);
          const cur = map.get(k) ?? {
            caller_app_id: k,
            call_count: 0,
            task_count: 0,
            input_tokens: 0,
            output_tokens: 0,
            total_tokens: 0,
          };
          cur.call_count += Number(row.model_calls ?? 1);
          cur.task_count += 1;
          cur.input_tokens += Number(row.input_tokens);
          cur.output_tokens += Number(row.output_tokens);
          cur.total_tokens += Number(row.total_tokens);
          map.set(k, cur);
        }
        return result(Array.from(map.values()) as unknown as T[]) as never;
      }

      if (sql.includes('FROM ai_usage_ledger ORDER BY created_at DESC')) {
        return result([...ledger].reverse() as unknown as T[]) as never;
      }

      if (sql.includes('FROM ai_usage_ledger WHERE caller_app_id = $1')) {
        const caller = String(values[0]);
        return result(ledger.filter((x) => x.caller_app_id === caller) as unknown as T[]) as never;
      }

      if (sql.startsWith('INSERT INTO ai_audit_events')) {
        audits.push({
          id: String(values[0]),
          actor_user_id: values[1],
          actor_login: values[2],
          action: String(values[3]),
          target_type: String(values[4]),
          target_id: String(values[5]),
          outcome: String(values[6]),
          request_id: values[7],
          metadata: JSON.parse(String(values[8])),
          created_at: new Date(),
        });
        return result<T>([], 1) as never;
      }

      if (sql.includes('FROM ai_audit_events ORDER BY created_at DESC')) {
        return result([...audits].reverse() as unknown as T[]) as never;
      }

      if (sql.startsWith('INSERT INTO ai_playground_threads')) {
        const row = {
          id: String(values[0]),
          owner_user_id: String(values[1]),
          title: String(values[2]),
          agent_slug: values[3] ?? null,
          role: String(values[4]),
          message_count: 0,
          total_tokens: 0,
          updated_at: values[5] as Date,
        };
        threads.set(row.id, row);
        return result<T>([], 1) as never;
      }

      if (sql.includes('FROM ai_playground_threads WHERE owner_user_id = $1')) {
        const owner = String(values[0]);
        return result(
          Array.from(threads.values()).filter((t) => t.owner_user_id === owner) as unknown as T[]
        ) as never;
      }

      if (sql.includes('FROM ai_playground_threads WHERE id = $1 AND owner_user_id = $2')) {
        const t = threads.get(String(values[0]));
        return result(t && t.owner_user_id === String(values[1]) ? ([t] as unknown as T[]) : []) as never;
      }

      if (sql.startsWith('INSERT INTO ai_playground_messages')) {
        if (sql.includes("'user'")) {
          messages.push({
            id: String(values[0]),
            thread_id: String(values[1]),
            sender: 'user',
            content: String(values[2]),
            reasoning_content: null,
            model: null,
            total_tokens: 0,
            steps: [],
            outputs: [],
            client_actions: [],
            committed_plan_tokens: [],
            plan_states: {},
            budget_truncated: false,
            created_at: values[3] as Date,
          });
        } else {
          messages.push({
            id: String(values[0]),
            thread_id: String(values[1]),
            sender: 'assistant',
            content: String(values[2]),
            reasoning_content: values[3] ?? null,
            model: values[4] ?? null,
            total_tokens: Number(values[5] ?? 0),
            steps: values[6] ? JSON.parse(String(values[6])) : [],
            outputs: values[7] ? JSON.parse(String(values[7])) : [],
            client_actions: values[8] ? JSON.parse(String(values[8])) : [],
            committed_plan_tokens: [],
            plan_states: {},
            budget_truncated: Boolean(values[9]),
            created_at: (values[10] ?? values[6]) as Date,
          });
        }
        return result<T>([], 1) as never;
      }

      if (sql.startsWith('UPDATE ai_playground_messages')) {
        const msg = messages.find(
          (m) => m.id === String(values[0]) && m.thread_id === String(values[1])
        );
        if (!msg) return result<T>([]) as never;
        msg.outputs = JSON.parse(String(values[2]));
        msg.client_actions = JSON.parse(String(values[3]));
        msg.committed_plan_tokens = JSON.parse(String(values[4]));
        if (values[5] !== undefined) {
          msg.plan_states = JSON.parse(String(values[5]));
        }
        return result([msg] as unknown as T[], 1) as never;
      }

      if (sql.includes('FROM ai_playground_messages WHERE id = $1 AND thread_id = $2')) {
        const found = messages.find(
          (m) => m.id === String(values[0]) && m.thread_id === String(values[1])
        );
        return result(found ? ([found] as unknown as T[]) : []) as never;
      }

      if (sql.includes('FROM ai_playground_messages WHERE thread_id = $1')) {
        const tid = String(values[0]);
        return result(messages.filter((m) => m.thread_id === tid) as unknown as T[]) as never;
      }

      if (sql.startsWith('UPDATE ai_playground_threads')) {
        const t = threads.get(String(values[0]));
        if (t) {
          t.message_count = Number(t.message_count) + 2;
          t.total_tokens = Number(t.total_tokens) + Number(values[1]);
          t.updated_at = values[2] as Date;
        }
        return result<T>([], 1) as never;
      }

      if (sql.startsWith('INSERT INTO ai_task_contexts')) {
        const id = String(values[0]);
        const ownerUserId = String(values[1]);
        const existing = taskContexts.get(id);
        if (existing && existing.owner_user_id !== ownerUserId) {
          return result<T>([], 0) as never;
        }
        const row = {
          id,
          owner_user_id: ownerUserId,
          owner_login: String(values[2]),
          source_app_id: String(values[3]),
          conversation_id: values[4] ?? null,
          agent_slug: values[5] ?? null,
          audience_mode: String(values[6]),
          query: String(values[7]),
          assistant_summary: values[8] ?? null,
          active_context: values[9] ? JSON.parse(String(values[9])) : null,
          referenced_objects: values[10] ? JSON.parse(String(values[10])) : [],
          evidence_refs: values[11] ? JSON.parse(String(values[11])) : [],
          plan_tokens: values[12] ? JSON.parse(String(values[12])) : [],
          expires_at: values[13] as Date,
          created_at: existing?.created_at ?? (values[14] as Date),
          updated_at: values[14] as Date,
        };
        taskContexts.set(id, row);
        return result<T>([], 1) as never;
      }

      if (sql.includes('FROM ai_task_contexts WHERE id = $1')) {
        const found = taskContexts.get(String(values[0]));
        return result(found ? ([found] as unknown as T[]) : []) as never;
      }

      if (sql.startsWith('INSERT INTO ai_task_runs')) {
        const runId = String(values[0]);
        const prev = taskRuns.get(runId);
        taskRuns.set(runId, {
          run_id: runId,
          task_id: values[1] ?? prev?.task_id ?? null,
          caller_app_id: String(values[2]),
          agent_slug: values[3] ?? prev?.agent_slug ?? null,
          actor_user_id: values[4] ?? prev?.actor_user_id ?? null,
          actor_login: values[5] ?? prev?.actor_login ?? null,
          correlation_id: values[6] ?? prev?.correlation_id ?? null,
          model: String(values[7]),
          role: String(values[8]),
          status: String(values[9]),
          model_calls: Number(values[10] ?? 0),
          tool_calls: Number(values[11] ?? 0),
          failed_tool_calls: Number(values[12] ?? 0),
          permission_denied_count: Number(values[13] ?? 0),
          evidence_count: Number(values[14] ?? 0),
          mutation_plan_count: Number(values[15] ?? 0),
          total_tokens: Number(values[16] ?? 0),
          duration_ms: Number(values[17] ?? 0),
          tool_steps: values[18] ? JSON.parse(String(values[18])) : [],
          error_code: values[19] ?? null,
          created_at: prev?.created_at ?? new Date(),
        });
        return result<T>([], 1) as never;
      }

      if (sql.includes('FROM ai_task_runs ORDER BY created_at DESC')) {
        return result([...taskRuns.values()].reverse() as unknown as T[]) as never;
      }

      if (sql.startsWith('INSERT INTO ai_team_runs')) {
        const hasExtendedCols = values.length >= 16;
        const row = {
          id: String(values[0]),
          conversation_id: String(values[1]),
          caller_app_id: String(values[2]),
          actor_user_id: String(values[3]),
          actor_login: values[4] ?? null,
          coordinator_agent_slug: String(values[5]),
          participant_agent_slugs: JSON.parse(String(values[6])),
          goal: String(values[7]),
          status: 'running',
          audience_scope: JSON.parse(String(values[8])),
          root_mcp_run_id: null,
          card_message_id: values[9] ?? null,
          synthesis_markdown: null,
          pending_question: null,
          pending_plan_token: null,
          error_message: null,
          usage: JSON.parse(String(values[10])),
          actor_proof: hasExtendedCols && values[11] ? JSON.parse(String(values[11])) : null,
          locked_roster: hasExtendedCols && values[12] ? JSON.parse(String(values[12])) : null,
          base_messages: hasExtendedCols && values[13] ? JSON.parse(String(values[13])) : [],
          active_context: hasExtendedCols && values[14] ? JSON.parse(String(values[14])) : null,
          lease_owner: null,
          lease_expires_at: null,
          version: 1,
          deadline_at: (hasExtendedCols ? values[15] : values[11]) as Date,
          updated_at: new Date(),
        };
        teamRuns.set(row.id, row);
        return result([row] as unknown as T[], 1) as never;
      }

      if (sql.includes('FROM ai_team_runs WHERE id = $1')) {
        const found = teamRuns.get(String(values[0]));
        return result(found ? ([found] as unknown as T[]) : []) as never;
      }

      if (sql.includes("FROM ai_team_runs WHERE status = 'running'")) {
        const limit = Number(values[0] ?? 8);
        const now = Date.now();
        const recoverable = [...teamRuns.values()]
          .filter(
            (r) =>
              r.status === 'running' &&
              (r.deadline_at as Date).getTime() > now &&
              (!r.lease_expires_at || (r.lease_expires_at as Date).getTime() < now)
          )
          .slice(0, limit)
          .map((r) => ({ id: r.id }));
        return result(recoverable as unknown as T[]) as never;
      }

      if (sql.startsWith('UPDATE ai_team_runs SET lease_owner = $2')) {
        const found = teamRuns.get(String(values[0]));
        const owner = String(values[1]);
        const now = Date.now();
        if (
          found &&
          found.status === 'running' &&
          (!found.lease_expires_at ||
            (found.lease_expires_at as Date).getTime() < now ||
            found.lease_owner === owner)
        ) {
          found.lease_owner = owner;
          found.lease_expires_at = values[2] as Date;
          found.updated_at = new Date();
          return result<T>([], 1) as never;
        }
        return result<T>([], 0) as never;
      }

      if (sql.startsWith('UPDATE ai_team_runs SET lease_owner = NULL')) {
        const found = teamRuns.get(String(values[0]));
        if (found && found.lease_owner === String(values[1])) {
          found.lease_owner = null;
          found.lease_expires_at = null;
          return result<T>([], 1) as never;
        }
        return result<T>([], 0) as never;
      }

      if (sql.startsWith('UPDATE ai_team_runs SET actor_proof = $2')) {
        const found = teamRuns.get(String(values[0]));
        if (found) {
          found.actor_proof = values[1] ? JSON.parse(String(values[1])) : null;
          found.updated_at = new Date();
        }
        return result<T>([], 1) as never;
      }

      if (sql.startsWith('UPDATE ai_team_runs SET status = $2')) {
        const found = teamRuns.get(String(values[0]));
        if (found) {
          found.status = String(values[1]);
          if (values[2] !== null && values[2] !== undefined) {
            found.synthesis_markdown = String(values[2]);
          }
          found.pending_question = values[3] ? JSON.parse(String(values[3])) : null;
          found.pending_plan_token = values[4] ?? null;
          found.error_message = values[5] ?? null;
          if (values[6]) found.usage = JSON.parse(String(values[6]));
          found.version = Number(found.version ?? 1) + 1;
        }
        return result<T>([], 1) as never;
      }

      if (sql.startsWith('INSERT INTO ai_team_tasks')) {
        const row = {
          id: String(values[0]),
          team_run_id: String(values[1]),
          task_key: String(values[2]),
          sort_order: Number(values[3]),
          title: String(values[4]),
          instruction: String(values[5]),
          assigned_agent_slug: String(values[6]),
          assigned_agent_name: String(values[7]),
          depends_on_keys: JSON.parse(String(values[8])),
          status: 'pending',
          summary: null,
          result_markdown: null,
          child_mcp_run_id: null,
          steps: [],
          outputs: [],
          evidence: [],
          plan_token: null,
          question_prompt: null,
          human_answer: null,
          answered_by_user_id: null,
          answered_by_login: null,
          version: 1,
          lease_expires_at: null,
        };
        teamTasks.set(row.id, row);
        return result([row] as unknown as T[], 1) as never;
      }

      if (sql.includes('FROM ai_team_tasks WHERE team_run_id = $1')) {
        const runId = String(values[0]);
        const list = [...teamTasks.values()]
          .filter((t) => t.team_run_id === runId)
          .sort((a, b) => Number(a.sort_order) - Number(b.sort_order));
        return result(list as unknown as T[]) as never;
      }

      if (sql.startsWith("UPDATE ai_team_tasks SET status = 'pending'") && sql.includes('lease_expires_at < now()')) {
        let count = 0;
        const runId = String(values[0]);
        for (const t of teamTasks.values()) {
          if (
            t.team_run_id === runId &&
            t.status === 'running' &&
            t.lease_expires_at instanceof Date &&
            t.lease_expires_at.getTime() < Date.now()
          ) {
            t.status = 'pending';
            t.lease_expires_at = null;
            t.version = Number(t.version) + 1;
            count += 1;
          }
        }
        return result<T>([], count) as never;
      }

      if (sql.startsWith("UPDATE ai_team_tasks SET status = 'running'")) {
        const found = teamTasks.get(String(values[0]));
        if (found && Number(found.version) === Number(values[1]) && found.status === 'pending') {
          found.status = 'running';
          found.lease_expires_at = values[2] as Date;
          found.version = Number(found.version) + 1;
          return result<T>([], 1) as never;
        }
        return result<T>([], 0) as never;
      }

      if (sql.startsWith('UPDATE ai_team_tasks SET lease_expires_at = $2')) {
        const runId = String(values[0]);
        let count = 0;
        for (const t of teamTasks.values()) {
          if (t.team_run_id === runId && t.status === 'running') {
            t.lease_expires_at = values[1] as Date;
            count += 1;
          }
        }
        return result<T>([], count) as never;
      }

      if (sql.startsWith('UPDATE ai_team_tasks SET status = $2')) {
        const found = teamTasks.get(String(values[0]));
        if (!found) return result<T>([], 0) as never;
        if (values[12] !== null && values[12] !== undefined && found.status !== String(values[12])) {
          return result<T>([], 0) as never;
        }
        found.status = String(values[1]);
        if (values[2] !== null && values[2] !== undefined) found.summary = String(values[2]);
        if (values[3] !== null && values[3] !== undefined) found.result_markdown = String(values[3]);
        if (values[4]) found.steps = JSON.parse(String(values[4]));
        if (values[5]) found.outputs = JSON.parse(String(values[5]));
        if (values[6]) found.evidence = JSON.parse(String(values[6]));
        found.plan_token = values[7] ?? null;
        found.question_prompt = values[8] ?? null;
        if (values[9] !== null && values[9] !== undefined) found.human_answer = String(values[9]);
        if (values[10] !== null && values[10] !== undefined) {
          found.answered_by_user_id = String(values[10]);
        }
        if (values[11] !== null && values[11] !== undefined) {
          found.answered_by_login = String(values[11]);
        }
        found.lease_expires_at = null;
        found.version = Number(found.version) + 1;
        return result<T>([], 1) as never;
      }

      return result<T>([]) as never;
    },
  };
}

export const TEST_CONFIG: AiApiConfig = {
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 3006,
  logLevel: 'silent',
  databaseUrl: 'postgresql://test:test@127.0.0.1:5432/swhi_ai_test',
  platformApiInternalUrl: 'http://127.0.0.1:3001',
  appId: 'ai.workspace',
  serviceId: 'ai.workspace',
  serviceSecret: 'test-ai-service-secret-0123456789abcdef',
  audienceOrigin: 'http://127.0.0.1:3088',
  trustedOrigins: ['http://127.0.0.1:3088'],
  sessionCookieName: 'swhi_ai_session',
  csrfSecret: 'test-ai-csrf-secret-0123456789abcdef0123456789',
  statusRevalidateMs: 15_000,
  internalToken: 'test-ai-internal-token-0123456789abcdef',
  modelSettingsSecret: 'test-ai-model-vault-secret-0123456789abcdef',
  internalPublicUrl: 'http://ai-api:3006',
  allowedModelOrigins: [],
  fallbackProvider: 'deepseek',
  fallbackModel: 'deepseek-chat',
  fallbackVisualModel: 'deepseek-chat',
  fallbackReasoningModel: null,
  fallbackApiKey: null,
};
