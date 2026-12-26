// Answer cache: when a customer asks a common question that was answered before
// (for example "where is your shop?"), reuse the saved answer instead of a new AI call.
// Safe rules: only first messages of a chat (no earlier context), only answers that used no tools,
// passed the guardrails and did not hand off, and only while the agent's knowledge has not changed.

export const CACHE_MIN_SIMILARITY = 0.95;
export const CACHE_TTL_HOURS = 24;

export function normalizeQuestion(text: string): string {
  return String(text ?? "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
}

export function cosine(a: number[], v: unknown): number {
  let b: any = v;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch { return 0; } }
  if (!Array.isArray(b) || b.length !== a.length) return 0;
  let dot = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { const y = Number(b[i]); dot += a[i] * y; aa += a[i] * a[i]; bb += y * y; }
  return dot / (Math.sqrt(aa * bb) || 1);
}

export interface CacheRow {
  id: string;
  question_normalized: string;
  answer: string;
  embedding: unknown;
  created_at: string;
}

/** May this message use (or fill) the cache? Only stand-alone first questions, short and text-only. */
export function cacheEligible(opts: { priorMessages: number; mediaType: string; text: string; testMode: boolean }): boolean {
  if (opts.testMode || opts.mediaType !== "text") return false;
  if (opts.priorMessages > 0) return false;
  const n = normalizeQuestion(opts.text);
  return n.length >= 3 && n.length <= 200;
}

/** Best cached answer for this question, if it is fresh and close enough. */
export function pickCached(
  rows: CacheRow[],
  question: string,
  vector: number[],
  knowledgeChangedAt: string | null,
  now: Date,
): CacheRow | null {
  const norm = normalizeQuestion(question);
  const fresh = rows.filter((r) => {
    const t = Date.parse(r.created_at);
    if (Number.isNaN(t) || now.getTime() - t > CACHE_TTL_HOURS * 3_600_000) return false;
    if (knowledgeChangedAt && Date.parse(knowledgeChangedAt) > t) return false;
    return true;
  });
  const exact = fresh.find((r) => r.question_normalized === norm);
  if (exact) return exact;
  let best: CacheRow | null = null, bestScore = 0;
  for (const r of fresh) {
    const s = cosine(vector, r.embedding);
    if (s > bestScore) { best = r; bestScore = s; }
  }
  return bestScore >= CACHE_MIN_SIMILARITY ? best : null;
}
