BEGIN;

DO $$
DECLARE
    old_constraint text;
    constraint_count integer;
BEGIN
    SELECT count(*), min(c.conname::text)
    INTO constraint_count, old_constraint
    FROM pg_constraint c
    JOIN pg_attribute a
      ON a.attrelid = c.conrelid
    WHERE c.conrelid = 'public.documents'::regclass
      AND c.contype = 'c'
      AND a.attname = 'size_bytes'
      AND c.conkey = ARRAY[a.attnum]
      AND pg_get_constraintdef(c.oid)
          ~ '\m10000000\M';

    IF constraint_count <> 1 THEN
        RAISE EXCEPTION
            'Expected one existing document size constraint';
    END IF;

    ALTER TABLE public.documents
    ADD CONSTRAINT documents_size_limit_25mb
    CHECK (size_bytes BETWEEN 1 AND 25000000);

    EXECUTE format(
        'ALTER TABLE public.documents DROP CONSTRAINT %I',
        old_constraint
    );
END
$$;

COMMIT;

SELECT
    conname,
    pg_get_constraintdef(oid)
FROM pg_constraint
WHERE conrelid = 'public.documents'::regclass
AND contype = 'c';
