-- A business must have a name before it invites people, and can have a picture.
-- Run after 20261225100000_workspace_team.sql. Safe to run twice.

-- Path of the picture inside the public bucket below. It can only point to the workspace's own folder.
alter table public.workspaces add column if not exists logo_path text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'workspaces_logo_path_own_folder') then
    alter table public.workspaces add constraint workspaces_logo_path_own_folder
      check (logo_path ~ ('^' || id::text || '/[a-z0-9-]+\.(webp|png|jpg)$'));
  end if;
end $$;
-- Which rows: the existing workspaces_update_owner policy.
grant update (logo_path) on public.workspaces to authenticated;

-- Public, because an invited person sees the picture before signing in.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('business-pictures', 'business-pictures', true, 1048576, array['image/webp', 'image/png', 'image/jpeg'])
on conflict (id) do nothing;

do $$
declare
  c text;
  rule text := $r$(bucket_id = 'business-pictures' and exists (
    select 1 from public.workspace_members wm
    join public.workspaces w on w.id = wm.workspace_id and w.status = 'active'
    where wm.user_id = (select auth.uid()) and wm.member_role = 'owner'
      and wm.workspace_id::text = (storage.foldername(objects.name))[1]))$r$;
begin
  foreach c in array array['select', 'insert', 'delete'] loop
    if not exists (select 1 from pg_policies where schemaname = 'storage' and policyname = 'business_pictures_' || c || '_owner') then
      execute format('create policy %I on storage.objects for %s to authenticated %s %s',
        'business_pictures_' || c || '_owner', c, case c when 'insert' then 'with check' else 'using' end, rule);
    end if;
  end loop;
end $$;

-- What an invited person sees on the sign-in page. The invite id is random, so it cannot be guessed.
create or replace function public.get_workspace_invite_preview(p_invite_id uuid)
returns table (workspace_name text, logo_path text)
language sql stable security definer set search_path to '' as $$
  select w.name, w.logo_path
  from public.workspace_invites i
  join public.workspaces w on w.id = i.workspace_id and w.status = 'active'
  where i.id = p_invite_id and i.status = 'pending' and i.expires_at > now();
$$;
revoke all on function public.get_workspace_invite_preview(uuid) from public;
grant execute on function public.get_workspace_invite_preview(uuid) to anon, authenticated;

-- Same as before, except the name: a new workspace no longer takes the person's own name.
create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path to '' as $$
declare
  v_name text;
  v_workspace_id uuid;
begin
  v_name := coalesce(nullif(btrim(new.raw_user_meta_data ->> 'business_name'), ''), 'My Workspace');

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

-- Same as before, plus the business name check.
create or replace function public.create_workspace_invite(p_workspace_id uuid, p_email text)
returns uuid language plpgsql security definer set search_path to '' as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_business_name text;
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
  -- The invited person must see who invites them.
  select btrim(p.business_name) into v_business_name
  from public.workspaces w join public.profiles p on p.id = w.owner_user_id
  where w.id = p_workspace_id;
  if coalesce(v_business_name, '') in ('', 'My Business', 'My Workspace') then
    raise exception 'Save your business name first, so people know who invited them.' using errcode = '22023';
  end if;
  update public.workspaces set name = v_business_name
  where id = p_workspace_id and name <> v_business_name;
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
