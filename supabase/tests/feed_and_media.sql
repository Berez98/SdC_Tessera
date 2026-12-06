-- Run as postgres in the development project's SQL Editor, after migration.
-- Fixture users, posts and storage objects are rolled back; no credentials are used.
BEGIN;

CREATE TEMP TABLE feed_fixtures (
  name text PRIMARY KEY,
  id uuid NOT NULL DEFAULT gen_random_uuid()
);

INSERT INTO feed_fixtures (name)
VALUES ('admin'), ('author'), ('other'), ('missing_profile');

GRANT SELECT ON feed_fixtures TO anon, authenticated, service_role;
DO $$
BEGIN
  EXECUTE format(
    'GRANT USAGE ON SCHEMA %I TO anon, authenticated, service_role',
    (SELECT nspname FROM pg_namespace WHERE oid = pg_my_temp_schema())
  );
END;
$$;

CREATE FUNCTION pg_temp.assert_true(condition boolean, message text)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  IF condition IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Assertion failed: %', message;
  END IF;
END;
$$;

CREATE FUNCTION pg_temp.expect_error(statement text, expected_state text)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  caught boolean := false;
BEGIN
  BEGIN
    EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE <> expected_state THEN
      RAISE;
    END IF;
    caught := true;
  END;

  IF NOT caught THEN
    RAISE EXCEPTION 'Expected SQLSTATE %, but statement succeeded: %',
      expected_state, statement;
  END IF;
END;
$$;

CREATE FUNCTION pg_temp.set_identity(identity uuid, request_role text)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', coalesce(identity::text, ''), true);
  PERFORM set_config('request.jwt.claim.role', coalesce(request_role, ''), true);
  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', identity, 'role', request_role)::text,
    true
  );
END;
$$;

SELECT pg_temp.set_identity(NULL, NULL);
GRANT EXECUTE ON FUNCTION pg_temp.assert_true(boolean, text),
  pg_temp.expect_error(text, text), pg_temp.set_identity(uuid, text)
  TO anon, authenticated, service_role;

SELECT pg_temp.assert_true(current_user = 'postgres', 'Run tests as postgres');
SELECT pg_temp.assert_true(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.posts'::regclass),
  'Posts must have RLS enabled'
);
SELECT pg_temp.assert_true(
  EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'posts'
      AND indexname = 'posts_created_at_idx'
      AND indexdef LIKE '%(created_at DESC, id DESC)%'
  ),
  'Cursor index must order by created_at and id descending'
);
SELECT pg_temp.assert_true(
  (SELECT NOT public AND file_size_limit = 1048576
      AND allowed_mime_types = ARRAY['image/webp', 'image/jpeg', 'image/png']::text[]
   FROM storage.buckets WHERE id = 'post-images'),
  'post-images must be private and enforce the exact size and MIME limits'
);
SELECT pg_temp.assert_true(
  NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND cmd = 'UPDATE'
      AND policyname LIKE 'post_images_%'
  ),
  'The feed must not grant an object UPDATE policy'
);
SELECT pg_temp.assert_true(
  EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'post_images_insert_own_folder'
      AND cmd = 'INSERT'
      AND with_check LIKE '%foldername%'
      AND with_check LIKE '%post-images%'
  ),
  'Image INSERT must be restricted to the authenticated user folder'
);
SELECT pg_temp.assert_true(
  EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'post_images_delete_owner_or_admin'
      AND cmd = 'DELETE'
      AND qual LIKE '%foldername%'
      AND qual LIKE '%is_admin%'
      AND qual LIKE '%post-images%'
  ),
  'Image DELETE must be restricted to the owner folder or an admin'
);

INSERT INTO auth.users (id, email)
SELECT id, id::text || '@feed-media-test.invalid' FROM feed_fixtures;

INSERT INTO public.profiles (id, username, display_name, role)
SELECT id, 'feed_admin_' || replace(id::text, '-', ''), 'Feed Admin', 'admin'
FROM feed_fixtures WHERE name = 'admin';

INSERT INTO public.profiles (id, username, display_name, role)
SELECT id, 'feed_' || replace(id::text, '-', ''), 'Feed ' || name, 'user'
FROM feed_fixtures WHERE name IN ('author', 'other');

DO $$
DECLARE
  author_id uuid := (SELECT id FROM feed_fixtures WHERE name = 'author');
  other_id uuid := (SELECT id FROM feed_fixtures WHERE name = 'other');
  valid_id uuid := gen_random_uuid();
BEGIN
  INSERT INTO public.posts (id, author_id, content)
  VALUES (valid_id, author_id, repeat('x', 2000));

  PERFORM pg_temp.assert_true(
    (SELECT char_length(content) = 2000 AND created_at IS NOT NULL
        AND updated_at = created_at
     FROM public.posts WHERE id = valid_id),
    'A 2000-character text post receives generated timestamps'
  );

  INSERT INTO public.posts (author_id, link_url)
  VALUES (author_id, 'https://example.invalid/article');
  INSERT INTO public.posts (author_id, image_path)
  VALUES (author_id, author_id::text || '/only.webp');
  INSERT INTO public.posts (author_id, content, link_url, image_path)
  VALUES (author_id, 'Post completo', 'http://example.invalid', author_id::text || '/all.webp');

  PERFORM pg_temp.expect_error(
    format('INSERT INTO public.posts (author_id, content) VALUES (%L, %L)',
      author_id, repeat('x', 2001)),
    '23514'
  );
  PERFORM pg_temp.expect_error(
    format('INSERT INTO public.posts (author_id, content) VALUES (%L, %L)',
      author_id, '   '),
    '23514'
  );
  PERFORM pg_temp.expect_error(
    format('INSERT INTO public.posts (author_id, link_url) VALUES (%L, %L)',
      author_id, 'javascript:alert(1)'),
    '23514'
  );
  PERFORM pg_temp.expect_error(
    format('INSERT INTO public.posts (author_id, link_url) VALUES (%L, %L)',
      author_id, ' https://example.invalid'),
    '23514'
  );
  PERFORM pg_temp.expect_error(
    format('INSERT INTO public.posts (author_id, image_path) VALUES (%L, %L)',
      author_id, '../other/image.webp'),
    '23514'
  );
  INSERT INTO public.posts (author_id, content, image_path)
  VALUES (author_id, 'Unique image owner', author_id::text || '/protected.webp');
  PERFORM pg_temp.expect_error(
    format('INSERT INTO public.posts (author_id, content, image_path) VALUES (%L, %L, %L)',
      author_id, 'Duplicate path', author_id::text || '/protected.webp'),
    '23505'
  );

  PERFORM pg_temp.expect_error(
    format('INSERT INTO public.posts (author_id, content) VALUES (%L, %L)',
      gen_random_uuid(), 'Missing author'),
    '23503'
  );

  INSERT INTO public.posts (author_id, content, created_at)
  VALUES (author_id, 'Creation time is server controlled', '2000-01-01 UTC');
  PERFORM pg_temp.assert_true(
    (SELECT created_at > '2020-01-01 UTC'::timestamptz
     FROM public.posts WHERE content = 'Creation time is server controlled'),
    'Clients cannot backdate posts at insert time'
  );

  UPDATE public.posts SET updated_at = '2000-01-01 UTC'
  WHERE id = valid_id;
  PERFORM pg_temp.assert_true(
    (SELECT updated_at > created_at FROM public.posts WHERE id = valid_id),
    'Updates refresh updated_at independently of client values'
  );

  PERFORM pg_temp.expect_error(
    format('UPDATE public.posts SET author_id = %L WHERE id = %L',
      other_id, valid_id),
    '42501'
  );
  PERFORM pg_temp.expect_error(
    format('UPDATE public.posts SET image_path = %L WHERE id = %L',
      author_id::text || '/changed.webp', valid_id),
    '42501'
  );
END;
$$;

INSERT INTO public.posts (author_id, content)
SELECT id, 'Admin target post'
FROM feed_fixtures WHERE name = 'other';

INSERT INTO storage.objects (bucket_id, name, metadata)
SELECT 'post-images', id::text || '/fixture.webp', '{}'::jsonb
FROM feed_fixtures WHERE name IN ('author', 'other');

SET LOCAL ROLE authenticated;
SELECT pg_temp.set_identity(
  (SELECT id FROM feed_fixtures WHERE name = 'author'), 'authenticated'
);

SELECT pg_temp.assert_true(
  (SELECT count(*) = 7 FROM public.posts
   WHERE author_id IN (
     SELECT id FROM feed_fixtures WHERE name IN ('author', 'other')
   )),
  'Authenticated users can read all feed posts'
);

INSERT INTO public.posts (author_id, content)
VALUES ((SELECT id FROM feed_fixtures WHERE name = 'author'), 'Inserted by author');
SELECT pg_temp.assert_true(
  EXISTS (SELECT 1 FROM public.posts WHERE content = 'Inserted by author'),
  'Authenticated author can insert with own id'
);
SELECT pg_temp.expect_error(
  format(
    'INSERT INTO public.posts (author_id, content) VALUES (%L, %L)',
    (SELECT id FROM feed_fixtures WHERE name = 'other'), 'Forged author'
  ),
  '42501'
);

UPDATE public.posts SET content = 'Edited by owner'
WHERE content = 'Inserted by author';
UPDATE public.posts SET content = 'Must remain unchanged'
WHERE author_id = (SELECT id FROM feed_fixtures WHERE name = 'other');
SELECT pg_temp.assert_true(
  (SELECT content = 'Edited by owner'
   FROM public.posts WHERE content = 'Edited by owner'),
  'Author can update own post'
);
SELECT pg_temp.assert_true(
  NOT EXISTS (SELECT 1 FROM public.posts WHERE content = 'Must remain unchanged'),
  'Another member cannot update a post'
);

DELETE FROM public.posts
WHERE author_id = (SELECT id FROM feed_fixtures WHERE name = 'author');
SELECT pg_temp.assert_true(
  NOT EXISTS (
    SELECT 1 FROM public.posts
    WHERE author_id = (SELECT id FROM feed_fixtures WHERE name = 'author')
  ),
  'Author can delete own posts'
);
SELECT pg_temp.assert_true(
  (SELECT count(*) = 2 FROM storage.objects
   WHERE bucket_id = 'post-images'
     AND name IN (
       (SELECT id::text FROM feed_fixtures WHERE name = 'author') || '/fixture.webp',
       (SELECT id::text FROM feed_fixtures WHERE name = 'other') || '/fixture.webp'
     )),
  'Authenticated users can read private group images'
);

INSERT INTO storage.objects (bucket_id, name, metadata)
VALUES (
  'post-images',
  (SELECT id::text FROM feed_fixtures WHERE name = 'author') || '/own-insert.webp',
  '{}'::jsonb
);
SELECT pg_temp.expect_error(
  format(
    'INSERT INTO storage.objects (bucket_id, name, metadata) VALUES (%L, %L, %L::jsonb)',
    'post-images',
    (SELECT id::text FROM feed_fixtures WHERE name = 'other') || '/forbidden.webp',
    '{}'
  ),
  '42501'
);

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT pg_temp.set_identity(
  (SELECT id FROM feed_fixtures WHERE name = 'admin'), 'authenticated'
);
SELECT pg_temp.assert_true(
  (SELECT count(*) = 1 FROM public.posts
   WHERE author_id = (SELECT id FROM feed_fixtures WHERE name = 'other')),
  'Admin can read feed posts'
);
UPDATE public.posts SET content = 'Must remain unchanged by non-author admin'
WHERE author_id = (SELECT id FROM feed_fixtures WHERE name = 'other');
SELECT pg_temp.assert_true(
  NOT EXISTS (SELECT 1 FROM public.posts WHERE content = 'Must remain unchanged by non-author admin'),
  'Admin cannot update another author post'
);
DELETE FROM public.posts
WHERE author_id = (SELECT id FROM feed_fixtures WHERE name = 'other');
SELECT pg_temp.assert_true(
  NOT EXISTS (
    SELECT 1 FROM public.posts
    WHERE author_id = (SELECT id FROM feed_fixtures WHERE name = 'other')
  ),
  'Admin can delete another author post'
);
RESET ROLE;
SET LOCAL ROLE anon;
SELECT pg_temp.set_identity(NULL, 'anon');
SELECT pg_temp.expect_error('SELECT * FROM public.posts', '42501');
SELECT pg_temp.assert_true(
  (SELECT count(*) = 0 FROM storage.objects
   WHERE bucket_id = 'post-images'
     AND name IN (
       (SELECT id::text FROM feed_fixtures WHERE name = 'author') || '/fixture.webp',
       (SELECT id::text FROM feed_fixtures WHERE name = 'other') || '/fixture.webp'
     )),
  'Anonymous users cannot read private group images'
);
RESET ROLE;

DELETE FROM auth.users
WHERE id = (SELECT id FROM feed_fixtures WHERE name = 'author');
SELECT pg_temp.assert_true(
  NOT EXISTS (
    SELECT 1 FROM public.posts
    WHERE author_id = (SELECT id FROM feed_fixtures WHERE name = 'author')
  ),
  'Deleting an Auth user cascades through profiles to posts'
);

SELECT pg_temp.set_identity(NULL, NULL);
SELECT 'feed-and-media: SQL tests passed; all fixtures will be rolled back' AS result;

ROLLBACK;
