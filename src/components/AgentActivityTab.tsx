import React, { useEffect, useState } from 'react';
import { Activity, AlertTriangle, ChevronDown, ChevronUp, Clock, Coins, ShieldCheck, UserRound, Wrench, Zap } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';

/**
 * Activity tab (observability): what the AI agent did, from the ai_traces log.
 * Shows today's numbers and the latest replies with each step, tool, time and cost.
 * Text in the log is already masked (phones, cards, bank numbers, emails).
 */

interface TraceStep {
  name: string;
  ms: number;
  data?: any;
}

interface TraceRow {
  id: string;
  created_at: string;
  status: string;
  reason: string | null;
  channel: string | null;
  model: string | null;
  tools_used: string[] | null;
  guardrail_failures: Array<{ rule: string; detail: string }> | null;
  input_masked: string | null;
  output_masked: string | null;
  latency_ms: number | null;
  tokens_charged: number | null;
  steps: TraceStep[] | null;
  error: string | null;
}

interface DayStats {
  day: string;
  replies: number;
  handoffs: number;
  guardrail_blocks: number;
  errors: number;
  cache_hits: number;
  avg_latency_ms: number | null;
  tokens_charged: number;
}

const STATUS_LABEL: Record<string, { label: string; className: string }> = {
  replied: { label: 'Replied', className: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' },
  handoff: { label: 'Sent to team', className: 'bg-amber-500/10 text-amber-600 dark:text-amber-400' },
  guardrail_blocked: { label: 'Held back', className: 'bg-destructive/10 text-destructive' },
  error: { label: 'Error', className: 'bg-destructive/10 text-destructive' },
  skipped: { label: 'Skipped', className: 'bg-muted text-muted-foreground' },
  away: { label: 'Closed message', className: 'bg-muted text-muted-foreground' },
};

const STEP_LABEL: Record<string, string> = {
  checks_start: 'Checks',
  transcribe: 'Voice note to text',
  cache_lookup: 'Cache',
  knowledge_search: 'Knowledge search',
  tools_loaded: 'Tools ready',
  router: 'Model choice',
  ai_reply: 'AI reply',
  guardrails: 'Safety checks',
  saved: 'Saved',
  skip: 'Skipped',
  away_message: 'Closed message',
};

function lagosToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date());
}

export const AgentActivityTab: React.FC<{ workspaceId: string | null; agentId: string | null }> = ({ workspaceId, agentId }) => {
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [traces, setTraces] = useState<TraceRow[]>([]);
  const [today, setToday] = useState<DayStats | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!supabase || !workspaceId || !agentId) {
        setLoading(false);
        return;
      }
      setLoading(true);
      const [tracesRes, statsRes] = await Promise.all([
        supabase
          .from('ai_traces')
          .select('id,created_at,status,reason,channel,model,tools_used,guardrail_failures,input_masked,output_masked,latency_ms,tokens_charged,steps,error')
          .eq('workspace_id', workspaceId)
          .eq('agent_id', agentId)
          .eq('test_mode', false)
          .order('created_at', { ascending: false })
          .limit(30),
        supabase
          .from('ai_daily_stats')
          .select('day,replies,handoffs,guardrail_blocks,errors,cache_hits,avg_latency_ms,tokens_charged')
          .eq('workspace_id', workspaceId)
          .eq('agent_id', agentId)
          .eq('day', lagosToday())
          .maybeSingle(),
      ]);
      if (cancelled) return;
      if (tracesRes.error) {
        // The log table is created when the new AI brain is switched on.
        setUnavailable(true);
        setTraces([]);
      } else {
        setUnavailable(false);
        setTraces((tracesRes.data as TraceRow[]) || []);
      }
      setToday(statsRes.error ? null : ((statsRes.data as DayStats) || null));
      setLoading(false);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [workspaceId, agentId]);

  const cards = [
    { label: 'Replies today', value: today?.replies ?? 0, icon: Zap, color: 'text-primary' },
    { label: 'Sent to team', value: today?.handoffs ?? 0, icon: UserRound, color: 'text-amber-500' },
    { label: 'Held back by safety checks', value: today?.guardrail_blocks ?? 0, icon: ShieldCheck, color: 'text-destructive' },
    { label: 'Average reply time', value: today?.avg_latency_ms ? `${(today.avg_latency_ms / 1000).toFixed(1)}s` : '–', icon: Clock, color: 'text-muted-foreground' },
    { label: 'Tokens used today', value: today?.tokens_charged ?? 0, icon: Coins, color: 'text-emerald-600 dark:text-emerald-400' },
  ];

  return (
    <div className="space-y-6">
      <div className="surface-card rounded-2xl border border-border bg-card p-6 shadow-xs space-y-5">
        <div className="flex items-center gap-2.5 border-b border-border pb-4">
          <div className="size-8 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
            <Activity className="size-4 text-primary" />
          </div>
          <div>
            <h3 className="text-base font-bold text-foreground">Agent activity</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              What your agent did, step by step. Phone numbers, card and bank numbers and emails are hidden.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {cards.map((c) => {
            const Icon = c.icon;
            return (
              <div key={c.label} className="rounded-xl border border-border bg-background p-3.5 space-y-1.5">
                <Icon className={`size-4 ${c.color}`} />
                <div className="text-lg font-bold text-foreground">{c.value}</div>
                <div className="text-[11px] text-muted-foreground leading-tight">{c.label}</div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="surface-card rounded-2xl border border-border bg-card p-6 shadow-xs space-y-3">
        <div className="text-sm font-bold text-foreground">Latest messages</div>
        {loading ? (
          <p className="text-xs text-muted-foreground">Loading…</p>
        ) : unavailable ? (
          <p className="text-xs text-muted-foreground">
            Activity will show here once the new AI brain is switched on.
          </p>
        ) : traces.length === 0 ? (
          <p className="text-xs text-muted-foreground">No activity yet.</p>
        ) : (
          <div className="space-y-2">
            {traces.map((t) => {
              const status = STATUS_LABEL[t.status] || STATUS_LABEL.skipped;
              const open = openId === t.id;
              return (
                <div key={t.id} className="rounded-xl border border-border bg-background">
                  <button
                    type="button"
                    onClick={() => setOpenId(open ? null : t.id)}
                    className="w-full flex items-center gap-3 p-3 text-left cursor-pointer"
                  >
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${status.className}`}>{status.label}</span>
                    <span className="text-xs text-foreground truncate flex-1">{t.input_masked || '—'}</span>
                    <span className="text-[11px] text-muted-foreground shrink-0 hidden sm:inline">
                      {new Date(t.created_at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </span>
                    {open ? <ChevronUp className="size-4 text-muted-foreground shrink-0" /> : <ChevronDown className="size-4 text-muted-foreground shrink-0" />}
                  </button>
                  {open && (
                    <div className="border-t border-border p-3 space-y-3 text-xs">
                      {t.output_masked && (
                        <div>
                          <div className="font-semibold text-foreground mb-1">Reply</div>
                          <p className="text-muted-foreground whitespace-pre-wrap">{t.output_masked}</p>
                        </div>
                      )}
                      {!!t.guardrail_failures?.length && (
                        <div className="flex items-start gap-1.5 text-destructive">
                          <AlertTriangle className="size-3.5 mt-0.5 shrink-0" />
                          <span>{t.guardrail_failures.map((f) => f.detail).join(' · ')}</span>
                        </div>
                      )}
                      {t.error && <div className="text-destructive">Error: {t.error}</div>}
                      <div className="flex flex-wrap gap-1.5">
                        {(t.steps || []).map((s, i) => (
                          <span key={i} className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2 py-1 text-[11px] text-muted-foreground">
                            {s.name.startsWith('tool:') && <Wrench className="size-3 text-primary" />}
                            <span>{s.name.startsWith('tool:') ? s.name.slice(5).replace(/_/g, ' ') : STEP_LABEL[s.name] || s.name}</span>
                            <span className="text-foreground/70">{s.ms}ms</span>
                          </span>
                        ))}
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                        {t.channel && <span>Channel: {t.channel}</span>}
                        {t.model && <span>Model: {t.model}</span>}
                        {t.latency_ms != null && <span>Total time: {(t.latency_ms / 1000).toFixed(1)}s</span>}
                        <span>Tokens: {t.tokens_charged ?? 0}</span>
                        {t.reason === 'cache_hit' && <span>Answered from cache</span>}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
