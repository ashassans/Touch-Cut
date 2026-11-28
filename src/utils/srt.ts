import type {TimelineClip} from '../types/editor';

export interface SrtCue {
  startTime: number;
  endTime: number;
  text: string;
}

function parseTimestamp(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  const parts = cleaned.split(':');
  if (parts.length !== 3) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  const s = Number(parts[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || !Number.isFinite(s)) return null;
  return Math.max(0, h * 3600 + m * 60 + s);
}

function formatTimestamp(sec: number): string {
  const safe = Math.max(0, sec);
  const totalMs = Math.round(safe * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function parseSrtContent(raw: string): SrtCue[] {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) return [];

  const blocks = normalized.split(/\n{2,}/);
  const cues: SrtCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trimEnd())
      .filter((l) => l.length > 0);
    if (lines.length < 2) continue;

    let timeLineIdx = 0;
    if (!lines[0].includes('-->') && lines[1]?.includes('-->')) {
      timeLineIdx = 1;
    }
    const timeLine = lines[timeLineIdx];
    if (!timeLine || !timeLine.includes('-->')) continue;

    const [startRaw, endRaw] = timeLine.split('-->');
    const startTime = parseTimestamp(startRaw);
    const endTime = parseTimestamp((endRaw ?? '').trim().split(/\s+/)[0]);
    if (startTime === null || endTime === null || endTime <= startTime) continue;

    const text = lines
      .slice(timeLineIdx + 1)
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

export function buildSrtContent(clips: TimelineClip[]): string {
  const textClips = clips
    .filter((c) => c.kind === 'text' && c.textData?.content?.trim())
    .sort((a, b) => a.startTime - b.startTime);

  return textClips
    .map((c, idx) => {
      const start = formatTimestamp(c.startTime);
      const end = formatTimestamp(c.startTime + c.duration);
      const content = c.textData!.content.trim();
      return `${idx + 1}\n${start} --> ${end}\n${content}`;
    })
    .join('\n\n');
}
