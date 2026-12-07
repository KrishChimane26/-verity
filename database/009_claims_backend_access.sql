BEGIN;

REVOKE ALL ON TABLE
    public.claim_extraction_runs,
    public.claims,
    public.claim_evidence
FROM service_role;

GRANT SELECT ON TABLE
    public.claim_extraction_runs,
    public.claims,
    public.claim_evidence
TO service_role;

COMMIT;