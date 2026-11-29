BEGIN;

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  username text UNIQUE NOT NULL
    CONSTRAINT profiles_username_format CHECK (username ~ '^[a-z0-9_]+$'),
  display_name text NOT NULL,
  role text NOT NULL DEFAULT 'user'
    CONSTRAINT profiles_role_valid CHECK (role IN ('admin', 'user')),
  created_at timestamptz DEFAULT now()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

ALTER FUNCTION public.is_admin() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON TABLE public.profiles TO authenticated;
GRANT ALL ON TABLE public.profiles TO service_role;

CREATE POLICY profiles_select_authenticated
ON public.profiles FOR SELECT TO authenticated
USING (true);

CREATE POLICY profiles_update_owner_or_admin
ON public.profiles FOR UPDATE TO authenticated
USING (id = (SELECT auth.uid()) OR (SELECT public.is_admin()))
WITH CHECK (id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

CREATE FUNCTION public.protect_profile_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  -- SQL Editor and service_role are trusted; client requests carry a JWT role.
  IF NEW.role IS DISTINCT FROM OLD.role
    AND auth.role() = 'authenticated'
    AND NOT public.is_admin()
  THEN
    RAISE EXCEPTION 'Only administrators can change profile roles'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_profile_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.protect_profile_role()
  TO authenticated, service_role;

CREATE TRIGGER profiles_protect_role
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.protect_profile_role();

COMMIT;
