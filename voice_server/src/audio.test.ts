import { test } from "node:test";
import assert from "node:assert/strict";
import { mulawToPcm16, pcm16ToMulaw, mulawToWav, wavToMulaw8k, UtteranceDetector } from "./audio.js";

test("mu-law round trip stays close", () => {
  for (const s of [0, 100, -100, 1000, -5000, 20000, -32000]) {
    const back = mulawToPcm16(pcm16ToMulaw(s));
    assert.ok(Math.abs(back - s) <= Math.max(16, Math.abs(s) * 0.07), `${s} -> ${back}`);
  }
});

test("mu-law WAV goes back to the same bytes", () => {
  const audio = new Uint8Array(800).map((_, i) => pcm16ToMulaw(Math.sin(i / 5) * 8000));
  assert.deepEqual(wavToMulaw8k(mulawToWav(audio)), audio);
});

test("16 kHz PCM WAV is turned into 8 kHz mu-law", () => {
  const frames = 1600;
  const buf = Buffer.alloc(44 + frames * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + frames * 2, 4); buf.write("WAVE", 8);
  buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(16000, 24); buf.writeUInt32LE(32000, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write("data", 36); buf.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i++) buf.writeInt16LE(Math.round(Math.sin(i / 10) * 10000), 44 + i * 2);
  const out = wavToMulaw8k(new Uint8Array(buf));
  assert.equal(out.length, 800);
});

test("detector returns an utterance after the caller stops talking", () => {
  const d = new UtteranceDetector(100);
  const loud = new Uint8Array(160).map((_, i) => pcm16ToMulaw(i % 2 ? 6000 : -6000));
  const quiet = new Uint8Array(160).fill(pcm16ToMulaw(0));
  let first = d.push(loud);
  assert.equal(first.started, true);
  for (let i = 0; i < 20; i++) assert.equal(d.push(loud).utterance, null);
  let result = null;
  for (let i = 0; i < 10 && !result; i++) result = d.push(quiet).utterance;
  assert.ok(result && result.length >= 21 * 160);
});

test("a short noise is ignored", () => {
  const d = new UtteranceDetector(100);
  const loud = new Uint8Array(160).map((_, i) => pcm16ToMulaw(i % 2 ? 6000 : -6000));
  const quiet = new Uint8Array(160).fill(pcm16ToMulaw(0));
  d.push(loud);
  let out: Uint8Array | null = null;
  for (let i = 0; i < 10; i++) out = d.push(quiet).utterance ?? out;
  assert.equal(out, null);
});

test("PCM WAV has 2 bytes per sample", async () => {
  const { mulawToPcmWav } = await import("./audio.js");
  const wav = mulawToPcmWav(new Uint8Array(160).fill(0xff));
  assert.equal(wav.length, 44 + 320);
  assert.equal(Buffer.from(wav).toString("ascii", 0, 4), "RIFF");
});
