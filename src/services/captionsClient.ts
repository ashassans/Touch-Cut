import type { CaptionWordTiming } from '../types/editor';
import { safeParseJsonResponse } from '../utils/stockCatalog';

export interface TranscribedSegment {
  startTime: number;
  endTime: number;
  text: string;
  words: CaptionWordTiming[];
}

export interface TranscribeResponse {
  transcript: string;
  segments: TranscribedSegment[];
}

function writeAscii(view: DataView, offset: number, text: string) {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

function encodeMonoWav16k(samples: Float32Array, sampleRate = 16000): Uint8Array {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let pos = 44;
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(pos, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    pos += 2;
  }
  return new Uint8Array(buffer);
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunk = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * Decodes an audio/video ArrayBuffer, extracts the requested source range,
 * downmixes/resamples to 16kHz mono WAV, and returns base64 + actual duration.
 */
export async function extractClipAudioWavBase64(
  arrayBuffer: ArrayBuffer,
  trimStartSec: number,
  sourceSpanSec: number
): Promise<{ audioBase64: string; mimeType: string; durationSec: number }> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Web Audio API is unavailable in this browser.');
  }

  const ctx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
  } catch {
    throw new Error('This clip does not contain a decodable audio stream.');
  } finally {
    ctx.close().catch(() => {});
  }

  const startSec = Math.max(0, Math.min(decoded.duration, trimStartSec));
  const maxSpan = Math.min(90, Math.max(0.4, sourceSpanSec));
  const endSec = Math.min(decoded.duration, startSec + maxSpan);
  const actualDur = Math.max(0.2, endSec - startSec);

  const targetRate = 16000;
  const targetLength = Math.max(1, Math.round(actualDur * targetRate));
  const outSamples = new Float32Array(targetLength);

  const srcRate = decoded.sampleRate;
  const numChannels = decoded.numberOfChannels;
  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(decoded.getChannelData(ch));
  }

  const srcStartIdx = Math.floor(startSec * srcRate);
  const srcCount = Math.max(1, Math.floor(actualDur * srcRate));
  for (let i = 0; i < targetLength; i++) {
    const srcPos = srcStartIdx + (i / targetLength) * srcCount;
    const idx0 = Math.min(decoded.length - 1, Math.floor(srcPos));
    const idx1 = Math.min(decoded.length - 1, idx0 + 1);
    const frac = srcPos - idx0;

    let mix = 0;
    for (let ch = 0; ch < numChannels; ch++) {
      const s0 = channels[ch][idx0];
      const s1 = channels[ch][idx1];
      mix += s0 + (s1 - s0) * frac;
    }
    outSamples[i] = mix / Math.max(1, numChannels);
  }

  const wavBytes = encodeMonoWav16k(outSamples, targetRate);
  return {
    audioBase64: bytesToBase64(wavBytes),
    mimeType: 'audio/wav',
    durationSec: Number(actualDur.toFixed(3)),
  };
}

export async function requestAutoCaptions(params: {
  audioBase64: string;
  mimeType: string;
  durationSec: number;
  languageHint?: 'auto' | 'en' | 'bn';
}): Promise<TranscribeResponse> {
  const res = await fetch('/api/captions/transcribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  const data = await safeParseJsonResponse<Partial<TranscribeResponse> & { error?: string }>(res);
  if (!data) {
    throw new Error(`Auto captions service is temporarily unavailable (${res.status})`);
  }
  if (!res.ok) {
    throw new Error(data.error || `Auto captions failed (${res.status})`);
  }

  return {
    transcript: data.transcript || '',
    segments: Array.isArray(data.segments) ? data.segments : [],
  };
}
