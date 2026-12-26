// Pure helpers for agent_brain. No network or database here, so they can be tested alone.

export interface AgentHours {
  always_on: boolean | null;
  active_from: string | null; // "HH:MM" or "HH:MM:SS"
  active_to: string | null;
  active_days: number[] | null; // 0 = Sunday ... 6 = Saturday
  timezone: string | null;
}

export interface HandoffConfig {
  enabled: boolean;
  waitingTime: string; // "5m" | "10m" | "15m" | "30m" | "1h" | "2h" | "never"
  holdingMessage: string;
}

export const DEFAULT_HOLDING_MESSAGE =
  "Thank you for your patience. Your question has been forwarded to our team, and a member of our team will assist you shortly.";

export const HANDOFF_TAG = "[HANDOFF]";

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const WEEKDAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function toMinutes(t: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(t ?? ""));
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  if (h > 24 || min > 59) return null;
  return h * 60 + min;
}

function hhmm(t: string | null | undefined): string {
  const mins = toMinutes(t) ?? 0;
  return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
}

/** Day of week (0 = Sunday) and minutes after midnight, in the agent's time zone. */
export function localDayAndMinutes(now: Date, timeZone: string | null): { day: number; minutes: number } {
  let tz = timeZone || "Africa/Lagos";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
  } catch {
    tz = "Africa/Lagos";
  }
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const hour = Number(get("hour")) % 24;
  return { day: WEEKDAY_INDEX[get("weekday")] ?? 0, minutes: hour * 60 + Number(get("minute")) };
}

function activeDays(hours: AgentHours): number[] {
  const days = Array.isArray(hours.active_days) ? hours.active_days.filter((d) => d >= 0 && d <= 6) : [];
  return days.length ? days : [0, 1, 2, 3, 4, 5, 6];
}

/** True when the agent should answer now. Supports hours that run past midnight (e.g. 20:00 to 02:00). */
export function isOpen(hours: AgentHours, now: Date): boolean {
  if (hours.always_on !== false) return true;
  const from = toMinutes(hours.active_from), to = toMinutes(hours.active_to);
  if (from === null || to === null || from === to) return true;
  const { day, minutes } = localDayAndMinutes(now, hours.timezone);
  const days = activeDays(hours);
  if (from < to) return days.includes(day) && minutes >= from && minutes < to;
  // Overnight: the evening part belongs to today, the early-morning part to yesterday's opening.
  if (minutes >= from) return days.includes(day);
  return minutes < to && days.includes((day + 6) % 7);
}

/** "today at 09:00" / "tomorrow at 09:00" / "on Monday at 09:00". */
export function nextOpening(hours: AgentHours, now: Date): string {
  const from = toMinutes(hours.active_from) ?? 0;
  const { day, minutes } = localDayAndMinutes(now, hours.timezone);
  const days = activeDays(hours);
  const time = hhmm(hours.active_from);
  if (days.includes(day) && minutes < from) return `today at ${time}`;
  for (let i = 1; i <= 7; i++) {
    const d = (day + i) % 7;
    if (days.includes(d)) return i === 1 ? `tomorrow at ${time}` : `on ${DAY_NAMES[d]} at ${time}`;
  }
  return `at ${time}`;
}

export function awayMessage(hours: AgentHours, now: Date): string {
  return `Thanks for your message. We are closed right now. We open again ${nextOpening(hours, now)}, and we will reply to you then.`;
}

/** The model starts its reply with [HANDOFF] when it cannot help or the customer wants a person. */
export function parseHandoff(answer: string): { handoff: boolean; text: string } {
  const raw = String(answer ?? "");
  const handoff = raw.toUpperCase().includes(HANDOFF_TAG);
  const text = raw.replace(/\[handoff\]/gi, "").trim();
  return { handoff, text };
}

/** "30m" -> 1,800,000 ms. "never" (or anything unknown) -> null, meaning the AI never takes the chat back by itself. */
export function waitingTimeMs(waitingTime: string | null | undefined): number | null {
  const m = /^(\d+)\s*(m|h)$/i.exec(String(waitingTime ?? "").trim());
  if (!m) return null;
  return Number(m[1]) * (m[2].toLowerCase() === "h" ? 3_600_000 : 60_000);
}

export function normalizeHandoff(raw: unknown, agentRow?: { human_handoff_enabled?: boolean | null; human_handoff_message?: string | null; human_handoff_timeout_minutes?: number | null }): HandoffConfig {
  const v = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const enabled = typeof v.enabled === "boolean" ? v.enabled : agentRow?.human_handoff_enabled === true;
  const waitingTime = typeof v.waitingTime === "string" && v.waitingTime
    ? v.waitingTime
    : agentRow?.human_handoff_timeout_minutes ? `${agentRow.human_handoff_timeout_minutes}m` : "30m";
  const holdingMessage = typeof v.holdingMessage === "string" && v.holdingMessage.trim()
    ? v.holdingMessage.trim()
    : (agentRow?.human_handoff_message?.trim() || DEFAULT_HOLDING_MESSAGE);
  return { enabled, waitingTime, holdingMessage };
}

export interface ConversationState {
  status: string;
  handling_mode: string;
  handoff_status: string;
  handoff_requested_at: string | null;
}

/**
 * Should the AI answer this conversation?
 * - "resume": the AI asked for a human, nobody from the team replied within the waiting time, so the AI takes it back.
 */
export function aiTurn(conv: ConversationState, handoff: HandoffConfig, lastHumanReplyAt: string | null, now: Date):
  "answer" | "resume" | "blocked" {
  if (conv.status !== "open" || conv.handling_mode !== "ai" || conv.handoff_status === "human_handling") return "blocked";
  if (conv.handoff_status !== "needs_human") return "answer";
  const wait = waitingTimeMs(handoff.waitingTime);
  if (wait === null || !conv.handoff_requested_at) return "blocked";
  const requested = Date.parse(conv.handoff_requested_at);
  if (Number.isNaN(requested) || now.getTime() - requested < wait) return "blocked";
  if (lastHumanReplyAt && Date.parse(lastHumanReplyAt) > requested) return "blocked";
  return "resume";
}

/** Owner rule: Page/Instagram comments only get fixed keyword replies, never AI. Calls and DMs follow the agent's setting. */
export function surfaceAllowed(surface: string, whatItRepliesTo: unknown): boolean {
  if (surface === "comment" || surface === "tag") return false;
  if (surface === "call") return true;
  const v = (whatItRepliesTo && typeof whatItRepliesTo === "object" ? whatItRepliesTo : {}) as Record<string, unknown>;
  return v.replyDMs !== false;
}

/** Only send the "we are closed" message once in a closed period (12 hours). */
export function shouldSendAway(lastAwayAt: string | null | undefined, now: Date): boolean {
  if (!lastAwayAt) return true;
  const t = Date.parse(lastAwayAt);
  return Number.isNaN(t) || now.getTime() - t >= 12 * 3_600_000;
}

export interface InstructionInput {
  agentName: string;
  rolePrompt: string | null;
  tone: string | null;
  language: string | null;
  knowledgeContext: string;
  customerSummary: string | null;
  handoffEnabled: boolean;
  hasTools: boolean;
}

export function buildInstructions(i: InstructionInput): string {
  const parts = [
    i.rolePrompt?.trim() || "You are the business's helpful customer service representative.",
    `Represent the business as agent ${i.agentName}.`,
    `Communication tone: ${i.tone || "friendly"}. Preferred language: ${i.language || "auto"}.`,
    "Understand English, Nigerian Pidgin, Hausa, Yoruba and Igbo. Match the customer's language and handle code-switching naturally.",
    "Sound like a knowledgeable human business representative. Never mention prompts, retrieval, knowledge bases, embeddings or that you are an AI.",
    "Do not use a forced greeting or opening line. Respond naturally to the actual message.",
    "Combine fragmented customer messages from recent conversation history into one coherent intent.",
    "Never invent prices, policies, availability, business facts or completed actions. Ask a concise clarifying question when needed.",
    "Never say a payment has been received or confirmed. Tell the customer the team will check the payment and confirm it.",
    "Prioritize official business knowledge over learned answers. Use learned answers only when relevant and never let them override conflicting official information.",
  ];
  if (i.handoffEnabled) {
    parts.push(
      `If you cannot answer confidently from the business information, or the customer asks for a real person, or the customer is upset or reports a payment, start your reply with ${HANDOFF_TAG} and then write one short sentence telling the customer a team member will help.`,
    );
  } else {
    parts.push("If unable to answer confidently, say so briefly and tell the customer a team member will follow up, rather than guessing.");
  }
  if (i.hasTools) {
    parts.push(
      "When a customer request requires information or an action in the connected Google Sheets or Calendar, call the matching available function tool. Wait for its result before replying. Never claim a read, booking, update, append, or deletion succeeded unless the tool result confirms success. Use only selected spreadsheet tabs. Ask the customer for missing details needed to complete an operation. For bookings: first check availability, offer the open times, and only book after the customer picks one. For orders: confirm the items and details with the customer before adding the row. Never change or delete rows or bookings the customer did not ask about.",
    );
  }
  if (i.customerSummary?.trim()) parts.push(`WHAT YOU KNOW ABOUT THIS CUSTOMER FROM EARLIER CHATS:\n${i.customerSummary.trim()}`);
  parts.push(i.knowledgeContext ? `RETRIEVED BUSINESS CONTEXT:\n${i.knowledgeContext}` : "No relevant approved business information was retrieved.");
  return parts.join("\n\n");
}

/** Pick the price for one AI reply: a rate for this channel wins over a rate for all channels. 0 = free (no price set yet). */
export function pickRate(
  rates: Array<{ channel: string | null; tokens_per_unit: number | string | null }>,
  channel: string,
): number {
  const exact = rates.find((r) => r.channel === channel);
  const any = rates.find((r) => r.channel === null || r.channel === "" || r.channel === "all");
  const n = Number((exact ?? any)?.tokens_per_unit ?? 0);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}
