import type {
  ClipKeyframe,
  ClipTransform,
  KeyframeEasing,
  KeyframeProperty,
  TimelineClip,
} from '../types/editor';
import {uid} from './timecode';

export const KEYFRAME_TIME_TOLERANCE = 0.08;

export function applyEasing(t: number, easing: KeyframeEasing): number {
  const u = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'ease-in':
      return u * u;
    case 'ease-out':
      return 1 - (1 - u) * (1 - u);
    case 'ease-in-out':
      return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    case 'linear':
    default:
      return u;
  }
}

export function getPropertyKeyframes(clip: TimelineClip, property: KeyframeProperty): ClipKeyframe[] {
  if (!clip.keyframes || clip.keyframes.length === 0) return [];
  return clip.keyframes
    .filter((k) => k.property === property)
    .sort((a, b) => a.time - b.time);
}

export function findKeyframeAtLocalTime(
  clip: TimelineClip,
  property: KeyframeProperty,
  localTime: number,
  tolerance = KEYFRAME_TIME_TOLERANCE
): ClipKeyframe | undefined {
  const list = getPropertyKeyframes(clip, property);
  let best: ClipKeyframe | undefined;
  let bestDist = tolerance;
  for (const k of list) {
    const d = Math.abs(k.time - localTime);
    if (d <= bestDist) {
      bestDist = d;
      best = k;
    }
  }
  return best;
}

export function evaluateKeyframedValue(
  clip: TimelineClip,
  property: KeyframeProperty,
  baseValue: number,
  timelineTime: number
): number {
  const list = getPropertyKeyframes(clip, property);
  if (list.length === 0) return baseValue;

  const localTime = Math.max(0, Math.min(clip.duration, timelineTime - clip.startTime));
  if (localTime <= list[0].time) return list[0].value;
  if (localTime >= list[list.length - 1].time) return list[list.length - 1].value;

  for (let i = 0; i < list.length - 1; i++) {
    const a = list[i];
    const b = list[i + 1];
    if (localTime >= a.time && localTime <= b.time) {
      const span = b.time - a.time;
      if (span <= 0.0001) return b.value;
      const rawT = (localTime - a.time) / span;
      const eased = applyEasing(rawT, b.easing ?? 'linear');
      return a.value + (b.value - a.value) * eased;
    }
  }
  return baseValue;
}

export function evaluateClipTransformAtTime(clip: TimelineClip, timelineTime: number): ClipTransform {
  if (!clip.keyframes || clip.keyframes.length === 0) {
    return clip.transform;
  }
  return {
    ...clip.transform,
    x: evaluateKeyframedValue(clip, 'x', clip.transform.x, timelineTime),
    y: evaluateKeyframedValue(clip, 'y', clip.transform.y, timelineTime),
    scale: evaluateKeyframedValue(clip, 'scale', clip.transform.scale, timelineTime),
    rotation: evaluateKeyframedValue(clip, 'rotation', clip.transform.rotation, timelineTime),
    opacity: evaluateKeyframedValue(clip, 'opacity', clip.transform.opacity, timelineTime),
  };
}

export function evaluateClipVolumeAtTime(clip: TimelineClip, timelineTime: number): number {
  return Math.max(0, Math.min(2, evaluateKeyframedValue(clip, 'volume', clip.audio.volume, timelineTime)));
}

export function upsertKeyframeInList(
  existing: ClipKeyframe[] | undefined,
  property: KeyframeProperty,
  localTime: number,
  value: number,
  easing: KeyframeEasing = 'ease-in-out'
): ClipKeyframe[] {
  const list = existing ? [...existing] : [];
  const clampedTime = Math.max(0, Number(localTime.toFixed(3)));
  const idx = list.findIndex(
    (k) => k.property === property && Math.abs(k.time - clampedTime) <= KEYFRAME_TIME_TOLERANCE
  );
  if (idx >= 0) {
    list[idx] = {
      ...list[idx],
      value,
      easing: easing ?? list[idx].easing,
    };
  } else {
    list.push({
      id: uid(),
      property,
      time: clampedTime,
      value,
      easing,
    });
  }
  return list.sort((a, b) => a.time - b.time);
}

export function removeKeyframeInList(existing: ClipKeyframe[] | undefined, id: string): ClipKeyframe[] {
  if (!existing) return [];
  return existing.filter((k) => k.id !== id);
}
