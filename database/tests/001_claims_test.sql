
BEGIN;

-- ========================================
-- VERITY CLAIMS DATABASE TESTS
-- All test changes are rolled back
-- ========================================

DO $$

DECLARE

    test_document UUID;
    owner_id UUID;
    other_user UUID;

    test_run UUID;
    test_claim UUID;
    test_evidence UUID;

    matched BOOLEAN;

BEGIN

    -- Find an existing document

    SELECT id, user_id
    INTO test_document, owner_id
    FROM public.documents
    ORDER BY created_at
    LIMIT 1;

    IF test_document IS NULL THEN

        RAISE EXCEPTION
            'Upload a sample document before testing.';

    END IF;


    -- Find another account

    SELECT id
    INTO other_user
    FROM auth.users
    WHERE id <> owner_id
    LIMIT 1;

    IF other_user IS NULL THEN

        RAISE EXCEPTION
            'A second test account is required.';

    END IF;


    -- ========================================
    -- CREATE TEMPORARY EXTRACTION RUN
    -- ========================================

    INSERT INTO public.claim_extraction_runs (

        document_id,
        user_id,
        model,
        source_hash,
        segments_hash,
        source_segments,
        source_extracted_at

    )

    VALUES (

        test_document,
        owner_id,
        'qwen3:1.7b',
        repeat('a', 64),
        repeat('b', 64),

        '[
            {
                "source_type": "slide",
                "source_number": 1,
                "text": "A queue follows the FIFO principle."
            }
        ]'::jsonb,

        now()

    )

    RETURNING id INTO test_run;


    -- ========================================
    -- CREATE TEMPORARY CLAIM
    -- ========================================

    INSERT INTO public.claims (

        run_id,
        document_id,
        user_id,
        claim_text,
        category,
        polarity

    )

    VALUES (

        test_run,
        test_document,
        owner_id,
        'A queue follows the FIFO principle.',
        'definitional',
        'affirmative'

    )

    RETURNING id INTO test_claim;


    -- ========================================
    -- TEST 1: VALID QUOTATION
    -- ========================================

    INSERT INTO public.claim_evidence (

        claim_id,
        document_id,
        user_id,
        segment_index,
        source_type,
        source_number,
        quotation,
        quotation_matched

    )

    VALUES (

        test_claim,
        test_document,
        owner_id,
        0,
        'slide',
        1,
        'A queue follows the FIFO principle.',
        false

    )

    RETURNING id, quotation_matched
    INTO test_evidence, matched;

    IF matched IS DISTINCT FROM true THEN

        RAISE EXCEPTION
            'TEST FAILED: Valid quotation';

    END IF;

    RAISE NOTICE
        'PASS: Valid quotation matched.';


    -- ========================================
    -- TEST 2: INVENTED QUOTATION
    -- ========================================

    INSERT INTO public.claim_evidence (

        claim_id,
        document_id,
        user_id,
        segment_index,
        source_type,
        source_number,
        quotation,
        quotation_matched

    )

    VALUES (

        test_claim,
        test_document,
        owner_id,
        0,
        'slide',
        1,
        'A queue follows the LIFO principle.',
        true

    )

    RETURNING quotation_matched INTO matched;

    IF matched IS DISTINCT FROM false THEN

        RAISE EXCEPTION
            'TEST FAILED: Invented quotation';

    END IF;

    RAISE NOTICE
        'PASS: Invented quotation marked unmatched.';


    -- ========================================
    -- TEST 3: INCORRECT SOURCE LOCATION
    -- ========================================

    BEGIN

        UPDATE public.claim_evidence
        SET source_number = 99
        WHERE id = test_evidence;

        RAISE EXCEPTION
            'TEST FAILED: Invalid source accepted';

    EXCEPTION

        WHEN raise_exception THEN

            IF SQLERRM <>
                'Evidence source number does not match.'
            THEN

                RAISE;

            END IF;

    END;

    RAISE NOTICE
        'PASS: Incorrect source location rejected.';


    -- ========================================
    -- TEST 4: ORIGINAL CLAIM PROTECTION
    -- ========================================

    BEGIN

        UPDATE public.claims

        SET claim_text =
            'A queue follows the LIFO principle.'

        WHERE id = test_claim;

        RAISE EXCEPTION
            'TEST FAILED: Original claim modified';

    EXCEPTION

        WHEN raise_exception THEN

            IF SQLERRM <>
                'Original claim content cannot be modified.'
            THEN

                RAISE;

            END IF;

    END;

    RAISE NOTICE
        'PASS: Original claim protected.';


    -- ========================================
    -- TEST 5: SOURCE SNAPSHOT PROTECTION
    -- ========================================

    BEGIN

        UPDATE public.claim_extraction_runs

        SET source_hash = repeat('c', 64)

        WHERE id = test_run;

        RAISE EXCEPTION
            'TEST FAILED: Source snapshot modified';

    EXCEPTION

        WHEN raise_exception THEN

            IF SQLERRM <>
                'Original claim run provenance cannot be modified.'
            THEN

                RAISE;

            END IF;

    END;

    RAISE NOTICE
        'PASS: Source snapshot protected.';


    -- ========================================
    -- TEST 6: CROSS-ACCOUNT RELATIONSHIPS
    -- ========================================

    BEGIN

        INSERT INTO public.claims (

            run_id,
            document_id,
            user_id,
            claim_text,
            category

        )

        VALUES (

            test_run,
            test_document,
            other_user,
            'Invalid ownership test.',
            'other'

        );

        RAISE EXCEPTION
            'TEST FAILED: Invalid ownership accepted';

    EXCEPTION

        WHEN foreign_key_violation THEN

            NULL;

    END;

    RAISE NOTICE
        'PASS: Cross-account relationship rejected.';


    -- Preserve temporary identifiers
    -- for the remaining tests

    PERFORM set_config(
        'verity.test_owner',
        owner_id::text,
        true
    );

    PERFORM set_config(
        'verity.test_other_user',
        other_user::text,
        true
    );

    PERFORM set_config(
        'verity.test_run',
        test_run::text,
        true
    );

    PERFORM set_config(
        'verity.test_claim',
        test_claim::text,
        true
    );

END;

$$;


-- ========================================
-- TEST 7: OWNER READ ACCESS
-- ========================================

SET LOCAL ROLE authenticated;

SELECT set_config(
    'request.jwt.claim.sub',
    current_setting('verity.test_owner'),
    true
);

DO $$

BEGIN

    IF NOT EXISTS (

        SELECT 1
        FROM public.claim_extraction_runs

        WHERE id =
            current_setting('verity.test_run')::uuid

    ) OR NOT EXISTS (

        SELECT 1
        FROM public.claims

        WHERE id =
            current_setting('verity.test_claim')::uuid

    ) OR NOT EXISTS (

        SELECT 1
        FROM public.claim_evidence

        WHERE claim_id =
            current_setting('verity.test_claim')::uuid

    ) THEN

        RAISE EXCEPTION
            'TEST FAILED: Owner read access';

    END IF;

    RAISE NOTICE
        'PASS: Owner can read claims and evidence.';

END;

$$;


-- ========================================
-- TEST 8: CROSS-ACCOUNT READ PROTECTION
-- ========================================

SELECT set_config(
    'request.jwt.claim.sub',
    current_setting('verity.test_other_user'),
    true
);

DO $$

BEGIN

    IF EXISTS (

        SELECT 1
        FROM public.claim_extraction_runs

        WHERE id =
            current_setting('verity.test_run')::uuid

    ) OR EXISTS (

        SELECT 1
        FROM public.claims

        WHERE id =
            current_setting('verity.test_claim')::uuid

    ) OR EXISTS (

        SELECT 1
        FROM public.claim_evidence

        WHERE claim_id =
            current_setting('verity.test_claim')::uuid

    ) THEN

        RAISE EXCEPTION
            'TEST FAILED: Cross-account access';

    END IF;

    RAISE NOTICE
        'PASS: Cross-account read access blocked.';

END;

$$;


-- ========================================
-- TEST 9: DIRECT WRITE PROTECTION
-- ========================================

SELECT set_config(
    'request.jwt.claim.sub',
    current_setting('verity.test_owner'),
    true
);

DO $$

DECLARE

    table_name TEXT;

BEGIN

    FOREACH table_name IN ARRAY ARRAY[

        'claim_extraction_runs',
        'claims',
        'claim_evidence'

    ]

    LOOP

        IF has_table_privilege(
            'authenticated',
            'public.' || table_name,
            'INSERT'
        )

        OR has_table_privilege(
            'authenticated',
            'public.' || table_name,
            'UPDATE'
        )

        OR has_table_privilege(
            'authenticated',
            'public.' || table_name,
            'DELETE'
        )

        OR has_table_privilege(
            'anon',
            'public.' || table_name,
            'SELECT'
        )

        THEN

            RAISE EXCEPTION
                'TEST FAILED: Invalid privileges';

        END IF;

    END LOOP;

    BEGIN

        UPDATE public.claims

        SET validation_status = 'source_matched'

        WHERE id =
            current_setting('verity.test_claim')::uuid;

        RAISE EXCEPTION
            'TEST FAILED: User modified validation status';

    EXCEPTION

        WHEN insufficient_privilege THEN

            NULL;

    END;

    RAISE NOTICE
        'PASS: Direct user writes blocked.';

    RAISE NOTICE
        'PASS: Anonymous reads prohibited.';

END;

$$;


-- ========================================
-- TEST 10: CASCADE DELETE
-- ========================================

RESET ROLE;

DO $$

BEGIN

    DELETE FROM public.claim_extraction_runs

    WHERE id =
        current_setting('verity.test_run')::uuid;

    IF EXISTS (

        SELECT 1
        FROM public.claims

        WHERE id =
            current_setting('verity.test_claim')::uuid

    ) OR EXISTS (

        SELECT 1
        FROM public.claim_evidence

        WHERE claim_id =
            current_setting('verity.test_claim')::uuid

    ) THEN

        RAISE EXCEPTION
            'TEST FAILED: Cascade deletion';

    END IF;

    RAISE NOTICE
        'PASS: Cascade deletion successful.';

END;

$$;


-- ========================================
-- ROLLBACK ALL TEMPORARY DATA
-- ========================================

ROLLBACK;

SELECT
    'ALL CLAIMS DATABASE TESTS PASSED'
    AS result;
