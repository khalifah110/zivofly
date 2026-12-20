// Phone line providers. Telnyx is the default; PressOne Signals stays available.
// Both use TwiML-style documents (TeXML / OneML), so most of the call flow is shared.
import { createPublicKey, verify as verifySignature } from "node:crypto";
import type http from "node:http";
import { escapeXml, isValidSignature } from "./oneml.js";

export type ProviderName = "telnyx" | "pressone";

export type ProviderSettings = {
  name: ProviderName;
  account_sid: string; // Telnyx: account UUID. PressOne: account SID.
  api_key: string; // Telnyx: API key. PressOne: auth token.
  public_key: string; // Telnyx only: webhook public key (base64).
  api_base: string;
  public_base_url: string;
};

export type StreamStart = { streamId: string; params: Record<string, string> };

export class Telephony {
  constructor(private readonly s: ProviderSettings) {}

  get name(): ProviderName { return this.s.name; }

  // Is this webhook really from the phone provider?
  verify(req: http.IncomingMessage, rawBody: string, form: Record<string, string>, nowSeconds = Date.now() / 1000): boolean {
    if (this.s.name === "pressone") {
      const url = `${this.s.public_base_url}${req.url ?? ""}`;
      return isValidSignature(this.s.api_key, String(req.headers["x-twilio-signature"] ?? ""), url, form);
    }
    return verifyTelnyx(
      this.s.public_key,
      String(req.headers["telnyx-signature-ed25519"] ?? ""),
      String(req.headers["telnyx-timestamp"] ?? ""),
      rawBody,
      nowSeconds,
    );
  }

  // Sends the live call audio to our WebSocket. Parameters travel in the URL (works on both providers).
  streamDoc(wssUrl: string, params: Record<string, string>): string {
    const url = `${wssUrl}?${new URLSearchParams(params).toString()}`;
    if (this.s.name === "pressone") {
      return xml(`<Connect><Stream url="${escapeXml(url)}" name="zivofly_ai"/></Connect>`);
    }
    // Telnyx: start a two-way stream, then hold the call open until we redirect or hang up.
    return xml(
      `<Start><Stream url="${escapeXml(url)}" name="zivofly_ai" track="inbound_track" ` +
        `bidirectionalMode="rtp" codec="PCMU"/></Start><Pause length="3600"/>`,
    );
  }

  // Moves a live call to new instructions (used to ring the owner after the AI has spoken).
  async redirect(callSid: string, doc: string): Promise<void> {
    const isTelnyx = this.s.name === "telnyx";
    const url = isTelnyx
      ? `${this.s.api_base}/v2/texml/Accounts/${this.s.account_sid}/Calls/${callSid}`
      : `${this.s.api_base}/2010-04-01/Accounts/${this.s.account_sid}/Calls/${callSid}.json`;
    const auth = isTelnyx
      ? `Bearer ${this.s.api_key}`
      : `Basic ${Buffer.from(`${this.s.account_sid}:${this.s.api_key}`).toString("base64")}`;
    const body = new URLSearchParams(isTelnyx ? { Texml: doc } : { Twiml: doc });
    const response = await fetch(url, {
      method: "POST",
      headers: { Authorization: auth, "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`Call redirect failed with HTTP ${response.status}`);
  }

  // Downloads a call recording. Telnyx links are usually pre-signed, so try without a key first.
  async downloadRecording(recordingUrl: string): Promise<Uint8Array> {
    const url = this.s.name === "pressone" && !recordingUrl.endsWith(".wav") ? `${recordingUrl}.wav` : recordingUrl;
    let response = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (response.status === 401 || response.status === 403) {
      const auth = this.s.name === "telnyx"
        ? `Bearer ${this.s.api_key}`
        : `Basic ${Buffer.from(`${this.s.account_sid}:${this.s.api_key}`).toString("base64")}`;
      response = await fetch(url, { headers: { Authorization: auth }, signal: AbortSignal.timeout(30000) });
    }
    if (!response.ok) throw new Error(`Could not download recording (${response.status})`);
    return new Uint8Array(await response.arrayBuffer());
  }

  // ---- WebSocket messages

  parseStart(msg: any, query: URLSearchParams): StreamStart {
    const params = Object.fromEntries(query);
    if (this.s.name === "pressone") {
      return { streamId: String(msg.streamSid ?? ""), params: { ...(msg.start?.customParameters ?? {}), ...params } };
    }
    return { streamId: String(msg.stream_id ?? ""), params };
  }

  mediaMessage(streamId: string, payloadBase64: string): string {
    return this.s.name === "pressone"
      ? JSON.stringify({ event: "media", streamSid: streamId, media: { payload: payloadBase64 } })
      : JSON.stringify({ event: "media", media: { payload: payloadBase64 } });
  }

  markMessage(streamId: string, name: string): string {
    return this.s.name === "pressone"
      ? JSON.stringify({ event: "mark", streamSid: streamId, mark: { name } })
      : JSON.stringify({ event: "mark", mark: { name } });
  }

  clearMessage(streamId: string): string {
    return this.s.name === "pressone"
      ? JSON.stringify({ event: "clear", streamSid: streamId })
      : JSON.stringify({ event: "clear" });
  }
}

function xml(body: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`;
}

// Telnyx signs "timestamp|raw body" with Ed25519. Requests older than 5 minutes are refused.
export function verifyTelnyx(publicKeyBase64: string, signatureBase64: string, timestamp: string, rawBody: string, nowSeconds: number): boolean {
  if (!publicKeyBase64 || !signatureBase64 || !timestamp) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowSeconds - ts) > 300) return false;
  try {
    const raw = Buffer.from(publicKeyBase64, "base64");
    // Wrap the raw 32-byte key in the standard Ed25519 SPKI header so Node can read it.
    const der = Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), raw]);
    const key = createPublicKey({ key: der, format: "der", type: "spki" });
    return verifySignature(null, Buffer.from(`${timestamp}|${rawBody}`), key, Buffer.from(signatureBase64, "base64"));
  } catch {
    return false;
  }
}
