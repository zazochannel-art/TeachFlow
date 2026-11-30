-- TeachFlow 0026: clean-up after going web-only, and a sign-up form that bots cannot call directly.
--
-- 1. The Android app is gone (PR #43), so its push table and the function that filled it go too.
--    Until now any signed-in account could still write rows into that unused table.
--
-- 2. The public sign-up (/p/<slug>) no longer opens to anyone on the internet. Before, visitors'
--    browsers could call public_signup straight through the Supabase API, which skipped the hidden
--    bot field and could use up a teacher's 60 requests a day. Now only the site's server may call it
--    (service role), after its own checks (Cloudflare Turnstile when it is set up). The server also
--    passes a hash of the visitor's address, so one address can send at most 5 requests a day across
--    all teachers. The address itself is never stored.
--
-- Safe to run more than once.

-- 1. Android push leftovers.
drop function if exists public.save_native_push_token(text, text, text);
drop table if exists public.native_push_tokens;

-- 2. Public sign-up: server only, limited per visitor address.
alter table public.signup_requests add column if not exists ip_hash text;
create index if not exists signup_requests_ip_idx on public.signup_requests(ip_hash, created_at) where ip_hash is not null;

drop function if exists public.public_signup(text, text, text, text, uuid, text, text);

create or replace function public.public_signup(
  p_slug text, p_name text, p_email text, p_phone text, p_course_id uuid, p_student_name text, p_message text,
  p_ip_hash text default null
)
returns uuid language plpgsql volatile security definer set search_path = ''
as $$
declare
  tid uuid;
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_name text := btrim(coalesce(p_name, ''));
  v_ip text := nullif(left(btrim(coalesce(p_ip_hash, '')), 64), '');
begin
  select tp.user_id into tid from public.teacher_profiles tp
  where tp.public_enabled and tp.public_slug = lower(btrim(p_slug));
  if tid is null then raise exception 'page_not_found'; end if;
  if char_length(v_name) < 2 or char_length(v_name) > 120 then raise exception 'invalid_name'; end if;
  if v_email is null and v_phone is null then raise exception 'contact_required'; end if;
  if v_email is not null and (v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 200) then raise exception 'invalid_email'; end if;
  if v_phone is not null and (v_phone !~ '^[0-9+() .-]{6,40}$') then raise exception 'invalid_phone'; end if;
  if p_course_id is not null and not exists (
    select 1 from public.courses c where c.id = p_course_id and c.teacher_id = tid and c.is_active and c.is_public
  ) then raise exception 'invalid_course'; end if;

  -- Flood protection: one visitor address at most 5 requests a day (all teachers together), the same
  -- contact at most 3 times a day, and at most 60 requests a day per teacher.
  if v_ip is not null and (select count(*) from public.signup_requests r
      where r.ip_hash = v_ip and r.created_at > now() - interval '1 day') >= 5
  then raise exception 'too_many'; end if;
  if (select count(*) from public.signup_requests r
      where r.teacher_id = tid and r.created_at > now() - interval '1 day'
        and ((v_email is not null and r.email = v_email) or (v_phone is not null and r.phone = v_phone))) >= 3
  then raise exception 'too_many'; end if;
  if (select count(*) from public.signup_requests r where r.teacher_id = tid and r.created_at > now() - interval '1 day') >= 60
  then raise exception 'too_many'; end if;

  insert into public.signup_requests (teacher_id, course_id, name, student_name, email, phone, message, ip_hash)
  values (tid, p_course_id, v_name, nullif(left(btrim(coalesce(p_student_name, '')), 120), ''), v_email, v_phone,
          nullif(left(btrim(coalesce(p_message, '')), 1000), ''), v_ip);
  return tid;
end;
$$;
revoke all on function public.public_signup(text, text, text, text, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.public_signup(text, text, text, text, uuid, text, text, text) to service_role;
