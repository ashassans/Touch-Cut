export type PlatformSafeZone = 'off' | 'facebook-reels' | 'youtube-shorts' | 'tiktok';

export interface PreviewGuideSettings {
  grid: boolean;
  centerGuide: boolean;
  safeArea: boolean;
  platformSafeZone: PlatformSafeZone;
  ruler: boolean;
  snapToCenter: boolean;
}

export interface PlatformSafeZoneSpec {
  id: Exclude<PlatformSafeZone, 'off'>;
  label: string;
  accentColor: string;
  topBlockedPct: number;
  bottomBlockedPct: number;
  rightRailWidthPct: number;
  rightRailTopPct: number;
  rightRailBottomPct: number;
  leftSafePct: number;
  buttons: string[];
  bottomCaptionHint: string;
}

export const PLATFORM_SAFE_ZONES: Record<Exclude<PlatformSafeZone, 'off'>, PlatformSafeZoneSpec> = {
  'facebook-reels': {
    id: 'facebook-reels',
    label: 'Facebook Reels',
    accentColor: '#3B82F6',
    topBlockedPct: 11,
    bottomBlockedPct: 24,
    rightRailWidthPct: 15,
    rightRailTopPct: 48,
    rightRailBottomPct: 81,
    leftSafePct: 4,
    buttons: ['Like', 'Comment', 'Share', 'More'],
    bottomCaptionHint: 'Profile · Caption & Audio Bar',
  },
  'youtube-shorts': {
    id: 'youtube-shorts',
    label: 'YouTube Shorts',
    accentColor: '#EF4444',
    topBlockedPct: 10,
    bottomBlockedPct: 20,
    rightRailWidthPct: 14,
    rightRailTopPct: 44,
    rightRailBottomPct: 83,
    leftSafePct: 4,
    buttons: ['Like', 'Dislike', 'Comment', 'Share', 'Remix'],
    bottomCaptionHint: '@Channel · Subscribe · Title',
  },
  tiktok: {
    id: 'tiktok',
    label: 'TikTok',
    accentColor: '#00E5D1',
    topBlockedPct: 11,
    bottomBlockedPct: 22,
    rightRailWidthPct: 16,
    rightRailTopPct: 41,
    rightRailBottomPct: 80,
    leftSafePct: 4,
    buttons: ['Avatar', 'Heart', 'Comment', 'Save', 'Share'],
    bottomCaptionHint: '@creator · Caption · Original Sound',
  },
};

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
    platformSafeZone: 'off',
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

export type SafeZoneUiAreaName = 'top bar' | 'right buttons' | 'bottom captions';

export interface NormalizedBlockedRect {
  zone: SafeZoneUiAreaName;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface TextBoundsNorm {
  centerXNorm: number;
  centerYNorm: number;
  widthNorm: number;
  heightNorm: number;
}

export interface SafeZoneWarningItem {
  clipId: string;
  clipName: string;
  overlapFraction: number;
  zones: SafeZoneUiAreaName[];
}

export function getPlatformBlockedRects(
  platformSafeZone: PlatformSafeZone
): NormalizedBlockedRect[] {
  if (platformSafeZone === 'off') return [];
  const spec = PLATFORM_SAFE_ZONES[platformSafeZone];
  return [
    {
      zone: 'top bar',
      left: 0,
      top: 0,
      right: 1,
      bottom: spec.topBlockedPct / 100,
    },
    {
      zone: 'right buttons',
      left: Math.max(0, 1 - (spec.rightRailWidthPct + 2) / 100),
      top: spec.rightRailTopPct / 100,
      right: 1,
      bottom: spec.rightRailBottomPct / 100,
    },
    {
      zone: 'bottom captions',
      left: 0,
      top: Math.max(0, 1 - spec.bottomBlockedPct / 100),
      right: 1,
      bottom: 1,
    },
  ];
}

/**
 * Evaluates what fraction of a normalized canvas bounding box overlaps the shaded
 * platform UI zones (exact 2D cell union so overlapping corners never double-count).
 */
export function evaluateBoxSafeZoneOverlap(
  box: TextBoundsNorm,
  platformSafeZone: PlatformSafeZone
): {
  overlapFraction: number;
  isMostlyBlocked: boolean;
  zones: SafeZoneUiAreaName[];
} {
  const rects = getPlatformBlockedRects(platformSafeZone);
  if (rects.length === 0) {
    return { overlapFraction: 0, isMostlyBlocked: false, zones: [] };
  }

  const tx0 = Math.max(0, Math.min(1, box.centerXNorm - box.widthNorm / 2));
  const tx1 = Math.max(0, Math.min(1, box.centerXNorm + box.widthNorm / 2));
  const ty0 = Math.max(0, Math.min(1, box.centerYNorm - box.heightNorm / 2));
  const ty1 = Math.max(0, Math.min(1, box.centerYNorm + box.heightNorm / 2));

  const boxArea = (tx1 - tx0) * (ty1 - ty0);
  if (boxArea <= 0.00001) {
    return { overlapFraction: 0, isMostlyBlocked: false, zones: [] };
  }

  const xs = Array.from(
    new Set([
      tx0,
      tx1,
      ...rects.flatMap((r) => [
        Math.max(tx0, Math.min(tx1, r.left)),
        Math.max(tx0, Math.min(tx1, r.right)),
      ]),
    ])
  ).sort((a, b) => a - b);

  const ys = Array.from(
    new Set([
      ty0,
      ty1,
      ...rects.flatMap((r) => [
        Math.max(ty0, Math.min(ty1, r.top)),
        Math.max(ty0, Math.min(ty1, r.bottom)),
      ]),
    ])
  ).sort((a, b) => a - b);

  let coveredArea = 0;
  const hitZones = new Set<SafeZoneUiAreaName>();

  for (let i = 0; i < xs.length - 1; i++) {
    const x0 = xs[i];
    const x1 = xs[i + 1];
    if (x1 - x0 <= 1e-6) continue;
    const mx = (x0 + x1) / 2;

    for (let j = 0; j < ys.length - 1; j++) {
      const y0 = ys[j];
      const y1 = ys[j + 1];
      if (y1 - y0 <= 1e-6) continue;
      const my = (y0 + y1) / 2;

      let cellBlocked = false;
      for (const r of rects) {
        if (mx >= r.left && mx <= r.right && my >= r.top && my <= r.bottom) {
          cellBlocked = true;
          hitZones.add(r.zone);
        }
      }
      if (cellBlocked) {
        coveredArea += (x1 - x0) * (y1 - y0);
      }
    }
  }

  const overlapFraction = Math.min(1, Math.max(0, Number((coveredArea / boxArea).toFixed(3))));
  return {
    overlapFraction,
    isMostlyBlocked: overlapFraction >= 0.5,
    zones: Array.from(hitZones),
  };
}

