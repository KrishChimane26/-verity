
BEGIN;

-- ========================================
-- VERITY CLAIMS DATABASE SECURITY
-- ========================================


-- ========================================
-- 1. ENABLE ROW LEVEL SECURITY
-- ========================================

ALTER TABLE public.claim_extraction_runs
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.claims
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.claim_evidence
ENABLE ROW LEVEL SECURITY;


-- ========================================
-- 2. RESET PUBLIC ACCESS PRIVILEGES
-- ========================================

REVOKE ALL ON TABLE
    public.claim_extraction_runs,
    public.claims,
    public.claim_evidence
FROM PUBLIC, anon, authenticated;


-- ========================================
-- 3. AUTHENTICATED READ-ONLY ACCESS
-- ========================================

GRANT SELECT ON TABLE
    public.claim_extraction_runs,
    public.claims,
    public.claim_evidence
TO authenticated;


-- ========================================
-- 4. CLAIM EXTRACTION RUN POLICIES
-- ========================================

CREATE POLICY "Users can read own claim runs"

ON public.claim_extraction_runs

FOR SELECT

TO authenticated

USING (
    (SELECT auth.uid()) = user_id
);


-- ========================================
-- 5. CLAIM POLICIES
-- ========================================

CREATE POLICY "Users can read own claims"

ON public.claims

FOR SELECT

TO authenticated

USING (
    (SELECT auth.uid()) = user_id
);


-- ========================================
-- 6. EVIDENCE POLICIES
-- ========================================

CREATE POLICY "Users can read own claim evidence"

ON public.claim_evidence

FOR SELECT

TO authenticated

USING (
    (SELECT auth.uid()) = user_id
);


COMMIT;
