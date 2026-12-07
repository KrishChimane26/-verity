BEGIN;

CREATE TABLE public.claim_analysis_jobs (

    run_id UUID PRIMARY KEY,

    document_id UUID NOT NULL,

    user_id UUID NOT NULL,

    status TEXT NOT NULL DEFAULT 'queued'
        CHECK (
            status IN (
                'queued',
                'running',
                'paused',
                'completed',
                'failed'
            )
        ),

    pause_requested BOOLEAN NOT NULL DEFAULT FALSE,

    attempt_count INTEGER NOT NULL DEFAULT 0
        CHECK (attempt_count >= 0),

    lease_token UUID,

    lease_expires_at TIMESTAMPTZ,

    last_error TEXT
        CHECK (
            char_length(last_error) <= 2000
        ),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT analysis_job_run_fk
        FOREIGN KEY (run_id, document_id, user_id)
        REFERENCES public.claim_extraction_runs (
            id, document_id, user_id
        )
        ON DELETE CASCADE,

    CONSTRAINT analysis_job_lease_check
        CHECK (
            (
                status = 'running'
                AND lease_token IS NOT NULL
                AND lease_expires_at IS NOT NULL
            )
            OR
            (
                status <> 'running'
                AND lease_token IS NULL
                AND lease_expires_at IS NULL
            )
        )

);

CREATE INDEX claim_jobs_queue_idx
ON public.claim_analysis_jobs (
    status,
    created_at
);

CREATE INDEX claim_jobs_owner_idx
ON public.claim_analysis_jobs (
    user_id,
    status
);

CREATE INDEX claim_jobs_lease_idx
ON public.claim_analysis_jobs (
    lease_expires_at
)
WHERE status = 'running';

ALTER TABLE public.claim_analysis_jobs
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.claim_analysis_jobs
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON public.claim_analysis_jobs
TO authenticated, service_role;

CREATE POLICY "Users can view their own analysis jobs"
ON public.claim_analysis_jobs
FOR SELECT
TO authenticated
USING (
    user_id = (SELECT auth.uid())
);

COMMIT;
