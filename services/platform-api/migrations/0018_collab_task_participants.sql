-- 0018_collab_task_participants.sql
-- Grants read/todo visibility on chat-derived collaboration tasks to all participants
-- of the originating conversation (sender, recipient, and group members).

ALTER TABLE collab_tasks
  ADD COLUMN IF NOT EXISTS participant_user_ids UUID[] NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS idx_collab_tasks_participants
  ON collab_tasks USING GIN (participant_user_ids);
