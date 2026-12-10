import type {
  SpeedRampConfig,
  SpeedRampPoint,
  SpeedRampPresetId,
  TimelineClip,
} from '../types/editor';

export interface SpeedRampPresetMeta {
  id: Exclude<SpeedRampPresetId, 'custom'>;
  label: string;
  desc: string;
  points: SpeedRampPoint[];
}

export const SPEED_RAMP_PRESETS: SpeedRampPresetMeta[] = [
  {
    id: 'none',
    label: 'Normal',
    desc: 'Constant speed',
    points: [
      { tNorm: 0, speed: 1 },
      { tNorm: 0.5, speed: 1 },
      { tNorm: 1, speed: 1 },
    ],
  },
  {
    id: 'montage',
    label: 'Montage',
    desc: 'Slow start, fast beat drop',
    points: [
      { tNorm: 0, speed: 0.55 },
      { tNorm: 0.25, speed: 0.65 },
      { tNorm: 0.5, speed: 2.2 },
      { tNorm: 0.75, speed: 1.6 },
      { tNorm: 1, speed: 0.7 },
    ],
  },
  {
    id: 'hero',
    label: 'Hero Time',
    desc: 'Fast rush into dramatic slow-mo',
    points: [
      { tNorm: 0, speed: 2.4 },
      { tNorm: 0.25, speed: 1.8 },
      { tNorm: 0.5, speed: 0.45 },
      { tNorm: 0.75, speed: 1.75 },
      { tNorm: 1, speed: 2.2 },
    ],
  },
  {
    id: 'bullet',
    label: 'Bullet Time',
    desc: 'Deep center slow-motion dip',
    points: [
      { tNorm: 0, speed: 2.8 },
      { tNorm: 0.3, speed: 0.5 },
      { tNorm: 0.5, speed: 0.35 },
      { tNorm: 0.7, speed: 0.5 },
      { tNorm: 1, speed: 2.8 },
    ],
  },
  {
    id: 'jump-cut',
    label: 'Jump Cut',
    desc: 'Rhythmic fast-slow pulses',
    points: [
      { tNorm: 0, speed: 0.8 },
      { tNorm: 0.25, speed: 2.6 },
      { tNorm: 0.5, speed: 0.6 },
      { tNorm: 0.75, speed: 2.6 },
      { tNorm: 1, speed: 0.8 },
    ],
  },
  {
    id: 'flash-in',
    label: 'Flash In',
    desc: 'Rapid entry settling to 1x',
    points: [
      { tNorm: 0, speed: 3.2 },
      { tNorm: 0.28, speed: 1.4 },
      { tNorm: 0.55, speed: 1.0 },
      { tNorm: 1, speed: 1.0 },
    ],
  },
  {
    id: 'flash-out',
    label: 'Flash Out',
    desc: '1x into rapid exit burst',
    points: [
      { tNorm: 0, speed: 1.0 },
      { tNorm: 0.45, speed: 1.0 },
      { tNorm: 0.75, speed: 1.5 },
      { tNorm: 1, speed: 3.2 },
    ],
  },
];

export function createSpeedRampFromPreset(preset: SpeedRampPresetId): SpeedRampConfig {
  const found = SPEED_RAMP_PRESETS.find((p) => p.id === preset) || SPEED_RAMP_PRESETS[0];
  return {
    preset,
    points: found.points.map((pt) => ({ ...pt })),
  };
}

export function clampSpeed(speed: number): number {
  if (!Number.isFinite(speed)) return 1;
  return Math.max(0.25, Math.min(4, speed));
}

export function normalizeRampPoints(points: SpeedRampPoint[]): SpeedRampPoint[] {
  if (!points || points.length === 0) {
    return [
      { tNorm: 0, speed: 1 },
      { tNorm: 1, speed: 1 },
    ];
  }
  return [...points]
    .map((p) => ({
      tNorm: Math.max(0, Math.min(1, p.tNorm)),
      speed: clampSpeed(p.speed),
    }))
    .sort((a, b) => a.tNorm - b.tNorm);
}

/**
 * Smooth cosine-interpolated speed evaluation at normalized timeline position `tNorm` (0..1).
 */
export function evaluateSpeedRampAtNorm(ramp: SpeedRampConfig | undefined, tNorm: number): number {
  if (!ramp || ramp.preset === 'none' || ramp.points.length === 0) {
    return 1;
  }
  const pts = normalizeRampPoints(ramp.points);
  const t = Math.max(0, Math.min(1, tNorm));
  if (t <= pts[0].tNorm) return pts[0].speed;
  if (t >= pts[pts.length - 1].tNorm) return pts[pts.length - 1].speed;

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (t >= a.tNorm && t <= b.tNorm) {
      const span = b.tNorm - a.tNorm;
      if (span <= 1e-6) return b.speed;
      const u = (t - a.tNorm) / span;
      // Smooth cosine easing between control points
      const eased = 0.5 - 0.5 * Math.cos(Math.PI * u);
      return a.speed + (b.speed - a.speed) * eased;
    }
  }
  return pts[pts.length - 1].speed;
}

export function evaluateClipSpeedAtTime(clip: TimelineClip, clipLocalTime: number): number {
  if (!clip.speedRamp || clip.speedRamp.preset === 'none') {
    return clampSpeed(clip.speed || 1);
  }
  const dur = Math.max(0.05, clip.duration || 1);
  const tNorm = Math.max(0, Math.min(1, clipLocalTime / dur));
  return evaluateSpeedRampAtNorm(clip.speedRamp, tNorm);
}

function integrateForwardOffset(clip: TimelineClip, elapsedSec: number): number {
  const elapsed = Math.max(0, elapsedSec);
  if (!clip.speedRamp || clip.speedRamp.preset === 'none' || clip.speedRamp.points.length < 2) {
    const speed = clampSpeed(clip.speed || 1);
    return elapsed * speed;
  }

  const dur = Math.max(0.05, clip.duration || 1);
  const clampedElapsed = Math.min(dur, elapsed);
  const steps = 28;
  const dt = clampedElapsed / steps;
  let accumulated = 0;

  if (dt > 0) {
    for (let i = 0; i < steps; i++) {
      const t0 = (i * dt) / dur;
      const tMid = ((i + 0.5) * dt) / dur;
      const t1 = ((i + 1) * dt) / dur;
      const s0 = evaluateSpeedRampAtNorm(clip.speedRamp, t0);
      const sMid = evaluateSpeedRampAtNorm(clip.speedRamp, tMid);
      const s1 = evaluateSpeedRampAtNorm(clip.speedRamp, t1);
      // Simpson's rule over each sub-interval
      accumulated += ((s0 + 4 * sMid + s1) / 6) * dt;
    }
  }

  return accumulated;
}

/**
 * Computes exact source media timestamp for a clip at `timelineTime`,
 * integrating variable speed curves when a SpeedRamp is active and handling reverse playback.
 */
export function integrateSpeedRampSourceTime(clip: TimelineClip, timelineTime: number): number {
  const elapsed = Math.max(0, timelineTime - clip.startTime);
  const forwardOffset = integrateForwardOffset(clip, elapsed);

  if (clip.reverse) {
    const dur = Math.max(0.05, clip.duration || 1);
    const totalOffset = integrateForwardOffset(clip, dur);
    const maxOffset =
      clip.sourceDuration > 0
        ? Math.min(totalOffset, Math.max(0, clip.sourceDuration - clip.trimStart))
        : totalOffset;
    const reversedOffset = Math.max(0, maxOffset - forwardOffset);
    const rawReverse = clip.trimStart + reversedOffset;
    return clip.sourceDuration > 0 ? Math.min(clip.sourceDuration, rawReverse) : rawReverse;
  }

  const rawSource = clip.trimStart + forwardOffset;
  if (clip.sourceDuration > 0) {
    return Math.min(clip.sourceDuration, rawSource);
  }
  return rawSource;
}
