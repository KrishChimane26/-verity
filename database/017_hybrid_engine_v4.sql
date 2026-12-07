BEGIN;

CREATE FUNCTION public.start_claim_run_v4(

    p_document_id UUID,
    p_user_id UUID,
    p_model TEXT,
    p_source_hash TEXT,
    p_segments_hash TEXT,
    p_source_segments JSONB,
    p_source_extracted_at TIMESTAMPTZ,
    p_source_truncated BOOLEAN,
    p_total_chunks INTEGER

)

RETURNS UUID

LANGUAGE plpgsql

SECURITY DEFINER

SET search_path = ''

AS $$

DECLARE

    new_run_id UUID;

BEGIN

    IF NOT EXISTS (

        SELECT 1

        FROM public.documents

        WHERE id = p_document_id

        AND user_id = p_user_id

    ) THEN

        RAISE EXCEPTION
            'Document ownership verification failed.';

    END IF;


    IF p_total_chunks IS NULL

        OR p_total_chunks < 1

        OR p_total_chunks > 100000

    THEN

        RAISE EXCEPTION
            'Invalid document chunk count.';

    END IF;


    INSERT INTO public.claim_extraction_runs (

        document_id,
        user_id,
        model,
        source_hash,
        segments_hash,
        source_segments,
        source_extracted_at,
        source_truncated,
        total_chunks,
        extraction_version,
        status

    )

    VALUES (

        p_document_id,
        p_user_id,
        p_model,
        p_source_hash,
        p_segments_hash,
        p_source_segments,
        p_source_extracted_at,
        p_source_truncated,
        p_total_chunks,
        '4.0',
        'processing'

    )

    RETURNING id INTO new_run_id;

    RETURN new_run_id;

END;

$$;


REVOKE ALL ON FUNCTION public.start_claim_run_v4(
    UUID, UUID, TEXT, TEXT, TEXT,
    JSONB, TIMESTAMPTZ, BOOLEAN, INTEGER
)
FROM PUBLIC, anon, authenticated, service_role;


GRANT EXECUTE ON FUNCTION public.start_claim_run_v4(
    UUID, UUID, TEXT, TEXT, TEXT,
    JSONB, TIMESTAMPTZ, BOOLEAN, INTEGER
)
TO service_role;

COMMIT;
