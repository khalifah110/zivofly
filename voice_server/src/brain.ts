// Sends the caller's audio to the voice_ai edge function (Google Gemini).
// Gemini hears it, works out the language, and writes the answer as text.
import { config } from "./config.js";
import { mulawToPcmWav } from "./audio.js";
import type { LanguageCode } from "./speech.js";

export type AgentTurn = {
  heard: string;
  language: LanguageCode | null;
  answer: string;
  transfer_to_owner: boolean;
  transfer_reason: string | null;
};

const LANGS = new Set(["en", "pcm", "ha", "yo", "ig"]);

async function callVoiceAi(payload: Record<string, unknown>, timeoutMs: number): Promise<any> {
  const response = await fetch(`${config.supabase_url}/functions/v1/${config.voice_ai_function}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.supabase_secret_role_key}`,
      apikey: config.supabase_secret_role_key,
      "x-zivofly-internal-key": config.supabase_secret_role_key,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const body = (await response.json().catch(() => ({}))) as any;
  if (!response.ok || body.success !== true) {
    throw new Error(`voice_ai failed (${response.status}): ${body.error ?? "no answer"}`);
  }
  return body;
}

// One turn of a live call: caller audio (8 kHz mu-law) in, the agent's answer out.
export async function askAgent(input: {
  workspace_id: string;
  agent_id: string;
  conversation_id: string;
  audio_mulaw: Uint8Array;
  language: LanguageCode | null;
  owner_available: boolean;
}): Promise<AgentTurn> {
  const body = await callVoiceAi({
    action: "turn",
    workspace_id: input.workspace_id,
    agent_id: input.agent_id,
    conversation_id: input.conversation_id,
    language: input.language,
    owner_available: input.owner_available,
    audio_mime_type: "audio/wav",
    audio_base64: Buffer.from(mulawToPcmWav(input.audio_mulaw)).toString("base64"),
  }, 20000);
  return {
    heard: String(body.heard ?? "").trim(),
    language: LANGS.has(body.language) ? body.language : null,
    answer: String(body.answer ?? "").trim(),
    transfer_to_owner: body.transfer_to_owner === true,
    transfer_reason: typeof body.transfer_reason === "string" ? body.transfer_reason : null,
  };
}

// Turns a call recording (the owner's talk with the customer) into text.
export async function transcribeRecording(audio: Uint8Array, mimeType = "audio/wav"): Promise<string> {
  const body = await callVoiceAi({
    action: "transcribe",
    audio_mime_type: mimeType,
    audio_base64: Buffer.from(audio).toString("base64"),
  }, 90000);
  return String(body.text ?? "").trim();
}

// Gemini Live: the agent's instructions and the memory of this caller, read once when the call starts.
export async function liveSetup(input: {
  workspace_id: string;
  agent_id: string;
  conversation_id: string;
  owner_available: boolean;
}): Promise<{ instructions: string; history: string }> {
  const body = await callVoiceAi({ action: "live_setup", ...input }, 10000);
  return { instructions: String(body.instructions ?? ""), history: String(body.history ?? "") };
}

// Gemini Live: business information for one question (same knowledge as the chat agent).
export async function searchKnowledge(input: {
  workspace_id: string;
  agent_id: string;
  conversation_id: string;
  query: string;
}): Promise<string> {
  const body = await callVoiceAi({ action: "knowledge", ...input }, 8000);
  return String(body.text ?? "");
}
