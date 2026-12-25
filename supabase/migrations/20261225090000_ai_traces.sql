-- ai_traces: one row per message handled by the agent_brain function (logs and trace).
-- Text is already masked (phones, cards, bank numbers, emails) before it is saved.
-- Additive only: no existing table, function or policy is changed. NOT applied yet.

create table if not exists public.ai_traces (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  agent_id uuid references public.agents(id) on delete set null,
  conversation_id uuid references public.conversations(id) on delete set null,
  message_id uuid,
  channel text,
  surface text,
  model text,
  status text not null check (status in ('replied', 'skipped', 'away', 'handoff', 'guardrail_blocked', 'error')),
  reason text,
  steps jsonb not null default '[]'::jsonb,
  tools_used text[] not null default '{}',
  guardrail_failures jsonb not null default '[]'::jsonb,
  input_masked text,
  output_masked text,
  input_tokens integer,
  output_tokens integer,
  tokens_charged bigint not null default 0,
  latency_ms integer,
  error text,
  test_mode boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists ai_traces_workspace_created_idx on public.ai_traces (workspace_id, created_at desc);
create index if not exists ai_traces_conversation_idx on public.ai_traces (conversation_id, created_at desc);
create index if not exists ai_traces_status_idx on public.ai_traces (workspace_id, status, created_at desc);

alter table public.ai_traces enable row level security;

-- Team members can read their own workspace's traces. Only the server (service role) writes them.
drop policy if exists ai_traces_select on public.ai_traces;
create policy ai_traces_select on public.ai_traces
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

revoke all on public.ai_traces from anon;
grant select on public.ai_traces to authenticated;

comment on table public.ai_traces is 'agent_brain logs and trace: steps, tools, time, cost, guardrail results. Text is PII-masked.';
