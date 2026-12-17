// Zivofly voice server: the AI answers every forwarded call first.
// Flow: PressOne -> /pressone/incoming -> live audio over WebSocket -> speech to text
//       -> voice_ai -> text to speech -> back into the call.
// When the AI is stuck it rings the business's second number (recorded, so the AI remembers it).
import http from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { config, call_defaults } from "./config.js";
import { UtteranceDetector } from "./audio.js";
import { dialOwner, isValidSignature, sayAndHangup, streamToAi, toE164 } from "./oneml.js";
import { hear, normalizeLanguage, plotweaverTranscribe, speak, speakCached, type LanguageCode } from "./speech.js";
import { line } from "./lines.js";
import { askAgent } from "./brain.js";
import { open_call_count } from "./cache.js";
import { createHmac, timingSafeEqual } from "node:crypto";
import * as store from "./store.js";

const XML = { "content-type": "text/xml; charset=utf-8", "cache-control": "no-store" };
const wssBase = config.public_base_url.replace(/^http/, "ws");

async function readForm(req: http.IncomingMessage): Promise<Record<string, string>> {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 100_000) throw new Error("Request too large");
  }
  return Object.fromEntries(new URLSearchParams(raw));
}

function verified(req: http.IncomingMessage, form: Record<string, string>): boolean {
  const url = `${config.public_base_url}${req.url ?? ""}`;
  const signature = String(req.headers["x-twilio-signature"] ?? "");
  return isValidSignature(config.pressone_auth_token, signature, url, form);
}

// Only PressOne, sent by our own incoming webhook, may open a live call session.
function sessionToken(callSid: string, conversationId: string): string {
  return createHmac("sha256", config.pressone_auth_token).update(`${callSid}|${conversationId}`).digest("hex");
}

function validSessionToken(callSid: string, conversationId: string, token: string): boolean {
  const a = Buffer.from(sessionToken(callSid, conversationId));
  const b = Buffer.from(String(token ?? ""));
  return a.length === b.length && timingSafeEqual(a, b);
}

function ownerDial(conn: store.PhoneConnection, callSid: string, conversationId: string): string {
  return dialOwner({
    ownerNumber: conn.settings.owner_second_number_e164!,
    callerId: conn.business_number_e164,
    ringSeconds: conn.settings.owner_ring_seconds,
    actionUrl: `${config.public_base_url}/pressone/dial_done?call=${encodeURIComponent(callSid)}&conversation=${encodeURIComponent(conversationId)}`,
    recordingCallbackUrl: `${config.public_base_url}/pressone/recording?conversation=${encodeURIComponent(conversationId)}`,
  });
}

// Moves a live call to new OneML (used to ring the owner after the AI has spoken).
async function redirectCall(callSid: string, oneml: string): Promise<void> {
  const url = `${config.pressone_api_base}/2010-04-01/Accounts/${config.pressone_account_sid}/Calls/${callSid}.json`;
  const auth = Buffer.from(`${config.pressone_account_sid}:${config.pressone_auth_token}`).toString("base64");
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ Twiml: oneml }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Call redirect failed with HTTP ${response.status}`);
}

// ---------------------------------------------------------------- HTTP webhooks

const server = http.createServer(async (req, res) => {
  const path = (req.url ?? "/").split("?")[0];
  const query = new URL(req.url ?? "/", "http://local").searchParams;
  try {
    if (req.method === "GET" && path === "/") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ success: true, service: "zivofly_voice_server" }));
    }
    if (req.method !== "POST") { res.writeHead(405); return res.end(); }

    const form = await readForm(req);
    if (!verified(req, form)) { res.writeHead(403); return res.end(); }

    // 1. A call arrives on a Zivofly cloud number.
    if (path === "/pressone/incoming") {
      const caller = toE164(form.From);
      const cloudNumber = toE164(form.To);
      const conn = await store.findPhoneConnection(cloudNumber);
      if (!conn) {
        res.writeHead(200, XML);
        return res.end(sayAndHangup("Sorry, this number is not available right now."));
      }
      const conversationId = await store.openConversation(conn, caller);
      await store.startCall(conn, conversationId, form.CallSid, caller);
      await open_call_count(conn.workspace_id, 1);

      // Caller spoke with the owner a few minutes ago (for example the call cut): reconnect them.
      const reconnect = Boolean(conn.settings.owner_second_number_e164) &&
        await store.recentOwnerCall(conversationId, conn.settings.reconnect_window_minutes);

      res.writeHead(200, XML);
      return res.end(streamToAi(`${wssBase}/pressone/media`, {
        call_sid: form.CallSid,
        conversation_id: conversationId,
        cloud_number: cloudNumber,
        mode: reconnect ? "reconnect" : "new",
        token: sessionToken(form.CallSid, conversationId),
      }));
    }

    // 2. The owner's phone was rung. Did they answer?
    if (path === "/pressone/dial_done") {
      const callSid = query.get("call") ?? form.CallSid;
      const conversationId = query.get("conversation") ?? "";
      const answered = form.DialCallStatus === "completed" || Number(form.DialCallDuration || 0) > 0;
      const call = await store.getCall(callSid);
      const conn = call ? await store.findPhoneConnection(call.business_number_e164) : null;

      if (answered || !conn) {
        await store.updateCall(callSid, {
          status: "transferred",
          ended_at: new Date().toISOString(),
          metadata: { ...(call?.metadata ?? {}), owner_answered: answered },
        });
        if (conversationId) await store.setHandoff(conversationId, "human_handling", "Owner answered the call");
        res.writeHead(200, XML);
        return res.end(`<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>`);
      }

      // Owner did not answer: the AI comes back, takes a message, and the owner is told.
      await store.setHandoff(conversationId, "needs_human", "Owner did not answer the forwarded call");
      await store.notifyOwner(conn, "Missed call needs you", `A caller (${call?.caller_number_e164}) needs help. The AI took a message.`, {
        conversation_id: conversationId,
        call_sid: callSid,
      });
      res.writeHead(200, XML);
      return res.end(streamToAi(`${wssBase}/pressone/media`, {
        call_sid: callSid,
        conversation_id: conversationId,
        cloud_number: conn.business_number_e164,
        mode: "owner_busy",
        token: sessionToken(callSid, conversationId),
      }));
    }

    // 3. The recording of the owner's talk is ready: turn it into text so the AI remembers it.
    if (path === "/pressone/recording") {
      res.writeHead(204);
      res.end();
      const conversationId = query.get("conversation") ?? "";
      if (form.RecordingStatus && form.RecordingStatus !== "completed") return;
      void saveOwnerTalk(conversationId, form.RecordingUrl, form.CallSid).catch((e) =>
        console.error("Recording transcript failed", e instanceof Error ? e.message : e));
      return;
    }

    // 4. The call ended.
    if (path === "/pressone/status") {
      const call = await store.getCall(form.CallSid);
      if (call && call.status === "in_progress") {
        await store.updateCall(form.CallSid, {
          status: "completed",
          ended_at: new Date().toISOString(),
          duration_seconds: Number(form.CallDuration || 0),
        });
      }
      if (call?.workspace_id && ["completed", "failed", "busy", "no-answer", "canceled"].includes(form.CallStatus)) {
        await open_call_count(call.workspace_id, -1);
      }
      res.writeHead(204);
      return res.end();
    }

    res.writeHead(404);
    res.end();
  } catch (error) {
    console.error("Webhook error", path, error instanceof Error ? error.message : error);
    if (!res.headersSent) {
      res.writeHead(200, XML);
      res.end(sayAndHangup("Sorry, something went wrong. Please call again in a few minutes."));
    }
  }
});

async function saveOwnerTalk(conversationId: string, recordingUrl: string, callSid: string): Promise<void> {
  if (!conversationId || !recordingUrl) return;
  const auth = Buffer.from(`${config.pressone_account_sid}:${config.pressone_auth_token}`).toString("base64");
  const audio = await fetch(recordingUrl.endsWith(".wav") ? recordingUrl : `${recordingUrl}.wav`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  if (!audio.ok) throw new Error(`Could not download recording (${audio.status})`);
  const { text } = await plotweaverTranscribe(new Uint8Array(await audio.arrayBuffer()), 60000);
  if (!text) return;
  const call = await store.getCall(callSid);
  const conn = call ? await store.findPhoneConnection(call.business_number_e164) : null;
  if (!conn) return;
  await store.saveMessage(conn, conversationId, "system", `Phone call between the customer and the business owner (transcript): ${text}`, {
    source: "owner_call_recording",
    call_sid: callSid,
  });
}

// ---------------------------------------------------------------- Live call audio

class CallSession {
  private streamSid = "";
  private callSid = "";
  private conversationId = "";
  private conn: store.PhoneConnection | null = null;
  private language: LanguageCode = "en";
  private knownLanguage: LanguageCode | null = null; // set after the caller's first words
  private detector = new UtteranceDetector(call_defaults.silence_end_ms);
  private speaking = false;
  private thinking = false;
  private pendingRedirect: string | null = null;
  private markCount = 0;

  constructor(private readonly ws: WebSocket) {
    ws.on("message", (data) => void this.onMessage(data.toString()).catch((e) =>
      console.error("Call session error", e instanceof Error ? e.message : e)));
  }

  private get clonedVoice(): string | null {
    const s = this.conn?.settings;
    return s?.voice_clone_enabled && s.voice_clone_id ? s.voice_clone_id : null;
  }

  private async onMessage(raw: string): Promise<void> {
    const msg = JSON.parse(raw);
    if (msg.event === "start") return this.onStart(msg);
    if (msg.event === "media") return this.onAudio(new Uint8Array(Buffer.from(msg.media.payload, "base64")));
    if (msg.event === "mark") return this.onMark(String(msg.mark?.name ?? ""));
    if (msg.event === "stop") this.ws.close();
  }

  private async onStart(msg: any): Promise<void> {
    this.streamSid = msg.streamSid;
    const params = msg.start?.customParameters ?? {};
    this.callSid = params.call_sid ?? msg.start?.callSid ?? "";
    this.conversationId = params.conversation_id ?? "";
    if (!validSessionToken(this.callSid, this.conversationId, params.token)) {
      this.ws.close();
      return;
    }
    this.conn = await store.findPhoneConnection(params.cloud_number ?? "");
    if (!this.conn) return this.say(line("error", "en"), true);
    this.language = normalizeLanguage(this.conn.settings.default_language);

    if (params.mode === "reconnect") {
      this.pendingRedirect = ownerDial(this.conn, this.callSid, this.conversationId);
      return this.say(line("welcome_back", this.language), true);
    }
    if (params.mode === "owner_busy") {
      return this.say(line("owner_busy", this.language), true);
    }
    const greeting = this.conn.settings.greeting ?? line("greeting", this.language);
    await this.say(`${this.conn.settings.recording_notice} ${greeting}`, true);
  }

  private async onAudio(chunk: Uint8Array): Promise<void> {
    if (this.pendingRedirect) return; // about to ring the owner, ignore audio
    const { started, utterance } = this.detector.push(chunk);
    if (started && this.speaking) this.stopSpeaking(); // caller interrupts the agent
    if (utterance && !this.thinking) await this.onUtterance(utterance);
  }

  private async onUtterance(utterance: Uint8Array): Promise<void> {
    if (!this.conn) return;
    this.thinking = true;
    // If the answer takes long, say a short holding line, so the caller never hears silence.
    const holdTimer = setTimeout(() => void this.say(line("hold", this.language), true), call_defaults.holding_line_after_ms);
    try {
      const heard = await hear(utterance, this.knownLanguage);
      if (!heard.text) {
        clearTimeout(holdTimer);
        return this.say(line("not_heard", this.language), true);
      }
      if (heard.language) { this.language = heard.language; this.knownLanguage = heard.language; }

      const turn = await askAgent({
        workspace_id: this.conn.workspace_id,
        agent_id: this.conn.agent_id,
        conversation_id: this.conversationId,
        message: heard.text,
        language: this.language,
        owner_available: Boolean(this.conn.settings.owner_second_number_e164),
      });
      clearTimeout(holdTimer);
      await store.saveMessage(this.conn, this.conversationId, "customer", heard.text, { language: this.language, call_sid: this.callSid });

      if (turn.transfer_to_owner && this.conn.settings.owner_second_number_e164) {
        await store.saveMessage(this.conn, this.conversationId, "system", `Call forwarded to the owner: ${turn.transfer_reason ?? "agent could not answer"}`, { call_sid: this.callSid });
        await store.updateCall(this.callSid, { transfer_reason: turn.transfer_reason ?? "agent could not answer" });
        this.pendingRedirect = ownerDial(this.conn, this.callSid, this.conversationId);
        return this.say(line("transfer", this.language), true);
      }

      if (turn.transfer_to_owner) {
        // No second number saved: take a message and tell the owner.
        await store.setHandoff(this.conversationId, "needs_human", turn.transfer_reason ?? "agent could not answer");
        await store.notifyOwner(this.conn, "A caller needs you", turn.transfer_reason ?? "The AI could not answer a caller.", { conversation_id: this.conversationId });
      }
      const answer = turn.answer || line("owner_busy", this.language);
      await store.saveMessage(this.conn, this.conversationId, "agent", answer, { language: this.language, call_sid: this.callSid, ai_generated: true });
      await this.say(answer, !turn.answer);
    } catch (error) {
      clearTimeout(holdTimer);
      console.error("Turn failed", error instanceof Error ? error.message : error);
      await this.say(line("error", this.language), true);
    } finally {
      this.thinking = false;
    }
  }

  // Speaks text into the call. Fixed lines come from the Redis audio cache.
  private async say(text: string, fixed: boolean): Promise<void> {
    if (this.ws.readyState !== WebSocket.OPEN) return;
    const audio = fixed ? await speakCached(text, this.language, this.clonedVoice) : await speak(text, this.language, this.clonedVoice);
    this.speaking = true;
    for (let i = 0; i < audio.length; i += 160) { // 20 ms per frame
      this.ws.send(JSON.stringify({
        event: "media",
        streamSid: this.streamSid,
        media: { payload: Buffer.from(audio.subarray(i, i + 160)).toString("base64") },
      }));
    }
    this.markCount += 1;
    this.ws.send(JSON.stringify({ event: "mark", streamSid: this.streamSid, mark: { name: `said_${this.markCount}` } }));
  }

  private stopSpeaking(): void {
    this.ws.send(JSON.stringify({ event: "clear", streamSid: this.streamSid }));
    this.speaking = false;
  }

  private async onMark(name: string): Promise<void> {
    if (name !== `said_${this.markCount}`) return; // an older line finished
    this.speaking = false;
    if (this.pendingRedirect) {
      const oneml = this.pendingRedirect;
      try {
        await redirectCall(this.callSid, oneml);
      } catch (error) {
        console.error("Could not ring the owner", error instanceof Error ? error.message : error);
        this.pendingRedirect = null;
        await this.say(line("owner_busy", this.language), true);
      }
    }
  }
}

const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
server.on("upgrade", (req, socket, head) => {
  if ((req.url ?? "").split("?")[0] !== "/pressone/media") return socket.destroy();
  wss.handleUpgrade(req, socket, head, (ws) => new CallSession(ws));
});

server.listen(config.port, () => console.log(`zivofly_voice_server listening on ${config.port}`));
