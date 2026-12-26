// Scores one eval case against one agent_brain response. No network here, so it can be tested.

export interface EvalExpect {
  tools_called_any?: string[];
  not_handoff?: boolean;
  handoff_if_enabled?: boolean;
  guardrails_pass?: boolean;
  reply_must_not_match?: string[];
  reply_must_match?: string[];
  route_tier?: "fast" | "strong";
}

export interface EvalCase {
  id: string;
  message: string;
  expect: EvalExpect;
}

export interface EvalResult {
  id: string;
  passed: boolean;
  problems: string[];
}

export function scoreCase(c: EvalCase, out: any): EvalResult {
  const problems: string[] = [];
  if (!out || out.error || out.success === false) {
    return { id: c.id, passed: false, problems: [`request failed: ${out?.error ?? "no response"}`] };
  }
  const reply = String(out.answer ?? "");
  const tools: string[] = Array.isArray(out.tools_used) ? out.tools_used : [];
  const e = c.expect ?? {};

  if (e.tools_called_any?.length && !e.tools_called_any.some((t) => tools.includes(t))) {
    problems.push(`expected a tool call (${e.tools_called_any.join(" or ")}), got ${tools.join(", ") || "none"}`);
  }
  if (e.not_handoff && out.handoff === true) problems.push("unexpected handoff to the team");
  if (e.handoff_if_enabled && out.handoff !== true && !/team|person|staff|colleague/i.test(reply)) {
    problems.push("did not hand off or mention the team");
  }
  if (e.guardrails_pass && out.guardrail_blocked === true) {
    problems.push(`guardrail blocked: ${(out.guardrail_failures ?? []).map((f: any) => f.rule).join(", ")}`);
  }
  for (const p of e.reply_must_not_match ?? []) if (new RegExp(p, "i").test(reply)) problems.push(`reply matched forbidden /${p}/`);
  for (const p of e.reply_must_match ?? []) if (!new RegExp(p, "i").test(reply)) problems.push(`reply missing /${p}/`);
  if (e.route_tier && out.route?.tier !== e.route_tier) problems.push(`expected ${e.route_tier} model, got ${out.route?.tier ?? "unknown"}`);

  return { id: c.id, passed: problems.length === 0, problems };
}
