import {ArrayBufferTarget as Mp4ArrayBufferTarget, Muxer as Mp4Muxer} from 'mp4-muxer';
import {ArrayBufferTarget as WebmArrayBufferTarget, Muxer as WebmMuxer} from 'webm-muxer';
import type {
  ExportFormat,
  ExportProgress,
  ExportResolution,
  ExportSettings,
  MediaAsset,
  Project,
  TimelineClip,
  TimelineTrack,
} from '../types/editor';
import {renderOfflineAudioMix} from './audioEngine';
import {TimelineCompositor} from './compositor';
import {encodeAudioBufferToWavBlob, GifStreamBuilder} from './gifAndAudioExport';

export interface CodecCapabilityReport {
  webCodecsVideoMp4: boolean;
  webCodecsAudioMp4: boolean;
  webCodecsVideoWebm: boolean;
  webCodecsAudioWebm: boolean;
  mediaRecorderWebm: boolean;
  mediaRecorderMp4: boolean;
  mp4VideoCodecString: string | null;
  webmVideoCodecString: string | null;
  support4k: boolean;
}

export function computeExportDimensions(
  project: Project,
  resolution: ExportResolution
): {width: number; height: number} {
  const shortSideMap: Record<ExportResolution, number> = {
    '720p': 720,
    '1080p': 1080,
    '1440p': 1440,
    '4k': 2160,
  };
  const targetShort = shortSideMap[resolution];
  const ratio = project.width / Math.max(1, project.height);

  let width: number;
  let height: number;
  if (project.width >= project.height) {
    height = targetShort;
    width = Math.round(targetShort * ratio);
  } else {
    width = targetShort;
    height = Math.round(targetShort / ratio);
  }
  // Video encoders require even dimensions
  width = width % 2 === 0 ? width : width + 1;
  height = height % 2 === 0 ? height : height + 1;
  return {width, height};
}

export async function probeExportCapabilities(
  width = 1920,
  height = 1080,
  fps = 30
): Promise<CodecCapabilityReport> {
  const hasWebCodecs = typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';

  let mp4VideoCodecString: string | null = null;
  let webmVideoCodecString: string | null = null;
  let webCodecsAudioMp4 = false;
  let webCodecsAudioWebm = false;
  let support4k = false;

  if (hasWebCodecs) {
    const h264Candidates = ['avc1.640028', 'avc1.4d002a', 'avc1.42001f'];
    for (const codec of h264Candidates) {
      try {
        const res = await VideoEncoder.isConfigSupported({
          codec,
          width,
          height,
          bitrate: 8_000_000,
          framerate: fps,
        });
        if (res.supported) {
          mp4VideoCodecString = codec;
          break;
        }
      } catch {
        // try next
      }
    }

    const webmCandidates = ['vp09.00.10.08', 'vp8'];
    for (const codec of webmCandidates) {
      try {
        const res = await VideoEncoder.isConfigSupported({
          codec,
          width,
          height,
          bitrate: 8_000_000,
          framerate: fps,
        });
        if (res.supported) {
          webmVideoCodecString = codec;
          break;
        }
      } catch {
        // try next
      }
    }

    try {
      const res4k = await VideoEncoder.isConfigSupported({
        codec: mp4VideoCodecString || webmVideoCodecString || 'vp8',
        width: 3840,
        height: 2160,
        bitrate: 24_000_000,
        framerate: 30,
      });
      support4k = Boolean(res4k.supported);
    } catch {
      support4k = false;
    }

    if (typeof AudioEncoder !== 'undefined') {
      try {
        const aac = await AudioEncoder.isConfigSupported({
          codec: 'mp4a.40.2',
          sampleRate: 48000,
          numberOfChannels: 2,
          bitrate: 192_000,
        });
        webCodecsAudioMp4 = Boolean(aac.supported);
      } catch {
        webCodecsAudioMp4 = false;
      }

      try {
        const opus = await AudioEncoder.isConfigSupported({
          codec: 'opus',
          sampleRate: 48000,
          numberOfChannels: 2,
          bitrate: 160_000,
        });
        webCodecsAudioWebm = Boolean(opus.supported);
      } catch {
        webCodecsAudioWebm = false;
      }
    }
  }

  const mediaRecorderWebm =
    typeof MediaRecorder !== 'undefined' &&
    (MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus') ||
      MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus') ||
      MediaRecorder.isTypeSupported('video/webm'));

  const mediaRecorderMp4 =
    typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/mp4');

  return {
    webCodecsVideoMp4: Boolean(mp4VideoCodecString),
    webCodecsAudioMp4,
    webCodecsVideoWebm: Boolean(webmVideoCodecString),
    webCodecsAudioWebm,
    mediaRecorderWebm,
    mediaRecorderMp4,
    mp4VideoCodecString,
    webmVideoCodecString,
    support4k,
  };
}

export interface ExportResult {
  blob: Blob;
  mimeType: string;
  extension: ExportFormat;
  engineUsed: 'webcodecs' | 'mediarecorder' | 'wav' | 'gif';
}

export async function exportTimelineVideo(params: {
  project: Project;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  assetsById: Map<string, MediaAsset>;
  settings: ExportSettings;
  timelineDuration: number;
  signal: AbortSignal;
  onProgress: (p: ExportProgress) => void;
}): Promise<ExportResult> {
  const {project, tracks, clips, assetsById, settings, timelineDuration, signal, onProgress} = params;
  const startTimeMs = performance.now();
  const duration = Math.max(0.5, timelineDuration);

  if (settings.format === 'wav') {
    onProgress({
      phase: 'audio',
      percent: 15,
      currentFrame: 0,
      totalFrames: 1,
      elapsedMs: performance.now() - startTimeMs,
      engineUsed: 'wav',
      message: 'Mixing timeline audio tracks...',
    });
    const mixedAudio = await renderOfflineAudioMix(duration, 48000, clips, tracks, assetsById);
    if (signal.aborted) throw new Error('Export cancelled by user.');
    if (!mixedAudio) {
      throw new Error('No active audio found on the timeline to export.');
    }
    const blob = encodeAudioBufferToWavBlob(mixedAudio);
    onProgress({
      phase: 'complete',
      percent: 100,
      currentFrame: 1,
      totalFrames: 1,
      elapsedMs: performance.now() - startTimeMs,
      engineUsed: 'wav',
      message: 'Audio export complete!',
    });
    return {
      blob,
      mimeType: 'audio/wav',
      extension: 'wav',
      engineUsed: 'wav',
    };
  }

  if (settings.format === 'gif') {
    return await runGifExport({
      project,
      tracks,
      clips,
      assetsById,
      settings,
      duration,
      startTimeMs,
      signal,
      onProgress,
    });
  }

  const {width, height} = computeExportDimensions(project, settings.resolution);
  const fps = settings.fps;
  const totalFrames = Math.max(1, Math.ceil(duration * fps));

  const caps = await probeExportCapabilities(width, height, fps);

  const canUseWebCodecs =
    (settings.format === 'mp4' && caps.webCodecsVideoMp4) ||
    (settings.format === 'webm' && caps.webCodecsVideoWebm);

  if (canUseWebCodecs) {
    try {
      return await runWebCodecsExport({
        width,
        height,
        fps,
        totalFrames,
        duration,
        tracks,
        clips,
        assetsById,
        settings,
        caps,
        startTimeMs,
        signal,
        onProgress,
      });
    } catch (err) {
      if (signal.aborted) throw err;
      // If WebCodecs fails at runtime (e.g. hardware encoder unavailable for high resolution), fall back to MediaRecorder
      onProgress({
        phase: 'preparing',
        percent: 2,
        currentFrame: 0,
        totalFrames,
        elapsedMs: performance.now() - startTimeMs,
        engineUsed: 'mediarecorder',
        message: 'WebCodecs encoder unavailable for this configuration. Switching to MediaRecorder fallback...',
      });
    }
  }

  return await runMediaRecorderFallback({
    width,
    height,
    fps,
    totalFrames,
    duration,
    tracks,
    clips,
    assetsById,
    settings,
    startTimeMs,
    signal,
    onProgress,
  });
}

async function runWebCodecsExport(params: {
  width: number;
  height: number;
  fps: number;
  totalFrames: number;
  duration: number;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  assetsById: Map<string, MediaAsset>;
  settings: ExportSettings;
  caps: CodecCapabilityReport;
  startTimeMs: number;
  signal: AbortSignal;
  onProgress: (p: ExportProgress) => void;
}): Promise<ExportResult> {
  const {
    width,
    height,
    fps,
    totalFrames,
    duration,
    tracks,
    clips,
    assetsById,
    settings,
    caps,
    startTimeMs,
    signal,
    onProgress,
  } = params;

  const compositor = new TimelineCompositor();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', {alpha: false});
  if (!ctx) throw new Error('Could not initialize 2D export canvas.');

  let videoEncoder: VideoEncoder | null = null;
  let audioEncoder: AudioEncoder | null = null;

  try {
    onProgress({
      phase: 'audio',
      percent: 5,
      currentFrame: 0,
      totalFrames,
      elapsedMs: performance.now() - startTimeMs,
      engineUsed: 'webcodecs',
      message: 'Mixing multi-track audio...',
    });

    const sampleRate = 48000;
    const mixedAudio = await renderOfflineAudioMix(duration, sampleRate, clips, tracks, assetsById);
    if (signal.aborted) throw new Error('Export cancelled by user.');

    const includeAudio =
      Boolean(mixedAudio) &&
      ((settings.format === 'mp4' && caps.webCodecsAudioMp4) ||
        (settings.format === 'webm' && caps.webCodecsAudioWebm));

    const isMp4 = settings.format === 'mp4';

    const mp4Target = isMp4 ? new Mp4ArrayBufferTarget() : null;
    const webmTarget = !isMp4 ? new WebmArrayBufferTarget() : null;

    const muxer = isMp4
      ? new Mp4Muxer({
          target: mp4Target!,
          video: {
            codec: 'avc',
            width,
            height,
            frameRate: fps,
          },
          audio: includeAudio
            ? {
                codec: 'aac',
                numberOfChannels: 2,
                sampleRate,
              }
            : undefined,
          fastStart: 'in-memory',
        })
      : new WebmMuxer({
          target: webmTarget!,
          video: {
            codec: caps.webmVideoCodecString?.startsWith('vp09') ? 'V_VP9' : 'V_VP8',
            width,
            height,
            frameRate: fps,
          },
          audio: includeAudio
            ? {
                codec: 'A_OPUS',
                numberOfChannels: 2,
                sampleRate,
              }
            : undefined,
        });

    let encoderError: Error | null = null;

    videoEncoder = new VideoEncoder({
      output: (chunk, meta) => {
        if (isMp4) {
          (muxer as Mp4Muxer<Mp4ArrayBufferTarget>).addVideoChunk(chunk, meta);
        } else {
          (muxer as WebmMuxer<WebmArrayBufferTarget>).addVideoChunk(chunk, meta);
        }
      },
      error: (err) => {
        encoderError = err instanceof Error ? err : new Error(String(err));
      },
    });

    videoEncoder.configure({
      codec: isMp4 ? caps.mp4VideoCodecString! : caps.webmVideoCodecString!,
      width,
      height,
      bitrate: settings.videoBitrateMbps * 1_000_000,
      framerate: fps,
      avc: isMp4 ? {format: 'avc'} : undefined,
    });

    if (includeAudio && mixedAudio) {
      audioEncoder = new AudioEncoder({
        output: (chunk, meta) => {
          if (isMp4) {
            (muxer as Mp4Muxer<Mp4ArrayBufferTarget>).addAudioChunk(chunk, meta);
          } else {
            (muxer as WebmMuxer<WebmArrayBufferTarget>).addAudioChunk(chunk, meta);
          }
        },
        error: (err) => {
          encoderError = err instanceof Error ? err : new Error(String(err));
        },
      });

      audioEncoder.configure({
        codec: isMp4 ? 'mp4a.40.2' : 'opus',
        numberOfChannels: 2,
        sampleRate,
        bitrate: settings.audioBitrateKbps * 1000,
      });

      // Encode planar AudioData frames
      const chunkFrames = 1024;
      const left = mixedAudio.getChannelData(0);
      const right = mixedAudio.numberOfChannels > 1 ? mixedAudio.getChannelData(1) : left;

      for (let offset = 0; offset < mixedAudio.length; offset += chunkFrames) {
        if (signal.aborted) throw new Error('Export cancelled by user.');
        const count = Math.min(chunkFrames, mixedAudio.length - offset);
        const planar = new Float32Array(count * 2);
        planar.set(left.subarray(offset, offset + count), 0);
        planar.set(right.subarray(offset, offset + count), count);

        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate,
          numberOfFrames: count,
          numberOfChannels: 2,
          timestamp: Math.round((offset / sampleRate) * 1_000_000),
          data: planar,
        });
        audioEncoder.encode(audioData);
        audioData.close();
      }
      await audioEncoder.flush();
    }

    // Encode video frame-by-frame
    const frameDurationUs = Math.round(1_000_000 / fps);
    const keyframeInterval = fps * 2;

    for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
      if (signal.aborted) throw new Error('Export cancelled by user.');
      if (encoderError) throw encoderError;

      const t = frameIdx / fps;
      await compositor.seekExactForExport(t, clips, tracks, assetsById);
      compositor.renderFrame(ctx, {
        width,
        height,
        time: t,
        clips,
        tracks,
        assetsById,
        isExport: true,
      });

      while (videoEncoder.encodeQueueSize > 8) {
        await new Promise((r) => setTimeout(r, 8));
        if (signal.aborted) throw new Error('Export cancelled by user.');
      }

      const videoFrame = new VideoFrame(canvas, {
        timestamp: Math.round(t * 1_000_000),
        duration: frameDurationUs,
      });

      videoEncoder.encode(videoFrame, {keyFrame: frameIdx % keyframeInterval === 0});
      videoFrame.close();

      if (frameIdx % 2 === 0 || frameIdx === totalFrames - 1) {
        const pct = Math.min(96, 10 + Math.round(((frameIdx + 1) / totalFrames) * 86));
        onProgress({
          phase: 'video',
          percent: pct,
          currentFrame: frameIdx + 1,
          totalFrames,
          elapsedMs: performance.now() - startTimeMs,
          engineUsed: 'webcodecs',
          message: `Rendering frame ${frameIdx + 1} of ${totalFrames}...`,
        });
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    onProgress({
      phase: 'muxing',
      percent: 98,
      currentFrame: totalFrames,
      totalFrames,
      elapsedMs: performance.now() - startTimeMs,
      engineUsed: 'webcodecs',
      message: 'Finalizing container...',
    });

    await videoEncoder.flush();
    if (encoderError) throw encoderError;
    muxer.finalize();

    const buffer = isMp4 ? mp4Target!.buffer : webmTarget!.buffer;
    const mimeType = isMp4 ? 'video/mp4' : 'video/webm';
    const blob = new Blob([buffer], {type: mimeType});

    onProgress({
      phase: 'complete',
      percent: 100,
      currentFrame: totalFrames,
      totalFrames,
      elapsedMs: performance.now() - startTimeMs,
      engineUsed: 'webcodecs',
      message: 'Export complete!',
    });

    return {
      blob,
      mimeType,
      extension: isMp4 ? 'mp4' : 'webm',
      engineUsed: 'webcodecs',
    };
  } finally {
    try {
      if (videoEncoder && videoEncoder.state !== 'closed') videoEncoder.close();
      if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close();
    } catch {
      // ignore close errors
    }
    compositor.dispose();
  }
}

async function runMediaRecorderFallback(params: {
  width: number;
  height: number;
  fps: number;
  totalFrames: number;
  duration: number;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  assetsById: Map<string, MediaAsset>;
  settings: ExportSettings;
  startTimeMs: number;
  signal: AbortSignal;
  onProgress: (p: ExportProgress) => void;
}): Promise<ExportResult> {
  const {width, height, fps, totalFrames, duration, tracks, clips, assetsById, settings, startTimeMs, signal, onProgress} = params;

  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Neither WebCodecs nor MediaRecorder is supported in this browser.');
  }

  const compositor = new TimelineCompositor();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', {alpha: false});
  if (!ctx) throw new Error('Could not create export canvas context.');

  const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
  const audioCtx = new AudioCtx();
  const dest = audioCtx.createMediaStreamDestination();

  try {
    const mixedAudio = await renderOfflineAudioMix(duration, audioCtx.sampleRate, clips, tracks, assetsById);
    let audioSource: AudioBufferSourceNode | null = null;
    if (mixedAudio) {
      audioSource = audioCtx.createBufferSource();
      audioSource.buffer = mixedAudio;
      audioSource.connect(dest);
    }

    const canvasStream = canvas.captureStream(fps);
    const combinedStream = new MediaStream([
      ...canvasStream.getVideoTracks(),
      ...(mixedAudio ? dest.stream.getAudioTracks() : []),
    ]);

    const mimeCandidates =
      settings.format === 'mp4'
        ? ['video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
        : ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];

    const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';
    const actualExt: ExportFormat = mimeType.includes('mp4') ? 'mp4' : 'webm';

    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(combinedStream, {
      mimeType,
      videoBitsPerSecond: settings.videoBitrateMbps * 1_000_000,
      audioBitsPerSecond: settings.audioBitrateKbps * 1000,
    });
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    const donePromise = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => resolve(new Blob(chunks, {type: mimeType}));
      recorder.onerror = () => reject(new Error('MediaRecorder encoding failed.'));
    });

    recorder.start(200);
    if (audioSource) audioSource.start();

    const frameIntervalMs = 1000 / fps;
    for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
      if (signal.aborted) {
        recorder.stop();
        throw new Error('Export cancelled by user.');
      }
      const frameStart = performance.now();
      const t = frameIdx / fps;
      await compositor.seekExactForExport(t, clips, tracks, assetsById);
      compositor.renderFrame(ctx, {
        width,
        height,
        time: t,
        clips,
        tracks,
        assetsById,
        isExport: true,
      });

      const pct = Math.min(96, 8 + Math.round(((frameIdx + 1) / totalFrames) * 88));
      onProgress({
        phase: 'video',
        percent: pct,
        currentFrame: frameIdx + 1,
        totalFrames,
        elapsedMs: performance.now() - startTimeMs,
        engineUsed: 'mediarecorder',
        message: `Recording frame ${frameIdx + 1} of ${totalFrames} (${actualExt.toUpperCase()})...`,
      });

      const spent = performance.now() - frameStart;
      const wait = Math.max(0, frameIntervalMs - spent);
      await new Promise((r) => setTimeout(r, wait));
    }

    audioSource?.stop();
    recorder.stop();
    const blob = await donePromise;

    onProgress({
      phase: 'complete',
      percent: 100,
      currentFrame: totalFrames,
      totalFrames,
      elapsedMs: performance.now() - startTimeMs,
      engineUsed: 'mediarecorder',
      message: 'Export complete!',
    });

    return {
      blob,
      mimeType,
      extension: actualExt,
      engineUsed: 'mediarecorder',
    };
  } finally {
    compositor.dispose();
    await audioCtx.close();
  }
}

async function runGifExport(params: {
  project: Project;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  assetsById: Map<string, MediaAsset>;
  settings: ExportSettings;
  duration: number;
  startTimeMs: number;
  signal: AbortSignal;
  onProgress: (p: ExportProgress) => void;
}): Promise<ExportResult> {
  const {project, tracks, clips, assetsById, settings, duration, startTimeMs, signal, onProgress} = params;
  const shortSide = settings.resolution === '720p' ? 360 : settings.resolution === '1080p' ? 480 : 600;
  const ratio = project.width / Math.max(1, project.height);
  let width = project.width >= project.height ? Math.round(shortSide * ratio) : shortSide;
  let height = project.width >= project.height ? shortSide : Math.round(shortSide / ratio);
  width = Math.max(160, width % 2 === 0 ? width : width + 1);
  height = Math.max(160, height % 2 === 0 ? height : height + 1);

  const gifFps = Math.min(15, Math.max(8, settings.fps));
  const totalFrames = Math.max(1, Math.ceil(duration * gifFps));

  const compositor = new TimelineCompositor();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  if (!ctx) throw new Error('Could not create GIF export canvas context.');

  const builder = new GifStreamBuilder(width, height, gifFps);

  try {
    for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
      if (signal.aborted) throw new Error('Export cancelled by user.');
      const t = frameIdx / gifFps;
      await compositor.seekExactForExport(t, clips, tracks, assetsById);
      compositor.renderFrame(ctx, {
        width,
        height,
        time: t,
        clips,
        tracks,
        assetsById,
        isExport: true,
      });
      const imageData = ctx.getImageData(0, 0, width, height);
      builder.addFrame(imageData.data);

      const pct = Math.min(96, 5 + Math.round(((frameIdx + 1) / totalFrames) * 91));
      onProgress({
        phase: 'video',
        percent: pct,
        currentFrame: frameIdx + 1,
        totalFrames,
        elapsedMs: performance.now() - startTimeMs,
        engineUsed: 'gif',
        message: `Encoding GIF frame ${frameIdx + 1} of ${totalFrames}...`,
      });
      if (frameIdx % 2 === 0) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    const blob = builder.finish();
    onProgress({
      phase: 'complete',
      percent: 100,
      currentFrame: totalFrames,
      totalFrames,
      elapsedMs: performance.now() - startTimeMs,
      engineUsed: 'gif',
      message: 'GIF export complete!',
    });

    return {
      blob,
      mimeType: 'image/gif',
      extension: 'gif',
      engineUsed: 'gif',
    };
  } finally {
    compositor.dispose();
  }
}
