import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  aiTurn,
  awayMessage,
  buildInstructions,
  isOpen,
  nextOpening,
  normalizeHandoff,
  parseHandoff,
  pickRate,
  shouldSendAway,
  surfaceAllowed,
  waitingTimeMs,
} from "./logic.ts";

// 2026-12-21 is a Monday. Lagos is UTC+1.
const lagos = (iso: string) => new Date(iso + "+01:00");
const weekdays9to5 = { always_on: false, active_from: "09:00:00", active_to: "17:00:00", active_days: [1, 2, 3, 4, 5], timezone: "Africa/Lagos" };

Deno.test("always on is always open", () => {
  assert(isOpen({ ...weekdays9to5, always_on: true }, lagos("2026-12-20T03:00:00")));
});

Deno.test("weekday hours", () => {
  assert(isOpen(weekdays9to5, lagos("2026-12-21T09:00:00")));
  assert(isOpen(weekdays9to5, lagos("2026-12-21T16:59:00")));
  assert(!isOpen(weekdays9to5, lagos("2026-12-21T17:00:00")));
  assert(!isOpen(weekdays9to5, lagos("2026-12-21T08:59:00")));
  assert(!isOpen(weekdays9to5, lagos("2026-12-20T12:00:00"))); // Sunday
});

Deno.test("time zone is respected", () => {
  // 08:30 UTC is 09:30 in Lagos: open.
  assert(isOpen(weekdays9to5, new Date("2026-12-21T08:30:00Z")));
});

Deno.test("overnight hours", () => {
  const night = { always_on: false, active_from: "20:00", active_to: "02:00", active_days: [5], timezone: "Africa/Lagos" }; // Friday night
  assert(isOpen(night, lagos("2026-12-25T21:00:00"))); // Friday 21:00
  assert(isOpen(night, lagos("2026-12-26T01:30:00"))); // Saturday 01:30, still Friday's shift
  assert(!isOpen(night, lagos("2026-12-26T21:00:00"))); // Saturday night
});

Deno.test("next opening text", () => {
  assertEquals(nextOpening(weekdays9to5, lagos("2026-12-21T07:00:00")), "today at 09:00");
  assertEquals(nextOpening(weekdays9to5, lagos("2026-12-21T18:00:00")), "tomorrow at 09:00");
  assertEquals(nextOpening(weekdays9to5, lagos("2026-12-25T18:00:00")), "on Monday at 09:00");
  assert(awayMessage(weekdays9to5, lagos("2026-12-25T18:00:00")).includes("on Monday at 09:00"));
});

Deno.test("handoff tag", () => {
  assertEquals(parseHandoff("[HANDOFF] A team member will help you."), { handoff: true, text: "A team member will help you." });
  assertEquals(parseHandoff("Delivery is ₦2,000."), { handoff: false, text: "Delivery is ₦2,000." });
});

Deno.test("waiting time", () => {
  assertEquals(waitingTimeMs("30m"), 1_800_000);
  assertEquals(waitingTimeMs("2h"), 7_200_000);
  assertEquals(waitingTimeMs("never"), null);
});

Deno.test("handoff config falls back to agent row", () => {
  const c = normalizeHandoff(null, { human_handoff_enabled: true, human_handoff_message: "Hold on", human_handoff_timeout_minutes: 15 });
  assertEquals(c, { enabled: true, waitingTime: "15m", holdingMessage: "Hold on" });
  assertEquals(normalizeHandoff({ enabled: false, waitingTime: "1h", holdingMessage: "" }).holdingMessage.length > 10, true);
});

Deno.test("who answers the conversation", () => {
  const h = { enabled: true, waitingTime: "30m", holdingMessage: "x" };
  const now = new Date("2026-12-21T10:00:00Z");
  const base = { status: "open", handling_mode: "ai", handoff_status: "ai_handling", handoff_requested_at: null };
  assertEquals(aiTurn(base, h, null, now), "answer");
  assertEquals(aiTurn({ ...base, handling_mode: "human" }, h, null, now), "blocked");
  assertEquals(aiTurn({ ...base, handoff_status: "human_handling" }, h, null, now), "blocked");
  const asked = { ...base, handoff_status: "needs_human", handoff_requested_at: "2026-12-21T09:50:00Z" };
  assertEquals(aiTurn(asked, h, null, now), "blocked"); // only 10 minutes
  const longAgo = { ...asked, handoff_requested_at: "2026-12-21T09:00:00Z" };
  assertEquals(aiTurn(longAgo, h, null, now), "resume");
  assertEquals(aiTurn(longAgo, h, "2026-12-21T09:10:00Z", now), "blocked"); // staff replied
  assertEquals(aiTurn(longAgo, { ...h, waitingTime: "never" }, null, now), "blocked");
});

Deno.test("comments never get AI replies", () => {
  assertEquals(surfaceAllowed("comment", { replyComments: true }), false);
  assertEquals(surfaceAllowed("dm", { replyDMs: false }), false);
  assertEquals(surfaceAllowed("dm", null), true);
  assertEquals(surfaceAllowed("call", { replyDMs: false }), true);
});

Deno.test("away message once per 12 hours", () => {
  const now = new Date("2026-12-21T20:00:00Z");
  assert(shouldSendAway(null, now));
  assert(!shouldSendAway("2026-12-21T19:00:00Z", now));
  assert(shouldSendAway("2026-12-21T07:00:00Z", now));
});

Deno.test("instructions carry payment rule, handoff and memory", () => {
  const text = buildInstructions({ agentName: "Nora", rolePrompt: "Sell shoes.", tone: null, language: null, knowledgeContext: "", customerSummary: "Likes size 42.", handoffEnabled: true, hasTools: false });
  assert(text.includes("Never say a payment has been received"));
  assert(text.includes("[HANDOFF]"));
  assert(text.includes("Likes size 42."));
});

Deno.test("rate picking", () => {
  assertEquals(pickRate([], "whatsapp"), 0);
  assertEquals(pickRate([{ channel: null, tokens_per_unit: 10 }], "whatsapp"), 10);
  assertEquals(pickRate([{ channel: null, tokens_per_unit: 10 }, { channel: "whatsapp", tokens_per_unit: 25 }], "whatsapp"), 25);
});
