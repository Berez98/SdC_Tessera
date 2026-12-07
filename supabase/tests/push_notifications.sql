BEGIN;

CREATE TEMP TABLE push_fixtures (
  name text PRIMARY KEY,
  id uuid NOT NULL DEFAULT gen_random_uuid()
);

INSERT INTO push_fixtures (name)
VALUES ('owner'), ('other'), ('spare');

GRANT SELECT ON push_fixtures TO anon, authenticated, service_role;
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

-- 1.1 Schema, columns, types, index, and profile notification preferences
SELECT pg_temp.assert_true(
  (SELECT count(*) = 8
   FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'push_subscriptions'
     AND ((column_name = 'id' AND data_type = 'uuid' AND is_nullable = 'NO'
       AND column_default LIKE '%gen_random_uuid()%')
       OR (column_name = 'user_id' AND data_type = 'uuid' AND is_nullable = 'NO')
       OR (column_name = 'endpoint' AND data_type = 'text' AND is_nullable = 'NO')
       OR (column_name = 'p256dh' AND data_type = 'text' AND is_nullable = 'NO')
       OR (column_name = 'auth' AND data_type = 'text' AND is_nullable = 'NO')
       OR (column_name = 'user_agent' AND data_type = 'text' AND is_nullable = 'YES'
         AND column_default IS NULL)
       OR (column_name = 'created_at' AND data_type = 'timestamp with time zone'
         AND is_nullable = 'NO' AND column_default LIKE '%now()%')
       OR (column_name = 'updated_at' AND data_type = 'timestamp with time zone'
         AND is_nullable = 'NO' AND column_default LIKE '%now()%'))),
  'push_subscriptions must expose the expected columns, types and defaults'
);

SELECT pg_temp.assert_true(
  EXISTS (
    SELECT 1
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'push_subscriptions'
      AND indexname = 'push_subscriptions_user_id_idx'
  ),
  'push_subscriptions_user_id_idx must exist'
);

SELECT pg_temp.assert_true(
  (SELECT count(*) = 2
   FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'profiles'
     AND data_type = 'boolean' AND is_nullable = 'NO'
     AND column_default = 'true'
     AND column_name IN ('notify_new_posts', 'notify_new_polls')),
  'profiles must expose notify_new_posts and notify_new_polls boolean NOT NULL DEFAULT true'
);

-- 1.2 Trigger and function metadata
SELECT pg_temp.assert_true(
  EXISTS (
    SELECT 1
    FROM pg_trigger t
    JOIN pg_proc p ON p.oid = t.tgfoid
    WHERE t.tgrelid = 'public.push_subscriptions'::regclass
      AND t.tgname = 'push_subscriptions_protect_fields'
      AND p.proname = 'protect_push_subscription_fields'
      AND t.tgtype = 19
      AND NOT t.tgisinternal
  ),
  'A BEFORE UPDATE row trigger must protect push_subscriptions fields'
);

SELECT pg_temp.assert_true(
  (SELECT NOT prosecdef AND proconfig @> ARRAY['search_path=public']
   FROM pg_proc WHERE oid = 'public.protect_push_subscription_fields()'::regprocedure),
  'protect_push_subscription_fields must run as SECURITY INVOKER with search_path=public'
);

-- 1.3 RLS enabled and policies
SELECT pg_temp.assert_true(
  (SELECT relrowsecurity AND NOT relforcerowsecurity
   FROM pg_class WHERE oid = 'public.push_subscriptions'::regclass),
  'push_subscriptions must keep RLS enabled without FORCE RLS'
);

SELECT pg_temp.assert_true(
  (SELECT count(*) = 4
   FROM pg_policies
   WHERE schemaname = 'public' AND tablename = 'push_subscriptions'
     AND roles::text[] = ARRAY['authenticated']::text[]
     AND cmd IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE')),
  'push_subscriptions must define 4 authenticated-only policies'
);

SELECT pg_temp.assert_true(
  NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'push_subscriptions'
      AND roles::text[] @> ARRAY['anon']::text[]
  ),
  'No policy may be granted to anon on push_subscriptions'
);

-- Setup profile fixtures
INSERT INTO auth.users (id, email)
SELECT id, id::text || '@push-test.invalid' FROM push_fixtures;

INSERT INTO public.profiles (id, username, display_name)
SELECT id, 'push_' || replace(id::text, '-', ''), 'Push ' || name
FROM push_fixtures WHERE name IN ('owner', 'other');

-- Existing profile defaults
SELECT pg_temp.assert_true(
  (SELECT notify_new_posts = true AND notify_new_polls = true
     AND display_name = 'Push owner'
   FROM public.profiles
   WHERE id = (SELECT id FROM push_fixtures WHERE name = 'owner')),
  'Profiles must default notify_new_posts and notify_new_polls to true'
);

-- Constraint checks: user_agent length (301 rejected 23514, 300 accepted)
SELECT pg_temp.expect_error(
  format(
    'INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent) VALUES (%L, %L, %L, %L, %L)',
    (SELECT id FROM push_fixtures WHERE name = 'owner'),
    'https://push.example/too-long-ua',
    'p256dh_key',
    'auth_key',
    repeat('a', 301)
  ),
  '23514'
);

-- Owner RLS: insert, select, update, delete
SELECT pg_temp.set_identity((SELECT id FROM push_fixtures WHERE name = 'owner'), 'authenticated');
SET LOCAL ROLE authenticated;

INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
VALUES (
  (SELECT id FROM push_fixtures WHERE name = 'owner'),
  'https://push.example/device-1',
  'p256dh_1',
  'auth_1',
  repeat('b', 300)
);

SELECT pg_temp.assert_true(
  (SELECT count(*) = 1 FROM public.push_subscriptions
   WHERE endpoint = 'https://push.example/device-1'),
  'Owner can read own subscription'
);

-- Duplicate endpoint rejected with 23505 (as postgres/service_role so RLS does not mask)
RESET ROLE;
SELECT pg_temp.set_identity(NULL, NULL);
SELECT pg_temp.expect_error(
  format(
    'INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth) VALUES (%L, %L, %L, %L)',
    (SELECT id FROM push_fixtures WHERE name = 'other'),
    'https://push.example/device-1',
    'p256dh_dup',
    'auth_dup'
  ),
  '23505'
);

-- Trigger immutability & updated_at advancement as authenticated owner
SELECT pg_temp.set_identity((SELECT id FROM push_fixtures WHERE name = 'owner'), 'authenticated');
SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_owner uuid := (SELECT id FROM push_fixtures WHERE name = 'owner');
  v_other uuid := (SELECT id FROM push_fixtures WHERE name = 'other');
  v_sub_id uuid;
  v_created_at timestamptz;
  v_updated_1 timestamptz;
  v_updated_2 timestamptz;
BEGIN
  SELECT id, created_at, updated_at
  INTO v_sub_id, v_created_at, v_updated_1
  FROM public.push_subscriptions
  WHERE endpoint = 'https://push.example/device-1';

  -- Changing user_id must fail with 42501
  PERFORM pg_temp.expect_error(
    format('UPDATE public.push_subscriptions SET user_id = %L WHERE id = %L', v_other, v_sub_id),
    '42501'
  );
  -- Changing id must fail with 42501
  PERFORM pg_temp.expect_error(
    format('UPDATE public.push_subscriptions SET id = %L WHERE id = %L', gen_random_uuid(), v_sub_id),
    '42501'
  );
  -- Changing created_at must fail with 42501
  PERFORM pg_temp.expect_error(
    format('UPDATE public.push_subscriptions SET created_at = %L WHERE id = %L', '2000-01-01 00:00:00+00', v_sub_id),
    '42501'
  );

  -- Data remains unchanged after rejected updates
  PERFORM pg_temp.assert_true(
    (SELECT user_id = v_owner AND id = v_sub_id AND created_at = v_created_at
     FROM public.push_subscriptions WHERE id = v_sub_id),
    'Rejected trigger updates must leave row unchanged'
  );

  -- Legitimate update ignores client updated_at and advances clock_timestamp()
  UPDATE public.push_subscriptions
  SET p256dh = 'p256dh_1_updated',
      updated_at = '1999-01-01 00:00:00+00'
  WHERE id = v_sub_id;

  SELECT updated_at INTO v_updated_2
  FROM public.push_subscriptions WHERE id = v_sub_id;

  PERFORM pg_temp.assert_true(
    v_updated_2 > v_updated_1 AND v_updated_2 > '2020-01-01 00:00:00+00'::timestamptz,
    'updated_at must be controlled by server clock_timestamp() and advance within transaction'
  );
END;
$$;

-- Trigger immutability even for service_role
RESET ROLE;
SELECT pg_temp.set_identity(NULL, 'service_role');
SET LOCAL ROLE service_role;

SELECT pg_temp.expect_error(
  format(
    'UPDATE public.push_subscriptions SET user_id = %L WHERE endpoint = %L',
    (SELECT id FROM push_fixtures WHERE name = 'other'),
    'https://push.example/device-1'
  ),
  '42501'
);

SELECT pg_temp.assert_true(
  (SELECT user_id = (SELECT id FROM push_fixtures WHERE name = 'owner')
   FROM public.push_subscriptions WHERE endpoint = 'https://push.example/device-1'),
  'service_role cannot reassign user_id via UPDATE'
);

-- Another authenticated member cannot see, update, delete, or insert for owner
RESET ROLE;
SELECT pg_temp.set_identity((SELECT id FROM push_fixtures WHERE name = 'other'), 'authenticated');
SET LOCAL ROLE authenticated;

SELECT pg_temp.assert_true(
  (SELECT count(*) = 0 FROM public.push_subscriptions),
  'Other member must not see owner subscriptions'
);

DO $$
DECLARE
  v_count integer;
BEGIN
  UPDATE public.push_subscriptions
  SET p256dh = 'hijacked'
  WHERE endpoint = 'https://push.example/device-1';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  PERFORM pg_temp.assert_true(v_count = 0, 'Other member cannot update owner subscription');

  DELETE FROM public.push_subscriptions
  WHERE endpoint = 'https://push.example/device-1';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  PERFORM pg_temp.assert_true(v_count = 0, 'Other member cannot delete owner subscription');
END;
$$;

SELECT pg_temp.expect_error(
  format(
    'INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth) VALUES (%L, %L, %L, %L)',
    (SELECT id FROM push_fixtures WHERE name = 'owner'),
    'https://push.example/forged',
    'p256dh_f',
    'auth_f'
  ),
  '42501'
);

-- Anon cannot read or write
RESET ROLE;
SELECT pg_temp.set_identity(NULL, 'anon');
SET LOCAL ROLE anon;

SELECT pg_temp.expect_error(
  'SELECT count(*) FROM public.push_subscriptions',
  '42501'
);
SELECT pg_temp.expect_error(
  format(
    'INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth) VALUES (%L, %L, %L, %L)',
    (SELECT id FROM push_fixtures WHERE name = 'owner'),
    'https://push.example/anon',
    'p256dh_a',
    'auth_a'
  ),
  '42501'
);

-- Owner can delete own subscription
RESET ROLE;
SELECT pg_temp.set_identity((SELECT id FROM push_fixtures WHERE name = 'owner'), 'authenticated');
SET LOCAL ROLE authenticated;

DELETE FROM public.push_subscriptions
WHERE endpoint = 'https://push.example/device-1';

SELECT pg_temp.assert_true(
  (SELECT count(*) = 0 FROM public.push_subscriptions
   WHERE endpoint = 'https://push.example/device-1'),
  'Owner can delete own subscription'
);

-- Cascade on profile deletion
INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth)
VALUES (
  (SELECT id FROM push_fixtures WHERE name = 'owner'),
  'https://push.example/cascade-test',
  'p256dh_c',
  'auth_c'
);

RESET ROLE;
SELECT pg_temp.set_identity(NULL, NULL);

DELETE FROM public.profiles
WHERE id = (SELECT id FROM push_fixtures WHERE name = 'owner');

SELECT pg_temp.assert_true(
  (SELECT count(*) = 0 FROM public.push_subscriptions
   WHERE endpoint = 'https://push.example/cascade-test'),
  'Deleting a profile must cascade delete its push_subscriptions'
);

ROLLBACK;
