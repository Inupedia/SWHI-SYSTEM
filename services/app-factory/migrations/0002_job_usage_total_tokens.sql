ALTER TABLE factory_jobs
  ALTER COLUMN usage SET DEFAULT '{"modelCalls":0,"inputTokens":0,"outputTokens":0,"totalTokens":0,"subagents":0,"startedAt":null,"finishedAt":null,"durationMs":null}'::jsonb;
