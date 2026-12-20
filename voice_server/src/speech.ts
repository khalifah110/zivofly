// Speaking: turns the agent's text answer into call audio.
// Normal calls: Google Gemini text to speech (cheap, one provider for every language).
// Voice cloning turned on: Plotweaver speaks with the business's cloned voice. Plotweaver is used for nothing else.
// Hearing is done by Gemini in the voice_ai edge function (see brain.ts).
//
// Gemini TTS uses the Interactions API (ai.google.dev/gemini-api/docs/speech-generation):
// POST /v1beta/interactions, response_format {type:"audio", mime_type:"audio/mulaw", sample_rate:8000},
// so the audio comes back already in phone format.
// Yoruba is not on Gemini TTS's language list yet: we test it first (owner's decision, 18 Dec 2026).
//
// CHECK WHEN THE PLOTWEAVER KEY ARRIVES: fields marked "ASSUMED" must be checked against Plotweaver's API reference.
import { createHash } from "node:crypto";
import { config } from "./config.js";
import { wavToMulaw8k } from "./audio.js";
import { cache_get, cache_set } from "./cache.js";

export type LanguageCode = "en" | "ha" | "yo" | "ig" | "pcm";

const language_names: Record<LanguageCode, string> = {
  en: "Nigerian English",
  pcm: "Nigerian Pidgin",
  ha: "Hausa",
  yo: "Yoruba",
  ig: "Igbo",
};

export function normalizeLanguage(raw: unknown, fallback: LanguageCode = "en"): LanguageCode {
  const value = String(raw ?? "").toLowerCase();
  if (value.startsWith("ha")) return "ha";
  if (value.startsWith("yo")) return "yo";
  if (value.startsWith("ig")) return "ig";
  if (value === "pcm" || value.includes("pidgin")) return "pcm";
  if (value.startsWith("en")) return "en";
  return fallback;
}

export type VoiceChoice = { provider: "gemini" | "plotweaver"; voice: string };

// Cloned voice on -> Plotweaver with that voice. Otherwise -> Gemini with the server's chosen voice.
export function voiceFor(clonedVoiceId: string | null): VoiceChoice {
  if (clonedVoiceId) return { provider: "plotweaver", voice: clonedVoiceId };
  return { provider: "gemini", voice: config.gemini_tts_voice };
}

function audioToMulaw(bytes: Uint8Array): Uint8Array {
  const isWav = bytes.length > 12 && Buffer.from(bytes.subarray(0, 4)).toString("ascii") === "RIFF";
  return isWav ? wavToMulaw8k(bytes) : bytes;
}

async function speakGemini(text: string, language: LanguageCode, voice: string): Promise<Uint8Array> {
  if (!config.gemini_api_key) throw new Error("Missing environment variable: gemini_api_key");
  const response = await fetch(`${config.gemini_api_base}/interactions`, {
    method: "POST",
    headers: { "x-goog-api-key": config.gemini_api_key, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: config.gemini_tts_model,
      input: [{
        type: "user_input",
        content: [{
          type: "text",
          text,
          annotations: [{ type: "speech_metadata", style: `warm, friendly and clear, a ${language_names[language]} speaker on the phone` }],
        }],
      }],
      response_format: { type: "audio", mime_type: "audio/mulaw", sample_rate: 8000 },
      generation_config: { speech_config: [{ voice }] },
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Gemini text to speech failed with HTTP ${response.status}`);
  const body = await response.json() as {
    output_audio?: { data?: string };
    steps?: Array<{ type?: string; content?: Array<{ type?: string; data?: string }> }>;
  };
  let data = body.output_audio?.data;
  if (!data) {
    for (const step of body.steps ?? []) {
      if (step.type !== "model_output") continue;
      data = step.content?.find((c) => c.type === "audio")?.data;
      if (data) break;
    }
  }
  if (!data) throw new Error("Gemini text to speech returned no audio");
  return audioToMulaw(new Uint8Array(Buffer.from(data, "base64")));
}

async function speakPlotweaver(text: string, language: LanguageCode, voice: string): Promise<Uint8Array> {
  if (!config.plotweaver_api_key) throw new Error("Missing environment variable: plotweaver_api_key (needed only for voice cloning)");
  const response = await fetch(`${config.plotweaver_api_base}/speech`, {
    method: "POST",
    headers: { "X-API-Key": config.plotweaver_api_key, "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      language,
      voice, // ASSUMED field name
      format: "wav", // ASSUMED
      sample_rate: 8000, // ASSUMED
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Plotweaver text to speech failed with HTTP ${response.status}`);
  return audioToMulaw(new Uint8Array(await response.arrayBuffer()));
}

// Returns 8 kHz mu-law audio, ready to send into the call.
export async function speak(text: string, language: LanguageCode, clonedVoiceId: string | null): Promise<Uint8Array> {
  const choice = voiceFor(clonedVoiceId);
  return choice.provider === "plotweaver"
    ? speakPlotweaver(text, language, choice.voice)
    : speakGemini(text, language, choice.voice);
}

// Fixed lines (greeting, holding line, goodbye) are cached in Redis for 7 days, so they are paid for once.
export async function speakCached(text: string, language: LanguageCode, clonedVoiceId: string | null): Promise<Uint8Array> {
  const choice = voiceFor(clonedVoiceId);
  const model = choice.provider === "gemini" ? config.gemini_tts_model : "plotweaver";
  const key = `zivofly:tts:${createHash("sha256").update(`${choice.provider}|${model}|${choice.voice}|${language}|${text}`).digest("hex")}`;
  const hit = await cache_get(key);
  if (hit) return new Uint8Array(Buffer.from(hit, "base64"));
  const audio = await speak(text, language, clonedVoiceId);
  await cache_set(key, Buffer.from(audio).toString("base64"), 7 * 24 * 3600);
  return audio;
}
