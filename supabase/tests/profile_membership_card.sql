BEGIN;

CREATE TEMP TABLE card_fixtures (
  name text PRIMARY KEY,
  id uuid NOT NULL DEFAULT gen_random_uuid()
);

INSERT INTO card_fixtures (name)
VALUES ('admin'), ('user'), ('other'), ('spare');

GRANT SELECT ON card_fixtures TO anon, authenticated, service_role;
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
  (SELECT count(*) = 3
   FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'profiles'
     AND ((column_name = 'first_name' AND data_type = 'text' AND is_nullable = 'YES'
       AND column_default IS NULL)
       OR (column_name = 'last_name' AND data_type = 'text' AND is_nullable = 'YES'
         AND column_default IS NULL)
       OR (column_name = 'qr_content' AND data_type = 'text' AND is_nullable = 'YES'
         AND column_default IS NULL))),
  'Profiles must expose first_name, last_name and qr_content as nullable text without defaults'
);
SELECT pg_temp.assert_true(
  (SELECT count(*) = 6
   FROM pg_constraint
   WHERE conrelid = 'public.profiles'::regclass AND contype = 'c'
     AND conname IN (
       'profiles_bio_length', 'profiles_theme_color_valid', 'profiles_avatar_path_relative',
       'profiles_first_name_valid', 'profiles_last_name_valid', 'profiles_qr_content_valid'
     )),
  'Profiles must declare the named checks including the card ones'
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
  'A BEFORE UPDATE row trigger must still protect the profile fields'
);
SELECT pg_temp.assert_true(
  (SELECT NOT prosecdef AND proconfig @> ARRAY['search_path=public']
   FROM pg_proc WHERE oid = 'public.protect_profile_fields()'::regprocedure),
  'The profile trigger function must run as invoker with the fixed search_path'
);

INSERT INTO auth.users (id, email)
SELECT id, id::text || '@membership-card-test.invalid' FROM card_fixtures;

INSERT INTO public.profiles (id, username, display_name, role)
SELECT id, 'card_admin_' || replace(id::text, '-', ''), 'Card Admin', 'admin'
FROM card_fixtures WHERE name = 'admin';

INSERT INTO public.profiles (id, username, display_name)
SELECT id, 'card_' || replace(id::text, '-', ''), 'Card ' || name
FROM card_fixtures WHERE name IN ('user', 'other');

SELECT pg_temp.assert_true(
  (SELECT first_name IS NULL AND last_name IS NULL AND qr_content IS NULL
   FROM public.profiles
   WHERE id = (SELECT id FROM card_fixtures WHERE name = 'user')),
  'Profiles created without the new columns receive null first name, last name and QR content'
);

DO $$
DECLARE
  user_id uuid := (SELECT id FROM card_fixtures WHERE name = 'user');
BEGIN
  UPDATE public.profiles
  SET first_name = repeat('a', 60), last_name = repeat('b', 60)
  WHERE id = user_id;
  PERFORM pg_temp.assert_true(
    (SELECT char_length(first_name) = 60 AND char_length(last_name) = 60
     FROM public.profiles WHERE id = user_id),
    'A 60-character first and last name are accepted'
  );
  PERFORM pg_temp.expect_error(
    format('UPDATE public.profiles SET first_name = %L WHERE id = %L', repeat('a', 61), user_id),
    '23514'
  );
  PERFORM pg_temp.expect_error(
    format('UPDATE public.profiles SET last_name = %L WHERE id = %L', repeat('b', 61), user_id),
    '23514'
  );
  PERFORM pg_temp.expect_error(
    format('UPDATE public.profiles SET first_name = %L WHERE id = %L', '   ', user_id),
    '23514'
  );
  UPDATE public.profiles SET first_name = NULL, last_name = NULL WHERE id = user_id;

  UPDATE public.profiles SET qr_content = repeat('x', 200) WHERE id = user_id;
  PERFORM pg_temp.assert_true(
    (SELECT char_length(qr_content) = 200 FROM public.profiles WHERE id = user_id),
    'A 200-character QR content is accepted'
  );
  PERFORM pg_temp.expect_error(
    format('UPDATE public.profiles SET qr_content = %L WHERE id = %L', repeat('x', 201), user_id),
    '23514'
  );
  UPDATE public.profiles SET qr_content = 'riga1' || chr(10) || 'riga2' WHERE id = user_id;
  PERFORM pg_temp.assert_true(
    (SELECT qr_content = 'riga1' || chr(10) || 'riga2' FROM public.profiles WHERE id = user_id),
    'A multiline QR content with LF is accepted'
  );
  PERFORM pg_temp.expect_error(
    format(
      'UPDATE public.profiles SET qr_content = %L WHERE id = %L',
      'colonna' || chr(9) || 'tab', user_id
    ),
    '23514'
  );
  PERFORM pg_temp.expect_error(
    format(
      'UPDATE public.profiles SET qr_content = %L WHERE id = %L',
      'riga1' || chr(13) || 'riga2', user_id
    ),
    '23514'
  );
  PERFORM pg_temp.expect_error(
    format(
      'UPDATE public.profiles SET qr_content = %L WHERE id = %L',
      'fine' || chr(127), user_id
    ),
    '23514'
  );
  PERFORM pg_temp.expect_error(
    format('UPDATE public.profiles SET qr_content = %L WHERE id = %L', chr(10), user_id),
    '23514'
  );
  PERFORM pg_temp.expect_error(
    format(
      'UPDATE public.profiles SET qr_content = %L WHERE id = %L',
      chr(10) || 'riga1', user_id
    ),
    '23514'
  );
  PERFORM pg_temp.expect_error(
    format('UPDATE public.profiles SET qr_content = %L WHERE id = %L', '', user_id),
    '23514'
  );
  PERFORM pg_temp.expect_error(
    format('UPDATE public.profiles SET qr_content = %L WHERE id = %L', '   ', user_id),
    '23514'
  );
  UPDATE public.profiles SET qr_content = NULL WHERE id = user_id;
END;
$$;

SET LOCAL ROLE authenticated;
SELECT pg_temp.set_identity(
  (SELECT id FROM card_fixtures WHERE name = 'user'), 'authenticated'
);
SELECT pg_temp.expect_error(
  format(
    'UPDATE public.profiles SET display_name = ''Must not persist'', qr_content = %L
     WHERE id = (SELECT id FROM card_fixtures WHERE name = ''user'')',
    'member-attempt'
  ),
  '42501'
);
SELECT pg_temp.assert_true(
  (SELECT display_name = 'Card user' AND qr_content IS NULL
   FROM public.profiles
   WHERE id = (SELECT id FROM card_fixtures WHERE name = 'user')),
  'A QR content change by a member rejects the whole UPDATE'
);
UPDATE public.profiles
SET display_name = 'Own update',
    first_name = 'Mario',
    last_name = 'Rossi',
    bio = 'Bio del membro',
    theme_color = 'indigo',
    updated_at = '2000-01-01 00:00:00+00'
WHERE id = (SELECT id FROM card_fixtures WHERE name = 'user');
SELECT pg_temp.assert_true(
  (SELECT display_name = 'Own update' AND first_name = 'Mario' AND last_name = 'Rossi'
     AND qr_content IS NULL AND updated_at > '2020-01-01 00:00:00+00'
   FROM public.profiles
   WHERE id = (SELECT id FROM card_fixtures WHERE name = 'user')),
  'The owner updates names and other fields while the QR content stays unchanged'
);
UPDATE public.profiles SET first_name = NULL, last_name = NULL
WHERE id = (SELECT id FROM card_fixtures WHERE name = 'user');
SELECT pg_temp.assert_true(
  (SELECT first_name IS NULL AND last_name IS NULL
   FROM public.profiles
   WHERE id = (SELECT id FROM card_fixtures WHERE name = 'user')),
  'The owner can clear first and last name'
);
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.set_identity(
  (SELECT id FROM card_fixtures WHERE name = 'admin'), 'authenticated'
);
SELECT pg_temp.assert_true(public.is_admin(), 'Admin helper evaluates for the admin fixture');
UPDATE public.profiles
SET first_name = 'Anna', last_name = 'Bianchi', qr_content = 'tessera-2026-0001'
WHERE id = (SELECT id FROM card_fixtures WHERE name = 'other');
SELECT pg_temp.assert_true(
  (SELECT first_name = 'Anna' AND last_name = 'Bianchi' AND qr_content = 'tessera-2026-0001'
   FROM public.profiles
   WHERE id = (SELECT id FROM card_fixtures WHERE name = 'other')),
  'An admin can set the names and the QR content of another profile'
);
UPDATE public.profiles SET qr_content = 'tessera-2026-0002'
WHERE id = (SELECT id FROM card_fixtures WHERE name = 'other');
SELECT pg_temp.assert_true(
  (SELECT qr_content = 'tessera-2026-0002'
   FROM public.profiles
   WHERE id = (SELECT id FROM card_fixtures WHERE name = 'other')),
  'An admin can replace the QR content of another profile'
);
UPDATE public.profiles SET qr_content = NULL
WHERE id = (SELECT id FROM card_fixtures WHERE name = 'other');
SELECT pg_temp.assert_true(
  (SELECT qr_content IS NULL
   FROM public.profiles
   WHERE id = (SELECT id FROM card_fixtures WHERE name = 'other')),
  'An admin can remove the QR content of another profile'
);
UPDATE public.profiles SET qr_content = 'own-card'
WHERE id = (SELECT id FROM card_fixtures WHERE name = 'admin');
SELECT pg_temp.assert_true(
  (SELECT qr_content = 'own-card'
   FROM public.profiles
   WHERE id = (SELECT id FROM card_fixtures WHERE name = 'admin')),
  'An admin can set the QR content of the own profile'
);
RESET ROLE;

SELECT pg_temp.set_identity(NULL, NULL);
UPDATE public.profiles SET qr_content = 'trusted-card', first_name = 'Trusted'
WHERE id = (SELECT id FROM card_fixtures WHERE name = 'other');
SELECT pg_temp.assert_true(
  (SELECT qr_content = 'trusted-card' AND first_name = 'Trusted'
   FROM public.profiles
   WHERE id = (SELECT id FROM card_fixtures WHERE name = 'other')),
  'The SQL Editor can maintain the card fields'
);

SET LOCAL ROLE service_role;
SELECT pg_temp.set_identity(NULL, 'service_role');
UPDATE public.profiles SET qr_content = 'service-card', first_name = NULL
WHERE id = (SELECT id FROM card_fixtures WHERE name = 'other');
SELECT pg_temp.assert_true(
  (SELECT qr_content = 'service-card' AND first_name IS NULL
   FROM public.profiles
   WHERE id = (SELECT id FROM card_fixtures WHERE name = 'other')),
  'The trusted service role can maintain the card fields'
);
RESET ROLE;

SELECT 'profile-membership-card: SQL tests passed; all fixtures will be rolled back' AS result;

ROLLBACK;
