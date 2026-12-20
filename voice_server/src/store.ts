// Database work for phone calls. Uses only phone rows (channel = 'phone', surface = 'call').
// It never reads or changes WhatsApp, Instagram or Messenger connections.
import { createClient } from "@supabase/supabase-js";
import { config, call_defaults } from "./config.js";

const db = createClient(config.supabase_url, config.supabase_secret_role_key, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

export type PhoneSettings = {
  owner_second_number_e164: string | null;
  owner_ring_seconds: number;
  reconnect_window_minutes: number;
  voice_clone_enabled: boolean;
  voice_clone_id: string | null;
  default_language: string;
  greeting: string | null;
  recording_notice: string;
};

export type PhoneConnection = {
  id: string;
  workspace_id: string;
  agent_id: string;
  business_number_e164: string;
  settings: PhoneSettings;
};

function readSettings(raw: any): PhoneSettings {
  const s = raw && typeof raw === "object" ? raw : {};
  return {
    owner_second_number_e164: typeof s.owner_second_number_e164 === "string" ? s.owner_second_number_e164 : null,
    owner_ring_seconds: Number(s.owner_ring_seconds) || call_defaults.owner_ring_seconds,
    reconnect_window_minutes: Number(s.reconnect_window_minutes) || call_defaults.reconnect_window_minutes,
    voice_clone_enabled: s.voice_clone_enabled === true,
    voice_clone_id: typeof s.voice_clone_id === "string" ? s.voice_clone_id : null,
    default_language: typeof s.default_language === "string" ? s.default_language : "en",
    greeting: typeof s.greeting === "string" && s.greeting.trim() ? s.greeting.trim() : null,
    recording_notice: typeof s.recording_notice === "string" && s.recording_notice.trim()
      ? s.recording_notice.trim()
      : "This call may be recorded to help us serve you better.",
  };
}

// The Zivofly cloud number the customer's call was forwarded to.
export async function findPhoneConnection(cloudNumber: string): Promise<PhoneConnection | null> {
  const { data, error } = await db
    .from("channel_connections")
    .select("id, workspace_id, agent_id, phone_number_e164, status, settings")
    .eq("channel", "phone")
    .eq("phone_number_e164", cloudNumber)
    .eq("status", "connected")
    .maybeSingle();
  if (error || !data || !data.agent_id) return null;
  return {
    id: data.id,
    workspace_id: data.workspace_id,
    agent_id: data.agent_id,
    business_number_e164: data.phone_number_e164,
    settings: readSettings(data.settings),
  };
}

// One conversation per caller number, so the AI remembers past calls from the same person.
export async function openConversation(conn: PhoneConnection, callerNumber: string): Promise<string> {
  const { data: existing } = await db
    .from("conversations")
    .select("id")
    .eq("connection_id", conn.id)
    .eq("external_conversation_id", callerNumber)
    .maybeSingle();

  const aiFirst = { status: "open", handling_mode: "ai", handoff_status: "ai_handling", updated_at: new Date().toISOString() };
  if (existing) {
    await db.from("conversations").update(aiFirst).eq("id", existing.id);
    return existing.id;
  }

  const { data, error } = await db
    .from("conversations")
    .insert({
      workspace_id: conn.workspace_id,
      connection_id: conn.id,
      agent_id: conn.agent_id,
      external_conversation_id: callerNumber,
      customer_name: callerNumber,
      customer_handle: callerNumber,
      surface: "call",
      ...aiFirst,
      metadata: { channel: "phone" },
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(`Could not open the call conversation: ${error?.message}`);
  return data.id;
}

export async function startCall(conn: PhoneConnection, conversationId: string, callSid: string, caller: string, provider: string): Promise<void> {
  await db.from("voice_calls").upsert(
    {
      workspace_id: conn.workspace_id,
      connection_id: conn.id,
      conversation_id: conversationId,
      provider,
      provider_call_id: callSid,
      caller_number_e164: caller,
      business_number_e164: conn.business_number_e164,
      owner_transfer_number_e164: conn.settings.owner_second_number_e164,
      status: "in_progress",
      started_at: new Date().toISOString(),
      answered_at: new Date().toISOString(),
      metadata: { mode: "ai_first" },
    },
    { onConflict: "provider_call_id", ignoreDuplicates: true },
  );
}

export async function updateCall(callSid: string, patch: Record<string, unknown>): Promise<void> {
  await db.from("voice_calls").update(patch).eq("provider_call_id", callSid);
}

export async function getCall(callSid: string) {
  const { data } = await db.from("voice_calls").select("*").eq("provider_call_id", callSid).maybeSingle();
  return data;
}

// Did this caller talk to the owner recently? Then we connect them straight back.
export async function recentOwnerCall(conversationId: string, windowMinutes: number): Promise<boolean> {
  const since = new Date(Date.now() - windowMinutes * 60_000).toISOString();
  const { data } = await db
    .from("voice_calls")
    .select("id, ended_at, metadata")
    .eq("conversation_id", conversationId)
    .eq("status", "transferred")
    .gte("ended_at", since)
    .order("ended_at", { ascending: false })
    .limit(1);
  return Boolean(data?.[0] && (data[0].metadata as any)?.owner_answered === true);
}

export async function saveMessage(
  conn: PhoneConnection,
  conversationId: string,
  sender: "customer" | "agent" | "human" | "system",
  content: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await db.from("messages").insert({
    workspace_id: conn.workspace_id,
    conversation_id: conversationId,
    sender_type: sender,
    direction: sender === "customer" ? "inbound" : sender === "system" ? "internal" : "outbound",
    content,
    media_type: "text",
    delivery_status: sender === "customer" ? "received" : "delivered",
    metadata: { channel: "phone", ...metadata },
  });
  await db
    .from("conversations")
    .update({ last_message_preview: content.slice(0, 240), last_message_at: new Date().toISOString() })
    .eq("id", conversationId);
}

export async function setHandoff(conversationId: string, status: "human_handling" | "needs_human" | "ai_handling", reason?: string): Promise<void> {
  const now = new Date().toISOString();
  await db
    .from("conversations")
    .update({
      handling_mode: status === "ai_handling" ? "ai" : "human",
      handoff_status: status,
      handoff_reason: reason ?? null,
      handoff_requested_at: status === "ai_handling" ? null : now,
      taken_over_at: status === "human_handling" ? now : null,
    })
    .eq("id", conversationId);
}

export async function notifyOwner(conn: PhoneConnection, title: string, body: string, metadata: Record<string, unknown>): Promise<void> {
  const { data: ws } = await db.from("workspaces").select("owner_user_id").eq("id", conn.workspace_id).maybeSingle();
  if (!ws?.owner_user_id) return;
  await db.from("notifications").insert({
    workspace_id: conn.workspace_id,
    recipient_user_id: ws.owner_user_id,
    notification_type: "phone_call",
    title,
    body,
    metadata,
  });
}
