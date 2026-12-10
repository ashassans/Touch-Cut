import assert from 'node:assert/strict';
import test from 'node:test';
import type { TimelineClip } from '../types/editor';
import {
  createSpeedRampFromPreset,
  evaluateClipSpeedAtTime,
  evaluateSpeedRampAtNorm,
  integrateSpeedRampSourceTime,
} from './speedRamp';
import { createDefaultAdjustments, createDefaultTransform } from './timeline';

function makeClip(overrides: Partial<TimelineClip> = {}): TimelineClip {
  return {
    id: 'c1',
    trackId: 'track-main-1',
    trackType: 'main',
    name: 'Clip',
    startTime: 2,
    duration: 4,
    trimStart: 1,
    sourceDuration: 20,
    speed: 1.5,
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

test('constant speed without speedRamp matches linear trimStart + elapsed * speed', () => {
  const clip = makeClip({ speed: 1.5, trimStart: 1, startTime: 2, duration: 4 });
  assert.equal(integrateSpeedRampSourceTime(clip, 2), 1);
  assert.equal(integrateSpeedRampSourceTime(clip, 4), 4);
  assert.equal(evaluateClipSpeedAtTime(clip, 2), 1.5);
});

test('evaluateSpeedRampAtNorm smoothly interpolates control points', () => {
  const ramp = createSpeedRampFromPreset('hero');
  const startSpeed = evaluateSpeedRampAtNorm(ramp, 0);
  const midSpeed = evaluateSpeedRampAtNorm(ramp, 0.5);
  const endSpeed = evaluateSpeedRampAtNorm(ramp, 1);
  assert.ok(startSpeed > 2);
  assert.ok(midSpeed < 0.6);
  assert.ok(endSpeed > 2);
});

test('integrateSpeedRampSourceTime advances monotonically and clamps to sourceDuration', () => {
  const clip = makeClip({
    startTime: 0,
    duration: 4,
    trimStart: 0,
    sourceDuration: 15,
    speedRamp: createSpeedRampFromPreset('bullet'),
  });
  const samples = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4].map((t) =>
    integrateSpeedRampSourceTime(clip, t)
  );
  for (let i = 1; i < samples.length; i++) {
    assert.ok(samples[i] > samples[i - 1], `Expected monotonic increase at idx ${i}`);
  }
  assert.ok(samples[samples.length - 1] <= 15);
});

test('integrateSpeedRampSourceTime plays backward monotonically when reverse is true', () => {
  const clip = makeClip({
    startTime: 0,
    duration: 4,
    trimStart: 1,
    sourceDuration: 15,
    speed: 1.5,
    reverse: true,
  });
  assert.equal(integrateSpeedRampSourceTime(clip, 0), 7);
  assert.equal(integrateSpeedRampSourceTime(clip, 2), 4);
  assert.equal(integrateSpeedRampSourceTime(clip, 4), 1);
});

