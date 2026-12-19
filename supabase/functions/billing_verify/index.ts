// billing_verify: called by the Billing page after Paystack sends the customer back.
// Confirms the payment with Paystack and adds the credits (the webhook does the same; whichever comes first wins).
// Body: { reference }  Returns: { success, status, tokens?, balance_tokens? }
import { adminClient, canManageBilling, confirmPayment, cors, currentUser, json } from "../_shared/billing.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ success: false, error: "Method not allowed." }, 405);
  try {
    const user = await currentUser(req);
    if (!user) return json({ success: false, error: "Please sign in again." }, 401);
    const { reference } = await req.json().catch(() => ({}));
    if (!UUID.test(String(reference ?? ""))) return json({ success: false, error: "Invalid payment reference." }, 400);

    const admin = adminClient();
    const { data: order } = await admin.from("billing_orders").select("id, workspace_id, status").eq("id", reference).maybeSingle();
    if (!order) return json({ success: false, error: "Payment not found." }, 404);
    if (!(await canManageBilling(user.client, order.workspace_id))) return json({ success: false, error: "Not allowed." }, 403);

    const result = order.status === "paid" ? { status: "paid" } : await confirmPayment(admin, order.id);
    const { data: wallet } = await admin.from("token_wallets").select("balance_tokens").eq("workspace_id", order.workspace_id).maybeSingle();
    return json({ success: true, ...result, balance_tokens: wallet?.balance_tokens ?? 0 });
  } catch (error) {
    console.error("billing_verify error", error instanceof Error ? error.message : error);
    return json({ success: false, error: error instanceof Error ? error.message : "Unexpected error." }, 500);
  }
});
