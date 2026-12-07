
BEGIN;

-- ========================================
-- VERITY STAGE 7
-- STRUCTURED AI CLAIMS DATABASE
-- ========================================


-- ========================================
-- 1. CLAIM EXTRACTION RUNS
-- ========================================

CREATE TABLE public.claim_extraction_runs (

    id UUID PRIMARY KEY
        DEFAULT gen_random_uuid(),

    document_id UUID NOT NULL,

    user_id UUID NOT NULL,

    model TEXT NOT NULL
        CHECK (
            char_length(model) BETWEEN 1 AND 100
        ),

    status TEXT NOT NULL DEFAULT 'processing'
        CHECK (
            status IN (
                'processing',
                'completed',
                'partial',
                'failed'
            )
        ),

    source_hash TEXT NOT NULL
        CHECK (
            source_hash ~ '^[0-9a-f]{64}$'
        ),

    segments_hash TEXT NOT NULL
        CHECK (
            segments_hash ~ '^[0-9a-f]{64}$'
        ),

    source_segments JSONB NOT NULL
        CHECK (
            jsonb_typeof(source_segments) = 'array'
            AND jsonb_array_length(source_segments)
                BETWEEN 1 AND 10000
        ),

    source_extracted_at TIMESTAMPTZ NOT NULL,

    document_date DATE,

    extraction_version TEXT NOT NULL
        DEFAULT '1.0',

    claim_count INTEGER NOT NULL DEFAULT 0
        CHECK (claim_count >= 0),

    rejected_count INTEGER NOT NULL DEFAULT 0
        CHECK (rejected_count >= 0),

    processing_seconds NUMERIC(12,3)
        CHECK (processing_seconds >= 0),

    error_message TEXT
        CHECK (
            char_length(error_message) <= 2000
        ),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    completed_at TIMESTAMPTZ,

    CONSTRAINT claim_run_document_owner_fk
        FOREIGN KEY (document_id, user_id)
        REFERENCES public.documents (id, user_id)
        ON DELETE CASCADE,

    CONSTRAINT claim_run_identity_unique
        UNIQUE (id, document_id, user_id),

    CONSTRAINT claim_run_completion_check
        CHECK (
            (
                status = 'processing'
                AND completed_at IS NULL
            )
            OR
            (
                status IN (
                    'completed',
                    'partial',
                    'failed'
                )
                AND completed_at IS NOT NULL
                AND completed_at >= created_at
            )
        )

);


-- ========================================
-- 2. STRUCTURED CLAIMS
-- ========================================

CREATE TABLE public.claims (

    id UUID PRIMARY KEY
        DEFAULT gen_random_uuid(),

    run_id UUID NOT NULL,

    document_id UUID NOT NULL,

    user_id UUID NOT NULL,

    claim_text TEXT NOT NULL
        CHECK (
            char_length(trim(claim_text))
                BETWEEN 1 AND 4000
        ),

    category TEXT NOT NULL
        CHECK (
            category IN (
                'factual',
                'numerical',
                'temporal',
                'comparative',
                'causal',
                'definitional',
                'predictive',
                'policy',
                'other'
            )
        ),

    subject TEXT
        CHECK (char_length(subject) <= 500),

    predicate TEXT
        CHECK (char_length(predicate) <= 500),

    object TEXT
        CHECK (char_length(object) <= 2000),

    polarity TEXT NOT NULL DEFAULT 'unknown'
        CHECK (
            polarity IN (
                'affirmative',
                'negative',
                'uncertain',
                'unknown'
            )
        ),

    context TEXT
        CHECK (char_length(context) <= 4000),

    temporal_context TEXT
        CHECK (
            char_length(temporal_context) <= 2000
        ),

    time_sensitive BOOLEAN NOT NULL DEFAULT false,

    validation_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (
            validation_status IN (
                'pending',
                'source_matched',
                'requires_review',
                'rejected'
            )
        ),

    validation_reason TEXT
        CHECK (
            char_length(validation_reason) <= 2000
        ),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT claim_run_owner_fk
        FOREIGN KEY (
            run_id,
            document_id,
            user_id
        )
        REFERENCES public.claim_extraction_runs (
            id,
            document_id,
            user_id
        )
        ON DELETE CASCADE,

    CONSTRAINT claim_identity_unique
        UNIQUE (id, document_id, user_id)

);


-- ========================================
-- 3. CLAIM EVIDENCE
-- ========================================

CREATE TABLE public.claim_evidence (

    id UUID PRIMARY KEY
        DEFAULT gen_random_uuid(),

    claim_id UUID NOT NULL,

    document_id UUID NOT NULL,

    user_id UUID NOT NULL,

    segment_index INTEGER NOT NULL
        CHECK (
            segment_index BETWEEN 0 AND 9999
        ),

    source_type TEXT NOT NULL
        CHECK (
            source_type IN (
                'page',
                'paragraph',
                'table',
                'slide',
                'line'
            )
        ),

    source_number INTEGER NOT NULL
        CHECK (source_number >= 1),

    quotation TEXT NOT NULL
        CHECK (
            char_length(trim(quotation))
                BETWEEN 1 AND 10000
        ),

    quotation_matched BOOLEAN NOT NULL DEFAULT false,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT evidence_claim_owner_fk
        FOREIGN KEY (
            claim_id,
            document_id,
            user_id
        )
        REFERENCES public.claims (
            id,
            document_id,
            user_id
        )
        ON DELETE CASCADE

);


-- ========================================
-- 4. PERFORMANCE INDEXES
-- ========================================

CREATE INDEX claim_runs_user_idx
ON public.claim_extraction_runs (user_id);

CREATE INDEX claim_runs_document_idx
ON public.claim_extraction_runs (document_id);

CREATE INDEX claim_runs_created_idx
ON public.claim_extraction_runs (
    document_id,
    created_at DESC
);

CREATE INDEX claims_user_idx
ON public.claims (user_id);

CREATE INDEX claims_document_idx
ON public.claims (document_id);

CREATE INDEX claims_run_idx
ON public.claims (run_id);

CREATE INDEX claims_category_idx
ON public.claims (category);

CREATE INDEX claims_validation_idx
ON public.claims (validation_status);

CREATE INDEX claims_time_sensitive_idx
ON public.claims (user_id, time_sensitive);

CREATE INDEX claim_evidence_claim_idx
ON public.claim_evidence (claim_id);

CREATE INDEX claim_evidence_user_idx
ON public.claim_evidence (user_id);

CREATE INDEX claim_evidence_document_idx
ON public.claim_evidence (document_id);


-- ========================================
-- 5. INITIAL SECURITY LOCKDOWN
-- ========================================

ALTER TABLE public.claim_extraction_runs
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.claims
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.claim_evidence
ENABLE ROW LEVEL SECURITY;


REVOKE ALL ON TABLE
    public.claim_extraction_runs,
    public.claims,
    public.claim_evidence
FROM PUBLIC, anon, authenticated;


COMMIT;
