// OneML documents for PressOne Signals (same shape as Twilio TwiML).
import { createHmac, timingSafeEqual } from "node:crypto";

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function doc(body: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`;
}

// Hand the live call to our WebSocket, so the AI can listen and speak.
export function streamToAi(wssUrl: string, parameters: Record<string, string>): string {
  const params = Object.entries(parameters)
    .map(([name, value]) => `<Parameter name="${escapeXml(name)}" value="${escapeXml(value)}"/>`)
    .join("");
  return doc(`<Connect><Stream url="${escapeXml(wssUrl)}" name="zivofly_ai">${params}</Stream></Connect>`);
}

// Ring the owner's second number. The call is recorded, so the AI can remember it later.
// If nobody answers, PressOne calls actionUrl and we bring the AI back.
export function dialOwner(opts: {
  ownerNumber: string;
  callerId: string;
  ringSeconds: number;
  actionUrl: string;
  recordingCallbackUrl: string;
  sayFirst?: string;
}): string {
  const say = opts.sayFirst ? `<Say>${escapeXml(opts.sayFirst)}</Say>` : "";
  return doc(
    `${say}<Dial callerId="${escapeXml(opts.callerId)}" timeout="${opts.ringSeconds}" ` +
      `action="${escapeXml(opts.actionUrl)}" method="POST" record="record-from-answer" ` +
      `recordingStatusCallback="${escapeXml(opts.recordingCallbackUrl)}" recordingStatusCallbackMethod="POST">` +
      `<Number>${escapeXml(opts.ownerNumber)}</Number></Dial>`,
  );
}

export function sayAndHangup(text: string): string {
  return doc(`<Say>${escapeXml(text)}</Say><Hangup/>`);
}

// Checks X-Twilio-Signature, which PressOne computes the same way as Twilio:
// HMAC-SHA1 of the full URL plus every POST field (sorted by name, name+value), base64.
export function isValidSignature(
  authToken: string,
  signature: string,
  url: string,
  params: Record<string, string>,
): boolean {
  if (!authToken || !signature) return false;
  const data = Object.keys(params).sort().reduce((acc, key) => acc + key + params[key], url);
  const expected = createHmac("sha1", authToken).update(data, "utf8").digest("base64");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function toE164(raw: string): string {
  const digits = (raw || "").replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) return digits;
  if (digits.startsWith("234")) return `+${digits}`;
  if (digits.startsWith("0") && digits.length === 11) return `+234${digits.slice(1)}`;
  return digits;
}
