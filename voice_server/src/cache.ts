// Redis through Upstash's REST API. If Redis is not set up, every call is a quiet no-op,
// so a Redis problem never breaks a live call.
import { config } from "./config.js";

async function command(args: (string | number)[]): Promise<unknown> {
  if (!config.upstash_redis_rest_url || !config.upstash_redis_rest_token) return null;
  try {
    const response = await fetch(config.upstash_redis_rest_url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.upstash_redis_rest_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args.map(String)),
      signal: AbortSignal.timeout(800),
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { result?: unknown };
    return body.result ?? null;
  } catch {
    return null;
  }
}

export async function cache_get(key: string): Promise<string | null> {
  const value = await command(["GET", key]);
  return typeof value === "string" ? value : null;
}

export async function cache_set(key: string, value: string, seconds: number): Promise<void> {
  await command(["SET", key, value, "EX", seconds]);
}

// Counts open calls per business, so one busy business cannot slow down the others.
export async function open_call_count(workspaceId: string, change: 1 | -1): Promise<number> {
  const key = `zivofly:open_calls:${workspaceId}`;
  const value = await command([change === 1 ? "INCR" : "DECR", key]);
  if (change === 1) await command(["EXPIRE", key, 3600]);
  return typeof value === "number" ? value : 0;
}
