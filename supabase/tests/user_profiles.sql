BEGIN;

CREATE TEMP TABLE profile_fixtures (
  name text PRIMARY KEY,
  id uuid NOT NULL DEFAULT gen_random_uuid()
);

INSERT INTO profile_fixtures (name)
VALUES ('admin'), ('user'), ('other'), ('spare');

GRANT SELECT ON profile_fixtures TO anon, authenticated, service_role;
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
  (SELECT count(*) = 4
   FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'profiles'
     AND ((column_name = 'bio' AND data_type = 'text' AND is_nullable = 'YES'
       AND column_default IS NULL)
       OR (column_name = 'avatar_path' AND data_type = 'text' AND is_nullable = 'YES'
         AND column_default IS NULL)
       OR (column_name = 'theme_color' AND data_type = 'text' AND is_nullable = 'NO'
         AND column_default LIKE '%slate%')
       OR (column_name = 'updated_at' AND data_type = 'timestamp with time zone'
         AND is_nullable = 'NO' AND column_default LIKE '%now()%'))),
  'Profiles must expose bio, avatar_path, theme_color and updated_at with defaults'
);
SELECT pg_temp.assert_true(
  (SELECT count(*) = 3
   FROM pg_constraint
   WHERE conrelid = 'public.profiles'::regclass AND contype = 'c'
     AND conname IN (
       'profiles_bio_length', 'profiles_theme_color_valid', 'profiles_avatar_path_relative'
     )),
  'Profiles must declare the named bio, theme and avatar path checks'
);
SELECT pg_temp.assert_true(
  EXISTS (
    SELECT 1
    FROM pg_trigger t
    JOIN pg_proc p ON p.oid = t.tgfoid
    WHERE t.tgrelid = 'public.profiles'::regclass
      AND t.tgname = 'profiles_protect_fields'
      AND p.proname = 'protect_profile_fields'
      AND t.tgtype = 19
      AND NOT t.tgisinternal
  ),
  'A BEFORE UPDATE row trigger must protect the profile fields'
);
SELECT pg_temp.assert_true(
  (SELECT NOT prosecdef AND proconfig @> ARRAY['search_path=public']
   FROM pg_proc WHERE oid = 'public.protect_profile_fields()'::regprocedure),
  'The profile trigger function must run as invoker with the fixed search_path'
);
SELECT pg_temp.assert_true(
  NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.profiles'::regclass AND tgname = 'profiles_protect_role'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_proc
    WHERE pronamespace = 'public'::regnamespace AND proname = 'protect_profile_role'
  ),
  'The role-only trigger and function must be replaced'
);
SELECT pg_temp.assert_true(
  (SELECT relrowsecurity AND NOT relforcerowsecurity
   FROM pg_class WHERE oid = 'public.profiles'::regclass),
  'Profiles must keep RLS enabled, without FORCE RLS'
);
SELECT pg_temp.assert_true(
  EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'profiles'
      AND policyname = 'profiles_update_owner_or_admin'
      AND cmd = 'UPDATE'
      AND roles::text[] @> ARRAY['authenticated']::text[]
      AND qual LIKE '%auth.uid()%' AND qual LIKE '%is_admin()%'
      AND with_check LIKE '%auth.uid()%' AND with_check LIKE '%is_admin()%'
  ),
  'Profile UPDATE must be granted to the owner and to admins in both phases'
);
SELECT pg_temp.assert_true(
  NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'profiles'
      AND cmd IN ('INSERT', 'DELETE', 'ALL')
  ),
  'No permissive INSERT/DELETE/ALL client policies'
);

INSERT INTO auth.users (id, email)
SELECT id, id::text || '@user-profiles-test.invalid' FROM profile_fixtures;

INSERT INTO public.profiles (id, username, display_name, role)
SELECT id, 'profile_admin_' || replace(id::text, '-', ''), 'Profile Admin', 'admin'
FROM profile_fixtures WHERE name = 'admin';

INSERT INTO public.profiles (id, username, display_name, updated_at)
SELECT id, 'profile_' || replace(id::text, '-', ''), 'Profile ' || name, '2000-01-01 00:00:00+00'
FROM profile_fixtures WHERE name IN ('user', 'other');

SELECT pg_temp.assert_true(
  (SELECT role = 'admin' AND theme_color = 'slate' AND bio IS NULL AND avatar_path IS NULL
     AND created_at IS NOT NULL AND updated_at IS NOT NULL
   FROM public.profiles
   WHERE id = (SELECT id FROM profile_fixtures WHERE name = 'admin')),
  'New profiles receive the default theme, an empty bio and avatar, and timestamps'
);
SELECT pg_temp.assert_true(
  (SELECT theme_color = 'slate' AND bio IS NULL AND avatar_path IS NULL
   FROM public.profiles
   WHERE id = (SELECT id FROM profile_fixtures WHERE name = 'user')),
  'Profiles saved without the new columns receive the defaults'
);

DO $$
DECLARE
  user_id uuid := (SELECT id FROM profile_fixtures WHERE name = 'user');
  theme text;
  invalid_path text;
BEGIN
  UPDATE public.profiles SET bio = repeat('x', 300) WHERE id = user_id;
  PERFORM pg_temp.assert_true(
    (SELECT char_length(bio) = 300 FROM public.profiles WHERE id = user_id),
    'A 300-character bio is accepted'
  );
  PERFORM pg_temp.expect_error(
    format('UPDATE public.profiles SET bio = %L WHERE id = %L', repeat('x', 301), user_id),
    '23514'
  );
  UPDATE public.profiles SET bio = NULL WHERE id = user_id;
  PERFORM pg_temp.assert_true(
    (SELECT bio IS NULL FROM public.profiles WHERE id = user_id),
    'A bio can be cleared'
  );

  FOREACH theme IN ARRAY ARRAY['slate', 'indigo', 'emerald', 'rose', 'amber', 'violet']
  LOOP
    UPDATE public.profiles SET theme_color = theme WHERE id = user_id;
    PERFORM pg_temp.assert_true(
      (SELECT theme_color = theme FROM public.profiles WHERE id = user_id),
      'Each listed theme must be accepted'
    );
  END LOOP;
  PERFORM pg_temp.expect_error(
    format('UPDATE public.profiles SET theme_color = %L WHERE id = %L', 'teal', user_id),
    '23514'
  );
  PERFORM pg_temp.expect_error(
    format('UPDATE public.profiles SET theme_color = NULL WHERE id = %L', user_id),
    '23502'
  );

  UPDATE public.profiles
  SET avatar_path = user_id::text || '/' || gen_random_uuid()::text || '.webp'
  WHERE id = user_id;
  PERFORM pg_temp.assert_true(
    (SELECT split_part(avatar_path, '/', 1) = user_id::text
     FROM public.profiles WHERE id = user_id),
    'A relative path in the owner folder is accepted'
  );
  FOREACH invalid_path IN ARRAY ARRAY[
    '/absolute.webp',
    '../escape.webp',
    user_id::text || '/./dot.webp',
    user_id::text || '//double.webp',
    user_id::text || '\backslash.webp',
    user_id::text || '/query.webp?x=1',
    user_id::text || '/fragment.webp#x',
    ' ' || user_id::text || '/space.webp',
    ''
  ]
  LOOP
    PERFORM pg_temp.expect_error(
      format('UPDATE public.profiles SET avatar_path = %L WHERE id = %L', invalid_path, user_id),
      '23514'
    );
  END LOOP;
  UPDATE public.profiles SET avatar_path = NULL WHERE id = user_id;
END;
$$;

SET LOCAL ROLE authenticated;
SELECT pg_temp.set_identity(
  (SELECT id FROM profile_fixtures WHERE name = 'user'), 'authenticated'
);
UPDATE public.profiles
SET display_name = 'Own update',
    bio = 'Bio del membro',
    theme_color = 'indigo',
    avatar_path = (SELECT id FROM profile_fixtures WHERE name = 'user')::text || '/own.webp',
    updated_at = '2000-01-01 00:00:00+00'
WHERE id = (SELECT id FROM profile_fixtures WHERE name = 'user');
SELECT pg_temp.assert_true(
  (SELECT display_name = 'Own update' AND bio = 'Bio del membro' AND theme_color = 'indigo'
     AND avatar_path = id::text || '/own.webp' AND role = 'user'
     AND username = 'profile_' || replace(id::text, '-', '')
     AND updated_at > '2020-01-01 00:00:00+00'
   FROM public.profiles
   WHERE id = (SELECT id FROM profile_fixtures WHERE name = 'user')),
  'The owner updates display name, bio, theme and avatar; updated_at is server controlled'
);
SELECT pg_temp.expect_error(
  'UPDATE public.profiles
   SET username = ''renamed_by_member'', display_name = ''Must not persist''
   WHERE id = (SELECT id FROM profile_fixtures WHERE name = ''user'')',
  '42501'
);
SELECT pg_temp.assert_true(
  (SELECT username = 'profile_' || replace(id::text, '-', '') AND display_name = 'Own update'
   FROM public.profiles
   WHERE id = (SELECT id FROM profile_fixtures WHERE name = 'user')),
  'A username change by a member rejects the whole UPDATE'
);
SELECT pg_temp.expect_error(
  'UPDATE public.profiles SET role = ''admin''
   WHERE id = (SELECT id FROM profile_fixtures WHERE name = ''user'')',
  '42501'
);
SELECT pg_temp.expect_error(
  format(
    'UPDATE public.profiles SET id = %L
     WHERE id = (SELECT id FROM profile_fixtures WHERE name = ''user'')',
    (SELECT id FROM profile_fixtures WHERE name = 'spare')
  ),
  '42501'
);
SELECT pg_temp.expect_error(
  'UPDATE public.profiles SET created_at = ''2000-01-01 00:00:00+00''
   WHERE id = (SELECT id FROM profile_fixtures WHERE name = ''user'')',
  '42501'
);
UPDATE public.profiles SET bio = 'Must not change'
WHERE id = (SELECT id FROM profile_fixtures WHERE name = 'other');
SELECT pg_temp.assert_true(
  (SELECT bio IS NULL AND display_name = 'Profile other'
   FROM public.profiles
   WHERE id = (SELECT id FROM profile_fixtures WHERE name = 'other')),
  'Another member cannot update a profile'
);
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.set_identity(
  (SELECT id FROM profile_fixtures WHERE name = 'admin'), 'authenticated'
);
SELECT pg_temp.assert_true(public.is_admin(), 'Admin helper evaluates for the admin fixture');
UPDATE public.profiles
SET username = 'renamed_by_admin', display_name = 'Admin edit', bio = 'Bio admin', theme_color = 'rose'
WHERE id = (SELECT id FROM profile_fixtures WHERE name = 'other');
SELECT pg_temp.assert_true(
  (SELECT username = 'renamed_by_admin' AND display_name = 'Admin edit' AND bio = 'Bio admin'
     AND theme_color = 'rose' AND role = 'user'
   FROM public.profiles
   WHERE id = (SELECT id FROM profile_fixtures WHERE name = 'other')),
  'An admin can update the username and the other fields of another profile'
);
UPDATE public.profiles SET role = 'admin'
WHERE id = (SELECT id FROM profile_fixtures WHERE name = 'other');
SELECT pg_temp.assert_true(
  (SELECT role = 'admin' AND username = 'renamed_by_admin'
   FROM public.profiles
   WHERE id = (SELECT id FROM profile_fixtures WHERE name = 'other')),
  'An admin can change the role of another profile'
);
UPDATE public.profiles SET username = 'profile_admin_renamed'
WHERE id = (SELECT id FROM profile_fixtures WHERE name = 'admin');
SELECT pg_temp.assert_true(
  (SELECT username = 'profile_admin_renamed' AND role = 'admin'
   FROM public.profiles
   WHERE id = (SELECT id FROM profile_fixtures WHERE name = 'admin')),
  'An admin can change the own username and keeps the role'
);
SELECT pg_temp.expect_error(
  'UPDATE public.profiles SET created_at = ''2000-01-01 00:00:00+00''
   WHERE id = (SELECT id FROM profile_fixtures WHERE name = ''other'')',
  '42501'
);
SELECT pg_temp.expect_error(
  format(
    'UPDATE public.profiles SET id = %L
     WHERE id = (SELECT id FROM profile_fixtures WHERE name = ''other'')',
    (SELECT id FROM profile_fixtures WHERE name = 'spare')
  ),
  '42501'
);
RESET ROLE;

SELECT pg_temp.set_identity(NULL, NULL);
UPDATE public.profiles SET role = 'user', username = 'trusted_rename'
WHERE id = (SELECT id FROM profile_fixtures WHERE name = 'other');
SELECT pg_temp.assert_true(
  (SELECT role = 'user' AND username = 'trusted_rename'
   FROM public.profiles
   WHERE id = (SELECT id FROM profile_fixtures WHERE name = 'other')),
  'The SQL Editor can maintain roles and usernames'
);
SELECT pg_temp.expect_error(
  format(
    'UPDATE public.profiles SET id = %L
     WHERE id = (SELECT id FROM profile_fixtures WHERE name = ''other'')',
    (SELECT id FROM profile_fixtures WHERE name = 'spare')
  ),
  '42501'
);
SELECT pg_temp.expect_error(
  'UPDATE public.profiles SET created_at = ''2000-01-01 00:00:00+00''
   WHERE id = (SELECT id FROM profile_fixtures WHERE name = ''other'')',
  '42501'
);

SET LOCAL ROLE service_role;
SELECT pg_temp.set_identity(NULL, 'service_role');
UPDATE public.profiles SET username = 'service_rename', role = 'admin'
WHERE id = (SELECT id FROM profile_fixtures WHERE name = 'other');
SELECT pg_temp.assert_true(
  (SELECT username = 'service_rename' AND role = 'admin'
   FROM public.profiles
   WHERE id = (SELECT id FROM profile_fixtures WHERE name = 'other')),
  'The trusted service role can maintain profiles'
);
SELECT pg_temp.expect_error(
  format(
    'UPDATE public.profiles SET id = %L
     WHERE id = (SELECT id FROM profile_fixtures WHERE name = ''other'')',
    (SELECT id FROM profile_fixtures WHERE name = 'spare')
  ),
  '42501'
);
RESET ROLE;

SET LOCAL ROLE anon;
SELECT pg_temp.set_identity(NULL, 'anon');
SELECT pg_temp.expect_error('SELECT * FROM public.profiles', '42501');
SELECT pg_temp.expect_error('UPDATE public.profiles SET bio = ''anon''', '42501');
SELECT pg_temp.expect_error('DELETE FROM public.profiles', '42501');
SELECT pg_temp.expect_error(
  format(
    'INSERT INTO public.profiles (id, username, display_name) VALUES (%L, %L, %L)',
    (SELECT id FROM profile_fixtures WHERE name = 'spare'), 'must_not_insert', 'Not permitted'
  ),
  '42501'
);
RESET ROLE;

SELECT pg_temp.set_identity(NULL, NULL);
SELECT pg_temp.assert_true(
  (SELECT NOT public AND file_size_limit = 524288
     AND allowed_mime_types = ARRAY['image/webp', 'image/jpeg', 'image/png']::text[]
   FROM storage.buckets WHERE id = 'avatars'),
  'avatars must be private and enforce the exact size and MIME limits'
);
DO $$
DECLARE
  policy_name text;
BEGIN
  FOREACH policy_name IN ARRAY ARRAY[
    'avatars_insert_own_folder_or_admin',
    'avatars_update_own_folder_or_admin',
    'avatars_delete_own_folder_or_admin'
  ]
  LOOP
    PERFORM pg_temp.assert_true(
      (SELECT bool_or(
         cmd <> 'SELECT'
         AND roles::text[] @> ARRAY['authenticated']::text[]
         AND (cmd = 'INSERT' OR (
           COALESCE(qual, '') LIKE '%''avatars''%'
           AND COALESCE(qual, '') LIKE '%foldername%'
           AND COALESCE(qual, '') LIKE '%is_admin%'
         ))
         AND (cmd = 'DELETE' OR (
           COALESCE(with_check, '') LIKE '%''avatars''%'
           AND COALESCE(with_check, '') LIKE '%foldername%'
           AND COALESCE(with_check, '') LIKE '%is_admin%'
         ))
       )
       FROM pg_policies
       WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = policy_name),
      policy_name || ' must be limited to the avatars bucket, the own folder or an admin'
    );
  END LOOP;
  PERFORM pg_temp.assert_true(
    (SELECT bool_or(
       cmd = 'SELECT'
       AND roles::text[] @> ARRAY['authenticated']::text[]
       AND COALESCE(qual, '') LIKE '%''avatars''%'
     )
     FROM pg_policies
     WHERE schemaname = 'storage' AND tablename = 'objects'
       AND policyname = 'avatars_select_authenticated'),
    'Avatar SELECT must be granted to the authenticated users of the avatars bucket'
  );
  PERFORM pg_temp.assert_true(
    (SELECT count(*) = 4 FROM pg_policies
     WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname LIKE 'avatars\_%'),
    'Exactly four avatars policies must exist'
  );
END;
$$;

INSERT INTO storage.objects (bucket_id, name, metadata)
SELECT 'avatars', id::text || '/fixture.webp', '{}'::jsonb
FROM profile_fixtures WHERE name IN ('user', 'other');

SET LOCAL ROLE authenticated;
SELECT pg_temp.set_identity(
  (SELECT id FROM profile_fixtures WHERE name = 'user'), 'authenticated'
);
SELECT pg_temp.assert_true(
  (SELECT count(*) = 2 FROM storage.objects
   WHERE bucket_id = 'avatars'
     AND name IN (
       (SELECT id::text FROM profile_fixtures WHERE name = 'user') || '/fixture.webp',
       (SELECT id::text FROM profile_fixtures WHERE name = 'other') || '/fixture.webp'
     )),
  'Authenticated users can read the avatars of other members'
);
INSERT INTO storage.objects (bucket_id, name, metadata)
VALUES (
  'avatars',
  (SELECT id::text FROM profile_fixtures WHERE name = 'user') || '/own-insert.webp',
  '{}'::jsonb
);
SELECT pg_temp.expect_error(
  format(
    'INSERT INTO storage.objects (bucket_id, name, metadata) VALUES (%L, %L, %L::jsonb)',
    'avatars',
    (SELECT id::text FROM profile_fixtures WHERE name = 'other') || '/forbidden.webp',
    '{}'
  ),
  '42501'
);
UPDATE storage.objects SET metadata = '{"attempt":"member"}'::jsonb
WHERE bucket_id = 'avatars'
  AND name = (SELECT id::text FROM profile_fixtures WHERE name = 'other') || '/fixture.webp';
SELECT pg_temp.assert_true(
  (SELECT metadata = '{}'::jsonb FROM storage.objects
   WHERE bucket_id = 'avatars'
     AND name = (SELECT id::text FROM profile_fixtures WHERE name = 'other') || '/fixture.webp'),
  'A member cannot update an avatar of another folder'
);
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.set_identity(
  (SELECT id FROM profile_fixtures WHERE name = 'admin'), 'authenticated'
);
INSERT INTO storage.objects (bucket_id, name, metadata)
VALUES (
  'avatars',
  (SELECT id::text FROM profile_fixtures WHERE name = 'other') || '/admin-insert.webp',
  '{}'::jsonb
);
SELECT pg_temp.assert_true(
  EXISTS (SELECT 1 FROM storage.objects
   WHERE bucket_id = 'avatars'
     AND name = (SELECT id::text FROM profile_fixtures WHERE name = 'other') || '/admin-insert.webp'),
  'An admin can insert an avatar in the folder of another member'
);
UPDATE storage.objects SET metadata = '{"attempt":"admin"}'::jsonb
WHERE bucket_id = 'avatars'
  AND name = (SELECT id::text FROM profile_fixtures WHERE name = 'other') || '/fixture.webp';
SELECT pg_temp.assert_true(
  (SELECT metadata = '{"attempt":"admin"}'::jsonb FROM storage.objects
   WHERE bucket_id = 'avatars'
     AND name = (SELECT id::text FROM profile_fixtures WHERE name = 'other') || '/fixture.webp'),
  'An admin can update an avatar of another member'
);
RESET ROLE;

SET LOCAL ROLE anon;
SELECT pg_temp.set_identity(NULL, 'anon');
SELECT pg_temp.assert_true(
  (SELECT count(*) = 0 FROM storage.objects
   WHERE bucket_id = 'avatars'
     AND name IN (
       (SELECT id::text FROM profile_fixtures WHERE name = 'other') || '/fixture.webp',
       (SELECT id::text FROM profile_fixtures WHERE name = 'other') || '/admin-insert.webp'
     )),
  'Anonymous users cannot read avatars'
);
SELECT pg_temp.expect_error(
  format(
    'INSERT INTO storage.objects (bucket_id, name, metadata) VALUES (%L, %L, %L::jsonb)',
    'avatars',
    (SELECT id::text FROM profile_fixtures WHERE name = 'user') || '/anon.webp',
    '{}'
  ),
  '42501'
);
RESET ROLE;

SELECT pg_temp.set_identity(NULL, NULL);
SELECT pg_temp.assert_true(
  NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND cmd = 'UPDATE' AND policyname LIKE 'post_images_%'
  ),
  'The feed bucket must keep no object UPDATE policy'
);
SELECT pg_temp.assert_true(
  (SELECT NOT public AND file_size_limit = 1048576
   FROM storage.buckets WHERE id = 'post-images'),
  'The feed bucket keeps its own limits'
);
SELECT 'user-profiles: SQL tests passed; all fixtures will be rolled back' AS result;

ROLLBACK;
