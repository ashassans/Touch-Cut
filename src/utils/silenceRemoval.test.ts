import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyzeSilenceCutSummary,
  detectActiveSpeechSegmentsFromPcm,
  rippleRemoveSilenceAcrossAllTracks,
  shiftTimeAcrossRemovedIntervals,
  splitClipKeepActiveSegments,
} from './silenceRemoval';
import { createDefaultAdjustments, createDefaultTransform } from './timeline';
import type { TimelineClip } from '../types/editor';

test('detectActiveSpeechSegmentsFromPcm isolates two speech islands separated by silence', () => {
  const sampleRate = 8000;
  const totalSec = 4;
  const samples = new Float32Array(sampleRate * totalSec);

  // Speech 1: 0.2s .. 1.0s
  for (let i = Math.floor(0.2 * sampleRate); i < Math.floor(1.0 * sampleRate); i++) {
    samples[i] = Math.sin(i * 0.1) * 0.4;
  }
  // Silence: 1.0s .. 2.4s (zeros)
  // Speech 2: 2.4s .. 3.5s
  for (let i = Math.floor(2.4 * sampleRate); i < Math.floor(3.5 * sampleRate); i++) {
    samples[i] = Math.sin(i * 0.12) * 0.45;
  }

  const segs = detectActiveSpeechSegmentsFromPcm(samples, sampleRate, {
    thresholdDb: -34,
    minSilenceSec: 0.45,
    paddingSec: 0.05,
  });

  assert.equal(segs.length, 2);
  assert.ok(segs[0].start >= 0.1 && segs[0].end <= 1.15);
  assert.ok(segs[1].start >= 2.25 && segs[1].end <= 3.6);
});

test('splitClipKeepActiveSegments creates gap-closed split clips preserving trimStart', () => {
  const clip: TimelineClip = {
    id: 'vo-1',
    trackId: 'track-audio-1',
    trackType: 'audio',
    name: 'Interview',
    startTime: 1,
    duration: 4,
    trimStart: 0,
    sourceDuration: 4,
    speed: 1,
    volume: 1,
    muted: false,
    fadeIn: 0,
    fadeOut: 0,
    transitionIn: 'none',
    transitionDuration: 0,
    filter: 'none',
    adjustments: createDefaultAdjustments(),
    transform: createDefaultTransform(),
  };

  const result = splitClipKeepActiveSegments(
    clip,
    [
      { start: 0.2, end: 1.0 },
      { start: 2.4, end: 3.6 },
    ],
    true,
    (idx) => `vo-seg-${idx}`
  );

  assert.equal(result.length, 2);
  assert.equal(result[0].id, 'vo-1');
  assert.equal(result[0].startTime, 1);
  assert.equal(result[0].trimStart, 0.2);
  assert.equal(result[0].duration, 0.8);

  assert.equal(result[1].id, 'vo-seg-1');
  assert.equal(result[1].startTime, 1.8);
  assert.equal(result[1].trimStart, 2.4);
  assert.equal(result[1].duration, 1.2);
});

test('analyzeSilenceCutSummary and rippleRemoveSilenceAcrossAllTracks keep video, BGM, and markers synced', () => {
  const vo: TimelineClip = {
    id: 'vo-main',
    trackId: 't-aud-1',
    trackType: 'audio',
    name: 'VO',
    startTime: 0,
    duration: 5,
    trimStart: 0,
    sourceDuration: 5,
    speed: 1,
    volume: 1,
    muted: false,
    fadeIn: 0,
    fadeOut: 0,
    transitionIn: 'none',
    transitionDuration: 0,
    filter: 'none',
    adjustments: createDefaultAdjustments(),
    transform: createDefaultTransform(),
  };

  const video: TimelineClip = {
    ...vo,
    id: 'vid-main',
    trackId: 't-main-1',
    trackType: 'main',
    name: 'A-Roll',
  };

  const bgm: TimelineClip = {
    ...vo,
    id: 'bgm-bed',
    trackId: 't-aud-2',
    trackType: 'audio',
    name: 'BGM',
  };

  // Active speech at [0, 1.5] and [3.0, 5.0] -> silent pause [1.5, 3.0] = 1.5s cut
  const active = [
    { start: 0, end: 1.5 },
    { start: 3.0, end: 5.0 },
  ];

  const summary = analyzeSilenceCutSummary(vo, active);
  assert.equal(summary.pauseCount, 1);
  assert.equal(summary.keptSec, 3.5);
  assert.equal(summary.cutSec, 1.5);

  let seq = 0;
  const res = rippleRemoveSilenceAcrossAllTracks(
    [video, vo, bgm],
    'vo-main',
    active,
    true,
    (p) => `${p}-${++seq}`
  );

  assert.equal(res.removedIntervals.length, 1);
  const voOut = res.clips.filter((c) => c.name === 'VO');
  const vidOut = res.clips.filter((c) => c.name === 'A-Roll');
  const bgmOut = res.clips.filter((c) => c.name === 'BGM');

  assert.equal(voOut.length, 2);
  assert.equal(vidOut.length, 2);
  assert.equal(bgmOut.length, 2);

  // All second segments must start together at 1.5s and end at 3.5s
  assert.equal(voOut[1].startTime, 1.5);
  assert.equal(vidOut[1].startTime, 1.5);
  assert.equal(bgmOut[1].startTime, 1.5);
  assert.equal(vidOut[1].trimStart, 3.0);

  // Marker at 4.0s shifts back by 1.5s -> 2.5s
  assert.equal(shiftTimeAcrossRemovedIntervals(4.0, res.removedIntervals), 2.5);
});
