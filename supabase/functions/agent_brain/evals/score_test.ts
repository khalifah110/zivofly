import { assert, assertEquals } from "jsr:@std/assert@1";
import { scoreCase } from "./score.ts";
import { routeModel } from "../router.ts";

const cases = JSON.parse(await Deno.readTextFile(new URL("./cases.json", import.meta.url))).cases;

Deno.test("eval scoring: pass and fail", () => {
  const c = { id: "x", message: "I want a white shirt", expect: { tools_called_any: ["sheets_lookup"], not_handoff: true } };
  assert(scoreCase(c, { success: true, answer: "White shirt ₦12,000", tools_used: ["sheets_lookup"], handoff: false }).passed);
  const bad = scoreCase(c, { success: true, answer: "We have shirts", tools_used: [], handoff: true });
  assertEquals(bad.problems.length, 2);
  assert(!scoreCase(c, { success: false, error: "boom" }).passed);
});

Deno.test("eval cases: router expectations hold offline", () => {
  for (const c of cases.filter((x: any) => x.expect.route_tier)) {
    assertEquals(routeModel({ text: c.message, mediaType: "text", toolCount: 1 }, { fast: "f", strong: "s" }).tier, c.expect.route_tier, c.id);
  }
});
