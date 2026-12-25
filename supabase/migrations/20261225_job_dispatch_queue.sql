-- Job Dispatch Queue for sequential domain classification & match dispatch
CREATE TABLE IF NOT EXISTS public.job_dispatch_queue (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id uuid NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
    status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED')),
    attempts integer NOT NULL DEFAULT 0,
    last_error text,
    locked_at timestamptz,
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Prevent duplicate active queue entries for the same job
CREATE UNIQUE INDEX IF NOT EXISTS idx_job_dispatch_queue_active_job
    ON public.job_dispatch_queue (job_id)
    WHERE status IN ('PENDING', 'PROCESSING');

-- Fast lookup for oldest PENDING jobs and stale PROCESSING locks
CREATE INDEX IF NOT EXISTS idx_job_dispatch_queue_status_created
    ON public.job_dispatch_queue (status, created_at ASC);
