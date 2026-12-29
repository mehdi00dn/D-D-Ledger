-- One-off jobs the app runs once after a deploy.  A job runs only if its row exists, so fresh databases run nothing.
CREATE TABLE IF NOT EXISTS app_tasks (name TEXT PRIMARY KEY, done_at TIMESTAMP(0));
ALTER TABLE app_tasks ENABLE ROW LEVEL SECURITY;
