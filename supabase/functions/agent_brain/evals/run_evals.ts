// Evals: runs every test chat in cases.json against agent_brain (test mode: nothing is saved,
// nothing is charged, no message reaches a customer) and prints a score.
//
// Run (after agent_brain is deployed):
//   AGENT_BRAIN_URL=https://<project>.supabase.co/functions/v1/agent_brain \
//   ZIVOFLY_USER_TOKEN=<your login token> WORKSPACE_ID=<id> AGENT_ID=<id> \
//   deno run --no-config --allow-net --allow-env --allow-read evals/run_evals.ts
// It exits with code 1 if the score is below EVAL_MIN_SCORE (default 0.8), so it can block a release.
import { scoreCase, type EvalCase, type EvalResult } from "./score.ts";

const env = (n: string) => Deno.env.get(n) ?? "";
const url = env("AGENT_BRAIN_URL"), token = env("ZIVOFLY_USER_TOKEN"), workspaceId = env("WORKSPACE_ID"), agentId = env("AGENT_ID");
if (!url || !token || !workspaceId || !agentId) {
  console.error("Set AGENT_BRAIN_URL, ZIVOFLY_USER_TOKEN, WORKSPACE_ID and AGENT_ID.");
  Deno.exit(2);
}
const minScore = Number(env("EVAL_MIN_SCORE") || "0.8");
const file = JSON.parse(await Deno.readTextFile(new URL("./cases.json", import.meta.url)));
const cases: EvalCase[] = file.cases;
const results: EvalResult[] = [];

for (const c of cases) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ action: "chat", mode: "test", workspace_id: workspaceId, agent_id: agentId, channel: "eval", message: c.message }),
  });
  const out = await res.json().catch(() => ({}));
  const r = scoreCase(c, res.ok ? out : { error: out?.error ?? `HTTP ${res.status}` });
  results.push(r);
  console.log(`${r.passed ? "PASS" : "FAIL"}  ${c.id}${r.problems.length ? "  - " + r.problems.join("; ") : ""}`);
}

const score = results.filter((r) => r.passed).length / Math.max(1, results.length);
console.log(`\nScore: ${(score * 100).toFixed(0)}% (${results.filter((r) => r.passed).length}/${results.length})`);
if (score < minScore) Deno.exit(1);
