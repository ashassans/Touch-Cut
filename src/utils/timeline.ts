import type {
  AudioDspSettings,
  ClipAdjustments,
  ClipMaskConfig,
  ClipTransform,
  CustomTransitionConfig,
  TimelineClip,
  TimelineTrack,
  TrackType,
} from '../types/editor';
import { createDefaultColorWheels, createDefaultRgbCurves } from './colorGrading';
import { integrateSpeedRampSourceTime } from './speedRamp';

export const MIN_CLIP_DURATION = 0.25;

export function createDefaultAdjustments(): ClipAdjustments {
  return {
    brightness: 0,
    contrast: 0,
    saturation: 0,
    temperature: 0,
    tint: 0,
    vignette: 0,
    curves: createDefaultRgbCurves(),
    colorWheels: createDefaultColorWheels(),
    lut: null,
  };
}

export function createDefaultTransform(): ClipTransform {
  return {
    x: 0,
    y: 0,
    scale: 1,
    rotation: 0,
    opacity: 1,
    anchorX: 0,
    anchorY: 0,
  };
}

export function createDefaultAudioDsp(): AudioDspSettings {
  return {
    noiseReduction: 0,
    ducking: false,
    duckingAmount: 0.55,
    eq: { low: 0, lowMid: 0, mid: 0, highMid: 0, high: 0 },
  };
}

export function createDefaultCustomTransition(): CustomTransitionConfig {
  return {
    directionX: 0.4,
    directionY: 0,
    scaleFrom: 1.18,
    rotateDeg: 0,
    blurPx: 6,
    easing: 'ease-out',
  };
}

export function createDefaultClipMask(): ClipMaskConfig {
  return {
    shape: 'none',
    x: 0,
    y: 0,
    width: 0.65,
    height: 0.65,
    rotation: 0,
    feather: 12,
    invert: false,
  };
}

export function createDefaultTracks(): TimelineTrack[] {
  return [
    { id: 'track-text-1', type: 'text', label: 'Text', muted: false, hidden: false, locked: false, order: 0 },
    { id: 'track-effect-1', type: 'effect', label: 'Effects', muted: false, hidden: false, locked: false, order: 1 },
    { id: 'track-overlay-1', type: 'overlay', label: 'Video 2', muted: false, hidden: false, locked: false, order: 2 },
    { id: 'track-main-1', type: 'main', label: 'Main', muted: false, hidden: false, locked: false, order: 3 },
    { id: 'track-audio-1', type: 'audio', label: 'Audio 1', muted: false, hidden: false, locked: false, order: 4 },
  ];
}

export function addTimelineTrack(
  tracks: TimelineTrack[],
  type: TrackType,
  idFactory: () => string = () => `track-${type}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`
): { tracks: TimelineTrack[]; createdTrack: TimelineTrack } {
  const sameTypeCount = tracks.filter((t) => t.type === type).length;
  const label =
    type === 'overlay'
      ? `Video ${sameTypeCount + 2}`
      : type === 'audio'
        ? `Audio ${sameTypeCount + 1}`
        : type === 'text'
          ? `Text ${sameTypeCount + 1}`
          : `FX ${sameTypeCount + 1}`;

  const createdTrack: TimelineTrack = {
    id: idFactory(),
    type,
    label,
    muted: false,
    hidden: false,
    locked: false,
    order: 0,
  };

  let nextTracks: TimelineTrack[];
  if (type === 'audio') {
    nextTracks = [...tracks, createdTrack];
  } else {
    // Video/overlay tracks sit above Main (before track-main-1); text/effect at top
    const insertIdx =
      type === 'text'
        ? 0
        : type === 'effect'
          ? tracks.filter((t) => t.type === 'text').length
          : Math.max(0, tracks.findIndex((t) => t.type === 'main'));
    nextTracks = [...tracks.slice(0, insertIdx), createdTrack, ...tracks.slice(insertIdx)];
  }

  return {
    tracks: nextTracks.map((t, idx) => ({ ...t, order: idx })),
    createdTrack: { ...createdTrack, order: nextTracks.findIndex((t) => t.id === createdTrack.id) },
  };
}

export function removeTimelineTrack(
  tracks: TimelineTrack[],
  clips: TimelineClip[],
  trackId: string
): { tracks: TimelineTrack[]; clips: TimelineClip[] } {
  if (trackId === 'track-main-1' || tracks.length <= 2) {
    return { tracks, clips };
  }
  const remainingTracks = tracks
    .filter((t) => t.id !== trackId)
    .map((t, idx) => ({ ...t, order: idx }));
  const remainingClips = clips.filter((c) => c.trackId !== trackId);
  return { tracks: remainingTracks, clips: remainingClips };
}

export function canClipMoveToTrack(clipType: TrackType, targetTrackType: TrackType): boolean {
  if (clipType === targetTrackType) return true;
  if ((clipType === 'main' || clipType === 'overlay') && (targetTrackType === 'main' || targetTrackType === 'overlay')) {
    return true;
  }
  return false;
}

export function getTimelineDuration(clips: TimelineClip[]): number {
  if (clips.length === 0) return 0;
  let maxEnd = 0;
  for (const clip of clips) {
    const end = clip.startTime + clip.duration;
    if (end > maxEnd) maxEnd = end;
  }
  return Number(maxEnd.toFixed(3));
}

export function getTrackAppendTime(clips: TimelineClip[], trackId: string): number {
  let maxEnd = 0;
  for (const clip of clips) {
    if (clip.trackId === trackId) {
      const end = clip.startTime + clip.duration;
      if (end > maxEnd) maxEnd = end;
    }
  }
  return Number(maxEnd.toFixed(3));
}

export function splitClipAtTime(
  clips: TimelineClip[],
  clipId: string,
  playheadTime: number,
  idFactory: () => string = () => `clip-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
): TimelineClip[] {
  const target = clips.find((c) => c.id === clipId);
  if (!target) return clips;

  const offset = playheadTime - target.startTime;
  if (offset < MIN_CLIP_DURATION || target.duration - offset < MIN_CLIP_DURATION) {
    return clips;
  }

  const firstDuration = Number(offset.toFixed(3));
  const secondDuration = Number((target.duration - offset).toFixed(3));
  const speed = Math.max(0.25, target.speed || 1);
  const secondTrimStart = Number((target.trimStart + firstDuration * speed).toFixed(3));

  let firstTextStyle = target.textStyle ? { ...target.textStyle } : undefined;
  let secondTextStyle = target.textStyle ? { ...target.textStyle } : undefined;
  if (target.textStyle?.subtitleCues && target.textStyle.subtitleCues.length > 0) {
    const firstCues = target.textStyle.subtitleCues
      .filter((cue) => cue.startTime < firstDuration)
      .map((cue) => ({ ...cue, endTime: Math.min(firstDuration, cue.endTime) }))
      .filter((cue) => cue.endTime > cue.startTime + 0.05);
    const secondCues = target.textStyle.subtitleCues
      .filter((cue) => cue.endTime > firstDuration)
      .map((cue) => ({
        ...cue,
        startTime: Math.max(0, Number((cue.startTime - firstDuration).toFixed(3))),
        endTime: Math.max(0.05, Number((cue.endTime - firstDuration).toFixed(3))),
      }))
      .filter((cue) => cue.endTime > cue.startTime + 0.05);
    if (firstTextStyle) {
      firstTextStyle.subtitleCues = firstCues;
      if (firstCues[0]) {
        firstTextStyle.text = firstCues[0].text;
        firstTextStyle.words = firstCues[0].words;
      }
    }
    if (secondTextStyle) {
      secondTextStyle.subtitleCues = secondCues;
      if (secondCues[0]) {
        secondTextStyle.text = secondCues[0].text;
        secondTextStyle.words = secondCues[0].words;
      }
    }
  }

  const firstHalf: TimelineClip = {
    ...target,
    duration: firstDuration,
    textStyle: firstTextStyle,
  };

  const secondHalf: TimelineClip = {
    ...target,
    id: idFactory(),
    startTime: Number((target.startTime + firstDuration).toFixed(3)),
    duration: secondDuration,
    trimStart: secondTrimStart,
    transitionIn: 'none',
    adjustments: { ...target.adjustments },
    transform: { ...target.transform },
    textStyle: secondTextStyle,
    keyframes: undefined,
  };

  return clips
    .flatMap((c) => (c.id === clipId ? [firstHalf, secondHalf] : [c]))
    .sort((a, b) => a.startTime - b.startTime);
}

export function snapTime(
  candidateTime: number,
  snapTargets: number[],
  thresholdSeconds: number,
  enabled: boolean
): number {
  if (!enabled || snapTargets.length === 0) {
    return Math.max(0, Number(candidateTime.toFixed(3)));
  }

  let best = candidateTime;
  let minDiff = thresholdSeconds;
  for (const target of snapTargets) {
    const diff = Math.abs(candidateTime - target);
    if (diff < minDiff) {
      minDiff = diff;
      best = target;
    }
  }
  return Math.max(0, Number(best.toFixed(3)));
}

export function collectSnapTargets(
  clips: TimelineClip[],
  excludeClipId: string,
  playheadTime: number,
  beatMarkers: number[] = [],
  timelineMarkers: Array<{ time: number }> = []
): number[] {
  const targets = new Set<number>([0, playheadTime]);
  for (const clip of clips) {
    if (clip.id === excludeClipId) continue;
    targets.add(clip.startTime);
    targets.add(Number((clip.startTime + clip.duration).toFixed(3)));
  }
  for (const beat of beatMarkers) {
    targets.add(beat);
  }
  for (const marker of timelineMarkers) {
    targets.add(marker.time);
  }
  return Array.from(targets);
}

export function trimClipEdge(
  clip: TimelineClip,
  edge: 'left' | 'right',
  deltaSeconds: number,
  isFiniteSource: boolean
): TimelineClip {
  const speed = Math.max(0.25, clip.speed || 1);

  if (edge === 'left') {
    const maxDelta = clip.duration - MIN_CLIP_DURATION;
    const minDelta = Math.max(-clip.startTime, -clip.trimStart / speed);
    const clampedDelta = Math.max(minDelta, Math.min(maxDelta, deltaSeconds));
    return {
      ...clip,
      startTime: Number((clip.startTime + clampedDelta).toFixed(3)),
      duration: Number((clip.duration - clampedDelta).toFixed(3)),
      trimStart: Number(Math.max(0, clip.trimStart + clampedDelta * speed).toFixed(3)),
    };
  }

  const maxSourceTail = isFiniteSource
    ? Math.max(MIN_CLIP_DURATION, (clip.sourceDuration - clip.trimStart) / speed)
    : 3600;
  const proposedDuration = clip.duration + deltaSeconds;
  const clampedDuration = Math.max(MIN_CLIP_DURATION, Math.min(maxSourceTail, proposedDuration));

  return {
    ...clip,
    duration: Number(clampedDuration.toFixed(3)),
  };
}

export function compactMainTrackClips(clips: TimelineClip[], mainTrackId: string): TimelineClip[] {
  const mainClips = clips
    .filter((c) => c.trackId === mainTrackId)
    .sort((a, b) => a.startTime - b.startTime);
  const others = clips.filter((c) => c.trackId !== mainTrackId);

  let cursor = 0;
  const compacted = mainClips.map((clip) => {
    const updated = { ...clip, startTime: Number(cursor.toFixed(3)) };
    cursor += clip.duration;
    return updated;
  });

  return [...others, ...compacted];
}

export function moveClipOnTrack(
  clips: TimelineClip[],
  clipId: string,
  targetStartTime: number,
  targetTrackId?: string,
  targetTrackType?: TrackType
): TimelineClip[] {
  const moving = clips.find((c) => c.id === clipId);
  if (!moving) return clips;

  const trackId = targetTrackId || moving.trackId;
  const trackType = targetTrackType || moving.trackType;
  let nextStart = Math.max(0, Number(targetStartTime.toFixed(3)));

  const siblings = clips
    .filter((c) => c.id !== clipId && c.trackId === trackId)
    .sort((a, b) => a.startTime - b.startTime);

  for (const sibling of siblings) {
    const sibEnd = sibling.startTime + sibling.duration;
    const myEnd = nextStart + moving.duration;
    const overlaps = nextStart < sibEnd - 0.01 && myEnd > sibling.startTime + 0.01;
    if (overlaps) {
      const distToBefore = Math.abs(myEnd - sibling.startTime);
      const distToAfter = Math.abs(nextStart - sibEnd);
      if (distToBefore < distToAfter && sibling.startTime >= moving.duration) {
        nextStart = Number((sibling.startTime - moving.duration).toFixed(3));
      } else {
        nextStart = Number(sibEnd.toFixed(3));
      }
    }
  }

  return clips.map((c) =>
    c.id === clipId
      ? { ...c, startTime: Math.max(0, nextStart), trackId, trackType }
      : c
  );
}

/**
 * Moves a clip and any group siblings together while shifting relative timestamps.
 */
export function moveClipWithGroup(
  clips: TimelineClip[],
  clipId: string,
  targetStartTime: number,
  targetTrackId?: string,
  targetTrackType?: TrackType
): TimelineClip[] {
  const moving = clips.find((c) => c.id === clipId);
  if (!moving) return clips;

  const movedPrimary = moveClipOnTrack(clips, clipId, targetStartTime, targetTrackId, targetTrackType);
  if (!moving.groupId) return movedPrimary;

  const updatedLead = movedPrimary.find((c) => c.id === clipId)!;
  const delta = updatedLead.startTime - moving.startTime;
  if (Math.abs(delta) < 0.001) return movedPrimary;

  return movedPrimary.map((c) => {
    if (c.id === clipId || c.groupId !== moving.groupId) return c;
    return {
      ...c,
      startTime: Math.max(0, Number((c.startTime + delta).toFixed(3))),
    };
  });
}

/**
 * Ripple-deletes selected clip IDs: removes them and pulls subsequent clips
 * on each affected track earlier by the closed duration.
 */
export function rippleDeleteClips(clips: TimelineClip[], targetIds: string[]): TimelineClip[] {
  const idSet = new Set(targetIds);
  const removed = clips.filter((c) => idSet.has(c.id));
  if (removed.length === 0) return clips;

  let next = clips.filter((c) => !idSet.has(c.id));
  // Process each removed clip from latest to earliest per track so offsets accumulate cleanly
  const sortedRemoved = [...removed].sort((a, b) => b.startTime - a.startTime);

  for (const rem of sortedRemoved) {
    next = next.map((c) => {
      if (c.trackId === rem.trackId && c.startTime >= rem.startTime + rem.duration - 0.01) {
        return {
          ...c,
          startTime: Math.max(0, Number((c.startTime - rem.duration).toFixed(3))),
        };
      }
      return c;
    });
  }

  return next;
}

export function groupClips(
  clips: TimelineClip[],
  clipIds: string[],
  groupIdFactory: () => string = () => `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
): TimelineClip[] {
  if (clipIds.length < 2) return clips;
  const groupId = groupIdFactory();
  const idSet = new Set(clipIds);
  return clips.map((c) => (idSet.has(c.id) ? { ...c, groupId } : c));
}

export function ungroupClips(clips: TimelineClip[], clipIds: string[]): TimelineClip[] {
  const idSet = new Set(clipIds);
  const targetGroups = new Set<string>();
  for (const c of clips) {
    if (idSet.has(c.id) && c.groupId) targetGroups.add(c.groupId);
  }
  return clips.map((c) =>
    idSet.has(c.id) || (c.groupId && targetGroups.has(c.groupId))
      ? { ...c, groupId: undefined }
      : c
  );
}

export function getActiveClipsAtTime(
  clips: TimelineClip[],
  tracks: TimelineTrack[],
  time: number
): TimelineClip[] {
  const hiddenTrackIds = new Set(tracks.filter((t) => t.hidden).map((t) => t.id));
  const trackOrderMap = new Map(tracks.map((t) => [t.id, t.order]));

  return clips
    .filter((c) => {
      if (hiddenTrackIds.has(c.trackId)) return false;
      return time >= c.startTime && time < c.startTime + c.duration;
    })
    .sort((a, b) => {
      const orderA = trackOrderMap.get(a.trackId) ?? 0;
      const orderB = trackOrderMap.get(b.trackId) ?? 0;
      return orderB - orderA;
    });
}

export function getSourceTimeForClip(clip: TimelineClip, timelineTime: number): number {
  return integrateSpeedRampSourceTime(clip, timelineTime);
}

export function cloneClipForClipboard(clip: TimelineClip): TimelineClip {
  return {
    ...clip,
    groupId: undefined,
    adjustments: structuredClone(clip.adjustments),
    transform: { ...clip.transform },
    speedRamp: clip.speedRamp ? structuredClone(clip.speedRamp) : undefined,
    mask: clip.mask ? { ...clip.mask } : undefined,
    chromaKey: clip.chromaKey ? { ...clip.chromaKey } : undefined,
    textStyle: clip.textStyle ? structuredClone(clip.textStyle) : undefined,
    sticker: clip.sticker ? structuredClone(clip.sticker) : undefined,
    docCard: clip.docCard ? structuredClone(clip.docCard) : undefined,
    docMap: clip.docMap ? structuredClone(clip.docMap) : undefined,
    docTimelineBar: clip.docTimelineBar ? structuredClone(clip.docTimelineBar) : undefined,
    annotations: clip.annotations ? structuredClone(clip.annotations) : undefined,
    keyframes: clip.keyframes ? structuredClone(clip.keyframes) : undefined,
    audioDsp: clip.audioDsp ? structuredClone(clip.audioDsp) : undefined,
  };
}

export function pasteClipAtTime(
  clips: TimelineClip[],
  clipboardClip: TimelineClip,
  targetTime: number,
  idFactory: () => string = () => `clip-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
): { clips: TimelineClip[]; pastedId: string } {
  const pastedId = idFactory();
  const clone: TimelineClip = {
    ...cloneClipForClipboard(clipboardClip),
    id: pastedId,
    startTime: Math.max(0, Number(targetTime.toFixed(3))),
  };
  return {
    clips: moveClipOnTrack([...clips, clone], pastedId, clone.startTime, clone.trackId, clone.trackType),
    pastedId,
  };
}
