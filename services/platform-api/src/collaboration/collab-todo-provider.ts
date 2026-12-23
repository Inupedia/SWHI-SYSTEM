import type { Pool } from 'pg';
import type { BusinessTodoProvider } from '../todos/todo-routes.js';

interface CollabTaskTodoRow {
  id: string;
  title: string;
  description: string | null;
  status: 'open' | 'in_progress' | 'done' | 'cancelled';
  priority: 'low' | 'normal' | 'high' | 'urgent';
  project_id: string | null;
  due_at: Date | string | null;
  updated_at: Date | string;
}

function toIso(val: Date | string): string {
  return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
}

export function createCollaborationTaskTodoProvider(pool: Pool): BusinessTodoProvider {
  return {
    id: 'system.message.collab-tasks',
    appId: 'system.message',
    label: '消息协作任务',
    async fetchUserTodos({ userId, status }) {
      const statusClause =
        status === 'open' ? `AND status IN ('open', 'in_progress')` : '';
      const res = await pool.query<CollabTaskTodoRow>(
        `SELECT id, title, description, status, priority, project_id, due_at, updated_at
         FROM collab_tasks
         WHERE (assignee_user_id = $1 OR creator_user_id = $1 OR $1 = ANY(participant_user_ids))
           ${statusClause}
         ORDER BY updated_at DESC
         LIMIT 50`,
        [userId]
      );
      return res.rows.map((row) => ({
        id: `collab-task:${row.id}`,
        providerId: 'system.message.collab-tasks',
        appId: 'system.message',
        externalId: row.id,
        title: row.title,
        summary: row.project_id ? `协作任务 · 项目 ${row.project_id}` : '来自即时通讯协作任务',
        status:
          row.status === 'done'
            ? 'completed'
            : row.status === 'cancelled'
              ? 'cancelled'
              : row.status === 'in_progress'
                ? 'in_progress'
                : 'pending',
        priority: row.priority,
        dueAt: row.due_at ? toIso(row.due_at) : null,
        sourceLabel: '消息协作任务',
        updatedAt: toIso(row.updated_at),
        deepLink: {
          appId: 'system.message',
          route: `/tasks/${encodeURIComponent(row.id)}`,
        },
      }));
    },
  };
}
