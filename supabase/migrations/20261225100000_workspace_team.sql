-- Workspace team: a workspace owner can invite staff ("member" role) to answer the Inbox.
-- NOT applied yet. Existing owners keep exactly the access they have today.
--
-- An invite belongs to one email address. Only a signed-in user whose confirmed email matches
-- can see or accept it, so the invite link itself carries no secret.
--
-- Roles are per workspace (workspace_members.member_role), so one person can be the owner of their
-- own workspace and a member of someone else's. public.user_roles is for Zivofly admins only.

create table if not exists public.workspace_invites (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  invited_by uuid references auth.users(id) on delete set null,
  responded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  responded_at timestamptz
);

create unique index if not exists workspace_invites_one_pending
  on public.workspace_invites (workspace_id, email) where status = 'pending';
create index if not exists workspace_invites_email_pending
  on public.workspace_invites (email) where status = 'pending';

-- No direct access from the app: everything goes through the functions below.
alter table public.workspace_invites enable row level security;
revoke all on public.workspace_invites from anon, authenticated;

-- A member can read their own membership row (before, only owners could).
drop policy if exists workspace_members_select_own on public.workspace_members;
create policy workspace_members_select_own on public.workspace_members
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Staff answer chats but must not be able to erase them: only the owner can delete a conversation.
drop policy if exists conversations_delete_member on public.conversations;
drop policy if exists conversations_delete_owner on public.conversations;
create policy conversations_delete_owner on public.conversations
  for delete to authenticated
  using (public.is_workspace_owner(workspace_id));

-- The signed-in user's email, only when it has been confirmed.
create or replace function private.current_confirmed_email()
returns text language sql stable security definer set search_path to '' as $$
  select lower(btrim(u.email)) from auth.users u
  where u.id = (select auth.uid()) and u.email_confirmed_at is not null;
$$;

-- Runs for every new account (email or Google). Before, it always made the person an owner. Now an
-- invited person gets only a profile: they join the team as a member, or choose to create their own
-- workspace later. Everyone else gets a workspace exactly as before.
create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path to '' as $$
declare
  v_name text;
  v_workspace_id uuid;
begin
  v_name := coalesce(
    nullif(new.raw_user_meta_data ->> 'business_name', ''),
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    nullif(new.raw_user_meta_data ->> 'name', ''),
    'My Workspace'
  );

  insert into public.profiles(id, email, full_name, business_name)
  values (
    new.id,
    new.email,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      nullif(new.raw_user_meta_data ->> 'name', ''),
      ''
    ),
    coalesce(nullif(new.raw_user_meta_data ->> 'business_name', ''), '')
  )
  on conflict (id) do update
  set email = excluded.email, updated_at = now();

  if exists (
    select 1 from public.workspace_invites i
    join public.workspaces w on w.id = i.workspace_id and w.status = 'active'
    where i.email = lower(btrim(new.email)) and i.status = 'pending' and i.expires_at > now()
  ) then
    return new;
  end if;

  insert into public.workspaces(name, owner_user_id)
  values (v_name, new.id)
  returning id into v_workspace_id;

  insert into public.workspace_members(workspace_id, user_id, member_role)
  values (v_workspace_id, new.id, 'owner');

  insert into public.token_wallets(workspace_id)
  values (v_workspace_id)
  on conflict (workspace_id) do nothing;

  return new;
end;
$$;

-- For someone who has no workspace of their own yet. Returns the existing one if there is one.
create or replace function public.create_my_workspace()
returns uuid language plpgsql security definer set search_path to '' as $$
declare
  v_user_id uuid := (select auth.uid());
  v_workspace_id uuid;
begin
  if private.current_confirmed_email() is null then
    raise exception 'Confirm your email address first.' using errcode = '42501';
  end if;
  insert into public.workspaces(name, owner_user_id)
  select coalesce(
    (select nullif(btrim(p.business_name), '') from public.profiles p where p.id = v_user_id),
    'My Workspace'
  ), v_user_id
  on conflict (owner_user_id) do nothing
  returning id into v_workspace_id;
  if v_workspace_id is null then
    select w.id into v_workspace_id from public.workspaces w where w.owner_user_id = v_user_id;
    return v_workspace_id;
  end if;
  insert into public.workspace_members(workspace_id, user_id, member_role)
  values (v_workspace_id, v_user_id, 'owner');
  insert into public.token_wallets(workspace_id)
  values (v_workspace_id)
  on conflict (workspace_id) do nothing;
  return v_workspace_id;
end;
$$;

-- Every workspace the signed-in user can open. in_use: it already has an agent or a channel.
create or replace function public.list_my_workspaces()
returns table (workspace_id uuid, name text, member_role text, in_use boolean, joined_at timestamptz)
language sql stable security definer set search_path to '' as $$
  select w.id, w.name, wm.member_role,
    exists (select 1 from public.agents a where a.workspace_id = w.id)
      or exists (select 1 from public.channel_connections c where c.workspace_id = w.id),
    wm.created_at
  from public.workspace_members wm
  join public.workspaces w on w.id = wm.workspace_id
  where wm.user_id = (select auth.uid()) and w.status = 'active'
  order by (wm.member_role = 'owner') desc, wm.created_at;
$$;

create or replace function public.list_workspace_members(p_workspace_id uuid)
returns table (user_id uuid, full_name text, email text, member_role text, joined_at timestamptz)
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.is_workspace_owner(p_workspace_id) then
    raise exception 'Only the workspace owner can see the team.' using errcode = '42501';
  end if;
  return query
    select wm.user_id, p.full_name, u.email::text, wm.member_role, wm.created_at
    from public.workspace_members wm
    join auth.users u on u.id = wm.user_id
    left join public.profiles p on p.id = wm.user_id
    where wm.workspace_id = p_workspace_id
    order by (wm.member_role = 'owner') desc, wm.created_at;
end;
$$;

create or replace function public.list_workspace_invites(p_workspace_id uuid)
returns table (invite_id uuid, email text, expires_at timestamptz)
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.is_workspace_owner(p_workspace_id) then
    raise exception 'Only the workspace owner can see invites.' using errcode = '42501';
  end if;
  return query
    select i.id, i.email, i.expires_at from public.workspace_invites i
    where i.workspace_id = p_workspace_id and i.status = 'pending' and i.expires_at > now()
    order by i.created_at;
end;
$$;

-- Creates an invite, or renews the pending one for the same email.
create or replace function public.create_workspace_invite(p_workspace_id uuid, p_email text)
returns uuid language plpgsql security definer set search_path to '' as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_id uuid;
begin
  if not public.is_workspace_owner(p_workspace_id) then
    raise exception 'Only the workspace owner can invite people.' using errcode = '42501';
  end if;
  if length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Enter a valid email address.' using errcode = '22023';
  end if;
  -- One invite at a time per workspace, so the team limit below holds.
  perform 1 from public.workspaces where id = p_workspace_id for update;
  if exists (
    select 1 from public.workspace_members wm join auth.users u on u.id = wm.user_id
    where wm.workspace_id = p_workspace_id and lower(btrim(u.email)) = v_email
  ) then
    raise exception 'This person is already in your team.' using errcode = '23505';
  end if;
  if (select count(*) from public.workspace_members where workspace_id = p_workspace_id)
     + (select count(*) from public.workspace_invites
        where workspace_id = p_workspace_id and status = 'pending' and expires_at > now() and email <> v_email)
     >= 25 then
    raise exception 'A team can have up to 25 people.' using errcode = '54000';
  end if;
  insert into public.workspace_invites as i (workspace_id, email, invited_by)
  values (p_workspace_id, v_email, (select auth.uid()))
  on conflict (workspace_id, email) where status = 'pending'
  do update set expires_at = excluded.expires_at, invited_by = excluded.invited_by
  returning i.id into v_id;
  return v_id;
end;
$$;

create or replace function public.cancel_workspace_invite(p_invite_id uuid)
returns void language plpgsql security definer set search_path to '' as $$
begin
  update public.workspace_invites i set status = 'cancelled', responded_at = now()
  where i.id = p_invite_id and i.status = 'pending' and public.is_workspace_owner(i.workspace_id);
  if not found then
    raise exception 'This invite is no longer open.' using errcode = 'P0002';
  end if;
end;
$$;

-- Open invites sent to the signed-in user's confirmed email.
create or replace function public.list_my_workspace_invites()
returns table (invite_id uuid, workspace_name text, invited_by_name text, expires_at timestamptz)
language sql stable security definer set search_path to '' as $$
  select i.id, w.name, coalesce(p.full_name, ''), i.expires_at
  from public.workspace_invites i
  join public.workspaces w on w.id = i.workspace_id and w.status = 'active'
  left join public.profiles p on p.id = i.invited_by
  where i.status = 'pending' and i.expires_at > now()
    and i.email = private.current_confirmed_email()
  order by i.created_at;
$$;

-- Accept or decline. Returns the workspace id.
create or replace function public.respond_to_workspace_invite(p_invite_id uuid, p_accept boolean)
returns uuid language plpgsql security definer set search_path to '' as $$
declare
  v_workspace_id uuid;
begin
  if p_accept is null then
    raise exception 'Choose accept or decline.' using errcode = '22023';
  end if;
  update public.workspace_invites i
  set status = case when p_accept then 'accepted' else 'declined' end,
      responded_at = now(), responded_by = (select auth.uid())
  from public.workspaces w
  where i.id = p_invite_id and i.status = 'pending' and i.expires_at > now()
    and i.email = private.current_confirmed_email()
    and w.id = i.workspace_id and w.status = 'active'
  returning i.workspace_id into v_workspace_id;
  if v_workspace_id is null then
    raise exception 'This invite is no longer open. Ask the owner to invite you again.' using errcode = 'P0002';
  end if;
  if p_accept then
    insert into public.workspace_members (workspace_id, user_id, member_role)
    values (v_workspace_id, (select auth.uid()), 'member')
    on conflict (workspace_id, user_id) do nothing;
  end if;
  return v_workspace_id;
end;
$$;

-- The owner removes a staff member. The owner can never be removed.
create or replace function public.remove_workspace_member(p_workspace_id uuid, p_user_id uuid)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if not public.is_workspace_owner(p_workspace_id) then
    raise exception 'Only the workspace owner can remove people.' using errcode = '42501';
  end if;
  delete from public.workspace_members
  where workspace_id = p_workspace_id and user_id = p_user_id and member_role <> 'owner';
  if not found then
    raise exception 'This person is not a staff member of your team.' using errcode = 'P0002';
  end if;
end;
$$;

-- A staff member leaves. An owner cannot leave their own workspace.
create or replace function public.leave_workspace(p_workspace_id uuid)
returns void language plpgsql security definer set search_path to '' as $$
begin
  delete from public.workspace_members
  where workspace_id = p_workspace_id and user_id = (select auth.uid()) and member_role <> 'owner';
  if not found then
    raise exception 'You are not a staff member of this team.' using errcode = 'P0002';
  end if;
end;
$$;

-- Signed-in users only.
do $$
declare f text;
begin
  foreach f in array array[
    'public.create_my_workspace()',
    'public.list_my_workspaces()',
    'public.list_workspace_members(uuid)',
    'public.list_workspace_invites(uuid)',
    'public.create_workspace_invite(uuid, text)',
    'public.cancel_workspace_invite(uuid)',
    'public.list_my_workspace_invites()',
    'public.respond_to_workspace_invite(uuid, boolean)',
    'public.remove_workspace_member(uuid, uuid)',
    'public.leave_workspace(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke all on function private.current_confirmed_email() from public, anon, authenticated;
