import assert from 'node:assert/strict';
import test from 'node:test';
import { applyChromaKeyToPixels, parseHexRgb } from './chromaKey';

test('parseHexRgb handles 6-char and 3-char hex colors', () => {
  assert.deepEqual(parseHexRgb('#00FF00'), [0, 255, 0]);
  assert.deepEqual(parseHexRgb('#0f8'), [0, 255, 136]);
});

test('applyChromaKeyToPixels keys pure green and preserves skin/foreground pixels', () => {
  // Pixel 0: bright green screen; Pixel 1: warm foreground subject
  const pixels = new Uint8ClampedArray([
    10, 240, 20, 255,
    225, 165, 140, 255,
  ]);
  applyChromaKeyToPixels(pixels, {
    enabled: true,
    color: '#00FF00',
    similarity: 40,
    smoothness: 15,
    spillSuppression: 50,
  });

  assert.equal(pixels[3], 0, 'Green screen pixel should become transparent');
  assert.equal(pixels[7], 255, 'Foreground skin pixel should remain opaque');
});

test('applyChromaKeyToPixels suppresses green spill on edge pixels', () => {
  const pixels = new Uint8ClampedArray([80, 175, 80, 255]);
  applyChromaKeyToPixels(pixels, {
    enabled: true,
    color: '#00FF00',
    similarity: 25,
    smoothness: 30,
    spillSuppression: 80,
  });
  assert.ok(pixels[1] < 175, 'Green channel spill should be reduced');
});
