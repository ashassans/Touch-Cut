import assert from 'node:assert/strict';
import test from 'node:test';
import type { TimelineClip } from '../types/editor';
import { upsertKeyframe } from '../utils/keyframes';
import { createDefaultAdjustments, createDefaultAudioDsp, createDefaultTracks, createDefaultTransform } from '../utils/timeline';
import { computeDuckedMultiplier, computeEffectiveClipAudioGain } from './audioDsp';

function makeClip(overrides: Partial<TimelineClip> = {}): TimelineClip {
  return {
    id: 'c1',
    trackId: 'track-audio-1',
    trackType: 'audio',
    name: 'BGM',
    startTime: 0,
    duration: 8,
    trimStart: 0,
    sourceDuration: 8,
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
    ...overrides,
  };
}

test('computeDuckedMultiplier reduces music volume when another foreground clip is active', () => {
  const tracks = createDefaultTracks();
  const bgm = makeClip({
    id: 'bgm',
    audioDsp: { ...createDefaultAudioDsp(), ducking: true, duckingAmount: 0.6 },
  });
  const voice = makeClip({
    id: 'voice',
    trackId: 'track-audio-2',
    startTime: 2,
    duration: 3,
    volume: 1,
  });

  // Outside voiceover range -> full volume
  assert.equal(computeDuckedMultiplier(bgm, [bgm, voice], tracks, 1.0), 1);
  // Inside voiceover range -> ducked by 60% -> 0.4
  assert.ok(Math.abs(computeDuckedMultiplier(bgm, [bgm, voice], tracks, 2.5) - 0.4) < 0.001);
});

test('computeEffectiveClipAudioGain combines volume keyframes, fades, and track mute', () => {
  const tracks = createDefaultTracks();
  let kf = upsertKeyframe(undefined, 'volume', 0, 0.2, 'linear');
  kf = upsertKeyframe(kf, 'volume', 4, 1.0, 'linear');

  const clip = makeClip({ duration: 4, fadeOut: 1, keyframes: kf });
  const gainMid = computeEffectiveClipAudioGain(clip, [clip], tracks, 2);
  // 0.2 -> 1.0 midpoint = 0.6, outside fadeOut
  assert.ok(Math.abs(gainMid - 0.6) < 0.01);

  const mutedGain = computeEffectiveClipAudioGain(clip, [clip], tracks, 2, true);
  assert.equal(mutedGain, 0);
});
