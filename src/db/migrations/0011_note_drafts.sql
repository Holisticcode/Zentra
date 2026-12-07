-- Draft task notes: saved by the author only until they publish them.
ALTER TABLE zentra_task_comments ADD COLUMN IF NOT EXISTS is_draft boolean NOT NULL DEFAULT false;
