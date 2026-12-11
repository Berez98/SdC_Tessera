BEGIN;

ALTER TABLE public.profiles
  ADD COLUMN first_name text,
  ADD COLUMN last_name text,
  ADD COLUMN qr_content text,
  ADD CONSTRAINT profiles_first_name_valid CHECK (
    first_name IS NULL OR char_length(btrim(first_name)) BETWEEN 1 AND 60
  ),
  ADD CONSTRAINT profiles_last_name_valid CHECK (
    last_name IS NULL OR char_length(btrim(last_name)) BETWEEN 1 AND 60
  ),
  ADD CONSTRAINT profiles_qr_content_valid CHECK (
    qr_content IS NULL OR (
      qr_content = btrim(qr_content)
      AND qr_content <> ''
      AND char_length(qr_content) <= 200
      AND qr_content !~ ('[' || chr(1) || '-' || chr(31) || chr(127) || ']')
    )
  );

CREATE OR REPLACE FUNCTION public.protect_profile_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
  THEN
    RAISE EXCEPTION 'Profile identity and creation time are immutable'
      USING ERRCODE = '42501';
  END IF;

  -- SQL Editor and service_role are trusted; client requests carry a JWT role.
  IF auth.role() = 'authenticated' AND NOT public.is_admin() THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Only administrators can change profile roles'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.username IS DISTINCT FROM OLD.username THEN
      RAISE EXCEPTION 'Only administrators can change profile usernames'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.qr_content IS DISTINCT FROM OLD.qr_content THEN
      RAISE EXCEPTION 'Only administrators can change the card QR content'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_profile_fields() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.protect_profile_fields()
  TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
