
BEGIN;

-- Allow users to upload files into their own projects

CREATE POLICY "Verity upload own files"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
    bucket_id = 'verity-documents'

    AND (storage.foldername(name))[1]
        = (SELECT auth.uid()::text)

    AND array_length(storage.foldername(name), 1) = 2

    AND EXISTS (
        SELECT 1
        FROM public.projects AS p
        WHERE p.id::text = (storage.foldername(name))[2]
        AND p.user_id = (SELECT auth.uid())
    )

    AND storage.filename(name) ~
        '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
);


-- Allow users to read and download their own files

CREATE POLICY "Verity read own files"
ON storage.objects
FOR SELECT
TO authenticated
USING (
    bucket_id = 'verity-documents'

    AND owner_id = (SELECT auth.uid()::text)

    AND (storage.foldername(name))[1]
        = (SELECT auth.uid()::text)
);


-- Allow users to delete their own files

CREATE POLICY "Verity delete own files"
ON storage.objects
FOR DELETE
TO authenticated
USING (
    bucket_id = 'verity-documents'

    AND owner_id = (SELECT auth.uid()::text)

    AND (storage.foldername(name))[1]
        = (SELECT auth.uid()::text)
);

COMMIT;
