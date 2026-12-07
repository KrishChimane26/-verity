BEGIN;


-- FUNCTION 1: Queue, resume or pause an analysis.

CREATE FUNCTION public.control_claim_job(
    p_run_id UUID,
    p_user_id UUID,
    p_action TEXT
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    owned_run public.claim_extraction_runs%ROWTYPE;
    job_status TEXT;
BEGIN

    IF p_action IS NULL OR
       p_action NOT IN ('enqueue', 'resume', 'pause')
    THEN
        RAISE EXCEPTION 'Invalid queue action.';
    END IF;

    SELECT *
    INTO owned_run
    FROM public.claim_extraction_runs
    WHERE id = p_run_id
      AND user_id = p_user_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Analysis not found.';
    END IF;

    IF owned_run.status <> 'processing' THEN
        RETURN owned_run.status;
    END IF;

    IF p_action = 'pause' THEN

        UPDATE public.claim_analysis_jobs
        SET
            pause_requested = (status = 'running'),
            status = CASE
                WHEN status = 'running'
                THEN 'running'
                ELSE 'paused'
            END,
            updated_at = now()
        WHERE run_id = p_run_id
          AND user_id = p_user_id
          AND status IN ('queued', 'running', 'paused')
        RETURNING status INTO job_status;

        RETURN COALESCE(job_status, 'not_queued');

    END IF;

    INSERT INTO public.claim_analysis_jobs AS j (
        run_id,
        document_id,
        user_id,
        status
    )
    VALUES (
        owned_run.id,
        owned_run.document_id,
        owned_run.user_id,
        'queued'
    )
    ON CONFLICT (run_id)
    DO UPDATE SET
        status = CASE
            WHEN j.status = 'running'
            THEN 'running'
            ELSE 'queued'
        END,
        pause_requested = FALSE,
        attempt_count = CASE
            WHEN j.status IN ('failed', 'paused')
            THEN 0
            ELSE j.attempt_count
        END,
        last_error = CASE
            WHEN j.status IN ('failed', 'paused')
            THEN NULL
            ELSE j.last_error
        END,
        updated_at = now()
    WHERE j.user_id = p_user_id
    RETURNING status INTO job_status;

    RETURN job_status;

END;
$$;



-- FUNCTION 2: Acquire the next eligible job.

CREATE FUNCTION public.acquire_claim_job()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    selected_id UUID;
    selected_job public.claim_analysis_jobs%ROWTYPE;
BEGIN

    -- Recover expired paused jobs.

    UPDATE public.claim_analysis_jobs
    SET
        status = 'paused',
        pause_requested = FALSE,
        lease_token = NULL,
        lease_expires_at = NULL,
        updated_at = now()
    WHERE status = 'running'
      AND lease_expires_at <= now()
      AND pause_requested = TRUE;


    -- Stop repeatedly abandoned jobs.

    UPDATE public.claim_analysis_jobs
    SET
        status = 'failed',
        lease_token = NULL,
        lease_expires_at = NULL,
        last_error = 'Worker lease expired repeatedly.',
        updated_at = now()
    WHERE status = 'running'
      AND lease_expires_at <= now()
      AND attempt_count >= 3;


    -- Synchronize finished analyses.

    UPDATE public.claim_analysis_jobs AS j
    SET
        status = CASE
            WHEN r.status = 'failed'
            THEN 'failed'
            ELSE 'completed'
        END,
        pause_requested = FALSE,
        lease_token = NULL,
        lease_expires_at = NULL,
        updated_at = now()
    FROM public.claim_extraction_runs AS r
    WHERE j.run_id = r.id
      AND r.status IN ('completed', 'partial', 'failed')
      AND j.status IN ('queued', 'paused', 'running')
      AND (
          j.status <> 'running'
          OR j.lease_expires_at <= now()
      );


    -- Fair scheduling across documents.

    SELECT j.run_id
    INTO selected_id
    FROM public.claim_analysis_jobs AS j
    JOIN public.claim_extraction_runs AS r
      ON r.id = j.run_id
    WHERE r.status = 'processing'
      AND j.pause_requested = FALSE
      AND (
          (
              j.status = 'queued'
              AND (
                  j.last_error IS NULL
                  OR j.updated_at <=
                     now() - interval '15 seconds'
              )
          )
          OR (
              j.status = 'running'
              AND j.lease_expires_at <= now()
          )
      )
    ORDER BY j.updated_at, j.created_at
    LIMIT 1
    FOR UPDATE OF j SKIP LOCKED;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;


    UPDATE public.claim_analysis_jobs
    SET
        status = 'running',
        lease_token = pg_catalog.gen_random_uuid(),
        lease_expires_at = now() + interval '20 minutes',
        attempt_count = attempt_count + 1,
        updated_at = now()
    WHERE run_id = selected_id
    RETURNING * INTO selected_job;

    RETURN to_jsonb(selected_job);

END;
$$;



-- FUNCTION 3: Release a job after processing a chunk.

CREATE FUNCTION public.release_claim_job(
    p_run_id UUID,
    p_lease_token UUID,
    p_success BOOLEAN
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    current_job public.claim_analysis_jobs%ROWTYPE;
    run_status TEXT;
    next_status TEXT;
BEGIN

    IF p_success IS NULL THEN
        RAISE EXCEPTION 'Missing processing result.';
    END IF;

    SELECT *
    INTO current_job
    FROM public.claim_analysis_jobs
    WHERE run_id = p_run_id
      AND status = 'running'
      AND lease_token = p_lease_token
      AND lease_expires_at > now()
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invalid or expired worker lease.';
    END IF;

    SELECT status
    INTO run_status
    FROM public.claim_extraction_runs
    WHERE id = p_run_id;

    IF run_status IN ('completed', 'partial') THEN

        next_status := 'completed';

    ELSIF run_status = 'failed' THEN

        next_status := 'failed';

    ELSIF current_job.pause_requested THEN

        next_status := 'paused';

    ELSIF NOT p_success
          AND current_job.attempt_count >= 3 THEN

        next_status := 'failed';

    ELSE

        next_status := 'queued';

    END IF;


    UPDATE public.claim_analysis_jobs
    SET
        status = next_status,
        pause_requested = FALSE,
        lease_token = NULL,
        lease_expires_at = NULL,
        attempt_count = CASE
            WHEN p_success THEN 0
            ELSE attempt_count
        END,
        last_error = CASE
            WHEN p_success THEN NULL
            ELSE 'Chunk processing unsuccessful.'
        END,
        updated_at = now()
    WHERE run_id = p_run_id;

    RETURN next_status;

END;
$$;



-- Restrict all queue mutations to the trusted backend.

REVOKE ALL ON FUNCTION public.control_claim_job(
    UUID, UUID, TEXT
)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.acquire_claim_job()
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.release_claim_job(
    UUID, UUID, BOOLEAN
)
FROM PUBLIC, anon, authenticated, service_role;


GRANT EXECUTE ON FUNCTION public.control_claim_job(
    UUID, UUID, TEXT
)
TO service_role;

GRANT EXECUTE ON FUNCTION public.acquire_claim_job()
TO service_role;

GRANT EXECUTE ON FUNCTION public.release_claim_job(
    UUID, UUID, BOOLEAN
)
TO service_role;


COMMIT;
