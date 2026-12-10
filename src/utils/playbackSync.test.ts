import assert from 'node:assert/strict';
import test from 'node:test';
import type { TimelineClip } from '../types/editor';
import { computeMediaSyncDecision } from './playbackSync';

function makeClip(overrides: Partial<TimelineClip> = {}): TimelineClip {
  return {
    id: 'c1',
    trackId: 't-main',
    trackType: 'main',
    mediaId: 'm1',
    name: 'Test Video',
    startTime: 2,
    duration: 5,
    trimStart: 0.5,
    sourceDuration: 10,
    speed: 1,
    volume: 1,
    muted: false,
    fadeIn: 0,
    fadeOut: 0,
    transitionIn: 'none',
    transitionDuration: 0.4,
    filter: 'none',
    adjustments: { brightness: 0, contrast: 0, saturation: 0, temperature: 0, vignette: 0 },
    transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
    ...overrides,
  };
}

test('computeMediaSyncDecision avoids seek thrashing during smooth playback within 0.45s drift', () => {
  const clip = makeClip({ startTime: 0, duration: 6, trimStart: 0 });
  const decision = computeMediaSyncDecision({
    clip,
    timelineTime: 1.5,
    isPlaying: true,
    currentMediaTime: 1.25, // 0.25s decoder lag: previously caused constant step-by-step seeking
    mediaDuration: 10,
    isMediaPaused: false,
    isMediaSeeking: false,
  });

  assert.equal(decision.active, true);
  assert.equal(decision.shouldSeek, false);
  assert.equal(decision.shouldPlay, false);
  assert.equal(decision.shouldPause, false);
});

test('computeMediaSyncDecision never seeks while element is already seeking', () => {
  const clip = makeClip({ startTime: 0, duration: 6, trimStart: 0 });
  const decision = computeMediaSyncDecision({
    clip,
    timelineTime: 2.0,
    isPlaying: true,
    currentMediaTime: 0.1,
    mediaDuration: 10,
    isMediaPaused: false,
    isMediaSeeking: true,
  });

  assert.equal(decision.shouldSeek, false);
});

test('computeMediaSyncDecision starts playback and pre-cues upcoming clips smoothly', () => {
  const clip = makeClip({ startTime: 4, duration: 5, trimStart: 1.0 });

  const precue = computeMediaSyncDecision({
    clip,
    timelineTime: 3.7,
    isPlaying: true,
    currentMediaTime: 0,
    mediaDuration: 10,
    isMediaPaused: true,
    isMediaSeeking: false,
  });
  assert.equal(precue.precue, true);
  assert.equal(precue.shouldSeek, true);
  assert.equal(precue.targetSourceTime, 1.0);
  assert.equal(precue.shouldPlay, false);

  const entered = computeMediaSyncDecision({
    clip,
    timelineTime: 4.02,
    isPlaying: true,
    currentMediaTime: 1.0,
    mediaDuration: 10,
    isMediaPaused: true,
    isMediaSeeking: false,
  });
  assert.equal(entered.active, true);
  assert.equal(entered.shouldPlay, true);
  assert.equal(entered.shouldSeek, false);
});

test('computeMediaSyncDecision snaps tightly when scrubbed while paused', () => {
  const clip = makeClip({ startTime: 0, duration: 5, trimStart: 0 });
  const decision = computeMediaSyncDecision({
    clip,
    timelineTime: 2.15,
    isPlaying: false,
    currentMediaTime: 2.05,
    mediaDuration: 10,
    isMediaPaused: true,
    isMediaSeeking: false,
  });

  assert.equal(decision.shouldSeek, true);
  assert.equal(decision.targetSourceTime, 2.15);
  assert.equal(decision.shouldPlay, false);
});

test('computeMediaSyncDecision frame-step seeks cleanly without forward play when reverse is true', () => {
  const clip = makeClip({ startTime: 0, duration: 4, trimStart: 1, speed: 1, reverse: true });
  const decision = computeMediaSyncDecision({
    clip,
    timelineTime: 1.0,
    isPlaying: true,
    currentMediaTime: 4.5,
    mediaDuration: 10,
    isMediaPaused: false,
    isMediaSeeking: false,
  });

  assert.equal(decision.active, true);
  assert.equal(decision.shouldPlay, false);
  assert.equal(decision.shouldPause, true);
  assert.equal(decision.shouldSeek, true);
  assert.equal(decision.targetSourceTime, 4);
});

