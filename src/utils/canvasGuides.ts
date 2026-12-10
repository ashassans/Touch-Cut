export interface PreviewGuideSettings {
  grid: boolean;
  centerGuide: boolean;
  safeArea: boolean;
  ruler: boolean;
  snapToCenter: boolean;
}

export interface SnapResult {
  x: number;
  y: number;
  snappedX: boolean;
  snappedY: boolean;
}

export function createDefaultPreviewGuides(): PreviewGuideSettings {
  return {
    grid: false,
    centerGuide: false,
    safeArea: false,
    ruler: false,
    snapToCenter: true,
  };
}

/**
 * Magnetically snaps normalized (-0.48..0.48) canvas position to horizontal/vertical center (0)
 * when within `threshold` normalized canvas units.
 */
export function snapCanvasPosition(
  rawX: number,
  rawY: number,
  snapEnabled: boolean,
  threshold = 0.025
): SnapResult {
  const clampedX = Math.max(-0.48, Math.min(0.48, rawX));
  const clampedY = Math.max(-0.48, Math.min(0.48, rawY));

  if (!snapEnabled) {
    return {
      x: Number(clampedX.toFixed(3)),
      y: Number(clampedY.toFixed(3)),
      snappedX: false,
      snappedY: false,
    };
  }

  const snappedX = Math.abs(clampedX) <= threshold;
  const snappedY = Math.abs(clampedY) <= threshold;

  return {
    x: snappedX ? 0 : Number(clampedX.toFixed(3)),
    y: snappedY ? 0 : Number(clampedY.toFixed(3)),
    snappedX,
    snappedY,
  };
}

/**
 * Computes pixel pivot offsets for anchor point transforms.
 * anchorX/anchorY are normalized (-0.5..0.5), where 0,0 is layer center.
 */
export function computeAnchoredPivot(
  layerWidth: number,
  layerHeight: number,
  anchorX = 0,
  anchorY = 0
): { pivotX: number; pivotY: number } {
  const ax = Math.max(-0.5, Math.min(0.5, anchorX));
  const ay = Math.max(-0.5, Math.min(0.5, anchorY));
  return {
    pivotX: ax * layerWidth,
    pivotY: ay * layerHeight,
  };
}
