-- 0018_conversation_grant_windows.sql
-- Preserve access to files shared during a conversation member's tenure after they leave,
-- while blocking files sent before join or after departure (and preserving prior windows on rejoin).

ALTER TABLE fs_principal_members
  ADD COLUMN IF NOT EXISTS visible_until_seq BIGINT;

CREATE INDEX IF NOT EXISTS idx_fs_principal_members_conv_user
  ON fs_principal_members (user_id, principal_id)
  WHERE principal_type = 'conversation';
