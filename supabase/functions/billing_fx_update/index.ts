// billing_fx_update: keeps the naira price rate up to date.
//   action "refresh" (daily job or admin): reads the USD->NGN market rate and saves it. Prices only change
//                    when the rate moves past the threshold (see billing_publish_fx_rate).
//   action "set"     (platform admin): fix the rate by hand, e.g. { action: "set", rate: 1620 }.
//   action "auto"    (platform admin): go back to the automatic rate.
// Callers: the daily job with header x-zivofly-internal-key, or a signed-in platform admin.
import { adminClient, cors, currentUser, env, json } from "../_shared/billing.ts";

const FX_SOURCE = "https://open.er-api.com/v6/latest/USD";

function safeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ success: false, error: "Method not allowed." }, 405);
  try {
    const admin = adminClient();
    const internal = safeEqual(env("SUPABASE_SERVICE_ROLE_KEY"), req.headers.get("x-zivofly-internal-key") ?? "");
    let userId: string | null = null;
    if (!internal) {
      const user = await currentUser(req);
      if (!user) return json({ success: false, error: "Please sign in again." }, 401);
      const { data: isAdmin } = await user.client.rpc("is_platform_admin");
      if (isAdmin !== true) return json({ success: false, error: "Only a platform admin can change rates." }, 403);
      userId = user.id;
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? "refresh");

    if (action === "set") {
      const rate = Number(body.rate);
      if (!userId) return json({ success: false, error: "Only an admin can set the rate by hand." }, 403);
      if (!Number.isFinite(rate) || rate < 100 || rate > 100000) return json({ success: false, error: "Rate looks wrong." }, 400);
      const { data, error } = await admin.rpc("billing_publish_fx_rate", {
        p_quote_currency: "NGN", p_rate: rate, p_source: "manual", p_manual: true, p_updated_by: userId,
      });
      if (error) throw new Error(error.message);
      return json({ success: true, rate: data });
    }

    if (action === "auto") {
      if (!userId) return json({ success: false, error: "Only an admin can do this." }, 403);
      await admin.from("billing_fx_rates").update({ is_manual: false, updated_by: userId, updated_at: new Date().toISOString() })
        .eq("base_currency", "USD").eq("quote_currency", "NGN");
    }

    // refresh (also after "auto")
    const response = await fetch(FX_SOURCE, { signal: AbortSignal.timeout(10000) });
    const fx = await response.json().catch(() => ({}));
    const rate = Number(fx?.rates?.NGN);
    if (!response.ok || !Number.isFinite(rate) || rate < 100) throw new Error("Could not read the exchange rate.");
    const { data, error } = await admin.rpc("billing_publish_fx_rate", {
      p_quote_currency: "NGN", p_rate: rate, p_source: "open.er-api.com", p_manual: false, p_updated_by: userId,
    });
    if (error) throw new Error(error.message);
    return json({ success: true, rate: data });
  } catch (error) {
    console.error("billing_fx_update error", error instanceof Error ? error.message : error);
    return json({ success: false, error: error instanceof Error ? error.message : "Unexpected error." }, 500);
  }
});
