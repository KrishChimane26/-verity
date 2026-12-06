
BEGIN;

-- Ensure documents belong to the correct project owner

ALTER TABLE public.projects
ADD CONSTRAINT projects_id_user_id_unique
UNIQUE (id, user_id);


-- Create documents table

CREATE TABLE public.documents (

    id UUID PRIMARY KEY,

    project_id UUID NOT NULL,

    user_id UUID NOT NULL DEFAULT auth.uid(),

    name TEXT NOT NULL
        CHECK (
            char_length(trim(name))
            BETWEEN 1 AND 255
        ),

    storage_path TEXT NOT NULL UNIQUE,

    size_bytes BIGINT NOT NULL
        CHECK (
            size_bytes BETWEEN 1 AND 10000000
        ),

    mime_type TEXT NOT NULL
        DEFAULT 'application/octet-stream',

    created_at TIMESTAMPTZ NOT NULL
        DEFAULT now(),

    CONSTRAINT documents_project_owner_fk
        FOREIGN KEY (project_id, user_id)
        REFERENCES public.projects(id, user_id)
        ON DELETE RESTRICT,

    CONSTRAINT documents_storage_path_check
        CHECK (
            storage_path =
                user_id::text || '/' ||
                project_id::text || '/' ||
                id::text
        )

);


-- Create indexes

CREATE INDEX documents_project_id_idx
ON public.documents(project_id);

CREATE INDEX documents_user_id_idx
ON public.documents(user_id);


-- Enable Row Level Security

ALTER TABLE public.documents
ENABLE ROW LEVEL SECURITY;


-- Configure database permissions

REVOKE ALL ON public.documents
FROM anon, authenticated;

GRANT SELECT, INSERT, DELETE
ON public.documents
TO authenticated;


-- Allow users to view their own documents

CREATE POLICY "View own documents"
ON public.documents
FOR SELECT
TO authenticated
USING (
    auth.uid() = user_id
);


-- Allow users to create their own documents

CREATE POLICY "Create own documents"
ON public.documents
FOR INSERT
TO authenticated
WITH CHECK (
    auth.uid() = user_id
);


-- Allow users to delete their own documents

CREATE POLICY "Delete own documents"
ON public.documents
FOR DELETE
TO authenticated
USING (
    auth.uid() = user_id
);

COMMIT;
