// Logs and trace: one row in ai_traces for every message the agent brain handles.
// Each step (checks, knowledge search, tool calls, AI call, guardrails, save) is recorded
// with its time in milliseconds. Text is masked with maskPII before it is saved.
// Saving a trace never breaks a reply: errors here are only written to the function log.
import { maskDeep, maskPII } from "./pii.ts";

export interface TraceStep {
  name: string;
  ms: number;
  data?: unknown;
}

export class Tracer {
  readonly id = crypto.randomUUID();
  private started = Date.now();
  private last = Date.now();
  readonly steps: TraceStep[] = [];
  readonly toolsUsed: string[] = [];
  fields: Record<string, unknown> = {};

  constructor(private admin: any, base: Record<string, unknown>) {
    this.fields = { ...base };
  }

  /** Records a step: how long since the previous step, plus masked details. */
  step(name: string, data?: unknown) {
    const now = Date.now();
    this.steps.push({ name, ms: now - this.last, ...(data === undefined ? {} : { data: maskDeep(data) }) });
    this.last = now;
  }

  tool(name: string, args: unknown, result: unknown, ms: number) {
    this.toolsUsed.push(name);
    const ok = !(result && typeof result === "object" && (result as any).success === false);
    this.steps.push({ name: `tool:${name}`, ms, data: maskDeep({ args, ok, error: ok ? undefined : (result as any)?.error }) });
    this.last = Date.now();
  }

  set(fields: Record<string, unknown>) {
    Object.assign(this.fields, fields);
  }

  /** Writes the trace row. status: replied | skipped | away | handoff | guardrail_blocked | error */
  async finish(status: string, extra: Record<string, unknown> = {}) {
    const f = { ...this.fields, ...extra };
    const row = {
      id: this.id,
      workspace_id: f.workspace_id,
      agent_id: f.agent_id ?? null,
      conversation_id: f.conversation_id ?? null,
      message_id: f.message_id ?? null,
      channel: f.channel ?? null,
      surface: f.surface ?? null,
      model: f.model ?? null,
      status,
      reason: f.reason ?? null,
      steps: this.steps,
      tools_used: this.toolsUsed,
      guardrail_failures: f.guardrail_failures ?? [],
      input_masked: maskPII(String(f.input ?? "")).slice(0, 4000),
      output_masked: maskPII(String(f.output ?? "")).slice(0, 4000),
      input_tokens: f.input_tokens ?? null,
      output_tokens: f.output_tokens ?? null,
      tokens_charged: f.tokens_charged ?? 0,
      latency_ms: Date.now() - this.started,
      error: f.error ? maskPII(String(f.error)).slice(0, 1000) : null,
      test_mode: f.test_mode === true,
    };
    if (!row.workspace_id) return;
    try {
      const { error } = await this.admin.from("ai_traces").insert(row);
      if (error) console.error("Trace save failed", error.message);
    } catch (e) {
      console.error("Trace save failed", e instanceof Error ? e.message : e);
    }
  }
}
