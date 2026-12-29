-- Sign-in for the /view-requirements panel. Run once in the Supabase SQL editor.
--
-- Dashboard settings (Authentication):
-- 1. Sign In / Providers: turn off "Allow new users to sign up", and set the
--    minimum password length to 12.
-- 2. URL Configuration: set Site URL to the live site, e.g. https://example.com
-- 3. Emails > SMTP Settings: add your own SMTP server. Supabase's built-in one
--    only delivers to members of your Supabase organisation.
-- 4. Emails > Templates: use these links.
--    Invite user:
--      <a href="{{ .SiteURL }}/view-requirements/reset-password?token_hash={{ .TokenHash }}&type=invite">Set your password</a>
--    Reset password:
--      <a href="{{ .SiteURL }}/view-requirements/reset-password?token_hash={{ .TokenHash }}&type=recovery">Set a new password</a>
--
-- To add someone: Authentication > Users > Add user > Send invitation, then
--   select public.set_panel_access('person@example.com', true);
-- To take access away, which works at once:
--   select public.set_panel_access('person@example.com', false);

create or replace function public.set_panel_access(member_email text, allowed boolean)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update auth.users
  set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
    || jsonb_build_object('requirements_panel', allowed)
  where lower(email) = lower(trim(member_email));
  if not found then
    raise exception 'No user with the email %. Invite them first.', member_email;
  end if;
  return format('%s: access %s', member_email, case when allowed then 'on' else 'off' end);
end;
$$;

revoke all on function public.set_panel_access(text, boolean)
  from public, anon, authenticated, service_role;

-- Sign-in and password attempts. Keys are hashes of an IP or email address.
create table if not exists public.panel_attempts (
  key text primary key,
  attempts integer not null,
  resets_at timestamptz not null
);

create index if not exists panel_attempts_resets_at_idx on public.panel_attempts (resets_at);

alter table public.panel_attempts enable row level security;
revoke all on public.panel_attempts from public, anon, authenticated;
grant select, insert, update, delete on public.panel_attempts to service_role;

-- Counts an attempt in one step, so simultaneous requests cannot slip past.
create or replace function public.panel_attempt_allowed(
  attempt_key text,
  attempt_limit integer,
  window_seconds integer
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  total integer;
begin
  insert into public.panel_attempts as existing (key, attempts, resets_at)
  values (attempt_key, 1, now() + make_interval(secs => window_seconds))
  on conflict (key) do update set
    attempts = case when existing.resets_at <= now() then 1 else existing.attempts + 1 end,
    resets_at = case
      when existing.resets_at <= now() then excluded.resets_at
      else existing.resets_at
    end
  returning attempts into total;

  -- Occasional clean-up; skips rows that another request is using.
  if random() < 0.02 then
    delete from public.panel_attempts
    where key in (
      select key from public.panel_attempts
      where resets_at < now() - interval '1 day'
      limit 500
      for update skip locked
    );
  end if;

  return total <= attempt_limit;
end;
$$;

revoke all on function public.panel_attempt_allowed(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.panel_attempt_allowed(text, integer, integer) to service_role;
