BEGIN;

-- Preserve the existing atomic chunk-saving function.

ALTER FUNCTION public.save_claim_chunk(
    UUID, UUID, INTEGER, JSONB,
    INTEGER, INTEGER, BOOLEAN, NUMERIC
)
RENAME TO save_claim_chunk_internal;


-- Prevent direct access to the internal function.

REVOKE ALL ON FUNCTION public.save_claim_chunk_internal(
    UUID, UUID, INTEGER, JSONB,
    INTEGER, INTEGER, BOOLEAN, NUMERIC
)
FROM PUBLIC, anon, authenticated, service_role;


-- Maintain compatibility with existing non-queued analyses.

CREATE FUNCTION public.save_claim_chunk(
    p_run_id UUID,
    p_user_id UUID,
    p_chunk_index INTEGER,
    p_claims JSONB,
    p_rejected_count INTEGER,
    p_duplicate_count INTEGER,
    p_limited BOOLEAN,
    p_processing_seconds NUMERIC
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN

    PERFORM 1
    FROM public.claim_extraction_runs
    WHERE id = p_run_id
      AND user_id = p_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Analysis not found.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.claim_analysis_jobs
        WHERE run_id = p_run_id
    ) THEN
        RAISE EXCEPTION
            'Queued analysis requires a worker lease.';
    END IF;

    RETURN public.save_claim_chunk_internal(
        p_run_id,
        p_user_id,
        p_chunk_index,
        p_claims,
        p_rejected_count,
        p_duplicate_count,
        p_limited,
        p_processing_seconds
    );

END;
$$;


-- Secure chunk saving for background analysis workers.

CREATE FUNCTION public.save_claim_chunk_for_job(
    p_run_id UUID,
    p_user_id UUID,
    p_lease_token UUID,
    p_chunk_index INTEGER,
    p_claims JSONB,
    p_rejected_count INTEGER,
    p_duplicate_count INTEGER,
    p_limited BOOLEAN,
    p_processing_seconds NUMERIC
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN

    PERFORM 1
    FROM public.claim_analysis_jobs
    WHERE run_id = p_run_id
      AND user_id = p_user_id
      AND status = 'running'
      AND lease_token = p_lease_token
      AND lease_expires_at > clock_timestamp()
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Invalid or expired worker lease.';
    END IF;

    RETURN public.save_claim_chunk_internal(
        p_run_id,
        p_user_id,
        p_chunk_index,
        p_claims,
        p_rejected_count,
        p_duplicate_count,
        p_limited,
        p_processing_seconds
    );

END;
$$;


-- Restrict execution to the trusted backend.

REVOKE ALL ON FUNCTION public.save_claim_chunk(
    UUID, UUID, INTEGER, JSONB,
    INTEGER, INTEGER, BOOLEAN, NUMERIC
)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.save_claim_chunk_for_job(
    UUID, UUID, UUID, INTEGER, JSONB,
    INTEGER, INTEGER, BOOLEAN, NUMERIC
)
FROM PUBLIC, anon, authenticated, service_role;


GRANT EXECUTE ON FUNCTION public.save_claim_chunk(
    UUID, UUID, INTEGER, JSONB,
    INTEGER, INTEGER, BOOLEAN, NUMERIC
)
TO service_role;

GRANT EXECUTE ON FUNCTION public.save_claim_chunk_for_job(
    UUID, UUID, UUID, INTEGER, JSONB,
    INTEGER, INTEGER, BOOLEAN, NUMERIC
)
TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
