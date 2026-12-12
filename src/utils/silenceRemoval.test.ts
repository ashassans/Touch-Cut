import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyzeSilenceCutSummary,
  DEFAULT_SILENCE_OPTIONS,
  detectActiveSpeechSegmentsFromPcm,
  rippleRemoveSilenceAcrossAllTracks,
  shiftTimeAcrossRemovedIntervals,
  splitClipKeepActiveSegments,
} from './silenceRemoval';
import { createDefaultAdjustments, createDefaultTransform } from './timeline';
import type { TimelineClip } from '../types/editor';

test('DEFAULT_SILENCE_OPTIONS match requested voiceover defaults (-40 dB, 0.35s, 0.08s)', () => {
  assert.equal(DEFAULT_SILENCE_OPTIONS.thresholdDb, -40);
  assert.equal(DEFAULT_SILENCE_OPTIONS.minSilenceSec, 0.35);
  assert.equal(DEFAULT_SILENCE_OPTIONS.paddingSec, 0.08);
});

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

  const segs = detectActiveSpeechSegmentsFromPcm(samples, sampleRate, DEFAULT_SILENCE_OPTIONS);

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

test('analyzeSilenceCutSummary returns waveform normalized intervals and ripple-syncs all tracks including captions', () => {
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

  const captionClip: TimelineClip = {
    ...vo,
    id: 'sub-1',
    trackId: 't-text-1',
    trackType: 'text',
    name: 'Captions',
    mediaId: undefined,
    sourceDuration: 0,
    textStyle: {
      text: 'Opening phrase',
      fontFamily: 'Plus Jakarta Sans',
      fontSize: 34,
      color: '#fff',
      backgroundColor: 'rgba(0,0,0,0.7)',
      strokeColor: '#000000',
      strokeWidth: 2,
      isSubtitle: true,
      align: 'center',
      animation: 'fade',
      subtitleCues: [
        { id: 'c1', startTime: 0, endTime: 1.4, text: 'Opening phrase' },
        { id: 'c2', startTime: 3.1, endTime: 4.8, text: 'Second phrase' },
      ],
    },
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
  assert.equal(summary.removedClipNormSegments.length, 1);
  assert.equal(summary.removedClipNormSegments[0].startNorm, 0.3);
  assert.equal(summary.removedClipNormSegments[0].endNorm, 0.6);

  let seq = 0;
  const res = rippleRemoveSilenceAcrossAllTracks(
    [video, vo, bgm, captionClip],
    'vo-main',
    active,
    true,
    (p) => `${p}-${++seq}`
  );

  assert.equal(res.removedIntervals.length, 1);
  const voOut = res.clips.filter((c) => c.name === 'VO');
  const vidOut = res.clips.filter((c) => c.name === 'A-Roll');
  const bgmOut = res.clips.filter((c) => c.name === 'BGM');
  const capOut = res.clips.filter((c) => c.trackType === 'text');

  assert.equal(voOut.length, 2);
  assert.equal(vidOut.length, 2);
  assert.equal(bgmOut.length, 2);
  assert.equal(capOut.length, 2);

  // All second segments must start together at 1.5s and caption cue stays aligned
  assert.equal(voOut[1].startTime, 1.5);
  assert.equal(vidOut[1].startTime, 1.5);
  assert.equal(bgmOut[1].startTime, 1.5);
  assert.equal(capOut[1].startTime, 1.5);
  assert.equal(vidOut[1].trimStart, 3.0);

  // Marker at 4.0s shifts back by 1.5s -> 2.5s
  assert.equal(shiftTimeAcrossRemovedIntervals(4.0, res.removedIntervals), 2.5);
});

