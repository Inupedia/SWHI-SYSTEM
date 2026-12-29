-- 0027_drop_dead_collab_outbox.sql
-- Removes the unused write-only `collab_event_outbox` table. Real-time collaboration
-- invalidations flow through PlatformEventBus (`collab.tasks.changed`, ADR-038).

DROP TABLE IF EXISTS collab_event_outbox;
