BEGIN;

CREATE TABLE public.posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL
    REFERENCES public.profiles (id) ON DELETE CASCADE,
  content text
    CONSTRAINT posts_content_length CHECK (char_length(content) <= 2000),
  link_url text
    CONSTRAINT posts_link_url_http CHECK (
      link_url IS NULL
      OR (
        link_url = btrim(link_url)
        AND link_url ~* '^https?://'
      )
    ),
  link_title text,
  link_description text,
  link_image_url text,
  image_path text
    CONSTRAINT posts_image_path_relative CHECK (
      image_path IS NULL
      OR (
        image_path = btrim(image_path)
        AND image_path <> ''
        AND image_path !~ '(^/|(^|/)\.\.?(/|$)|\\|//|[?#])'
      )
    ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT posts_has_content CHECK (
    NULLIF(btrim(content), '') IS NOT NULL
    OR NULLIF(btrim(link_url), '') IS NOT NULL
    OR NULLIF(btrim(image_path), '') IS NOT NULL
  )
);

CREATE INDEX posts_created_at_idx
  ON public.posts (created_at DESC, id DESC);

CREATE UNIQUE INDEX posts_image_path_unique_idx
  ON public.posts (image_path)
  WHERE image_path IS NOT NULL;

CREATE FUNCTION public.protect_post_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := clock_timestamp();
    NEW.updated_at := NEW.created_at;
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.author_id IS DISTINCT FROM OLD.author_id
    OR NEW.image_path IS DISTINCT FROM OLD.image_path
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
  THEN
    RAISE EXCEPTION 'Post identity, author, image path and creation time are immutable'
      USING ERRCODE = '42501';
  END IF;

  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_post_fields() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER posts_protect_fields
BEFORE INSERT OR UPDATE ON public.posts
FOR EACH ROW EXECUTE FUNCTION public.protect_post_fields();

ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.posts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.posts TO authenticated;
GRANT ALL ON TABLE public.posts TO service_role;

CREATE POLICY posts_select_authenticated
ON public.posts FOR SELECT TO authenticated
USING (true);

CREATE POLICY posts_insert_author
ON public.posts FOR INSERT TO authenticated
WITH CHECK (author_id = (SELECT auth.uid()));

CREATE POLICY posts_update_author
ON public.posts FOR UPDATE TO authenticated
USING (author_id = (SELECT auth.uid()))
WITH CHECK (author_id = (SELECT auth.uid()));

CREATE POLICY posts_delete_author_or_admin
ON public.posts FOR DELETE TO authenticated
USING (
  author_id = (SELECT auth.uid())
  OR (SELECT public.is_admin())
);

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'post-images',
  'post-images',
  false,
  1048576,
  ARRAY['image/webp', 'image/jpeg', 'image/png']::text[]
)
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name,
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS post_images_select_authenticated ON storage.objects;
CREATE POLICY post_images_select_authenticated
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'post-images');

DROP POLICY IF EXISTS post_images_insert_own_folder ON storage.objects;
CREATE POLICY post_images_insert_own_folder
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'post-images'
  AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
);

DROP POLICY IF EXISTS post_images_delete_owner_or_admin ON storage.objects;
CREATE POLICY post_images_delete_owner_or_admin
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'post-images'
  AND (
    (storage.foldername(name))[1] = (SELECT auth.uid()::text)
    OR (SELECT public.is_admin())
  )
);

COMMIT;
