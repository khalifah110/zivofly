-- Tests for 20261225100000_workspace_team.sql. Run on an EMPTY LOCAL database only, never on the live one:
--   createdb team_test && psql -v ON_ERROR_STOP=1 -d team_test -f supabase/tests/workspace_team_test.sql
-- The first part is a small stand-in for the live schema (same policies and helper functions).
\set ON_ERROR_STOP 1
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
end $$;
create schema auth; create schema private;
grant usage on schema public, auth to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
create table auth.users (id uuid primary key, email varchar, email_confirmed_at timestamptz, raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create table public.profiles (id uuid primary key, email text, full_name text not null default '', business_name text not null default '', updated_at timestamptz not null default now());
create table public.workspaces (id uuid primary key default gen_random_uuid(), name text not null, owner_user_id uuid not null unique, status text not null default 'active');
create table public.workspace_members (workspace_id uuid references public.workspaces on delete cascade, user_id uuid references auth.users on delete cascade,
  member_role text not null default 'member' check (member_role in ('owner','member')), created_at timestamptz not null default now(), primary key (workspace_id, user_id));
create table public.token_wallets (workspace_id uuid primary key references public.workspaces on delete cascade);
create table public.agents (id uuid primary key default gen_random_uuid(), workspace_id uuid not null);
create table public.channel_connections (id uuid primary key default gen_random_uuid(), workspace_id uuid not null);
create table public.conversations (id uuid primary key default gen_random_uuid(), workspace_id uuid not null, customer_name text);
create function public.is_workspace_member(p_workspace_id uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.workspace_members wm join public.workspaces w on w.id = wm.workspace_id
    where wm.workspace_id = p_workspace_id and wm.user_id = (select auth.uid()) and w.status = 'active') $$;
create function public.is_workspace_owner(p_workspace_id uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.workspace_members wm join public.workspaces w on w.id = wm.workspace_id
    where wm.workspace_id = p_workspace_id and wm.user_id = (select auth.uid()) and wm.member_role = 'owner' and w.status = 'active') $$;
create schema storage; grant usage on schema storage to authenticated;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security; grant all on storage.objects to authenticated;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:cardinality(string_to_array(name, '/')) - 1] $$;
revoke all on public.workspaces from authenticated; grant select, update (name) on public.workspaces to authenticated;
create policy workspaces_update_owner on public.workspaces for update to authenticated using (public.is_workspace_owner(id)) with check (public.is_workspace_owner(id));
alter table public.workspaces enable row level security; alter table public.workspace_members enable row level security;
alter table public.conversations enable row level security; alter table public.agents enable row level security;
create policy s on public.workspaces for select to authenticated using (public.is_workspace_member(id));
create policy workspace_members_select_owner on public.workspace_members for select to authenticated using (public.is_workspace_owner(workspace_id));
create policy conversations_select on public.conversations for select to authenticated using (public.is_workspace_member(workspace_id));
create policy conversations_update_member on public.conversations for update to authenticated using (public.is_workspace_member(workspace_id));
create policy conversations_delete_member on public.conversations for delete to authenticated using (public.is_workspace_member(workspace_id));
create policy agents_select on public.agents for select to authenticated using (public.is_workspace_member(workspace_id));
create policy agents_update on public.agents for update to authenticated using (public.is_workspace_owner(workspace_id));

\ir ../migrations/20261225100000_workspace_team.sql
-- Running it twice must be safe.
\ir ../migrations/20261225100000_workspace_team.sql

\ir ../migrations/20261226210000_workspace_name_and_picture.sql
\ir ../migrations/20261226210000_workspace_name_and_picture.sql

-- a = owner A, b = owner B, c = staff, d = unconfirmed email
insert into auth.users values
 ('00000000-0000-0000-0000-00000000000a','Owner@A.com',now()), ('00000000-0000-0000-0000-00000000000b','b@b.com',now()),
 ('00000000-0000-0000-0000-00000000000c','Staff@C.com',now()), ('00000000-0000-0000-0000-00000000000d','d@d.com',null);
insert into public.profiles (id, full_name) select id, split_part(email,'@',1) from auth.users;
insert into public.workspaces select ('10000000-0000-0000-0000-00000000000'||right(id::text,1))::uuid, 'Shop '||right(id::text,1), id from auth.users;
insert into public.workspace_members select id, owner_user_id, 'owner' from public.workspaces;
insert into public.conversations (workspace_id, customer_name) values ('10000000-0000-0000-0000-00000000000a','Musa'), ('10000000-0000-0000-0000-00000000000b','Bola');
insert into public.agents (workspace_id) values ('10000000-0000-0000-0000-00000000000a');

create function public.be(u text) returns void language sql as $$ select set_config('test.uid', '00000000-0000-0000-0000-00000000000'||u, false) $$;
create function public.ok(c boolean, label text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', label; end if; raise notice 'ok: %', label; end $$;
create function public.fails(q text, label text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then raise notice 'ok: % (%)', label, sqlerrm; return; end;
  raise exception 'FAIL (should be refused): %', label; end $$;

set role authenticated;
\set A '''10000000-0000-0000-0000-00000000000a'''
\set B '''10000000-0000-0000-0000-00000000000b'''

select be('a');
select fails($q$select create_workspace_invite('10000000-0000-0000-0000-00000000000a','staff@c.com')$q$, 'inviting before the business has a name');
reset role; update profiles set business_name = 'Shop a' where id::text like '%0a'; update workspaces set name = 'Owner Person' where id = :A; set role authenticated;
select create_workspace_invite(:A, '  STAFF@c.com ') as inv \gset
select ok((select name from workspaces where id = :A) = 'Shop a', 'the workspace takes the business name');
update workspaces set logo_path = '10000000-0000-0000-0000-00000000000a/abc-1.webp' where id = :A;
select ok((select logo_path from workspaces where id = :A) is not null, 'owner sets a picture');
select fails($q$update workspaces set logo_path = '10000000-0000-0000-0000-00000000000b/x.webp' where id = '10000000-0000-0000-0000-00000000000a'$q$, 'using another shop''s picture');
select fails($q$update workspaces set logo_path = 'https://bad.example/x.png' where id = '10000000-0000-0000-0000-00000000000a'$q$, 'using an outside picture');
insert into storage.objects (bucket_id, name) values ('business-pictures', '10000000-0000-0000-0000-00000000000a/abc-1.webp');
select fails($q$insert into storage.objects (bucket_id, name) values ('business-pictures', '10000000-0000-0000-0000-00000000000b/x.webp')$q$, 'uploading into another shop''s folder');
set role anon; select ok((select workspace_name||' '||logo_path from get_workspace_invite_preview(:'inv')) like 'Shop a %abc-1.webp', 'signed-out person with the link sees the business');
set role authenticated;
select ok(create_workspace_invite(:A, 'staff@c.com') = :'inv', 'inviting the same email again renews one invite');
select ok((select count(*) from list_workspace_invites(:A)) = 1, 'owner sees the open invite');
select fails($q$select create_workspace_invite('10000000-0000-0000-0000-00000000000a','not an email')$q$, 'bad email');
select fails($q$select create_workspace_invite('10000000-0000-0000-0000-00000000000a','owner@a.com')$q$, 'inviting yourself');
select fails($q$select create_workspace_invite('10000000-0000-0000-0000-00000000000b','x@x.com')$q$, 'inviting to another shop');
select fails('select * from workspace_invites', 'reading the invites table directly');

select be('b');
select ok((select count(*) from list_my_workspace_invites()) = 0, 'another user does not see the invite');
select fails(format('select respond_to_workspace_invite(%L, true)', :'inv'), 'another user using the invite link');
select fails(format('select cancel_workspace_invite(%L)', :'inv'), 'another owner cancelling the invite');
select fails($q$select * from list_workspace_members('10000000-0000-0000-0000-00000000000a')$q$, 'another owner listing the team');

select be('a'); select create_workspace_invite(:A, 'd@d.com') as inv_d \gset
select be('d');
select fails(format('select respond_to_workspace_invite(%L, true)', :'inv_d'), 'accepting with an unconfirmed email');

select be('c');
select ok((select count(*) from conversations) = 0, 'staff sees nothing before accepting');
select ok((select workspace_name from list_my_workspace_invites()) = 'Shop a', 'staff sees the invite');
select ok(respond_to_workspace_invite(:'inv', true) = :A, 'staff accepts');
select fails(format('select respond_to_workspace_invite(%L, true)', :'inv'), 'using an invite twice');
select ok((select string_agg(customer_name, ',') from conversations) = 'Musa', 'staff sees only that shop''s chats');
update conversations set customer_name = 'Musa B';
select ok((select customer_name from conversations) = 'Musa B', 'staff can work on a chat');
with d as (delete from conversations returning 1) select ok((select count(*) from d) = 0, 'staff cannot delete chats');
select fails($q$insert into storage.objects (bucket_id, name) values ('business-pictures', '10000000-0000-0000-0000-00000000000a/y.webp')$q$, 'staff uploading a picture');
with u as (update agents set workspace_id = workspace_id returning 1) select ok((select count(*) from u) = 0, 'staff cannot change the agent');
select ok((select count(*) from workspace_members) = 2, 'staff reads only own membership rows');
select ok((select string_agg(member_role||':'||in_use, ',') from list_my_workspaces()) = 'owner:false,member:true', 'staff has two workspaces');
select fails($q$select create_workspace_invite('10000000-0000-0000-0000-00000000000a','x@x.com')$q$, 'staff inviting people');
select fails($q$select * from list_workspace_members('10000000-0000-0000-0000-00000000000a')$q$, 'staff listing the team');
select fails($q$select remove_workspace_member('10000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000a')$q$, 'staff removing the owner');
select fails($q$insert into workspace_members values ('10000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000c')$q$, 'adding yourself to a shop directly');
with u as (update workspace_members set member_role = 'owner' returning 1) select ok((select count(*) from u) = 0, 'staff cannot make themselves owner');
select fails($q$select leave_workspace('10000000-0000-0000-0000-00000000000c')$q$, 'an owner leaving their own workspace');

select be('a');
select ok((select string_agg(email, ',') from list_workspace_members(:A)) = 'Owner@A.com,Staff@C.com', 'owner sees the team');
select fails($q$select create_workspace_invite('10000000-0000-0000-0000-00000000000a','staff@c.com')$q$, 'inviting someone already in the team');
select fails($q$select remove_workspace_member('10000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000a')$q$, 'the owner removing themselves');
select remove_workspace_member(:A, '00000000-0000-0000-0000-00000000000c');
select be('c');
select ok((select count(*) from conversations) = 0, 'removed staff loses access at once');

select be('a'); select create_workspace_invite(:A, 'staff@c.com') as inv \gset
select be('c'); select respond_to_workspace_invite(:'inv', true); select leave_workspace(:A);
select ok((select count(*) from conversations) = 0, 'staff can leave');
select be('a'); select create_workspace_invite(:A, 'staff@c.com') as inv \gset
select be('c'); select respond_to_workspace_invite(:'inv', false);
select ok((select count(*) from list_my_workspaces()) = 1, 'declining does not join');
select be('a'); select create_workspace_invite(:A, 'staff@c.com') as inv \gset
select cancel_workspace_invite(:'inv');
select be('c'); select fails(format('select respond_to_workspace_invite(%L, true)', :'inv'), 'using a cancelled invite');
select be('a'); select create_workspace_invite(:A, 'staff@c.com') as inv \gset
reset role; update workspace_invites set expires_at = now() - interval '1 minute' where id = :'inv'; set role authenticated;
select be('c'); select fails(format('select respond_to_workspace_invite(%L, true)', :'inv'), 'using an expired invite');
select be('a'); select ok(create_workspace_invite(:A, 'staff@c.com') = :'inv', 'an expired invite can be renewed');
select count(create_workspace_invite(:A, 'p'||g||'@x.com')) from generate_series(1, 22) g;
select fails($q$select create_workspace_invite('10000000-0000-0000-0000-00000000000a','p99@x.com')$q$, 'more than 25 people');
with d as (delete from conversations returning 1) select ok((select count(*) from d) = 1, 'owner can still delete chats');

set role anon; select set_config('test.uid', '', false);
select fails('select * from list_my_workspaces()', 'signed-out visitor');
select fails($q$select create_workspace_invite('10000000-0000-0000-0000-00000000000a','x@x.com')$q$, 'signed-out visitor inviting');
reset role;

-- New accounts: the live sign-up trigger
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_auth_user();
select be('a'); select remove_workspace_member(:A, wm.user_id) from workspace_members wm where workspace_id = :A and member_role = 'member';
update workspace_invites set status = 'cancelled' where status = 'pending';
set role authenticated; select create_workspace_invite(:A, 'new@g.com') as inv \gset
reset role;
insert into auth.users values ('00000000-0000-0000-0000-0000000000e1','New@G.com',now(),'{"full_name":"New Staff"}'),
  ('00000000-0000-0000-0000-0000000000f1','plain@g.com',now(),'{"full_name":"Plain Person"}');
select ok((select full_name from profiles where id::text like '%e1') = 'New Staff', 'invited new account gets a profile');
select ok(not exists (select 1 from workspaces where owner_user_id::text like '%e1'), 'invited new account is NOT made an owner');
select ok((select count(*) from workspaces w join token_wallets t on t.workspace_id = w.id join workspace_members m on m.workspace_id = w.id and m.member_role = 'owner'
  where w.owner_user_id::text like '%f1' and w.name = 'My Workspace') = 1, 'a normal new account still gets its own workspace and wallet');
set role authenticated; select set_config('test.uid', '00000000-0000-0000-0000-0000000000e1', false);
select ok(respond_to_workspace_invite(:'inv', true) = :A, 'new account joins the team');
select ok((select string_agg(member_role, ',') from list_my_workspaces()) = 'member', 'and is a member only');
select ok(create_my_workspace() = create_my_workspace(), 'member creates own workspace, once');
select ok((select string_agg(member_role, ',') from list_my_workspaces()) = 'owner,member', 'one email is now owner and member');
select be('d'); select fails('select create_my_workspace()', 'creating a workspace with an unconfirmed email');
reset role;
\echo ALL TEAM TESTS PASSED
