import type { TimelineClip } from '../types/editor';
import { integrateSpeedRampSourceTime } from './speedRamp';

export interface MediaSyncDecision {
  active: boolean;
  precue: boolean;
  targetSourceTime: number;
  shouldSeek: boolean;
  shouldPlay: boolean;
  shouldPause: boolean;
}

/**
 * Pure media playback/export sync policy.
 * Prevents the step-by-step seek thrash loop where hard-seeking while a video
 * is starting or actively decoding forces repeated keyframe stalls.
 */
export function computeMediaSyncDecision(params: {
  clip: TimelineClip;
  timelineTime: number;
  isPlaying: boolean;
  currentMediaTime: number;
  mediaDuration: number;
  isMediaPaused: boolean;
  isMediaSeeking: boolean;
}): MediaSyncDecision {
  const {
    clip,
    timelineTime,
    isPlaying,
    currentMediaTime,
    mediaDuration,
    isMediaPaused,
    isMediaSeeking,
  } = params;

  const clipEnd = clip.startTime + clip.duration;
  const active = timelineTime >= clip.startTime && timelineTime < clipEnd;
  const timeUntilStart = clip.startTime - timelineTime;
  const precue = !active && isPlaying && timeUntilStart > 0 && timeUntilStart <= 0.45;

  const rawTarget = active
    ? integrateSpeedRampSourceTime(clip, timelineTime)
    : clip.reverse
      ? integrateSpeedRampSourceTime(clip, clip.startTime)
      : clip.trimStart;
  const clampedTarget =
    mediaDuration > 0 && Number.isFinite(mediaDuration)
      ? Math.max(0, Math.min(mediaDuration - 0.02, rawTarget))
      : Math.max(0, rawTarget);

  if (active) {
    if (clip.reverse) {
      const drift = Math.abs(currentMediaTime - clampedTarget);
      return {
        active: true,
        precue: false,
        targetSourceTime: clampedTarget,
        shouldSeek: !isMediaSeeking && drift > 0.04,
        shouldPlay: false,
        shouldPause: !isMediaPaused,
      };
    }
    const drift = Math.abs(currentMediaTime - clampedTarget);
    // When paused/scrubbing, snap tightly (0.04s).
    // When playing smoothly, tolerate up to 0.45s decoder startup/drift and never interrupt an active seek.
    const driftThreshold = isPlaying ? (isMediaPaused ? 0.12 : 0.45) : 0.04;
    const shouldSeek = !isMediaSeeking && drift > driftThreshold;
    return {
      active: true,
      precue: false,
      targetSourceTime: clampedTarget,
      shouldSeek,
      shouldPlay: isPlaying && isMediaPaused,
      shouldPause: !isPlaying && !isMediaPaused,
    };
  }

  if (precue) {
    const drift = Math.abs(currentMediaTime - clampedTarget);
    return {
      active: false,
      precue: true,
      targetSourceTime: clampedTarget,
      shouldSeek: !isMediaSeeking && drift > 0.08,
      shouldPlay: false,
      shouldPause: !isMediaPaused,
    };
  }

  return {
    active: false,
    precue: false,
    targetSourceTime: clampedTarget,
    shouldSeek: false,
    shouldPlay: false,
    shouldPause: !isMediaPaused,
  };
}
