// Checkpoints: tools that change something (add an order row, book or move a meeting) are saved
// after they succeed. If the same message is processed again (a retry after a crash or timeout),
// the saved result is returned instead of running the tool a second time, so an order or booking
// is never made twice.

export const WRITE_TOOLS = new Set([
  "sheets_append_row", "sheets_update_row", "calendar_create_event", "calendar_update_event", "calendar_delete_event",
]);
export const CHECKPOINT_WINDOW_MINUTES = 60;

/** Stable text for tool arguments (keys sorted), so the same call always gives the same key. */
export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value as object).sort().map((k) => `${JSON.stringify(k)}:${stableJson((value as any)[k])}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

export async function checkpointKey(conversationId: string, tool: string, args: unknown): Promise<string> {
  const data = new TextEncoder().encode(`${conversationId}|${tool}|${stableJson(args)}`);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function savedResult(result: unknown): unknown {
  const text = JSON.stringify(result ?? {});
  return text.length <= 50000 ? JSON.parse(text) : { success: true, truncated: true };
}

type Execute = (name: string, args: any) => Promise<any>;

/** Wraps the tool runner: write tools are looked up in ai_checkpoints first and saved after success. */
export function withCheckpoints(admin: any, opts: { workspaceId: string; conversationId: string | null; enabled: boolean }, execute: Execute): Execute {
  if (!opts.enabled || !opts.conversationId) return execute;
  const conversationId = opts.conversationId;
  return async (name, args) => {
    if (!WRITE_TOOLS.has(name)) return execute(name, args);
    const key = await checkpointKey(conversationId, name, args);
    const since = new Date(Date.now() - CHECKPOINT_WINDOW_MINUTES * 60_000).toISOString();
    try {
      const { data: done } = await admin.from("ai_checkpoints").select("result").eq("checkpoint_key", key).gte("created_at", since).maybeSingle();
      if (done) return { ...(done.result ?? {}), from_checkpoint: true };
    } catch (e) {
      console.error("Checkpoint read failed", e instanceof Error ? e.message : e);
    }
    const result = await execute(name, args);
    if (!(result && typeof result === "object" && result.success === false)) {
      try {
        await admin.from("ai_checkpoints").upsert({
          checkpoint_key: key, workspace_id: opts.workspaceId, conversation_id: conversationId, tool: name,
          result: savedResult(result),
        }, { onConflict: "checkpoint_key" });
      } catch (e) {
        console.error("Checkpoint save failed", e instanceof Error ? e.message : e);
      }
    }
    return result;
  };
}
