-- Run as postgres in the SQL Editor of the development project, after migration.
-- All fixtures and changes are rolled back; no real account credentials are used.
BEGIN;

CREATE TEMP TABLE auth_role_fixtures (
  name text PRIMARY KEY,
  id uuid NOT NULL DEFAULT gen_random_uuid()
);

INSERT INTO auth_role_fixtures (name)
VALUES ('admin'), ('user'), ('other'), ('missing_profile');

GRANT SELECT ON auth_role_fixtures TO anon, authenticated, service_role;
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
  (SELECT relrowsecurity AND NOT relforcerowsecurity
   FROM pg_class WHERE oid = 'public.profiles'::regclass),
  'Profiles must have RLS enabled, without FORCE RLS'
);
SELECT pg_temp.assert_true(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=public']
   FROM pg_proc WHERE oid = 'public.is_admin()'::regprocedure),
  'is_admin must be SECURITY DEFINER with the fixed search_path'
);
SELECT pg_temp.assert_true(
  NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'profiles'
      AND cmd IN ('INSERT', 'DELETE', 'ALL')
  ),
  'No permissive INSERT/DELETE/ALL client policies'
);
SELECT pg_temp.assert_true(NOT public.is_admin(), 'No identity is not admin');

INSERT INTO auth.users (id, email)
SELECT id, id::text || '@auth-roles-test.invalid' FROM auth_role_fixtures;

INSERT INTO public.profiles (id, username, display_name, role)
SELECT id, 'test_admin_' || replace(id::text, '-', ''), 'Test Admin', 'admin'
FROM auth_role_fixtures WHERE name = 'admin';

INSERT INTO public.profiles (id, username, display_name)
SELECT id, 'test_' || replace(id::text, '-', ''), 'Test ' || name
FROM auth_role_fixtures WHERE name IN ('user', 'other');

SELECT pg_temp.assert_true(
  (SELECT role = 'user' AND created_at IS NOT NULL
   FROM public.profiles
   WHERE id = (SELECT id FROM auth_role_fixtures WHERE name = 'user')),
  'Default role and timestamp'
);

DO $$
DECLARE
  missing_id uuid := (SELECT id FROM auth_role_fixtures WHERE name = 'missing_profile');
  username_used text := (SELECT username FROM public.profiles
    WHERE id = (SELECT id FROM auth_role_fixtures WHERE name = 'user'));
  invalid_username text;
BEGIN
  FOREACH invalid_username IN ARRAY ARRAY['', 'Uppercase', 'has-hyphen', 'has space']
  LOOP
    PERFORM pg_temp.expect_error(
      format(
        'INSERT INTO public.profiles (id, username, display_name) VALUES (%L, %L, %L)',
        missing_id, invalid_username, 'Invalid'
      ), '23514'
    );
  END LOOP;

  PERFORM pg_temp.expect_error(
    format('INSERT INTO public.profiles (id, username, display_name) VALUES (%L, %L, %L)',
      missing_id, username_used, 'Duplicate'),
    '23505'
  );
  PERFORM pg_temp.expect_error(
    format('INSERT INTO public.profiles (id, username, display_name, role) VALUES (%L, %L, %L, %L)',
      missing_id, 'valid_test_username', 'Invalid role', 'owner'),
    '23514'
  );
  PERFORM pg_temp.expect_error(
    format('INSERT INTO public.profiles (id, username, display_name) VALUES (%L, NULL, %L)',
      missing_id, 'Null username'),
    '23502'
  );
  PERFORM pg_temp.expect_error(
    format('INSERT INTO public.profiles (id, username, display_name) VALUES (%L, %L, NULL)',
      missing_id, 'valid_test_username'),
    '23502'
  );
  PERFORM pg_temp.expect_error(
    format('INSERT INTO public.profiles (id, username, display_name, role) VALUES (%L, %L, %L, NULL)',
      missing_id, 'valid_test_username', 'Null role'),
    '23502'
  );
  PERFORM pg_temp.expect_error(
    format('INSERT INTO public.profiles (id, username, display_name) VALUES (%L, %L, %L)',
      gen_random_uuid(), 'valid_test_username', 'Missing Auth user'),
    '23503'
  );
END;
$$;

SET LOCAL ROLE authenticated;
SELECT pg_temp.set_identity(
  (SELECT id FROM auth_role_fixtures WHERE name = 'user'), 'authenticated'
);
SELECT pg_temp.assert_true(NOT public.is_admin(), 'Regular user is not admin');
SELECT pg_temp.assert_true(
  (SELECT count(*) = 3 FROM public.profiles
   WHERE id IN (SELECT id FROM auth_role_fixtures)),
  'Authenticated users can read other profiles'
);
UPDATE public.profiles SET display_name = 'Updated by owner'
WHERE id = (SELECT id FROM auth_role_fixtures WHERE name = 'user');
UPDATE public.profiles SET display_name = 'Must not change'
WHERE id = (SELECT id FROM auth_role_fixtures WHERE name = 'other');
SELECT pg_temp.assert_true(
  (SELECT display_name = 'Updated by owner' AND role = 'user'
   FROM public.profiles WHERE id = (SELECT id FROM auth_role_fixtures WHERE name = 'user')),
  'Own profile update with unchanged role succeeds'
);
SELECT pg_temp.assert_true(
  (SELECT display_name = 'Test other'
   FROM public.profiles WHERE id = (SELECT id FROM auth_role_fixtures WHERE name = 'other')),
  'Another profile cannot be updated by a regular user'
);
SELECT pg_temp.expect_error(
  'UPDATE public.profiles SET role = ''admin'', display_name = ''Escalated''
   WHERE id = (SELECT id FROM auth_role_fixtures WHERE name = ''user'')',
  '42501'
);
SELECT pg_temp.assert_true(
  (SELECT role = 'user' AND display_name = 'Updated by owner'
   FROM public.profiles WHERE id = (SELECT id FROM auth_role_fixtures WHERE name = 'user')),
  'Escalation rejects the whole UPDATE'
);
SELECT pg_temp.expect_error(
  'UPDATE public.profiles
   SET id = (SELECT id FROM auth_role_fixtures WHERE name = ''missing_profile'')
   WHERE id = (SELECT id FROM auth_role_fixtures WHERE name = ''user'')',
  '42501'
);
SELECT pg_temp.expect_error(
  'INSERT INTO public.profiles (id, username, display_name)
   SELECT id, ''must_not_insert'', ''Not permitted''
   FROM auth_role_fixtures WHERE name = ''missing_profile''',
  '42501'
);
SELECT pg_temp.expect_error('DELETE FROM public.profiles', '42501');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.set_identity(
  (SELECT id FROM auth_role_fixtures WHERE name = 'admin'), 'authenticated'
);
SELECT pg_temp.assert_true(public.is_admin(), 'Admin helper without RLS recursion');
UPDATE public.profiles SET role = 'admin', display_name = 'Updated by admin'
WHERE id = (SELECT id FROM auth_role_fixtures WHERE name = 'other');
SELECT pg_temp.assert_true(
  (SELECT role = 'admin' AND display_name = 'Updated by admin'
   FROM public.profiles WHERE id = (SELECT id FROM auth_role_fixtures WHERE name = 'other')),
  'Admin can update another profile including role'
);
SELECT pg_temp.expect_error(
  'INSERT INTO public.profiles (id, username, display_name)
   SELECT id, ''must_not_insert'', ''Not permitted''
   FROM auth_role_fixtures WHERE name = ''missing_profile''',
  '42501'
);
SELECT pg_temp.expect_error('DELETE FROM public.profiles', '42501');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.set_identity(
  (SELECT id FROM auth_role_fixtures WHERE name = 'missing_profile'), 'authenticated'
);
SELECT pg_temp.assert_true(NOT public.is_admin(), 'Missing profile is not admin');
SELECT pg_temp.set_identity(NULL, 'authenticated');
SELECT pg_temp.assert_true(NOT public.is_admin(), 'Missing identity is not admin');
RESET ROLE;

SET LOCAL ROLE anon;
SELECT pg_temp.set_identity(NULL, 'anon');
SELECT pg_temp.expect_error('SELECT * FROM public.profiles', '42501');
SELECT pg_temp.expect_error('UPDATE public.profiles SET role = ''admin''', '42501');
SELECT pg_temp.expect_error('DELETE FROM public.profiles', '42501');
SELECT pg_temp.expect_error(
  'INSERT INTO public.profiles (id, username, display_name)
   SELECT id, ''must_not_insert'', ''Not permitted''
   FROM auth_role_fixtures WHERE name = ''missing_profile''',
  '42501'
);
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT pg_temp.set_identity(NULL, 'service_role');
INSERT INTO public.profiles (id, username, display_name)
SELECT id, 'service_test_' || replace(id::text, '-', ''), 'Service profile'
FROM auth_role_fixtures WHERE name = 'missing_profile';
UPDATE public.profiles SET role = 'admin'
WHERE id = (SELECT id FROM auth_role_fixtures WHERE name = 'missing_profile');
SELECT pg_temp.assert_true(
  (SELECT role = 'admin' FROM public.profiles
   WHERE id = (SELECT id FROM auth_role_fixtures WHERE name = 'missing_profile')),
  'Trusted service role can provision and update roles'
);
DELETE FROM public.profiles
WHERE id = (SELECT id FROM auth_role_fixtures WHERE name = 'missing_profile');
RESET ROLE;

SELECT pg_temp.set_identity(NULL, NULL);
UPDATE public.profiles SET role = 'admin'
WHERE id = (SELECT id FROM auth_role_fixtures WHERE name = 'user');
SELECT pg_temp.assert_true(
  (SELECT role = 'admin' FROM public.profiles
   WHERE id = (SELECT id FROM auth_role_fixtures WHERE name = 'user')),
  'SQL Editor bootstrap promotion succeeds'
);
DELETE FROM auth.users
WHERE id = (SELECT id FROM auth_role_fixtures WHERE name = 'other');
SELECT pg_temp.assert_true(
  NOT EXISTS (SELECT 1 FROM public.profiles
    WHERE id = (SELECT id FROM auth_role_fixtures WHERE name = 'other')),
  'Deleting Auth user cascades to profile'
);
SELECT 'auth-and-roles: SQL tests passed; all fixtures will be rolled back' AS result;

ROLLBACK;
