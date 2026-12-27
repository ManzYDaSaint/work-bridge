-- Employer CRM Leads table for Communications & Support Hub
create table if not exists public.employer_leads (
    id uuid primary key default gen_random_uuid(),
    company_name text not null,
    contact_name text not null,
    email text,
    phone text,
    website text,
    stage text not null default 'NEW' check (stage in ('NEW', 'CONTACTED', 'QUALIFIED', 'PROPOSAL', 'WON', 'LOST')),
    priority text not null default 'MEDIUM' check (priority in ('LOW', 'MEDIUM', 'HIGH')),
    tags text[] not null default '{}',
    internal_notes text not null default '',
    checklist jsonb not null default '{"verified": false, "pricing_sent": false, "demo_scheduled": false}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists idx_employer_leads_stage on public.employer_leads(stage);
create index if not exists idx_employer_leads_updated_at on public.employer_leads(updated_at desc);
