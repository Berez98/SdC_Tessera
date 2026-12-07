-- Run as postgres in the development project's SQL Editor, after migration.
-- Fixture users, polls, options, events and votes are rolled back; no credentials are used.
BEGIN;

CREATE TEMP TABLE cal_fixtures (
  name text PRIMARY KEY,
  id uuid NOT NULL DEFAULT gen_random_uuid()
);

INSERT INTO cal_fixtures (name)
VALUES ('admin'), ('member'), ('other');

GRANT SELECT ON cal_fixtures TO anon, authenticated, service_role;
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

-- 1. Schema & RLS checks
SELECT pg_temp.assert_true(
  (SELECT bool_and(relrowsecurity AND NOT relforcerowsecurity)
   FROM pg_class
   WHERE oid IN ('public.calendar_events'::regclass, 'public.calendar_event_voters'::regclass)),
  'calendar_events and calendar_event_voters must enable RLS without FORCE'
);

SELECT pg_temp.assert_true(
  NOT has_function_privilege('authenticated', 'public.finalize_event_poll(uuid)'::regprocedure, 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.resolve_event_poll_tie(uuid, uuid, uuid)'::regprocedure, 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.create_event_poll_with_options(text, text, text, boolean, timestamptz, date[], time[])'::regprocedure, 'EXECUTE'),
  'Only create_event_poll_with_options may be called directly by authenticated users'
);

-- Seed fixture users
INSERT INTO auth.users (id, email)
SELECT id, 'cal-' || name || '-' || id::text || '@example.invalid'
FROM cal_fixtures;

INSERT INTO public.profiles (id, username, display_name, role)
SELECT id, 'cal_' || name || '_' || left(replace(id::text, '-', ''), 8), initcap(name),
       CASE WHEN name = 'admin' THEN 'admin' ELSE 'user' END
FROM cal_fixtures;

-- 2. Admin vs Member permissions & immutability on calendar_events
DO $$
DECLARE
  v_admin uuid := (SELECT id FROM cal_fixtures WHERE name = 'admin');
  v_member uuid := (SELECT id FROM cal_fixtures WHERE name = 'member');
  v_other uuid := (SELECT id FROM cal_fixtures WHERE name = 'other');
  v_event_id uuid := '00000000-0000-4000-8000-00000000e001';
  v_single_poll uuid;
  v_opt0 uuid;
  v_opt1 uuid;
  v_tie_poll uuid;
  v_tie_opt0 uuid;
  v_tie_opt1 uuid;
  v_zero_poll uuid;
  v_resolved_event uuid;
  v_res record;
BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.set_identity(v_member, 'authenticated');

  PERFORM pg_temp.expect_error(
    format(
      $q$INSERT INTO public.calendar_events (title, event_date, color, created_by) VALUES ('Festa non autorizzata', '2026-12-20', 'blue', %L)$q$,
      v_member
    ),
    '42501'
  );

  PERFORM pg_temp.set_identity(v_admin, 'authenticated');

  INSERT INTO public.calendar_events (id, title, description, event_date, event_time, color, created_by, created_at, updated_at)
  VALUES (
    v_event_id,
    'Cena sociale',
    'Ritrovo di fine anno',
    '2026-12-20',
    '20:30',
    'rose',
    v_admin,
    '2000-01-01T00:00:00Z',
    '2000-01-01T00:00:00Z'
  );

  PERFORM pg_temp.assert_true(
    (SELECT created_at > '2025-01-01T00:00:00Z' AND updated_at = created_at
     FROM public.calendar_events WHERE id = v_event_id),
    'calendar_events server timestamps must ignore client values'
  );

  PERFORM pg_temp.expect_error(
    format($q$UPDATE public.calendar_events SET title = 'X' WHERE id = %L$q$, v_event_id),
    '23514'
  );

  PERFORM pg_temp.expect_error(
    format($q$UPDATE public.calendar_events SET color = 'neon' WHERE id = %L$q$, v_event_id),
    '23514'
  );

  PERFORM pg_temp.expect_error(
    format($q$UPDATE public.calendar_events SET created_by = %L WHERE id = %L$q$, v_member, v_event_id),
    '42501'
  );

  -- 3. Event poll creation by plain member + duplicate/past validation
  PERFORM pg_temp.set_identity(v_member, 'authenticated');

  PERFORM pg_temp.expect_error(
    $q$SELECT public.create_event_poll_with_options('Gita', NULL, 'emerald', true, now() + interval '2 hours', ARRAY['2020-01-01'::date, (now() AT TIME ZONE 'Europe/Rome')::date + 1], NULL)$q$,
    'P0001'
  );

  PERFORM pg_temp.expect_error(
    $q$SELECT public.create_event_poll_with_options('Gita', NULL, 'emerald', true, now() + interval '2 hours', ARRAY[(now() AT TIME ZONE 'Europe/Rome')::date + 1, (now() AT TIME ZONE 'Europe/Rome')::date + 1], ARRAY['10:00'::time, '10:00'::time])$q$,
    'P0001'
  );

  v_single_poll := public.create_event_poll_with_options(
    'Assemblea di dicembre',
    'Scegliamo la data migliore',
    'emerald',
    true,
    now() + interval '2 hours',
    ARRAY[(now() AT TIME ZONE 'Europe/Rome')::date + 5, (now() AT TIME ZONE 'Europe/Rome')::date + 6],
    ARRAY['18:30'::time, NULL::time]
  );

  PERFORM pg_temp.expect_error(
    format($q$UPDATE public.polls SET resolution_status = 'resolved' WHERE id = %L$q$, v_single_poll),
    '42501'
  );

  SELECT id INTO v_opt0 FROM public.poll_options WHERE poll_id = v_single_poll AND position = 0;
  SELECT id INTO v_opt1 FROM public.poll_options WHERE poll_id = v_single_poll AND position = 1;

  PERFORM public.set_poll_votes(v_single_poll, ARRAY[v_opt0]);
  PERFORM pg_temp.set_identity(v_other, 'authenticated');
  PERFORM public.set_poll_votes(v_single_poll, ARRAY[v_opt0]);

  PERFORM pg_temp.set_identity(v_member, 'authenticated');
  UPDATE public.polls SET closed_at = now() WHERE id = v_single_poll;

  RESET ROLE;
  PERFORM pg_temp.set_identity(NULL, NULL);

  SELECT * INTO v_res FROM public.finalize_event_poll(v_single_poll);
  PERFORM pg_temp.assert_true(
    v_res.outcome = 'resolved' AND v_res.event_id IS NOT NULL AND v_res.should_notify_tie = false,
    'Single winner event poll must finalize as resolved'
  );
  PERFORM pg_temp.assert_true(
    (SELECT resolution_status = 'resolved' AND tie_notified_at IS NULL
     FROM public.polls WHERE id = v_single_poll),
    'Single winner event poll must transition to resolved'
  );
  PERFORM pg_temp.assert_true(
    (SELECT count(*) = 1 AND bool_and(title = 'Assemblea di dicembre' AND color = 'emerald' AND event_time = '18:30:00'::time)
     FROM public.calendar_events WHERE source_poll_id = v_single_poll),
    'Single winner must create one calendar event with poll metadata'
  );
  PERFORM pg_temp.assert_true(
    (SELECT count(*) = 2
     FROM public.calendar_event_voters cev
     JOIN public.calendar_events ce ON ce.id = cev.event_id
     WHERE ce.source_poll_id = v_single_poll),
    'calendar_event_voters must snapshot the two voters of the winning option'
  );

  SELECT * INTO v_res FROM public.finalize_event_poll(v_single_poll);
  PERFORM pg_temp.assert_true(
    v_res.outcome = 'noop',
    'Second finalization call must return noop'
  );

  -- 4. Tie scenario + tie_notified_at idempotency + admin resolution
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.set_identity(v_member, 'authenticated');

  v_tie_poll := public.create_event_poll_with_options(
    'Cena di gruppo',
    NULL,
    'amber',
    true,
    now() + interval '2 hours',
    ARRAY[(now() AT TIME ZONE 'Europe/Rome')::date + 10, (now() AT TIME ZONE 'Europe/Rome')::date + 11],
    ARRAY[NULL::time, '21:00'::time]
  );

  SELECT id INTO v_tie_opt0 FROM public.poll_options WHERE poll_id = v_tie_poll AND position = 0;
  SELECT id INTO v_tie_opt1 FROM public.poll_options WHERE poll_id = v_tie_poll AND position = 1;

  PERFORM public.set_poll_votes(v_tie_poll, ARRAY[v_tie_opt0]);
  PERFORM pg_temp.set_identity(v_other, 'authenticated');
  PERFORM public.set_poll_votes(v_tie_poll, ARRAY[v_tie_opt1]);

  RESET ROLE;
  UPDATE public.polls SET closes_at = now() - interval '1 minute' WHERE id = v_tie_poll;

  SELECT * INTO v_res FROM public.finalize_event_poll(v_tie_poll);
  PERFORM pg_temp.assert_true(
    v_res.outcome = 'tie_pending' AND v_res.should_notify_tie = true,
    'Tie event poll must enter tie_pending and flag notification once'
  );
  SELECT * INTO v_res FROM public.finalize_event_poll(v_tie_poll);
  PERFORM pg_temp.assert_true(
    v_res.outcome = 'noop' AND v_res.should_notify_tie = false,
    'Subsequent finalization of tie_pending must not re-notify'
  );

  PERFORM pg_temp.expect_error(
    format($q$SELECT public.resolve_event_poll_tie(%L, %L, %L)$q$, v_tie_poll, v_tie_opt1, v_member),
    '42501'
  );

  v_resolved_event := public.resolve_event_poll_tie(v_tie_poll, v_tie_opt1, v_admin);
  PERFORM pg_temp.assert_true(
    (SELECT resolution_status = 'resolved' FROM public.polls WHERE id = v_tie_poll)
    AND (SELECT count(*) = 1 FROM public.calendar_event_voters WHERE event_id = v_resolved_event AND user_id = v_other),
    'Admin tie resolution must mark poll resolved and snapshot chosen option voters'
  );

  -- 5. Zero votes scenario
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.set_identity(v_member, 'authenticated');

  v_zero_poll := public.create_event_poll_with_options(
    'Riunione deserta',
    NULL,
    'slate',
    true,
    now() + interval '2 hours',
    ARRAY[(now() AT TIME ZONE 'Europe/Rome')::date + 15, (now() AT TIME ZONE 'Europe/Rome')::date + 16],
    NULL
  );

  RESET ROLE;
  UPDATE public.polls SET closes_at = now() - interval '1 minute' WHERE id = v_zero_poll;

  SELECT * INTO v_res FROM public.finalize_event_poll(v_zero_poll);
  PERFORM pg_temp.assert_true(
    v_res.outcome = 'no_votes' AND v_res.event_id IS NULL AND v_res.should_notify_tie = false,
    'Zero votes poll must end as no_votes with no event'
  );
END;
$$;

ROLLBACK;
