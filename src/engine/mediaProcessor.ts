import {db} from '../db/database';
import type {MediaAsset, MediaType, ThumbnailRecord} from '../types/editor';
import {uid} from '../utils/timecode';

const SUPPORTED_EXTENSIONS: Record<string, MediaType> = {
  mp4: 'video',
  webm: 'video',
  mov: 'video',
  m4v: 'video',
  jpg: 'image',
  jpeg: 'image',
  png: 'image',
  webp: 'image',
  mp3: 'audio',
  wav: 'audio',
  aac: 'audio',
  m4a: 'audio',
  ogg: 'audio',
};

const objectUrlCache = new Map<string, string>();

export function getAssetObjectUrl(asset: MediaAsset): string {
  const existing = objectUrlCache.get(asset.id);
  if (existing) return existing;
  const url = URL.createObjectURL(asset.blob);
  objectUrlCache.set(asset.id, url);
  return url;
}

export function revokeAssetObjectUrl(assetId: string): void {
  const url = objectUrlCache.get(assetId);
  if (url) {
    URL.revokeObjectURL(url);
    objectUrlCache.delete(assetId);
  }
}

export function revokeAllAssetObjectUrls(): void {
  for (const url of objectUrlCache.values()) {
    URL.revokeObjectURL(url);
  }
  objectUrlCache.clear();
}

function detectMediaType(file: File): MediaType | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (SUPPORTED_EXTENSIONS[ext]) return SUPPORTED_EXTENSIONS[ext];
  if (file.type.startsWith('video/')) return 'video';
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('audio/')) return 'audio';
  return null;
}

async function computeBlobHash(blob: Blob): Promise<string> {
  const slice = blob.slice(0, Math.min(blob.size, 2 * 1024 * 1024));
  const buf = await slice.arrayBuffer();
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuf = await crypto.subtle.digest('SHA-256', buf);
    const bytes = Array.from(new Uint8Array(hashBuf));
    return `${blob.size}-${bytes.map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 24)}`;
  }
  return `${blob.size}-${blob.type}-${Date.now()}`;
}

async function probeImage(blob: Blob): Promise<{width: number; height: number; coverDataUrl: string}> {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Browser could not decode this image file.'));
    });
    const thumbW = 320;
    const thumbH = Math.max(180, Math.round((img.naturalHeight / Math.max(1, img.naturalWidth)) * thumbW));
    const canvas = document.createElement('canvas');
    canvas.width = thumbW;
    canvas.height = Math.min(320, thumbH);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const scale = Math.max(canvas.width / img.naturalWidth, canvas.height / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      ctx.drawImage(img, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
    }
    return {
      width: img.naturalWidth,
      height: img.naturalHeight,
      coverDataUrl: canvas.toDataURL('image/jpeg', 0.8),
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function probeVideo(blob: Blob, fileName: string): Promise<{
  duration: number;
  width: number;
  height: number;
  coverDataUrl: string;
  filmstripDataUrls: string[];
  waveformPeaks?: number[];
}> {
  const url = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.preload = 'auto';
  video.muted = true;
  video.playsInline = true;
  video.src = url;

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        reject(
          new Error(
            `Timed out loading "${fileName}". This codec (such as HEVC/ProRes MOV) may not be supported by your browser.`
          )
        );
      }, 10000);
      video.onloadeddata = () => {
        window.clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timer);
        reject(
          new Error(
            `Unsupported or corrupted video format in "${fileName}". Try standard H.264 MP4 or VP8/VP9 WebM.`
          )
        );
      };
    });

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5;
    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;

    const thumbW = 320;
    const thumbH = Math.max(90, Math.round((height / Math.max(1, width)) * thumbW));
    const canvas = document.createElement('canvas');
    canvas.width = thumbW;
    canvas.height = thumbH;
    const ctx = canvas.getContext('2d');

    const frameCount = 6;
    const filmstripDataUrls: string[] = [];

    for (let i = 0; i < frameCount; i++) {
      const targetTime = Math.min(Math.max(0.05, (duration * i) / frameCount), Math.max(0.05, duration - 0.05));
      video.currentTime = targetTime;
      await new Promise<void>((res) => {
        const done = () => res();
        video.onseeked = done;
        window.setTimeout(done, 500);
      });
      if (ctx) {
        ctx.drawImage(video, 0, 0, thumbW, thumbH);
        filmstripDataUrls.push(canvas.toDataURL('image/jpeg', 0.65));
      }
    }

    const coverDataUrl = filmstripDataUrls[0] ?? '';

    let waveformPeaks: number[] | undefined;
    try {
      if (blob.size <= 35 * 1024 * 1024) {
        waveformPeaks = await extractAudioPeaks(blob);
      }
    } catch {
      // Video may have no audio track or unsupported audio codec
    }

    return {
      duration,
      width,
      height,
      coverDataUrl,
      filmstripDataUrls,
      waveformPeaks,
    };
  } finally {
    video.src = '';
    URL.revokeObjectURL(url);
  }
}

export async function extractAudioPeaks(blob: Blob, samplePoints = 96): Promise<number[]> {
  const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const arr = await blob.arrayBuffer();
    const audioBuf = await ctx.decodeAudioData(arr);
    const channel = audioBuf.getChannelData(0);
    const blockSize = Math.max(1, Math.floor(channel.length / samplePoints));
    const peaks: number[] = [];
    for (let i = 0; i < samplePoints; i++) {
      const start = i * blockSize;
      let max = 0;
      for (let j = 0; j < blockSize && start + j < channel.length; j += Math.max(1, Math.floor(blockSize / 32))) {
        const v = Math.abs(channel[start + j]);
        if (v > max) max = v;
      }
      peaks.push(Math.min(1, Number(max.toFixed(3))));
    }
    return peaks;
  } finally {
    await ctx.close();
  }
}

async function probeAudio(blob: Blob, fileName: string): Promise<{duration: number; waveformPeaks: number[]}> {
  const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const arr = await blob.arrayBuffer();
    const audioBuf = await ctx.decodeAudioData(arr);
    const channel = audioBuf.getChannelData(0);
    const samplePoints = 110;
    const blockSize = Math.max(1, Math.floor(channel.length / samplePoints));
    const peaks: number[] = [];
    for (let i = 0; i < samplePoints; i++) {
      const start = i * blockSize;
      let max = 0;
      for (let j = 0; j < blockSize && start + j < channel.length; j += Math.max(1, Math.floor(blockSize / 32))) {
        const v = Math.abs(channel[start + j]);
        if (v > max) max = v;
      }
      peaks.push(Math.min(1, Number(max.toFixed(3))));
    }
    return {
      duration: Math.max(0.2, audioBuf.duration),
      waveformPeaks: peaks,
    };
  } catch {
    throw new Error(
      `Could not decode audio "${fileName}". Ensure it is a valid MP3, WAV, OGG, or browser-supported AAC file.`
    );
  } finally {
    await ctx.close();
  }
}

export interface ImportMediaResult {
  imported: MediaAsset[];
  thumbnails: ThumbnailRecord[];
  duplicates: string[];
  errors: Array<{fileName: string; message: string}>;
}

export async function importMediaFiles(
  projectId: string,
  files: File[],
  existingAssets: MediaAsset[]
): Promise<ImportMediaResult> {
  const imported: MediaAsset[] = [];
  const thumbnails: ThumbnailRecord[] = [];
  const duplicates: string[] = [];
  const errors: Array<{fileName: string; message: string}> = [];
  const existingHashes = new Set(existingAssets.map((a) => a.hash));

  for (const file of files) {
    try {
      const mediaType = detectMediaType(file);
      if (!mediaType) {
        errors.push({
          fileName: file.name,
          message: `Unsupported file type (${file.type || file.name.split('.').pop() || 'unknown'}). Supported: MP4, WebM, MOV, JPG, PNG, WebP, MP3, WAV, AAC.`,
        });
        continue;
      }

      const hash = await computeBlobHash(file);
      if (existingHashes.has(hash)) {
        duplicates.push(file.name);
        continue;
      }
      existingHashes.add(hash);

      const assetId = uid();
      const now = Date.now();

      if (mediaType === 'image') {
        const meta = await probeImage(file);
        const asset: MediaAsset = {
          id: assetId,
          projectId,
          name: file.name,
          type: 'image',
          mimeType: file.type || 'image/png',
          size: file.size,
          duration: 5,
          width: meta.width,
          height: meta.height,
          hash,
          blob: file,
          createdAt: now,
        };
        const thumb: ThumbnailRecord = {
          id: assetId,
          projectId,
          mediaAssetId: assetId,
          coverDataUrl: meta.coverDataUrl,
          filmstripDataUrls: [meta.coverDataUrl],
          createdAt: now,
        };
        imported.push(asset);
        thumbnails.push(thumb);
      } else if (mediaType === 'video') {
        const meta = await probeVideo(file, file.name);
        const asset: MediaAsset = {
          id: assetId,
          projectId,
          name: file.name,
          type: 'video',
          mimeType: file.type || 'video/mp4',
          size: file.size,
          duration: meta.duration,
          width: meta.width,
          height: meta.height,
          hash,
          blob: file,
          waveformPeaks: meta.waveformPeaks,
          createdAt: now,
        };
        const thumb: ThumbnailRecord = {
          id: assetId,
          projectId,
          mediaAssetId: assetId,
          coverDataUrl: meta.coverDataUrl,
          filmstripDataUrls: meta.filmstripDataUrls,
          createdAt: now,
        };
        imported.push(asset);
        thumbnails.push(thumb);
      } else {
        const meta = await probeAudio(file, file.name);
        const asset: MediaAsset = {
          id: assetId,
          projectId,
          name: file.name,
          type: 'audio',
          mimeType: file.type || 'audio/mpeg',
          size: file.size,
          duration: meta.duration,
          hash,
          blob: file,
          waveformPeaks: meta.waveformPeaks,
          createdAt: now,
        };
        imported.push(asset);
      }
    } catch (err) {
      errors.push({
        fileName: file.name,
        message: err instanceof Error ? err.message : `Failed to process "${file.name}".`,
      });
    }
  }

  if (imported.length > 0) {
    await db.transaction('rw', db.mediaAssets, db.thumbnails, async () => {
      await db.mediaAssets.bulkPut(imported);
      if (thumbnails.length > 0) await db.thumbnails.bulkPut(thumbnails);
    });
  }

  return {imported, thumbnails, duplicates, errors};
}

function encodeWavFromFloat32(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return new Blob([buffer], {type: 'audio/wav'});
}

export type BuiltInSoundKind = 'ambient-pad' | 'transition-whoosh' | 'ui-chime' | 'bass-pulse';

export async function generateBuiltInSoundAsset(
  projectId: string,
  kind: BuiltInSoundKind
): Promise<MediaAsset> {
  const sampleRate = 44100;
  const durationMap: Record<BuiltInSoundKind, number> = {
    'ambient-pad': 8,
    'transition-whoosh': 1.5,
    'ui-chime': 1.2,
    'bass-pulse': 4,
  };
  const nameMap: Record<BuiltInSoundKind, string> = {
    'ambient-pad': 'Warm Horizon Pad.wav',
    'transition-whoosh': 'Cinematic Whoosh.wav',
    'ui-chime': 'Studio Bell Chime.wav',
    'bass-pulse': 'Sub Rhythm Pulse.wav',
  };

  const duration = durationMap[kind];
  const length = Math.floor(sampleRate * duration);
  const samples = new Float32Array(length);

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const envFade = Math.min(1, t / 0.08) * Math.min(1, (duration - t) / 0.15);
    if (kind === 'ambient-pad') {
      const f1 = Math.sin(2 * Math.PI * 220 * t);
      const f2 = Math.sin(2 * Math.PI * 277.18 * t) * 0.6;
      const f3 = Math.sin(2 * Math.PI * 329.63 * t) * 0.5;
      samples[i] = ((f1 + f2 + f3) / 2.2) * 0.35 * envFade;
    } else if (kind === 'transition-whoosh') {
      const noise = (Math.random() * 2 - 1) * 0.5;
      const bell = Math.exp(-Math.pow((t - duration * 0.5) / (duration * 0.25), 2));
      const sweep = Math.sin(2 * Math.PI * (80 + 400 * (t / duration)) * t) * 0.25;
      samples[i] = (noise + sweep) * bell * 0.65;
    } else if (kind === 'ui-chime') {
      const decay = Math.exp(-t * 4.5);
      samples[i] = (Math.sin(2 * Math.PI * 587.33 * t) + 0.5 * Math.sin(2 * Math.PI * 880 * t)) * 0.35 * decay;
    } else {
      const beat = (t % 0.5) < 0.22 ? Math.exp(-((t % 0.5) * 14)) : 0;
      samples[i] = Math.sin(2 * Math.PI * 65 * t) * beat * 0.6 * envFade;
    }
  }

  const blob = encodeWavFromFloat32(samples, sampleRate);
  const meta = await probeAudio(blob, nameMap[kind]);
  const asset: MediaAsset = {
    id: uid(),
    projectId,
    name: nameMap[kind],
    type: 'audio',
    mimeType: 'audio/wav',
    size: blob.size,
    duration: meta.duration,
    hash: `synth-${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    blob,
    waveformPeaks: meta.waveformPeaks,
    createdAt: Date.now(),
  };

  await db.mediaAssets.put(asset);
  return asset;
}
