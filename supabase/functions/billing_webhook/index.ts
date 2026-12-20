// billing_webhook: Paystack sends payment events here (set this URL in Paystack > Settings > API Keys & Webhooks).
// Every event is signature-checked, saved in payment_events, and payments are re-confirmed with Paystack.
import { adminClient, confirmPayment, json, validPaystackSignature } from "../_shared/billing.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false }, 405);
  const raw = await req.text();
  if (!(await validPaystackSignature(raw, req.headers.get("x-paystack-signature")))) return json({ ok: false }, 401);

  const admin = adminClient();
  let event: any;
  try { event = JSON.parse(raw); } catch { return json({ ok: false }, 400); }
  const type = String(event?.event ?? "unknown");
  const data = event?.data ?? {};
  const reference = String(data.reference ?? "");
  const eventId = `${type}:${data.id ?? reference}`;

  const { data: order } = reference
    ? await admin.from("billing_orders").select("id").eq("id", reference).maybeSingle()
    : { data: null };

  const { data: saved, error: saveError } = await admin.from("payment_events").insert({
    provider: "paystack",
    provider_event_id: eventId,
    event_type: type,
    billing_order_id: order?.id ?? null,
    status: "received",
    payload: event,
  }).select("id").single();
  if (saveError) {
    // Same event sent again: already handled.
    if (saveError.code === "23505") return json({ ok: true, duplicate: true });
    console.error("payment_events insert failed", saveError.message);
    return json({ ok: false }, 500);
  }

  try {
    if (type === "charge.success" && order) {
      const result = await confirmPayment(admin, order.id);
      await admin.from("payment_events").update({
        status: result.status === "paid" ? "processed" : "failed",
        processed_at: new Date().toISOString(),
        last_error: result.status === "paid" ? null : (result.reason ?? result.status),
      }).eq("id", saved.id);
    } else {
      await admin.from("payment_events").update({ status: "ignored", processed_at: new Date().toISOString() }).eq("id", saved.id);
    }
    return json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("billing_webhook error", message);
    await admin.from("payment_events").update({ status: "failed", last_error: message.slice(0, 500) }).eq("id", saved.id);
    return json({ ok: false }, 500); // Paystack retries
  }
});
