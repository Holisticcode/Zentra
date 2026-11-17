-- Repeating tasks: when a repeating task is finished, the next one is created with its dates moved forward.
ALTER TABLE zentra_tasks
  ADD COLUMN repeat_unit text CHECK (repeat_unit IN ('day', 'weekday', 'week', 'month')),
  ADD COLUMN repeat_every integer NOT NULL DEFAULT 1 CHECK (repeat_every BETWEEN 1 AND 365),
  ADD COLUMN repeat_until date,
  ADD COLUMN repeated_from text;   -- the task this one was created from
CREATE INDEX zentra_tasks_due_idx ON zentra_tasks (tenant_id, due_date);
