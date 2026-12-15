import { ArrayBufferTarget, Muxer } from 'webm-muxer';
import type { MediaAsset, ProjectDocument } from '../types/editor';
import { buildAudioDspChain, computeEffectiveClipAudioGain } from './audioDsp';
import { type MediaElementCache, renderProjectFrame } from '../utils/compositor';
import { computeMediaSyncDecision } from '../utils/playbackSync';
import { evaluateClipSpeedAtTime, integrateSpeedRampSourceTime } from '../utils/speedRamp';
import { getCanvasDimensions, getExportDimensions } from '../utils/timecode';
import { getSourceTimeForClip, getTimelineDuration } from '../utils/timeline';

export type ExportFormatOption = 'webm-vp8' | 'webm-vp9' | 'mp4-auto';
export type ExportQualityOption = 'standard' | 'high' | 'ultra';

export interface ExportOptions {
  project: ProjectDocument;
  mediaMap: Map<string, MediaAsset>;
  elementCache: MediaElementCache;
  blobUrlMap: Map<string, string>;
  resolution?: '720p' | '1080p' | '4k';
  resolutionScale?: number;
  fpsOverride?: 24 | 30 | 60;
  format?: ExportFormatOption;
  quality?: ExportQualityOption;
  onProgress: (percent: number, statusText: string) => void;
  signal?: AbortSignal;
}

function getTargetBitrate(
  quality: ExportQualityOption = 'high',
  width: number,
  height: number
): number {
  const is4k = width * height >= 3000 * 1600;
  const base =
    quality === 'ultra' ? 12_000_000 : quality === 'high' ? 6_000_000 : 3_000_000;
  return is4k ? Math.round(base * 1.5) : base;
}

async function seekVideoTo(vid: HTMLVideoElement, targetTime: number, timeoutMs = 250): Promise<void> {
  const clamped =
    Number.isFinite(vid.duration) && vid.duration > 0
      ? Math.max(0, Math.min(vid.duration - 0.02, targetTime))
      : Math.max(0, targetTime);

  if (Math.abs(vid.currentTime - clamped) <= 0.015 && vid.readyState >= 2) {
    return;
  }

  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      vid.removeEventListener('seeked', finish);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, timeoutMs);
    vid.addEventListener('seeked', finish, { once: true });
    try {
      vid.currentTime = clamped;
    } catch {
      finish();
    }
  });
}

async function mixProjectAudioOffline(
  project: ProjectDocument,
  blobUrlMap: Map<string, string>,
  totalDuration: number
): Promise<AudioBuffer | null> {
  const anySolo = project.tracks.some((t) => Boolean(t.solo));
  const mutedTrackIds = new Set(
    project.tracks
      .filter((t) => t.muted || (anySolo && !t.solo))
      .map((t) => t.id)
  );
  const audioClips = project.clips.filter(
    (c) =>
      (c.trackType === 'audio' || c.trackType === 'main' || c.trackType === 'overlay') &&
      !c.muted &&
      !mutedTrackIds.has(c.trackId) &&
      c.mediaId &&
      c.volume > 0.001
  );
  if (audioClips.length === 0) return null;

  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  if (!OfflineCtx) return null;

  const sampleRate = 48000;
  const totalSamples = Math.max(sampleRate, Math.ceil(totalDuration * sampleRate));
  const offlineCtx = new OfflineCtx(2, totalSamples, sampleRate);
  let attachedCount = 0;

  for (const aClip of audioClips) {
    const url = aClip.mediaId ? blobUrlMap.get(aClip.mediaId) : undefined;
    if (!url) continue;
    try {
      const res = await fetch(url);
      const arr = await res.arrayBuffer();
      let decoded = await offlineCtx.decodeAudioData(arr);

      if (aClip.reverse) {
        const revBuf = offlineCtx.createBuffer(
          decoded.numberOfChannels,
          decoded.length,
          decoded.sampleRate
        );
        for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
          const srcData = decoded.getChannelData(ch);
          const dstData = revBuf.getChannelData(ch);
          for (let i = 0, n = srcData.length; i < n; i++) {
            dstData[i] = srcData[n - 1 - i];
          }
        }
        decoded = revBuf;
      }

      const src = offlineCtx.createBufferSource();
      src.buffer = decoded;
      const hasRamp = Boolean(aClip.speedRamp && aClip.speedRamp.preset !== 'none');
      if (hasRamp) {
        const rateSteps = Math.max(4, Math.ceil(aClip.duration / 0.05));
        const rateCurve = new Float32Array(rateSteps + 1);
        for (let i = 0; i <= rateSteps; i++) {
          rateCurve[i] = evaluateClipSpeedAtTime(aClip, (i / rateSteps) * aClip.duration);
        }
        src.playbackRate.setValueCurveAtTime(
          rateCurve,
          aClip.startTime,
          Math.max(0.05, aClip.duration)
        );
      } else {
        src.playbackRate.value = Math.max(0.25, aClip.speed || 1);
      }

      const chain = buildAudioDspChain(offlineCtx, aClip.audioDsp);
      src.connect(chain.input);
      chain.output.connect(offlineCtx.destination);

      const sampleSteps = Math.max(2, Math.ceil(aClip.duration / 0.05));
      const curve = new Float32Array(sampleSteps + 1);
      for (let i = 0; i <= sampleSteps; i++) {
        const t = aClip.startTime + (i / sampleSteps) * aClip.duration;
        curve[i] = computeEffectiveClipAudioGain(aClip, project.clips, project.tracks, t, false);
      }
      chain.output.gain.setValueCurveAtTime(
        curve,
        aClip.startTime,
        Math.max(0.05, aClip.duration)
      );

      if (aClip.reverse) {
        const srcSpan = Math.max(0.05, aClip.duration * (aClip.speed || 1));
        const offsetInReversed = Math.max(0, decoded.duration - (aClip.trimStart + srcSpan));
        src.start(aClip.startTime, offsetInReversed, srcSpan);
      } else {
        const sourceEnd = integrateSpeedRampSourceTime(aClip, aClip.startTime + aClip.duration);
        const sourceSpan = Math.max(0.05, sourceEnd - aClip.trimStart);
        src.start(aClip.startTime, aClip.trimStart, sourceSpan);
      }
      attachedCount++;
    } catch {
      // Ignore unreadable audio track during offline mix
    }
  }

  if (attachedCount === 0) return null;
  return await offlineCtx.startRendering();
}

async function encodeWithWebCodecs(
  opts: ExportOptions,
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  fps: number,
  totalDuration: number
): Promise<{ blob: Blob; ext: string } | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return null;
  }

  const targetBitrate = getTargetBitrate(opts.quality, width, height);
  let videoCodec: 'vp8' | 'vp09.00.10.08' = opts.format === 'webm-vp9' ? 'vp09.00.10.08' : 'vp8';
  let muxerVideoCodec: 'V_VP8' | 'V_VP9' = opts.format === 'webm-vp9' ? 'V_VP9' : 'V_VP8';
  try {
    const primarySupport = await VideoEncoder.isConfigSupported({
      codec: videoCodec,
      width,
      height,
      bitrate: targetBitrate,
      framerate: fps,
    });
    if (!primarySupport.supported) {
      const altCodec: 'vp8' | 'vp09.00.10.08' =
        videoCodec === 'vp8' ? 'vp09.00.10.08' : 'vp8';
      const altMuxer: 'V_VP8' | 'V_VP9' = altCodec === 'vp8' ? 'V_VP8' : 'V_VP9';
      const altSupport = await VideoEncoder.isConfigSupported({
        codec: altCodec,
        width,
        height,
        bitrate: targetBitrate,
        framerate: fps,
      });
      if (!altSupport.supported) return null;
      videoCodec = altCodec;
      muxerVideoCodec = altMuxer;
    }
  } catch {
    return null;
  }

  const { project, mediaMap, elementCache, blobUrlMap, onProgress, signal } = opts;

  onProgress(3, 'Preparing audio & canvas...');
  let mixedAudio: AudioBuffer | null = null;
  let canEncodeAudio = false;
  if (typeof AudioEncoder !== 'undefined' && typeof AudioData !== 'undefined') {
    try {
      const audioCheck = await AudioEncoder.isConfigSupported({
        codec: 'opus',
        numberOfChannels: 2,
        sampleRate: 48000,
        bitrate: 128_000,
      });
      if (audioCheck.supported) {
        mixedAudio = await mixProjectAudioOffline(project, blobUrlMap, totalDuration);
        canEncodeAudio = Boolean(mixedAudio);
      }
    } catch {
      mixedAudio = null;
      canEncodeAudio = false;
    }
  }

  if (signal?.aborted) {
    throw new Error('Export cancelled');
  }

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: muxerVideoCodec,
      width,
      height,
      frameRate: fps,
    },
    ...(canEncodeAudio
      ? {
          audio: {
            codec: 'A_OPUS',
            numberOfChannels: 2,
            sampleRate: 48000,
          },
        }
      : {}),
    firstTimestampBehavior: 'offset',
  });

  let encoderError: Error | null = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error('Video encoding error');
    },
  });

  videoEncoder.configure({
    codec: videoCodec,
    width,
    height,
    bitrate: targetBitrate,
    framerate: fps,
    latencyMode: 'quality',
  });

  let audioEncoder: AudioEncoder | null = null;
  if (canEncodeAudio && mixedAudio) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (err) => {
        encoderError = err instanceof Error ? err : new Error('Audio encoding error');
      },
    });
    audioEncoder.configure({
      codec: 'opus',
      numberOfChannels: 2,
      sampleRate: 48000,
      bitrate: 128_000,
    });

    const left = mixedAudio.getChannelData(0);
    const right = mixedAudio.numberOfChannels > 1 ? mixedAudio.getChannelData(1) : left;
    const chunkSize = 960;
    for (let offset = 0; offset < mixedAudio.length; offset += chunkSize) {
      const frames = Math.min(chunkSize, mixedAudio.length - offset);
      const planar = new Float32Array(frames * 2);
      planar.set(left.subarray(offset, offset + frames), 0);
      planar.set(right.subarray(offset, offset + frames), frames);
      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate: 48000,
        numberOfFrames: frames,
        numberOfChannels: 2,
        timestamp: Math.round((offset / 48000) * 1_000_000),
        data: planar,
      });
      audioEncoder.encode(audioData);
      audioData.close();
    }
  }

  const totalFrames = Math.max(1, Math.round(totalDuration * fps));
  const frameDurationUs = Math.round(1_000_000 / fps);
  let lastYieldTs = performance.now();

  try {
    for (let i = 0; i < totalFrames; i++) {
      if (signal?.aborted) {
        throw new Error('Export cancelled');
      }
      if (encoderError) {
        throw encoderError;
      }

      const t = Math.min(totalDuration, i / fps);

      const activeVideoClips = project.clips.filter(
        (c) =>
          (c.trackType === 'main' || c.trackType === 'overlay') &&
          c.mediaId &&
          t >= c.startTime &&
          t < c.startTime + c.duration &&
          elementCache.videos.has(c.mediaId)
      );
      if (activeVideoClips.length > 0) {
        await Promise.all(
          activeVideoClips.map(async (clip) => {
            const vid = clip.mediaId ? elementCache.videos.get(clip.mediaId) : undefined;
            if (vid) {
              vid.muted = true;
              await seekVideoTo(vid, getSourceTimeForClip(clip, t), 180);
            }
          })
        );
      }

      renderProjectFrame({
        ctx,
        width,
        height,
        backgroundColor: project.backgroundColor,
        canvasBlur: project.canvasBlur ?? 0,
        tracks: project.tracks,
        clips: project.clips,
        mediaMap,
        elementCache,
        time: t,
        showSelectionGuides: false,
      });

      const timestampUs = Math.round((i * 1_000_000) / fps);
      const vFrame = new VideoFrame(canvas, {
        timestamp: timestampUs,
        duration: frameDurationUs,
      });
      videoEncoder.encode(vFrame, { keyFrame: i % (fps * 2) === 0 });
      vFrame.close();

      const now = performance.now();
      if (i % 15 === 0 || now - lastYieldTs >= 70 || i === totalFrames - 1) {
        lastYieldTs = now;
        const pct = Math.min(95, Math.round(((i + 1) / totalFrames) * 88) + 4);
        onProgress(pct, `Rendering ${t.toFixed(1)}s / ${totalDuration.toFixed(1)}s`);
        await new Promise((r) => setTimeout(r, 0));
      }

      if (videoEncoder.encodeQueueSize >= 120) {
        await videoEncoder.flush();
        if (signal?.aborted) throw new Error('Export cancelled');
        if (encoderError) throw encoderError;
      }
    }

    onProgress(98, 'Finalizing WebM container...');
    await videoEncoder.flush();
    if (audioEncoder) {
      await audioEncoder.flush();
    }
    muxer.finalize();

    const blob = new Blob([target.buffer], { type: 'video/webm' });
    onProgress(100, 'Export complete');
    return { blob, ext: 'webm' };
  } finally {
    try {
      if (videoEncoder.state !== 'closed') videoEncoder.close();
    } catch {
      // ignore
    }
    try {
      if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close();
    } catch {
      // ignore
    }
  }
}

export async function exportProjectToVideo(opts: ExportOptions): Promise<{ blob: Blob; ext: string }> {
  const {
    project,
    mediaMap,
    elementCache,
    blobUrlMap,
    resolution,
    resolutionScale = 1,
    fpsOverride,
    format = 'webm-vp8',
    quality = 'high',
    onProgress,
    signal,
  } = opts;

  const totalDuration = Math.max(0.5, getTimelineDuration(project.clips));
  const resolvedDims = resolution
    ? getExportDimensions(project.aspectRatio, resolution)
    : (() => {
        const baseDims = getCanvasDimensions(project.aspectRatio);
        return {
          width: Math.max(2, Math.round((baseDims.width * resolutionScale) / 2) * 2),
          height: Math.max(2, Math.round((baseDims.height * resolutionScale) / 2) * 2),
        };
      })();
  const { width, height } = resolvedDims;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  if (!ctx) throw new Error('Unable to initialize export canvas');

  const fps = fpsOverride || Math.min(60, Math.max(15, project.fps || 30));

  for (const vid of elementCache.videos.values()) {
    try {
      vid.pause();
      vid.muted = true;
    } catch {
      // ignore
    }
  }

  const initialVideoClips = project.clips.filter(
    (c) => (c.trackType === 'main' || c.trackType === 'overlay') && c.mediaId && c.startTime <= 0.6
  );
  await Promise.all(
    initialVideoClips.map(async (clip) => {
      const vid = clip.mediaId ? elementCache.videos.get(clip.mediaId) : undefined;
      if (vid) {
        await seekVideoTo(vid, getSourceTimeForClip(clip, clip.startTime), 450);
      }
    })
  );

  // Use WebCodecs for WebM formats (frame-exact) unless user specifically tries native MP4 MediaRecorder
  const tryMp4MediaRecorder =
    format === 'mp4-auto' &&
    typeof MediaRecorder !== 'undefined' &&
    (MediaRecorder.isTypeSupported('video/mp4;codecs=avc1,mp4a.40.2') ||
      MediaRecorder.isTypeSupported('video/mp4'));

  if (!tryMp4MediaRecorder) {
    const webCodecsResult = await encodeWithWebCodecs(
      opts,
      canvas,
      ctx,
      width,
      height,
      fps,
      totalDuration
    );
    if (webCodecsResult) {
      return webCodecsResult;
    }
  }

  renderProjectFrame({
    ctx,
    width,
    height,
    backgroundColor: project.backgroundColor,
    canvasBlur: project.canvasBlur ?? 0,
    tracks: project.tracks,
    clips: project.clips,
    mediaMap,
    elementCache,
    time: 0,
    showSelectionGuides: false,
  });

  const stream = canvas.captureStream(fps);

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  let audioCtx: AudioContext | null = null;
  const audioSources: AudioBufferSourceNode[] = [];
  const dspDisposables: Array<() => void> = [];

  try {
    const mutedTrackIds = new Set(project.tracks.filter((t) => t.muted).map((t) => t.id));
    const audioClips = project.clips.filter(
      (c) =>
        (c.trackType === 'audio' || c.trackType === 'main' || c.trackType === 'overlay') &&
        !c.muted &&
        !mutedTrackIds.has(c.trackId) &&
        c.mediaId &&
        c.volume > 0.001
    );
    if (audioClips.length > 0 && AudioCtx) {
      audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }
      const dest = audioCtx.createMediaStreamDestination();
      const baseTime = audioCtx.currentTime + 0.04;

      for (const aClip of audioClips) {
        const url = aClip.mediaId ? blobUrlMap.get(aClip.mediaId) : undefined;
        if (!url) continue;
        try {
          const res = await fetch(url);
          const arr = await res.arrayBuffer();
          const decoded = await audioCtx.decodeAudioData(arr);
          const src = audioCtx.createBufferSource();
          src.buffer = decoded;
          src.playbackRate.value = Math.max(0.25, aClip.speed || 1);

          const chain = buildAudioDspChain(audioCtx, aClip.audioDsp);
          dspDisposables.push(chain.dispose);
          src.connect(chain.input);
          chain.output.connect(dest);

          const sampleSteps = Math.max(2, Math.ceil(aClip.duration / 0.05));
          const curve = new Float32Array(sampleSteps + 1);
          for (let i = 0; i <= sampleSteps; i++) {
            const t = aClip.startTime + (i / sampleSteps) * aClip.duration;
            curve[i] = computeEffectiveClipAudioGain(
              aClip,
              project.clips,
              project.tracks,
              t,
              false
            );
          }
          chain.output.gain.setValueCurveAtTime(
            curve,
            baseTime + aClip.startTime,
            Math.max(0.05, aClip.duration)
          );

          src.start(
            baseTime + aClip.startTime,
            aClip.trimStart,
            aClip.duration * (aClip.speed || 1)
          );
          audioSources.push(src);
        } catch {
          // Ignore unreadable audio track during export
        }
      }

      dest.stream.getAudioTracks().forEach((track) => stream.addTrack(track));
    }
  } catch {
    // Proceed with video-only export if audio mixing fails
  }

  const hasAudio = stream.getAudioTracks().length > 0;
  const mimeCandidates =
    format === 'mp4-auto'
      ? [
          'video/mp4;codecs=avc1,mp4a.40.2',
          'video/mp4',
          'video/webm;codecs=vp9,opus',
          'video/webm;codecs=vp8,opus',
          'video/webm',
        ]
      : hasAudio
        ? format === 'webm-vp9'
          ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
          : ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm']
        : format === 'webm-vp9'
          ? ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
          : ['video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm'];
  const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
  const isMp4 = mimeType.startsWith('video/mp4');
  const recorder = mimeType
    ? new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: getTargetBitrate(quality, width, height),
      })
    : new MediaRecorder(stream);

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const stopped = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
    };
    recorder.onerror = () => reject(new Error('MediaRecorder encoding error'));
  });

  recorder.start(250);
  onProgress(2, 'Rendering smooth video...');

  const startWall = performance.now();
  let lastProgressTs = startWall;
  let rafId = 0;

  try {
    await new Promise<void>((resolve, reject) => {
      let aborted = false;
      const onAbort = () => {
        aborted = true;
        cancelAnimationFrame(rafId);
        reject(new Error('Export cancelled'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      const loop = (now: number) => {
        if (aborted) return;

        const elapsedSec = (now - startWall) / 1000;
        const t = Math.min(totalDuration, elapsedSec);

        for (const clip of project.clips) {
          if (clip.trackType !== 'main' && clip.trackType !== 'overlay') continue;
          if (!clip.mediaId) continue;
          const vid = elementCache.videos.get(clip.mediaId);
          if (!vid) continue;

          const decision = computeMediaSyncDecision({
            clip,
            timelineTime: t,
            isPlaying: true,
            currentMediaTime: vid.currentTime,
            mediaDuration: vid.duration || clip.sourceDuration || 0,
            isMediaPaused: vid.paused,
            isMediaSeeking: vid.seeking,
          });

          vid.muted = true;
          const instSpeed = evaluateClipSpeedAtTime(clip, Math.max(0, t - clip.startTime));
          vid.playbackRate = Math.max(0.25, Math.min(4, instSpeed));

          if (decision.shouldSeek) {
            try {
              vid.currentTime = decision.targetSourceTime;
            } catch {
              // ignore before ready
            }
          }
          if (decision.shouldPlay) {
            vid.play().catch(() => {});
          } else if (decision.shouldPause) {
            vid.pause();
          }
        }

        renderProjectFrame({
          ctx,
          width,
          height,
          backgroundColor: project.backgroundColor,
          canvasBlur: project.canvasBlur ?? 0,
          tracks: project.tracks,
          clips: project.clips,
          mediaMap,
          elementCache,
          time: t,
          showSelectionGuides: false,
        });

        if (now - lastProgressTs >= 140 || elapsedSec >= totalDuration) {
          lastProgressTs = now;
          const pct = Math.min(98, Math.round((t / totalDuration) * 96) + 2);
          onProgress(pct, `Rendering ${t.toFixed(1)}s / ${totalDuration.toFixed(1)}s`);
        }

        if (elapsedSec >= totalDuration) {
          signal?.removeEventListener('abort', onAbort);
          resolve();
          return;
        }

        rafId = requestAnimationFrame(loop);
      };

      rafId = requestAnimationFrame(loop);
    });
  } finally {
    cancelAnimationFrame(rafId);
    for (const vid of elementCache.videos.values()) {
      try {
        vid.pause();
      } catch {
        // ignore
      }
    }
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    audioSources.forEach((s) => {
      try {
        s.stop();
      } catch {
        // ignore
      }
    });
    dspDisposables.forEach((fn) => fn());
    if (audioCtx) {
      try {
        await audioCtx.close();
      } catch {
        // ignore
      }
    }
  }

  const blob = await stopped;
  onProgress(100, 'Export complete');
  return { blob, ext: isMp4 ? 'mp4' : 'webm' };
}
