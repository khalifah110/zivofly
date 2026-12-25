-- agent_brain cost, speed and quality tables. Additive only. NOT applied yet.
-- Needs 20261225090000_ai_traces.sql first.

-- 1. Answer cache (server only; team members can see what is cached).
create table if not exists public.ai_answer_cache (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  agent_id uuid not null references public.agents(id) on delete cascade,
  question_normalized text not null,
  question_masked text,
  answer text not null,
  embedding jsonb not null,
  model text,
  hits integer not null default 0,
  created_at timestamptz not null default now(),
  last_hit_at timestamptz
);
create index if not exists ai_answer_cache_agent_idx on public.ai_answer_cache (agent_id, created_at desc);
create unique index if not exists ai_answer_cache_question_idx on public.ai_answer_cache (agent_id, question_normalized);
alter table public.ai_answer_cache enable row level security;
drop policy if exists ai_answer_cache_select on public.ai_answer_cache;
create policy ai_answer_cache_select on public.ai_answer_cache
  for select to authenticated using (public.is_workspace_member(workspace_id));
-- Owners and admins can clear a wrong cached answer.
drop policy if exists ai_answer_cache_delete on public.ai_answer_cache;
create policy ai_answer_cache_delete on public.ai_answer_cache
  for delete to authenticated using (public.has_workspace_role(workspace_id, array['owner', 'admin']));
revoke all on public.ai_answer_cache from anon;
grant select, delete on public.ai_answer_cache to authenticated;

-- 2. Checkpoints for tools that change things (orders, bookings). Server only.
create table if not exists public.ai_checkpoints (
  checkpoint_key text primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete cascade,
  tool text not null,
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists ai_checkpoints_created_idx on public.ai_checkpoints (created_at);
alter table public.ai_checkpoints enable row level security;
revoke all on public.ai_checkpoints from anon, authenticated;

-- 3. Daily numbers for the "Activity" tab (observability). Respects ai_traces RLS.
create or replace view public.ai_daily_stats
with (security_invoker = true) as
select
  workspace_id,
  agent_id,
  (created_at at time zone 'Africa/Lagos')::date as day,
  count(*) filter (where status = 'replied') as replies,
  count(*) filter (where status = 'handoff') as handoffs,
  count(*) filter (where status = 'guardrail_blocked') as guardrail_blocks,
  count(*) filter (where status = 'error') as errors,
  count(*) filter (where status in ('skipped', 'away')) as skipped,
  count(*) filter (where reason = 'cache_hit') as cache_hits,
  round(avg(latency_ms))::integer as avg_latency_ms,
  coalesce(sum(tokens_charged), 0) as tokens_charged,
  coalesce(sum(input_tokens), 0) as input_tokens,
  coalesce(sum(output_tokens), 0) as output_tokens
from public.ai_traces
where test_mode = false
group by 1, 2, 3;
revoke all on public.ai_daily_stats from anon;
grant select on public.ai_daily_stats to authenticated;
