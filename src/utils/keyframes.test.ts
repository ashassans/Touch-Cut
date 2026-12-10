import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyEasing,
  evaluateClipTransformAtTime,
  evaluateClipVolumeAtTime,
  evaluateKeyframeProperty,
  removeKeyframeAt,
  upsertKeyframe,
} from './keyframes';
import { createDefaultAdjustments, createDefaultTransform } from './timeline';
import type { TimelineClip } from '../types/editor';

function makeClip(overrides: Partial<TimelineClip> = {}): TimelineClip {
  return {
    id: 'c1',
    trackId: 'track-main-1',
    trackType: 'main',
    name: 'Clip',
    startTime: 0,
    duration: 4,
    trimStart: 0,
    sourceDuration: 4,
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

test('applyEasing evaluates linear, ease-in, ease-out, ease-in-out, and spring bounds cleanly', () => {
  assert.equal(applyEasing(0.5, 'linear'), 0.5);
  assert.ok(applyEasing(0.5, 'ease-in') < 0.5);
  assert.ok(applyEasing(0.5, 'ease-out') > 0.5);
  assert.equal(applyEasing(0, 'spring'), 0);
  assert.equal(applyEasing(1, 'spring'), 1);
  assert.ok(applyEasing(0.3, 'spring') > 0.5);
});

test('evaluateKeyframeProperty interpolates between keyframes and clamps ends', () => {
  let kf = upsertKeyframe(undefined, 'scale', 0, 1.0, 'linear', () => 'k1');
  kf = upsertKeyframe(kf, 'scale', 2, 2.0, 'linear', () => 'k2');

  assert.equal(evaluateKeyframeProperty(kf, 'scale', 0, 1), 1);
  assert.equal(evaluateKeyframeProperty(kf, 'scale', 1, 1), 1.5);
  assert.equal(evaluateKeyframeProperty(kf, 'scale', 3, 1), 2);

  const removed = removeKeyframeAt(kf, 'scale', 2);
  assert.equal(evaluateKeyframeProperty(removed, 'scale', 1.5, 1), 1);
});

test('evaluateClipTransformAtTime and evaluateClipVolumeAtTime combine keyframes with fades', () => {
  let kf = upsertKeyframe(undefined, 'x', 0, -0.2, 'linear');
  kf = upsertKeyframe(kf, 'x', 2, 0.2, 'linear');
  kf = upsertKeyframe(kf, 'volume', 0, 1.0, 'linear');
  kf = upsertKeyframe(kf, 'volume', 4, 0.5, 'linear');

  const clip = makeClip({ duration: 4, fadeIn: 1, fadeOut: 1, keyframes: kf });
  const tr = evaluateClipTransformAtTime(clip, 1);
  assert.ok(Math.abs(tr.x - 0) < 0.001);

  // At t=0.5, fadeIn scales volume by 0.5; keyframe interpolates 1.0 -> 0.5 at 0.5/4 = 0.9375
  const vol = evaluateClipVolumeAtTime(clip, 0.5);
  assert.ok(Math.abs(vol - 0.46875) < 0.01);
});
