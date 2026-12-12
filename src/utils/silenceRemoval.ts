import type { TimelineClip } from '../types/editor';

export interface SilenceRemovalOptions {
  thresholdDb: number; // -60..-12 dBFS
  minSilenceSec: number; // 0.2..2.5s
  paddingSec: number; // 0.02..0.35s
  rippleClose: boolean;
}

export interface TimeSegment {
  start: number;
  end: number;
}

export const DEFAULT_SILENCE_OPTIONS: SilenceRemovalOptions = {
  thresholdDb: -40,
  minSilenceSec: 0.35,
  paddingSec: 0.08,
  rippleClose: true,
};

function mergeSegments(segments: TimeSegment[], mergeGapSec: number): TimeSegment[] {
  if (segments.length === 0) return [];
  const sorted = [...segments].sort((a, b) => a.start - b.start);
  const merged: TimeSegment[] = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i++) {
    const prev = merged[merged.length - 1];
    const cur = sorted[i];
    if (cur.start <= prev.end + mergeGapSec) {
      prev.end = Math.max(prev.end, cur.end);
    } else {
      merged.push({ ...cur });
    }
  }
  return merged;
}

/**
 * Analyzes mono PCM samples and returns active non-silent [start, end] speech segments in seconds.
 */
export function detectActiveSpeechSegmentsFromPcm(
  samples: Float32Array,
  sampleRate: number,
  opts: Partial<SilenceRemovalOptions> = {}
): TimeSegment[] {
  const thresholdDb = opts.thresholdDb ?? DEFAULT_SILENCE_OPTIONS.thresholdDb;
  const minSilenceSec = opts.minSilenceSec ?? DEFAULT_SILENCE_OPTIONS.minSilenceSec;
  const paddingSec = opts.paddingSec ?? DEFAULT_SILENCE_OPTIONS.paddingSec;

  if (samples.length === 0 || sampleRate <= 0) return [];
  const durationSec = samples.length / sampleRate;
  const winSec = 0.025; // 25ms RMS window
  const winSamples = Math.max(64, Math.round(sampleRate * winSec));
  const thresholdLinear = Math.pow(10, thresholdDb / 20);

  const rawActive: TimeSegment[] = [];
  let inSpeech = false;
  let speechStart = 0;

  for (let offset = 0; offset < samples.length; offset += winSamples) {
    const endIdx = Math.min(samples.length, offset + winSamples);
    let sumSq = 0;
    for (let i = offset; i < endIdx; i++) {
      const s = samples[i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, endIdx - offset));
    const t0 = offset / sampleRate;
    const t1 = endIdx / sampleRate;

    if (rms >= thresholdLinear) {
      if (!inSpeech) {
        inSpeech = true;
        speechStart = t0;
      }
    } else if (inSpeech) {
      rawActive.push({ start: speechStart, end: t0 });
      inSpeech = false;
    }
    if (endIdx === samples.length && inSpeech) {
      rawActive.push({ start: speechStart, end: t1 });
    }
  }

  // Merge pauses shorter than minSilenceSec, then pad active segments cleanly
  const mergedSpeech = mergeSegments(rawActive, minSilenceSec);
  const padded = mergedSpeech
    .map((seg) => ({
      start: Math.max(0, Number((seg.start - paddingSec).toFixed(3))),
      end: Math.min(Number(durationSec.toFixed(3)), Number((seg.end + paddingSec).toFixed(3))),
    }))
    .filter((seg) => seg.end - seg.start >= 0.14);

  return mergeSegments(padded, 0.04);
}

/**
 * Fallback silence detector using normalized 0..1 waveform bars when raw PCM is unavailable.
 */
export function detectActiveSpeechSegmentsFromWaveform(
  waveform: number[],
  durationSec: number,
  opts: Partial<SilenceRemovalOptions> = {}
): TimeSegment[] {
  if (waveform.length === 0 || durationSec <= 0) return [];
  const thresholdDb = opts.thresholdDb ?? DEFAULT_SILENCE_OPTIONS.thresholdDb;
  const minSilenceSec = opts.minSilenceSec ?? DEFAULT_SILENCE_OPTIONS.minSilenceSec;
  const paddingSec = opts.paddingSec ?? DEFAULT_SILENCE_OPTIONS.paddingSec;
  const thresholdLinear = Math.max(0.015, Math.pow(10, thresholdDb / 20) * 1.4);

  const binDur = durationSec / waveform.length;
  const raw: TimeSegment[] = [];
  let inSpeech = false;
  let start = 0;

  for (let i = 0; i < waveform.length; i++) {
    const amp = waveform[i];
    const t0 = i * binDur;
    if (amp >= thresholdLinear) {
      if (!inSpeech) {
        inSpeech = true;
        start = t0;
      }
    } else if (inSpeech) {
      raw.push({ start, end: t0 });
      inSpeech = false;
    }
  }
  if (inSpeech) raw.push({ start, end: durationSec });

  const merged = mergeSegments(raw, minSilenceSec);
  const padded = merged
    .map((seg) => ({
      start: Math.max(0, Number((seg.start - paddingSec).toFixed(3))),
      end: Math.min(Number(durationSec.toFixed(3)), Number((seg.end + paddingSec).toFixed(3))),
    }))
    .filter((seg) => seg.end - seg.start >= 0.18);

  return mergeSegments(padded, 0.04);
}

/**
 * Splits a TimelineClip into active non-silent segments within its trimmed range,
 * optionally ripple-closing silent gaps.
 */
export function splitClipKeepActiveSegments(
  clip: TimelineClip,
  activeSourceSegments: TimeSegment[],
  rippleClose: boolean,
  idFactory: (idx: number) => string = (idx) => `sil-${Date.now()}-${idx}`
): TimelineClip[] {
  const speed = Math.max(0.25, clip.speed || 1);
  const srcWinStart = clip.trimStart;
  const srcWinEnd = clip.trimStart + clip.duration * speed;

  const clippedSegments = activeSourceSegments
    .map((seg) => ({
      start: Math.max(srcWinStart, seg.start),
      end: Math.min(srcWinEnd, seg.end),
    }))
    .filter((seg) => (seg.end - seg.start) / speed >= 0.2);

  if (clippedSegments.length === 0) return [clip];

  let cursor = clip.startTime;
  return clippedSegments.map((seg, idx) => {
    const timelineDur = Number(((seg.end - seg.start) / speed).toFixed(3));
    const startTime = rippleClose
      ? Number(cursor.toFixed(3))
      : Number((clip.startTime + (seg.start - srcWinStart) / speed).toFixed(3));
    cursor += timelineDur;

    return {
      ...clip,
      id: idx === 0 ? clip.id : idFactory(idx),
      startTime,
      duration: timelineDur,
      trimStart: Number(seg.start.toFixed(3)),
      transitionIn: idx === 0 ? clip.transitionIn : 'none',
      adjustments: structuredClone(clip.adjustments),
      transform: { ...clip.transform },
      audioDsp: clip.audioDsp ? structuredClone(clip.audioDsp) : undefined,
      keyframes: undefined,
    };
  });
}

export interface SilenceCutSummary {
  pauseCount: number;
  keptSec: number;
  cutSec: number;
  cutPct: number;
  removedIntervals: TimeSegment[];
  removedClipNormSegments: Array<{ startNorm: number; endNorm: number }>;
}

/**
 * Computes a preview summary of how many silent pauses & seconds will be cut
 * for a given clip window without mutating the timeline.
 */
export function analyzeSilenceCutSummary(
  clip: TimelineClip,
  activeSourceSegments: TimeSegment[]
): SilenceCutSummary {
  const speed = Math.max(0.25, clip.speed || 1);
  const srcWinStart = clip.trimStart;
  const srcWinEnd = clip.trimStart + clip.duration * speed;

  const clipped = activeSourceSegments
    .map((seg) => ({
      start: Math.max(srcWinStart, seg.start),
      end: Math.min(srcWinEnd, seg.end),
    }))
    .filter((seg) => (seg.end - seg.start) / speed >= 0.2);

  if (clipped.length === 0) {
    return {
      pauseCount: 0,
      keptSec: clip.duration,
      cutSec: 0,
      cutPct: 0,
      removedIntervals: [],
      removedClipNormSegments: [],
    };
  }

  const keptSec = clipped.reduce((acc, s) => acc + (s.end - s.start) / speed, 0);
  const cutSec = Math.max(0, Number((clip.duration - keptSec).toFixed(2)));
  const gaps = computeRemovedTimelineIntervals(clip, clipped);
  const cutPct = clip.duration > 0 ? Math.min(99, Math.round((cutSec / clip.duration) * 100)) : 0;
  const clipDur = Math.max(0.01, clip.duration);
  const removedClipNormSegments = gaps.map((gap) => {
    const startNorm = Math.max(0, Math.min(1, (gap.start - clip.startTime) / clipDur));
    const endNorm = Math.max(startNorm, Math.min(1, (gap.end - clip.startTime) / clipDur));
    return {
      startNorm: Number(startNorm.toFixed(4)),
      endNorm: Number(endNorm.toFixed(4)),
    };
  });

  return {
    pauseCount: gaps.length,
    keptSec: Number(keptSec.toFixed(2)),
    cutSec,
    cutPct,
    removedIntervals: gaps,
    removedClipNormSegments,
  };
}

/**
 * Maps kept source segments of `clip` to the silent timeline intervals [start, end]
 * that are being excised.
 */
export function computeRemovedTimelineIntervals(
  clip: TimelineClip,
  clippedSourceSegments: TimeSegment[]
): TimeSegment[] {
  const speed = Math.max(0.25, clip.speed || 1);
  const clipStart = clip.startTime;
  const clipEnd = clip.startTime + clip.duration;
  const gaps: TimeSegment[] = [];
  let cursor = clipStart;

  for (const seg of clippedSourceSegments) {
    const tStart = clipStart + (seg.start - clip.trimStart) / speed;
    const tEnd = clipStart + (seg.end - clip.trimStart) / speed;
    if (tStart - cursor >= 0.04) {
      gaps.push({
        start: Number(cursor.toFixed(3)),
        end: Number(tStart.toFixed(3)),
      });
    }
    cursor = Math.max(cursor, tEnd);
  }
  if (clipEnd - cursor >= 0.04) {
    gaps.push({
      start: Number(cursor.toFixed(3)),
      end: Number(clipEnd.toFixed(3)),
    });
  }
  return gaps;
}

export function shiftTimeAcrossRemovedIntervals(
  time: number,
  removedIntervals: TimeSegment[]
): number {
  let removedBefore = 0;
  for (const gap of removedIntervals) {
    if (time <= gap.start) break;
    removedBefore += Math.min(time, gap.end) - gap.start;
  }
  return Math.max(0, Number((time - removedBefore).toFixed(3)));
}

function subtractRemovedIntervals(
  rangeStart: number,
  rangeEnd: number,
  removedIntervals: TimeSegment[]
): TimeSegment[] {
  let pieces: TimeSegment[] = [{ start: rangeStart, end: rangeEnd }];
  for (const gap of removedIntervals) {
    const nextPieces: TimeSegment[] = [];
    for (const p of pieces) {
      if (gap.end <= p.start + 0.001 || gap.start >= p.end - 0.001) {
        nextPieces.push(p);
      } else {
        if (gap.start - p.start >= 0.05) {
          nextPieces.push({ start: p.start, end: gap.start });
        }
        if (p.end - gap.end >= 0.05) {
          nextPieces.push({ start: gap.end, end: p.end });
        }
      }
    }
    pieces = nextPieces;
  }
  return pieces;
}

/**
 * Removes silence on `sourceClipId` and, when `rippleClose` is true, ripple-deletes
 * the exact same silent timeline intervals across ALL tracks (main, overlay, text,
 * effect, audio) so video cuts, voiceover, music, and captions remain 100% synced.
 */
export function rippleRemoveSilenceAcrossAllTracks(
  clips: TimelineClip[],
  sourceClipId: string,
  activeSourceSegments: TimeSegment[],
  rippleClose: boolean,
  idFactory: (prefix: string) => string = (prefix) =>
    `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
): {
  clips: TimelineClip[];
  removedIntervals: TimeSegment[];
  sourceReplacementCount: number;
} {
  const sourceClip = clips.find((c) => c.id === sourceClipId);
  if (!sourceClip) {
    return { clips, removedIntervals: [], sourceReplacementCount: 0 };
  }

  const speed = Math.max(0.25, sourceClip.speed || 1);
  const srcWinStart = sourceClip.trimStart;
  const srcWinEnd = sourceClip.trimStart + sourceClip.duration * speed;

  const clippedSegments = activeSourceSegments
    .map((seg) => ({
      start: Math.max(srcWinStart, seg.start),
      end: Math.min(srcWinEnd, seg.end),
    }))
    .filter((seg) => (seg.end - seg.start) / speed >= 0.2);

  if (clippedSegments.length === 0) {
    return { clips, removedIntervals: [], sourceReplacementCount: 0 };
  }

  const removedIntervals = computeRemovedTimelineIntervals(sourceClip, clippedSegments);
  const sourcePieces = splitClipKeepActiveSegments(sourceClip, clippedSegments, rippleClose, (idx) =>
    idFactory(`sil${idx}`)
  );

  if (removedIntervals.length === 0) {
    return { clips, removedIntervals: [], sourceReplacementCount: 1 };
  }

  if (!rippleClose) {
    return {
      clips: clips
        .flatMap((c) => (c.id === sourceClipId ? sourcePieces : [c]))
        .sort((a, b) => a.startTime - b.startTime),
      removedIntervals,
      sourceReplacementCount: sourcePieces.length,
    };
  }

  const resultClips: TimelineClip[] = [];

  for (const clip of clips) {
    if (clip.id === sourceClipId) {
      resultClips.push(...sourcePieces);
      continue;
    }

    const cStart = clip.startTime;
    const cEnd = clip.startTime + clip.duration;
    const clipSpeed = Math.max(0.25, clip.speed || 1);
    const keptPieces = subtractRemovedIntervals(cStart, cEnd, removedIntervals);

    if (keptPieces.length === 0) {
      continue;
    }

    for (let pIdx = 0; pIdx < keptPieces.length; pIdx++) {
      const piece = keptPieces[pIdx];
      const newStart = shiftTimeAcrossRemovedIntervals(piece.start, removedIntervals);
      const newDur = Number((piece.end - piece.start).toFixed(3));
      const trimOffsetSec = (piece.start - cStart) * clipSpeed;

      let nextTextStyle = clip.textStyle ? structuredClone(clip.textStyle) : undefined;
      if (nextTextStyle?.subtitleCues && nextTextStyle.subtitleCues.length > 0) {
        const remappedCues = nextTextStyle.subtitleCues
          .map((cue) => {
            const absStart = Math.max(piece.start, cStart + cue.startTime);
            const absEnd = Math.min(piece.end, cStart + cue.endTime);
            if (absEnd - absStart < 0.08) return null;
            const shiftedAbsStart = shiftTimeAcrossRemovedIntervals(absStart, removedIntervals);
            const shiftedAbsEnd = shiftTimeAcrossRemovedIntervals(absEnd, removedIntervals);
            const localStart = Math.max(0, Number((shiftedAbsStart - newStart).toFixed(3)));
            const localEnd = Math.max(localStart + 0.08, Number((shiftedAbsEnd - newStart).toFixed(3)));
            return {
              ...cue,
              startTime: localStart,
              endTime: localEnd,
            };
          })
          .filter((cue): cue is NonNullable<typeof cue> => Boolean(cue));
        nextTextStyle = {
          ...nextTextStyle,
          text: remappedCues[0]?.text ?? nextTextStyle.text,
          subtitleCues: remappedCues,
        };
      }

      resultClips.push({
        ...clip,
        id: pIdx === 0 ? clip.id : idFactory(`rs${pIdx}`),
        startTime: newStart,
        duration: newDur,
        trimStart:
          clip.mediaId || clip.sourceDuration > 0
            ? Number((clip.trimStart + trimOffsetSec).toFixed(3))
            : clip.trimStart,
        transitionIn: pIdx === 0 ? clip.transitionIn : 'none',
        adjustments: structuredClone(clip.adjustments),
        transform: { ...clip.transform },
        audioDsp: clip.audioDsp ? structuredClone(clip.audioDsp) : undefined,
        textStyle: nextTextStyle,
        keyframes: pIdx === 0 ? clip.keyframes : undefined,
      });
    }
  }

  return {
    clips: resultClips.sort((a, b) => a.startTime - b.startTime),
    removedIntervals,
    sourceReplacementCount: sourcePieces.length,
  };
}
