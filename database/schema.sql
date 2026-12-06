
BEGIN;

CREATE TABLE public.projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL
        DEFAULT auth.uid()
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    name TEXT NOT NULL
        CHECK (char_length(trim(name)) BETWEEN 1 AND 100),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX projects_user_id_idx
ON public.projects(user_id);

-- Enable Row Level Security

ALTER TABLE public.projects
ENABLE ROW LEVEL SECURITY;

-- Restrict table permissions

REVOKE ALL ON public.projects FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.projects TO authenticated;

-- Users can view their own projects

CREATE POLICY "View own projects"
ON public.projects
FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

-- Users can create their own projects

CREATE POLICY "Create own projects"
ON public.projects
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

-- Users can update their own projects

CREATE POLICY "Update own projects"
ON public.projects
FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

-- Users can delete their own projects

CREATE POLICY "Delete own projects"
ON public.projects
FOR DELETE
TO authenticated
USING (auth.uid() = user_id);

COMMIT;
