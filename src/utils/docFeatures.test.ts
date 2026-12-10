import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  ClipAnnotation,
  DocChartConfig,
  DocNewspaperConfig,
  DocSplitCompareConfig,
  TimelineClip,
} from '../types/editor';
import { base64ToAudioBlob } from '../services/ttsClient';
import {
  applyJCutLCut,
  computeLoudnessMatchVolume,
  evaluateAnnotationAtTime,
  evaluateDocChartState,
  evaluateKenBurnsDelta,
  evaluateNewspaperAnimation,
  evaluateSplitComparePosition,
  formatDocChartNumber,
  measureSamplesRmsDb,
  upsertAnnotationKeyframe,
} from './docFeatures';
import {
  createDefaultAdjustments,
  createDefaultTracks,
  createDefaultTransform,
} from './timeline';

function makeVideoClip(overrides: Partial<TimelineClip> = {}): TimelineClip {
  return {
    id: 'vid-1',
    trackId: 'track-main-1',
    trackType: 'main',
    mediaId: 'media-1',
    name: 'Interview A',
    startTime: 4,
    duration: 5,
    trimStart: 2,
    sourceDuration: 12,
    speed: 1,
    volume: 0.9,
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

test('evaluateKenBurnsDelta smoothly interpolates zoom and pan', () => {
  const none = evaluateKenBurnsDelta('none', 1, 2, 5);
  assert.deepEqual(none, { scaleMul: 1, offsetX: 0, offsetY: 0 });

  const startZoom = evaluateKenBurnsDelta('zoom-in', 1, 0, 5);
  const endZoom = evaluateKenBurnsDelta('zoom-in', 1, 5, 5);
  assert.equal(startZoom.scaleMul, 1);
  assert.ok(endZoom.scaleMul > 1.15);

  const panStart = evaluateKenBurnsDelta('pan-left', 1, 0, 4);
  const panEnd = evaluateKenBurnsDelta('pan-left', 1, 4, 4);
  assert.ok(panStart.offsetX > 0 && panEnd.offsetX < 0);
});

test('evaluateAnnotationAtTime & upsertAnnotationKeyframe interpolate tracking boxes', () => {
  let ann: ClipAnnotation = {
    id: 'a1',
    kind: 'blur',
    label: 'Face Blur',
    x: 0.2,
    y: 0.3,
    w: 0.15,
    h: 0.15,
  };
  assert.deepEqual(evaluateAnnotationAtTime(ann, 1), { x: 0.2, y: 0.3, w: 0.15, h: 0.15 });

  ann = upsertAnnotationKeyframe(ann, 0, { x: 0.2, y: 0.4, w: 0.1, h: 0.1 });
  ann = upsertAnnotationKeyframe(ann, 2, { x: 0.6, y: 0.4, w: 0.2, h: 0.2 });

  const mid = evaluateAnnotationAtTime(ann, 1);
  assert.ok(Math.abs(mid.x - 0.4) < 0.001);
  assert.ok(Math.abs(mid.w - 0.15) < 0.001);

  // Updating near an existing keyframe replaces it instead of duplicating
  ann = upsertAnnotationKeyframe(ann, 2.02, { x: 0.7, y: 0.5, w: 0.2, h: 0.2 });
  assert.equal(ann.keyframes?.length, 2);
});

test('measureSamplesRmsDb & computeLoudnessMatchVolume normalize speech toward -16 LUFS', () => {
  const silent = new Float32Array(1000);
  assert.equal(measureSamplesRmsDb(silent), -60);
  assert.equal(computeLoudnessMatchVolume(-60, -16), 1);

  // Quiet speech around -26 dBFS should boost gain (clamped up to 2.0x)
  const quiet = new Float32Array(2048);
  for (let i = 0; i < quiet.length; i++) {
    quiet[i] = 0.07 * Math.sin(i * 0.1);
  }
  const db = measureSamplesRmsDb(quiet);
  assert.ok(db < -20 && db > -32);
  const gain = computeLoudnessMatchVolume(db, -16);
  assert.ok(gain > 1.5 && gain <= 2);
});

test('applyJCutLCut detaches lip-synced audio and applies lead & trail offsets', () => {
  const tracks = createDefaultTracks();
  const vClip = makeVideoClip();
  const res = applyJCutLCut({
    clips: [vClip],
    tracks,
    videoClipId: vClip.id,
    audioLeadSec: 1.5,
    audioTrailSec: 1.0,
    idFactory: (p) => `${p}-test`,
  });

  assert.ok(res.audioClipId);
  const updatedVideo = res.clips.find((c) => c.id === vClip.id)!;
  const audioClip = res.clips.find((c) => c.id === res.audioClipId)!;

  assert.equal(updatedVideo.muted, true);
  assert.ok(updatedVideo.groupId);
  assert.equal(audioClip.groupId, updatedVideo.groupId);
  assert.equal(audioClip.startTime, 2.5); // 4 - 1.5
  assert.equal(audioClip.trimStart, 0.5); // 2 - 1.5
  assert.equal(audioClip.duration, 7.5); // 5 + 1.5 + 1.0
});

test('evaluateDocChartState & formatDocChartNumber animate counter and staggered bars', () => {
  assert.equal(formatDocChartNumber(74.82, 1, '+', '%'), '+74.8%');

  const cfg: DocChartConfig = {
    mode: 'bar-chart',
    theme: 'dark-glass',
    title: 'Growth',
    subtitle: 'Index',
    value: 100,
    startValue: 0,
    prefix: '+',
    suffix: '%',
    decimals: 0,
    accentColor: '#3B82F6',
    items: [
      { label: '2000', value: 25 },
      { label: '2010', value: 60 },
      { label: '2026', value: 100 },
    ],
  };

  const snap = evaluateDocChartState(cfg, 0, 5, true);
  assert.equal(snap.displayValue, 100);
  assert.equal(snap.formattedValue, '+100%');
  assert.deepEqual(snap.itemProgresses, [1, 1, 1]);

  const mid = evaluateDocChartState(cfg, 1.0, 5, false);
  assert.ok(mid.displayValue > 0 && mid.displayValue < 100);
  assert.ok(mid.itemProgresses[0] >= mid.itemProgresses[2]);
});

test('evaluateNewspaperAnimation computes zoom and delayed highlight sweep', () => {
  const cfg: DocNewspaperConfig = {
    publication: 'Chronicle',
    date: '1971',
    headline: 'Historic Headline',
    highlightQuote: 'Key archival quote',
    bodySnippet: 'Details',
    sourceTag: 'Archive',
    paperStyle: 'aged-newsprint',
    highlightColor: '#FACC15',
    zoomIntensity: 1.24,
    tiltDeg: -1,
  };

  const atStart = evaluateNewspaperAnimation(cfg, 0.1, 5, false);
  assert.equal(atStart.highlightProgress, 0);
  assert.ok(atStart.zoomScale >= 1 && atStart.zoomScale < 1.24);

  const atMid = evaluateNewspaperAnimation(cfg, 2.5, 5, false);
  assert.equal(atMid.highlightProgress, 1);
  assert.ok(atMid.zoomScale > 1.1);
});

test('evaluateSplitComparePosition supports static and animated wipe reveals', () => {
  const staticCfg: DocSplitCompareConfig = {
    layout: 'horizontal-split',
    compareMode: 'two-clips',
    splitPosition: 0.65,
    animateWipe: false,
    leftLabel: '1971',
    rightLabel: '2026',
    dividerColor: '#FFFFFF',
    dividerWidth: 3,
  };
  assert.equal(evaluateSplitComparePosition(staticCfg, 0.4, 6, false), 0.65);

  const animCfg: DocSplitCompareConfig = {
    ...staticCfg,
    layout: 'vertical-wipe',
    animateWipe: true,
    splitPosition: 0.8,
  };
  const startPos = evaluateSplitComparePosition(animCfg, 0.05, 6, false);
  const endPos = evaluateSplitComparePosition(animCfg, 5, 6, false);
  assert.ok(startPos < 0.3);
  assert.equal(Number(endPos.toFixed(2)), 0.8);
});

test('base64ToAudioBlob decodes WAV base64 payload accurately', async () => {
  const raw = btoa('RIFFtestWAVE');
  const blob = base64ToAudioBlob(raw, 'audio/wav');
  assert.equal(blob.type, 'audio/wav');
  assert.equal(await blob.text(), 'RIFFtestWAVE');
});

