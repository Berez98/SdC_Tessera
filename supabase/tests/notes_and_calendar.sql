BEGIN;

CREATE TEMP TABLE notes_fixtures (
  name text PRIMARY KEY,
  id uuid NOT NULL DEFAULT gen_random_uuid()
);

INSERT INTO notes_fixtures (name)
VALUES ('admin'), ('member'), ('other');

GRANT SELECT ON notes_fixtures TO anon, authenticated, service_role;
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
  (SELECT relrowsecurity AND NOT relforcerowsecurity
   FROM pg_class
   WHERE oid = 'public.notes'::regclass),
  'public.notes must enable RLS without FORCE'
);

SELECT pg_temp.assert_true(
  EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'notify_new_notes'
  )
  AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'calendar_events' AND column_name = 'location'
  ),
  'profiles.notify_new_notes and calendar_events.location must exist'
);

-- Seed fixture users
INSERT INTO auth.users (id, email)
SELECT id, 'notes-' || name || '-' || id::text || '@example.invalid'
FROM notes_fixtures;

INSERT INTO public.profiles (id, username, display_name, role)
SELECT id, 'notes_' || name || '_' || left(replace(id::text, '-', ''), 8),
       CASE name WHEN 'admin' THEN 'Admin Giulia' WHEN 'member' THEN 'Marco Rossi' ELSE 'Lucia Verdi' END,
       CASE WHEN name = 'admin' THEN 'admin' ELSE 'user' END
FROM notes_fixtures;

DO $$
DECLARE
  v_admin uuid := (SELECT id FROM notes_fixtures WHERE name = 'admin');
  v_member uuid := (SELECT id FROM notes_fixtures WHERE name = 'member');
  v_other uuid := (SELECT id FROM notes_fixtures WHERE name = 'other');
  v_event_id uuid;
  v_note1 uuid;
  v_note2 uuid;
  v_note3 uuid;
  v_merged_keep uuid;
  v_merged_delete uuid;
BEGIN
  -- Anonymous denied
  SET LOCAL ROLE anon;
  PERFORM pg_temp.set_identity(NULL, NULL);
  PERFORM pg_temp.expect_error('SELECT count(*) FROM public.notes', '42501');

  -- Member can create event with location and modify own event
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.set_identity(v_member, 'authenticated');

  INSERT INTO public.calendar_events (title, location, event_date, color, created_by)
  VALUES ('Assemblea di quartiere', 'Sala civica', '2026-12-20', 'emerald', v_member)
  RETURNING id INTO v_event_id;

  -- Other member cannot update or delete member's event
  PERFORM pg_temp.set_identity(v_other, 'authenticated');
  UPDATE public.calendar_events SET title = 'Manomesso' WHERE id = v_event_id;
  PERFORM pg_temp.assert_true(
    (SELECT title = 'Assemblea di quartiere' FROM public.calendar_events WHERE id = v_event_id),
    'Other member cannot update another user event'
  );

  -- Member inserts note linked to event
  PERFORM pg_temp.set_identity(v_member, 'authenticated');

  -- Cannot spoof merged_from_authors on insert as non-admin
  PERFORM pg_temp.expect_error(
    format(
      $q$INSERT INTO public.notes (author_id, title, content, merged_from_authors) VALUES (%L, 'Appunto falso', 'Contenuto', ARRAY['Qualcuno'])$q$,
      v_member
    ),
    '42501'
  );

  -- Constraints check
  PERFORM pg_temp.expect_error(
    format($q$INSERT INTO public.notes (author_id, title, content) VALUES (%L, 'A', 'Contenuto valido')$q$, v_member),
    '23514'
  );
  PERFORM pg_temp.expect_error(
    format($q$INSERT INTO public.notes (author_id, title, content, tags) VALUES (%L, 'Titolo valido', 'Contenuto valido', ARRAY['1','2','3','4','5','6'])$q$, v_member),
    '23514'
  );

  INSERT INTO public.notes (author_id, event_id, title, content, tags, created_at, updated_at)
  VALUES (
    v_member,
    v_event_id,
    'Verbale prima parte',
    'Discussione sulla manutenzione dei giardini pubblici e sicurezza stradale.',
    ARRAY['verbale', 'quartiere'],
    '2000-01-01T00:00:00Z',
    '2000-01-01T00:00:00Z'
  )
  RETURNING id INTO v_note1;

  PERFORM pg_temp.assert_true(
    (SELECT created_at > '2025-01-01T00:00:00Z' AND updated_at = created_at FROM public.notes WHERE id = v_note1),
    'Server must enforce created_at and updated_at on notes'
  );

  -- Italian FTS match
  PERFORM pg_temp.assert_true(
    (SELECT count(*) = 1 FROM public.notes WHERE id = v_note1 AND search_vector @@ websearch_to_tsquery('italian', 'manutenzione giardini')),
    'Italian full-text search_vector must match note content'
  );

  -- Author immutability
  PERFORM pg_temp.expect_error(
    format($q$UPDATE public.notes SET author_id = %L WHERE id = %L$q$, v_other, v_note1),
    '42501'
  );

  -- Other member creates second note
  PERFORM pg_temp.set_identity(v_other, 'authenticated');
  INSERT INTO public.notes (author_id, event_id, title, content, tags)
  VALUES (v_other, v_event_id, 'Appunti operativi', 'Proposte per il bilancio partecipativo.', ARRAY['bilancio'])
  RETURNING id INTO v_note2;

  -- Other member cannot update note1
  UPDATE public.notes SET title = 'Violazione' WHERE id = v_note1;
  PERFORM pg_temp.assert_true(
    (SELECT title = 'Verbale prima parte' FROM public.notes WHERE id = v_note1),
    'Non-author non-admin cannot update note'
  );

  -- Non-admin cannot call merge_notes_as_admin
  PERFORM pg_temp.expect_error(
    format($q$SELECT public.merge_notes_as_admin(ARRAY[%L, %L]::uuid[], 'Merge non autorizzato', 'Testo', %L, ARRAY[]::text[], false)$q$, v_note1, v_note2, v_event_id),
    '42501'
  );

  -- Admin merge requires >= 2 distinct notes
  PERFORM pg_temp.set_identity(v_admin, 'authenticated');
  PERFORM pg_temp.expect_error(
    format($q$SELECT public.merge_notes_as_admin(ARRAY[%L, %L]::uuid[], 'Solo una nota', 'Testo', %L, ARRAY[]::text[], false)$q$, v_note1, v_note1, v_event_id),
    'P0001'
  );

  -- Admin merge with p_delete_sources = false preserves sources
  v_merged_keep := public.merge_notes_as_admin(
    ARRAY[v_note1, v_note2],
    'Verbale unificato',
    '## Appunti di Marco Rossi\n\nTesto unito',
    v_event_id,
    ARRAY['verbale', 'quartiere', 'bilancio'],
    false
  );

  PERFORM pg_temp.assert_true(
    (SELECT merged_from_authors = ARRAY['Lucia Verdi', 'Marco Rossi'] AND author_id = v_admin
     FROM public.notes WHERE id = v_merged_keep),
    'Merged note must store sorted distinct original author display names'
  );
  PERFORM pg_temp.assert_true(
    (SELECT count(*) = 2 FROM public.notes WHERE id IN (v_note1, v_note2)),
    'Source notes must remain when p_delete_sources is false'
  );

  -- Deleting linked event sets event_id = NULL without deleting notes
  DELETE FROM public.calendar_events WHERE id = v_event_id;
  PERFORM pg_temp.assert_true(
    (SELECT event_id IS NULL FROM public.notes WHERE id = v_merged_keep),
    'Deleting calendar event must set notes.event_id to NULL'
  );

  -- Admin merge with p_delete_sources = true deletes sources atomically & preserves genealogy
  PERFORM pg_temp.set_identity(v_other, 'authenticated');
  INSERT INTO public.notes (author_id, title, content)
  VALUES (v_other, 'Nota aggiuntiva', 'Dettaglio extra')
  RETURNING id INTO v_note3;

  PERFORM pg_temp.set_identity(v_admin, 'authenticated');
  v_merged_delete := public.merge_notes_as_admin(
    ARRAY[v_merged_keep, v_note3],
    'Verbale finale completo',
    'Contenuto finale consolidato',
    NULL,
    ARRAY['finale'],
    true
  );

  PERFORM pg_temp.assert_true(
    (SELECT count(*) = 0 FROM public.notes WHERE id IN (v_merged_keep, v_note3)),
    'Source notes must be deleted atomically when p_delete_sources is true'
  );
  PERFORM pg_temp.assert_true(
    (SELECT 'Marco Rossi' = ANY(merged_from_authors) AND 'Admin Giulia' = ANY(merged_from_authors) AND 'Lucia Verdi' = ANY(merged_from_authors)
     FROM public.notes WHERE id = v_merged_delete),
    'Multi-level merge must preserve prior merged_from_authors'
  );
END;
$$;

ROLLBACK;
