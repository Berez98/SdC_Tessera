BEGIN;

-- 1. Tabella eventi del calendario
CREATE TABLE public.calendar_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL
    CONSTRAINT calendar_events_title_length CHECK (char_length(btrim(title)) BETWEEN 2 AND 300),
  description text
    CONSTRAINT calendar_events_description_length CHECK (
      description IS NULL OR char_length(description) <= 2000
    ),
  event_date date NOT NULL,
  event_time time
    CONSTRAINT calendar_events_event_time_range CHECK (
      event_time IS NULL OR event_time < '24:00:00'::time
    ),
  color text NOT NULL DEFAULT 'blue'
    CONSTRAINT calendar_events_color_check CHECK (
      color IN ('blue', 'emerald', 'rose', 'amber', 'violet', 'cyan', 'orange', 'slate')
    ),
  created_by uuid NOT NULL
    REFERENCES public.profiles (id) ON DELETE CASCADE,
  source_poll_id uuid UNIQUE
    REFERENCES public.polls (id) ON DELETE SET NULL,
  source_option_id uuid
    REFERENCES public.poll_options (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX calendar_events_date_idx
  ON public.calendar_events (event_date ASC, event_time ASC NULLS LAST, created_at ASC, id ASC);

CREATE FUNCTION public.protect_calendar_event_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := clock_timestamp();
    NEW.updated_at := NEW.created_at;
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR NEW.created_by IS DISTINCT FROM OLD.created_by
    OR (
      NEW.source_poll_id IS DISTINCT FROM OLD.source_poll_id
      AND NOT (
        NEW.source_poll_id IS NULL
        AND NOT EXISTS (SELECT 1 FROM public.polls p WHERE p.id = OLD.source_poll_id)
      )
    )
    OR (
      NEW.source_option_id IS DISTINCT FROM OLD.source_option_id
      AND NOT (
        NEW.source_option_id IS NULL
        AND NOT EXISTS (SELECT 1 FROM public.poll_options o WHERE o.id = OLD.source_option_id)
      )
    )
  THEN
    RAISE EXCEPTION 'Calendar event identity, creation time, author and poll source are immutable'
      USING ERRCODE = '42501';
  END IF;

  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_calendar_event_fields() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.protect_calendar_event_fields()
  TO authenticated, service_role;

CREATE TRIGGER calendar_events_protect_fields
BEFORE INSERT OR UPDATE ON public.calendar_events
FOR EACH ROW EXECUTE FUNCTION public.protect_calendar_event_fields();

ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.calendar_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.calendar_events TO authenticated;
GRANT ALL ON TABLE public.calendar_events TO service_role;

CREATE POLICY calendar_events_select_authenticated
ON public.calendar_events FOR SELECT TO authenticated
USING (true);

CREATE POLICY calendar_events_insert_admin
ON public.calendar_events FOR INSERT TO authenticated
WITH CHECK ((SELECT public.is_admin()));

CREATE POLICY calendar_events_update_admin
ON public.calendar_events FOR UPDATE TO authenticated
USING ((SELECT public.is_admin()))
WITH CHECK ((SELECT public.is_admin()));

CREATE POLICY calendar_events_delete_admin
ON public.calendar_events FOR DELETE TO authenticated
USING ((SELECT public.is_admin()));

-- 2. Snapshot dei votanti associati agli eventi nati da sondaggio
CREATE TABLE public.calendar_event_voters (
  event_id uuid NOT NULL
    REFERENCES public.calendar_events (id) ON DELETE CASCADE,
  user_id uuid NOT NULL
    REFERENCES public.profiles (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, user_id)
);

CREATE INDEX calendar_event_voters_user_id_idx
  ON public.calendar_event_voters (user_id);

ALTER TABLE public.calendar_event_voters ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.calendar_event_voters FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.calendar_event_voters TO authenticated;
GRANT ALL ON TABLE public.calendar_event_voters TO service_role;

CREATE POLICY calendar_event_voters_select_authenticated
ON public.calendar_event_voters FOR SELECT TO authenticated
USING (true);

-- 3. Estensione di public.polls per sondaggi evento e stato di risoluzione
ALTER TABLE public.polls
  ADD COLUMN poll_type text NOT NULL DEFAULT 'standard'
    CONSTRAINT polls_type_check CHECK (poll_type IN ('standard', 'event')),
  ADD COLUMN event_color text
    CONSTRAINT polls_event_color_check CHECK (
      event_color IS NULL
      OR event_color IN ('blue', 'emerald', 'rose', 'amber', 'violet', 'cyan', 'orange', 'slate')
    ),
  ADD COLUMN resolution_status text NOT NULL DEFAULT 'none'
    CONSTRAINT polls_resolution_status_check CHECK (
      resolution_status IN ('none', 'pending', 'resolved', 'tie_pending', 'no_votes')
    ),
  ADD COLUMN tie_notified_at timestamptz,
  ADD CONSTRAINT polls_event_fields_check CHECK (
    (
      poll_type = 'standard'
      AND event_color IS NULL
      AND resolution_status = 'none'
      AND tie_notified_at IS NULL
    )
    OR (
      poll_type = 'event'
      AND event_color IS NOT NULL
      AND closes_at IS NOT NULL
      AND resolution_status IN ('pending', 'resolved', 'tie_pending', 'no_votes')
    )
  );

CREATE INDEX polls_pending_event_due_idx
  ON public.polls (closes_at)
  WHERE poll_type = 'event' AND resolution_status = 'pending';

CREATE OR REPLACE FUNCTION public.protect_poll_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_is_internal boolean :=
    current_user IN ('service_role', 'postgres', 'supabase_admin')
    OR COALESCE(current_setting('app.internal_poll_resolution', true), '') = 'on';
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := clock_timestamp();
    NEW.updated_at := NEW.created_at;
    IF NOT v_is_internal THEN
      IF NEW.poll_type = 'event' THEN
        NEW.resolution_status := 'pending';
        NEW.tie_notified_at := NULL;
      ELSE
        NEW.resolution_status := 'none';
        NEW.tie_notified_at := NULL;
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR NEW.author_id IS DISTINCT FROM OLD.author_id
    OR NEW.allow_multiple IS DISTINCT FROM OLD.allow_multiple
    OR NEW.poll_type IS DISTINCT FROM OLD.poll_type
  THEN
    RAISE EXCEPTION 'Poll identity, creation time, author, multiple choice and type are immutable'
      USING ERRCODE = '42501';
  END IF;

  IF NOT v_is_internal THEN
    IF OLD.poll_type = 'event'
      AND OLD.resolution_status = 'resolved'
      AND (NEW.closes_at IS DISTINCT FROM OLD.closes_at OR NEW.closed_at IS DISTINCT FROM OLD.closed_at)
    THEN
      RAISE EXCEPTION 'Resolved event poll schedule cannot be changed'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.resolution_status IS DISTINCT FROM OLD.resolution_status
      OR NEW.tie_notified_at IS DISTINCT FROM OLD.tie_notified_at
    THEN
      IF OLD.poll_type = 'event'
        AND OLD.resolution_status IN ('tie_pending', 'no_votes')
        AND NEW.resolution_status = 'pending'
        AND NEW.tie_notified_at IS NULL
        AND NEW.closed_at IS NULL
        AND NEW.closes_at IS NOT NULL
        AND NEW.closes_at > clock_timestamp()
      THEN
        NULL;
      ELSE
        RAISE EXCEPTION 'Poll resolution status is managed by the server'
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;

-- 4. Estensione di public.poll_options per date e orari facoltativi
ALTER TABLE public.poll_options
  ADD COLUMN event_date date,
  ADD COLUMN event_time time,
  ADD CONSTRAINT poll_options_event_time_range CHECK (
    event_time IS NULL OR event_time < '24:00:00'::time
  ),
  ADD CONSTRAINT poll_options_event_time_requires_date CHECK (
    event_time IS NULL OR event_date IS NOT NULL
  );

CREATE UNIQUE INDEX poll_options_event_slot_unique
  ON public.poll_options (
    poll_id,
    event_date,
    COALESCE((EXTRACT(HOUR FROM event_time)::integer * 60 + EXTRACT(MINUTE FROM event_time)::integer), -1)
  )
  WHERE event_date IS NOT NULL;

CREATE FUNCTION public.validate_poll_option_event_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_poll_type text;
BEGIN
  SELECT poll_type INTO v_poll_type
  FROM public.polls
  WHERE id = NEW.poll_id;

  IF v_poll_type = 'event' AND NEW.event_date IS NULL THEN
    RAISE EXCEPTION 'Event poll options require an event_date'
      USING ERRCODE = '23514';
  END IF;

  IF v_poll_type = 'standard' AND (NEW.event_date IS NOT NULL OR NEW.event_time IS NOT NULL) THEN
    RAISE EXCEPTION 'Standard poll options cannot specify event_date or event_time'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_poll_option_event_fields() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validate_poll_option_event_fields()
  TO authenticated, service_role;

CREATE TRIGGER poll_options_validate_event_fields
BEFORE INSERT ON public.poll_options
FOR EACH ROW EXECUTE FUNCTION public.validate_poll_option_event_fields();

-- 5. RPC atomica di creazione sondaggio evento (aperta ai membri autenticati)
CREATE FUNCTION public.create_event_poll_with_options(
  p_question text,
  p_description text,
  p_event_color text,
  p_allow_multiple boolean,
  p_closes_at timestamptz,
  p_dates date[],
  p_times time[] DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_poll_id uuid;
  v_today_rome date := (now() AT TIME ZONE 'Europe/Rome')::date;
  v_count integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required'
      USING ERRCODE = '42501';
  END IF;

  IF p_event_color IS NULL
    OR p_event_color NOT IN ('blue', 'emerald', 'rose', 'amber', 'violet', 'cyan', 'orange', 'slate')
  THEN
    RAISE EXCEPTION 'poll_invalid_event_color'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_closes_at IS NULL OR p_closes_at <= now() THEN
    RAISE EXCEPTION 'poll_invalid_closes_at'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_dates IS NULL OR cardinality(p_dates) < 2 OR cardinality(p_dates) > 10 THEN
    RAISE EXCEPTION 'poll_invalid_options'
      USING ERRCODE = 'P0001';
  END IF;

  v_count := cardinality(p_dates);
  IF p_times IS NOT NULL AND cardinality(p_times) <> v_count THEN
    RAISE EXCEPTION 'poll_invalid_options'
      USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(p_dates) AS d(val)
    WHERE d.val IS NULL OR d.val < v_today_rome
  ) THEN
    RAISE EXCEPTION 'poll_invalid_event_date'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_times IS NOT NULL AND EXISTS (
    SELECT 1
    FROM unnest(p_times) AS t(val)
    WHERE t.val IS NOT NULL AND t.val >= '24:00:00'::time
  ) THEN
    RAISE EXCEPTION 'poll_invalid_options'
      USING ERRCODE = 'P0001';
  END IF;

  IF (
    SELECT count(DISTINCT (
      d.val,
      COALESCE(
        CASE WHEN p_times IS NULL THEN NULL
             ELSE EXTRACT(HOUR FROM p_times[d.ord])::integer * 60 + EXTRACT(MINUTE FROM p_times[d.ord])::integer
        END,
        -1
      )
    ))
    FROM unnest(p_dates) WITH ORDINALITY AS d(val, ord)
  ) <> v_count THEN
    RAISE EXCEPTION 'poll_duplicate_event_option'
      USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.polls (
    author_id,
    question,
    description,
    allow_multiple,
    closes_at,
    poll_type,
    event_color,
    resolution_status
  )
  VALUES (
    v_uid,
    btrim(p_question),
    NULLIF(btrim(COALESCE(p_description, '')), ''),
    COALESCE(p_allow_multiple, true),
    p_closes_at,
    'event',
    p_event_color,
    'pending'
  )
  RETURNING id INTO v_poll_id;

  INSERT INTO public.poll_options (poll_id, label, position, event_date, event_time)
  SELECT
    v_poll_id,
    to_char(d.val, 'DD/MM/YYYY') || COALESCE(' · ' || to_char(CASE WHEN p_times IS NULL THEN NULL ELSE p_times[d.ord] END, 'HH24:MI'), ''),
    d.ord - 1,
    d.val,
    CASE WHEN p_times IS NULL THEN NULL ELSE p_times[d.ord] END
  FROM unnest(p_dates) WITH ORDINALITY AS d(val, ord);

  RETURN v_poll_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_event_poll_with_options(text, text, text, boolean, timestamptz, date[], time[])
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_event_poll_with_options(text, text, text, boolean, timestamptz, date[], time[])
  TO authenticated, service_role;

-- 6. Finalizzazione atomica e idempotente di un sondaggio evento
CREATE FUNCTION public.finalize_event_poll(p_poll_id uuid)
RETURNS TABLE(outcome text, event_id uuid, should_notify_tie boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_poll public.polls%ROWTYPE;
  v_max_votes bigint := 0;
  v_top_count integer := 0;
  v_winner_id uuid;
  v_winner_date date;
  v_winner_time time;
  v_event_id uuid;
  v_should_notify boolean := false;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('event_poll:' || p_poll_id::text));

  SELECT * INTO v_poll
  FROM public.polls
  WHERE id = p_poll_id
  FOR UPDATE;

  IF NOT FOUND
    OR v_poll.poll_type <> 'event'
    OR v_poll.resolution_status <> 'pending'
    OR (v_poll.closed_at IS NULL AND v_poll.closes_at > clock_timestamp())
  THEN
    RETURN QUERY SELECT 'noop'::text, NULL::uuid, false;
    RETURN;
  END IF;

  PERFORM set_config('app.internal_poll_resolution', 'on', true);

  WITH option_counts AS (
    SELECT
      o.id,
      o.event_date,
      o.event_time,
      count(v.user_id)::bigint AS votes
    FROM public.poll_options o
    LEFT JOIN public.poll_votes v
      ON v.poll_id = o.poll_id AND v.option_id = o.id
    WHERE o.poll_id = p_poll_id
    GROUP BY o.id, o.event_date, o.event_time
  )
  SELECT COALESCE(max(votes), 0) INTO v_max_votes
  FROM option_counts;

  IF v_max_votes = 0 THEN
    UPDATE public.polls
    SET resolution_status = 'no_votes'
    WHERE id = p_poll_id;

    RETURN QUERY SELECT 'no_votes'::text, NULL::uuid, false;
    RETURN;
  END IF;

  WITH option_counts AS (
    SELECT
      o.id,
      o.event_date,
      o.event_time,
      count(v.user_id)::bigint AS votes
    FROM public.poll_options o
    LEFT JOIN public.poll_votes v
      ON v.poll_id = o.poll_id AND v.option_id = o.id
    WHERE o.poll_id = p_poll_id
    GROUP BY o.id, o.event_date, o.event_time
  )
  SELECT count(*)::integer INTO v_top_count
  FROM option_counts
  WHERE votes = v_max_votes;

  IF v_top_count = 1 THEN
    SELECT o.id, o.event_date, o.event_time
    INTO v_winner_id, v_winner_date, v_winner_time
    FROM public.poll_options o
    LEFT JOIN public.poll_votes v
      ON v.poll_id = o.poll_id AND v.option_id = o.id
    WHERE o.poll_id = p_poll_id
    GROUP BY o.id, o.event_date, o.event_time
    ORDER BY count(v.user_id) DESC
    LIMIT 1;

    INSERT INTO public.calendar_events (
      title,
      description,
      event_date,
      event_time,
      color,
      created_by,
      source_poll_id,
      source_option_id
    )
    VALUES (
      v_poll.question,
      v_poll.description,
      v_winner_date,
      v_winner_time,
      v_poll.event_color,
      v_poll.author_id,
      v_poll.id,
      v_winner_id
    )
    ON CONFLICT (source_poll_id) DO NOTHING
    RETURNING id INTO v_event_id;

    IF v_event_id IS NULL THEN
      SELECT id INTO v_event_id
      FROM public.calendar_events
      WHERE source_poll_id = v_poll.id;
    ELSE
      INSERT INTO public.calendar_event_voters (event_id, user_id)
      SELECT v_event_id, v.user_id
      FROM public.poll_votes v
      WHERE v.poll_id = p_poll_id
        AND v.option_id = v_winner_id
      ON CONFLICT DO NOTHING;
    END IF;

    UPDATE public.polls
    SET resolution_status = 'resolved'
    WHERE id = p_poll_id;

    RETURN QUERY SELECT 'resolved'::text, v_event_id, false;
    RETURN;
  END IF;

  v_should_notify := (v_poll.tie_notified_at IS NULL);
  UPDATE public.polls
  SET
    resolution_status = 'tie_pending',
    tie_notified_at = COALESCE(tie_notified_at, clock_timestamp())
  WHERE id = p_poll_id;

  RETURN QUERY SELECT 'tie_pending'::text, NULL::uuid, v_should_notify;
END;
$$;

ALTER FUNCTION public.finalize_event_poll(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.finalize_event_poll(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_event_poll(uuid) TO service_role;

-- 7. Risoluzione di un pareggio da parte di un amministratore
CREATE FUNCTION public.resolve_event_poll_tie(
  p_poll_id uuid,
  p_option_id uuid,
  p_admin_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_poll public.polls%ROWTYPE;
  v_max_votes bigint := 0;
  v_option_votes bigint := 0;
  v_option_date date;
  v_option_time time;
  v_event_id uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('event_poll:' || p_poll_id::text));

  IF p_admin_id IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = p_admin_id AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Admin privileges required'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_poll
  FROM public.polls
  WHERE id = p_poll_id
  FOR UPDATE;

  IF NOT FOUND OR v_poll.poll_type <> 'event' OR v_poll.resolution_status <> 'tie_pending' THEN
    RAISE EXCEPTION 'poll_not_tie_pending'
      USING ERRCODE = 'P0001';
  END IF;

  WITH option_counts AS (
    SELECT
      o.id,
      count(v.user_id)::bigint AS votes
    FROM public.poll_options o
    LEFT JOIN public.poll_votes v
      ON v.poll_id = o.poll_id AND v.option_id = o.id
    WHERE o.poll_id = p_poll_id
    GROUP BY o.id
  )
  SELECT COALESCE(max(votes), 0) INTO v_max_votes
  FROM option_counts;

  SELECT o.event_date, o.event_time, count(v.user_id)::bigint
  INTO v_option_date, v_option_time, v_option_votes
  FROM public.poll_options o
  LEFT JOIN public.poll_votes v
    ON v.poll_id = o.poll_id AND v.option_id = o.id
  WHERE o.poll_id = p_poll_id
    AND o.id = p_option_id
  GROUP BY o.id, o.event_date, o.event_time;

  IF NOT FOUND OR v_max_votes = 0 OR v_option_votes <> v_max_votes THEN
    RAISE EXCEPTION 'poll_option_not_tied'
      USING ERRCODE = 'P0001';
  END IF;

  PERFORM set_config('app.internal_poll_resolution', 'on', true);

  INSERT INTO public.calendar_events (
    title,
    description,
    event_date,
    event_time,
    color,
    created_by,
    source_poll_id,
    source_option_id
  )
  VALUES (
    v_poll.question,
    v_poll.description,
    v_option_date,
    v_option_time,
    v_poll.event_color,
    p_admin_id,
    v_poll.id,
    p_option_id
  )
  ON CONFLICT (source_poll_id) DO NOTHING
  RETURNING id INTO v_event_id;

  IF v_event_id IS NULL THEN
    SELECT id INTO v_event_id
    FROM public.calendar_events
    WHERE source_poll_id = v_poll.id;
  ELSE
    INSERT INTO public.calendar_event_voters (event_id, user_id)
    SELECT v_event_id, v.user_id
    FROM public.poll_votes v
    WHERE v.poll_id = p_poll_id
      AND v.option_id = p_option_id
    ON CONFLICT DO NOTHING;
  END IF;

  UPDATE public.polls
  SET resolution_status = 'resolved'
  WHERE id = p_poll_id;

  RETURN v_event_id;
END;
$$;

ALTER FUNCTION public.resolve_event_poll_tie(uuid, uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.resolve_event_poll_tie(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_event_poll_tie(uuid, uuid, uuid) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
