BEGIN;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_qr_content_valid,
  ADD CONSTRAINT profiles_qr_content_valid CHECK (
    qr_content IS NULL OR (
      qr_content = btrim(qr_content, E' \t\n\r')
      AND qr_content <> ''
      AND char_length(qr_content) <= 200
      AND qr_content !~ ('[' || chr(1) || '-' || chr(9) || chr(11) || '-' || chr(31) || chr(127) || ']')
    )
  );

NOTIFY pgrst, 'reload schema';

COMMIT;
