import { test } from "node:test";
import assert from "node:assert/strict";

for (const k of ["public_base_url", "supabase_url", "supabase_secret_role_key", "gemini_api_key", "telnyx_account_sid", "telnyx_api_key", "telnyx_public_key"]) {
  process.env[k] = process.env[k] || "https://test.local";
}
const { voiceFor, normalizeLanguage } = await import("./speech.js");

test("Gemini speaks normal calls, Plotweaver only the cloned voice", () => {
  assert.deepEqual(voiceFor(null), { provider: "gemini", voice: "Kore" });
  assert.deepEqual(voiceFor(""), { provider: "gemini", voice: "Kore" });
  assert.deepEqual(voiceFor("clone_1"), { provider: "plotweaver", voice: "clone_1" });
});

test("language names are normalised", () => {
  assert.equal(normalizeLanguage("Hausa"), "ha");
  assert.equal(normalizeLanguage("yo-NG"), "yo");
  assert.equal(normalizeLanguage("Nigerian Pidgin"), "pcm");
  assert.equal(normalizeLanguage("xx", "ig"), "ig");
});

test("Gemini audio is read from the Interactions answer as phone audio", async () => {
  const { speak } = await import("./speech.js");
  const audio = Buffer.from([1, 2, 3, 4]).toString("base64");
  const realFetch = globalThis.fetch;
  let sent: any;
  globalThis.fetch = (async (_url: string, init: any) => {
    sent = JSON.parse(init.body);
    return new Response(JSON.stringify({ steps: [{ type: "model_output", content: [{ type: "audio", data: audio }] }] }));
  }) as typeof fetch;
  try {
    const out = await speak("Sannu", "ha", null);
    assert.deepEqual([...out], [1, 2, 3, 4]);
    assert.equal(sent.response_format.mime_type, "audio/mulaw");
    assert.equal(sent.response_format.sample_rate, 8000);
    assert.deepEqual(sent.generation_config.speech_config, [{ voice: "Kore" }]);
  } finally {
    globalThis.fetch = realFetch;
  }
});
