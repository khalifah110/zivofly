// Speech to text and text to speech through Plotweaver
// (Hausa, Yoruba, Igbo, Nigerian Pidgin, Nigerian English).
//
// CHECK WHEN THE API KEY ARRIVES: the base URL, the X-API-Key header, POST /v1/speech with
// {text, language} and the default voice names come from Plotweaver's public docs.
// The other request and response fields below are marked "ASSUMED" and must be checked
// against Plotweaver's API reference before the first live call.
import { createHash } from "node:crypto";
import { config } from "./config.js";
import { mulawToWav, wavToMulaw8k } from "./audio.js";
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

export async function transcribe(mulaw: Uint8Array): Promise<{ text: string; language: LanguageCode | null }> {
  return transcribeWav(mulawToWav(mulaw));
}

export async function transcribeWav(wav: Uint8Array, timeoutMs = 8000): Promise<{ text: string; language: LanguageCode | null }> {
  const form = new FormData();
  form.append("file", new Blob([wav], { type: "audio/wav" }), "caller.wav");
  const response = await fetch(`${config.plotweaver_api_base}/transcriptions`, { // ASSUMED path
    method: "POST",
    headers: { "X-API-Key": config.plotweaver_api_key },
    body: form,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`Speech to text failed with HTTP ${response.status}`);
  const body = (await response.json()) as { text?: string; language?: string }; // ASSUMED fields
  const text = String(body.text ?? "").trim();
  return { text, language: body.language ? normalizeLanguage(body.language) : null };
}

// Returns 8 kHz mu-law audio, ready to send into the call.
export async function speak(text: string, language: LanguageCode, voice: string): Promise<Uint8Array> {
  const response = await fetch(`${config.plotweaver_api_base}/speech`, {
    method: "POST",
    headers: { "X-API-Key": config.plotweaver_api_key, "Content-Type": "application/json" },
    body: JSON.stringify({ text, language, voice, format: "wav", sample_rate: 8000 }), // voice, format, sample_rate ASSUMED
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Text to speech failed with HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  return wavToMulaw8k(bytes);
}

// Fixed lines (greeting, holding line, goodbye) are cached in Redis for 7 days.
export async function speakCached(text: string, language: LanguageCode, voice: string): Promise<Uint8Array> {
  const key = `zivofly:tts:${createHash("sha256").update(`${voice}|${language}|${text}`).digest("hex")}`;
  const hit = await cache_get(key);
  if (hit) return new Uint8Array(Buffer.from(hit, "base64"));
  const audio = await speak(text, language, voice);
  await cache_set(key, Buffer.from(audio).toString("base64"), 7 * 24 * 3600);
  return audio;
}
