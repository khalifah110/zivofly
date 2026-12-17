// Asks the voice_ai edge function what the agent should say next.
import { config } from "./config.js";
import type { LanguageCode } from "./speech.js";

export type AgentTurn = {
  answer: string;
  transfer_to_owner: boolean;
  transfer_reason: string | null;
};

export async function askAgent(input: {
  workspace_id: string;
  agent_id: string;
  conversation_id: string;
  message: string;
  language: LanguageCode;
  owner_available: boolean;
}): Promise<AgentTurn> {
  const response = await fetch(`${config.supabase_url}/functions/v1/${config.voice_ai_function}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.supabase_secret_role_key}`,
      apikey: config.supabase_secret_role_key,
      "x-zivofly-internal-key": config.supabase_secret_role_key,
    },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(20000),
  });
  const body = (await response.json().catch(() => ({}))) as Partial<AgentTurn> & { error?: string };
  if (!response.ok || typeof body.answer !== "string") {
    throw new Error(`voice_ai failed (${response.status}): ${body.error ?? "no answer"}`);
  }
  return {
    answer: body.answer.trim(),
    transfer_to_owner: body.transfer_to_owner === true,
    transfer_reason: typeof body.transfer_reason === "string" ? body.transfer_reason : null,
  };
}
