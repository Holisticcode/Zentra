-- Lead outcome reasons become a Master data list, so each company can add its own.
ALTER TABLE zentra_master_items DROP CONSTRAINT IF EXISTS zentra_master_items_kind_check;
ALTER TABLE zentra_master_items ADD CONSTRAINT zentra_master_items_kind_check
  CHECK (kind IN ('designation','department','shift','lead_source','task_type','course','lead_outcome'));

-- Every existing company starts with the outcomes Zentra had built in, in the same order.
INSERT INTO zentra_master_items (id, tenant_id, kind, name, sort)
SELECT gen_random_uuid()::text, t.id, 'lead_outcome', v.name, v.sort
FROM zentra_tenants t
CROSS JOIN (VALUES
  ('Enrolled', 0), ('Will enrol next intake', 1), ('Thinking about it', 2), ('Too expensive', 3),
  ('Timing doesn''t suit', 4), ('Too far / can''t attend', 5), ('No answer', 6), ('Wrong number / fake', 7),
  ('Not interested', 8), ('Already enrolled elsewhere', 9), ('Other', 10)
) AS v(name, sort)
ON CONFLICT DO NOTHING;
