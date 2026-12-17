import { test } from "node:test";
import assert from "node:assert/strict";

for (const k of ["public_base_url", "supabase_url", "supabase_secret_role_key", "gemini_api_key", "telnyx_account_sid", "telnyx_api_key", "telnyx_public_key"]) {
  process.env[k] = process.env[k] || "https://test.local";
}
const { liveSetupMessage, parseServerMessage } = await import("./live.js");
const { PcmStreamToMulaw8k, mulawToPcm16le, pcm16ToMulaw } = await import("./audio.js");

test("Live setup asks for audio answers, transcripts and the business tools", () => {
  const m = liveSetupMessage({ instructions: "Be nice", ownerAvailable: true }) as any;
  assert.equal(m.setup.model, "models/gemini-3.8-live");
  assert.deepEqual(m.setup.generationConfig.responseModalities, ["AUDIO"]);
  assert.equal(m.setup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, "Kore");
  assert.equal(m.setup.systemInstruction.parts[0].text, "Be nice");
  const names = m.setup.tools[0].functionDeclarations.map((f: any) => f.name);
  assert.deepEqual(names, ["search_business_info", "transfer_to_owner"]);
  assert.deepEqual(m.setup.inputAudioTranscription, {});
  assert.deepEqual(m.setup.outputAudioTranscription, {});
});

test("No owner number: the transfer tool is not offered", () => {
  const m = liveSetupMessage({ instructions: "x", ownerAvailable: false }) as any;
  assert.deepEqual(m.setup.tools[0].functionDeclarations.map((f: any) => f.name), ["search_business_info"]);
});

test("Server messages are read: audio, transcripts, turn end, tool calls", () => {
  const a = parseServerMessage(JSON.stringify({
    serverContent: {
      modelTurn: { parts: [{ inlineData: { mimeType: "audio/pcm;rate=24000", data: Buffer.from([1, 2]).toString("base64") } }] },
      inputTranscription: { text: "Abeg how much" },
      outputTranscription: { text: "Na 5k" },
      turnComplete: true,
    },
  }));
  assert.deepEqual([...a.audio[0]], [1, 2]);
  assert.equal(a.heard, "Abeg how much");
  assert.equal(a.said, "Na 5k");
  assert.equal(a.turnComplete, true);
  const b = parseServerMessage(JSON.stringify({ toolCall: { functionCalls: [{ id: "c1", name: "search_business_info", args: { query: "price" } }] } }));
  assert.deepEqual(b.calls, [{ id: "c1", name: "search_business_info", args: { query: "price" } }]);
  assert.equal(parseServerMessage(JSON.stringify({ setupComplete: {} })).setupComplete, true);
  assert.equal(parseServerMessage(JSON.stringify({ serverContent: { interrupted: true } })).interrupted, true);
});

test("24 kHz Live audio becomes 8 kHz mu-law, across uneven pieces", () => {
  const samples = 24 * 30; // 30 ms at 24 kHz
  const pcm = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i++) pcm.writeInt16LE(1000, i * 2);
  const conv = new PcmStreamToMulaw8k(24000);
  const out1 = conv.push(new Uint8Array(pcm.subarray(0, 101))); // odd byte count
  const out2 = conv.push(new Uint8Array(pcm.subarray(101)));
  assert.equal(out1.length + out2.length, 240);
  assert.ok([...out1, ...out2].every((b) => b === pcm16ToMulaw(1000)));
});

test("phone audio becomes 16-bit PCM for Live", () => {
  const pcm = mulawToPcm16le(new Uint8Array([0xff, 0x00]));
  assert.equal(pcm.length, 4);
});
