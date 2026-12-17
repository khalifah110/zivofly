// Gemini Live: one model listens to the caller, thinks and speaks back, with no text step in between.
// Raw WebSocket protocol from ai.google.dev/api/live (camelCase JSON):
//   client -> setup, realtimeInput {audio}, clientContent {turns}, toolResponse {functionResponses}
//   server -> setupComplete, serverContent {modelTurn, interrupted, turnComplete, inputTranscription,
//             outputTranscription}, toolCall {functionCalls}, goAway, usageMetadata
// Audio in: 16-bit PCM (we send the phone's 8 kHz; Google resamples). Audio out: 16-bit PCM, 24 kHz.
import { WebSocket } from "ws";
import { config } from "./config.js";

export type FunctionCall = { id: string; name: string; args: Record<string, unknown> };

export type LiveHandlers = {
  onAudio: (pcm24k: Uint8Array) => void;
  onInterrupted: () => void;
  onTurnComplete: (heard: string, said: string) => void;
  onToolCall: (calls: FunctionCall[]) => void;
  onClose: (reason: string) => void;
  onUsage?: (usage: unknown) => void;
};

export function liveTools(ownerAvailable: boolean): unknown[] {
  const functionDeclarations: unknown[] = [{
    name: "search_business_info",
    description: "Look up the business's own information: products, prices, stock, delivery, opening hours, rules, bank details.",
    behavior: "BLOCKING",
    parameters: {
      type: "OBJECT",
      properties: { query: { type: "STRING", description: "The caller's question, in English." } },
      required: ["query"],
    },
  }];
  if (ownerAvailable) {
    functionDeclarations.push({
      name: "transfer_to_owner",
      description: "Connect the caller to the business owner by phone. Use when the business information does not answer the question, the caller asks for a person, or the caller is upset.",
      behavior: "BLOCKING",
      parameters: {
        type: "OBJECT",
        properties: { reason: { type: "STRING", description: "Short reason, for the owner." } },
        required: ["reason"],
      },
    });
  }
  return [{ functionDeclarations }];
}

export function liveSetupMessage(input: { instructions: string; ownerAvailable: boolean; model?: string; voice?: string }): unknown {
  return {
    setup: {
      model: `models/${input.model ?? config.gemini_live_model}`,
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: input.voice ?? config.gemini_live_voice } } },
      },
      systemInstruction: { parts: [{ text: input.instructions }] },
      tools: liveTools(input.ownerAvailable),
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      // Lets a call run longer than the 15-minute audio session limit.
      contextWindowCompression: { slidingWindow: {} },
    },
  };
}

export type ParsedServerMessage = {
  setupComplete: boolean;
  audio: Uint8Array[];
  interrupted: boolean;
  turnComplete: boolean;
  heard: string;
  said: string;
  calls: FunctionCall[];
  goAway: boolean;
  usage: unknown;
};

export function parseServerMessage(raw: string): ParsedServerMessage {
  const msg = JSON.parse(raw);
  const content = msg.serverContent ?? {};
  const audio: Uint8Array[] = [];
  for (const part of content.modelTurn?.parts ?? []) {
    const data = part.inlineData?.data;
    if (data && String(part.inlineData?.mimeType ?? "audio/pcm").startsWith("audio/")) {
      audio.push(new Uint8Array(Buffer.from(data, "base64")));
    }
  }
  return {
    setupComplete: Boolean(msg.setupComplete),
    audio,
    interrupted: content.interrupted === true,
    turnComplete: content.turnComplete === true,
    heard: String(content.inputTranscription?.text ?? ""),
    said: String(content.outputTranscription?.text ?? ""),
    calls: (msg.toolCall?.functionCalls ?? []).map((c: any) => ({ id: String(c.id ?? ""), name: String(c.name ?? ""), args: c.args ?? {} })),
    goAway: Boolean(msg.goAway),
    usage: msg.usageMetadata ?? null,
  };
}

export class GeminiLive {
  private ws: WebSocket | null = null;
  private heard = "";
  private said = "";
  private closed = false;
  private audioBuffer: Buffer[] = [];
  private audioBytes = 0;

  constructor(private readonly handlers: LiveHandlers) {}

  // Opens the session. Resolves when Google confirms the setup.
  connect(setup: unknown, timeoutMs = 6000): Promise<void> {
    return new Promise((resolve, reject) => {
      const url = `${config.gemini_live_url}?key=${encodeURIComponent(config.gemini_api_key)}`;
      const ws = new WebSocket(url);
      this.ws = ws;
      let ready = false;
      const timer = setTimeout(() => { if (!ready) { ws.terminate(); reject(new Error("Gemini Live setup timed out")); } }, timeoutMs);

      ws.on("open", () => ws.send(JSON.stringify(setup)));
      ws.on("message", (data) => {
        let parsed: ParsedServerMessage;
        try { parsed = parseServerMessage(data.toString()); } catch { return; }
        if (parsed.setupComplete && !ready) { ready = true; clearTimeout(timer); resolve(); return; }
        this.handle(parsed);
      });
      ws.on("close", (code, reason) => {
        clearTimeout(timer);
        const why = `${code} ${reason.toString().slice(0, 200)}`;
        if (!ready) reject(new Error(`Gemini Live closed before setup: ${why}`));
        else if (!this.closed) this.handlers.onClose(why);
        this.closed = true;
      });
      ws.on("error", (error) => console.error("Gemini Live socket error", error.message));
    });
  }

  private handle(m: ParsedServerMessage): void {
    for (const chunk of m.audio) this.handlers.onAudio(chunk);
    if (m.heard) this.heard += m.heard;
    if (m.said) this.said += m.said;
    if (m.interrupted) this.handlers.onInterrupted();
    if (m.calls.length) this.handlers.onToolCall(m.calls);
    if (m.usage && this.handlers.onUsage) this.handlers.onUsage(m.usage);
    if (m.turnComplete) {
      const heard = this.heard.trim();
      const said = this.said.trim();
      this.heard = "";
      this.said = "";
      this.handlers.onTurnComplete(heard, said);
    }
    if (m.goAway) console.warn("Gemini Live will end this session soon");
  }

  private send(message: unknown): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(message));
  }

  // Caller audio, 16-bit PCM at 8 kHz. Sent every 100 ms instead of every 20 ms frame.
  sendAudio(pcm8k: Uint8Array): void {
    this.audioBuffer.push(Buffer.from(pcm8k));
    this.audioBytes += pcm8k.length;
    if (this.audioBytes < 1600) return;
    const data = Buffer.concat(this.audioBuffer).toString("base64");
    this.audioBuffer = [];
    this.audioBytes = 0;
    this.send({ realtimeInput: { audio: { data, mimeType: "audio/pcm;rate=8000" } } });
  }

  // A text instruction, for example "greet the caller now".
  sendText(text: string): void {
    this.send({ clientContent: { turns: [{ role: "user", parts: [{ text }] }], turnComplete: true } });
  }

  sendToolResponse(responses: Array<{ id: string; name: string; result: string }>): void {
    this.send({
      toolResponse: {
        functionResponses: responses.map((r) => ({ id: r.id, name: r.name, response: { result: r.result } })),
      },
    });
  }

  close(): void {
    this.closed = true;
    this.ws?.close();
  }
}
