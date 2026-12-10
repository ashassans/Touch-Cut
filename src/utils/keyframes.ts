import type {
  ClipKeyframes,
  ClipTransform,
  KeyframeEasing,
  KeyframePoint,
  KeyframeProperty,
  TimelineClip,
} from '../types/editor';

export function applyEasing(t: number, easing: KeyframeEasing): number {
  const x = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'ease-in':
      return x * x * x;
    case 'ease-out':
      return 1 - Math.pow(1 - x, 3);
    case 'ease-in-out':
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    case 'spring': {
      if (x === 0 || x === 1) return x;
      const c4 = (2 * Math.PI) / 3;
      return Math.pow(2, -9 * x) * Math.sin((x * 10 - 0.75) * c4) + 1;
    }
    default:
      return x;
  }
}

export function evaluateKeyframeProperty(
  keyframes: ClipKeyframes | undefined,
  prop: KeyframeProperty,
  localTime: number,
  fallbackValue: number
): number {
  const points = keyframes?.[prop];
  if (!points || points.length === 0) return fallbackValue;

  const sorted = [...points].sort((a, b) => a.time - b.time);
  if (localTime <= sorted[0].time) return sorted[0].value;
  if (localTime >= sorted[sorted.length - 1].time) return sorted[sorted.length - 1].value;

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (localTime >= a.time && localTime <= b.time) {
      const span = b.time - a.time;
      if (span <= 0.0001) return b.value;
      const progress = (localTime - a.time) / span;
      const eased = applyEasing(progress, a.easing || 'ease-in-out');
      return a.value + (b.value - a.value) * eased;
    }
  }

  return fallbackValue;
}

export function evaluateClipTransformAtTime(clip: TimelineClip, localTime: number): ClipTransform {
  const kf = clip.keyframes;
  if (!kf) return clip.transform;
  return {
    ...clip.transform,
    x: evaluateKeyframeProperty(kf, 'x', localTime, clip.transform.x),
    y: evaluateKeyframeProperty(kf, 'y', localTime, clip.transform.y),
    scale: evaluateKeyframeProperty(kf, 'scale', localTime, clip.transform.scale),
    rotation: evaluateKeyframeProperty(kf, 'rotation', localTime, clip.transform.rotation),
    opacity: Math.max(
      0,
      Math.min(1, evaluateKeyframeProperty(kf, 'opacity', localTime, clip.transform.opacity))
    ),
  };
}

export function evaluateClipVolumeAtTime(clip: TimelineClip, localTime: number): number {
  const baseVol = evaluateKeyframeProperty(clip.keyframes, 'volume', localTime, clip.volume);
  let fadeMul = 1;
  if (clip.fadeIn > 0 && localTime < clip.fadeIn) {
    fadeMul = Math.min(fadeMul, Math.max(0, localTime / clip.fadeIn));
  }
  const timeFromEnd = clip.duration - localTime;
  if (clip.fadeOut > 0 && timeFromEnd < clip.fadeOut) {
    fadeMul = Math.min(fadeMul, Math.max(0, timeFromEnd / clip.fadeOut));
  }
  return Math.max(0, Math.min(2, baseVol * fadeMul));
}

export function upsertKeyframe(
  keyframes: ClipKeyframes | undefined,
  prop: KeyframeProperty,
  localTime: number,
  value: number,
  easing: KeyframeEasing = 'ease-in-out',
  idFactory: () => string = () => `kf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
): ClipKeyframes {
  const t = Math.max(0, Number(localTime.toFixed(3)));
  const existing = [...(keyframes?.[prop] || [])];
  const idx = existing.findIndex((p) => Math.abs(p.time - t) < 0.06);

  const nextPoint: KeyframePoint = {
    id: idx >= 0 ? existing[idx].id : idFactory(),
    time: idx >= 0 ? existing[idx].time : t,
    value: Number(value.toFixed(4)),
    easing,
  };

  if (idx >= 0) {
    existing[idx] = nextPoint;
  } else {
    existing.push(nextPoint);
  }
  existing.sort((a, b) => a.time - b.time);

  return {
    ...(keyframes || {}),
    [prop]: existing,
  };
}

export function removeKeyframeAt(
  keyframes: ClipKeyframes | undefined,
  prop: KeyframeProperty,
  localTime: number
): ClipKeyframes {
  if (!keyframes?.[prop]) return keyframes || {};
  const filtered = keyframes[prop]!.filter((p) => Math.abs(p.time - localTime) >= 0.06);
  const next: ClipKeyframes = { ...keyframes };
  if (filtered.length === 0) {
    delete next[prop];
  } else {
    next[prop] = filtered;
  }
  return next;
}

export function hasKeyframeNear(
  keyframes: ClipKeyframes | undefined,
  prop: KeyframeProperty,
  localTime: number
): boolean {
  const list = keyframes?.[prop];
  if (!list || list.length === 0) return false;
  return list.some((p) => Math.abs(p.time - localTime) < 0.06);
}

export function getAllClipKeyframeTimes(keyframes: ClipKeyframes | undefined): number[] {
  if (!keyframes) return [];
  const times = new Set<number>();
  for (const prop of Object.keys(keyframes) as KeyframeProperty[]) {
    for (const pt of keyframes[prop] || []) {
      times.add(Number(pt.time.toFixed(2)));
    }
  }
  return Array.from(times).sort((a, b) => a - b);
}
