import type { TimelineClip } from '../types/editor';
import { MIN_CLIP_DURATION } from './timeline';

export interface BeatAnalysisResult {
  beats: number[];
  bpm: number;
  waveform: number[];
}

/**
 * Pure PCM beat & waveform analyzer.
 * Computes normalized waveform peaks and detects rhythmic energy onsets (beats)
 * using windowed RMS energy + adaptive local threshold.
 */
export function analyzeAudioSamples(
  samples: Float32Array,
  sampleRate: number,
  waveformBins = 120
): BeatAnalysisResult {
  const duration = sampleRate > 0 ? samples.length / sampleRate : 0;
  if (samples.length === 0 || sampleRate <= 0 || duration <= 0) {
    return { beats: [], bpm: 120, waveform: new Array(waveformBins).fill(0.1) };
  }

  // 1. Build downsampled waveform envelope (0..1)
  const waveform: number[] = [];
  const binSize = Math.max(1, Math.floor(samples.length / waveformBins));
  let globalPeak = 0.0001;
  const rawPeaks: number[] = [];

  for (let b = 0; b < waveformBins; b++) {
    const start = b * binSize;
    const end = Math.min(samples.length, start + binSize);
    let peak = 0;
    for (let i = start; i < end; i++) {
      const abs = Math.abs(samples[i]);
      if (abs > peak) peak = abs;
    }
    rawPeaks.push(peak);
    if (peak > globalPeak) globalPeak = peak;
  }

  for (let b = 0; b < rawPeaks.length; b++) {
    waveform.push(Number(Math.max(0.06, Math.min(1, rawPeaks[b] / globalPeak)).toFixed(3)));
  }

  // 2. Energy onset detection (~23ms frames, 50% hop)
  const frameSize = Math.max(256, Math.floor(sampleRate * 0.04));
  const hopSize = Math.max(128, Math.floor(frameSize / 2));
  const frameEnergies: number[] = [];

  for (let pos = 0; pos + frameSize <= samples.length; pos += hopSize) {
    let sumSq = 0;
    for (let i = 0; i < frameSize; i++) {
      const v = samples[pos + i];
      sumSq += v * v;
    }
    frameEnergies.push(Math.sqrt(sumSq / frameSize));
  }

  if (frameEnergies.length < 4) {
    return { beats: [0], bpm: 120, waveform };
  }

  const beats: number[] = [];
  const windowRadius = 8; // ~160ms each side
  const minBeatGapSeconds = 0.28; // max ~214 BPM
  let lastBeatTime = -minBeatGapSeconds;

  for (let i = 1; i < frameEnergies.length - 1; i++) {
    const winStart = Math.max(0, i - windowRadius);
    const winEnd = Math.min(frameEnergies.length, i + windowRadius + 1);
    let localSum = 0;
    for (let j = winStart; j < winEnd; j++) {
      localSum += frameEnergies[j];
    }
    const localAvg = localSum / (winEnd - winStart);
    const curr = frameEnergies[i];
    const isPeak = curr > frameEnergies[i - 1] && curr >= frameEnergies[i + 1];

    if (isPeak && curr > localAvg * 1.38 && curr > globalPeak * 0.14) {
      const timeSec = Number(((i * hopSize) / sampleRate).toFixed(3));
      if (timeSec - lastBeatTime >= minBeatGapSeconds) {
        beats.push(timeSec);
        lastBeatTime = timeSec;
      }
    }
  }

  // 3. Estimate BPM from median inter-beat interval
  let bpm = 120;
  if (beats.length >= 2) {
    const intervals: number[] = [];
    for (let i = 1; i < beats.length; i++) {
      const dt = beats[i] - beats[i - 1];
      if (dt >= 0.28 && dt <= 1.5) intervals.push(dt);
    }
    if (intervals.length > 0) {
      intervals.sort((a, b) => a - b);
      const medianDt = intervals[Math.floor(intervals.length / 2)];
      let rawBpm = Math.round(60 / medianDt);
      while (rawBpm < 70) rawBpm *= 2;
      while (rawBpm > 175) rawBpm = Math.round(rawBpm / 2);
      bpm = rawBpm;
    }
  }

  return { beats, bpm, waveform };
}

/**
 * Aligns audio clip start to the nearest video cut or aligns main-track video clip cuts
 * to detected musical beats from the primary audio track.
 */
export function syncClipsToAudioBeats(
  clips: TimelineClip[],
  audioClipId: string,
  sourceBeats: number[],
  mode: 'cuts-to-beats' | 'audio-to-first-cut' = 'cuts-to-beats'
): { clips: TimelineClip[]; timelineBeats: number[]; syncedCount: number } {
  const audioClip = clips.find((c) => c.id === audioClipId);
  if (!audioClip) {
    return { clips, timelineBeats: [], syncedCount: 0 };
  }

  const speed = Math.max(0.25, audioClip.speed || 1);
  // Map source audio beat timestamps into timeline timestamps
  const mapSourceBeatsToTimeline = (clip: TimelineClip): number[] =>
    sourceBeats
      .map((b) => (b - clip.trimStart) / speed + clip.startTime)
      .filter((t) => t >= clip.startTime && t <= clip.startTime + clip.duration)
      .map((t) => Number(t.toFixed(3)));

  if (mode === 'audio-to-first-cut') {
    const mainClips = clips
      .filter((c) => c.trackType === 'main')
      .sort((a, b) => a.startTime - b.startTime);

    const targetCut = mainClips.length > 1 ? mainClips[1].startTime : mainClips[0]?.startTime ?? 0;
    const firstBeat = sourceBeats[0] ?? 0;
    const shiftedStart = Math.max(0, Number((targetCut - (firstBeat - audioClip.trimStart) / speed).toFixed(3)));
    const updatedAudio: TimelineClip = { ...audioClip, startTime: shiftedStart };

    return {
      clips: clips.map((c) => (c.id === audioClipId ? updatedAudio : c)),
      timelineBeats: mapSourceBeatsToTimeline(updatedAudio),
      syncedCount: 1,
    };
  }

  // Default: 'cuts-to-beats' — adjust main-track video clip boundaries to land cleanly on musical beats
  const timelineBeats = mapSourceBeatsToTimeline(audioClip);
  if (timelineBeats.length === 0) {
    return { clips, timelineBeats: [], syncedCount: 0 };
  }

  const mainClips = clips
    .filter((c) => c.trackType === 'main')
    .sort((a, b) => a.startTime - b.startTime);
  const nonMain = clips.filter((c) => c.trackType !== 'main');

  if (mainClips.length === 0) {
    return { clips, timelineBeats, syncedCount: 0 };
  }

  let cursor = mainClips[0].startTime;
  let syncedCount = 0;

  const syncedMain = mainClips.map((clip, index) => {
    const desiredEnd = cursor + clip.duration;
    // Find nearest beat after cursor + MIN_CLIP_DURATION (and within source bounds)
    const maxAllowedDur =
      clip.sourceDuration > 0
        ? Math.max(MIN_CLIP_DURATION, (clip.sourceDuration - clip.trimStart) / Math.max(0.25, clip.speed || 1))
        : desiredEnd - cursor + 4;

    let bestBeat: number | null = null;
    let bestDist = Infinity;

    for (const beat of timelineBeats) {
      const candidateDur = beat - cursor;
      if (candidateDur < MIN_CLIP_DURATION || candidateDur > maxAllowedDur) continue;
      const dist = Math.abs(beat - desiredEnd);
      if (dist < bestDist && dist <= 2.5) {
        bestDist = dist;
        bestBeat = beat;
      }
    }

    // If no beat near desiredEnd, pick next available beat >= cursor + 0.8s on multi-clip timelines
    if (bestBeat === null && index < mainClips.length - 1) {
      const fallbackBeat = timelineBeats.find(
        (b) => b - cursor >= Math.max(MIN_CLIP_DURATION, 0.8) && b - cursor <= maxAllowedDur
      );
      if (fallbackBeat !== undefined) {
        bestBeat = fallbackBeat;
      }
    }

    const nextDuration =
      bestBeat !== null ? Number((bestBeat - cursor).toFixed(3)) : clip.duration;
    if (bestBeat !== null && Math.abs(nextDuration - clip.duration) > 0.01) {
      syncedCount++;
    }

    const updated: TimelineClip = {
      ...clip,
      startTime: Number(cursor.toFixed(3)),
      duration: nextDuration,
    };
    cursor += nextDuration;
    return updated;
  });

  return {
    clips: [...nonMain, ...syncedMain],
    timelineBeats,
    syncedCount,
  };
}
