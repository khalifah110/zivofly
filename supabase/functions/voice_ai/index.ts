// voice_ai: the phone agent's brain, using Google Gemini.
// It hears the caller's audio, works out their language, and writes the answer as text
// (Plotweaver then speaks it). Phone calls only: it is separate from zivofy_ai on purpose,
// so WhatsApp, Instagram and Messenger replies are never affected.
// Only the Zivofly voice server calls it (x-zivofly-internal-key).
//
// Actions:
//   "turn"       caller audio -> { heard, language, answer, transfer_to_owner, transfer_reason }
//   "transcribe" a call recording -> { text }   (the owner's talk, so the AI remembers it)
//   "live_setup" -> { instructions, history }    (Gemini Live: the agent's instructions and memory of this caller)
//   "knowledge"  a question -> { text }          (Gemini Live: business information for one question)
import { createClient } from "npm:@supabase/supabase-js@2";

const DEFAULT_MODEL = "gemini-3.1-flash-lite";
const EMBEDDING_MODEL = "text-embedding-3-small"; // matches the saved knowledge_chunks
const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

const LANGUAGES: Record<string, string> = {
  en: "English",
  pcm: "Nigerian Pidgin",
  ha: "Hausa",
  yo: "Yoruba",
  ig: "Igbo",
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

function env(name: string): string {
  return (Deno.env.get(name) ?? Deno.env.get(name.toUpperCase()) ?? "").trim();
}

async function gemini(model: string, apiKey: string, body: unknown): Promise<any> {
  const response = await fetch(`${GEMINI_BASE}/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error("Gemini error:", JSON.stringify(result).slice(0, 500));
    throw new Error(`Gemini request failed with HTTP ${response.status}`);
  }
  return result;
}

function partsOf(result: any): any[] {
  return result?.candidates?.[0]?.content?.parts ?? [];
}

function textOf(result: any): string {
  return partsOf(result).filter((p: any) => typeof p.text === "string" && !p.thought).map((p: any) => p.text).join("").trim();
}

async function embed(openaiKey: string, text: string): Promise<number[] | null> {
  if (!openaiKey) return null;
  const response = await fetch("https://api.openai.com/v1/embeddings", {
    method: "POST",
    headers: { Authorization: `Bearer ${openaiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: EMBEDDING_MODEL, dimensions: 1536, input: [text] }),
  });
  if (!response.ok) return null;
  const result = await response.json();
  return result.data?.[0]?.embedding ?? null;
}

// Memory: the last messages with this caller, from this call and earlier calls.
async function loadMemory(admin: any, conversationId: string): Promise<{ contents: any[]; notes: string[] }> {
  const { data: past } = await admin
    .from("messages")
    .select("sender_type, content, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(20);
  const contents: any[] = [];
  const notes: string[] = [];
  for (const m of (past ?? []).reverse()) {
    if (!m.content) continue;
    if (m.sender_type === "system") { notes.push(`${m.created_at}: ${m.content}`); continue; }
    const role = m.sender_type === "customer" ? "user" : "model";
    const last = contents.at(-1);
    if (last && last.role === role) last.parts.push({ text: m.content });
    else contents.push({ role, parts: [{ text: m.content }] });
  }
  return { contents, notes };
}

// Business knowledge: the same saved chunks the chat agent uses.
async function findKnowledge(admin: any, workspaceId: string, agentId: string, question: string): Promise<string> {
  const queryEmbedding = await embed(env("gpt_api"), question);
  if (!queryEmbedding) return "";
  const { data: chunks } = await admin.rpc("match_knowledge_chunks", {
    p_workspace_id: workspaceId,
    p_agent_id: agentId,
    p_query_embedding: queryEmbedding,
    p_match_count: 6,
  });
  return (chunks ?? []).map((x: any) => x.content).join("\n\n---\n\n");
}

async function loadLearned(admin: any, workspaceId: string, agentId: string): Promise<string> {
  const { data: learned } = await admin
    .from("ai_learned_answers")
    .select("question, answer")
    .eq("workspace_id", workspaceId)
    .eq("agent_id", agentId)
    .eq("is_active", true)
    .limit(20);
  return (learned ?? []).map((x: any) => `Q: ${x.question}\nA: ${x.answer}`).join("\n\n");
}

function buildInstructions(input: {
  agent: { name: string; role_prompt: string | null; tone: string | null };
  languageRule: string;
  ownerAvailable: boolean;
  notes: string[];
  knowledge: string;
  learnedText: string;
  live: boolean;
}): string {
  const { agent, ownerAvailable } = input;
  return [
    agent.role_prompt?.trim() || "You are the business's customer service representative.",
    `Your name is ${agent.name}. Tone: ${agent.tone || "friendly"}.`,
    "You are speaking on a PHONE CALL. Your words are heard, not read.",
    input.languageRule,
    "Keep each answer to one or two short sentences, then let the caller speak. No lists, no symbols, no web links, no emojis.",
    "Speak like an experienced staff member who knows the business. State facts directly in 'we' form. Example: 'We give a refund only when the item is returned within 5 days of delivery.'",
    "Never mention policies, documents, a knowledge base, files, searching or checking. Never say you are an AI.",
    input.live
      ? "Before you answer any question about the business (prices, products, stock, delivery, opening hours, rules, bank details), call search_business_info with the question. Never invent prices, rules, stock or facts it does not give you."
      : "Never invent prices, rules, stock or facts that are not in the business information below.",
    "Payments: customers pay by bank transfer. Give bank details only if they are in the business information. Ask the customer to send the receipt to the business's WhatsApp. NEVER say a payment is received or confirmed; say the team will confirm it shortly.",
    ownerAvailable
      ? "If the business information does not answer the question, or the caller asks for a person, or the caller is upset, call the transfer_to_owner function instead of guessing."
      : "If the business information does not answer the question, or the caller asks for a person, say a colleague will call them back and ask for their message.",
    input.notes.length ? `NOTES FROM EARLIER CALLS WITH THIS CALLER:\n${input.notes.join("\n")}` : "",
    input.live ? "" : (input.knowledge ? `BUSINESS INFORMATION:\n${input.knowledge}` : "No business information matched this question."),
    input.learnedText ? `OWNER-APPROVED ANSWERS:\n${input.learnedText}` : "",
  ].filter(Boolean).join("\n\n");
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ success: false, error: "Method not allowed." }, 405);

  const serviceRoleKey = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!safeEqual(serviceRoleKey, req.headers.get("x-zivofly-internal-key") ?? "")) {
    return json({ success: false, error: "Not allowed." }, 401);
  }
  const supabaseUrl = env("SUPABASE_URL");
  const geminiKey = env("gemini_api_key");
  const model = env("gemini_voice_model") || DEFAULT_MODEL;
  if (!supabaseUrl || !geminiKey) return json({ success: false, error: "Server configuration missing." }, 500);

  try {
    const body = await req.json();
    const audio = String(body.audio_base64 ?? "");
    const mimeType = String(body.audio_mime_type ?? "audio/wav");
    const needsAudio = body.action === "transcribe" || !body.action || body.action === "turn";
    if (needsAudio && !audio) return json({ success: false, error: "audio_base64 is required." }, 400);
    if (audio.length > 18_000_000) return json({ success: false, error: "Audio is too long." }, 413);

    // ---------------------------------------------------- transcribe a recording
    if (body.action === "transcribe") {
      const result = await gemini(model, geminiKey, {
        contents: [{
          role: "user",
          parts: [
            { inlineData: { mimeType, data: audio } },
            { text: "Write down what was said in this phone call between a customer and a business owner, in the language spoken. Label lines 'Customer:' and 'Owner:' when you can tell them apart. Text only." },
          ],
        }],
      });
      return json({ success: true, text: textOf(result) });
    }

    // ---------------------------------------------------- one turn of a live call
    const workspaceId = String(body.workspace_id ?? "");
    const agentId = String(body.agent_id ?? "");
    const conversationId = String(body.conversation_id ?? "");
    const lastLanguage = LANGUAGES[String(body.language)] ? String(body.language) : "";
    const ownerAvailable = body.owner_available === true;
    if (!workspaceId || !agentId || !conversationId) {
      return json({ success: false, error: "workspace_id, agent_id and conversation_id are required." }, 400);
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

    // ---------------------------------------------------- Gemini Live: business info for one question
    if (body.action === "knowledge") {
      const question = String(body.query ?? "").trim().slice(0, 1000);
      if (!question) return json({ success: true, text: "" });
      const text = await findKnowledge(admin, workspaceId, agentId, question);
      return json({ success: true, text: text || "No business information found for this question." });
    }

    // ---------------------------------------------------- Gemini Live: instructions + memory of this caller
    if (body.action === "live_setup") {
      const memory = await loadMemory(admin, conversationId);
      const learnedText = await loadLearned(admin, workspaceId, agentId);
      const instructions = buildInstructions({
        agent,
        languageRule: "Answer in the language the caller is using: English, Nigerian Pidgin, Hausa, Yoruba or Igbo. If they switch or mix, follow them.",
        ownerAvailable,
        notes: memory.notes,
        knowledge: "",
        learnedText,
        live: true,
      });
      const history = memory.contents
        .map((c: any) => `${c.role === "user" ? "Customer" : "You"}: ${c.parts.map((p: any) => p.text).join(" ")}`)
        .join("\n");
      return json({ success: true, instructions, history });
    }

    // Step 1: hear. Gemini writes down what the caller said and names the language.
    const heardResult = await gemini(model, geminiKey, {
      contents: [{
        role: "user",
        parts: [
          { inlineData: { mimeType, data: audio } },
          { text: "A customer is speaking on a phone call to a Nigerian business. They may speak English, Nigerian Pidgin, Hausa, Yoruba or Igbo, or mix them. Write down exactly what they said, in the words they used. Give the main language code: en, pcm, ha, yo or ig. If there is no clear speech, return an empty transcript." },
        ],
      }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: {
          type: "OBJECT",
          properties: {
            transcript: { type: "STRING" },
            language: { type: "STRING", enum: ["en", "pcm", "ha", "yo", "ig"] },
          },
          required: ["transcript", "language"],
        },
      },
    });
    let heard = { transcript: "", language: lastLanguage || "en" };
    try { heard = { ...heard, ...JSON.parse(textOf(heardResult) || "{}") }; } catch { /* keep empty */ }
    const transcript = String(heard.transcript ?? "").trim().slice(0, 4000);
    const language = LANGUAGES[heard.language] ? heard.language : (lastLanguage || "en");
    if (!transcript) {
      return json({ success: true, heard: "", language, answer: "", transfer_to_owner: false, transfer_reason: null });
    }

    const memory = await loadMemory(admin, conversationId);
    const contents = memory.contents;
    if (contents.at(-1)?.role === "user") contents.at(-1).parts.push({ text: transcript });
    else contents.push({ role: "user", parts: [{ text: transcript }] });

    const knowledge = await findKnowledge(admin, workspaceId, agentId, transcript);
    const learnedText = await loadLearned(admin, workspaceId, agentId);
    const instructions = buildInstructions({
      agent,
      languageRule: `Answer in ${LANGUAGES[language]}, the language the caller is using now.`,
      ownerAvailable,
      notes: memory.notes,
      knowledge,
      learnedText,
      live: false,
    });

    // Step 2: think and write the answer.
    const answerResult = await gemini(model, geminiKey, {
      systemInstruction: { parts: [{ text: instructions }] },
      contents,
      ...(ownerAvailable
        ? {
          tools: [{
            functionDeclarations: [{
              name: "transfer_to_owner",
              description: "Connect the caller to the business owner by phone.",
              parameters: {
                type: "OBJECT",
                properties: { reason: { type: "STRING", description: "Short reason, for the owner." } },
                required: ["reason"],
              },
            }],
          }],
        }
        : {}),
    });

    const transfer = partsOf(answerResult).find((p: any) => p.functionCall?.name === "transfer_to_owner");
    if (transfer) {
      const reason = String(transfer.functionCall.args?.reason || "The caller needs help the agent could not give.");
      return json({ success: true, heard: transcript, language, answer: "", transfer_to_owner: true, transfer_reason: reason });
    }

    return json({
      success: true,
      heard: transcript,
      language,
      answer: textOf(answerResult),
      transfer_to_owner: false,
      transfer_reason: null,
      usage: { hearing: heardResult.usageMetadata ?? null, answer: answerResult.usageMetadata ?? null },
    });
  } catch (error) {
    console.error("voice_ai error:", error);
    return json({ success: false, error: error instanceof Error ? error.message : "Unexpected error." }, 500);
  }
});
