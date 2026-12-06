
BEGIN;

-- ========================================
-- DOCUMENT OWNERSHIP CONSTRAINT
-- ========================================

ALTER TABLE public.documents
ADD CONSTRAINT documents_id_user_id_unique
UNIQUE (id, user_id);


-- ========================================
-- DOCUMENT TEXT EXTRACTIONS
-- ========================================

CREATE TABLE public.document_extractions (

    document_id UUID PRIMARY KEY,

    user_id UUID NOT NULL
        DEFAULT auth.uid(),

    status TEXT NOT NULL
        CHECK (
            status IN (
                'completed',
                'no_text',
                'failed'
            )
        ),

    segments JSONB NOT NULL
        DEFAULT '[]'::jsonb
        CHECK (
            jsonb_typeof(segments) = 'array'
        ),

    character_count INTEGER NOT NULL
        DEFAULT 0
        CHECK (
            character_count
            BETWEEN 0 AND 1000000
        ),

    truncated BOOLEAN NOT NULL
        DEFAULT false,

    error_message TEXT
        CHECK (
            char_length(error_message) <= 2000
        ),

    extracted_at TIMESTAMPTZ NOT NULL
        DEFAULT now(),

    CONSTRAINT extraction_document_owner_fk
        FOREIGN KEY (document_id, user_id)
        REFERENCES public.documents(id, user_id)
        ON DELETE CASCADE,

    CONSTRAINT extraction_result_check
        CHECK (
            (
                status = 'completed'
                AND character_count > 0
                AND jsonb_array_length(segments) > 0
            )
            OR
            (
                status IN ('no_text', 'failed')
                AND character_count = 0
                AND segments = '[]'::jsonb
            )
        )

);


-- ========================================
-- DATABASE INDEXES
-- ========================================

CREATE INDEX document_extractions_user_id_idx
ON public.document_extractions(user_id);


-- ========================================
-- ROW LEVEL SECURITY
-- ========================================

ALTER TABLE public.document_extractions
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.document_extractions
FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE
ON public.document_extractions
TO authenticated;


-- ========================================
-- VIEW OWN EXTRACTIONS
-- ========================================

CREATE POLICY "View own extractions"
ON public.document_extractions
FOR SELECT
TO authenticated
USING (
    (SELECT auth.uid()) = user_id
);


-- ========================================
-- CREATE OWN EXTRACTIONS
-- ========================================

CREATE POLICY "Create own extractions"
ON public.document_extractions
FOR INSERT
TO authenticated
WITH CHECK (
    (SELECT auth.uid()) = user_id
);


-- ========================================
-- UPDATE OWN EXTRACTIONS
-- ========================================

CREATE POLICY "Update own extractions"
ON public.document_extractions
FOR UPDATE
TO authenticated
USING (
    (SELECT auth.uid()) = user_id
)
WITH CHECK (
    (SELECT auth.uid()) = user_id
);

COMMIT;
