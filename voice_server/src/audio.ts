// Phone audio helpers. Phone calls carry 8 kHz mu-law audio, 1 channel.

const MULAW_BIAS = 0x84;
const MULAW_CLIP = 32635;

export function mulawToPcm16(byte: number): number {
  const u = ~byte & 0xff;
  const sign = u & 0x80;
  const exponent = (u >> 4) & 0x07;
  const mantissa = u & 0x0f;
  let sample = ((mantissa << 3) + MULAW_BIAS) << exponent;
  sample -= MULAW_BIAS;
  return sign ? -sample : sample;
}

export function pcm16ToMulaw(sample: number): number {
  let s = Math.max(-MULAW_CLIP, Math.min(MULAW_CLIP, Math.round(sample)));
  const sign = s < 0 ? 0x80 : 0;
  if (s < 0) s = -s;
  s += MULAW_BIAS;
  let exponent = 7;
  for (let mask = 0x4000; (s & mask) === 0 && exponent > 0; mask >>= 1) exponent--;
  const mantissa = (s >> (exponent + 3)) & 0x0f;
  return ~(sign | (exponent << 4) | mantissa) & 0xff;
}

// Average loudness of a mu-law chunk, 0 to 32767.
export function loudness(mulaw: Uint8Array): number {
  if (mulaw.length === 0) return 0;
  let total = 0;
  for (const b of mulaw) total += Math.abs(mulawToPcm16(b));
  return total / mulaw.length;
}

// Wrap mu-law bytes in a WAV file, so speech-to-text services can read it.
export function mulawToWav(mulaw: Uint8Array, sampleRate = 8000): Uint8Array {
  const header = new ArrayBuffer(44);
  const v = new DataView(header);
  const text = (offset: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(offset + i, s.charCodeAt(i)); };
  text(0, "RIFF");
  v.setUint32(4, 36 + mulaw.length, true);
  text(8, "WAVE");
  text(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 7, true); // format 7 = mu-law
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  text(36, "data");
  v.setUint32(40, mulaw.length, true);
  const out = new Uint8Array(44 + mulaw.length);
  out.set(new Uint8Array(header), 0);
  out.set(mulaw, 44);
  return out;
}

// Plain 16-bit PCM WAV (8 kHz), for services that do not read mu-law WAV.
export function mulawToPcmWav(mulaw: Uint8Array, sampleRate = 8000): Uint8Array {
  const dataBytes = mulaw.length * 2;
  const out = Buffer.alloc(44 + dataBytes);
  out.write("RIFF", 0);
  out.writeUInt32LE(36 + dataBytes, 4);
  out.write("WAVE", 8);
  out.write("fmt ", 12);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(sampleRate, 24);
  out.writeUInt32LE(sampleRate * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36);
  out.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < mulaw.length; i++) out.writeInt16LE(mulawToPcm16(mulaw[i]), 44 + i * 2);
  return new Uint8Array(out);
}

// Finds where the caller starts and stops talking.
// Feed it 20 ms chunks; it returns a full utterance when the caller pauses.
export class UtteranceDetector {
  private chunks: Uint8Array[] = [];
  private speaking = false;
  private silentMs = 0;
  private spokenMs = 0;

  constructor(
    private readonly silenceEndMs = 700,
    private readonly speechThreshold = 900,
    private readonly minSpeechMs = 300,
    private readonly maxUtteranceMs = 15000,
  ) {}

  get is_speaking(): boolean { return this.speaking; }

  push(chunk: Uint8Array): { started: boolean; utterance: Uint8Array | null } {
    const ms = chunk.length / 8; // 8 bytes per ms at 8 kHz
    const loud = loudness(chunk) >= this.speechThreshold;
    let started = false;

    if (loud) {
      if (!this.speaking) { this.speaking = true; started = true; }
      this.silentMs = 0;
      this.spokenMs += ms;
    } else if (this.speaking) {
      this.silentMs += ms;
    }

    if (this.speaking) this.chunks.push(chunk);

    const done = this.speaking && (this.silentMs >= this.silenceEndMs || this.spokenMs >= this.maxUtteranceMs);
    if (!done) return { started, utterance: null };

    const enough = this.spokenMs >= this.minSpeechMs;
    const total = this.chunks.reduce((n, c) => n + c.length, 0);
    const utterance = new Uint8Array(total);
    let offset = 0;
    for (const c of this.chunks) { utterance.set(c, offset); offset += c.length; }
    this.reset();
    return { started, utterance: enough ? utterance : null };
  }

  reset(): void {
    this.chunks = [];
    this.speaking = false;
    this.silentMs = 0;
    this.spokenMs = 0;
  }
}

// Reads a PCM16 or mu-law WAV file at any sample rate and returns 8 kHz mono mu-law.
export function wavToMulaw8k(wav: Uint8Array): Uint8Array {
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  const tag = (o: number) => String.fromCharCode(wav[o], wav[o + 1], wav[o + 2], wav[o + 3]);
  if (wav.length < 44 || tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("Voice provider did not return a WAV file.");

  let offset = 12;
  let format = 0, channels = 1, rate = 8000, bits = 16;
  let data: Uint8Array | null = null;
  while (offset + 8 <= wav.length) {
    const id = tag(offset);
    const size = view.getUint32(offset + 4, true);
    if (id === "fmt ") {
      format = view.getUint16(offset + 8, true);
      channels = view.getUint16(offset + 10, true);
      rate = view.getUint32(offset + 12, true);
      bits = view.getUint16(offset + 22, true);
    } else if (id === "data") {
      data = wav.subarray(offset + 8, Math.min(wav.length, offset + 8 + size));
      break;
    }
    offset += 8 + size + (size % 2);
  }
  if (!data) throw new Error("WAV file has no audio data.");
  if (format === 7 && rate === 8000 && channels === 1) return data;
  if (format !== 1 || bits !== 16) throw new Error(`Unsupported WAV format ${format}/${bits}-bit.`);

  const frames = Math.floor(data.length / (2 * channels));
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const mono = new Float64Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let c = 0; c < channels; c++) sum += dv.getInt16((i * channels + c) * 2, true);
    mono[i] = sum / channels;
  }
  const outLength = Math.floor((frames * 8000) / rate);
  const out = new Uint8Array(outLength);
  const step = rate / 8000;
  for (let i = 0; i < outLength; i++) {
    // Average the source samples that fall into this output sample (simple low-pass).
    const start = Math.floor(i * step);
    const end = Math.max(start + 1, Math.floor((i + 1) * step));
    let sum = 0;
    for (let j = start; j < end && j < frames; j++) sum += mono[j];
    out[i] = pcm16ToMulaw(sum / Math.max(1, Math.min(end, frames) - start));
  }
  return out;
}

// Caller audio (8 kHz mu-law) as raw 16-bit little-endian PCM, for Gemini Live ("audio/pcm;rate=8000").
export function mulawToPcm16le(mulaw: Uint8Array): Uint8Array {
  const out = Buffer.alloc(mulaw.length * 2);
  for (let i = 0; i < mulaw.length; i++) out.writeInt16LE(mulawToPcm16(mulaw[i]), i * 2);
  return new Uint8Array(out);
}

// Gemini Live speaks raw 16-bit PCM at 24 kHz, sent in pieces. This turns the pieces into
// 8 kHz mu-law for the phone, keeping any leftover bytes or samples for the next piece.
export class PcmStreamToMulaw8k {
  private leftoverByte: number | null = null;
  private pending: number[] = [];
  private readonly ratio: number;

  constructor(sourceRate = 24000) {
    this.ratio = sourceRate / 8000;
    if (!Number.isInteger(this.ratio) || this.ratio < 1) throw new Error(`Unsupported sample rate ${sourceRate}`);
  }

  push(pcm: Uint8Array): Uint8Array {
    let bytes = pcm;
    if (this.leftoverByte !== null) {
      bytes = new Uint8Array(pcm.length + 1);
      bytes[0] = this.leftoverByte;
      bytes.set(pcm, 1);
      this.leftoverByte = null;
    }
    const sampleCount = Math.floor(bytes.length / 2);
    if (bytes.length % 2) this.leftoverByte = bytes[bytes.length - 1];
    const dv = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
    for (let i = 0; i < sampleCount; i++) this.pending.push(dv.getInt16(i * 2, true));

    const outLength = Math.floor(this.pending.length / this.ratio);
    const out = new Uint8Array(outLength);
    for (let i = 0; i < outLength; i++) {
      let sum = 0;
      for (let j = 0; j < this.ratio; j++) sum += this.pending[i * this.ratio + j];
      out[i] = pcm16ToMulaw(sum / this.ratio);
    }
    this.pending = this.pending.slice(outLength * this.ratio);
    return out;
  }

  reset(): void {
    this.leftoverByte = null;
    this.pending = [];
  }
}
