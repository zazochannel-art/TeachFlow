-- TeachFlow 0030: the admin role (manual subscriptions page) belongs to the owner's account only.
-- 1) private.is_admin() also checks the e-mail, so admin RPCs and RLS reject anyone else.
-- 2) A trigger on user_roles refuses the 'admin' role for any other account.
-- 3) One-time cleanup: any other admin row goes back to 'teacher'.

create or replace function private.owner_admin_email()
returns text language sql immutable set search_path = ''
as $$ select 'igor.gratii.99@mail.ru'::text $$;

create or replace function private.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles r
    join auth.users u on u.id = r.user_id
    where r.user_id = (select auth.uid())
      and r.role = 'admin'
      and lower(u.email) = private.owner_admin_email()
  )
$$;

grant execute on function private.is_admin() to authenticated;

create or replace function private.guard_admin_role()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.role = 'admin' and not exists (
    select 1 from auth.users u where u.id = new.user_id and lower(u.email) = private.owner_admin_email()
  ) then
    raise exception 'admin_owner_only';
  end if;
  return new;
end $$;

drop trigger if exists user_roles_admin_owner_only on public.user_roles;
create trigger user_roles_admin_owner_only
  before insert or update of role, user_id on public.user_roles
  for each row execute function private.guard_admin_role();

update public.user_roles r
set role = 'teacher'
where r.role = 'admin'
  and not exists (
    select 1 from auth.users u where u.id = r.user_id and lower(u.email) = private.owner_admin_email()
  );
