// agent_brain: the new AI agent brain for Zivofly. A separate copy of zivofy_ai's chat engine,
// so zivofy_ai (used by Meta reviewers) is never changed. Same request and response shape as
// zivofy_ai's "chat" action, plus these new rules:
//   1. Working hours: outside the agent's hours it sends one "we are closed" message, then stays quiet.
//   2. Tokens: if a price is set in usage_rates (action_key "ai_reply"), each reply costs tokens;
//      with too few tokens the AI stops and the chat is passed to the team.
//   3. Human handoff: when the AI is unsure it sends the owner's holding message and marks the chat
//      "needs_human". If nobody from the team replies within the waiting time, the AI takes it back.
//   4. "What it replies to": DMs can be switched off; comments never get AI replies (owner rule).
//   5. Customer memory: last 30 messages plus a short running summary of older messages.
//   6. Logs and trace: every message gets an ai_traces row (steps, tools, time, cost, errors), PII-masked.
//   7. Guardrails: replies that confirm a payment, quote a price not in the business info, are rude or
//      talk about being an AI are not sent; the customer gets the holding message and the team takes over.
//   8. Cache: a stand-alone first question answered before (same agent, knowledge unchanged, < 24 h)
//      reuses the saved answer with no AI call.
//   9. Router: negotiation, complaints, big orders, pictures and long messages use the strong model
//      (secret agent_model_strong); everything else the fast one (agent_model_fast, default gpt-6-luna).
//  10. Checkpoints: order/booking tools are saved after success and never run twice on a retry.
// Secrets (by name): gpt_api, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY.
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  aiTurn, awayMessage, buildInstructions, isOpen, normalizeHandoff, parseHandoff, pickRate, shouldSendAway, surfaceAllowed,
} from "./logic.ts";
import { loadAgentTools } from "./tools.ts";
import { checkReply } from "./guardrails.ts";
import { Tracer } from "./trace.ts";
import { cacheEligible, normalizeQuestion, pickCached } from "./cache.ts";
import { routeModel } from "./router.ts";
import { withCheckpoints } from "./checkpoint.ts";
import { maskPII } from "./pii.ts";

const DEFAULT_MODEL = "gpt-6-luna";
const EMBEDDING_MODEL = "text-embedding-3-small";
const HISTORY_LIMIT = 30;
const SUMMARY_EVERY = 20; // refresh the customer summary after this many new older messages
const CONFIG_DOC_TITLE = "__agent_extended_config__";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-zivofly-internal-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const failure = (stage: string, error: string, status: number) => json({ success: false, stage, error }, status);
const env = (n: string) => (Deno.env.get(n) ?? Deno.env.get(n.toLowerCase()) ?? Deno.env.get(n.toUpperCase()) ?? "").trim();

function safeEqual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function embed(texts: string[], apiKey: string): Promise<number[][]> {
  const res = await fetch("https://api.openai.com/v1/embeddings", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: EMBEDDING_MODEL, dimensions: 1536, input: texts }),
  });
  const out = await res.json();
  if (!res.ok) throw new Error(`Embedding request failed with HTTP ${res.status}.`);
  return (out.data ?? []).sort((a: any, b: any) => a.index - b.index).map((x: any) => x.embedding);
}

type OnTool = (name: string, args: any, result: any, ms: number) => void;

async function respond(apiKey: string, model: string, instructions: string, history: any[], tools: any[], execute?: (n: string, a: any) => Promise<any>, onTool?: OnTool) {
  const toolOutputs: string[] = [];
  let input: any[] = [...history];
  let last: any = null;
  for (let turn = 0; turn < 6; turn++) {
    const payload: any = { model, instructions, input };
    if (tools.length) payload.tools = tools;
    const res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    last = await res.json();
    if (!res.ok) {
      console.error("AI provider error", res.status, last?.error?.message);
      throw new Error(`AI provider request failed with HTTP ${res.status}.`);
    }
    const calls = (last.output || []).filter((x: any) => x.type === "function_call");
    if (!calls.length || !execute) break;
    input = [...input, ...last.output];
    for (const call of calls) {
      let args: any = {};
      try { args = JSON.parse(call.arguments || "{}"); } catch { args = {}; }
      let output: any;
      const t0 = Date.now();
      try { output = await execute(call.name, args); } catch (e) { output = { success: false, error: e instanceof Error ? e.message : "Tool failed." }; }
      onTool?.(call.name, args, output, Date.now() - t0);
      toolOutputs.push(JSON.stringify(output).slice(0, 20000));
      input.push({ type: "function_call_output", call_id: call.call_id, output: JSON.stringify(output) });
    }
  }
  const answer = (last?.output ?? []).flatMap((x: any) => x.content ?? []).filter((x: any) => x.type === "output_text").map((x: any) => x.text).join("\n").trim();
  if (!answer) throw new Error("AI returned no text response.");
  return { answer, model: last.model ?? model, usage: last.usage ?? null, toolOutputs };
}

async function transcribe(apiKey: string, mediaUrl: string) {
  const media = await fetch(mediaUrl);
  if (!media.ok) throw new Error("Could not retrieve the supplied audio media.");
  const bytes = new Uint8Array(await media.arrayBuffer());
  if (bytes.length > 24 * 1024 * 1024) throw new Error("Audio exceeds the 24 MB transcription limit.");
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: media.headers.get("content-type") ?? "audio/mpeg" }), "incoming-audio");
  form.append("model", "gpt-4o-mini-transcribe");
  const res = await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${apiKey}` }, body: form });
  const out = await res.json();
  if (!res.ok) throw new Error("Audio transcription failed.");
  return String(out.text ?? "").trim();
}

function cosine(a: number[], v: unknown): number {
  let b: any = v;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch { return 0; } }
  if (!Array.isArray(b) || b.length !== a.length) return 0;
  let dot = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { const y = Number(b[i]); dot += a[i] * y; aa += a[i] * a[i]; bb += y * y; }
  return dot / (Math.sqrt(aa * bb) || 1);
}

// Keeps a short summary of the older part of a long chat, so the AI remembers returning customers.
async function refreshSummary(admin: any, apiKey: string, conversationId: string, metadata: any) {
  const summary = metadata?.ai_summary ?? {};
  let q = admin.from("messages").select("sender_type,content,created_at").eq("conversation_id", conversationId).order("created_at", { ascending: false });
  const { data: recent } = await q.range(HISTORY_LIMIT, HISTORY_LIMIT + 200);
  // "recent" = messages older than the 30 the AI already sees, newest first.
  const older = (recent ?? []).filter((m: any) => !summary.upto || m.created_at > summary.upto).reverse();
  if (older.length < SUMMARY_EVERY) return;
  const transcript = older.filter((m: any) => m.content).map((m: any) => `${m.sender_type === "customer" ? "Customer" : "Business"}: ${m.content}`).join("\n").slice(-12000);
  const { answer } = await respond(apiKey, env("agent_model_fast") || DEFAULT_MODEL,
    "Write a short note (max 8 bullet points) about this customer for the business's staff: name, what they bought or asked for, preferences, open issues. Plain facts only. Merge with the earlier note.",
    [{ role: "user", content: `EARLIER NOTE:\n${summary.text || "(none)"}\n\nCHAT:\n${transcript}` }], []);
  await admin.from("conversations").update({
    metadata: { ...(metadata ?? {}), ai_summary: { text: answer.slice(0, 2000), upto: older[older.length - 1].created_at } },
  }).eq("id", conversationId);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return failure("method", "Method not allowed.", 405);
  let tracer: Tracer | null = null;
  try {
    const supabaseUrl = env("SUPABASE_URL");
    const serviceRoleKey = env("SUPABASE_SERVICE_ROLE_KEY");
    const anonKey = env("SUPABASE_ANON_KEY") || env("SUPABASE_PUBLISHABLE_KEY");
    const openaiKey = env("gpt_api");
    if (!supabaseUrl || !serviceRoleKey || !openaiKey) return failure("configuration", "A required server configuration is missing.", 500);

    // Who is calling: a signed-in team member (Test Agent page) or a trusted server (webhooks, phone).
    const token = req.headers.get("Authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? null;
    const isInternal = safeEqual(serviceRoleKey, req.headers.get("x-zivofly-internal-key") ?? "");
    if (!isInternal && !token) return failure("auth_header", "Authentication is required.", 401);
    const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return failure("request_body", "Invalid request body.", 400);
    const workspaceId = body.workspace_id, agentId = body.agent_id;
    if (typeof workspaceId !== "string" || typeof agentId !== "string") return failure("routing_validation", "workspace_id and agent_id are required.", 400);

    if (!isInternal) {
      const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
      const { data: auth } = await userClient.auth.getUser(token!);
      if (!auth?.user) return failure("auth_get_user", "Invalid or expired login session.", 401);
      const { data: member } = await userClient.from("workspace_members").select("workspace_id").eq("workspace_id", workspaceId).eq("user_id", auth.user.id).maybeSingle();
      if (!member) return failure("workspace_auth", "You do not have access to this workspace.", 403);
    }

    const { data: workspace } = await admin.from("workspaces").select("id,status").eq("id", workspaceId).maybeSingle();
    if (!workspace || workspace.status !== "active") return failure("workspace_lookup", "This workspace is not active or could not be found.", 403);
    tracer = new Tracer(admin, {
      workspace_id: workspaceId, agent_id: agentId,
      conversation_id: typeof body.conversation_id === "string" ? body.conversation_id : null,
      channel: typeof body.channel === "string" ? body.channel : "web", surface: typeof body.surface === "string" ? body.surface : null,
      input: typeof body.message === "string" ? body.message : "", test_mode: body.mode === "test" || body.test_only === true,
    });
    const trace = tracer;
    const { data: agent } = await admin.from("agents")
      .select("id,name,role_prompt,tone,language,status,always_on,active_from,active_to,active_days,timezone,human_handoff_enabled,human_handoff_timeout_minutes,human_handoff_message,default_voice_name")
      .eq("id", agentId).eq("workspace_id", workspaceId).maybeSingle();
    if (!agent) return failure("agent_lookup", "The requested agent was not found in this workspace.", 404);
    const { data: configDoc } = await admin.from("knowledge_documents").select("metadata")
      .eq("workspace_id", workspaceId).eq("agent_id", agentId).eq("title", CONFIG_DOC_TITLE).maybeSingle();
    const extra = configDoc?.metadata ?? {};
    const handoff = normalizeHandoff(extra.humanHandoff, agent);

    const message = typeof body.message === "string" ? body.message.trim() : "";
    const mediaType = typeof body.media_type === "string" ? body.media_type : "text";
    const mediaUrl = typeof body.media_url === "string" ? body.media_url : "";
    const testMode = body.mode === "test" || body.test_only === true;
    const persist = !testMode && body.persist_messages === true;
    const conversationId = typeof body.conversation_id === "string" ? body.conversation_id : null;
    const channel = typeof body.channel === "string" ? body.channel : "web";
    const surface = typeof body.surface === "string" ? body.surface : (mediaType === "call_audio" ? "call" : "dm");
    if (!["text", "image", "audio", "voice_note", "call_audio"].includes(mediaType)) return failure("media_validation", "Unsupported media_type.", 400);
    if (!message && !mediaUrl) return failure("chat_validation", "message or media_url is required.", 400);
    if (message.length > 12000) return failure("chat_validation", "Message is too long.", 400);
    if (mediaUrl && !/^https:\/\//i.test(mediaUrl)) return failure("media_validation", "media_url must be HTTPS.", 400);

    const now = new Date();
    trace.set({ surface });
    const skip = async (reason: string, extraFields: Record<string, unknown> = {}) => {
      trace.step("skip", { reason });
      await trace.finish("skipped", { reason });
      return json({ success: true, action: "chat", skipped: true, skipped_reason: reason, answer: null, test_only: testMode, trace_id: trace.id, ...extraFields });
    };

    // Rule: paused agents and switched-off surfaces stay quiet.
    trace.step("checks_start");
    if (!testMode && agent.status !== "active") return skip("agent_paused");
    if (!surfaceAllowed(surface, extra.whatItRepliesTo)) return skip("surface_off");

    // Rule: is it the AI's turn, or is the team handling this chat?
    let conversation: any = null;
    if (conversationId) {
      const { data } = await admin.from("conversations")
        .select("id,status,handling_mode,handoff_status,handoff_requested_at,metadata")
        .eq("id", conversationId).eq("workspace_id", workspaceId).eq("agent_id", agentId).maybeSingle();
      if (!data) return failure("conversation_lookup", "Conversation not found for this agent.", 404);
      conversation = data;
      const { data: lastHuman } = await admin.from("messages").select("created_at").eq("conversation_id", conversationId)
        .eq("sender_type", "human").order("created_at", { ascending: false }).limit(1).maybeSingle();
      const turn = aiTurn(conversation, handoff, lastHuman?.created_at ?? null, now);
      if (turn === "blocked") return skip("human_handling");
      if (turn === "resume") {
        await admin.from("conversations").update({ handoff_status: "ai_handling", handoff_reason: null }).eq("id", conversationId);
        conversation.handoff_status = "ai_handling";
      }
    }

    // Saves a reply in the Inbox (the channel webhook sends it and updates delivery_status).
    const saveReply = async (text: string, meta: Record<string, unknown>) => {
      if (!persist || !conversationId) return null;
      const { data, error } = await admin.from("messages").insert({
        workspace_id: workspaceId, conversation_id: conversationId, sender_type: "agent", direction: "outbound",
        content: text, media_type: "text", delivery_status: "queued", metadata: { channel, ai_generated: true, engine: "agent_brain", ...meta },
      }).select("id").single();
      if (error) throw new Error("AI answered but the reply could not be saved.");
      await admin.from("conversations").update({ last_message_preview: text.slice(0, 240), last_message_at: now.toISOString() }).eq("id", conversationId);
      return data.id as string;
    };
    const passToTeam = async (reason: string, note: string) => {
      if (!conversationId || testMode) return;
      await admin.from("conversations").update({ handoff_status: "needs_human", handoff_reason: reason, handoff_requested_at: now.toISOString() }).eq("id", conversationId);
      await admin.from("messages").insert({
        workspace_id: workspaceId, conversation_id: conversationId, sender_type: "system", direction: "outbound",
        content: note, media_type: "text", delivery_status: "received", metadata: { engine: "agent_brain", handoff_reason: reason },
      });
    };

    // Charges one AI reply. The idempotency key stops double charges if the call is retried.
    const charge = async (price: number, outboundId: string | null, model: string): Promise<number> => {
      if (price <= 0) return 0;
      const key = `ai_reply:${outboundId ?? `${conversationId ?? "none"}:${now.getTime()}`}`;
      const { error } = await admin.rpc("apply_token_transaction", {
        p_workspace_id: workspaceId, p_amount_tokens: -price, p_transaction_type: "usage", p_description: `AI reply (${channel})`,
        p_idempotency_key: key, p_action_key: "ai_reply", p_reference_type: "message", p_reference_id: outboundId,
        p_metadata: { agent_id: agentId, conversation_id: conversationId, channel, model },
      });
      if (error) { console.error("Token charge failed", error.message); return 0; }
      return price;
    };

    // Rule: working hours. One "we are closed" message per closed period, then quiet.
    if (!testMode && !isOpen(agent, now)) {
      if (!shouldSendAway(conversation?.metadata?.last_away_at, now)) return skip("closed");
      const text = awayMessage(agent, now);
      const outboundId = await saveReply(text, { away_message: true });
      if (conversationId) await admin.from("conversations").update({ metadata: { ...(conversation?.metadata ?? {}), last_away_at: now.toISOString() } }).eq("id", conversationId);
      trace.step("away_message");
      await trace.finish("away", { output: text, message_id: outboundId, reason: "closed" });
      return json({ success: true, action: "chat", away_message: true, answer: text, outbound_message_id: outboundId, saved_to_database: !!outboundId, test_only: false, tokens_charged: 0, trace_id: trace.id });
    }

    // Rule: tokens. Price comes from usage_rates; no price set = free.
    const { data: rates } = await admin.from("usage_rates").select("channel,tokens_per_unit,effective_from,effective_to")
      .eq("action_key", "ai_reply").eq("is_active", true);
    const liveRates = (rates ?? []).filter((r: any) => (!r.effective_from || Date.parse(r.effective_from) <= now.getTime()) && (!r.effective_to || Date.parse(r.effective_to) > now.getTime()));
    const price = testMode ? 0 : pickRate(liveRates, channel);
    if (price > 0) {
      const { data: wallet } = await admin.from("token_wallets").select("balance_tokens").eq("workspace_id", workspaceId).maybeSingle();
      if (Number(wallet?.balance_tokens ?? 0) < price) {
        await passToTeam("no_tokens", "AI paused: not enough tokens. Top up your wallet, or reply to this customer yourself.");
        return skip("no_tokens");
      }
    }

    // The customer's words (voice notes are turned into text first).
    let text = message;
    if (["audio", "voice_note", "call_audio"].includes(mediaType) && mediaUrl) { text = await transcribe(openaiKey, mediaUrl); trace.step("transcribe"); }
    trace.set({ input: text || message });

    // Memory: last 30 messages + running summary of older ones.
    const history: any[] = [];
    if (conversationId) {
      const { data: past } = await admin.from("messages").select("sender_type,content").eq("conversation_id", conversationId)
        .order("created_at", { ascending: false }).limit(HISTORY_LIMIT);
      for (const m of (past ?? []).reverse()) {
        if (!m.content) continue;
        const role = m.sender_type === "customer" ? "user" : (m.sender_type === "agent" || m.sender_type === "human") ? "assistant" : null;
        if (role) history.push({ role, content: m.content });
      }
    }

    // Business knowledge and owner-approved answers.
    const query = text || message || "Please interpret the attached media.";
    const [vector] = await embed([query], openaiKey);

    // Cache: reuse a saved answer for a common first question.
    // The channel may already have saved this message, so it can be the last history item.
    const lastItem = history[history.length - 1];
    const alreadyInHistory = !!lastItem && lastItem.role === "user" && lastItem.content === (text || message);
    const useCache = cacheEligible({ priorMessages: history.length - (alreadyInHistory ? 1 : 0), mediaType, text: query, testMode });
    if (useCache) {
      const [{ data: cached }, { data: latestDoc }] = await Promise.all([
        admin.from("ai_answer_cache").select("id,question_normalized,answer,embedding,created_at,hits")
          .eq("agent_id", agentId).order("created_at", { ascending: false }).limit(200),
        admin.from("knowledge_documents").select("updated_at").eq("agent_id", agentId).order("updated_at", { ascending: false }).limit(1).maybeSingle(),
      ]);
      const hit = pickCached((cached ?? []) as any, query, vector, latestDoc?.updated_at ?? null, now);
      trace.step("cache_lookup", { hit: !!hit });
      if (hit) {
        const outboundId = await saveReply(hit.answer, { cache_hit: true });
        await admin.from("ai_answer_cache").update({ hits: Number((hit as any).hits ?? 0) + 1, last_hit_at: now.toISOString() }).eq("id", hit.id);
        const charged = await charge(price, outboundId, "cache");
        await trace.finish("replied", { output: hit.answer, message_id: outboundId, tokens_charged: charged, reason: "cache_hit", model: "cache" });
        return json({
          success: true, action: "chat", agent: { id: agent.id, name: agent.name }, answer: hit.answer, model: "cache", cache_hit: true,
          channel, surface, media_type: mediaType, tokens_charged: charged, test_only: testMode, trace_id: trace.id,
          saved_to_database: !!outboundId, outbound_message_id: outboundId, delivery_status: outboundId ? "queued" : "not_requested",
        });
      }
    }
    const { data: chunks, error: chunkError } = await admin.rpc("match_knowledge_chunks", { p_workspace_id: workspaceId, p_agent_id: agentId, p_query_embedding: vector, p_match_count: 8 });
    if (chunkError) { await trace.finish("error", { error: "knowledge_retrieval" }); return failure("knowledge_retrieval", "Could not retrieve the agent knowledge base.", 500); }
    const { data: learned } = await admin.from("ai_learned_answers").select("question,answer,embedding").eq("workspace_id", workspaceId).eq("agent_id", agentId).eq("is_active", true).limit(100);
    const learnedMatches = (learned ?? []).map((x: any) => ({ ...x, score: cosine(vector, x.embedding) })).filter((x: any) => x.score >= 0.72).sort((a: any, b: any) => b.score - a.score).slice(0, 4);
    const knowledgeContext = [
      ...(chunks ?? []).map((x: any, i: number) => `OFFICIAL BUSINESS KNOWLEDGE ${i + 1}:\n${x.content}`),
      ...learnedMatches.map((x: any, i: number) => `OWNER-APPROVED LEARNED ANSWER ${i + 1}:\nQuestion: ${x.question}\nApproved answer: ${x.answer}`),
    ].join("\n\n");

    trace.step("knowledge_search", { chunks: chunks?.length ?? 0, learned: learnedMatches.length });
    const tools = await loadAgentTools(admin, { workspaceId, agentId, supabaseUrl, serviceRoleKey, userToken: isInternal ? null : token, anonKey });
    const instructions = buildInstructions({
      agentName: agent.name, rolePrompt: agent.role_prompt, tone: agent.tone, language: agent.language, knowledgeContext,
      customerSummary: conversation?.metadata?.ai_summary?.text ?? null, handoffEnabled: handoff.enabled, hasTools: tools.definitions.length > 0,
    });

    let current: any = text || message || "Please describe the attached image.";
    if (mediaType === "image" && mediaUrl) current = [{ type: "input_text", text: current }, { type: "input_image", image_url: mediaUrl, detail: "auto" }];
    if (["audio", "voice_note", "call_audio"].includes(mediaType) && mediaUrl) current = `Customer sent an audio message. Transcription: ${text || "[No speech detected]"}`;
    if (alreadyInHistory && typeof current === "string") history.pop();
    history.push({ role: "user", content: current });

    trace.step("tools_loaded", { available: tools.definitions.map((t: any) => t.name) });
    const fastModel = env("agent_model_fast") || DEFAULT_MODEL;
    const route = routeModel({ text: query, mediaType, toolCount: tools.definitions.length }, { fast: fastModel, strong: env("agent_model_strong") || fastModel });
    trace.step("router", route);
    const execute = withCheckpoints(admin, { workspaceId, conversationId, enabled: !testMode }, tools.execute);
    const ai = await respond(openaiKey, route.model, instructions, history, tools.definitions, execute, (n, a, r, ms) => trace.tool(n, a, r, ms));
    trace.step("ai_reply", { model: ai.model });
    trace.set({ model: ai.model, input_tokens: ai.usage?.input_tokens ?? null, output_tokens: ai.usage?.output_tokens ?? null });
    const parsed = parseHandoff(ai.answer);

    // Guardrails: check the reply against everything the AI was allowed to use.
    const grounding = [knowledgeContext, ...ai.toolOutputs, ...history.map((h: any) => typeof h.content === "string" ? h.content : ""), agent.role_prompt ?? ""].join("\n");
    const guard = parsed.handoff ? { ok: true, failures: [] } : checkReply(parsed.text || ai.answer, grounding);
    trace.step("guardrails", { ok: guard.ok, failures: guard.failures });
    const blocked = !guard.ok;
    const handedOff = blocked || (parsed.handoff && handoff.enabled);
    const answer = handedOff ? handoff.holdingMessage : (parsed.text || ai.answer);

    let inboundId: string | null = null;
    if (persist && conversationId && body.persist_inbound === true) {
      const { data: inbound, error } = await admin.from("messages").insert({
        workspace_id: workspaceId, conversation_id: conversationId, sender_type: "customer", direction: "inbound",
        content: text || message || `[${mediaType}]`, media_type: mediaType, media_url: mediaUrl || null, delivery_status: "received",
        metadata: { channel, transcribed: !!(mediaUrl && text) },
      }).select("id").single();
      if (error) { await trace.finish("error", { error: "message_persistence" }); return failure("message_persistence", "Could not save inbound message.", 500); }
      inboundId = inbound.id;
    }
    const outboundId = await saveReply(answer, { model: ai.model, knowledge_chunks_used: chunks?.length ?? 0, learned_answers_used: learnedMatches.length, handoff: handedOff });
    if (blocked) {
      await passToTeam("guardrail", `AI reply was held back (${guard.failures.map((f) => f.rule).join(", ")}). Please reply to the customer.`);
    } else if (handedOff) {
      await passToTeam("ai_unsure", "AI passed this chat to your team. Please reply to the customer.");
    }
    trace.step("saved", { outbound_message_id: outboundId });

    const charged = await charge(price, outboundId, ai.model);

    // Cache: remember a clean answer to a stand-alone first question.
    if (useCache && !blocked && !handedOff && trace.toolsUsed.length === 0) {
      const { error: cacheError } = await admin.from("ai_answer_cache").upsert({
        workspace_id: workspaceId, agent_id: agentId, question_normalized: normalizeQuestion(query),
        question_masked: maskPII(query).slice(0, 500), answer, embedding: vector, model: ai.model, created_at: now.toISOString(), hits: 0,
      }, { onConflict: "agent_id,question_normalized" });
      if (cacheError) console.error("Cache save failed", cacheError.message);
    }

    await trace.finish(blocked ? "guardrail_blocked" : handedOff ? "handoff" : "replied", {
      output: answer, message_id: outboundId, tokens_charged: charged,
      guardrail_failures: guard.failures, reason: blocked ? "guardrail" : handedOff ? "ai_unsure" : null,
    });

    // Update the customer summary in the background (does not slow the reply).
    if (conversationId && !testMode) {
      const job = refreshSummary(admin, openaiKey, conversationId, conversation?.metadata).catch((e) => console.error("Summary failed", e?.message));
      const rt = (globalThis as any).EdgeRuntime;
      if (rt?.waitUntil) rt.waitUntil(job);
    }

    return json({
      success: true, action: "chat", agent: { id: agent.id, name: agent.name }, answer, model: ai.model, usage: ai.usage,
      channel, surface, media_type: mediaType,
      transcription: ["audio", "voice_note", "call_audio"].includes(mediaType) ? text : null,
      knowledge_chunks_used: chunks?.length ?? 0, approved_learned_answers_used: learnedMatches.length,
      handoff: handedOff, guardrail_blocked: blocked, guardrail_failures: guard.failures,
      tokens_charged: charged, test_only: testMode, trace_id: trace.id, tools_used: trace.toolsUsed, route,
      voice: { custom_voice_enabled: extra.customVoice?.enabled === true, default_voice_name: agent.default_voice_name ?? null },
      saved_to_database: !!outboundId, inbound_message_id: inboundId, outbound_message_id: outboundId,
      delivery_status: outboundId ? "queued" : "not_requested",
    });
  } catch (error) {
    console.error("agent_brain error:", error instanceof Error ? error.message : error);
    await tracer?.finish("error", { error: error instanceof Error ? error.message : String(error) });
    return failure("unexpected", error instanceof Error ? error.message : "An unexpected error occurred.", 500);
  }
});
