import type {
  AnnotationKeyframe,
  ClipAnnotation,
  DocChartConfig,
  DocNewspaperConfig,
  DocSplitCompareConfig,
  KenBurnsPreset,
  TimelineClip,
  TimelineTrack,
} from '../types/editor';
import {
  addTimelineTrack,
  createDefaultAdjustments,
  createDefaultAudioDsp,
  createDefaultTransform,
  MIN_CLIP_DURATION,
} from './timeline';

export const KEN_BURNS_PRESETS: Array<{
  id: KenBurnsPreset;
  label: string;
  desc: string;
}> = [
  { id: 'none', label: 'Off', desc: 'Static framing' },
  { id: 'zoom-in', label: 'Slow Zoom In', desc: 'Smooth push-in on subject' },
  { id: 'zoom-out', label: 'Slow Zoom Out', desc: 'Reveal wider archive context' },
  { id: 'pan-left', label: 'Pan L → R', desc: 'Gentle horizontal pan right' },
  { id: 'pan-right', label: 'Pan R → L', desc: 'Gentle horizontal pan left' },
  { id: 'pan-up', label: 'Tilt Up', desc: 'Reveal document top-down' },
  { id: 'pan-down', label: 'Tilt Down', desc: 'Scan down newspaper column' },
  { id: 'diagonal-zoom', label: 'Archival Drift', desc: 'Cinematic diagonal push' },
];

function smoothEaseInOut(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

export function evaluateKenBurnsDelta(
  preset: KenBurnsPreset | undefined,
  intensity = 1,
  localTime: number,
  duration: number
): { scaleMul: number; offsetX: number; offsetY: number } {
  if (!preset || preset === 'none') {
    return { scaleMul: 1, offsetX: 0, offsetY: 0 };
  }
  const safeDur = Math.max(0.25, duration);
  const p = smoothEaseInOut(Math.max(0, Math.min(1, localTime / safeDur)));
  const k = Math.max(0.4, Math.min(2, intensity));

  switch (preset) {
    case 'zoom-in':
      return { scaleMul: 1 + 0.16 * k * p, offsetX: 0, offsetY: 0 };
    case 'zoom-out':
      return { scaleMul: 1 + 0.16 * k * (1 - p), offsetX: 0, offsetY: 0 };
    case 'pan-left':
      return {
        scaleMul: 1 + 0.14 * k,
        offsetX: (0.055 * k) * (1 - 2 * p),
        offsetY: 0,
      };
    case 'pan-right':
      return {
        scaleMul: 1 + 0.14 * k,
        offsetX: (-0.055 * k) * (1 - 2 * p),
        offsetY: 0,
      };
    case 'pan-up':
      return {
        scaleMul: 1 + 0.14 * k,
        offsetX: 0,
        offsetY: (-0.055 * k) * (1 - 2 * p),
      };
    case 'pan-down':
      return {
        scaleMul: 1 + 0.14 * k,
        offsetX: 0,
        offsetY: (0.055 * k) * (1 - 2 * p),
      };
    case 'diagonal-zoom':
      return {
        scaleMul: 1.03 + 0.17 * k * p,
        offsetX: 0.035 * k * (p - 0.5),
        offsetY: -0.025 * k * (p - 0.5),
      };
    default:
      return { scaleMul: 1, offsetX: 0, offsetY: 0 };
  }
}

export function evaluateAnnotationAtTime(
  ann: ClipAnnotation,
  localTime: number
): { x: number; y: number; w: number; h: number } {
  const kfs = ann.keyframes;
  if (!kfs || kfs.length === 0) {
    return { x: ann.x, y: ann.y, w: ann.w, h: ann.h };
  }
  const sorted = [...kfs].sort((a, b) => a.time - b.time);
  if (localTime <= sorted[0].time) {
    const k = sorted[0];
    return { x: k.x, y: k.y, w: k.w, h: k.h };
  }
  if (localTime >= sorted[sorted.length - 1].time) {
    const k = sorted[sorted.length - 1];
    return { x: k.x, y: k.y, w: k.w, h: k.h };
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (localTime >= a.time && localTime <= b.time) {
      const span = Math.max(0.0001, b.time - a.time);
      const t = (localTime - a.time) / span;
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        w: a.w + (b.w - a.w) * t,
        h: a.h + (b.h - a.h) * t,
      };
    }
  }
  return { x: ann.x, y: ann.y, w: ann.w, h: ann.h };
}

export function upsertAnnotationKeyframe(
  ann: ClipAnnotation,
  localTime: number,
  rect: { x: number; y: number; w: number; h: number }
): ClipAnnotation {
  const t = Math.max(0, Number(localTime.toFixed(3)));
  const existing = [...(ann.keyframes || [])];
  const idx = existing.findIndex((k) => Math.abs(k.time - t) < 0.08);
  const pt: AnnotationKeyframe = {
    time: idx >= 0 ? existing[idx].time : t,
    x: Number(rect.x.toFixed(4)),
    y: Number(rect.y.toFixed(4)),
    w: Number(rect.w.toFixed(4)),
    h: Number(rect.h.toFixed(4)),
  };
  if (idx >= 0) existing[idx] = pt;
  else existing.push(pt);
  existing.sort((a, b) => a.time - b.time);
  return { ...ann, keyframes: existing };
}

export function measureSamplesRmsDb(samples: Float32Array): number {
  if (samples.length === 0) return -60;
  let sumSq = 0;
  let activeCount = 0;
  // Gate out near-silence below -50 dB so pauses don't skew speech loudness
  const gateThreshold = 0.00316;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i];
    if (Math.abs(v) > gateThreshold) {
      sumSq += v * v;
      activeCount++;
    }
  }
  if (activeCount < 32) {
    for (let i = 0; i < samples.length; i++) {
      sumSq += samples[i] * samples[i];
    }
    activeCount = samples.length;
  }
  const rms = Math.sqrt(sumSq / Math.max(1, activeCount));
  if (rms <= 1e-6) return -60;
  return Number((20 * Math.log10(rms)).toFixed(2));
}

export function computeLoudnessMatchVolume(measuredDb: number, targetDb = -16): number {
  if (!Number.isFinite(measuredDb) || measuredDb <= -58) return 1;
  const gainDb = targetDb - measuredDb;
  const linear = Math.pow(10, gainDb / 20);
  return Number(Math.max(0.2, Math.min(2, linear)).toFixed(2));
}

/**
 * Separates a video clip's audio onto a grouped Audio track clip (or finds an existing
 * grouped audio sibling) and applies J-Cut (audioLeadSec > 0) / L-Cut (audioTrailSec > 0)
 * while maintaining sample-accurate lip-sync.
 */
export function applyJCutLCut(params: {
  clips: TimelineClip[];
  tracks: TimelineTrack[];
  videoClipId: string;
  audioLeadSec: number; // positive = audio starts earlier than video (J-Cut)
  audioTrailSec: number; // positive = audio ends later than video (L-Cut)
  idFactory?: (prefix: string) => string;
}): { clips: TimelineClip[]; tracks: TimelineTrack[]; audioClipId: string | null } {
  const {
    clips,
    tracks,
    videoClipId,
    audioLeadSec,
    audioTrailSec,
    idFactory = (p) => `${p}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  } = params;

  const vClip = clips.find((c) => c.id === videoClipId);
  if (!vClip || !vClip.mediaId) {
    return { clips, tracks, audioClipId: null };
  }

  let nextTracks = tracks;
  let audioTrack = tracks.find((t) => t.type === 'audio');
  if (!audioTrack) {
    const added = addTimelineTrack(tracks, 'audio', () => idFactory('trk'));
    nextTracks = added.tracks;
    audioTrack = added.createdTrack;
  }

  const speed = Math.max(0.25, vClip.speed || 1);
  const maxLeadByTimeline = vClip.startTime;
  const maxLeadBySource = vClip.trimStart / speed;
  const actualLead = Math.max(-vClip.duration * 0.5, Math.min(audioLeadSec, maxLeadByTimeline, maxLeadBySource));

  const maxSourceTail =
    vClip.sourceDuration > 0
      ? Math.max(0, (vClip.sourceDuration - (vClip.trimStart + vClip.duration * speed)) / speed)
      : 60;
  const actualTrail = Math.max(-vClip.duration * 0.5, Math.min(audioTrailSec, maxSourceTail));

  const nextAudioStart = Number(Math.max(0, vClip.startTime - actualLead).toFixed(3));
  const nextAudioTrimStart = Number(Math.max(0, vClip.trimStart - actualLead * speed).toFixed(3));
  const rawAudioDuration = vClip.duration + actualLead + actualTrail;
  const nextAudioDuration = Number(Math.max(MIN_CLIP_DURATION, rawAudioDuration).toFixed(3));

  const groupId = vClip.groupId || idFactory('grp');

  // Check if a grouped audio sibling already exists
  const existingAudio = clips.find(
    (c) => c.id !== vClip.id && c.trackType === 'audio' && c.groupId && c.groupId === vClip.groupId
  );

  if (existingAudio) {
    const updatedClips = clips.map((c) => {
      if (c.id === vClip.id) {
        return { ...c, muted: true, groupId };
      }
      if (c.id === existingAudio.id) {
        return {
          ...c,
          startTime: nextAudioStart,
          duration: nextAudioDuration,
          trimStart: nextAudioTrimStart,
          groupId,
        };
      }
      return c;
    });
    return { clips: updatedClips, tracks: nextTracks, audioClipId: existingAudio.id };
  }

  // Extract new grouped audio clip on dedicated audio track if existing track overlaps or use audioTrack
  const hasOverlapOnAudio1 = clips.some(
    (c) =>
      c.trackId === audioTrack!.id &&
      nextAudioStart < c.startTime + c.duration - 0.01 &&
      nextAudioStart + nextAudioDuration > c.startTime + 0.01
  );
  if (hasOverlapOnAudio1) {
    const extraTrack = addTimelineTrack(nextTracks, 'audio', () => idFactory('trk'));
    nextTracks = extraTrack.tracks;
    audioTrack = extraTrack.createdTrack;
  }

  const audioClipId = idFactory('aud');
  const newAudioClip: TimelineClip = {
    id: audioClipId,
    trackId: audioTrack.id,
    trackType: 'audio',
    mediaId: vClip.mediaId,
    groupId,
    name: `${vClip.name} (Audio)`,
    startTime: nextAudioStart,
    duration: nextAudioDuration,
    trimStart: nextAudioTrimStart,
    sourceDuration: vClip.sourceDuration,
    speed: vClip.speed,
    volume: vClip.muted ? 1 : vClip.volume,
    muted: false,
    fadeIn: Math.max(0.15, vClip.fadeIn),
    fadeOut: Math.max(0.15, vClip.fadeOut),
    transitionIn: 'none',
    transitionDuration: 0,
    filter: 'none',
    adjustments: createDefaultAdjustments(),
    transform: createDefaultTransform(),
    audioDsp: vClip.audioDsp ? structuredClone(vClip.audioDsp) : createDefaultAudioDsp(),
    audioRole: vClip.audioRole || 'dialogue',
    loudnessDb: vClip.loudnessDb,
  };

  const updatedClips = [
    ...clips.map((c) => (c.id === vClip.id ? { ...c, muted: true, groupId } : c)),
    newAudioClip,
  ];

  return { clips: updatedClips, tracks: nextTracks, audioClipId };
}

function easeOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 3);
}

export function formatDocChartNumber(
  value: number,
  decimals = 0,
  prefix = '',
  suffix = ''
): string {
  const safeDec = Math.max(0, Math.min(3, Math.round(decimals)));
  const factor = Math.pow(10, safeDec);
  const rounded = Math.round(value * factor) / factor;
  const formatted = rounded.toLocaleString('en-US', {
    minimumFractionDigits: safeDec,
    maximumFractionDigits: safeDec,
  });
  return `${prefix}${formatted}${suffix}`;
}

export function evaluateDocChartState(
  cfg: DocChartConfig,
  elapsedSec: number,
  durationSec: number,
  previewSnap = false
): {
  introAlpha: number;
  countProgress: number;
  displayValue: number;
  formattedValue: string;
  itemProgresses: number[];
} {
  const safeDur = Math.max(0.5, durationSec);
  const t = Math.max(0, elapsedSec);
  const isAtZeroPreview = previewSnap && t <= 0.001;
  const introAlpha = isAtZeroPreview
    ? 1
    : Math.min(1, t / Math.min(0.35, safeDur * 0.25)) *
      (t > safeDur - 0.25 ? Math.max(0, (safeDur - t) / 0.25) : 1);

  const countWindow = Math.max(0.4, Math.min(safeDur * 0.72, 2.6));
  const rawProgress = isAtZeroPreview ? 1 : Math.min(1, t / countWindow);
  const countProgress = easeOutCubic(rawProgress);

  const startVal = Number.isFinite(cfg.startValue) ? cfg.startValue : 0;
  const targetVal = Number.isFinite(cfg.value) ? cfg.value : 0;
  const displayValue = startVal + (targetVal - startVal) * countProgress;
  const formattedValue = formatDocChartNumber(
    displayValue,
    cfg.decimals ?? 0,
    cfg.prefix || '',
    cfg.suffix || ''
  );

  const count = Math.max(1, cfg.items?.length || 1);
  const itemProgresses = (cfg.items || []).map((_, idx) => {
    if (isAtZeroPreview) return 1;
    const stagger = (idx / Math.max(1, count)) * 0.28;
    const localP = Math.max(0, Math.min(1, (rawProgress - stagger) / Math.max(0.25, 1 - stagger)));
    return easeOutCubic(localP);
  });

  return {
    introAlpha: Math.max(0, Math.min(1, introAlpha)),
    countProgress,
    displayValue,
    formattedValue,
    itemProgresses,
  };
}

export function evaluateNewspaperAnimation(
  cfg: DocNewspaperConfig,
  elapsedSec: number,
  durationSec: number,
  previewSnap = false
): {
  introAlpha: number;
  zoomScale: number;
  panY: number;
  highlightProgress: number;
} {
  const safeDur = Math.max(0.5, durationSec);
  const t = Math.max(0, elapsedSec);
  const isAtZeroPreview = previewSnap && t <= 0.001;

  const introAlpha = isAtZeroPreview
    ? 1
    : Math.min(1, t / 0.35) * (t > safeDur - 0.3 ? Math.max(0, (safeDur - t) / 0.3) : 1);

  const fullP = isAtZeroPreview ? 0.65 : smoothEaseInOut(Math.min(1, t / safeDur));
  const zoomMax = Math.max(1, Math.min(1.5, cfg.zoomIntensity ?? 1.18));
  const zoomScale = 1 + (zoomMax - 1) * fullP;
  const panY = (0.5 - fullP) * 14;

  const hlDelay = 0.28;
  const hlDur = Math.max(0.45, Math.min(1.3, safeDur * 0.38));
  const highlightProgress = isAtZeroPreview
    ? 1
    : easeOutCubic(Math.max(0, Math.min(1, (t - hlDelay) / hlDur)));

  return {
    introAlpha: Math.max(0, Math.min(1, introAlpha)),
    zoomScale,
    panY,
    highlightProgress,
  };
}

export function evaluateSplitComparePosition(
  cfg: DocSplitCompareConfig,
  elapsedSec: number,
  durationSec: number,
  previewSnap = false
): number {
  const target = Math.max(0.08, Math.min(0.92, cfg.splitPosition ?? 0.5));
  if (!cfg.animateWipe) return target;
  const t = Math.max(0, elapsedSec);
  if (previewSnap && t <= 0.001) return target;

  const safeDur = Math.max(0.6, durationSec);
  const p = smoothEaseInOut(Math.min(1, t / Math.max(0.5, safeDur * 0.72)));
  return 0.14 + (target - 0.14) * p;
}

