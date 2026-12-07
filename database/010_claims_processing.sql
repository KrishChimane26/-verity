
BEGIN;

-- ========================================
-- 1. RESUMABLE PROCESSING FIELDS
-- ========================================

ALTER TABLE public.claim_extraction_runs

ADD COLUMN total_chunks INTEGER NOT NULL
    DEFAULT 0
    CHECK (total_chunks >= 0),

ADD COLUMN next_chunk_index INTEGER NOT NULL
    DEFAULT 0,

ADD COLUMN limited_chunks INTEGER[] NOT NULL
    DEFAULT '{}',

ADD COLUMN duplicate_count INTEGER NOT NULL
    DEFAULT 0
    CHECK (duplicate_count >= 0),

ADD COLUMN source_truncated BOOLEAN NOT NULL
    DEFAULT false,

ADD CONSTRAINT claim_run_progress_check
    CHECK (
        next_chunk_index >= 0
        AND next_chunk_index <= total_chunks
    );


-- ========================================
-- 2. EVIDENCE CHARACTER OFFSETS
-- ========================================

ALTER TABLE public.claim_evidence

ADD COLUMN start_offset INTEGER,

ADD COLUMN end_offset INTEGER,

ADD CONSTRAINT evidence_offsets_check
    CHECK (
        (
            start_offset IS NULL
            AND end_offset IS NULL
        )
        OR
        (
            start_offset IS NOT NULL
            AND end_offset IS NOT NULL
            AND start_offset >= 0
            AND end_offset > start_offset
            AND end_offset - start_offset
                = char_length(quotation)
        )
    );


-- ========================================
-- 3. UPDATE SNAPSHOT PROTECTION
-- ========================================

CREATE OR REPLACE FUNCTION
    public.protect_claim_run_snapshot()

RETURNS trigger

LANGUAGE plpgsql

SET search_path = ''

AS $$

BEGIN

    IF (
        to_jsonb(NEW) - ARRAY[
            'status',
            'claim_count',
            'rejected_count',
            'duplicate_count',
            'processing_seconds',
            'error_message',
            'completed_at',
            'next_chunk_index',
            'limited_chunks'
        ]
    ) IS DISTINCT FROM (
        to_jsonb(OLD) - ARRAY[
            'status',
            'claim_count',
            'rejected_count',
            'duplicate_count',
            'processing_seconds',
            'error_message',
            'completed_at',
            'next_chunk_index',
            'limited_chunks'
        ]
    )

    THEN

        RAISE EXCEPTION
            'Original claim run provenance cannot be modified.';

    END IF;

    RETURN NEW;

END;

$$;


-- ========================================
-- 4. START A CLAIM EXTRACTION RUN
-- ========================================

CREATE FUNCTION public.start_claim_run(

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

        'processing'

    )

    RETURNING id INTO new_run_id;


    RETURN new_run_id;

END;

$$;


-- ========================================
-- 5. TRANSACTIONAL CHUNK STORAGE
-- ========================================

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

DECLARE

    run_record public.claim_extraction_runs%ROWTYPE;

    item JSONB;

    evidence JSONB;

    source_segment JSONB;

    new_claim_id UUID;

    segment_idx INTEGER;

    quote_start INTEGER;

    quote_end INTEGER;

    quote_text TEXT;

    saved_count INTEGER := 0;

    updated_status TEXT;

BEGIN

    -- Lock this run during the transaction

    SELECT *

    INTO run_record

    FROM public.claim_extraction_runs

    WHERE id = p_run_id

    AND user_id = p_user_id

    FOR UPDATE;


    IF NOT FOUND THEN

        RAISE EXCEPTION
            'Claim run not found.';

    END IF;


    IF run_record.status <> 'processing' THEN

        RAISE EXCEPTION
            'Claim run is not processing.';

    END IF;


    -- Prevent repeated or out-of-order saves

    IF p_chunk_index IS NULL

        OR p_chunk_index <>
            run_record.next_chunk_index

        OR p_chunk_index >=
            run_record.total_chunks

    THEN

        RAISE EXCEPTION
            'Unexpected chunk index.';

    END IF;


    IF jsonb_typeof(p_claims)

        IS DISTINCT FROM 'array'

    THEN

        RAISE EXCEPTION
            'Invalid claims payload.';

    END IF;


    IF p_rejected_count IS NULL

        OR p_rejected_count < 0

        OR p_duplicate_count IS NULL

        OR p_duplicate_count < 0

        OR p_limited IS NULL

        OR p_processing_seconds IS NULL

        OR NOT (
            p_processing_seconds
            BETWEEN 0 AND 600
        )

        OR (
            jsonb_array_length(p_claims)::bigint
            + p_rejected_count
            + p_duplicate_count
        ) > 6

    THEN

        RAISE EXCEPTION
            'Invalid chunk processing summary.';

    END IF;


    -- Save each validated claim

    FOR item IN

        SELECT value

        FROM jsonb_array_elements(p_claims)

    LOOP

        evidence := item -> 'evidence';

        IF jsonb_typeof(item)
            IS DISTINCT FROM 'object'

            OR jsonb_typeof(evidence)
                IS DISTINCT FROM 'object'

            OR COALESCE(
                item ->> 'validation_status',
                ''
            ) NOT IN (
                'source_matched',
                'requires_review'
            )

        THEN

            RAISE EXCEPTION
                'Invalid validated claim.';

        END IF;


        segment_idx :=
            (evidence ->> 'segment_index')::integer;

        quote_start :=
            (evidence ->> 'start_offset')::integer;

        quote_end :=
            (evidence ->> 'end_offset')::integer;

        quote_text :=
            evidence ->> 'quotation';


        IF segment_idx IS NULL

            OR segment_idx < 0

            OR segment_idx >= jsonb_array_length(
                run_record.source_segments
            )

        THEN

            RAISE EXCEPTION
                'Invalid source segment.';

        END IF;


        source_segment :=
            run_record.source_segments -> segment_idx;


        -- Independently verify exact character offsets

        IF quote_text IS NULL

            OR quote_text !~ '[^[:space:]]'

            OR quote_start IS NULL

            OR quote_end IS NULL

            OR quote_start < 0

            OR quote_end <= quote_start

            OR quote_end > char_length(
                source_segment ->> 'text'
            )

            OR quote_end - quote_start <>
                char_length(quote_text)

            OR substring(
                source_segment ->> 'text'
                FROM quote_start + 1
                FOR quote_end - quote_start
            ) IS DISTINCT FROM quote_text

            OR item ->> 'claim_text'
                IS DISTINCT FROM quote_text

        THEN

            RAISE EXCEPTION
                'Evidence offset validation failed.';

        END IF;


        -- Save the original claim

        INSERT INTO public.claims (

            run_id,

            document_id,

            user_id,

            claim_text,

            category,

            polarity,

            time_sensitive,

            validation_status,

            validation_reason

        )

        VALUES (

            run_record.id,

            run_record.document_id,

            run_record.user_id,

            quote_text,

            item ->> 'category',

            item ->> 'polarity',

            (item ->> 'time_sensitive')::boolean,

            item ->> 'validation_status',

            item ->> 'validation_reason'

        )

        RETURNING id INTO new_claim_id;


        -- Save the associated evidence

        INSERT INTO public.claim_evidence (

            claim_id,

            document_id,

            user_id,

            segment_index,

            source_type,

            source_number,

            quotation,

            start_offset,

            end_offset

        )

        VALUES (

            new_claim_id,

            run_record.document_id,

            run_record.user_id,

            segment_idx,

            evidence ->> 'source_type',

            (evidence ->> 'source_number')::integer,

            quote_text,

            quote_start,

            quote_end

        );


        saved_count := saved_count + 1;

    END LOOP;


    -- Preserve possible coverage limitations

    IF p_limited THEN

        run_record.limited_chunks :=
            array_append(
                run_record.limited_chunks,
                p_chunk_index
            );

    END IF;


    -- Determine processing status

    updated_status := 'processing';


    IF p_chunk_index + 1 =
        run_record.total_chunks

    THEN

        IF run_record.source_truncated

            OR cardinality(
                run_record.limited_chunks
            ) > 0

            OR (
                run_record.rejected_count
                + p_rejected_count
            ) > 0

        THEN

            updated_status := 'partial';

        ELSE

            updated_status := 'completed';

        END IF;

    END IF;


    -- Save processing progress atomically

    UPDATE public.claim_extraction_runs

    SET

        next_chunk_index = p_chunk_index + 1,

        claim_count = claim_count + saved_count,

        rejected_count =
            rejected_count + p_rejected_count,

        duplicate_count =
            duplicate_count + p_duplicate_count,

        limited_chunks =
            run_record.limited_chunks,

        processing_seconds =
            COALESCE(processing_seconds, 0)
            + p_processing_seconds,

        status = updated_status,

        error_message = NULL,

        completed_at = CASE

            WHEN updated_status = 'processing'

                THEN NULL

            ELSE now()

        END

    WHERE id = run_record.id;


    RETURN jsonb_build_object(

        'run_id', run_record.id,

        'status', updated_status,

        'saved_claims', saved_count,

        'next_chunk_index', p_chunk_index + 1,

        'total_chunks', run_record.total_chunks,

        'remaining_chunks',
            run_record.total_chunks
            - p_chunk_index - 1,

        'limited_chunks',
            run_record.limited_chunks

    );

END;

$$;


-- ========================================
-- 6. PROTECT DATABASE FUNCTIONS
-- ========================================

REVOKE ALL ON FUNCTION public.start_claim_run(
    UUID, UUID, TEXT, TEXT, TEXT,
    JSONB, TIMESTAMPTZ, BOOLEAN, INTEGER
)
FROM PUBLIC, anon, authenticated, service_role;


REVOKE ALL ON FUNCTION public.save_claim_chunk(
    UUID, UUID, INTEGER, JSONB,
    INTEGER, INTEGER, BOOLEAN, NUMERIC
)
FROM PUBLIC, anon, authenticated, service_role;


GRANT EXECUTE ON FUNCTION public.start_claim_run(
    UUID, UUID, TEXT, TEXT, TEXT,
    JSONB, TIMESTAMPTZ, BOOLEAN, INTEGER
)
TO service_role;


GRANT EXECUTE ON FUNCTION public.save_claim_chunk(
    UUID, UUID, INTEGER, JSONB,
    INTEGER, INTEGER, BOOLEAN, NUMERIC
)
TO service_role;


COMMIT;
