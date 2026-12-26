import { assert, assertEquals } from "jsr:@std/assert@1";
import { cacheEligible, normalizeQuestion, pickCached } from "./cache.ts";
import { routeModel } from "./router.ts";
import { checkpointKey, stableJson, withCheckpoints } from "./checkpoint.ts";

const now = new Date("2026-12-25T12:00:00Z");
const row = (q: string, created: string, emb: number[] = [1, 0, 0]) =>
  ({ id: q, question_normalized: normalizeQuestion(q), answer: `A: ${q}`, embedding: emb, created_at: created });

Deno.test("cache: only stand-alone first text questions", () => {
  assert(cacheEligible({ priorMessages: 0, mediaType: "text", text: "Where is your shop?", testMode: false }));
  assert(!cacheEligible({ priorMessages: 2, mediaType: "text", text: "Where is your shop?", testMode: false }));
  assert(!cacheEligible({ priorMessages: 0, mediaType: "image", text: "this one", testMode: false }));
  assert(!cacheEligible({ priorMessages: 0, mediaType: "text", text: "hi", testMode: false }));
  assert(!cacheEligible({ priorMessages: 0, mediaType: "text", text: "Where is your shop?", testMode: true }));
});

Deno.test("cache: exact match after cleaning punctuation and case", () => {
  const hit = pickCached([row("Where is your shop?", "2026-12-25T10:00:00Z")], "where is your SHOP", [0, 1, 0], null, now);
  assertEquals(hit?.id, "Where is your shop?");
});

Deno.test("cache: close meaning matches, far meaning does not", () => {
  const rows = [row("Where is your shop?", "2026-12-25T10:00:00Z", [1, 0, 0])];
  assert(pickCached(rows, "Shop location?", [0.99, 0.05, 0], null, now));
  assertEquals(pickCached(rows, "How much is delivery?", [0.5, 0.8, 0], null, now), null);
});

Deno.test("cache: old answers and answers from before a knowledge change are not used", () => {
  const rows = [row("Where is your shop?", "2026-12-24T10:00:00Z")];
  assertEquals(pickCached(rows, "Where is your shop?", [1, 0, 0], null, now), null); // 26 hours old
  const fresh = [row("Where is your shop?", "2026-12-25T10:00:00Z")];
  assertEquals(pickCached(fresh, "Where is your shop?", [1, 0, 0], "2026-12-25T11:00:00Z", now), null); // knowledge changed after
});

Deno.test("router: hard messages go to the strong model", () => {
  const m = { fast: "gpt-6-luna", strong: "big-model" };
  assertEquals(routeModel({ text: "How much is the white shirt?", mediaType: "text", toolCount: 2 }, m), { tier: "fast", model: "gpt-6-luna", reason: "simple" });
  assertEquals(routeModel({ text: "Abeg reduce the price small", mediaType: "text", toolCount: 2 }, m).reason, "negotiation");
  assertEquals(routeModel({ text: "What is your last price?", mediaType: "text", toolCount: 0 }, m).tier, "strong");
  assertEquals(routeModel({ text: "My order was never delivered", mediaType: "text", toolCount: 0 }, m).reason, "complaint");
  assertEquals(routeModel({ text: "I want 20 cartons", mediaType: "text", toolCount: 0 }, m).reason, "large_order");
  assertEquals(routeModel({ text: "this one", mediaType: "image", toolCount: 0 }, m).reason, "image");
});

Deno.test("checkpoint: same call gives same key, different call a different key", async () => {
  assertEquals(stableJson({ b: 1, a: [2, { d: 3, c: 4 }] }), '{"a":[2,{"c":4,"d":3}],"b":1}');
  const k1 = await checkpointKey("c1", "sheets_append_row", { tab: "Orders", values: [["Ada", 2]] });
  const k2 = await checkpointKey("c1", "sheets_append_row", { values: [["Ada", 2]], tab: "Orders" });
  const k3 = await checkpointKey("c1", "sheets_append_row", { tab: "Orders", values: [["Ada", 3]] });
  assertEquals(k1, k2);
  assert(k1 !== k3);
});

function fakeDb() {
  const store = new Map<string, any>();
  const admin = {
    from: () => ({
      select: () => {
        let key = "";
        const q: any = { eq: (_c: string, v: string) => { key = v; return q; }, gte: () => q, maybeSingle: () => Promise.resolve({ data: store.get(key) ?? null }) };
        return q;
      },
      upsert: (r: any) => { store.set(r.checkpoint_key, r); return Promise.resolve({ error: null }); },
    }),
  };
  return { admin, store };
}

Deno.test("checkpoint: an order row is added only once on retry", async () => {
  const { admin } = fakeDb();
  let calls = 0;
  const run = withCheckpoints(admin, { workspaceId: "w", conversationId: "c1", enabled: true }, async () => { calls++; return { success: true, row: 7 }; });
  const args = { tab: "Orders", values: [["Ada", "White shirt", 1]] };
  const first = await run("sheets_append_row", args);
  const retry = await run("sheets_append_row", args);
  assertEquals(calls, 1);
  assertEquals(first.row, 7);
  assertEquals(retry.from_checkpoint, true);
});

Deno.test("checkpoint: reads and failed writes are never saved", async () => {
  const { admin, store } = fakeDb();
  let calls = 0;
  const run = withCheckpoints(admin, { workspaceId: "w", conversationId: "c1", enabled: true }, async (n) => { calls++; return n === "sheets_lookup" ? { success: true } : { success: false, error: "quota" }; });
  await run("sheets_lookup", { q: 1 });
  await run("sheets_lookup", { q: 1 });
  await run("calendar_create_event", { s: 1 });
  await run("calendar_create_event", { s: 1 });
  assertEquals(calls, 4);
  assertEquals(store.size, 0);
});
