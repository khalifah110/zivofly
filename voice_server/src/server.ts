// Zivofly voice server: the AI answers every forwarded call first.
// Flow: Telnyx (or PressOne) -> /calls/incoming -> live audio over WebSocket ->
//   normal calls: Gemini Live listens, thinks and speaks (business info through the voice_ai function);
//   cloned voice (or voice_engine=text, or Live down): voice_ai hears and writes -> text to speech.
// When the AI is stuck it rings the business's second number (recorded, so the AI remembers it).
import http from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { config, call_defaults } from "./config.js";
import { UtteranceDetector, mulawToPcm16le, PcmStreamToMulaw8k } from "./audio.js";
import { dialOwner, sayAndHangup, toE164 } from "./oneml.js";
import { Telephony } from "./telephony.js";
import { normalizeLanguage, speak, speakCached, type LanguageCode } from "./speech.js";
import { line } from "./lines.js";
import { askAgent, transcribeRecording, liveSetup, searchKnowledge } from "./brain.js";
import { GeminiLive, liveSetupMessage, type FunctionCall } from "./live.js";
import { open_call_count } from "./cache.js";
import { createHmac, timingSafeEqual } from "node:crypto";
import * as store from "./store.js";

const XML = { "content-type": "text/xml; charset=utf-8", "cache-control": "no-store" };
const telnyx = config.phone_provider === "telnyx";
const phone = new Telephony({
  name: config.phone_provider,
  account_sid: telnyx ? config.telnyx_account_sid : config.pressone_account_sid,
  api_key: telnyx ? config.telnyx_api_key : config.pressone_auth_token,
  public_key: config.telnyx_public_key,
  api_base: telnyx ? "https://api.telnyx.com" : config.pressone_api_base,
  public_base_url: config.public_base_url,
});
const mediaUrl = `${config.public_base_url.replace(/^http/, "ws")}/calls/media`;

async function readBody(req: http.IncomingMessage): Promise<{ raw: string; form: Record<string, string> }> {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 100_000) throw new Error("Request too large");
  }
  const type = String(req.headers["content-type"] ?? "");
  const form = type.includes("json")
    ? Object.fromEntries(Object.entries(JSON.parse(raw || "{}")).map(([k, v]) => [k, String(v)]))
    : Object.fromEntries(new URLSearchParams(raw));
  return { raw, form };
}

// Only PressOne, sent by our own incoming webhook, may open a live call session.
function sessionToken(callSid: string, conversationId: string): string {
  return createHmac("sha256", config.supabase_secret_role_key).update(`${callSid}|${conversationId}`).digest("hex");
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
    actionUrl: `${config.public_base_url}/calls/dial_done?call=${encodeURIComponent(callSid)}&conversation=${encodeURIComponent(conversationId)}`,
    recordingCallbackUrl: `${config.public_base_url}/calls/recording?conversation=${encodeURIComponent(conversationId)}`,
  });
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

    const { raw, form } = await readBody(req);
    if (!phone.verify(req, raw, form)) { res.writeHead(403); return res.end(); }

    // 1. A call arrives on a Zivofly cloud number.
    if (path === "/calls/incoming") {
      const caller = toE164(form.From);
      const cloudNumber = toE164(form.To);
      const conn = await store.findPhoneConnection(cloudNumber);
      if (!conn) {
        res.writeHead(200, XML);
        return res.end(sayAndHangup("Sorry, this number is not available right now."));
      }
      const conversationId = await store.openConversation(conn, caller);
      await store.startCall(conn, conversationId, form.CallSid, caller, phone.name);
      await open_call_count(conn.workspace_id, 1);

      // Caller spoke with the owner a few minutes ago (for example the call cut): reconnect them.
      const reconnect = Boolean(conn.settings.owner_second_number_e164) &&
        await store.recentOwnerCall(conversationId, conn.settings.reconnect_window_minutes);

      res.writeHead(200, XML);
      return res.end(phone.streamDoc(mediaUrl, {
        call_sid: form.CallSid,
        conversation_id: conversationId,
        cloud_number: cloudNumber,
        mode: reconnect ? "reconnect" : "new",
        token: sessionToken(form.CallSid, conversationId),
      }));
    }

    // 2. The owner's phone was rung. Did they answer?
    if (path === "/calls/dial_done") {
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
      return res.end(phone.streamDoc(mediaUrl, {
        call_sid: callSid,
        conversation_id: conversationId,
        cloud_number: conn.business_number_e164,
        mode: "owner_busy",
        token: sessionToken(callSid, conversationId),
      }));
    }

    // 3. The recording of the owner's talk is ready: turn it into text so the AI remembers it.
    if (path === "/calls/recording") {
      res.writeHead(204);
      res.end();
      const conversationId = query.get("conversation") ?? "";
      if (form.RecordingStatus && form.RecordingStatus !== "completed") return;
      void saveOwnerTalk(conversationId, form.RecordingUrl, form.CallSid).catch((e) =>
        console.error("Recording transcript failed", e instanceof Error ? e.message : e));
      return;
    }

    // 4. The call ended.
    if (path === "/calls/status") {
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
  const audio = await phone.downloadRecording(recordingUrl);
  const text = await transcribeRecording(audio);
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
  private live: GeminiLive | null = null;
  private liveOut = new PcmStreamToMulaw8k(24000);
  private liveUsage: unknown = null;

  constructor(private readonly ws: WebSocket, private readonly query: URLSearchParams) {
    ws.on("message", (data) => void this.onMessage(data.toString()).catch((e) =>
      console.error("Call session error", e instanceof Error ? e.message : e)));
    ws.on("close", () => void this.endLive());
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
    const { streamId, params } = phone.parseStart(msg, this.query);
    this.streamSid = streamId;
    this.callSid = params.call_sid ?? "";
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
    const greeting = this.conn.settings.greeting ?? line("greeting", this.language);
    const opening = params.mode === "owner_busy"
      ? `The business owner did not answer the phone. Tell the caller, in their language, that the owner is busy right now, then take their message and say the owner will call them back. You can start with: "${line("owner_busy", this.language)}"`
      : `The call has just started. Greet the caller now. Say exactly: "${this.conn.settings.recording_notice} ${greeting}"`;

    // Normal calls: Gemini Live. If it can't start, the call goes on the text way, so the caller is still answered.
    if (config.voice_engine === "live" && !this.clonedVoice) {
      try {
        await this.startLive(params.mode === "owner_busy" ? false : Boolean(this.conn.settings.owner_second_number_e164), opening);
        return;
      } catch (error) {
        console.error("Gemini Live could not start, using the text way", error instanceof Error ? error.message : error);
        this.live = null;
      }
    }
    if (params.mode === "owner_busy") return this.say(line("owner_busy", this.language), true);
    await this.say(`${this.conn.settings.recording_notice} ${greeting}`, true);
  }

  // ------------------------------------------------ Gemini Live (listen, think and speak in one model)

  private async startLive(ownerAvailable: boolean, opening: string): Promise<void> {
    const conn = this.conn!;
    const setup = await liveSetup({
      workspace_id: conn.workspace_id,
      agent_id: conn.agent_id,
      conversation_id: this.conversationId,
      owner_available: ownerAvailable,
    });
    const instructions = setup.history
      ? `${setup.instructions}\n\nEARLIER TALK WITH THIS CALLER (continue from here if it fits):\n${setup.history}`
      : setup.instructions;
    const live = new GeminiLive({
      onAudio: (pcm) => this.playLiveAudio(pcm),
      onInterrupted: () => { this.liveOut.reset(); if (this.speaking) this.stopSpeaking(); },
      onTurnComplete: (heard, said) => void this.onLiveTurn(heard, said).catch((e) =>
        console.error("Saving live turn failed", e instanceof Error ? e.message : e)),
      onToolCall: (calls) => void this.onLiveTools(calls).catch((e) =>
        console.error("Live tool failed", e instanceof Error ? e.message : e)),
      onClose: (reason) => {
        console.warn("Gemini Live closed during the call, switching to the text way:", reason);
        this.live = null;
      },
      onUsage: (usage) => { this.liveUsage = usage; },
    });
    await live.connect(liveSetupMessage({ instructions, ownerAvailable }));
    this.live = live;
    live.sendText(opening);
  }

  private playLiveAudio(pcm24k: Uint8Array): void {
    if (this.ws.readyState !== WebSocket.OPEN) return;
    const audio = this.liveOut.push(pcm24k);
    if (!audio.length) return;
    this.speaking = true;
    for (let i = 0; i < audio.length; i += 160) {
      this.ws.send(phone.mediaMessage(this.streamSid, Buffer.from(audio.subarray(i, i + 160)).toString("base64")));
    }
  }

  private async onLiveTurn(heard: string, said: string): Promise<void> {
    // The mark tells us when the caller has heard the whole answer (then a pending transfer can ring the owner).
    if (this.ws.readyState === WebSocket.OPEN) {
      this.markCount += 1;
      this.ws.send(phone.markMessage(this.streamSid, `said_${this.markCount}`));
    }
    if (!this.conn) return;
    if (heard) await store.saveMessage(this.conn, this.conversationId, "customer", heard, { call_sid: this.callSid, engine: "gemini_live" });
    if (said) await store.saveMessage(this.conn, this.conversationId, "agent", said, { call_sid: this.callSid, engine: "gemini_live", ai_generated: true });
  }

  private async onLiveTools(calls: FunctionCall[]): Promise<void> {
    const conn = this.conn;
    if (!conn || !this.live) return;
    const responses: Array<{ id: string; name: string; result: string }> = [];
    for (const call of calls) {
      if (call.name === "search_business_info") {
        const text = await searchKnowledge({
          workspace_id: conn.workspace_id,
          agent_id: conn.agent_id,
          conversation_id: this.conversationId,
          query: String(call.args.query ?? ""),
        }).catch(() => "");
        responses.push({ id: call.id, name: call.name, result: text || "No business information found for this question." });
      } else if (call.name === "transfer_to_owner") {
        const reason = String(call.args.reason ?? "") || "agent could not answer";
        if (conn.settings.owner_second_number_e164) {
          await store.saveMessage(conn, this.conversationId, "system", `Call forwarded to the owner: ${reason}`, { call_sid: this.callSid });
          await store.updateCall(this.callSid, { transfer_reason: reason });
          this.pendingRedirect = ownerDial(conn, this.callSid, this.conversationId);
          responses.push({ id: call.id, name: call.name, result: "Connecting now. In one short sentence, tell the caller to hold while you connect them to the owner. Then stop talking." });
        } else {
          await store.setHandoff(this.conversationId, "needs_human", reason);
          await store.notifyOwner(conn, "A caller needs you", reason, { conversation_id: this.conversationId });
          responses.push({ id: call.id, name: call.name, result: "Nobody can come to the phone now. Take the caller's message and say the owner will call them back." });
        }
      } else {
        responses.push({ id: call.id, name: call.name, result: "Unknown function." });
      }
    }
    this.live?.sendToolResponse(responses);
  }

  private async endLive(): Promise<void> {
    const live = this.live;
    this.live = null;
    live?.close();
    if (!this.liveUsage || !this.callSid) return;
    try {
      const call = await store.getCall(this.callSid);
      await store.updateCall(this.callSid, { metadata: { ...(call?.metadata ?? {}), gemini_live_usage: this.liveUsage } });
    } catch (error) {
      console.error("Saving live usage failed", error instanceof Error ? error.message : error);
    }
  }

  private async onAudio(chunk: Uint8Array): Promise<void> {
    if (this.pendingRedirect) return; // about to ring the owner, ignore audio
    if (this.live) return this.live.sendAudio(mulawToPcm16le(chunk)); // Gemini Live hears it and decides when to answer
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
      // Gemini hears the audio, finds the language and writes the answer, in one request.
      const turn = await askAgent({
        workspace_id: this.conn.workspace_id,
        agent_id: this.conn.agent_id,
        conversation_id: this.conversationId,
        audio_mulaw: utterance,
        language: this.knownLanguage,
        owner_available: Boolean(this.conn.settings.owner_second_number_e164),
      });
      clearTimeout(holdTimer);
      if (turn.language) { this.language = turn.language; this.knownLanguage = turn.language; }
      if (!turn.heard) return this.say(line("not_heard", this.language), true);
      await store.saveMessage(this.conn, this.conversationId, "customer", turn.heard, { language: this.language, call_sid: this.callSid });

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
      this.ws.send(phone.mediaMessage(this.streamSid, Buffer.from(audio.subarray(i, i + 160)).toString("base64")));
    }
    this.markCount += 1;
    this.ws.send(phone.markMessage(this.streamSid, `said_${this.markCount}`));
  }

  private stopSpeaking(): void {
    this.ws.send(phone.clearMessage(this.streamSid));
    this.speaking = false;
  }

  private async onMark(name: string): Promise<void> {
    if (name !== `said_${this.markCount}`) return; // an older line finished
    this.speaking = false;
    if (this.pendingRedirect) {
      const oneml = this.pendingRedirect;
      try {
        await phone.redirect(this.callSid, oneml);
        await this.endLive();
        this.ws.close(); // the owner's phone takes over; stop the AI stream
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
  const url = new URL(req.url ?? "/", "http://local");
  if (url.pathname !== "/calls/media") return socket.destroy();
  wss.handleUpgrade(req, socket, head, (ws) => new CallSession(ws, url.searchParams));
});

server.listen(config.port, () => console.log(`zivofly_voice_server listening on ${config.port}`));
