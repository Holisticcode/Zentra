-- "Own records only" permissions, enforced by PostgreSQL. These RESTRICTIVE policies are ANDed with
-- the company isolation policy: when a request runs with app.lead_scope = 'own', only leads owned
-- by app.member_id are visible (and the same for calls). Webhooks and background jobs set no scope.
CREATE POLICY zentra_lead_scope ON zentra_contacts AS RESTRICTIVE FOR ALL
  USING (coalesce(nullif(current_setting('app.lead_scope', true), ''), 'all') <> 'own'
         OR owner_id = current_setting('app.member_id', true))
  WITH CHECK (true);
CREATE POLICY zentra_call_scope ON zentra_calls AS RESTRICTIVE FOR ALL
  USING (coalesce(nullif(current_setting('app.call_scope', true), ''), 'all') <> 'own'
         OR member_id = current_setting('app.member_id', true))
  WITH CHECK (true);
