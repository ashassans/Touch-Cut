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
  thresholdDb: -34,
  minSilenceSec: 0.45,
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
  const thresholdLinear = Math.max(0.03, Math.pow(10, thresholdDb / 20) * 1.4);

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
