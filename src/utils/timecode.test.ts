import test from 'node:test';
import assert from 'node:assert/strict';
import { formatTimecode, generateRulerTicks, getCanvasDimensions } from './timecode';

test('formatTimecode renders MM:SS.d and MM:SS accurately', () => {
  assert.equal(formatTimecode(0), '00:00.0');
  assert.equal(formatTimecode(65.47), '01:05.4');
  assert.equal(formatTimecode(65.47, false), '01:05');
  assert.equal(formatTimecode(-4), '00:00.0');
});

test('generateRulerTicks creates major and minor ticks covering duration', () => {
  const ticks = generateRulerTicks(10, 60);
  assert.ok(ticks.length > 10);
  assert.equal(ticks[0].time, 0);
  assert.equal(ticks[0].major, true);
  assert.equal(ticks[0].label, '00:00');
  assert.ok(ticks[ticks.length - 1].time >= 14);
});

test('getCanvasDimensions returns exact dimensions for standard ratios', () => {
  assert.deepEqual(getCanvasDimensions('9:16'), { width: 720, height: 1280 });
  assert.deepEqual(getCanvasDimensions('16:9'), { width: 1280, height: 720 });
  assert.deepEqual(getCanvasDimensions('1:1'), { width: 1080, height: 1080 });
});
