import type { TextStyle, TimelineClip } from '../types/editor';
import { createDefaultAdjustments } from './timeline';

export interface SubtitleCue {
  startTime: number;
  endTime: number;
  text: string;
}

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

export function createDefaultSubtitleStyle(text: string): TextStyle {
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
    align: 'center',
    animation: 'fade',
  };
}

export function cuesToSubtitleClips(
  cues: SubtitleCue[],
  trackId: string,
  idFactory: (idx: number) => string = (idx) => `sub-${Date.now()}-${idx}`
): TimelineClip[] {
  return cues.map((cue, idx) => ({
    id: idFactory(idx),
    trackId,
    trackType: 'text',
    name: `Sub: ${cue.text.replace(/\n/g, ' ').slice(0, 20)}`,
    startTime: cue.startTime,
    duration: Math.max(0.4, Number((cue.endTime - cue.startTime).toFixed(3))),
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
    textStyle: createDefaultSubtitleStyle(cue.text),
  }));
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
    return { startTime, endTime, text };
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
  const textClips = clips
    .filter((c) => c.trackType === 'text' && c.textStyle?.text.trim())
    .sort((a, b) => a.startTime - b.startTime);

  return textClips
    .map((clip, i) => {
      const start = formatSrtTimestamp(clip.startTime);
      const end = formatSrtTimestamp(clip.startTime + clip.duration);
      return `${i + 1}\n${start} --> ${end}\n${clip.textStyle!.text.trim()}`;
    })
    .join('\n\n');
}
