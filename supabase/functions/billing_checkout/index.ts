// billing_checkout: starts a Paystack payment for a credit package, in naira (NGN) or dollars (USD).
// Body: { workspace_id, package_key, currency: "NGN" | "USD", callback_url }
//    or { workspace_id, custom_usd: 10..1000, currency, callback_url } for a custom amount
//    (1,000 credits per dollar; +10% from $50, +20% from $100, +40% from $250, same as the Billing page).
// Returns: { success, authorization_url, reference }
import { adminClient, canManageBilling, cors, currentUser, json, paystack, safeCallbackUrl } from "../_shared/billing.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ success: false, error: "Method not allowed." }, 405);
  try {
    const user = await currentUser(req);
    if (!user) return json({ success: false, error: "Please sign in again." }, 401);

    const body = await req.json().catch(() => ({}));
    const workspaceId = String(body.workspace_id ?? "");
    const customUsd = body.custom_usd === undefined || body.custom_usd === null ? null : Math.round(Number(body.custom_usd));
    const packageKey = customUsd !== null ? "custom" : String(body.package_key ?? "");
    const currency = String(body.currency ?? "NGN").toUpperCase();
    const callbackUrl = safeCallbackUrl(body.callback_url);
    if (customUsd !== null && (!Number.isFinite(customUsd) || customUsd < 10 || customUsd > 1000)) {
      return json({ success: false, error: "Custom amount must be between $10 and $1,000." }, 400);
    }
    if (!UUID.test(workspaceId) || !packageKey) return json({ success: false, error: "workspace_id and package_key are required." }, 400);
    if (currency !== "NGN" && currency !== "USD") return json({ success: false, error: "Currency must be NGN or USD." }, 400);
    if (!callbackUrl) return json({ success: false, error: "Return page is not allowed." }, 400);
    if (!user.email) return json({ success: false, error: "Your account needs an email address to pay." }, 400);
    if (!(await canManageBilling(user.client, workspaceId))) {
      return json({ success: false, error: "Only the workspace owner or an admin can buy credits." }, 403);
    }

    const admin = adminClient();
    let pkg: { package_id: string | null; base_tokens: number; bonus_tokens: number; usd_minor: number; ngn_minor: number; ngn_rate: number };
    if (customUsd !== null) {
      const { data: fx, error: fxError } = await admin.from("billing_fx_rates")
        .select("published_rate, round_to_minor").eq("base_currency", "USD").eq("quote_currency", "NGN").single();
      if (fxError || !fx) throw new Error("Exchange rate is not set.");
      const usdMinor = customUsd * 100;
      const bonusRate = customUsd >= 250 ? 0.4 : customUsd >= 100 ? 0.2 : customUsd >= 50 ? 0.1 : 0;
      const round = Number(fx.round_to_minor);
      pkg = {
        package_id: null,
        base_tokens: customUsd * 1000,
        bonus_tokens: Math.round(customUsd * 1000 * bonusRate),
        usd_minor: usdMinor,
        ngn_minor: Math.ceil((usdMinor * Number(fx.published_rate)) / round) * round,
        ngn_rate: Number(fx.published_rate),
      };
    } else {
      const { data: prices, error: priceError } = await admin.rpc("billing_package_prices");
      if (priceError) throw new Error(priceError.message);
      const found = (prices ?? []).find((p: any) => p.package_key === packageKey);
      if (!found) return json({ success: false, error: "This package is not available." }, 404);
      pkg = found;
    }
    const amountMinor = Number(currency === "NGN" ? pkg.ngn_minor : pkg.usd_minor);

    const { data: order, error: orderError } = await admin.from("billing_orders").insert({
      workspace_id: workspaceId,
      package_id: pkg.package_id,
      order_type: "token_topup",
      status: "pending",
      provider: "paystack",
      amount_minor: amountMinor,
      currency,
      tokens_purchased: pkg.base_tokens,
      bonus_tokens: pkg.bonus_tokens,
      idempotency_key: crypto.randomUUID(),
      metadata: { package_key: packageKey, usd_minor: pkg.usd_minor, ngn_rate: pkg.ngn_rate, created_by: user.id },
    }).select("id").single();
    if (orderError || !order) throw new Error(orderError?.message ?? "Could not create the order.");

    const tx = await paystack("/transaction/initialize", {
      method: "POST",
      body: JSON.stringify({
        email: user.email,
        amount: amountMinor,
        currency,
        reference: order.id,
        callback_url: callbackUrl,
        metadata: { order_id: order.id, workspace_id: workspaceId, package_key: packageKey },
      }),
    });

    await admin.from("billing_orders").update({
      status: "checkout_created",
      provider_checkout_session_id: String(tx.reference ?? order.id),
      updated_at: new Date().toISOString(),
    }).eq("id", order.id);

    return json({ success: true, authorization_url: tx.authorization_url, reference: order.id });
  } catch (error) {
    console.error("billing_checkout error", error instanceof Error ? error.message : error);
    return json({ success: false, error: error instanceof Error ? error.message : "Unexpected error." }, 500);
  }
});
