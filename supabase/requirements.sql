-- Storage for the /view-requirements panel. Run once in the Supabase SQL editor.
-- Row-level security is on with no policies, so only the server
-- (SUPABASE_SERVICE_ROLE_KEY) can read or write this data.

create table if not exists public.job_requirements (
  id uuid primary key default gen_random_uuid(),
  company text not null,
  contact_name text,
  contact_email text,
  description text not null default '',
  files jsonb not null default '[]'::jsonb,
  source text not null default 'client' check (source in ('client', 'team')),
  status text not null default 'open' check (status in ('open', 'closed')),
  roles jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.requirement_resumes (
  id uuid primary key default gen_random_uuid(),
  requirement_id uuid not null references public.job_requirements (id) on delete cascade,
  file jsonb not null,
  content_hash text not null,
  status text not null default 'pending' check (status in ('pending', 'done', 'failed')),
  score integer check (score between 0 and 100),
  analysis jsonb,
  error text,
  decision text not null default 'new' check (decision in ('new', 'shortlisted', 'rejected')),
  created_at timestamptz not null default now(),
  unique (requirement_id, content_hash)
);

create index if not exists job_requirements_created_at_idx
  on public.job_requirements (created_at desc);

alter table public.job_requirements enable row level security;
alter table public.requirement_resumes enable row level security;

grant all on public.job_requirements, public.requirement_resumes to service_role;

insert into storage.buckets (id, name, public)
values ('requirement-documents', 'requirement-documents', false)
on conflict (id) do nothing;
