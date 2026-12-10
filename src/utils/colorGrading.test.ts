import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyAdvancedGradingToPixels,
  BUILTIN_LUTS,
  buildChannelLut256,
  parseCubeLut,
} from './colorGrading';
import { createDefaultAdjustments } from './timeline';

test('parseCubeLut parses standard 3D .cube file correctly', () => {
  const sampleCube = [
    '# Sample test cube',
    'TITLE "Warm Cinema"',
    'LUT_3D_SIZE 2',
    '0.0 0.0 0.0',
    '1.0 0.1 0.1',
    '0.0 1.0 0.0',
    '1.0 1.0 0.2',
    '0.0 0.0 1.0',
    '1.0 0.0 1.0',
    '0.0 1.0 1.0',
    '1.0 0.95 0.9',
  ].join('\n');

  const lut = parseCubeLut(sampleCube);
  assert.equal(lut.name, 'Warm Cinema');
  assert.equal(lut.size, 2);
  assert.equal(lut.table.length, 24);
  assert.equal(lut.table[lut.table.length - 1], 0.9);
});

test('buildChannelLut256 shifts midtones and shadows predictably', () => {
  const neutral = buildChannelLut256(
    { shadows: 0, midtones: 0, highlights: 0 },
    { shadows: 0, midtones: 0, highlights: 0 },
    0,
    0,
    0
  );
  const lifted = buildChannelLut256(
    { shadows: 20, midtones: 25, highlights: 0 },
    { shadows: 0, midtones: 0, highlights: 0 },
    0.5,
    0,
    0
  );
  assert.ok(lifted[30] > neutral[30]);
  assert.ok(lifted[128] > neutral[128]);
});

test('applyAdvancedGradingToPixels applies LUT and color wheel adjustments cleanly', () => {
  const adj = createDefaultAdjustments();
  adj.lut = BUILTIN_LUTS[0];
  adj.colorWheels!.highlights.r = 0.6;

  const px = new Uint8ClampedArray([180, 120, 80, 255]);
  applyAdvancedGradingToPixels(px, adj);
  assert.notEqual(px[0], 180);
  assert.equal(px[3], 255);
});
