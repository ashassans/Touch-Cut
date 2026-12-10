import assert from 'node:assert/strict';
import test from 'node:test';
import type { ClipAnnotation, TimelineClip } from '../types/editor';
import {
  applyJCutLCut,
  computeLoudnessMatchVolume,
  evaluateAnnotationAtTime,
  evaluateKenBurnsDelta,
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
