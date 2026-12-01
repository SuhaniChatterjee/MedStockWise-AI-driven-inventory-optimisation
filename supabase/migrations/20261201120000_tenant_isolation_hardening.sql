-- Tenant-isolation hardening.
--
-- 1. Defense-in-depth: a RESTRICTIVE "tenant guard" on every hospital-scoped
--    table. Postgres ANDs restrictive policies with the permissive ones, so
--    even if a future permissive policy is written too loosely (e.g. someone
--    forgets the hospital_id check), an authenticated user still can never
--    read or write another hospital's rows. The service role bypasses RLS, so
--    edge functions are unaffected.
--
-- 2. Close cross-tenant gaps found in an audit of the existing policies:
--    - model_registry is GLOBAL (one model serves every hospital), but any
--      hospital's admin could insert/update/delete it, and anon could read it.
--    - login_attempts: any admin could read every hospital's login attempts.
--    - password_history: users could insert/read their own hash history
--      directly; only the validate-password edge function (service role)
--      needs it.
--
-- tests: supabase/tests/test_rls_policies.py asserts the net policy set.

-- ---------------------------------------------------------------------------
-- 1. Restrictive tenant guards (one per hospital-scoped table)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Tenant isolation guard" ON public.profiles;
CREATE POLICY "Tenant isolation guard" ON public.profiles
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (hospital_id = public.current_hospital_id())
  WITH CHECK (hospital_id = public.current_hospital_id());

DROP POLICY IF EXISTS "Tenant isolation guard" ON public.inventory_items;
CREATE POLICY "Tenant isolation guard" ON public.inventory_items
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (hospital_id = public.current_hospital_id())
  WITH CHECK (hospital_id = public.current_hospital_id());

DROP POLICY IF EXISTS "Tenant isolation guard" ON public.predictions;
CREATE POLICY "Tenant isolation guard" ON public.predictions
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (hospital_id = public.current_hospital_id())
  WITH CHECK (hospital_id = public.current_hospital_id());

DROP POLICY IF EXISTS "Tenant isolation guard" ON public.prediction_history;
CREATE POLICY "Tenant isolation guard" ON public.prediction_history
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (hospital_id = public.current_hospital_id())
  WITH CHECK (hospital_id = public.current_hospital_id());

DROP POLICY IF EXISTS "Tenant isolation guard" ON public.alerts_history;
CREATE POLICY "Tenant isolation guard" ON public.alerts_history
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (hospital_id = public.current_hospital_id())
  WITH CHECK (hospital_id = public.current_hospital_id());

DROP POLICY IF EXISTS "Tenant isolation guard" ON public.alert_configurations;
CREATE POLICY "Tenant isolation guard" ON public.alert_configurations
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (hospital_id = public.current_hospital_id())
  WITH CHECK (hospital_id = public.current_hospital_id());

DROP POLICY IF EXISTS "Tenant isolation guard" ON public.cost_optimization;
CREATE POLICY "Tenant isolation guard" ON public.cost_optimization
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (hospital_id = public.current_hospital_id())
  WITH CHECK (hospital_id = public.current_hospital_id());

DROP POLICY IF EXISTS "Tenant isolation guard" ON public.usage_observations;
CREATE POLICY "Tenant isolation guard" ON public.usage_observations
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (hospital_id = public.current_hospital_id())
  WITH CHECK (hospital_id = public.current_hospital_id());

DROP POLICY IF EXISTS "Tenant isolation guard" ON public.activity_logs;
CREATE POLICY "Tenant isolation guard" ON public.activity_logs
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (hospital_id = public.current_hospital_id())
  WITH CHECK (hospital_id = public.current_hospital_id());

DROP POLICY IF EXISTS "Tenant isolation guard" ON public.demand_baselines;
CREATE POLICY "Tenant isolation guard" ON public.demand_baselines
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (hospital_id = public.current_hospital_id())
  WITH CHECK (hospital_id = public.current_hospital_id());

-- ---------------------------------------------------------------------------
-- 2a. model_registry: global table -> only the service role may write it
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Admins can manage model registry" ON public.model_registry;
CREATE POLICY "Service role manages model registry"
  ON public.model_registry FOR ALL
  TO service_role
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "All authenticated users can view model registry" ON public.model_registry;
CREATE POLICY "All authenticated users can view model registry"
  ON public.model_registry FOR SELECT
  TO authenticated
  USING (true);

-- ---------------------------------------------------------------------------
-- 2b. login_attempts: admins see only attempts for their own hospital's users
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Admins can view login attempts" ON public.login_attempts;
CREATE POLICY "Admins can view login attempts in their hospital"
  ON public.login_attempts FOR SELECT
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    AND identifier IN (
      SELECT lower(p.email) FROM public.profiles p
      WHERE p.hospital_id = public.current_hospital_id()
    )
  );

-- ---------------------------------------------------------------------------
-- 2c. password_history: service-role only (validate-password edge function)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "System can insert password history" ON public.password_history;
CREATE POLICY "Service role can insert password history"
  ON public.password_history FOR INSERT
  TO service_role
  WITH CHECK (true);

DROP POLICY IF EXISTS "Users can read own password history" ON public.password_history;
CREATE POLICY "Service role can read password history"
  ON public.password_history FOR SELECT
  TO service_role
  USING (true);
