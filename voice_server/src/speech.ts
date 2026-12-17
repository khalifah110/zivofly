// Hearing (speech to text) and speaking (text to speech), routed by language to keep cost low:
//   - Hausa, Yoruba, Igbo, and any cloned voice: Plotweaver (native Nigerian voices).
//   - English and Nigerian Pidgin: OpenAI (much cheaper).
// The first thing a caller says goes to Plotweaver, because it can tell which language they speak.
//
// CHECK WHEN THE PLOTWEAVER KEY ARRIVES: the base URL, the X-API-Key header, POST /v1/speech with
// {text, language} and the default voice names come from Plotweaver's public docs.
// Fields marked "ASSUMED" must be checked against Plotweaver's API reference before the first live call.
import { createHash } from "node:crypto";
import { config } from "./config.js";
import { mulawToPcmWav, mulawToWav, wavToMulaw8k } from "./audio.js";
import { cache_get, cache_set } from "./cache.js";

export type LanguageCode = "en" | "ha" | "yo" | "ig" | "pcm";
export type Heard = { text: string; language: LanguageCode | null };

export const default_voices: Record<LanguageCode, string> = {
  yo: "aderonke",
  ha: "maryam",
  ig: "chinwe",
  pcm: "ufuoma",
  en: "bisola",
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

const cheapLanguage = (language: LanguageCode) => language === "en" || language === "pcm";

// Which provider hears this turn. Plotweaver until we know the caller's language.
export function hearingProvider(language: LanguageCode | null): "plotweaver" | "openai" {
  return language && cheapLanguage(language) ? "openai" : "plotweaver";
}

// Which provider speaks. A cloned voice always uses Plotweaver.
export function speakingProvider(language: LanguageCode, clonedVoiceId: string | null): "plotweaver" | "openai" {
  return !clonedVoiceId && cheapLanguage(language) ? "openai" : "plotweaver";
}

// ---------------------------------------------------------------- hearing

export async function hear(mulaw: Uint8Array, knownLanguage: LanguageCode | null): Promise<Heard> {
  if (hearingProvider(knownLanguage) === "openai") {
    const text = await openaiTranscribe(mulaw);
    // Nothing understood: the caller may have switched language, so let Plotweaver try.
    if (text) return { text, language: knownLanguage };
  }
  return plotweaverTranscribe(mulawToWav(mulaw));
}

async function openaiTranscribe(mulaw: Uint8Array): Promise<string> {
  const form = new FormData();
  form.append("file", new Blob([mulawToPcmWav(mulaw)], { type: "audio/wav" }), "caller.wav");
  form.append("model", "gpt-4o-mini-transcribe");
  form.append("prompt", "A customer calling a Nigerian business, in English or Nigerian Pidgin.");
  const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${config.openai_api_key}` },
    body: form,
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`OpenAI speech to text failed with HTTP ${response.status}`);
  const body = (await response.json()) as { text?: string };
  return String(body.text ?? "").trim();
}

export async function plotweaverTranscribe(wav: Uint8Array, timeoutMs = 8000): Promise<Heard> {
  const form = new FormData();
  form.append("file", new Blob([wav], { type: "audio/wav" }), "caller.wav");
  const response = await fetch(`${config.plotweaver_api_base}/transcriptions`, { // ASSUMED path
    method: "POST",
    headers: { "X-API-Key": config.plotweaver_api_key },
    body: form,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`Plotweaver speech to text failed with HTTP ${response.status}`);
  const body = (await response.json()) as { text?: string; language?: string }; // ASSUMED fields
  const text = String(body.text ?? "").trim();
  return { text, language: body.language ? normalizeLanguage(body.language) : null };
}

// ---------------------------------------------------------------- speaking

// Returns 8 kHz mu-law audio, ready to send into the call.
export async function speak(text: string, language: LanguageCode, clonedVoiceId: string | null): Promise<Uint8Array> {
  return speakingProvider(language, clonedVoiceId) === "openai"
    ? openaiSpeak(text)
    : plotweaverSpeak(text, language, clonedVoiceId ?? default_voices[language]);
}

// Fixed lines (greeting, holding line, goodbye) are cached in Redis for 7 days, so they are paid for once.
export async function speakCached(text: string, language: LanguageCode, clonedVoiceId: string | null): Promise<Uint8Array> {
  const who = `${speakingProvider(language, clonedVoiceId)}|${clonedVoiceId ?? config.openai_voice}`;
  const key = `zivofly:tts:${createHash("sha256").update(`${who}|${language}|${text}`).digest("hex")}`;
  const hit = await cache_get(key);
  if (hit) return new Uint8Array(Buffer.from(hit, "base64"));
  const audio = await speak(text, language, clonedVoiceId);
  await cache_set(key, Buffer.from(audio).toString("base64"), 7 * 24 * 3600);
  return audio;
}

async function openaiSpeak(text: string): Promise<Uint8Array> {
  const response = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: { Authorization: `Bearer ${config.openai_api_key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "gpt-4o-mini-tts",
      voice: config.openai_voice,
      input: text,
      instructions: "Warm, clear customer service voice with a Nigerian accent. Speak at a calm pace.",
      response_format: "wav",
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`OpenAI text to speech failed with HTTP ${response.status}`);
  return wavToMulaw8k(new Uint8Array(await response.arrayBuffer()));
}

async function plotweaverSpeak(text: string, language: LanguageCode, voice: string): Promise<Uint8Array> {
  const response = await fetch(`${config.plotweaver_api_base}/speech`, {
    method: "POST",
    headers: { "X-API-Key": config.plotweaver_api_key, "Content-Type": "application/json" },
    body: JSON.stringify({ text, language, voice, format: "wav", sample_rate: 8000 }), // voice, format, sample_rate ASSUMED
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Plotweaver text to speech failed with HTTP ${response.status}`);
  return wavToMulaw8k(new Uint8Array(await response.arrayBuffer()));
}
