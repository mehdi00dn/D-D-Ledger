-- DL-200: which version of the Tutorial campaign an account's copy holds.
-- 1 = the first one.  An account behind app.TUTORIAL_VERSION has its copy refreshed the next time it opens its campaign list.
ALTER TABLE users ADD COLUMN IF NOT EXISTS tutorial_version INTEGER NOT NULL DEFAULT 1;
