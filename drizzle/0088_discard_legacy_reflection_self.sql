DELETE FROM app.reflection_runs
WHERE status = 'pending'
  AND input -> 'self' ?| array['identity', 'disposition', 'selfStory'];
