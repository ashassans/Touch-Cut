import type { MediaAsset, StockVideoHit } from '../types/editor';
import { analyzeAudioSamples } from '../utils/audioSync';
import { drawProceduralScene } from '../utils/compositor';
import { saveMediaAssetToDb } from './storageDb';

export interface SynthAudioPreset {
  id: string;
  name: string;
  bpm: number;
  duration: number;
  style: 'lofi' | 'synthwave' | 'cinematic' | 'trap';
}

export const SYNTH_AUDIO_PRESETS: SynthAudioPreset[] = [
  { id: 'synth-lofi', name: 'Midnight Lo-Fi Groove', bpm: 92, duration: 16, style: 'lofi' },
  { id: 'synth-wave', name: 'Neon Synthwave Drive', bpm: 120, duration: 16, style: 'synthwave' },
  { id: 'synth-cine', name: 'Cinematic Pulse Horizon', bpm: 100, duration: 16, style: 'cinematic' },
  { id: 'synth-trap', name: 'Urban 808 Beat Drop', bpm: 138, duration: 16, style: 'trap' },
];

function encodeWavFromFloat32(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([view], { type: 'audio/wav' });
}

export function generateSynthAudioAsset(preset: SynthAudioPreset): {
  asset: MediaAsset;
  blob: Blob;
} {
  const sampleRate = 22050;
  const totalSamples = Math.floor(preset.duration * sampleRate);
  const samples = new Float32Array(totalSamples);
  const beatInterval = 60 / preset.bpm;

  // Deterministic musical synthesis with clear rhythmic kick/snare/chord transients
  const chordRoots =
    preset.style === 'lofi'
      ? [220, 261.63, 196, 174.61]
      : preset.style === 'synthwave'
        ? [130.81, 164.81, 196, 146.83]
        : preset.style === 'trap'
          ? [98, 98, 116.54, 87.31]
          : [146.83, 174.61, 220, 196];

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const beatPos = t / beatInterval;
    const beatFrac = beatPos - Math.floor(beatPos);
    const beatIndex = Math.floor(beatPos);
    const barIdx = Math.floor(beatIndex / 4) % chordRoots.length;
    const root = chordRoots[barIdx];

    // Warm pad chord
    const pad =
      0.16 * Math.sin(2 * Math.PI * root * t) +
      0.1 * Math.sin(2 * Math.PI * root * 1.5 * t) +
      0.06 * Math.sin(2 * Math.PI * root * 2 * t);

    // Kick transient on every beat (stronger on 0 & 2)
    const kickEnv = Math.exp(-beatFrac * 18);
    const kickFreq = 52 + 85 * Math.exp(-beatFrac * 24);
    const kick = kickEnv * 0.55 * Math.sin(2 * Math.PI * kickFreq * (beatFrac * beatInterval));

    // Snare/clap crisp transient on beats 1 & 3
    let snare = 0;
    if (beatIndex % 2 === 1 && beatFrac < 0.25) {
      const snEnv = Math.exp(-beatFrac * 26);
      const pseudoNoise = Math.sin(i * 12.9898) * 43758.5453;
      const white = (pseudoNoise - Math.floor(pseudoNoise)) * 2 - 1;
      snare = snEnv * 0.28 * white;
    }

    samples[i] = Math.max(-0.92, Math.min(0.92, pad + kick + snare));
  }

  const analysis = analyzeAudioSamples(samples, sampleRate, 96);
  const blob = encodeWavFromFloat32(samples, sampleRate);

  const asset: MediaAsset = {
    id: preset.id,
    name: preset.name,
    mediaType: 'audio',
    source: 'synth-audio',
    duration: preset.duration,
    width: 0,
    height: 0,
    mimeType: 'audio/wav',
    waveform: analysis.waveform,
    beats: analysis.beats,
    bpm: preset.bpm,
    synthPreset: preset.id,
    createdAt: Date.now(),
  };

  return { asset, blob };
}

export function renderProceduralThumbnails(
  sceneId: string,
  palette: [string, string, string] | undefined,
  duration: number
): { thumbnailDataUrl: string; filmstrip: string[] } {
  const canvas = document.createElement('canvas');
  canvas.width = 240;
  canvas.height = 136;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { thumbnailDataUrl: '', filmstrip: [] };

  const filmstrip: string[] = [];
  const count = 5;
  for (let i = 0; i < count; i++) {
    const t = (i / Math.max(1, count - 1)) * Math.max(1, duration * 0.8);
    drawProceduralScene(ctx, sceneId, palette, canvas.width, canvas.height, t);
    filmstrip.push(canvas.toDataURL('image/jpeg', 0.72));
  }

  return {
    thumbnailDataUrl: filmstrip[1] || filmstrip[0] || '',
    filmstrip,
  };
}

export async function createProceduralMediaAsset(hit: StockVideoHit): Promise<MediaAsset> {
  const { thumbnailDataUrl, filmstrip } = renderProceduralThumbnails(
    hit.sceneId || 'ocean-sunset',
    hit.palette,
    hit.duration
  );

  const asset: MediaAsset = {
    id: `media-${hit.id}`,
    name: hit.title,
    mediaType: 'video',
    source: 'procedural',
    duration: hit.duration,
    width: hit.width,
    height: hit.height,
    mimeType: 'video/procedural',
    sceneId: hit.sceneId || 'ocean-sunset',
    palette: hit.palette,
    thumbnailDataUrl,
    filmstrip,
    createdAt: Date.now(),
  };

  await saveMediaAssetToDb(asset);
  return asset;
}

async function extractVideoMetadata(
  blob: Blob,
  fallbackDuration = 6
): Promise<{ duration: number; width: number; height: number; thumbnailDataUrl: string; filmstrip: string[] }> {
  const url = URL.createObjectURL(blob);
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('Timed out reading video metadata'));
        }
      }, 12000);
      video.onloadeddata = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve();
        }
      };
      video.onloadedmetadata = () => {
        if (video.readyState >= 2 && !settled) {
          settled = true;
          clearTimeout(timer);
          resolve();
        }
      };
      video.onerror = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error('Unable to read video metadata'));
        }
      };
      video.src = url;
      video.load();
    });

    const duration = Math.max(
      1,
      Number.isFinite(video.duration) && video.duration > 0 ? video.duration : fallbackDuration
    );
    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;

    const stripCanvas = document.createElement('canvas');
    stripCanvas.width = 128;
    stripCanvas.height = Math.max(72, Math.round((128 * height) / Math.max(1, width)));
    const stripCtx = stripCanvas.getContext('2d');

    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = 240;
    thumbCanvas.height = Math.max(135, Math.round((240 * height) / Math.max(1, width)));
    const thumbCtx = thumbCanvas.getContext('2d');

    const filmstrip: string[] = [];
    let mainThumb = '';
    if (stripCtx) {
      const sampleCount = 6;
      for (let i = 0; i < sampleCount; i++) {
        const targetTime = Math.min(Math.max(0, duration - 0.08), (i / sampleCount) * duration);
        if (Math.abs(video.currentTime - targetTime) > 0.04) {
          await new Promise<void>((res) => {
            let done = false;
            const onSeeked = () => {
              if (done) return;
              done = true;
              video.removeEventListener('seeked', onSeeked);
              res();
            };
            video.addEventListener('seeked', onSeeked);
            try {
              video.currentTime = Math.max(0, targetTime);
            } catch {
              done = true;
              video.removeEventListener('seeked', onSeeked);
              res();
            }
            setTimeout(() => {
              if (!done) {
                done = true;
                video.removeEventListener('seeked', onSeeked);
                res();
              }
            }, 280);
          });
        }
        stripCtx.drawImage(video, 0, 0, stripCanvas.width, stripCanvas.height);
        filmstrip.push(stripCanvas.toDataURL('image/jpeg', 0.65));
        if (i === 0 && thumbCtx) {
          thumbCtx.drawImage(video, 0, 0, thumbCanvas.width, thumbCanvas.height);
          mainThumb = thumbCanvas.toDataURL('image/jpeg', 0.76);
        }
      }
    }

    return {
      duration: Number(duration.toFixed(2)),
      width,
      height,
      thumbnailDataUrl: mainThumb || filmstrip[0] || '',
      filmstrip,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function cachePixabayVideoAsset(hit: StockVideoHit): Promise<MediaAsset> {
  if (hit.kind === 'procedural' || !hit.streamUrl) {
    return createProceduralMediaAsset(hit);
  }

  const resp = await fetch(hit.streamUrl);
  const ctype = (resp.headers.get('content-type') || '').toLowerCase();
  if (!resp.ok || ctype.includes('text/html')) {
    throw new Error('Stock video stream is temporarily unavailable');
  }
  const blob = await resp.blob();
  const meta = await extractVideoMetadata(blob, hit.duration);

  const asset: MediaAsset = {
    id: `media-${hit.id}`,
    name: hit.title,
    mediaType: 'video',
    source: 'pixabay',
    duration: meta.duration || hit.duration,
    width: meta.width || hit.width,
    height: meta.height || hit.height,
    mimeType: blob.type || 'video/webm',
    streamUrl: hit.streamUrl,
    thumbnailDataUrl: meta.thumbnailDataUrl || hit.thumbnailUrl,
    filmstrip: meta.filmstrip,
    createdAt: Date.now(),
  };

  await saveMediaAssetToDb(asset, blob);
  return asset;
}

export async function importLocalMediaFile(file: File): Promise<MediaAsset> {
  const id = `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const type = file.type;

  if (type.startsWith('video/')) {
    const meta = await extractVideoMetadata(file);
    const asset: MediaAsset = {
      id,
      name: file.name.replace(/\.[^.]+$/, ''),
      mediaType: 'video',
      source: 'local',
      duration: meta.duration,
      width: meta.width,
      height: meta.height,
      mimeType: type,
      thumbnailDataUrl: meta.thumbnailDataUrl,
      filmstrip: meta.filmstrip,
      createdAt: Date.now(),
    };
    await saveMediaAssetToDb(asset, file);
    return asset;
  }

  if (type.startsWith('image/')) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Failed to decode image'));
      });
      const canvas = document.createElement('canvas');
      canvas.width = 240;
      canvas.height = Math.max(135, Math.round((240 * img.naturalHeight) / Math.max(1, img.naturalWidth)));
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
      const thumb = canvas.toDataURL('image/jpeg', 0.78);

      const asset: MediaAsset = {
        id,
        name: file.name.replace(/\.[^.]+$/, ''),
        mediaType: 'image',
        source: 'local',
        duration: 5,
        width: img.naturalWidth,
        height: img.naturalHeight,
        mimeType: type,
        thumbnailDataUrl: thumb,
        filmstrip: [thumb],
        createdAt: Date.now(),
      };
      await saveMediaAssetToDb(asset, file);
      return asset;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  if (type.startsWith('audio/')) {
    const arrayBuf = await file.arrayBuffer();
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    try {
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      const channelData = decoded.getChannelData(0);
      const analysis = analyzeAudioSamples(channelData, decoded.sampleRate, 96);

      const asset: MediaAsset = {
        id,
        name: file.name.replace(/\.[^.]+$/, ''),
        mediaType: 'audio',
        source: 'local',
        duration: Number(decoded.duration.toFixed(2)),
        width: 0,
        height: 0,
        mimeType: type,
        waveform: analysis.waveform,
        beats: analysis.beats,
        bpm: analysis.bpm,
        createdAt: Date.now(),
      };
      await saveMediaAssetToDb(asset, file);
      return asset;
    } finally {
      await ctx.close();
    }
  }

  throw new Error('Unsupported media format. Please select a video, image, or audio file.');
}
