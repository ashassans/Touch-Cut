import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateBoxSafeZoneOverlap } from './canvasGuides';
import { computeTextClipsSafeZoneWarnings } from './compositor';
import { createDefaultAdjustments, createDefaultTracks, createDefaultTransform } from './timeline';
import type { TimelineClip } from '../types/editor';

test('evaluateBoxSafeZoneOverlap flags text sitting mostly inside shaded UI zones and passes centered safe text', () => {
  // Centered text in middle safe rectangle -> 0 overlap
  const safeRes = evaluateBoxSafeZoneOverlap(
    { centerXNorm: 0.45, centerYNorm: 0.5, widthNorm: 0.5, heightNorm: 0.14 },
    'tiktok'
  );
  assert.equal(safeRes.overlapFraction, 0);
  assert.equal(safeRes.isMostlyBlocked, false);
  assert.deepEqual(safeRes.zones, []);

  // Lower caption text sitting inside bottom 22% shaded TikTok area -> mostly blocked
  const bottomRes = evaluateBoxSafeZoneOverlap(
    { centerXNorm: 0.5, centerYNorm: 0.88, widthNorm: 0.6, heightNorm: 0.12 },
    'tiktok'
  );
  assert.ok(bottomRes.overlapFraction >= 0.9);
  assert.equal(bottomRes.isMostlyBlocked, true);
  assert.ok(bottomRes.zones.includes('bottom captions'));

  // Top header text inside YouTube Shorts top bar -> mostly blocked
  const topRes = evaluateBoxSafeZoneOverlap(
    { centerXNorm: 0.5, centerYNorm: 0.05, widthNorm: 0.6, heightNorm: 0.08 },
    'youtube-shorts'
  );
  assert.ok(topRes.overlapFraction >= 0.9);
  assert.equal(topRes.isMostlyBlocked, true);
  assert.ok(topRes.zones.includes('top bar'));

  // Right-edge CTA sitting inside Facebook Reels like/comment/share buttons rail
  const rightRes = evaluateBoxSafeZoneOverlap(
    { centerXNorm: 0.92, centerYNorm: 0.62, widthNorm: 0.12, heightNorm: 0.18 },
    'facebook-reels'
  );
  assert.ok(rightRes.overlapFraction >= 0.8);
  assert.equal(rightRes.isMostlyBlocked, true);
  assert.ok(rightRes.zones.includes('right buttons'));
});

test('computeTextClipsSafeZoneWarnings detects blocked active text clips across platform overlays', () => {
  const tracks = createDefaultTracks();
  const textTrack = tracks.find((t) => t.type === 'text')!;

  const blockedBottomCaption: TimelineClip = {
    id: 'txt-blocked',
    trackId: textTrack.id,
    trackType: 'text',
    name: 'Bottom Caption',
    startTime: 0,
    duration: 5,
    trimStart: 0,
    sourceDuration: 0,
    speed: 1,
    volume: 1,
    muted: false,
    fadeIn: 0,
    fadeOut: 0,
    transitionIn: 'none',
    transitionDuration: 0,
    filter: 'none',
    adjustments: createDefaultAdjustments(),
    transform: { ...createDefaultTransform(), x: 0, y: 0.36 },
    textStyle: {
      text: 'Caption under UI buttons',
      fontFamily: 'Plus Jakarta Sans',
      fontSize: 40,
      color: '#FFFFFF',
      backgroundColor: 'transparent',
      strokeColor: '#000000',
      strokeWidth: 2,
      align: 'center',
      animation: 'none',
    },
  };

  const centerTitle: TimelineClip = {
    ...blockedBottomCaption,
    id: 'txt-safe',
    name: 'Safe Center Title',
    transform: { ...createDefaultTransform(), x: -0.05, y: 0 },
    textStyle: {
      text: 'Centered Headline',
      fontFamily: 'Plus Jakarta Sans',
      fontSize: 40,
      color: '#FFFFFF',
      backgroundColor: 'transparent',
      strokeColor: '#000000',
      strokeWidth: 2,
      align: 'center',
      animation: 'none',
    },
  };

  assert.equal(
    computeTextClipsSafeZoneWarnings([blockedBottomCaption, centerTitle], tracks, 1.0, 720, 1280, 'off').length,
    0
  );

  const warnings = computeTextClipsSafeZoneWarnings(
    [blockedBottomCaption, centerTitle],
    tracks,
    1.0,
    720,
    1280,
    'facebook-reels'
  );

  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].clipId, 'txt-blocked');
  assert.ok(warnings[0].zones.includes('bottom captions'));
});
