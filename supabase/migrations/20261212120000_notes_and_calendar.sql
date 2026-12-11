BEGIN;

-- 1. Estensione di public.calendar_events: luogo facoltativo e gestione per autore o admin
ALTER TABLE public.calendar_events
  ADD COLUMN location text
    CONSTRAINT calendar_events_location_length CHECK (
      location IS NULL OR char_length(location) <= 200
    );

DROP POLICY IF EXISTS calendar_events_insert_admin ON public.calendar_events;
DROP POLICY IF EXISTS calendar_events_update_admin ON public.calendar_events;
DROP POLICY IF EXISTS calendar_events_delete_admin ON public.calendar_events;

CREATE POLICY calendar_events_insert_authenticated
ON public.calendar_events FOR INSERT TO authenticated
WITH CHECK (created_by = (SELECT auth.uid()));

CREATE POLICY calendar_events_update_owner_or_admin
ON public.calendar_events FOR UPDATE TO authenticated
USING (created_by = (SELECT auth.uid()) OR (SELECT public.is_admin()))
WITH CHECK (created_by = (SELECT auth.uid()) OR (SELECT public.is_admin()));

CREATE POLICY calendar_events_delete_owner_or_admin
ON public.calendar_events FOR DELETE TO authenticated
USING (created_by = (SELECT auth.uid()) OR (SELECT public.is_admin()));

-- 2. Tabella public.notes per appunti Markdown collegati opzionalmente agli eventi
CREATE TABLE public.notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL
    REFERENCES public.profiles (id) ON DELETE CASCADE,
  event_id uuid
    REFERENCES public.calendar_events (id) ON DELETE SET NULL,
  title text NOT NULL
    CONSTRAINT notes_title_length CHECK (char_length(btrim(title)) BETWEEN 2 AND 150),
  content text NOT NULL
    CONSTRAINT notes_content_length CHECK (
      char_length(btrim(content)) >= 1 AND char_length(content) <= 50000
    ),
  tags text[] NOT NULL DEFAULT '{}'::text[]
    CONSTRAINT notes_tags_max CHECK (coalesce(array_length(tags, 1), 0) <= 5),
  merged_from_authors text[] NOT NULL DEFAULT '{}'::text[],
  search_vector tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('italian', coalesce(title, '')), 'A')
    || setweight(to_tsvector('italian', coalesce(content, '')), 'B')
  ) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX notes_created_at_idx
  ON public.notes (created_at DESC, id DESC);

CREATE INDEX notes_event_id_idx
  ON public.notes (event_id);

CREATE INDEX notes_search_vector_idx
  ON public.notes USING GIN (search_vector);

CREATE FUNCTION public.protect_note_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := clock_timestamp();
    NEW.updated_at := NEW.created_at;

    IF auth.role() = 'authenticated'
      AND NOT (SELECT public.is_admin())
      AND coalesce(array_length(NEW.merged_from_authors, 1), 0) > 0
    THEN
      RAISE EXCEPTION 'Only administrators can set merged note authors'
        USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR NEW.author_id IS DISTINCT FROM OLD.author_id
  THEN
    RAISE EXCEPTION 'Note identity, creation time and author are immutable'
      USING ERRCODE = '42501';
  END IF;

  IF auth.role() = 'authenticated'
    AND NOT (SELECT public.is_admin())
    AND NEW.merged_from_authors IS DISTINCT FROM OLD.merged_from_authors
  THEN
    RAISE EXCEPTION 'Only administrators can modify merged note authors'
      USING ERRCODE = '42501';
  END IF;

  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_note_fields() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.protect_note_fields()
  TO authenticated, service_role;

CREATE TRIGGER notes_protect_fields
BEFORE INSERT OR UPDATE ON public.notes
FOR EACH ROW EXECUTE FUNCTION public.protect_note_fields();

ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.notes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.notes TO authenticated;
GRANT ALL ON TABLE public.notes TO service_role;

CREATE POLICY notes_select_authenticated
ON public.notes FOR SELECT TO authenticated
USING (true);

CREATE POLICY notes_insert_owner
ON public.notes FOR INSERT TO authenticated
WITH CHECK (author_id = (SELECT auth.uid()));

CREATE POLICY notes_update_owner_or_admin
ON public.notes FOR UPDATE TO authenticated
USING (author_id = (SELECT auth.uid()) OR (SELECT public.is_admin()))
WITH CHECK (author_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

CREATE POLICY notes_delete_owner_or_admin
ON public.notes FOR DELETE TO authenticated
USING (author_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

-- 3. Preferenza notifiche push per nuovi appunti
ALTER TABLE public.profiles
  ADD COLUMN notify_new_notes boolean NOT NULL DEFAULT true;

-- 4. Funzione atomica di merge manuale lato admin
CREATE FUNCTION public.merge_notes_as_admin(
  p_source_note_ids uuid[],
  p_title text,
  p_content text,
  p_event_id uuid DEFAULT NULL,
  p_tags text[] DEFAULT '{}'::text[],
  p_delete_sources boolean DEFAULT false
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_source_ids uuid[];
  v_found_count integer;
  v_merged_authors text[];
  v_tags text[];
  v_new_note_id uuid;
BEGIN
  IF v_uid IS NULL OR NOT (SELECT public.is_admin()) THEN
    RAISE EXCEPTION 'Admin privileges required'
      USING ERRCODE = '42501';
  END IF;

  SELECT array_agg(DISTINCT src.id)
  INTO v_source_ids
  FROM unnest(COALESCE(p_source_note_ids, '{}'::uuid[])) AS src(id)
  WHERE src.id IS NOT NULL;

  IF coalesce(cardinality(v_source_ids), 0) < 2 THEN
    RAISE EXCEPTION 'At least 2 distinct source notes are required'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT count(*)::integer
  INTO v_found_count
  FROM public.notes
  WHERE id = ANY(v_source_ids);

  IF v_found_count <> cardinality(v_source_ids) THEN
    RAISE EXCEPTION 'One or more source notes do not exist'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT COALESCE(array_agg(author_name ORDER BY author_name ASC), '{}'::text[])
  INTO v_merged_authors
  FROM (
    SELECT DISTINCT btrim(name_row.author_name) AS author_name
    FROM (
      SELECT p.display_name AS author_name
      FROM public.notes n
      JOIN public.profiles p ON p.id = n.author_id
      WHERE n.id = ANY(v_source_ids)
      UNION
      SELECT unnest(n.merged_from_authors) AS author_name
      FROM public.notes n
      WHERE n.id = ANY(v_source_ids)
    ) AS name_row
    WHERE btrim(coalesce(name_row.author_name, '')) <> ''
  ) AS distinct_authors;

  SELECT COALESCE(array_agg(tag_val ORDER BY first_ord ASC), '{}'::text[])
  INTO v_tags
  FROM (
    SELECT lower(btrim(t.val)) AS tag_val, min(t.ord) AS first_ord
    FROM unnest(COALESCE(p_tags, '{}'::text[])) WITH ORDINALITY AS t(val, ord)
    WHERE btrim(coalesce(t.val, '')) <> ''
    GROUP BY lower(btrim(t.val))
  ) AS normalized_tags;

  IF coalesce(cardinality(v_tags), 0) > 5 THEN
    RAISE EXCEPTION 'At most 5 tags are allowed'
      USING ERRCODE = '23514';
  END IF;

  INSERT INTO public.notes (
    author_id,
    event_id,
    title,
    content,
    tags,
    merged_from_authors
  )
  VALUES (
    v_uid,
    p_event_id,
    btrim(coalesce(p_title, '')),
    coalesce(p_content, ''),
    v_tags,
    v_merged_authors
  )
  RETURNING id INTO v_new_note_id;

  IF COALESCE(p_delete_sources, false) THEN
    DELETE FROM public.notes
    WHERE id = ANY(v_source_ids);
  END IF;

  RETURN v_new_note_id;
END;
$$;

REVOKE ALL ON FUNCTION public.merge_notes_as_admin(uuid[], text, text, uuid, text[], boolean)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.merge_notes_as_admin(uuid[], text, text, uuid, text[], boolean)
  TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
