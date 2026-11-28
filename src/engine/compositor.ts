import type {
  ClipChromaKey,
  ClipColorAdjustments,
  ClipMask,
  ClipStickerData,
  ClipTextData,
  MediaAsset,
  TimelineClip,
  TimelineTrack,
  TransitionType,
} from '../types/editor';
import {evaluateClipTransformAtTime} from '../utils/keyframes';
import {getAssetObjectUrl} from './mediaProcessor';

export interface RenderOptions {
  width: number;
  height: number;
  time: number;
  clips: TimelineClip[];
  tracks: TimelineTrack[];
  assetsById: Map<string, MediaAsset>;
  showSafeAreas?: boolean;
  selectedClipId?: string | null;
  snapGuideX?: boolean;
  snapGuideY?: boolean;
  isExport?: boolean;
}

export interface ClipCanvasBounds {
  cx: number;
  cy: number;
  halfW: number;
  halfH: number;
  rotationDeg: number;
}

export class TimelineCompositor {
  private videoPool = new Map<string, HTMLVideoElement>();
  private imagePool = new Map<string, HTMLImageElement>();
  private lastVideoFrames = new Map<string, HTMLCanvasElement>();
  private frameReadyListeners = new Set<() => void>();
  private chromaCanvas: HTMLCanvasElement | null = null;
  private layerCanvas: HTMLCanvasElement | null = null;
  private maskCanvas: HTMLCanvasElement | null = null;
  private adjCanvas: HTMLCanvasElement | null = null;

  public subscribeFrameReady(cb: () => void): () => void {
    this.frameReadyListeners.add(cb);
    return () => {
      this.frameReadyListeners.delete(cb);
    };
  }

  private notifyFrameReady(): void {
    for (const cb of this.frameReadyListeners) cb();
  }

  private getOrCreateVideo(clipId: string, asset: MediaAsset): HTMLVideoElement {
    let video = this.videoPool.get(clipId);
    const url = getAssetObjectUrl(asset);
    if (!video) {
      video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.addEventListener('loadedmetadata', () => this.notifyFrameReady());
      video.addEventListener('loadeddata', () => this.notifyFrameReady());
      video.addEventListener('canplay', () => this.notifyFrameReady());
      video.addEventListener('seeked', () => this.notifyFrameReady());
      video.addEventListener('playing', () => this.notifyFrameReady());
      video.src = url;
      video.load();
      this.videoPool.set(clipId, video);
    } else if (video.src !== url) {
      this.lastVideoFrames.delete(clipId);
      video.src = url;
      video.load();
    }
    return video;
  }

  private getOrCreateImage(asset: MediaAsset): HTMLImageElement {
    let img = this.imagePool.get(asset.id);
    const url = getAssetObjectUrl(asset);
    if (!img) {
      img = new Image();
      img.addEventListener('load', () => this.notifyFrameReady());
      img.src = url;
      this.imagePool.set(asset.id, img);
    } else if (img.src !== url) {
      img.src = url;
    }
    return img;
  }

  public releaseUnusedClips(activeClipIds: Set<string>): void {
    for (const [clipId, video] of this.videoPool.entries()) {
      if (!activeClipIds.has(clipId)) {
        video.pause();
        video.removeAttribute('src');
        video.load();
        this.videoPool.delete(clipId);
        this.lastVideoFrames.delete(clipId);
      }
    }
  }

  public pauseAllVideos(): void {
    for (const video of this.videoPool.values()) {
      if (!video.paused) video.pause();
    }
  }

  public dispose(): void {
    this.pauseAllVideos();
    for (const video of this.videoPool.values()) {
      video.removeAttribute('src');
      video.load();
    }
    this.videoPool.clear();
    this.imagePool.clear();
    this.lastVideoFrames.clear();
    this.chromaCanvas = null;
    this.layerCanvas = null;
    this.maskCanvas = null;
    this.adjCanvas = null;
  }

  private getScratchCanvas(
    slot: 'chromaCanvas' | 'layerCanvas' | 'maskCanvas' | 'adjCanvas',
    w: number,
    h: number
  ): HTMLCanvasElement {
    let c = this[slot];
    if (!c) {
      c = document.createElement('canvas');
      this[slot] = c;
    }
    const tw = Math.max(2, Math.round(w));
    const th = Math.max(2, Math.round(h));
    if (c.width !== tw) c.width = tw;
    if (c.height !== th) c.height = th;
    return c;
  }

  private computeSourceTime(clip: TimelineClip, timelineTime: number): number {
    if (clip.freezeFrameAt !== undefined) {
      return Math.max(0, clip.freezeFrameAt);
    }
    const localElapsed = Math.max(0, timelineTime - clip.startTime);
    const speed = Math.max(0.25, Math.min(4, clip.speed));
    if (clip.reversed) {
      const target = clip.sourceEnd - localElapsed * speed;
      return Math.max(clip.sourceStart, Math.min(clip.sourceEnd, target));
    }
    const target = clip.sourceStart + localElapsed * speed;
    return Math.max(clip.sourceStart, Math.min(clip.sourceDuration || clip.sourceEnd, target));
  }

  public syncPreviewVideos(
    timelineTime: number,
    isPlaying: boolean,
    clips: TimelineClip[],
    tracks: TimelineTrack[],
    assetsById: Map<string, MediaAsset>
  ): void {
    const trackMap = new Map(tracks.map((t) => [t.id, t]));

    for (const clip of clips) {
      if (clip.kind !== 'video' || !clip.mediaAssetId) continue;
      const track = trackMap.get(clip.trackId);
      if (!track || track.hidden) continue;

      const isActive = timelineTime >= clip.startTime - 0.15 && timelineTime <= clip.startTime + clip.duration + 0.15;
      if (!isActive) {
        const existing = this.videoPool.get(clip.id);
        if (existing && !existing.paused) existing.pause();
        continue;
      }

      const asset = assetsById.get(clip.mediaAssetId);
      if (!asset) continue;

      const video = this.getOrCreateVideo(clip.id, asset);
      const targetTime = this.computeSourceTime(clip, timelineTime);

      if (isPlaying && !clip.reversed && clip.freezeFrameAt === undefined && timelineTime >= clip.startTime) {
        video.playbackRate = Math.max(0.25, Math.min(4, clip.speed));
        if (video.readyState >= 1 && Math.abs(video.currentTime - targetTime) > 0.25 && !video.seeking) {
          video.currentTime = targetTime;
        }
        if (video.paused && video.readyState >= 2) {
          void video.play().catch(() => {});
        }
      } else {
        if (!video.paused) video.pause();
        if (video.readyState >= 1 && Math.abs(video.currentTime - targetTime) > 0.03 && !video.seeking) {
          video.currentTime = targetTime;
        }
      }
    }
  }

  public async seekExactForExport(
    timelineTime: number,
    clips: TimelineClip[],
    tracks: TimelineTrack[],
    assetsById: Map<string, MediaAsset>
  ): Promise<void> {
    const trackMap = new Map(tracks.map((t) => [t.id, t]));
    const tasks: Promise<void>[] = [];

    for (const clip of clips) {
      const track = trackMap.get(clip.trackId);
      if (!track || track.hidden) continue;
      if (timelineTime < clip.startTime || timelineTime > clip.startTime + clip.duration) continue;

      if (clip.kind === 'image' && clip.mediaAssetId) {
        const asset = assetsById.get(clip.mediaAssetId);
        if (asset) {
          const img = this.getOrCreateImage(asset);
          if (!img.complete) {
            tasks.push(
              new Promise<void>((res) => {
                img.onload = () => res();
                img.onerror = () => res();
              })
            );
          }
        }
      }

      if (clip.kind === 'video' && clip.mediaAssetId) {
        const asset = assetsById.get(clip.mediaAssetId);
        if (!asset) continue;
        const video = this.getOrCreateVideo(clip.id, asset);
        if (!video.paused) video.pause();
        const targetTime = Math.min(
          Math.max(0, (asset.duration || 10) - 0.02),
          this.computeSourceTime(clip, timelineTime)
        );

        tasks.push(
          (async () => {
            if (video.readyState < 2) {
              await new Promise<void>((res) => {
                const timer = window.setTimeout(res, 1500);
                video.onloadeddata = () => {
                  window.clearTimeout(timer);
                  res();
                };
              });
            }
            if (Math.abs(video.currentTime - targetTime) > 0.015) {
              await new Promise<void>((res) => {
                const timer = window.setTimeout(res, 600);
                const onSeeked = () => {
                  window.clearTimeout(timer);
                  video.removeEventListener('seeked', onSeeked);
                  res();
                };
                video.addEventListener('seeked', onSeeked);
                video.currentTime = targetTime;
              });
            }
          })()
        );
      }
    }

    await Promise.all(tasks);
  }

  public renderFrame(ctx: CanvasRenderingContext2D, opts: RenderOptions): void {
    const {
      width,
      height,
      time,
      clips,
      tracks,
      assetsById,
      showSafeAreas,
      selectedClipId,
      snapGuideX,
      snapGuideY,
      isExport,
    } = opts;

    ctx.save();
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);

    // Order tracks from bottom visual layer (highest order) up to top visual layer (order 0)
    const sortedTracks = [...tracks].sort((a, b) => b.order - a.order);
    const trackMap = new Map(tracks.map((t) => [t.id, t]));

    for (const track of sortedTracks) {
      if (track.hidden || track.type === 'audio') continue;
      const trackClips = clips
        .filter((c) => c.trackId === track.id && time >= c.startTime && time <= c.startTime + c.duration)
        .sort((a, b) => a.startTime - b.startTime);

      for (const clip of trackClips) {
        this.renderClipLayer(ctx, clip, width, height, time, assetsById, Boolean(isExport));
      }
    }

    // Center alignment snap guides while dragging on canvas
    if (!isExport && (snapGuideX || snapGuideY)) {
      ctx.save();
      ctx.strokeStyle = 'rgba(236, 72, 153, 0.85)';
      ctx.lineWidth = Math.max(1, width / 960);
      ctx.setLineDash([5, 4]);
      if (snapGuideX) {
        ctx.beginPath();
        ctx.moveTo(width / 2, 0);
        ctx.lineTo(width / 2, height);
        ctx.stroke();
      }
      if (snapGuideY) {
        ctx.beginPath();
        ctx.moveTo(0, height / 2);
        ctx.lineTo(width, height / 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Selection bounding box in preview mode only
    if (!isExport && selectedClipId) {
      const sel = clips.find((c) => c.id === selectedClipId);
      const tr = sel ? trackMap.get(sel.trackId) : undefined;
      if (
        sel &&
        sel.kind !== 'adjustment' &&
        tr &&
        !tr.hidden &&
        tr.type !== 'audio' &&
        time >= sel.startTime &&
        time <= sel.startTime + sel.duration
      ) {
        this.drawSelectionOutline(ctx, sel, width, height, assetsById, time);
      }
    }

    // Safe area guides in preview mode only
    if (!isExport && showSafeAreas) {
      this.drawSafeAreaGuides(ctx, width, height);
    }

    ctx.restore();
  }

  private buildCssFilterString(c: ClipColorAdjustments): string {
    const parts: string[] = [];

    const bright = 1 + c.brightness / 100 + c.exposure / 130;
    const contrast = 1 + c.contrast / 100 + (c.highlights - c.shadows) * 0.0015;
    const sat = 1 + c.saturation / 100;
    const hue = c.temperature * 0.18 + c.tint * 0.25;

    if (Math.abs(bright - 1) > 0.01) parts.push(`brightness(${Math.max(0.1, bright).toFixed(2)})`);
    if (Math.abs(contrast - 1) > 0.01) parts.push(`contrast(${Math.max(0.1, contrast).toFixed(2)})`);
    if (Math.abs(sat - 1) > 0.01) parts.push(`saturate(${Math.max(0, sat).toFixed(2)})`);
    if (Math.abs(hue) > 0.5) parts.push(`hue-rotate(${hue.toFixed(1)}deg)`);

    // Filter presets
    switch (c.filterPreset) {
      case 'cinematic':
        parts.push('contrast(1.12) saturate(1.12) hue-rotate(-5deg)');
        break;
      case 'warm-film':
        parts.push('sepia(0.24) saturate(1.18) brightness(1.04)');
        break;
      case 'cool-noir':
        parts.push('contrast(1.18) saturate(0.72) hue-rotate(10deg)');
        break;
      case 'vivid':
        parts.push('saturate(1.38) contrast(1.08)');
        break;
      case 'vintage':
        parts.push('sepia(0.42) contrast(0.92) brightness(1.05)');
        break;
      case 'matte':
        parts.push('contrast(0.86) brightness(1.06) saturate(0.85)');
        break;
      case 'monochrome':
        parts.push('grayscale(1) contrast(1.16)');
        break;
    }

    if (c.effectPreset === 'blur-soft') parts.push('blur(6px)');
    if (c.effectPreset === 'crisp-sharpen' || c.sharpness > 20) parts.push('contrast(1.1)');

    return parts.length > 0 ? parts.join(' ') : 'none';
  }

  private computeTransitionState(clip: TimelineClip, time: number): {
    alpha: number;
    offsetX: number;
    offsetY: number;
    scaleMul: number;
    blurPx: number;
    wipeClip?: {type: TransitionType; progress: number; isOut: boolean};
  } {
    let alpha = 1;
    let offsetX = 0;
    let offsetY = 0;
    let scaleMul = 1;
    let blurPx = 0;
    let wipeClip: {type: TransitionType; progress: number; isOut: boolean} | undefined;

    const elapsed = time - clip.startTime;
    const remaining = clip.startTime + clip.duration - time;

    const applyPhase = (type: TransitionType, progress: number, isOut: boolean) => {
      const p = Math.max(0, Math.min(1, progress));
      const eased = 1 - Math.pow(1 - p, 2);
      switch (type) {
        case 'fade':
        case 'dissolve':
        case 'crossfade':
          alpha *= eased;
          break;
        case 'slide-left':
        case 'push-left':
          offsetX += (isOut ? -(1 - eased) : 1 - eased) * 1;
          break;
        case 'slide-right':
        case 'push-right':
          offsetX += (isOut ? 1 - eased : -(1 - eased)) * 1;
          break;
        case 'zoom-in':
          scaleMul *= isOut ? 1 + (1 - eased) * 0.4 : 0.65 + eased * 0.35;
          alpha *= eased;
          break;
        case 'zoom-out':
          scaleMul *= isOut ? 0.7 + eased * 0.3 : 1.4 - eased * 0.4;
          alpha *= eased;
          break;
        case 'blur':
          blurPx += (1 - eased) * 20;
          alpha *= eased;
          break;
        case 'wipe-left':
        case 'wipe-right':
        case 'wipe-up':
        case 'wipe-down':
          wipeClip = {type, progress: eased, isOut};
          break;
      }
    };

    if (clip.transition.inType !== 'none' && clip.transition.inDuration > 0 && elapsed < clip.transition.inDuration) {
      applyPhase(clip.transition.inType, elapsed / clip.transition.inDuration, false);
    }
    if (clip.transition.outType !== 'none' && clip.transition.outDuration > 0 && remaining < clip.transition.outDuration) {
      applyPhase(clip.transition.outType, remaining / clip.transition.outDuration, true);
    }

    return {alpha, offsetX, offsetY, scaleMul, blurPx, wipeClip};
  }

  private renderClipLayer(
    ctx: CanvasRenderingContext2D,
    clip: TimelineClip,
    canvasW: number,
    canvasH: number,
    time: number,
    assetsById: Map<string, MediaAsset>,
    isExport: boolean
  ): void {
    if (clip.kind === 'adjustment') {
      this.renderAdjustmentLayer(ctx, clip, canvasW, canvasH, time);
      return;
    }

    const tr = this.computeTransitionState(clip, time);
    const tf = evaluateClipTransformAtTime(clip, time);
    const totalAlpha = Math.max(0, Math.min(1, tf.opacity * tr.alpha));
    if (totalAlpha <= 0.005) return;

    const hasMask = Boolean(clip.mask && clip.mask.shape !== 'none');

    if (hasMask) {
      const layerCanvas = this.getScratchCanvas('layerCanvas', canvasW, canvasH);
      const lctx = layerCanvas.getContext('2d');
      if (lctx) {
        lctx.clearRect(0, 0, canvasW, canvasH);
        this.drawClipContentToContext(lctx, clip, canvasW, canvasH, time, assetsById, isExport, tr, tf, 1);
        this.applyMaskToCanvas(layerCanvas, clip.mask!, canvasW, canvasH);

        ctx.save();
        ctx.globalAlpha = totalAlpha;
        ctx.globalCompositeOperation = clip.blendMode ?? 'source-over';
        ctx.drawImage(layerCanvas, 0, 0);
        ctx.restore();
        return;
      }
    }

    ctx.save();
    ctx.globalCompositeOperation = clip.blendMode ?? 'source-over';
    this.drawClipContentToContext(ctx, clip, canvasW, canvasH, time, assetsById, isExport, tr, tf, totalAlpha);
    ctx.restore();
  }

  private drawClipContentToContext(
    ctx: CanvasRenderingContext2D,
    clip: TimelineClip,
    canvasW: number,
    canvasH: number,
    time: number,
    assetsById: Map<string, MediaAsset>,
    isExport: boolean,
    tr: ReturnType<TimelineCompositor['computeTransitionState']>,
    tf: ReturnType<typeof evaluateClipTransformAtTime>,
    alpha: number
  ): void {
    ctx.save();
    ctx.globalAlpha = alpha;

    // Apply wipe transition clipping region if present
    if (tr.wipeClip) {
      const p = tr.wipeClip.progress;
      ctx.beginPath();
      if (tr.wipeClip.type === 'wipe-left') {
        ctx.rect(0, 0, canvasW * p, canvasH);
      } else if (tr.wipeClip.type === 'wipe-right') {
        ctx.rect(canvasW * (1 - p), 0, canvasW * p, canvasH);
      } else if (tr.wipeClip.type === 'wipe-up') {
        ctx.rect(0, 0, canvasW, canvasH * p);
      } else if (tr.wipeClip.type === 'wipe-down') {
        ctx.rect(0, canvasH * (1 - p), canvasW, canvasH * p);
      }
      ctx.clip();
    }

    // Scale relative to 1920x1080 baseline coordinates so preview quality changes keep layout identical
    const coordScale = canvasW / 1920;
    const cx = canvasW / 2 + tf.x * coordScale + tr.offsetX * canvasW;
    const cy = canvasH / 2 + tf.y * coordScale + tr.offsetY * canvasH;

    ctx.translate(cx, cy);
    ctx.rotate((tf.rotation * Math.PI) / 180);
    ctx.scale(tf.scale * tr.scaleMul, tf.scale * tr.scaleMul);

    if (clip.kind === 'video' || clip.kind === 'image') {
      const asset = clip.mediaAssetId ? assetsById.get(clip.mediaAssetId) : undefined;
      if (asset) {
        let sourceEl: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement | null = null;
        let srcW = 0;
        let srcH = 0;

        if (clip.kind === 'video') {
          const v = this.getOrCreateVideo(clip.id, asset);
          if (v.readyState >= 2 && v.videoWidth > 0) {
            sourceEl = v;
            srcW = v.videoWidth;
            srcH = v.videoHeight;
            if (!isExport) {
              this.cacheVideoFrame(clip.id, v);
            }
          } else if (!isExport && v.seeking && this.lastVideoFrames.has(clip.id)) {
            const cached = this.lastVideoFrames.get(clip.id)!;
            sourceEl = cached;
            srcW = cached.width;
            srcH = cached.height;
          }
        } else {
          const img = this.getOrCreateImage(asset);
          if (img.complete && img.naturalWidth > 0) {
            sourceEl = img;
            srcW = img.naturalWidth;
            srcH = img.naturalHeight;
          }
        }

        if (sourceEl && srcW > 0 && srcH > 0) {
          const baseFilter = this.buildCssFilterString(clip.color);
          const blurStr = tr.blurPx > 0.5 ? ` blur(${tr.blurPx.toFixed(1)}px)` : '';
          ctx.filter = baseFilter === 'none' ? (blurStr.trim() || 'none') : `${baseFilter}${blurStr}`;

          // Crop calculation
          const sx = srcW * clip.transform.cropLeft;
          const sy = srcH * clip.transform.cropTop;
          const sw = Math.max(2, srcW * (1 - clip.transform.cropLeft - clip.transform.cropRight));
          const sh = Math.max(2, srcH * (1 - clip.transform.cropTop - clip.transform.cropBottom));

          // Contain-fit inside project canvas
          const fitScale = Math.min(canvasW / sw, canvasH / sh);
          const drawW = sw * fitScale;
          const drawH = sh * fitScale;

          if (clip.chromaKey?.enabled) {
            const keyedCanvas = this.applyChromaKey(sourceEl, sx, sy, sw, sh, drawW, drawH, clip.chromaKey, isExport);
            ctx.drawImage(keyedCanvas, -drawW / 2, -drawH / 2, drawW, drawH);
          } else {
            ctx.drawImage(sourceEl, sx, sy, sw, sh, -drawW / 2, -drawH / 2, drawW, drawH);
          }
          ctx.filter = 'none';

          // Visual overlays (Soft glow, Vignette, Film grain, Chromatic)
          this.renderColorAndEffectOverlays(ctx, clip.color, drawW, drawH);
        }
      }
    } else if (clip.kind === 'text' && clip.textData) {
      this.renderTextLayer(ctx, clip.textData, clip, time, coordScale);
    } else if (clip.kind === 'sticker' && clip.stickerData) {
      this.renderStickerLayer(ctx, clip.stickerData, coordScale, clip, time);
    }

    ctx.restore();
  }

  private renderAdjustmentLayer(
    ctx: CanvasRenderingContext2D,
    clip: TimelineClip,
    canvasW: number,
    canvasH: number,
    time: number
  ): void {
    const tr = this.computeTransitionState(clip, time);
    const tf = evaluateClipTransformAtTime(clip, time);
    const totalAlpha = Math.max(0, Math.min(1, tf.opacity * tr.alpha));
    if (totalAlpha <= 0.005) return;

    const adjCanvas = this.getScratchCanvas('adjCanvas', canvasW, canvasH);
    const actx = adjCanvas.getContext('2d');
    if (!actx) return;
    actx.clearRect(0, 0, canvasW, canvasH);
    actx.drawImage(ctx.canvas, 0, 0, canvasW, canvasH);

    const layerCanvas = this.getScratchCanvas('layerCanvas', canvasW, canvasH);
    const lctx = layerCanvas.getContext('2d');
    if (!lctx) return;
    lctx.clearRect(0, 0, canvasW, canvasH);
    const filterStr = this.buildCssFilterString(clip.color);
    lctx.filter = filterStr;
    lctx.drawImage(adjCanvas, 0, 0, canvasW, canvasH);
    lctx.filter = 'none';

    lctx.save();
    lctx.translate(canvasW / 2, canvasH / 2);
    this.renderColorAndEffectOverlays(lctx, clip.color, canvasW, canvasH);
    lctx.restore();

    if (clip.mask && clip.mask.shape !== 'none') {
      this.applyMaskToCanvas(layerCanvas, clip.mask, canvasW, canvasH);
    }

    ctx.save();
    ctx.globalAlpha = totalAlpha;
    ctx.drawImage(layerCanvas, 0, 0, canvasW, canvasH);
    ctx.restore();
  }

  private applyMaskToCanvas(
    targetCanvas: HTMLCanvasElement,
    mask: ClipMask,
    canvasW: number,
    canvasH: number
  ): void {
    const maskCanvas = this.getScratchCanvas('maskCanvas', canvasW, canvasH);
    const mctx = maskCanvas.getContext('2d');
    const tctx = targetCanvas.getContext('2d');
    if (!mctx || !tctx) return;

    mctx.clearRect(0, 0, canvasW, canvasH);
    mctx.save();
    const featherPx = (mask.feather / 1920) * canvasW;
    if (featherPx > 0.5) {
      mctx.filter = `blur(${featherPx.toFixed(1)}px)`;
    }

    const cx = canvasW / 2 + (mask.x / 100) * canvasW;
    const cy = canvasH / 2 + (mask.y / 100) * canvasH;
    const mw = (Math.max(5, mask.width) / 100) * canvasW;
    const mh = (Math.max(5, mask.height) / 100) * canvasH;

    mctx.translate(cx, cy);
    mctx.rotate((mask.rotation * Math.PI) / 180);
    mctx.fillStyle = '#FFFFFF';

    if (mask.shape === 'rectangle') {
      mctx.fillRect(-mw / 2, -mh / 2, mw, mh);
    } else if (mask.shape === 'circle') {
      mctx.beginPath();
      mctx.ellipse(0, 0, mw / 2, mh / 2, 0, 0, Math.PI * 2);
      mctx.fill();
    } else if (mask.shape === 'linear') {
      const diag = Math.hypot(canvasW, canvasH) * 1.5;
      mctx.fillRect(-diag, -diag, diag * 2, diag);
    }

    mctx.restore();

    tctx.save();
    tctx.globalCompositeOperation = mask.invert ? 'destination-out' : 'destination-in';
    tctx.drawImage(maskCanvas, 0, 0);
    tctx.restore();
  }

  private applyChromaKey(
    sourceEl: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    drawW: number,
    drawH: number,
    ck: ClipChromaKey,
    isExport: boolean
  ): HTMLCanvasElement {
    const maxDim = isExport ? 1280 : 640;
    const scale = Math.min(1, maxDim / Math.max(1, drawW, drawH));
    const kw = Math.max(4, Math.round(drawW * scale));
    const kh = Math.max(4, Math.round(drawH * scale));
    const chromaCanvas = this.getScratchCanvas('chromaCanvas', kw, kh);
    const cctx = chromaCanvas.getContext('2d', {willReadFrequently: true});
    if (!cctx) return chromaCanvas;

    cctx.clearRect(0, 0, kw, kh);
    cctx.drawImage(sourceEl, sx, sy, sw, sh, 0, 0, kw, kh);
    const imgData = cctx.getImageData(0, 0, kw, kh);
    const data = imgData.data;

    const hex = ck.color.replace('#', '');
    const keyR = parseInt(hex.slice(0, 2), 16) || 0;
    const keyG = parseInt(hex.slice(2, 4), 16) || 217;
    const keyB = parseInt(hex.slice(4, 6), 16) || 54;

    const keyCb = -0.168736 * keyR - 0.331264 * keyG + 0.5 * keyB;
    const keyCr = 0.5 * keyR - 0.418688 * keyG - 0.081312 * keyB;

    const simThresh = 10 + (ck.similarity / 100) * 95;
    const smoothRange = 2 + (ck.smoothness / 100) * 55;
    const spillAmt = ck.spill / 100;
    const greenDom = keyG >= keyR && keyG >= keyB;
    const blueDom = !greenDom && keyB >= keyR && keyB >= keyG;

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const cb = -0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 0.5 * r - 0.418688 * g - 0.081312 * b;
      const dist = Math.hypot(cb - keyCb, cr - keyCr);

      if (dist <= simThresh) {
        data[i + 3] = 0;
      } else if (dist < simThresh + smoothRange) {
        const alphaScale = (dist - simThresh) / smoothRange;
        data[i + 3] = Math.round(data[i + 3] * alphaScale);
      }

      if (data[i + 3] > 0 && spillAmt > 0) {
        if (greenDom) {
          const avg = (r + b) * 0.5;
          if (g > avg) data[i + 1] = Math.round(g - (g - avg) * spillAmt);
        } else if (blueDom) {
          const avg = (r + g) * 0.5;
          if (b > avg) data[i + 2] = Math.round(b - (b - avg) * spillAmt);
        } else {
          const avg = (g + b) * 0.5;
          if (r > avg) data[i] = Math.round(r - (r - avg) * spillAmt);
        }
      }
    }

    cctx.putImageData(imgData, 0, 0);
    return chromaCanvas;
  }

  private cacheVideoFrame(clipId: string, video: HTMLVideoElement): void {
    const maxW = 720;
    const scale = video.videoWidth > maxW ? maxW / video.videoWidth : 1;
    const w = Math.max(2, Math.round(video.videoWidth * scale));
    const h = Math.max(2, Math.round(video.videoHeight * scale));
    let cache = this.lastVideoFrames.get(clipId);
    if (!cache) {
      cache = document.createElement('canvas');
      this.lastVideoFrames.set(clipId, cache);
    }
    if (cache.width !== w) cache.width = w;
    if (cache.height !== h) cache.height = h;
    const cctx = cache.getContext('2d');
    if (cctx) {
      cctx.drawImage(video, 0, 0, w, h);
    }
  }

  private renderColorAndEffectOverlays(
    ctx: CanvasRenderingContext2D,
    color: ClipColorAdjustments,
    drawW: number,
    drawH: number
  ): void {
    // Temperature & tint subtle color wash
    if (Math.abs(color.temperature) > 2) {
      ctx.save();
      ctx.globalCompositeOperation = 'soft-light';
      ctx.fillStyle =
        color.temperature > 0
          ? `rgba(255, 165, 60, ${Math.min(0.45, color.temperature / 200)})`
          : `rgba(60, 150, 255, ${Math.min(0.45, -color.temperature / 200)})`;
      ctx.fillRect(-drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
    }

    if (color.effectPreset === 'soft-glow') {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const grad = ctx.createRadialGradient(0, 0, drawW * 0.05, 0, 0, drawW * 0.6);
      grad.addColorStop(0, 'rgba(255,245,230,0.22)');
      grad.addColorStop(1, 'rgba(255,245,230,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(-drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
    }

    if (color.effectPreset === 'chromatic') {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.strokeStyle = 'rgba(255, 0, 90, 0.28)';
      ctx.lineWidth = Math.max(2, drawW * 0.005);
      ctx.strokeRect(-drawW / 2 + 4, -drawH / 2, drawW - 8, drawH);
      ctx.strokeStyle = 'rgba(0, 220, 255, 0.28)';
      ctx.strokeRect(-drawW / 2 - 4, -drawH / 2, drawW - 8, drawH);
      ctx.restore();
    }

    if (color.effectPreset === 'film-grain') {
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.035)';
      for (let i = 0; i < 65; i++) {
        const rx = (Math.random() - 0.5) * drawW;
        const ry = (Math.random() - 0.5) * drawH;
        ctx.fillRect(rx, ry, 2, 2);
      }
      ctx.restore();
    }

    const vigAmount = color.effectPreset === 'vignette-heavy' ? Math.max(65, color.vignette) : color.vignette;
    if (vigAmount > 2) {
      ctx.save();
      const rOuter = Math.hypot(drawW / 2, drawH / 2);
      const grad = ctx.createRadialGradient(0, 0, rOuter * 0.35, 0, 0, rOuter);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, `rgba(0,0,0,${Math.min(0.9, vigAmount / 105)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(-drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
    }
  }

  private renderTextLayer(
    ctx: CanvasRenderingContext2D,
    t: ClipTextData,
    clip: TimelineClip,
    time: number,
    coordScale: number
  ): void {
    const elapsed = time - clip.startTime;
    const remaining = clip.startTime + clip.duration - time;
    const animDur = Math.max(0.05, t.animationDuration);

    let animAlpha = 1;
    let animOffsetX = 0;
    let animOffsetY = 0;
    let animScale = 1;

    if (t.animationIn !== 'none' && elapsed < animDur) {
      const p = Math.max(0, Math.min(1, elapsed / animDur));
      const e = 1 - Math.pow(1 - p, 3);
      if (t.animationIn === 'fade') animAlpha *= e;
      if (t.animationIn === 'slide-up') {
        animAlpha *= e;
        animOffsetY += (1 - e) * 60 * coordScale;
      }
      if (t.animationIn === 'slide-down') {
        animAlpha *= e;
        animOffsetY -= (1 - e) * 60 * coordScale;
      }
      if (t.animationIn === 'slide-left') {
        animAlpha *= e;
        animOffsetX += (1 - e) * 90 * coordScale;
      }
      if (t.animationIn === 'scale') {
        animAlpha *= e;
        animScale *= 0.65 + 0.35 * e;
      }
    }

    if (t.animationOut !== 'none' && remaining < animDur) {
      const p = Math.max(0, Math.min(1, remaining / animDur));
      const e = 1 - Math.pow(1 - p, 3);
      if (t.animationOut === 'fade') animAlpha *= e;
      if (t.animationOut === 'slide-up') {
        animAlpha *= e;
        animOffsetY -= (1 - e) * 60 * coordScale;
      }
      if (t.animationOut === 'slide-down') {
        animAlpha *= e;
        animOffsetY += (1 - e) * 60 * coordScale;
      }
      if (t.animationOut === 'slide-left') {
        animAlpha *= e;
        animOffsetX -= (1 - e) * 90 * coordScale;
      }
      if (t.animationOut === 'scale') {
        animAlpha *= e;
        animScale *= 0.7 + 0.3 * e;
      }
    }

    ctx.save();
    ctx.globalAlpha *= animAlpha;
    ctx.translate(animOffsetX, animOffsetY);
    ctx.scale(animScale, animScale);

    const fontSize = Math.max(12, t.fontSize * coordScale);
    ctx.font = `${t.fontWeight} ${fontSize}px "${t.fontFamily}", sans-serif`;
    ctx.textAlign = t.align;
    ctx.textBaseline = 'middle';

    const lines = (t.content || '').split('\n');
    const lineHeightPx = fontSize * t.lineHeight;
    const totalHeight = lines.length * lineHeightPx;

    let maxLineWidth = 0;
    for (const line of lines) {
      const w = ctx.measureText(line).width + Math.max(0, line.length - 1) * t.letterSpacing * coordScale;
      if (w > maxLineWidth) maxLineWidth = w;
    }

    // Background pill/box behind text
    if (t.backgroundOpacity > 0.01) {
      const padX = fontSize * 0.55;
      const padY = fontSize * 0.3;
      const boxW = maxLineWidth + padX * 2;
      const boxH = totalHeight + padY * 2;
      const boxX = t.align === 'left' ? -padX : t.align === 'right' ? -boxW + padX : -boxW / 2;
      const boxY = -boxH / 2;
      ctx.save();
      ctx.globalAlpha *= t.backgroundOpacity;
      ctx.fillStyle = t.backgroundColor;
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, 10 * coordScale);
      ctx.fill();
      ctx.restore();
    }

    if (t.shadowBlur > 0) {
      ctx.shadowColor = t.shadowColor;
      ctx.shadowBlur = t.shadowBlur * coordScale;
      ctx.shadowOffsetY = 2 * coordScale;
    }

    lines.forEach((line, idx) => {
      const y = -totalHeight / 2 + lineHeightPx * (idx + 0.5);
      if (t.strokeWidth > 0) {
        ctx.strokeStyle = t.strokeColor;
        ctx.lineWidth = t.strokeWidth * coordScale;
        ctx.lineJoin = 'round';
        ctx.strokeText(line, 0, y);
      }
      ctx.fillStyle = t.color;
      ctx.fillText(line, 0, y);
    });

    ctx.restore();
  }

  private renderStickerLayer(
    ctx: CanvasRenderingContext2D,
    s: ClipStickerData,
    coordScale: number,
    clip: TimelineClip,
    time: number
  ): void {
    const size = 220 * coordScale;
    ctx.save();

    if (s.shape === 'arrow-right') {
      ctx.fillStyle = s.primaryColor;
      ctx.beginPath();
      ctx.moveTo(-size * 0.55, -size * 0.16);
      ctx.lineTo(size * 0.12, -size * 0.16);
      ctx.lineTo(size * 0.12, -size * 0.38);
      ctx.lineTo(size * 0.58, 0);
      ctx.lineTo(size * 0.12, size * 0.38);
      ctx.lineTo(size * 0.12, size * 0.16);
      ctx.lineTo(-size * 0.55, size * 0.16);
      ctx.closePath();
      ctx.fill();
    } else if (s.shape === 'circle-badge') {
      ctx.strokeStyle = s.primaryColor;
      ctx.lineWidth = 14 * coordScale;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.45, 0, Math.PI * 2);
      ctx.stroke();
    } else if (s.shape === 'callout-box') {
      ctx.fillStyle = s.primaryColor;
      ctx.beginPath();
      ctx.roundRect(-size * 0.7, -size * 0.25, size * 1.4, size * 0.5, 16 * coordScale);
      ctx.fill();
      ctx.fillStyle = s.secondaryColor;
      ctx.font = `700 ${34 * coordScale}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(s.label || 'KEY MOMENT', 0, 0);
    } else if (s.shape === 'progress-bar') {
      const progress = Math.max(0, Math.min(1, (time - clip.startTime) / Math.max(0.1, clip.duration)));
      const w = size * 2.2;
      const h = 24 * coordScale;
      ctx.fillStyle = s.secondaryColor;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, h / 2);
      ctx.fill();
      ctx.fillStyle = s.primaryColor;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, Math.max(h, w * progress), h, h / 2);
      ctx.fill();
    } else if (s.shape === 'starburst') {
      ctx.fillStyle = s.primaryColor;
      ctx.beginPath();
      const spikes = 10;
      for (let i = 0; i < spikes * 2; i++) {
        const r = i % 2 === 0 ? size * 0.5 : size * 0.24;
        const angle = (i * Math.PI) / spikes;
        const px = Math.cos(angle) * r;
        const py = Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    } else if (s.shape === 'play-ring') {
      ctx.fillStyle = s.primaryColor;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = s.secondaryColor;
      ctx.beginPath();
      ctx.moveTo(-size * 0.12, -size * 0.2);
      ctx.lineTo(size * 0.22, 0);
      ctx.lineTo(-size * 0.12, size * 0.2);
      ctx.closePath();
      ctx.fill();
    } else if (s.shape === 'frame-corner') {
      const w = size * 1.6;
      const h = size * 1.1;
      const len = size * 0.3;
      ctx.strokeStyle = s.primaryColor;
      ctx.lineWidth = 8 * coordScale;
      const corners = [
        [-w / 2, -h / 2, 1, 1],
        [w / 2, -h / 2, -1, 1],
        [-w / 2, h / 2, 1, -1],
        [w / 2, h / 2, -1, -1],
      ];
      for (const [x, y, sx, sy] of corners) {
        ctx.beginPath();
        ctx.moveTo(x, y + sy * len);
        ctx.lineTo(x, y);
        ctx.lineTo(x + sx * len, y);
        ctx.stroke();
      }
    } else if (s.shape === 'divider-line') {
      ctx.strokeStyle = s.primaryColor;
      ctx.lineWidth = 8 * coordScale;
      ctx.beginPath();
      ctx.moveTo(-size * 1.2, 0);
      ctx.lineTo(size * 1.2, 0);
      ctx.stroke();
    }

    ctx.restore();
  }

  public getClipBounds(
    ctx: CanvasRenderingContext2D,
    clip: TimelineClip,
    canvasW: number,
    canvasH: number,
    assetsById: Map<string, MediaAsset>,
    time?: number
  ): ClipCanvasBounds {
    const tf = time !== undefined ? evaluateClipTransformAtTime(clip, time) : clip.transform;
    const coordScale = canvasW / 1920;
    const cx = canvasW / 2 + tf.x * coordScale;
    const cy = canvasH / 2 + tf.y * coordScale;
    const scale = tf.scale;

    let halfW = 160 * coordScale * scale;
    let halfH = 90 * coordScale * scale;

    if (clip.kind === 'video' || clip.kind === 'image') {
      const asset = clip.mediaAssetId ? assetsById.get(clip.mediaAssetId) : undefined;
      let srcW = asset?.width || 1920;
      let srcH = asset?.height || 1080;

      if (clip.kind === 'video') {
        const v = this.videoPool.get(clip.id);
        if (v && v.videoWidth > 0) {
          srcW = v.videoWidth;
          srcH = v.videoHeight;
        }
      } else if (asset) {
        const img = this.imagePool.get(asset.id);
        if (img && img.naturalWidth > 0) {
          srcW = img.naturalWidth;
          srcH = img.naturalHeight;
        }
      }

      const sw = Math.max(2, srcW * (1 - tf.cropLeft - tf.cropRight));
      const sh = Math.max(2, srcH * (1 - tf.cropTop - tf.cropBottom));
      const fitScale = Math.min(canvasW / sw, canvasH / sh);
      halfW = (sw * fitScale * scale) / 2;
      halfH = (sh * fitScale * scale) / 2;
    } else if (clip.kind === 'text' && clip.textData) {
      const t = clip.textData;
      const fontSize = Math.max(12, t.fontSize * coordScale);
      ctx.save();
      ctx.font = `${t.fontWeight} ${fontSize}px "${t.fontFamily}", sans-serif`;
      const lines = (t.content || '').split('\n');
      const lineHeightPx = fontSize * t.lineHeight;
      let maxLineWidth = 0;
      for (const line of lines) {
        const w = ctx.measureText(line).width + Math.max(0, line.length - 1) * t.letterSpacing * coordScale;
        if (w > maxLineWidth) maxLineWidth = w;
      }
      ctx.restore();
      const padX = fontSize * 0.55;
      const padY = fontSize * 0.35;
      halfW = ((Math.max(40, maxLineWidth) + padX * 2) * scale) / 2;
      halfH = ((lines.length * lineHeightPx + padY * 2) * scale) / 2;
    } else if (clip.kind === 'sticker' && clip.stickerData) {
      const size = 220 * coordScale;
      const shape = clip.stickerData.shape;
      if (shape === 'progress-bar') {
        halfW = size * 1.1 * scale;
        halfH = 20 * coordScale * scale;
      } else if (shape === 'callout-box' || shape === 'frame-corner') {
        halfW = size * 0.8 * scale;
        halfH = size * 0.55 * scale;
      } else if (shape === 'divider-line') {
        halfW = size * 1.2 * scale;
        halfH = 24 * coordScale * scale;
      } else {
        halfW = size * 0.6 * scale;
        halfH = size * 0.6 * scale;
      }
    } else if (clip.kind === 'adjustment') {
      halfW = canvasW / 2;
      halfH = canvasH / 2;
    }

    return {
      cx,
      cy,
      halfW: Math.max(16, halfW),
      halfH: Math.max(16, halfH),
      rotationDeg: tf.rotation,
    };
  }

  private drawSelectionOutline(
    ctx: CanvasRenderingContext2D,
    clip: TimelineClip,
    canvasW: number,
    canvasH: number,
    assetsById: Map<string, MediaAsset>,
    time?: number
  ): void {
    const bounds = this.getClipBounds(ctx, clip, canvasW, canvasH, assetsById, time);
    // Keep outline visible inside canvas edges if full-bleed
    const inset = Math.max(3, canvasW / 320);
    const boxW = Math.min(canvasW - inset * 2, bounds.halfW * 2);
    const boxH = Math.min(canvasH - inset * 2, bounds.halfH * 2);
    const handleSize = Math.max(7, Math.round(canvasW / 160));
    const rotHandleDist = Math.max(18, Math.round(canvasW / 55));

    ctx.save();
    ctx.translate(bounds.cx, bounds.cy);
    ctx.rotate((bounds.rotationDeg * Math.PI) / 180);
    ctx.strokeStyle = '#7E6FFF';
    ctx.lineWidth = Math.max(1.5, canvasW / 720);
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(-boxW / 2, -boxH / 2, boxW, boxH);
    ctx.setLineDash([]);

    // Top rotation stem & knob (only when box isn't touching top border)
    const knobY = Math.max(-bounds.cy + handleSize + 4, -boxH / 2 - rotHandleDist);
    if (knobY < -boxH / 2 - 6) {
      ctx.beginPath();
      ctx.moveTo(0, -boxH / 2);
      ctx.lineTo(0, knobY);
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, knobY, handleSize * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    const corners = [
      [-boxW / 2, -boxH / 2],
      [boxW / 2, -boxH / 2],
      [-boxW / 2, boxH / 2],
      [boxW / 2, boxH / 2],
    ];
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#6D5DFB';
    for (const [hx, hy] of corners) {
      ctx.fillRect(hx - handleSize / 2, hy - handleSize / 2, handleSize, handleSize);
      ctx.strokeRect(hx - handleSize / 2, hy - handleSize / 2, handleSize, handleSize);
    }
    ctx.restore();
  }

  private drawSafeAreaGuides(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    // Action safe 90%
    ctx.strokeRect(w * 0.05, h * 0.05, w * 0.9, h * 0.9);
    // Title safe 80%
    ctx.strokeStyle = 'rgba(109, 93, 251, 0.55)';
    ctx.strokeRect(w * 0.1, h * 0.1, w * 0.8, h * 0.8);
    // Center crosshair
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.beginPath();
    ctx.moveTo(w / 2 - 12, h / 2);
    ctx.lineTo(w / 2 + 12, h / 2);
    ctx.moveTo(w / 2, h / 2 - 12);
    ctx.lineTo(w / 2, h / 2 + 12);
    ctx.stroke();
    ctx.restore();
  }
}

export const previewCompositor = new TimelineCompositor();
