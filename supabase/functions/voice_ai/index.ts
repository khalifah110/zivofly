// voice_ai: writes the agent's spoken answer for phone calls.
// It is separate from zivofy_ai on purpose, so phone work never changes the
// WhatsApp, Instagram and Messenger replies. Only the Zivofly voice server calls it.
import { createClient } from "npm:@supabase/supabase-js@2";

const CHAT_MODEL = "gpt-4.1-mini";
const EMBEDDING_MODEL = "text-embedding-3-small";

const LANGUAGE_NAMES: Record<string, string> = {
  en: "English",
  ha: "Hausa",
  yo: "Yoruba",
  ig: "Igbo",
  pcm: "Nigerian Pidgin",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function safeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function embed(apiKey: string, text: string): Promise<number[]> {
  const response = await fetch("https://api.openai.com/v1/embeddings", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: EMBEDDING_MODEL, dimensions: 1536, input: [text] }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(`Embedding failed with HTTP ${response.status}`);
  return result.data[0].embedding;
}

function cosine(a: number[], b: number[]): number {
  let dot = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; }
  return dot / (Math.sqrt(aa * bb) || 1);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ success: false, error: "Method not allowed." }, 405);

  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!safeEqual(serviceRoleKey, req.headers.get("x-zivofly-internal-key") ?? "")) {
    return json({ success: false, error: "Not allowed." }, 401);
  }
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const openaiKey = Deno.env.get("gpt_api") ?? "";
  if (!supabaseUrl || !openaiKey) return json({ success: false, error: "Server configuration missing." }, 500);

  try {
    const body = await req.json();
    const workspaceId = String(body.workspace_id ?? "");
    const agentId = String(body.agent_id ?? "");
    const conversationId = String(body.conversation_id ?? "");
    const message = String(body.message ?? "").trim().slice(0, 4000);
    const language = LANGUAGE_NAMES[String(body.language)] ?? "the caller's language";
    const ownerAvailable = body.owner_available === true;
    if (!workspaceId || !agentId || !conversationId || !message) {
      return json({ success: false, error: "workspace_id, agent_id, conversation_id and message are required." }, 400);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });

    const { data: agent } = await admin
      .from("agents")
      .select("id, name, role_prompt, tone, status")
      .eq("id", agentId)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    if (!agent) return json({ success: false, error: "Agent not found." }, 404);
    if (agent.status !== "active") return json({ success: false, error: "Agent is not active." }, 409);

    const { data: conversation } = await admin
      .from("conversations")
      .select("id")
      .eq("id", conversationId)
      .eq("workspace_id", workspaceId)
      .eq("surface", "call")
      .maybeSingle();
    if (!conversation) return json({ success: false, error: "Call conversation not found." }, 404);

    // Memory: the last messages with this caller, from this call and earlier calls.
    const { data: past } = await admin
      .from("messages")
      .select("sender_type, content, created_at")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: false })
      .limit(20);
    const history: Array<{ role: "user" | "assistant"; content: string }> = [];
    const notes: string[] = [];
    for (const m of (past ?? []).reverse()) {
      if (!m.content) continue;
      if (m.sender_type === "system") notes.push(`${m.created_at}: ${m.content}`);
      else history.push({ role: m.sender_type === "customer" ? "user" : "assistant", content: m.content });
    }
    history.push({ role: "user", content: message });

    // Business knowledge, the same sources zivofy_ai uses.
    const queryEmbedding = await embed(openaiKey, message);
    const { data: chunks } = await admin.rpc("match_knowledge_chunks", {
      p_workspace_id: workspaceId,
      p_agent_id: agentId,
      p_query_embedding: queryEmbedding,
      p_match_count: 6,
    });
    const { data: learned } = await admin
      .from("ai_learned_answers")
      .select("question, answer, embedding")
      .eq("workspace_id", workspaceId)
      .eq("agent_id", agentId)
      .eq("is_active", true)
      .limit(100);
    const learnedMatches = (learned ?? [])
      .map((x: any) => {
        let v = x.embedding;
        if (typeof v === "string") { try { v = JSON.parse(v); } catch { v = null; } }
        return { ...x, score: Array.isArray(v) && v.length === queryEmbedding.length ? cosine(queryEmbedding, v.map(Number)) : 0 };
      })
      .filter((x: any) => x.score >= 0.72)
      .sort((a: any, b: any) => b.score - a.score)
      .slice(0, 3);

    const knowledge = [
      ...(chunks ?? []).map((x: any) => x.content),
      ...learnedMatches.map((x: any) => `Q: ${x.question}\nA: ${x.answer}`),
    ].join("\n\n---\n\n");

    const instructions = [
      agent.role_prompt?.trim() || "You are the business's customer service representative.",
      `Your name is ${agent.name}. Tone: ${agent.tone || "friendly"}.`,
      "You are speaking on a PHONE CALL. Your words are read aloud.",
      `Answer in ${language}. If the caller mixes languages, use the main one they speak.`,
      "Keep each answer to one or two short sentences, then let the caller speak. No lists, no symbols, no web links, no emojis.",
      "Speak like an experienced staff member who knows the business. State facts directly in 'we' form. Example: say 'We give a refund only when the item is returned within 5 days of delivery.'",
      "Never mention policies, documents, a knowledge base, files, searching or checking. Never say you are an AI.",
      "Never invent prices, rules, stock or facts that are not in the business information below.",
      "Payments: customers pay by bank transfer. Give the bank details only if they are in the business information. Ask the customer to send the receipt to the business's WhatsApp. NEVER say a payment is received or confirmed; say the team will confirm it shortly.",
      ownerAvailable
        ? "If the business information does not answer the question, or the caller asks for a person, or the caller is upset, call the transfer_to_owner tool instead of guessing."
        : "If the business information does not answer the question, or the caller asks for a person, say a colleague will call them back and ask for their message.",
      notes.length ? `NOTES FROM EARLIER CALLS WITH THIS CALLER:\n${notes.join("\n")}` : "",
      knowledge ? `BUSINESS INFORMATION:\n${knowledge}` : "No business information matched this question.",
    ].filter(Boolean).join("\n\n");

    const tools = ownerAvailable
      ? [{
        type: "function",
        name: "transfer_to_owner",
        description: "Connect the caller to the business owner by phone.",
        parameters: {
          type: "object",
          properties: { reason: { type: "string", description: "Short reason, for the owner." } },
          required: ["reason"],
          additionalProperties: false,
        },
      }]
      : [];

    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${openaiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: CHAT_MODEL, instructions, input: history, ...(tools.length ? { tools } : {}) }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(`AI request failed with HTTP ${response.status}`);

    const transfer = (result.output ?? []).find((x: any) => x.type === "function_call" && x.name === "transfer_to_owner");
    if (transfer) {
      let reason = "The caller needs help the agent could not give.";
      try { reason = String(JSON.parse(transfer.arguments || "{}").reason || reason); } catch { /* keep default */ }
      return json({ success: true, answer: "", transfer_to_owner: true, transfer_reason: reason });
    }

    const answer = (result.output ?? [])
      .flatMap((x: any) => x.content ?? [])
      .filter((x: any) => x.type === "output_text")
      .map((x: any) => x.text)
      .join(" ")
      .trim();
    return json({ success: true, answer, transfer_to_owner: false, transfer_reason: null, usage: result.usage ?? null });
  } catch (error) {
    console.error("voice_ai error:", error);
    return json({ success: false, error: error instanceof Error ? error.message : "Unexpected error." }, 500);
  }
});
