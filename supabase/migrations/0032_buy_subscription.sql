-- TeachFlow 0032: teachers buy a subscription inside the app (payment by MIA transfer / bank transfer).
-- 1) billing_settings: the owner's payment details (name, MIA phone, IBAN), shown to teachers on /billing.
-- 2) plan_requests get the amount, a payment code (TF-12345) and the moment the teacher pressed "Am plătit".
--    Amount and code are always set by the database, never by the browser.
-- 3) The owner confirms a paid request in one click: the plan is extended by 1 month or 1 year.
-- `method` is ready for a card checkout (maib) later; today only 'transfer' is used.

-- 1) Payment details (one row) ----------------------------------------------------------------
create table if not exists public.billing_settings (
  id boolean primary key default true check (id),
  recipient_name text check (recipient_name is null or char_length(recipient_name) <= 120),
  mia_phone text check (mia_phone is null or char_length(mia_phone) <= 30),
  iban text check (iban is null or char_length(iban) <= 40),
  bank_name text check (bank_name is null or char_length(bank_name) <= 80),
  note text check (note is null or char_length(note) <= 500),
  updated_at timestamptz not null default now()
);

alter table public.billing_settings enable row level security;
drop policy if exists "billing_settings_read" on public.billing_settings;
-- Teachers only (students and parents never see the owner's account details).
create policy "billing_settings_read" on public.billing_settings for select to authenticated
  using (exists (select 1 from public.user_roles where user_id = (select auth.uid()) and role in ('teacher', 'admin')));
revoke all on public.billing_settings from anon, authenticated;
grant select on public.billing_settings to authenticated;

create or replace function public.admin_save_billing_settings(
  p_recipient text, p_phone text, p_iban text, p_bank text, p_note text
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'not_admin'; end if;
  insert into public.billing_settings (id, recipient_name, mia_phone, iban, bank_name, note, updated_at)
  values (true, nullif(trim(p_recipient), ''), nullif(trim(p_phone), ''), nullif(upper(replace(p_iban, ' ', '')), ''), nullif(trim(p_bank), ''), nullif(trim(p_note), ''), now())
  on conflict (id) do update set
    recipient_name = excluded.recipient_name, mia_phone = excluded.mia_phone, iban = excluded.iban,
    bank_name = excluded.bank_name, note = excluded.note, updated_at = now();
end $$;

-- 2) Prices (keep in sync with src/lib/plans.ts; tests/buy-subscription.test.ts checks it) -----
create or replace function private.plan_price(p_plan text, p_period text)
returns numeric language sql immutable set search_path = ''
as $$
  select (case p_plan
    when 'starter' then 149
    when 'pro' then 299
    when 'premium' then 499
    else null end) * (case p_period when 'year' then 10 else 1 end)
$$;

alter table public.plan_requests
  add column if not exists amount numeric(10,2),
  add column if not exists currency text not null default 'MDL',
  add column if not exists reference text,
  add column if not exists method text not null default 'transfer',
  add column if not exists paid_at timestamptz;

do $$ begin
  alter table public.plan_requests add constraint plan_requests_method_check check (method in ('transfer', 'maib'));
exception when duplicate_object then null; end $$;

create unique index if not exists plan_requests_reference on public.plan_requests(reference) where reference is not null;

-- Every new request: price from the plan, a fresh payment code, not paid yet.
create or replace function private.plan_request_defaults()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare code text;
begin
  new.amount := private.plan_price(new.plan_code, new.billing_period);
  if new.amount is null then raise exception 'invalid_plan'; end if;
  new.currency := 'MDL';
  new.method := 'transfer';
  new.paid_at := null;
  loop
    code := 'TF-' || lpad((floor(random() * 100000))::int::text, 5, '0');
    exit when not exists (select 1 from public.plan_requests where reference = code);
  end loop;
  new.reference := code;
  return new;
end $$;

drop trigger if exists plan_requests_defaults on public.plan_requests;
create trigger plan_requests_defaults before insert on public.plan_requests
  for each row execute function private.plan_request_defaults();

-- Teacher: "Am plătit" on their own open request.
create or replace function public.mark_plan_request_paid(p_request uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  update public.plan_requests set paid_at = coalesce(paid_at, now())
  where id = p_request and teacher_id = (select auth.uid()) and status = 'pending';
  if not found then raise exception 'request_not_found'; end if;
end $$;

-- 3) Owner: confirm the payment and extend the plan ------------------------------------------
create or replace function public.admin_confirm_plan_request(p_request uuid)
returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
  r public.plan_requests;
  s public.subscriptions;
  base timestamptz;
  new_end timestamptz;
begin
  if not private.is_admin() then raise exception 'not_admin'; end if;
  select * into r from public.plan_requests where id = p_request and status = 'pending' for update;
  if not found then raise exception 'request_not_found'; end if;

  select * into s from public.subscriptions where teacher_id = r.teacher_id;
  -- Renewing the same plan before it ends adds the time after the current end; otherwise it starts today.
  base := case
    when s.plan_code = r.plan_code and s.status in ('active', 'trialing') and s.current_period_end > now() then s.current_period_end
    else now() end;
  new_end := base + case r.billing_period when 'year' then interval '1 year' else interval '1 month' end;

  insert into public.subscriptions (teacher_id, plan_code, status, current_period_start, current_period_end, provider)
  values (r.teacher_id, r.plan_code, 'active', now(), new_end, r.method)
  on conflict (teacher_id) do update set
    plan_code = excluded.plan_code,
    status = 'active',
    current_period_start = case when public.subscriptions.plan_code = excluded.plan_code
                                then public.subscriptions.current_period_start else now() end,
    current_period_end = excluded.current_period_end,
    provider = excluded.provider;

  update public.plan_requests set status = 'done', handled_at = now(), paid_at = coalesce(paid_at, now()) where id = r.id;
  return new_end;
end $$;

-- Admin list: same as 0005 plus amount, payment code and "paid" time of the open request.
drop function if exists public.admin_list_teachers();
create function public.admin_list_teachers()
returns table (
  teacher_id uuid, full_name text, email text, created_at timestamptz,
  plan_code text, status public.subscription_status, current_period_end timestamptz,
  active_students bigint, request_id uuid, request_plan text, request_period text, request_note text, request_at timestamptz,
  request_amount numeric, request_reference text, request_paid_at timestamptz
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'not_admin'; end if;
  return query
    select u.id, p.full_name, u.email::text, u.created_at,
           s.plan_code, s.status, s.current_period_end,
           (select count(*) from public.students st where st.teacher_id = u.id and st.status = 'active'),
           r.id, r.plan_code, r.billing_period, r.note, r.created_at,
           r.amount, r.reference, r.paid_at
    from public.user_roles ur
    join auth.users u on u.id = ur.user_id
    left join public.profiles p on p.id = u.id
    left join public.subscriptions s on s.teacher_id = u.id
    left join public.plan_requests r on r.teacher_id = u.id and r.status = 'pending'
    where ur.role in ('teacher', 'admin')
    order by r.paid_at desc nulls last, r.created_at desc nulls last, u.created_at desc;
end $$;

revoke all on function public.admin_save_billing_settings(text, text, text, text, text) from public, anon;
revoke all on function public.mark_plan_request_paid(uuid) from public, anon;
revoke all on function public.admin_confirm_plan_request(uuid) from public, anon;
revoke all on function public.admin_list_teachers() from public, anon;
grant execute on function public.admin_save_billing_settings(text, text, text, text, text) to authenticated;
grant execute on function public.mark_plan_request_paid(uuid) to authenticated;
grant execute on function public.admin_confirm_plan_request(uuid) to authenticated;
grant execute on function public.admin_list_teachers() to authenticated;
