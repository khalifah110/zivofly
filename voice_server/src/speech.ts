// Speaking only: Plotweaver turns the agent's text answer into speech.
// Hearing is done by Google Gemini (see brain.ts), so we never pay Plotweaver to listen.
// Voice: the business's cloned voice when turned on, otherwise a ready-made Nigerian voice.
//
// CHECK WHEN THE PLOTWEAVER KEY ARRIVES: the base URL, the X-API-Key header, POST /v1/speech with
// {text, language} and the default voice names come from Plotweaver's public docs.
// Fields marked "ASSUMED" must be checked against Plotweaver's API reference before the first live call.
import { createHash } from "node:crypto";
import { config } from "./config.js";
import { wavToMulaw8k } from "./audio.js";
import { cache_get, cache_set } from "./cache.js";

export type LanguageCode = "en" | "ha" | "yo" | "ig" | "pcm";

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

export function voiceFor(language: LanguageCode, clonedVoiceId: string | null): string {
  return clonedVoiceId || default_voices[language];
}

// Returns 8 kHz mu-law audio, ready to send into the call.
export async function speak(text: string, language: LanguageCode, clonedVoiceId: string | null): Promise<Uint8Array> {
  const response = await fetch(`${config.plotweaver_api_base}/speech`, {
    method: "POST",
    headers: { "X-API-Key": config.plotweaver_api_key, "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      language,
      voice: voiceFor(language, clonedVoiceId), // ASSUMED field name
      format: "wav", // ASSUMED
      sample_rate: 8000, // ASSUMED
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Plotweaver text to speech failed with HTTP ${response.status}`);
  return wavToMulaw8k(new Uint8Array(await response.arrayBuffer()));
}

// Fixed lines (greeting, holding line, goodbye) are cached in Redis for 7 days, so they are paid for once.
export async function speakCached(text: string, language: LanguageCode, clonedVoiceId: string | null): Promise<Uint8Array> {
  const voice = voiceFor(language, clonedVoiceId);
  const key = `zivofly:tts:${createHash("sha256").update(`${voice}|${language}|${text}`).digest("hex")}`;
  const hit = await cache_get(key);
  if (hit) return new Uint8Array(Buffer.from(hit, "base64"));
  const audio = await speak(text, language, clonedVoiceId);
  await cache_set(key, Buffer.from(audio).toString("base64"), 7 * 24 * 3600);
  return audio;
}
