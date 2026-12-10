import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAnchoredPivot, snapCanvasPosition } from './canvasGuides';

test('snapCanvasPosition magnetically snaps to center within threshold and releases outside', () => {
  const nearCenter = snapCanvasPosition(0.018, -0.015, true, 0.025);
  assert.equal(nearCenter.x, 0);
  assert.equal(nearCenter.y, 0);
  assert.equal(nearCenter.snappedX, true);
  assert.equal(nearCenter.snappedY, true);

  const onlyX = snapCanvasPosition(0.01, 0.22, true, 0.025);
  assert.equal(onlyX.x, 0);
  assert.equal(onlyX.y, 0.22);
  assert.equal(onlyX.snappedX, true);
  assert.equal(onlyX.snappedY, false);

  const disabled = snapCanvasPosition(0.01, -0.01, false, 0.025);
  assert.equal(disabled.x, 0.01);
  assert.equal(disabled.y, -0.01);
  assert.equal(disabled.snappedX, false);
});

test('computeAnchoredPivot converts normalized anchor (-0.5..0.5) to pixel offsets', () => {
  assert.deepEqual(computeAnchoredPivot(1000, 600, 0, 0), { pivotX: 0, pivotY: 0 });
  assert.deepEqual(computeAnchoredPivot(1000, 600, -0.5, 0.5), { pivotX: -500, pivotY: 300 });
  // Clamps out-of-range anchor values safely
  assert.deepEqual(computeAnchoredPivot(200, 100, 2, -2), { pivotX: 100, pivotY: -50 });
});
