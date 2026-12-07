BEGIN;

CREATE TABLE public.polls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL
    REFERENCES public.profiles (id) ON DELETE CASCADE,
  question text NOT NULL
    CONSTRAINT polls_question_length CHECK (char_length(trim(question)) BETWEEN 3 AND 300),
  description text
    CONSTRAINT polls_description_length CHECK (
      description IS NULL OR char_length(description) <= 1000
    ),
  allow_multiple boolean NOT NULL DEFAULT false,
  closes_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX polls_created_at_idx
  ON public.polls (created_at DESC, id DESC);

CREATE TABLE public.poll_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id uuid NOT NULL
    REFERENCES public.polls (id) ON DELETE CASCADE,
  label text NOT NULL
    CONSTRAINT poll_options_label_length CHECK (char_length(trim(label)) BETWEEN 1 AND 120),
  position smallint NOT NULL
    CONSTRAINT poll_options_position_range CHECK (position >= 0 AND position < 10),
  CONSTRAINT poll_options_poll_position_unique UNIQUE (poll_id, position),
  CONSTRAINT poll_options_id_poll_unique UNIQUE (id, poll_id)
);

CREATE TABLE public.poll_votes (
  poll_id uuid NOT NULL,
  option_id uuid NOT NULL,
  user_id uuid NOT NULL
    REFERENCES public.profiles (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (poll_id, option_id, user_id),
  CONSTRAINT poll_votes_option_poll_fkey
    FOREIGN KEY (option_id, poll_id)
    REFERENCES public.poll_options (id, poll_id)
    ON DELETE CASCADE
);

CREATE INDEX poll_votes_user_id_idx
  ON public.poll_votes (user_id);

CREATE FUNCTION public.protect_poll_fields()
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
    OR NEW.author_id IS DISTINCT FROM OLD.author_id
    OR NEW.allow_multiple IS DISTINCT FROM OLD.allow_multiple
  THEN
    RAISE EXCEPTION 'Poll identity, creation time, author and multiple choice are immutable'
      USING ERRCODE = '42501';
  END IF;

  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_poll_fields() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.protect_poll_fields()
  TO authenticated, service_role;

CREATE TRIGGER polls_protect_fields
BEFORE INSERT OR UPDATE ON public.polls
FOR EACH ROW EXECUTE FUNCTION public.protect_poll_fields();

CREATE FUNCTION public.enforce_poll_single_choice()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_allow_multiple boolean;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('poll:' || NEW.poll_id::text));

  SELECT allow_multiple INTO v_allow_multiple
  FROM public.polls
  WHERE id = NEW.poll_id;

  IF v_allow_multiple IS DISTINCT FROM true
    AND EXISTS (
      SELECT 1
      FROM public.poll_votes v
      WHERE v.poll_id = NEW.poll_id
        AND v.user_id = NEW.user_id
        AND v.option_id <> NEW.option_id
    )
  THEN
    RAISE EXCEPTION 'Single choice polls accept one vote per user'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_poll_single_choice() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enforce_poll_single_choice()
  TO authenticated, service_role;

CREATE TRIGGER poll_votes_single_choice
BEFORE INSERT ON public.poll_votes
FOR EACH ROW EXECUTE FUNCTION public.enforce_poll_single_choice();

CREATE FUNCTION public.create_poll_with_options(
  p_question text,
  p_description text,
  p_allow_multiple boolean,
  p_closes_at timestamptz,
  p_options text[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_labels text[];
  v_poll_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required'
      USING ERRCODE = '42501';
  END IF;

  IF p_options IS NULL OR cardinality(p_options) < 2 OR cardinality(p_options) > 10 THEN
    RAISE EXCEPTION 'poll_invalid_options'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT array_agg(btrim(label) ORDER BY ordinality)
  INTO v_labels
  FROM unnest(p_options) WITH ORDINALITY AS t(label, ordinality);

  IF EXISTS (
    SELECT 1
    FROM unnest(v_labels) AS l(label)
    WHERE l.label IS NULL OR l.label = ''
  ) THEN
    RAISE EXCEPTION 'poll_invalid_options'
      USING ERRCODE = 'P0001';
  END IF;

  IF (
    SELECT count(DISTINCT label)
    FROM unnest(v_labels) AS l(label)
  ) <> cardinality(v_labels) THEN
    RAISE EXCEPTION 'poll_invalid_options'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_closes_at IS NOT NULL AND p_closes_at <= now() THEN
    RAISE EXCEPTION 'poll_invalid_closes_at'
      USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.polls (author_id, question, description, allow_multiple, closes_at)
  VALUES (
    v_uid,
    btrim(p_question),
    NULLIF(btrim(COALESCE(p_description, '')), ''),
    COALESCE(p_allow_multiple, false),
    p_closes_at
  )
  RETURNING id INTO v_poll_id;

  INSERT INTO public.poll_options (poll_id, label, position)
  SELECT v_poll_id, label, ordinality - 1
  FROM unnest(v_labels) WITH ORDINALITY AS t(label, ordinality);

  RETURN v_poll_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_poll_with_options(text, text, boolean, timestamptz, text[])
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_poll_with_options(text, text, boolean, timestamptz, text[])
  TO authenticated, service_role;

CREATE FUNCTION public.set_poll_votes(
  p_poll_id uuid,
  p_option_ids uuid[]
)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_ids uuid[];
  v_allow_multiple boolean;
  v_recorded integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required'
      USING ERRCODE = '42501';
  END IF;

  IF p_option_ids IS NULL THEN
    RAISE EXCEPTION 'poll_ballot_invalid'
      USING ERRCODE = 'P0001';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('poll:' || p_poll_id::text));

  SELECT allow_multiple INTO v_allow_multiple
  FROM public.polls
  WHERE id = p_poll_id
    AND closed_at IS NULL
    AND (closes_at IS NULL OR closes_at > now());

  IF NOT FOUND THEN
    RAISE EXCEPTION 'poll_closed'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT COALESCE(array_agg(DISTINCT id), ARRAY[]::uuid[])
  INTO v_ids
  FROM unnest(p_option_ids) AS u(id)
  WHERE id IS NOT NULL;

  IF NOT v_allow_multiple AND cardinality(v_ids) > 1 THEN
    RAISE EXCEPTION 'poll_ballot_invalid'
      USING ERRCODE = 'P0001';
  END IF;

  IF cardinality(v_ids) > (
    SELECT count(*)
    FROM public.poll_options
    WHERE poll_id = p_poll_id
      AND id = ANY(v_ids)
  ) THEN
    RAISE EXCEPTION 'poll_option_invalid'
      USING ERRCODE = 'P0001';
  END IF;

  DELETE FROM public.poll_votes
  WHERE poll_id = p_poll_id
    AND user_id = v_uid;

  INSERT INTO public.poll_votes (poll_id, option_id, user_id)
  SELECT p_poll_id, id, v_uid
  FROM unnest(v_ids) AS u(id);

  GET DIAGNOSTICS v_recorded = ROW_COUNT;
  RETURN v_recorded;
END;
$$;

REVOKE ALL ON FUNCTION public.set_poll_votes(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_poll_votes(uuid, uuid[])
  TO authenticated, service_role;

ALTER TABLE public.polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_votes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.polls FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.polls TO authenticated;
GRANT ALL ON TABLE public.polls TO service_role;

CREATE POLICY polls_select_authenticated
ON public.polls FOR SELECT TO authenticated
USING (true);

CREATE POLICY polls_insert_author
ON public.polls FOR INSERT TO authenticated
WITH CHECK (author_id = (SELECT auth.uid()));

CREATE POLICY polls_update_author_or_admin
ON public.polls FOR UPDATE TO authenticated
USING (author_id = (SELECT auth.uid()) OR (SELECT public.is_admin()))
WITH CHECK (author_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

CREATE POLICY polls_delete_author_or_admin
ON public.polls FOR DELETE TO authenticated
USING (author_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

REVOKE ALL ON TABLE public.poll_options FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.poll_options TO authenticated;
GRANT ALL ON TABLE public.poll_options TO service_role;

CREATE POLICY poll_options_select_authenticated
ON public.poll_options FOR SELECT TO authenticated
USING (true);

CREATE POLICY poll_options_insert_poll_author_or_admin
ON public.poll_options FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.polls p
    WHERE p.id = poll_id
      AND (
        p.author_id = (SELECT auth.uid())
        OR (SELECT public.is_admin())
      )
  )
);

REVOKE ALL ON TABLE public.poll_votes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.poll_votes TO authenticated;
GRANT ALL ON TABLE public.poll_votes TO service_role;

CREATE POLICY poll_votes_select_authenticated
ON public.poll_votes FOR SELECT TO authenticated
USING (true);

CREATE POLICY poll_votes_insert_own_open
ON public.poll_votes FOR INSERT TO authenticated
WITH CHECK (
  user_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1
    FROM public.polls p
    WHERE p.id = poll_id
      AND p.closed_at IS NULL
      AND (p.closes_at IS NULL OR p.closes_at > now())
  )
);

CREATE POLICY poll_votes_delete_own_open
ON public.poll_votes FOR DELETE TO authenticated
USING (
  user_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1
    FROM public.polls p
    WHERE p.id = poll_id
      AND p.closed_at IS NULL
      AND (p.closes_at IS NULL OR p.closes_at > now())
  )
);

CREATE VIEW public.feed_items
WITH (security_invoker = true)
AS
SELECT 'post'::text AS item_type, id AS item_id, author_id, created_at
FROM public.posts
UNION ALL
SELECT 'poll'::text, id, author_id, created_at
FROM public.polls;

REVOKE ALL ON TABLE public.feed_items FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.feed_items TO authenticated;
GRANT ALL ON TABLE public.feed_items TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
