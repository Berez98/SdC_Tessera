BEGIN;

ALTER TABLE public.profiles
  ADD COLUMN bio text,
  ADD COLUMN avatar_path text,
  ADD COLUMN theme_color text NOT NULL DEFAULT 'slate',
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT profiles_bio_length CHECK (bio IS NULL OR char_length(bio) <= 300),
  ADD CONSTRAINT profiles_theme_color_valid CHECK (
    theme_color IN ('slate', 'indigo', 'emerald', 'rose', 'amber', 'violet')
  ),
  ADD CONSTRAINT profiles_avatar_path_relative CHECK (
    avatar_path IS NULL
    OR (
      avatar_path = btrim(avatar_path)
      AND avatar_path <> ''
      AND avatar_path !~ '(^/|(^|/)\.\.?(/|$)|\\|//|[?#])'
    )
  );

DROP TRIGGER profiles_protect_role ON public.profiles;
DROP FUNCTION public.protect_profile_role();

CREATE FUNCTION public.protect_profile_fields()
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
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_profile_fields() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.protect_profile_fields()
  TO authenticated, service_role;

CREATE TRIGGER profiles_protect_fields
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.protect_profile_fields();

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  false,
  524288,
  ARRAY['image/webp', 'image/jpeg', 'image/png']::text[]
)
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name,
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS avatars_select_authenticated ON storage.objects;
CREATE POLICY avatars_select_authenticated
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS avatars_insert_own_folder_or_admin ON storage.objects;
CREATE POLICY avatars_insert_own_folder_or_admin
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'avatars'
  AND (
    (storage.foldername(name))[1] = (SELECT auth.uid()::text)
    OR (SELECT public.is_admin())
  )
);

DROP POLICY IF EXISTS avatars_update_own_folder_or_admin ON storage.objects;
CREATE POLICY avatars_update_own_folder_or_admin
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'avatars'
  AND (
    (storage.foldername(name))[1] = (SELECT auth.uid()::text)
    OR (SELECT public.is_admin())
  )
)
WITH CHECK (
  bucket_id = 'avatars'
  AND (
    (storage.foldername(name))[1] = (SELECT auth.uid()::text)
    OR (SELECT public.is_admin())
  )
);

DROP POLICY IF EXISTS avatars_delete_own_folder_or_admin ON storage.objects;
CREATE POLICY avatars_delete_own_folder_or_admin
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'avatars'
  AND (
    (storage.foldername(name))[1] = (SELECT auth.uid()::text)
    OR (SELECT public.is_admin())
  )
);

COMMIT;
