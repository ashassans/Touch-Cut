import test from 'node:test';
import assert from 'node:assert/strict';
import type { TimelineClip } from '../types/editor';
import { analyzeAudioSamples, syncClipsToAudioBeats } from './audioSync';
import { createDefaultAdjustments, createDefaultTransform } from './timeline';

function generateSyntheticBeatBuffer(bpm: number, durationSec: number, sampleRate = 8000): Float32Array {
  const len = Math.floor(durationSec * sampleRate);
  const buf = new Float32Array(len);
  const beatInterval = 60 / bpm;

  for (let bTime = 0.5; bTime < durationSec; bTime += beatInterval) {
    const startIdx = Math.floor(bTime * sampleRate);
    const pulseLen = Math.floor(0.06 * sampleRate);
    for (let i = 0; i < pulseLen && startIdx + i < len; i++) {
      const env = 1 - i / pulseLen;
      buf[startIdx + i] = env * Math.sin((2 * Math.PI * 110 * i) / sampleRate);
    }
  }
  return buf;
}

test('analyzeAudioSamples detects rhythmic beats and accurate BPM on synthetic pulse', () => {
  const samples = generateSyntheticBeatBuffer(120, 4, 8000);
  const result = analyzeAudioSamples(samples, 8000, 64);

  assert.equal(result.waveform.length, 64);
  assert.ok(result.beats.length >= 6, `Expected >= 6 beats, got ${result.beats.length}`);
  assert.ok(result.bpm >= 115 && result.bpm <= 125, `Expected ~120 BPM, got ${result.bpm}`);
});

test('syncClipsToAudioBeats aligns main video clip cuts to detected musical beats', () => {
  const baseClip = (id: string, startTime: number, duration: number): TimelineClip => ({
    id,
    trackId: 'track-main-1',
    trackType: 'main',
    name: id,
    startTime,
    duration,
    trimStart: 0,
    sourceDuration: 10,
    speed: 1,
    volume: 1,
    muted: false,
    fadeIn: 0,
    fadeOut: 0,
    transitionIn: 'none',
    transitionDuration: 0.4,
    filter: 'none',
    adjustments: createDefaultAdjustments(),
    transform: createDefaultTransform(),
  });

  const audioClip: TimelineClip = {
    ...baseClip('aud-1', 0, 8),
    trackId: 'track-audio-1',
    trackType: 'audio',
  };

  const main1 = baseClip('v1', 0, 2.3);
  const main2 = baseClip('v2', 2.3, 2.4);
  const beats = [0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0];

  const synced = syncClipsToAudioBeats([main1, main2, audioClip], 'aud-1', beats, 'cuts-to-beats');
  const v1 = synced.clips.find((c) => c.id === 'v1')!;
  const v2 = synced.clips.find((c) => c.id === 'v2')!;

  assert.equal(v1.startTime, 0);
  assert.equal(v1.duration, 2.5);
  assert.equal(v2.startTime, 2.5);
  assert.equal(v2.duration, 2.5);
  assert.ok(synced.syncedCount >= 1);
});
