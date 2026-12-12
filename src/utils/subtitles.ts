import type {
  CaptionWordTiming,
  ProjectDocument,
  TextStyle,
  TimedSubtitleCue,
  TimelineClip,
  TimelineMarker,
} from '../types/editor';
import { createDefaultAdjustments, splitClipAtTime } from './timeline';

export interface SubtitleCue {
  startTime: number;
  endTime: number;
  text: string;
  words?: CaptionWordTiming[];
}

export interface SubtitleClipBuildOptions {
  wordHighlight?: boolean;
  highlightColor?: string;
}

export interface SrtImportOptions {
  createCaptions: boolean;
  addMarkers: boolean;
  splitMainVideoClips: boolean;
  offsetSec: number;
  baseStyle?: Partial<TextStyle>;
  positionY?: number;
}

export const DEFAULT_SRT_IMPORT_OPTIONS: SrtImportOptions = {
  createCaptions: true,
  addMarkers: true,
  splitMainVideoClips: false,
  offsetSec: 0,
};

function parseTimestampToken(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  const parts = cleaned.split(':');
  if (parts.length === 3) {
    const h = Number(parts[0]);
    const m = Number(parts[1]);
    const s = Number(parts[2]);
    if ([h, m, s].every(Number.isFinite)) return h * 3600 + m * 60 + s;
  } else if (parts.length === 2) {
    const m = Number(parts[0]);
    const s = Number(parts[1]);
    if ([m, s].every(Number.isFinite)) return m * 60 + s;
  }
  return null;
}

/**
 * Splits a text cue into word-level timings proportional to word length across `durationSec`.
 */
export function distributeWordTimingsForText(
  text: string,
  durationSec: number
): CaptionWordTiming[] {
  const tokens = text
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return [];
  const safeDur = Math.max(0.25, durationSec);
  const weights = tokens.map((t) => Math.max(2, t.replace(/[^a-zA-Z0-9\u0980-\u09FF]/g, '').length));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);

  let cursor = 0;
  return tokens.map((word, idx) => {
    const slice = (weights[idx] / totalWeight) * safeDur;
    const start = Number(cursor.toFixed(3));
    cursor += slice;
    const end = idx === tokens.length - 1 ? Number(safeDur.toFixed(3)) : Number(cursor.toFixed(3));
    return { word, start, end };
  });
}

/**
 * Parses standard .srt and .vtt subtitle files into timed cues.
 */
export function parseSrtOrVtt(input: string): SubtitleCue[] {
  const normalized = input.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const blocks = normalized.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trimEnd())
      .filter((l) => l.length > 0);
    if (lines.length === 0) continue;
    if (lines[0].startsWith('WEBVTT') || lines[0].startsWith('NOTE')) continue;

    const timingIdx = lines.findIndex((l) => l.includes('-->'));
    if (timingIdx < 0) continue;

    const timingLine = lines[timingIdx];
    const [startRaw, endRawPart] = timingLine.split('-->');
    if (!startRaw || !endRawPart) continue;
    const endRaw = endRawPart.trim().split(/\s+/)[0];

    const startTime = parseTimestampToken(startRaw);
    const endTime = parseTimestampToken(endRaw);
    if (startTime === null || endTime === null || endTime <= startTime) continue;

    const text = lines
      .slice(timingIdx + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .trim();
    if (!text) continue;

    cues.push({
      startTime: Number(startTime.toFixed(3)),
      endTime: Number(endTime.toFixed(3)),
      text,
    });
  }

  return cues.sort((a, b) => a.startTime - b.startTime);
}

export function createDefaultSubtitleStyle(
  text: string,
  opts?: {
    durationSec?: number;
    words?: CaptionWordTiming[];
    subtitleCues?: TimedSubtitleCue[];
    wordHighlight?: boolean;
    highlightColor?: string;
  }
): TextStyle {
  const durationSec = opts?.durationSec ?? 2.0;
  const words =
    opts?.words && opts.words.length > 0
      ? opts.words
      : distributeWordTimingsForText(text, durationSec);

  return {
    text,
    fontFamily: 'Plus Jakarta Sans',
    fontSize: 34,
    color: '#FFFFFF',
    backgroundColor: 'rgba(0,0,0,0.72)',
    strokeColor: '#000000',
    strokeWidth: 2,
    shadowEnabled: true,
    shadowColor: 'rgba(0,0,0,0.75)',
    shadowBlur: 6,
    shadowOffsetX: 0,
    shadowOffsetY: 2,
    gradientEnabled: false,
    gradientStart: '#00E5D1',
    gradientEnd: '#38BDF8',
    gradientAngle: 90,
    isSubtitle: true,
    wordHighlightEnabled: opts?.wordHighlight ?? false,
    wordHighlightColor: opts?.highlightColor || '#00E5D1',
    wordActiveTextColor: '#071316',
    words,
    subtitleCues: opts?.subtitleCues,
    align: 'center',
    animation: opts?.wordHighlight ? 'none' : 'fade',
  };
}

/**
 * Combines all timed subtitle cues into a single continuous timeline clip on the Text track.
 */
export function cuesToSingleSubtitleClip(
  cues: SubtitleCue[],
  trackId: string,
  clipId = `sub-${Date.now()}`,
  opts: SubtitleClipBuildOptions = {}
): TimelineClip | null {
  if (cues.length === 0) return null;
  const sorted = [...cues].sort((a, b) => a.startTime - b.startTime);
  const minStart = Math.max(0, sorted[0].startTime);
  const maxEnd = sorted.reduce(
    (m, c) => Math.max(m, Math.max(c.endTime, c.startTime + 0.4)),
    minStart + 0.4
  );
  const totalDuration = Math.max(0.5, Number((maxEnd - minStart).toFixed(3)));

  const timedCues: TimedSubtitleCue[] = sorted.map((cue, idx) => {
    const localStart = Math.max(0, Number((cue.startTime - minStart).toFixed(3)));
    const localEnd = Math.max(
      localStart + 0.4,
      Number((cue.endTime - minStart).toFixed(3))
    );
    const cueDur = localEnd - localStart;
    const words =
      cue.words && cue.words.length > 0
        ? cue.words.map((w) => ({
            word: w.word,
            start: Math.max(0, Number(w.start.toFixed(3))),
            end: Math.min(cueDur, Math.max(0.05, Number(w.end.toFixed(3)))),
          }))
        : distributeWordTimingsForText(cue.text, cueDur);

    return {
      id: `${clipId}-cue-${idx}`,
      startTime: localStart,
      endTime: localEnd,
      text: cue.text,
      words,
    };
  });

  const firstCue = timedCues[0];
  return {
    id: clipId,
    trackId,
    trackType: 'text',
    name: timedCues.length > 1 ? `Subtitles (${timedCues.length})` : `Sub: ${firstCue.text.slice(0, 22)}`,
    startTime: Number(minStart.toFixed(3)),
    duration: totalDuration,
    trimStart: 0,
    sourceDuration: 0,
    speed: 1,
    volume: 1,
    muted: false,
    fadeIn: 0,
    fadeOut: 0,
    transitionIn: 'none',
    transitionDuration: 0,
    filter: 'none',
    adjustments: createDefaultAdjustments(),
    transform: { x: 0, y: 0.34, scale: 1, rotation: 0, opacity: 1, anchorX: 0, anchorY: 0 },
    textStyle: createDefaultSubtitleStyle(firstCue.text, {
      durationSec: firstCue.endTime - firstCue.startTime,
      words: firstCue.words,
      subtitleCues: timedCues,
      wordHighlight: opts.wordHighlight,
      highlightColor: opts.highlightColor,
    }),
  };
}

/**
 * Resolves the active TimedSubtitleCue at `clipLocalTime` inside a unified subtitle clip.
 */
export function resolveSubtitleCueAtTime(
  style: TextStyle | undefined,
  clipLocalTime: number
): TimedSubtitleCue | null {
  if (!style?.subtitleCues || style.subtitleCues.length === 0) return null;
  for (let i = 0; i < style.subtitleCues.length; i++) {
    const cue = style.subtitleCues[i];
    if (clipLocalTime >= cue.startTime - 0.001 && clipLocalTime <= cue.endTime + 0.001) {
      return cue;
    }
  }
  return null;
}

export function cuesToSubtitleClips(
  cues: SubtitleCue[],
  trackId: string,
  idFactory: (idx: number) => string = (idx) => `sub-${Date.now()}-${idx}`,
  opts: SubtitleClipBuildOptions = {}
): TimelineClip[] {
  return cues.map((cue, idx) => {
    const duration = Math.max(0.4, Number((cue.endTime - cue.startTime).toFixed(3)));
    const normalizedWords =
      cue.words && cue.words.length > 0
        ? cue.words.map((w) => ({
            word: w.word,
            start: Math.max(0, Number(w.start.toFixed(3))),
            end: Math.min(duration, Math.max(0.05, Number(w.end.toFixed(3)))),
          }))
        : distributeWordTimingsForText(cue.text, duration);

    return {
      id: idFactory(idx),
      trackId,
      trackType: 'text',
      name: `Sub: ${cue.text.replace(/\n/g, ' ').slice(0, 20)}`,
      startTime: cue.startTime,
      duration,
      trimStart: 0,
      sourceDuration: 0,
      speed: 1,
      volume: 1,
      muted: false,
      fadeIn: 0,
      fadeOut: 0,
      transitionIn: 'none',
      transitionDuration: 0,
      filter: 'none',
      adjustments: createDefaultAdjustments(),
      transform: { x: 0, y: 0.34, scale: 1, rotation: 0, opacity: 1, anchorX: 0, anchorY: 0 },
      textStyle: createDefaultSubtitleStyle(cue.text, {
        durationSec: duration,
        words: normalizedWords,
        wordHighlight: opts.wordHighlight,
        highlightColor: opts.highlightColor,
      }),
    };
  });
}

/**
 * Generates evenly timed subtitle cues from raw caption lines or prose.
 */
export function buildSubtitleCuesFromScript(
  script: string,
  baseStartTime = 0,
  secPerCue = 2.2,
  maxWordsPerCue = 6
): SubtitleCue[] {
  const rawLines = script
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (rawLines.length === 0) return [];

  const chunks: string[] = [];
  for (const line of rawLines) {
    const words = line.split(/\s+/).filter(Boolean);
    if (words.length <= maxWordsPerCue) {
      chunks.push(line);
    } else {
      for (let i = 0; i < words.length; i += maxWordsPerCue) {
        chunks.push(words.slice(i, i + maxWordsPerCue).join(' '));
      }
    }
  }

  return chunks.map((text, idx) => {
    const startTime = Number((baseStartTime + idx * secPerCue).toFixed(3));
    const endTime = Number((startTime + Math.max(0.8, secPerCue - 0.1)).toFixed(3));
    return {
      startTime,
      endTime,
      text,
      words: distributeWordTimingsForText(text, endTime - startTime),
    };
  });
}

function formatSrtTimestamp(sec: number): string {
  const safe = Math.max(0, sec);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000) % 1000;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function exportClipsToSrt(clips: TimelineClip[]): string {
  const entries: Array<{ start: number; end: number; text: string }> = [];

  for (const clip of clips) {
    if (clip.trackType !== 'text' || !clip.textStyle) continue;
    if (clip.textStyle.subtitleCues && clip.textStyle.subtitleCues.length > 0) {
      for (const cue of clip.textStyle.subtitleCues) {
        const trimmed = cue.text.trim();
        if (!trimmed) continue;
        entries.push({
          start: clip.startTime + cue.startTime,
          end: clip.startTime + cue.endTime,
          text: trimmed,
        });
      }
    } else if (clip.textStyle.text.trim()) {
      entries.push({
        start: clip.startTime,
        end: clip.startTime + clip.duration,
        text: clip.textStyle.text.trim(),
      });
    }
  }

  entries.sort((a, b) => a.start - b.start);

  return entries
    .map((entry, i) => {
      const start = formatSrtTimestamp(entry.start);
      const end = formatSrtTimestamp(entry.end);
      return `${i + 1}\n${start} --> ${end}\n${entry.text}`;
    })
    .join('\n\n');
}

/**
 * Shifts all subtitle cues by `offsetSec` seconds, clamping negative starts to 0
 * and dropping cues that end completely before 0s.
 */
export function shiftSubtitleCues(cues: SubtitleCue[], offsetSec: number): SubtitleCue[] {
  if (!Number.isFinite(offsetSec) || Math.abs(offsetSec) < 0.0005) {
    return cues.map((c) => ({ ...c }));
  }
  return cues
    .map((cue) => {
      const rawEnd = Number((cue.endTime + offsetSec).toFixed(3));
      const startTime = Math.max(0, Number((cue.startTime + offsetSec).toFixed(3)));
      const endTime = Math.max(startTime + 0.1, rawEnd);
      return rawEnd > 0.05
        ? {
            ...cue,
            startTime,
            endTime,
          }
        : null;
    })
    .filter((c): c is SubtitleCue => Boolean(c));
}

/**
 * Splits ONLY main-track video/photo clips at the given cue boundary timestamps.
 * Never splits audio/voiceover, overlay, text, or effect clips so voiceover stays continuous.
 */
export function splitMainTrackClipsAtBoundaries(
  clips: TimelineClip[],
  boundaryTimes: number[],
  idFactory: (prefix: string, idx: number) => string = (prefix, idx) =>
    `${prefix}-${Date.now()}-${idx}`
): { clips: TimelineClip[]; splitCount: number } {
  const uniqueTimes = Array.from(
    new Set(
      boundaryTimes
        .filter((t) => Number.isFinite(t) && t > 0.05)
        .map((t) => Number(t.toFixed(3)))
    )
  ).sort((a, b) => a - b);

  if (uniqueTimes.length === 0) {
    return { clips, splitCount: 0 };
  }

  let currentClips = [...clips];
  let splitCount = 0;

  for (let bIdx = 0; bIdx < uniqueTimes.length; bIdx++) {
    const splitTime = uniqueTimes[bIdx];
    const targetIds = currentClips
      .filter(
        (clip) =>
          clip.trackType === 'main' &&
          splitTime >= clip.startTime + 0.25 &&
          splitTime <= clip.startTime + clip.duration - 0.25
      )
      .map((c) => c.id);

    for (const targetId of targetIds) {
      const prevLen = currentClips.length;
      const updated = splitClipAtTime(
        currentClips,
        targetId,
        splitTime,
        () => idFactory('main-srt', splitCount)
      );
      if (updated.length > prevLen) {
        currentClips = updated;
        splitCount++;
      }
    }
  }

  return { clips: currentClips, splitCount };
}

/**
 * Computes timeline end across non-text tracks (main, overlay, audio) and filters out cues
 * that fall outside [0, timelineMaxEnd] when media exists on the timeline.
 */
export function filterCuesToTimeline(
  cues: SubtitleCue[],
  projectClips: TimelineClip[]
): {
  validCues: SubtitleCue[];
  skippedOutOfBoundsCount: number;
  timelineMaxEnd: number;
} {
  const timelineMaxEnd = projectClips
    .filter((c) => c.trackType !== 'text')
    .reduce((maxT, c) => Math.max(maxT, c.startTime + c.duration), 0);

  if (timelineMaxEnd <= 0.5) {
    const positiveOnly = cues.filter((c) => c.endTime > 0.05);
    return {
      validCues: positiveOnly,
      skippedOutOfBoundsCount: cues.length - positiveOnly.length,
      timelineMaxEnd: 0,
    };
  }

  const validCues: SubtitleCue[] = [];
  let skippedOutOfBoundsCount = 0;

  for (const cue of cues) {
    if (cue.endTime <= 0.05 || cue.startTime >= timelineMaxEnd - 0.02) {
      skippedOutOfBoundsCount++;
      continue;
    }
    const clampedStart = Math.max(0, Number(cue.startTime.toFixed(3)));
    const clampedEnd = Math.min(Number(timelineMaxEnd.toFixed(3)), Number(cue.endTime.toFixed(3)));
    if (clampedEnd - clampedStart < 0.08) {
      skippedOutOfBoundsCount++;
      continue;
    }
    validCues.push({
      ...cue,
      startTime: clampedStart,
      endTime: clampedEnd,
    });
  }

  return {
    validCues,
    skippedOutOfBoundsCount,
    timelineMaxEnd: Number(timelineMaxEnd.toFixed(3)),
  };
}

/**
 * Builds an atomic project snapshot for importing SRT/VTT subtitles with options
 * so a single Undo reverts captions, markers, and main-track video splits together.
 */
export function buildSrtImportBatch(
  project: ProjectDocument,
  rawText: string,
  opts: SrtImportOptions,
  idFactory: (prefix: string) => string = (prefix) =>
    `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
): {
  nextProject: ProjectDocument;
  cueCount: number;
  skippedCount: number;
  addedMarkersCount: number;
  splitClipsCount: number;
  createdSubClipId: string | null;
} {
  const parsed = parseSrtOrVtt(rawText);
  const shifted = shiftSubtitleCues(parsed, opts.offsetSec || 0);
  const droppedNegative = parsed.length - shifted.length;
  const bounded = filterCuesToTimeline(shifted, project.clips);
  const cues = bounded.validCues;
  const skippedCount = droppedNegative + bounded.skippedOutOfBoundsCount;

  if (cues.length === 0) {
    return {
      nextProject: project,
      cueCount: 0,
      skippedCount,
      addedMarkersCount: 0,
      splitClipsCount: 0,
      createdSubClipId: null,
    };
  }

  let nextClips = [...project.clips];
  let createdSubClipId: string | null = null;
  let splitClipsCount = 0;
  let addedMarkersCount = 0;
  let nextMarkers: TimelineMarker[] = [...(project.markers || [])];

  if (opts.splitMainVideoClips) {
    const boundaries: number[] = [];
    for (const cue of cues) {
      boundaries.push(cue.startTime, cue.endTime);
    }
    const splitRes = splitMainTrackClipsAtBoundaries(nextClips, boundaries, (prefix, idx) =>
      idFactory(`${prefix}${idx}`)
    );
    nextClips = splitRes.clips;
    splitClipsCount = splitRes.splitCount;
  }

  if (opts.createCaptions) {
    const textTrack = project.tracks.find((t) => t.type === 'text');
    if (textTrack) {
      const subId = idFactory('sub');
      const unifiedClip = cuesToSingleSubtitleClip(cues, textTrack.id, subId);
      if (unifiedClip && unifiedClip.textStyle) {
        if (opts.baseStyle) {
          unifiedClip.textStyle = {
            ...unifiedClip.textStyle,
            ...opts.baseStyle,
            text: unifiedClip.textStyle.text,
            words: unifiedClip.textStyle.words,
            subtitleCues: unifiedClip.textStyle.subtitleCues,
            isSubtitle: true,
          };
        }
        if (opts.positionY !== undefined) {
          unifiedClip.transform = {
            ...unifiedClip.transform,
            y: opts.positionY,
          };
        }
        nextClips = [
          ...nextClips.filter((c) => !(c.trackType === 'text' && c.textStyle?.isSubtitle)),
          unifiedClip,
        ];
        createdSubClipId = unifiedClip.id;
      }
    }
  }

  if (opts.addMarkers) {
    for (let i = 0; i < cues.length; i++) {
      const cue = cues[i];
      const cleanLine = cue.text.replace(/\s+/g, ' ').trim();
      nextMarkers.push({
        id: idFactory(`m${i}`),
        time: cue.startTime,
        label: cleanLine.slice(0, 28) || `Cue ${i + 1}`,
        note: cleanLine,
        color: '#38BDF8',
      });
      addedMarkersCount++;
    }
    nextMarkers = nextMarkers.sort((a, b) => a.time - b.time);
  }

  return {
    nextProject: {
      ...project,
      clips: nextClips,
      markers: nextMarkers,
      updatedAt: Date.now(),
    },
    cueCount: cues.length,
    skippedCount,
    addedMarkersCount,
    splitClipsCount,
    createdSubClipId,
  };
}

