BEGIN;

CREATE TABLE public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL
    REFERENCES public.profiles (id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text
    CONSTRAINT push_subscriptions_user_agent_length CHECK (
      user_agent IS NULL OR char_length(user_agent) <= 300
    ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX push_subscriptions_user_id_idx
  ON public.push_subscriptions (user_id);

ALTER TABLE public.profiles
  ADD COLUMN notify_new_posts boolean NOT NULL DEFAULT true,
  ADD COLUMN notify_new_polls boolean NOT NULL DEFAULT true;

CREATE FUNCTION public.protect_push_subscription_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR NEW.user_id IS DISTINCT FROM OLD.user_id
  THEN
    RAISE EXCEPTION 'Push subscription identity, creation time and owner are immutable'
      USING ERRCODE = '42501';
  END IF;

  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_push_subscription_fields() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.protect_push_subscription_fields()
  TO authenticated, service_role;

CREATE TRIGGER push_subscriptions_protect_fields
BEFORE UPDATE ON public.push_subscriptions
FOR EACH ROW EXECUTE FUNCTION public.protect_push_subscription_fields();

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.push_subscriptions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.push_subscriptions TO authenticated;
GRANT ALL ON TABLE public.push_subscriptions TO service_role;

CREATE POLICY push_subscriptions_select_owner
ON public.push_subscriptions FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()));

CREATE POLICY push_subscriptions_insert_owner
ON public.push_subscriptions FOR INSERT TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY push_subscriptions_update_owner
ON public.push_subscriptions FOR UPDATE TO authenticated
USING (user_id = (SELECT auth.uid()))
WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY push_subscriptions_delete_owner
ON public.push_subscriptions FOR DELETE TO authenticated
USING (user_id = (SELECT auth.uid()));

NOTIFY pgrst, 'reload schema';

COMMIT;
