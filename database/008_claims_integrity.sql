
BEGIN;

-- ========================================
-- VERITY CLAIM AND EVIDENCE INTEGRITY
-- ========================================


-- ========================================
-- 1. PROTECT SOURCE SNAPSHOTS
-- ========================================

CREATE FUNCTION public.protect_claim_run_snapshot()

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
            'processing_seconds',
            'error_message',
            'completed_at'
        ]
    ) IS DISTINCT FROM (
        to_jsonb(OLD) - ARRAY[
            'status',
            'claim_count',
            'rejected_count',
            'processing_seconds',
            'error_message',
            'completed_at'
        ]
    )

    THEN

        RAISE EXCEPTION
            'Original claim run provenance cannot be modified.';

    END IF;

    RETURN NEW;

END;

$$;


CREATE TRIGGER protect_claim_run_snapshot_trigger

BEFORE UPDATE

ON public.claim_extraction_runs

FOR EACH ROW

EXECUTE FUNCTION
    public.protect_claim_run_snapshot();


-- ========================================
-- 2. PROTECT ORIGINAL CLAIMS
-- ========================================

CREATE FUNCTION public.protect_original_claim()

RETURNS trigger

LANGUAGE plpgsql

SET search_path = ''

AS $$

BEGIN

    IF (
        to_jsonb(NEW) - ARRAY[
            'validation_status',
            'validation_reason'
        ]
    ) IS DISTINCT FROM (
        to_jsonb(OLD) - ARRAY[
            'validation_status',
            'validation_reason'
        ]
    )

    THEN

        RAISE EXCEPTION
            'Original claim content cannot be modified.';

    END IF;

    RETURN NEW;

END;

$$;


CREATE TRIGGER protect_original_claim_trigger

BEFORE UPDATE

ON public.claims

FOR EACH ROW

EXECUTE FUNCTION
    public.protect_original_claim();


-- ========================================
-- 3. VALIDATE EVIDENCE REFERENCES
-- ========================================

CREATE FUNCTION public.validate_claim_evidence()

RETURNS trigger

LANGUAGE plpgsql

SET search_path = ''

AS $$

DECLARE

    saved_segments JSONB;

    selected_segment JSONB;

    segment_text TEXT;

BEGIN

    -- Retrieve the original source snapshot

    SELECT runs.source_segments

    INTO saved_segments

    FROM public.claims AS claims

    JOIN public.claim_extraction_runs AS runs

        ON runs.id = claims.run_id

        AND runs.document_id = claims.document_id

        AND runs.user_id = claims.user_id

    WHERE claims.id = NEW.claim_id

        AND claims.document_id = NEW.document_id

        AND claims.user_id = NEW.user_id;


    IF NOT FOUND THEN

        RAISE EXCEPTION
            'Associated claim or source snapshot not found.';

    END IF;


    -- Validate segment index

    IF NEW.segment_index IS NULL

        OR NEW.segment_index < 0

        OR NEW.segment_index >=
            jsonb_array_length(saved_segments)

    THEN

        RAISE EXCEPTION
            'Evidence segment index is invalid.';

    END IF;


    -- Retrieve referenced source segment

    selected_segment :=
        saved_segments -> NEW.segment_index;


    IF jsonb_typeof(selected_segment)
        IS DISTINCT FROM 'object'

    THEN

        RAISE EXCEPTION
            'Invalid source segment format.';

    END IF;


    -- Validate source type

    IF selected_segment ->> 'source_type'

        IS DISTINCT FROM NEW.source_type

    THEN

        RAISE EXCEPTION
            'Evidence source type does not match.';

    END IF;


    -- Validate source number

    IF selected_segment -> 'source_number'

        IS DISTINCT FROM
            to_jsonb(NEW.source_number)

    THEN

        RAISE EXCEPTION
            'Evidence source number does not match.';

    END IF;


    -- Validate source text

    IF jsonb_typeof(selected_segment -> 'text')

        IS DISTINCT FROM 'string'

    THEN

        RAISE EXCEPTION
            'Invalid source segment text.';

    END IF;

    segment_text :=
        selected_segment ->> 'text';


    -- Reject empty quotations

    IF NEW.quotation IS NULL

        OR NEW.quotation !~ '[^[:space:]]'

    THEN

        RAISE EXCEPTION
            'Evidence quotation cannot be empty.';

    END IF;


    -- Calculate exact quotation matching
    -- Never trust a supplied verification flag

    NEW.quotation_matched :=

        strpos(
            segment_text,
            NEW.quotation
        ) > 0;


    RETURN NEW;

END;

$$;


CREATE TRIGGER validate_claim_evidence_trigger

BEFORE INSERT OR UPDATE

ON public.claim_evidence

FOR EACH ROW

EXECUTE FUNCTION
    public.validate_claim_evidence();


-- ========================================
-- 4. RESTRICT DIRECT FUNCTION ACCESS
-- ========================================

REVOKE ALL ON FUNCTION
    public.protect_claim_run_snapshot()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
    public.protect_original_claim()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
    public.validate_claim_evidence()
FROM PUBLIC, anon, authenticated;


COMMIT;
