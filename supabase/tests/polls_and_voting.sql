-- Run as postgres in the development project's SQL Editor, after migration.
-- Fixture users, polls, options and votes are rolled back; no credentials are used.
BEGIN;

CREATE TEMP TABLE poll_fixtures (
  name text PRIMARY KEY,
  id uuid NOT NULL DEFAULT gen_random_uuid()
);

INSERT INTO poll_fixtures (name)
VALUES ('admin'), ('author'), ('other');

GRANT SELECT ON poll_fixtures TO anon, authenticated, service_role;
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

CREATE FUNCTION pg_temp.expect_error_message(statement text, expected_state text, expected_message text)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  caught boolean := false;
  caught_message text := NULL;
BEGIN
  BEGIN
    EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE <> expected_state THEN
      RAISE;
    END IF;
    caught := true;
    caught_message := SQLERRM;
  END;

  IF NOT caught THEN
    RAISE EXCEPTION 'Expected SQLSTATE %, but statement succeeded: %',
      expected_state, statement;
  END IF;
  IF caught_message IS DISTINCT FROM expected_message THEN
    RAISE EXCEPTION 'Expected error message %, received: %',
      expected_message, caught_message;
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
  pg_temp.expect_error(text, text), pg_temp.expect_error_message(text, text, text),
  pg_temp.set_identity(uuid, text)
  TO anon, authenticated, service_role;

SELECT pg_temp.assert_true(current_user = 'postgres', 'Run tests as postgres');

-- Task 1.1: polls columns, defaults and constraints
SELECT pg_temp.assert_true(
  (SELECT count(*) = 9
   FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'polls'
     AND ((column_name = 'id' AND data_type = 'uuid' AND is_nullable = 'NO' AND column_default LIKE '%gen_random_uuid()%')
       OR (column_name = 'author_id' AND data_type = 'uuid' AND is_nullable = 'NO' AND column_default IS NULL)
       OR (column_name = 'question' AND data_type = 'text' AND is_nullable = 'NO' AND column_default IS NULL)
       OR (column_name = 'description' AND data_type = 'text' AND is_nullable = 'YES' AND column_default IS NULL)
       OR (column_name = 'allow_multiple' AND data_type = 'boolean' AND is_nullable = 'NO' AND column_default LIKE '%false%')
       OR (column_name = 'closes_at' AND data_type = 'timestamp with time zone' AND is_nullable = 'YES' AND column_default IS NULL)
       OR (column_name = 'closed_at' AND data_type = 'timestamp with time zone' AND is_nullable = 'YES' AND column_default IS NULL)
       OR (column_name = 'created_at' AND data_type = 'timestamp with time zone' AND is_nullable = 'NO' AND column_default LIKE '%now()%')
       OR (column_name = 'updated_at' AND data_type = 'timestamp with time zone' AND is_nullable = 'NO' AND column_default LIKE '%now()%'))),
  'Polls must expose the required columns with types, nullability and defaults'
);
SELECT pg_temp.assert_true(
  (SELECT count(*) = 2
   FROM pg_constraint
   WHERE conrelid = 'public.polls'::regclass AND contype = 'c'
     AND conname IN ('polls_question_length', 'polls_description_length')),
  'Polls must declare the named question and description checks'
);
SELECT pg_temp.assert_true(
  EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'polls'
      AND indexname = 'polls_created_at_idx'
      AND indexdef LIKE '%(created_at DESC, id DESC)%'
  ),
  'Polls cursor index must order by created_at and id descending'
);

-- Task 1.1: poll_options checks and unique constraints
SELECT pg_temp.assert_true(
  (SELECT count(*) = 2
   FROM pg_constraint
   WHERE conrelid = 'public.poll_options'::regclass AND contype = 'c'
     AND conname IN ('poll_options_label_length', 'poll_options_position_range')),
  'Poll options must declare the named label and position checks'
);
SELECT pg_temp.assert_true(
  (SELECT count(*) = 2
   FROM pg_constraint
   WHERE conrelid = 'public.poll_options'::regclass AND contype = 'u'
     AND conname IN ('poll_options_poll_position_unique', 'poll_options_id_poll_unique')),
  'Poll options must declare the position and identity unique constraints'
);

-- Task 1.1: poll_votes primary key, composite foreign key and helper index
SELECT pg_temp.assert_true(
  (SELECT count(*) = 1
   FROM pg_constraint
   WHERE conrelid = 'public.poll_votes'::regclass AND contype = 'p'
     AND conkey = ARRAY[
       (SELECT attnum::smallint FROM pg_attribute
        WHERE attrelid = 'public.poll_votes'::regclass AND attname = 'poll_id'),
       (SELECT attnum::smallint FROM pg_attribute
        WHERE attrelid = 'public.poll_votes'::regclass AND attname = 'option_id'),
       (SELECT attnum::smallint FROM pg_attribute
        WHERE attrelid = 'public.poll_votes'::regclass AND attname = 'user_id')
     ]),
  'Poll votes primary key must cover poll, option and user'
);
SELECT pg_temp.assert_true(
  (SELECT count(*) = 1
   FROM pg_constraint
   WHERE conrelid = 'public.poll_votes'::regclass AND contype = 'f'
     AND conname = 'poll_votes_option_poll_fkey'
     AND confrelid = 'public.poll_options'::regclass
     AND confdeltype = 'c'
     AND conkey = ARRAY[
       (SELECT attnum::smallint FROM pg_attribute
        WHERE attrelid = 'public.poll_votes'::regclass AND attname = 'option_id'),
       (SELECT attnum::smallint FROM pg_attribute
        WHERE attrelid = 'public.poll_votes'::regclass AND attname = 'poll_id')
     ]
     AND confkey = ARRAY[
       (SELECT attnum::smallint FROM pg_attribute
        WHERE attrelid = 'public.poll_options'::regclass AND attname = 'id'),
       (SELECT attnum::smallint FROM pg_attribute
        WHERE attrelid = 'public.poll_options'::regclass AND attname = 'poll_id')
     ]),
  'Poll votes must reference the option of the same poll with cascade'
);
SELECT pg_temp.assert_true(
  EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'poll_votes'
      AND indexname = 'poll_votes_user_id_idx'
  ),
  'Poll votes must index user_id for profile cascades'
);

-- Task 1.4: RLS enabled without FORCE on the three tables
SELECT pg_temp.assert_true(
  (SELECT bool_and(relrowsecurity AND NOT relforcerowsecurity)
   FROM pg_class
   WHERE oid IN ('public.polls'::regclass, 'public.poll_options'::regclass, 'public.poll_votes'::regclass)),
  'Polls, options and votes must enable RLS without FORCE'
);

-- Task 1.2: triggers and their functions
SELECT pg_temp.assert_true(
  EXISTS (
    SELECT 1
    FROM pg_trigger t
    JOIN pg_proc p ON p.oid = t.tgfoid
    WHERE t.tgrelid = 'public.polls'::regclass
      AND t.tgname = 'polls_protect_fields'
      AND p.proname = 'protect_poll_fields'
      AND t.tgtype = 23
      AND NOT t.tgisinternal
  ),
  'A BEFORE INSERT OR UPDATE row trigger must protect the poll fields'
);
SELECT pg_temp.assert_true(
  EXISTS (
    SELECT 1
    FROM pg_trigger t
    JOIN pg_proc p ON p.oid = t.tgfoid
    WHERE t.tgrelid = 'public.poll_votes'::regclass
      AND t.tgname = 'poll_votes_single_choice'
      AND p.proname = 'enforce_poll_single_choice'
      AND t.tgtype = 7
      AND NOT t.tgisinternal
  ),
  'A BEFORE INSERT row trigger must enforce the single choice'
);
SELECT pg_temp.assert_true(
  (SELECT bool_and(NOT prosecdef AND proconfig @> ARRAY['search_path=public'])
   FROM pg_proc
   WHERE oid IN (
     'public.protect_poll_fields()'::regprocedure,
     'public.enforce_poll_single_choice()'::regprocedure,
     'public.create_poll_with_options(text, text, boolean, timestamptz, text[])'::regprocedure,
     'public.set_poll_votes(uuid, uuid[])'::regprocedure
   )),
  'Poll trigger and RPC functions must run as invoker with the fixed search_path'
);
SELECT pg_temp.assert_true(
  (SELECT bool_and(has_function_privilege('authenticated', oid, 'EXECUTE'))
   FROM pg_proc
   WHERE oid IN (
     'public.create_poll_with_options(text, text, boolean, timestamptz, text[])'::regprocedure,
     'public.set_poll_votes(uuid, uuid[])'::regprocedure
   )),
  'Authenticated users must be able to execute the poll RPC functions'
);

-- Task 1.4: grants follow the read and write matrix
SELECT pg_temp.assert_true(
  has_table_privilege('authenticated', 'public.polls', 'SELECT')
    AND has_table_privilege('authenticated', 'public.polls', 'INSERT')
    AND has_table_privilege('authenticated', 'public.polls', 'UPDATE')
    AND has_table_privilege('authenticated', 'public.polls', 'DELETE')
    AND has_table_privilege('authenticated', 'public.poll_options', 'SELECT')
    AND has_table_privilege('authenticated', 'public.poll_options', 'INSERT')
    AND NOT has_table_privilege('authenticated', 'public.poll_options', 'UPDATE')
    AND NOT has_table_privilege('authenticated', 'public.poll_options', 'DELETE')
    AND has_table_privilege('authenticated', 'public.poll_votes', 'SELECT')
    AND has_table_privilege('authenticated', 'public.poll_votes', 'INSERT')
    AND has_table_privilege('authenticated', 'public.poll_votes', 'DELETE')
    AND NOT has_table_privilege('authenticated', 'public.poll_votes', 'UPDATE'),
  'Client privileges must match the read and write matrix'
);

-- Task 1.4: policies
SELECT pg_temp.assert_true(
  (SELECT count(*) = 9 FROM pg_policies
   WHERE schemaname = 'public'
     AND tablename IN ('polls', 'poll_options', 'poll_votes')),
  'Exactly the nine expected policies must exist on the poll tables'
);
SELECT pg_temp.assert_true(
  (SELECT count(*) = 4 FROM pg_policies
   WHERE schemaname = 'public' AND tablename = 'polls'
     AND policyname IN (
       'polls_select_authenticated', 'polls_insert_author',
       'polls_update_author_or_admin', 'polls_delete_author_or_admin'
     )),
  'Polls must declare the four expected policies'
);
SELECT pg_temp.assert_true(
  (SELECT count(*) = 2 FROM pg_policies
   WHERE schemaname = 'public' AND tablename = 'poll_options'
     AND policyname IN ('poll_options_select_authenticated', 'poll_options_insert_poll_author_or_admin')),
  'Poll options must declare only select and insert policies'
);
SELECT pg_temp.assert_true(
  NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'poll_options'
      AND cmd IN ('UPDATE', 'DELETE', 'ALL')
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'poll_votes'
      AND cmd IN ('UPDATE', 'ALL')
  ),
  'No permissive UPDATE/DELETE/ALL policies on options and votes'
);
SELECT pg_temp.assert_true(
  (SELECT count(*) = 3 FROM pg_policies
   WHERE schemaname = 'public' AND tablename = 'poll_votes'
     AND policyname IN (
       'poll_votes_select_authenticated', 'poll_votes_insert_own_open', 'poll_votes_delete_own_open'
     )),
  'Poll votes must declare the three expected policies'
);
SELECT pg_temp.assert_true(
  (SELECT bool_or(qual LIKE '%is_admin()%')
   FROM pg_policies
   WHERE schemaname = 'public' AND tablename = 'polls' AND cmd IN ('UPDATE', 'DELETE')),
  'Poll update and delete must admit admins'
);
SELECT pg_temp.assert_true(
  (SELECT bool_or(with_check LIKE '%closed_at%')
   FROM pg_policies
   WHERE schemaname = 'public' AND tablename = 'poll_votes' AND cmd = 'INSERT'),
  'Vote inserts must require an open poll'
);

-- Task 1.5: the view must be a security invoker view over posts and polls
SELECT pg_temp.assert_true(
  (SELECT reloptions @> ARRAY['security_invoker=true']
   FROM pg_class WHERE oid = 'public.feed_items'::regclass),
  'feed_items must run with the invoker privileges'
);
SELECT pg_temp.assert_true(
  has_table_privilege('authenticated', 'public.feed_items', 'SELECT')
    AND NOT has_table_privilege('anon', 'public.feed_items', 'SELECT'),
  'Only authenticated users may read feed_items'
);

-- Fixtures
INSERT INTO auth.users (id, email)
SELECT id, id::text || '@polls-test.invalid' FROM poll_fixtures;

INSERT INTO public.profiles (id, username, display_name, role)
SELECT id,
  CASE WHEN name = 'admin' THEN 'poll_admin_' ELSE 'poll_' END || replace(id::text, '-', ''),
  'Poll ' || name,
  CASE WHEN name = 'admin' THEN 'admin' ELSE 'user' END
FROM poll_fixtures;

-- The RPC functions resolve the caller from the JWT claims, as the author
SELECT pg_temp.set_identity(
  (SELECT id FROM poll_fixtures WHERE name = 'author'), 'authenticated'
);

DO $$
DECLARE
  v_author uuid := (SELECT id FROM poll_fixtures WHERE name = 'author');
  v_other uuid := (SELECT id FROM poll_fixtures WHERE name = 'other');
  v_poll uuid;
  v_first uuid;
  v_second uuid;
  v_multi uuid;
  v_multi_first uuid;
  v_multi_second uuid;
  v_expiring uuid;
BEGIN
  -- Task 1.1: column limits and foreign keys
  INSERT INTO public.polls (author_id, question, description)
  VALUES (v_author, 'Domanda del sondaggio?', 'Descrizione del sondaggio')
  RETURNING id INTO v_poll;

  PERFORM pg_temp.assert_true(
    (SELECT allow_multiple = false AND closed_at IS NULL AND closes_at IS NULL
        AND created_at IS NOT NULL AND updated_at = created_at
     FROM public.polls WHERE id = v_poll),
    'A new poll starts open, single choice, with server timestamps'
  );

  PERFORM pg_temp.expect_error(
    format('INSERT INTO public.polls (author_id, question) VALUES (%L, %L)',
      v_author, 'ab'),
    '23514'
  );
  PERFORM pg_temp.expect_error(
    format('INSERT INTO public.polls (author_id, question) VALUES (%L, %L)',
      v_author, repeat('x', 301)),
    '23514'
  );
  INSERT INTO public.polls (author_id, question)
  VALUES (v_author, repeat('x', 300));
  PERFORM pg_temp.expect_error(
    format('INSERT INTO public.polls (author_id, question, description) VALUES (%L, %L, %L)',
      v_author, 'Domanda valida?', repeat('x', 1001)),
    '23514'
  );
  INSERT INTO public.polls (author_id, question, description)
  VALUES (v_author, 'Domanda valida?', repeat('x', 1000));
  PERFORM pg_temp.expect_error(
    format('INSERT INTO public.polls (author_id, question) VALUES (%L, %L)',
      gen_random_uuid(), 'Autore assente?'),
    '23503'
  );

  -- Task 1.1: options limits, position uniqueness
  INSERT INTO public.poll_options (poll_id, label, position)
  VALUES (v_poll, 'Prima', 0)
  RETURNING id INTO v_first;
  INSERT INTO public.poll_options (poll_id, label, position)
  VALUES (v_poll, 'Seconda', 1)
  RETURNING id INTO v_second;

  PERFORM pg_temp.expect_error(
    format('INSERT INTO public.poll_options (poll_id, label, position) VALUES (%L, %L, 1)',
      v_poll, 'Duplicata'),
    '23505'
  );
  PERFORM pg_temp.expect_error(
    format('INSERT INTO public.poll_options (poll_id, label, position) VALUES (%L, %L, 0)',
      v_poll, '   '),
    '23514'
  );
  PERFORM pg_temp.expect_error(
    format('INSERT INTO public.poll_options (poll_id, label, position) VALUES (%L, %L, 0)',
      v_poll, repeat('x', 121)),
    '23514'
  );
  INSERT INTO public.poll_options (poll_id, label, position)
  VALUES (v_poll, repeat('x', 120), 2);
  PERFORM pg_temp.expect_error(
    format('INSERT INTO public.poll_options (poll_id, label, position) VALUES (%L, %L, 10)',
      v_poll, 'Fuori intervallo'),
    '23514'
  );

  -- Task 1.3: RPC create_poll_with_options
  v_multi := public.create_poll_with_options(
    '  Sondaggio multiplo?  ', '  ', true, NULL, ARRAY['  A  ', 'B', 'C']
  );
  PERFORM pg_temp.assert_true(
    (SELECT author_id = v_author AND allow_multiple = true
        AND question = 'Sondaggio multiplo?' AND description IS NULL
        AND closed_at IS NULL AND closes_at IS NULL
     FROM public.polls WHERE id = v_multi),
    'The RPC creates the poll for the caller with trimmed inputs'
  );
  PERFORM pg_temp.assert_true(
    (SELECT count(*) = 3
       AND bool_and(position IN (0, 1, 2))
       AND bool_or(label = 'A' AND position = 0)
     FROM public.poll_options WHERE poll_id = v_multi),
    'The RPC stores the options with positions 0..n-1 and trimmed labels'
  );
  SELECT id INTO v_multi_first FROM public.poll_options
  WHERE poll_id = v_multi AND position = 0;
  SELECT id INTO v_multi_second FROM public.poll_options
  WHERE poll_id = v_multi AND position = 1;

  PERFORM pg_temp.expect_error_message(
    format('SELECT public.create_poll_with_options(%L, NULL, false, NULL, %L::text[])',
      v_author, ARRAY['A']),
    'P0001', 'poll_invalid_options'
  );
  PERFORM pg_temp.expect_error_message(
    format('SELECT public.create_poll_with_options(%L, NULL, false, NULL, %L::text[])',
      v_author, array_fill('x'::text, ARRAY[11])),
    'P0001', 'poll_invalid_options'
  );
  PERFORM pg_temp.expect_error_message(
    format('SELECT public.create_poll_with_options(%L, NULL, false, NULL, %L::text[])',
      v_author, ARRAY['A', '   ']),
    'P0001', 'poll_invalid_options'
  );
  PERFORM pg_temp.expect_error_message(
    format('SELECT public.create_poll_with_options(%L, NULL, false, NULL, %L::text[])',
      v_author, ARRAY['A', 'A']),
    'P0001', 'poll_invalid_options'
  );
  PERFORM pg_temp.expect_error_message(
    format('SELECT public.create_poll_with_options(%L, NULL, false, %L, %L::text[])',
      v_author, '2000-01-01 UTC', ARRAY['A', 'B']),
    'P0001', 'poll_invalid_closes_at'
  );

  v_expiring := public.create_poll_with_options(
    'Sondaggio a scadenza?', NULL, false, now() + interval '1 hour', ARRAY['Prima', 'Seconda']
  );
  PERFORM pg_temp.assert_true(
    (SELECT closes_at IS NOT NULL FROM public.polls WHERE id = v_expiring),
    'The RPC accepts a future deadline'
  );

  -- Task 1.3: RPC set_poll_votes on the multi choice poll
  PERFORM pg_temp.assert_true(
    public.set_poll_votes(v_multi, ARRAY[v_multi_first, v_multi_second]) = 2,
    'The RPC records both votes of a multi choice ballot'
  );
  PERFORM pg_temp.assert_true(
    public.set_poll_votes(v_multi, ARRAY[v_multi_first, v_multi_first]) = 1,
    'The RPC deduplicates the ballot options'
  );
  PERFORM pg_temp.assert_true(
    (SELECT count(*) = 1 FROM public.poll_votes
     WHERE poll_id = v_multi AND user_id = v_author),
    'Only the deduplicated ballot persists'
  );
  PERFORM pg_temp.assert_true(
    public.set_poll_votes(v_multi, ARRAY[v_multi_first, v_multi_second]) = 2,
    'The RPC replaces the previous ballot atomically'
  );
  PERFORM pg_temp.expect_error_message(
    format(
      'SELECT public.set_poll_votes(%L, ARRAY[%L, (SELECT id FROM public.poll_options WHERE poll_id = %L AND position = 0)])',
      v_multi, v_first, v_poll
    ),
    'P0001', 'poll_option_invalid'
  );
  PERFORM pg_temp.assert_true(
    (SELECT count(*) = 2 FROM public.poll_votes
     WHERE poll_id = v_multi AND user_id = v_author),
    'A rejected ballot with a foreign option leaves the votes unchanged'
  );

  -- Task 1.3: single choice ballot rules
  PERFORM pg_temp.expect_error_message(
    format(
      'SELECT public.set_poll_votes(%L, ARRAY[(SELECT id FROM public.poll_options WHERE poll_id = %L AND position = 0), (SELECT id FROM public.poll_options WHERE poll_id = %L AND position = 1)])',
      v_poll, v_poll, v_poll
    ),
    'P0001', 'poll_ballot_invalid'
  );
  PERFORM pg_temp.assert_true(
    public.set_poll_votes(
      v_poll,
      ARRAY[(SELECT id FROM public.poll_options WHERE poll_id = v_poll AND position = 1)]
    ) = 1,
    'The RPC records a single choice vote'
  );
  PERFORM pg_temp.assert_true(
    (SELECT count(*) = 1 FROM public.poll_votes
     WHERE poll_id = v_poll AND user_id = v_author
       AND option_id = v_second),
    'The single choice ballot points at the chosen option'
  );
  PERFORM pg_temp.expect_error_message(
    'SELECT public.set_poll_votes(''00000000-0000-4000-8000-0000000000a1'', NULL)',
    'P0001', 'poll_ballot_invalid'
  );
  PERFORM pg_temp.assert_true(
    public.set_poll_votes(v_poll, ARRAY[]::uuid[]) = 0,
    'An empty ballot withdraws the vote'
  );
  PERFORM pg_temp.assert_true(
    (SELECT count(*) = 0 FROM public.poll_votes
     WHERE poll_id = v_poll AND user_id = v_author),
    'The withdrawn ballot removes the votes'
  );

  -- Task 1.2: single choice trigger and primary key on direct inserts
  INSERT INTO public.poll_votes (poll_id, option_id, user_id)
  VALUES (v_poll, v_first, v_author);
  PERFORM pg_temp.expect_error(
    format(
      'INSERT INTO public.poll_votes (poll_id, option_id, user_id) VALUES (%L, %L, %L)',
      v_poll, v_second, v_author
    ),
    '23514'
  );
  PERFORM pg_temp.assert_true(
    (SELECT count(*) = 1 FROM public.poll_votes
     WHERE poll_id = v_poll AND user_id = v_author),
    'A rejected second vote leaves the first one in place'
  );
  PERFORM pg_temp.expect_error(
    format(
      'INSERT INTO public.poll_votes (poll_id, option_id, user_id) VALUES (%L, %L, %L)',
      v_poll, v_first, v_author
    ),
    '23505'
  );

  -- Task 1.1: a vote must reference an option of the same poll
  PERFORM pg_temp.expect_error(
    format(
      'INSERT INTO public.poll_votes (poll_id, option_id, user_id) VALUES (%L, %L, %L)',
      v_multi, v_first, v_author
    ),
    '23503'
  );

  -- A member may add options to the own poll
  INSERT INTO public.poll_options (poll_id, label, position)
  VALUES (v_multi, 'Opzione aggiunta', 3);
  PERFORM pg_temp.assert_true(
    (SELECT count(*) = 4 FROM public.poll_options WHERE poll_id = v_multi),
    'The poll author can add options to the own poll'
  );
END;
$$;

RESET ROLE;

-- Task 1.2: the author cannot backdate or mutate protected fields
SET LOCAL ROLE authenticated;
SELECT pg_temp.set_identity(
  (SELECT id FROM poll_fixtures WHERE name = 'author'), 'authenticated'
);

INSERT INTO public.polls (author_id, question, created_at)
VALUES (
  (SELECT id FROM poll_fixtures WHERE name = 'author'),
  'Sondaggio retrodatato?', '2000-01-01 UTC'
);
SELECT pg_temp.assert_true(
  (SELECT created_at > '2020-01-01 UTC'::timestamptz
   FROM public.polls WHERE question = 'Sondaggio retrodatato?'),
  'Clients cannot backdate polls at insert time'
);

DO $$
DECLARE
  v_author uuid := (SELECT id FROM poll_fixtures WHERE name = 'author');
  v_other uuid := (SELECT id FROM poll_fixtures WHERE name = 'other');
  v_poll uuid := (
    SELECT id FROM public.polls WHERE question = 'Domanda del sondaggio?'
  );
  v_updated_before timestamptz;
BEGIN
  SELECT updated_at INTO v_updated_before FROM public.polls WHERE id = v_poll;

  UPDATE public.polls
  SET question = 'Domanda aggiornata?', updated_at = '2000-01-01 UTC'
  WHERE id = v_poll;
  PERFORM pg_temp.assert_true(
    (SELECT question = 'Domanda aggiornata?' AND updated_at > v_updated_before
     FROM public.polls WHERE id = v_poll),
    'Updates refresh updated_at independently of client values'
  );

  PERFORM pg_temp.expect_error(
    format('UPDATE public.polls SET author_id = %L WHERE id = %L', v_other, v_poll),
    '42501'
  );
  PERFORM pg_temp.expect_error(
    format('UPDATE public.polls SET allow_multiple = true WHERE id = %L', v_poll),
    '42501'
  );
  PERFORM pg_temp.expect_error(
    format('UPDATE public.polls SET id = %L WHERE id = %L', gen_random_uuid(), v_poll),
    '42501'
  );
  PERFORM pg_temp.expect_error(
    format('UPDATE public.polls SET created_at = %L WHERE id = %L', '2000-01-01 UTC', v_poll),
    '42501'
  );
  PERFORM pg_temp.assert_true(
    (SELECT author_id = v_author AND allow_multiple = false
        AND created_at > '2020-01-01 UTC'::timestamptz
     FROM public.polls WHERE id = v_poll),
    'A rejected protected change leaves the whole row unchanged'
  );

  -- Task 1.4: forged inserts are rejected by the insert policy
  PERFORM pg_temp.expect_error(
    format('INSERT INTO public.polls (author_id, question) VALUES (%L, %L)',
      v_other, 'Autore falsificato?'),
    '42501'
  );
  INSERT INTO public.polls (author_id, question)
  VALUES (v_author, 'Sondaggio dell''autore?');

  -- Task 1.4: the author deletes the own poll, cascade removes the options
  DECLARE
    v_disposable uuid;
  BEGIN
    SELECT public.create_poll_with_options(
      'Sondaggio temporaneo?', NULL, false, NULL, ARRAY['Uno', 'Due']
    ) INTO v_disposable;
    DELETE FROM public.polls WHERE id = v_disposable;
    PERFORM pg_temp.assert_true(
      (SELECT count(*) = 0 FROM public.poll_options WHERE poll_id = v_disposable),
      'Deleting the own poll cascades to the options'
    );
  END;
END;
$$;

RESET ROLE;

-- Close the multi choice poll and expire the deadline as the trusted maintainer
UPDATE public.polls SET closed_at = now()
WHERE id = (SELECT id FROM public.polls WHERE question = 'Sondaggio multiplo?');
UPDATE public.polls SET closes_at = now() - interval '1 hour'
WHERE id = (SELECT id FROM public.polls WHERE question = 'Sondaggio a scadenza?');

SET LOCAL ROLE authenticated;

SELECT pg_temp.set_identity(
  (SELECT id FROM poll_fixtures WHERE name = 'author'), 'authenticated'
);

DO $$
DECLARE
  v_author uuid := (SELECT id FROM poll_fixtures WHERE name = 'author');
  v_multi uuid := (
    SELECT id FROM public.polls WHERE question = 'Sondaggio multiplo?'
  );
  v_expiring uuid := (
    SELECT id FROM public.polls WHERE question = 'Sondaggio a scadenza?'
  );
  v_multi_first uuid := (
    SELECT id FROM public.poll_options
    WHERE poll_id = (SELECT id FROM public.polls WHERE question = 'Sondaggio multiplo?')
      AND position = 0
  );
  v_multi_second uuid := (
    SELECT id FROM public.poll_options
    WHERE poll_id = (SELECT id FROM public.polls WHERE question = 'Sondaggio multiplo?')
      AND position = 1
  );
BEGIN
  -- Task 1.4: closed and expired polls reject votes and withdrawals
  PERFORM pg_temp.expect_error_message(
    format('SELECT public.set_poll_votes(%L, ARRAY[%L::uuid])', v_multi, v_multi_first),
    'P0001', 'poll_closed'
  );
  PERFORM pg_temp.assert_true(
    (SELECT count(*) = 2 FROM public.poll_votes WHERE poll_id = v_multi),
    'A rejected vote on a closed poll leaves all votes unchanged'
  );
  PERFORM pg_temp.expect_error(
    format(
      'INSERT INTO public.poll_votes (poll_id, option_id, user_id) VALUES (%L, %L, %L)',
      v_multi, v_multi_second, v_author
    ),
    '42501'
  );
  DELETE FROM public.poll_votes
  WHERE poll_id = v_multi AND user_id = v_author;
  PERFORM pg_temp.assert_true(
    (SELECT count(*) = 2 FROM public.poll_votes WHERE poll_id = v_multi),
    'Withdrawing on a closed poll is not permitted'
  );

  PERFORM pg_temp.expect_error_message(
    format('SELECT public.set_poll_votes(%L, ARRAY[%L::uuid])', v_expiring, v_multi_first),
    'P0001', 'poll_closed'
  );
  PERFORM pg_temp.expect_error(
    format(
      'INSERT INTO public.poll_votes (poll_id, option_id, user_id) VALUES (%L, %L, %L)',
      v_expiring, v_multi_first, v_author
    ),
    '42501'
  );

  -- The client without a session cannot use the RPC functions
  PERFORM pg_temp.set_identity(NULL, 'authenticated');
  PERFORM pg_temp.expect_error(
    format('SELECT public.create_poll_with_options(%L, NULL, false, NULL, %L::text[])',
      v_author, ARRAY['A', 'B']),
    '42501'
  );
  PERFORM pg_temp.expect_error(
    format('SELECT public.set_poll_votes(%L, %L::uuid[])', v_multi, ARRAY[]::uuid[]),
    '42501'
  );
END;
$$;

SELECT pg_temp.set_identity(
  (SELECT id FROM poll_fixtures WHERE name = 'other'), 'authenticated'
);

DO $$
DECLARE
  v_author uuid := (SELECT id FROM poll_fixtures WHERE name = 'author');
  v_other uuid := (SELECT id FROM poll_fixtures WHERE name = 'other');
  v_poll uuid := (
    SELECT id FROM public.polls WHERE question = 'Domanda aggiornata?'
  );
  v_first uuid := (
    SELECT id FROM public.poll_options
    WHERE poll_id = (SELECT id FROM public.polls WHERE question = 'Domanda aggiornata?')
      AND position = 0
  );
BEGIN
  -- Task 1.4: members read everything but can change only their own polls
  PERFORM pg_temp.assert_true(
    (SELECT count(*) >= 6 FROM public.polls),
    'Authenticated members can read all polls'
  );
  UPDATE public.polls SET question = 'Domanda intrusa?'
  WHERE id = v_poll;
  PERFORM pg_temp.assert_true(
    (SELECT question = 'Domanda aggiornata?' FROM public.polls WHERE id = v_poll),
    'Another member cannot update a poll'
  );
  DELETE FROM public.polls WHERE id = v_poll;
  PERFORM pg_temp.assert_true(
    (SELECT count(*) = 1 FROM public.polls WHERE id = v_poll),
    'Another member cannot delete a poll'
  );

  -- Task 1.4: options of another member poll cannot be added or changed
  PERFORM pg_temp.expect_error(
    format(
      'INSERT INTO public.poll_options (poll_id, label, position) VALUES (%L, %L, 4)',
      v_poll, 'Opzione intrusa'
    ),
    '42501'
  );

  -- Task 1.4: forged votes are rejected, own votes on open polls are allowed
  PERFORM pg_temp.expect_error(
    format(
      'INSERT INTO public.poll_votes (poll_id, option_id, user_id) VALUES (%L, %L, %L)',
      v_poll, v_first, v_author
    ),
    '42501'
  );
  INSERT INTO public.poll_votes (poll_id, option_id, user_id)
  VALUES (v_poll, v_first, v_other);
  PERFORM pg_temp.assert_true(
    (SELECT count(*) = 2 FROM public.poll_votes WHERE poll_id = v_poll),
    'A member votes the own ballot on an open poll of another member'
  );

  -- Task 1.4: a member cannot remove the votes of another member
  DELETE FROM public.poll_votes WHERE user_id = v_author;
  PERFORM pg_temp.assert_true(
    (SELECT count(*) = 1 FROM public.poll_votes
     WHERE poll_id = v_poll AND user_id = v_author),
    'Votes of other members are not deletable'
  );
END;
$$;

RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.set_identity(
  (SELECT id FROM poll_fixtures WHERE name = 'admin'), 'authenticated'
);
SELECT pg_temp.assert_true(public.is_admin(), 'Admin helper evaluates for the admin fixture');

DO $$
DECLARE
  v_multi uuid := (
    SELECT id FROM public.polls WHERE question = 'Sondaggio multiplo?'
  );
BEGIN
  -- Task 1.4: the admin maintains the poll of another member
  UPDATE public.polls SET question = 'Domanda amministrata?'
  WHERE id = v_multi;
  PERFORM pg_temp.assert_true(
    (SELECT question = 'Domanda amministrata?' FROM public.polls WHERE id = v_multi),
    'An admin can update the poll of another member'
  );

  -- Task 1.4: options cannot be updated or deleted directly, admins may insert
  PERFORM pg_temp.expect_error(
    'UPDATE public.poll_options SET label = ''Manomessa''',
    '42501'
  );
  PERFORM pg_temp.expect_error(
    'DELETE FROM public.poll_options',
    '42501'
  );
  INSERT INTO public.poll_options (poll_id, label, position)
  VALUES (v_multi, 'Opzione amministratore', 4);
  PERFORM pg_temp.assert_true(
    (SELECT count(*) = 5 FROM public.poll_options WHERE poll_id = v_multi),
    'An admin can add an option to the poll of another member'
  );

  -- Task 1.4: admin deletion cascades to options and votes
  DELETE FROM public.polls WHERE id = v_multi;
  PERFORM pg_temp.assert_true(
    (SELECT count(*) = 0 FROM public.poll_options WHERE poll_id = v_multi),
    'Admin deletion cascades to the options'
  );
  PERFORM pg_temp.assert_true(
    (SELECT count(*) = 0 FROM public.poll_votes WHERE poll_id = v_multi),
    'Admin deletion cascades to the votes'
  );
END;
$$;

RESET ROLE;

-- Task 1.5: the mixed feed view exposes posts and polls with invoker RLS
SET LOCAL ROLE authenticated;
SELECT pg_temp.set_identity(
  (SELECT id FROM poll_fixtures WHERE name = 'author'), 'authenticated'
);
INSERT INTO public.posts (author_id, content)
VALUES (
  (SELECT id FROM poll_fixtures WHERE name = 'author'),
  'Post per feed_items'
);

DO $$
DECLARE
  v_author uuid := (SELECT id FROM poll_fixtures WHERE name = 'author');
  v_other uuid := (SELECT id FROM poll_fixtures WHERE name = 'other');
  v_post uuid;
  v_fixture_polls uuid[];
  v_expected integer;
BEGIN
  SELECT id INTO v_post FROM public.posts WHERE content = 'Post per feed_items';
  SELECT count(*) INTO v_expected FROM public.polls
  WHERE author_id IN (v_author, v_other);
  SELECT array_agg(id) INTO v_fixture_polls FROM public.polls
  WHERE author_id IN (v_author, v_other);

  PERFORM pg_temp.assert_true(
    (SELECT count(*) = v_expected + 1 FROM public.feed_items
     WHERE item_id = ANY(v_fixture_polls) OR item_id = v_post),
    'feed_items exposes one row for each fixture poll and post'
  );
  PERFORM pg_temp.assert_true(
    (SELECT count(*) = v_expected FROM public.feed_items
     WHERE item_id = ANY(v_fixture_polls) AND item_type = 'poll'),
    'feed_items marks poll rows with the poll type'
  );
  PERFORM pg_temp.assert_true(
    (SELECT item_type = 'post' AND author_id = v_author
     FROM public.feed_items WHERE item_id = v_post),
    'feed_items marks post rows with the post type and their author'
  );
END;
$$;

RESET ROLE;
SET LOCAL ROLE anon;
SELECT pg_temp.set_identity(NULL, 'anon');
SELECT pg_temp.expect_error('SELECT * FROM public.feed_items', '42501');
SELECT pg_temp.expect_error('SELECT * FROM public.polls', '42501');
SELECT pg_temp.expect_error('SELECT * FROM public.poll_options', '42501');
SELECT pg_temp.expect_error('SELECT * FROM public.poll_votes', '42501');
SELECT pg_temp.expect_error(
  format('INSERT INTO public.polls (author_id, question) VALUES (%L, %L)',
    (SELECT id FROM poll_fixtures WHERE name = 'author'), 'Anonimo?'),
  '42501'
);
RESET ROLE;

-- Task 1.1: deleting a profile cascades to polls and votes
SELECT pg_temp.set_identity(NULL, NULL);
DELETE FROM auth.users
WHERE id = (SELECT id FROM poll_fixtures WHERE name = 'author');
SELECT pg_temp.assert_true(
  (SELECT count(*) = 0 FROM public.polls
   WHERE author_id = (SELECT id FROM poll_fixtures WHERE name = 'author')),
  'Deleting an Auth user cascades through profiles to polls'
);
SELECT pg_temp.assert_true(
  (SELECT count(*) = 0 FROM public.poll_votes
   WHERE user_id = (SELECT id FROM poll_fixtures WHERE name = 'author')),
  'Deleting an Auth user cascades through profiles to votes'
);

SELECT 'polls-and-voting: SQL tests passed; all fixtures will be rolled back' AS result;

ROLLBACK;
