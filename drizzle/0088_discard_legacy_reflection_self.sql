DELETE FROM app.reflection_runs
WHERE input -> 'self' ?| array['identity', 'disposition', 'selfStory'];
