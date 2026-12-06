
BEGIN;

ALTER POLICY "Verity upload own files"
ON storage.objects
TO authenticated
WITH CHECK (

    bucket_id = 'verity-documents'

    AND (storage.foldername(name))[1]
        = (SELECT auth.uid()::text)

    AND array_length(
        storage.foldername(name), 1
    ) = 2

    AND EXISTS (
        SELECT 1
        FROM public.projects AS p
        WHERE p.id::text =
            (storage.foldername(storage.objects.name))[2]
        AND p.user_id = (SELECT auth.uid())
    )

    AND storage.filename(name) ~
        '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
);

COMMIT;
