-- 0003_department_conversations.sql
-- Expand conversation kind check constraint to support department group chats alongside direct/group/project.

ALTER TABLE msg_conversations DROP CONSTRAINT IF EXISTS msg_conversations_kind_check;
ALTER TABLE msg_conversations
  ADD CONSTRAINT msg_conversations_kind_check
  CHECK (kind IN ('direct', 'group', 'project', 'department'));
