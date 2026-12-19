// Shared helpers for the billing functions (Paystack). Server secrets are read by name only:
//   paystack_secret_key   Paystack secret key (sk_test_... or sk_live_...)
//   billing_allowed_origins  optional, comma list of extra app hosts allowed as payment return pages
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

export const PAYSTACK_API = "https://api.paystack.co";

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

export function env(name: string): string {
  return (Deno.env.get(name) ?? Deno.env.get(name.toUpperCase()) ?? "").trim();
}

export function adminClient(): SupabaseClient {
  return createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
}

// The signed-in user, from the request's Authorization header. Null if not signed in.
export async function currentUser(req: Request): Promise<{ id: string; email: string | null; client: SupabaseClient } | null> {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return null;
  const client = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), {
    auth: { persistSession: false },
    global: { headers: { Authorization: auth } },
  });
  const { data, error } = await client.auth.getUser(auth.slice(7));
  if (error || !data.user) return null;
  return { id: data.user.id, email: data.user.email ?? null, client };
}

export async function canManageBilling(client: SupabaseClient, workspaceId: string): Promise<boolean> {
  const { data, error } = await client.rpc("has_workspace_role", {
    p_workspace_id: workspaceId,
    p_allowed_roles: ["owner", "admin"],
  });
  return !error && data === true;
}

export async function paystack(path: string, init: RequestInit = {}): Promise<any> {
  const key = env("paystack_secret_key");
  if (!key) throw new Error("Payments are not set up yet.");
  const response = await fetch(`${PAYSTACK_API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(15000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.status !== true) {
    console.error("Paystack error", response.status, String(body?.message ?? "").slice(0, 200));
    throw new Error(body?.message ? `Paystack: ${body.message}` : `Paystack request failed (${response.status})`);
  }
  return body.data;
}

// Paystack signs webhooks with HMAC SHA-512 of the raw body, using the secret key.
export async function validPaystackSignature(rawBody: string, signature: string | null): Promise<boolean> {
  const key = env("paystack_secret_key");
  if (!key || !signature) return false;
  const cryptoKey = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(rawBody)));
  const hex = Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("");
  if (hex.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ signature.toLowerCase().charCodeAt(i);
  return diff === 0;
}

// Return page after payment: only our own app hosts are allowed.
export function safeCallbackUrl(raw: unknown): string | null {
  try {
    const url = new URL(String(raw ?? ""));
    const host = url.hostname.toLowerCase();
    const extra = env("billing_allowed_origins").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
    const allowed = host === "zivofly.pages.dev" || host.endsWith(".zivofly.pages.dev") ||
      host === "localhost" || host === "127.0.0.1" || extra.some((h) => host === h || host.endsWith(`.${h}`));
    if (!allowed) return null;
    if (url.protocol !== "https:" && host !== "localhost" && host !== "127.0.0.1") return null;
    return url.toString();
  } catch {
    return null;
  }
}

// Confirms a payment with Paystack (never trusts the browser or webhook body alone) and adds the credits.
export async function confirmPayment(admin: SupabaseClient, reference: string): Promise<{ status: string; tokens?: number; reason?: string }> {
  const tx = await paystack(`/transaction/verify/${encodeURIComponent(reference)}`);
  if (tx?.status !== "success") {
    if (["failed", "abandoned", "reversed"].includes(String(tx?.status))) {
      await admin.from("billing_orders").update({ status: "failed", updated_at: new Date().toISOString() })
        .eq("id", reference).neq("status", "paid");
    }
    return { status: String(tx?.status ?? "unknown") };
  }
  const { data, error } = await admin.rpc("billing_mark_order_paid", {
    p_order_id: reference,
    p_provider_transaction_id: String(tx.id),
    p_amount_minor: Number(tx.amount),
    p_currency: String(tx.currency),
  });
  if (error) throw new Error(`Could not add credits: ${error.message}`);
  if (data?.ok !== true) return { status: "failed", reason: data?.reason };
  return { status: "paid", tokens: data?.tokens };
}
