import { assert, assertEquals } from "jsr:@std/assert@1";
import { maskDeep, maskPII } from "./pii.ts";
import { checkReply, findPrices } from "./guardrails.ts";
import { Tracer } from "./trace.ts";

Deno.test("PII: emails, phones, cards and bank numbers are hidden", () => {
  assertEquals(maskPII("Mail me at amina.shop@gmail.com"), "Mail me at [email]");
  assertEquals(maskPII("Call 08031234567 or +234 803 123 4567"), "Call [phone] or [phone]");
  assertEquals(maskPII("My card 4111 1111 1111 1111"), "My card [card]");
  assertEquals(maskPII("Account 0123456789, GTBank"), "Account [account], GTBank");
  assertEquals(maskPII("UK +44 20 7946 0958"), "UK [phone]");
});

Deno.test("PII: normal numbers stay", () => {
  assertEquals(maskPII("White shirt ₦12,000, size 42, 3 pieces"), "White shirt ₦12,000, size 42, 3 pieces");
  assertEquals(maskPII("Order 2026-12-25"), "Order 2026-12-25");
  // 16 digits that fail the card check are still hidden as a long number
  assertEquals(maskPII("1234567812345678"), "[account]");
});

Deno.test("PII: nested tool data is masked", () => {
  assertEquals(maskDeep({ phone: "08031234567", rows: [["Ada", "ada@x.com"]] }), { phone: "[phone]", rows: [["Ada", "[email]"]] });
});

Deno.test("prices are found in many styles", () => {
  assertEquals(findPrices("₦12,000 or N8000, NGN 5,500, $15, 20k, 3,000 naira").sort(), ["12000", "15", "20000", "3000", "5500", "8000"].sort());
});

Deno.test("guardrail: price from the sheet passes", () => {
  const r = checkReply("White shirt is ₦12,000. https://x.com/w.jpg", '{"rows":[["White shirt","12000"]]}');
  assert(r.ok, JSON.stringify(r));
});

Deno.test("guardrail: made-up price is blocked", () => {
  const r = checkReply("White shirt is ₦9,500.", '{"rows":[["White shirt","12000"]]}');
  assertEquals(r.failures.map((f) => f.rule), ["price_not_found"]);
});

Deno.test("guardrail: never confirm a payment (English and Pidgin)", () => {
  for (const t of ["Your payment has been received, thank you!", "We have received your transfer.", "Payment confirmed ✅", "We don receive your money"]) {
    assert(checkReply(t, "").failures.some((f) => f.rule === "payment_confirmed"), t);
  }
  assert(checkReply("Our team will check your payment and confirm it to you.", "").ok);
});

Deno.test("guardrail: rude words and AI talk are blocked", () => {
  assertEquals(checkReply("Don't be stupid.", "").failures[0].rule, "rude");
  assertEquals(checkReply("As an AI, I cannot do that.", "").failures[0].rule, "reveals_ai");
  assertEquals(checkReply("I checked our knowledge base.", "").failures[0].rule, "reveals_ai");
  assert(checkReply("We open at 9am on Monday.", "").ok);
});

Deno.test("trace: steps, tools and masked text are saved", async () => {
  let saved: any = null;
  const admin = { from: () => ({ insert: (row: any) => { saved = row; return Promise.resolve({ error: null }); } }) };
  const t = new Tracer(admin, { workspace_id: "w1", agent_id: "a1", input: "My number is 08031234567" });
  t.step("checks_start");
  t.tool("sheets_lookup", { query: "white shirt" }, { success: true }, 120);
  t.step("ai_reply", { model: "gpt-6-luna" });
  await t.finish("replied", { output: "Email us at a@b.com", tokens_charged: 5 });
  assertEquals(saved.status, "replied");
  assertEquals(saved.input_masked, "My number is [phone]");
  assertEquals(saved.output_masked, "Email us at [email]");
  assertEquals(saved.tools_used, ["sheets_lookup"]);
  assertEquals(saved.steps.map((s: any) => s.name), ["checks_start", "tool:sheets_lookup", "ai_reply"]);
  assertEquals(saved.tokens_charged, 5);
});

Deno.test("trace: a failed save never throws", async () => {
  const admin = { from: () => ({ insert: () => Promise.reject(new Error("db down")) }) };
  await new Tracer(admin, { workspace_id: "w1" }).finish("error");
});
