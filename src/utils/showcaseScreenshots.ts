import type { MediaAsset, ProjectDocument, TimelineClip } from '../types/editor';
import { type MediaElementCache, renderProjectFrame } from './compositor';
import {
  createShowcaseSeedBundle,
  SHOWCASE_MEDIA_IDS,
  SHOWCASE_SCENE_URLS,
  SHOWCASE_SLIDE_SPECS,
  type ShowcaseSlideSpec,
} from './showcaseProject';

export interface RenderedShowcaseSlide extends ShowcaseSlideSpec {
  imageUrl: string;
}

function buildFallbackSceneMap(mediaAssets: MediaAsset[]): Map<string, MediaAsset> {
  const map = new Map<string, MediaAsset>();
  for (const asset of mediaAssets) {
    if (asset.id === SHOWCASE_MEDIA_IDS.cosmos) {
      map.set(asset.id, {
        ...asset,
        source: 'procedural',
        sceneId: 'cosmos-drift',
        palette: ['#070B1E', '#00E5D1', '#6366F1'],
      });
    } else if (asset.id === SHOWCASE_MEDIA_IDS.orbit) {
      map.set(asset.id, {
        ...asset,
        source: 'procedural',
        sceneId: 'ocean-sunset',
        palette: ['#0B192C', '#00E5D1', '#F59E0B'],
      });
    } else if (asset.id === SHOWCASE_MEDIA_IDS.observatory) {
      map.set(asset.id, {
        ...asset,
        source: 'procedural',
        sceneId: 'alpine-mist',
        palette: ['#080C18', '#00E5D1', '#818CF8'],
      });
    } else {
      map.set(asset.id, asset);
    }
  }
  return map;
}

function resolveMediaMapForRender(
  mediaAssets: MediaAsset[],
  loadedImages: Map<string, HTMLImageElement>
): { mediaMap: Map<string, MediaAsset>; elementCache: MediaElementCache } {
  const fallbackMap = buildFallbackSceneMap(mediaAssets);
  const mediaMap = new Map<string, MediaAsset>();
  const images = new Map<string, HTMLImageElement>();

  for (const asset of mediaAssets) {
    const loaded = loadedImages.get(asset.id);
    if (loaded && loaded.complete && loaded.naturalWidth > 0) {
      mediaMap.set(asset.id, asset);
      images.set(asset.id, loaded);
    } else {
      mediaMap.set(asset.id, fallbackMap.get(asset.id) || asset);
    }
  }

  return {
    mediaMap,
    elementCache: {
      videos: new Map(),
      images,
      lastFrames: new Map(),
    },
  };
}

function drawRoundedPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke?: string
): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function renderTimelineStudioScreenshot(
  project: ProjectDocument,
  mediaMap: Map<string, MediaAsset>,
  elementCache: MediaElementCache,
  seekTime: number
): string {
  const W = 1280;
  const H = 720;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Base app background
  ctx.fillStyle = '#0F1114';
  ctx.fillRect(0, 0, W, H);

  // TopBar (48px)
  ctx.fillStyle = '#17191D';
  ctx.fillRect(0, 0, W, 48);
  ctx.fillStyle = '#2E3138';
  ctx.fillRect(0, 47, W, 1);

  ctx.fillStyle = '#00E5D1';
  ctx.beginPath();
  ctx.arc(24, 24, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 14px "Inter", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('Touch Cut', 40, 24);

  ctx.fillStyle = '#A0A0A8';
  ctx.font = '500 13px "Inter", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(project.name, W / 2, 24);

  drawRoundedPanel(ctx, W - 118, 10, 98, 28, 6, '#00E5D1');
  ctx.fillStyle = '#090B0E';
  ctx.font = '600 12px "Inter", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Export 1080p', W - 69, 24);

  // Main workspace geometry
  const topY = 48;
  const timelineY = 480;
  const stageTopH = timelineY - topY;
  const railW = 58;
  const leftDrawerW = 248;
  const rightInspectorW = 252;
  const leftEnd = railW + leftDrawerW;
  const rightStart = W - rightInspectorW;

  // Left Rail
  ctx.fillStyle = '#14161A';
  ctx.fillRect(0, topY, railW, stageTopH);
  ctx.fillStyle = '#2E3138';
  ctx.fillRect(railW - 1, topY, 1, stageTopH);
  const railTabs = ['Media', 'Audio', 'Text', 'FX', 'Trans', 'Captions', 'Doc'];
  railTabs.forEach((lbl, idx) => {
    const ry = topY + 14 + idx * 54;
    if (idx === 0) {
      drawRoundedPanel(ctx, 8, ry - 6, railW - 16, 42, 8, '#22252B', '#00E5D1');
    }
    ctx.fillStyle = idx === 0 ? '#00E5D1' : '#94A3B8';
    ctx.font = '500 10px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(lbl, railW / 2, ry + 16);
  });

  // Left Media Bin showing actual showcase media thumbnails
  ctx.fillStyle = '#17191D';
  ctx.fillRect(railW, topY, leftDrawerW, stageTopH);
  ctx.fillStyle = '#2E3138';
  ctx.fillRect(leftEnd - 1, topY, 1, stageTopH);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 12px "Inter", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Project Media Bin', railW + 14, topY + 24);

  const thumbIds = [
    SHOWCASE_MEDIA_IDS.cosmos,
    SHOWCASE_MEDIA_IDS.orbit,
    SHOWCASE_MEDIA_IDS.observatory,
  ];
  thumbIds.forEach((id, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const tx = railW + 14 + col * 112;
    const ty = topY + 46 + row * 94;
    const tw = 104;
    const th = 58;
    drawRoundedPanel(ctx, tx - 2, ty - 2, tw + 4, th + 24, 6, '#22252B', idx === 1 ? '#00E5D1' : '#2E3138');
    const img = elementCache.images.get(id);
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, tx, ty, tw, th);
    } else {
      ctx.fillStyle = idx === 0 ? '#0C1830' : idx === 1 ? '#12283A' : '#141B2D';
      ctx.fillRect(tx, ty, tw, th);
    }
    ctx.fillStyle = '#D4D4D8';
    ctx.font = '500 9px "Inter", sans-serif';
    ctx.fillText(
      idx === 0 ? 'Cosmos Nebula' : idx === 1 ? 'Earth Sunrise' : 'Observatory',
      tx + 2,
      ty + th + 12
    );
  });

  // Right Inspector Panel
  ctx.fillStyle = '#17191D';
  ctx.fillRect(rightStart, topY, rightInspectorW, stageTopH);
  ctx.fillStyle = '#2E3138';
  ctx.fillRect(rightStart, topY, 1, stageTopH);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 12px "Inter", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Video · Transform & Color', rightStart + 14, topY + 24);

  const sliders: Array<[string, number, string]> = [
    ['Scale', 0.72, '108%'],
    ['Opacity', 0.94, '100%'],
    ['Brightness', 0.56, '+6'],
    ['Contrast', 0.64, '+10'],
    ['Saturation', 0.62, '+8'],
    ['Auto Ducking', 0.55, '-55%'],
  ];
  sliders.forEach(([label, frac, val], idx) => {
    const sy = topY + 58 + idx * 54;
    ctx.fillStyle = '#A0A0A8';
    ctx.font = '500 11px "Inter", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(label, rightStart + 14, sy);
    ctx.fillStyle = '#00E5D1';
    ctx.textAlign = 'right';
    ctx.fillText(val, rightStart + rightInspectorW - 14, sy);

    ctx.fillStyle = '#22252B';
    ctx.beginPath();
    ctx.roundRect(rightStart + 14, sy + 14, rightInspectorW - 28, 6, 3);
    ctx.fill();
    ctx.fillStyle = '#00E5D1';
    ctx.beginPath();
    ctx.roundRect(rightStart + 14, sy + 14, (rightInspectorW - 28) * frac, 6, 3);
    ctx.fill();
  });

  // Center Preview Stage rendering REAL showcase project frame at seekTime
  const stageW = rightStart - leftEnd;
  const canvasBoxW = Math.min(stageW - 44, 592);
  const canvasBoxH = Math.round((canvasBoxW * 9) / 16);
  const canvasBoxX = leftEnd + Math.round((stageW - canvasBoxW) / 2);
  const canvasBoxY = topY + Math.round((stageTopH - 36 - canvasBoxH) / 2);

  ctx.save();
  ctx.beginPath();
  ctx.rect(canvasBoxX, canvasBoxY, canvasBoxW, canvasBoxH);
  ctx.clip();
  ctx.translate(canvasBoxX, canvasBoxY);
  renderProjectFrame({
    ctx,
    width: canvasBoxW,
    height: canvasBoxH,
    backgroundColor: project.backgroundColor,
    canvasBlur: project.canvasBlur,
    tracks: project.tracks,
    clips: project.clips,
    mediaMap,
    elementCache,
    time: seekTime,
    showSelectionGuides: false,
  });
  ctx.restore();

  // Selection handles on active preview stage
  ctx.strokeStyle = '#00E5D1';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(canvasBoxX, canvasBoxY, canvasBoxW, canvasBoxH);
  const corners = [
    [canvasBoxX, canvasBoxY],
    [canvasBoxX + canvasBoxW, canvasBoxY],
    [canvasBoxX, canvasBoxY + canvasBoxH],
    [canvasBoxX + canvasBoxW, canvasBoxY + canvasBoxH],
  ];
  for (const [cx, cy] of corners) {
    ctx.fillStyle = '#00E5D1';
    ctx.fillRect(cx - 4, cy - 4, 8, 8);
  }

  // Player transport bar under preview
  ctx.fillStyle = '#A0A0A8';
  ctx.font = '500 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('00:08.4 / 00:18.0', leftEnd + 22, timelineY - 18);
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.fillText('▶  16:9  ·  Fit  ·  Guides On', leftEnd + stageW / 2, timelineY - 18);

  // Bottom Multi-Track Timeline Dock
  ctx.fillStyle = '#131519';
  ctx.fillRect(0, timelineY, W, H - timelineY);
  ctx.fillStyle = '#2E3138';
  ctx.fillRect(0, timelineY, W, 1);

  // Timeline Toolbar + Ruler
  ctx.fillStyle = '#17191D';
  ctx.fillRect(0, timelineY + 1, W, 34);
  ctx.fillStyle = '#2E3138';
  ctx.fillRect(0, timelineY + 35, W, 1);
  ctx.fillStyle = '#D4D4D8';
  ctx.font = '500 11px "Inter", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Split (S)   ·   Duplicate   ·   Delete   ·   Magnetic Snap: On', 16, timelineY + 18);

  const trackLabelW = 132;
  const trackAreaW = W - trackLabelW - 24;
  const totalDur = 18;

  // Time Ruler
  const rulerY = timelineY + 36;
  ctx.fillStyle = '#17191D';
  ctx.fillRect(trackLabelW, rulerY, W - trackLabelW, 22);
  for (let sec = 0; sec <= 18; sec += 2) {
    const rx = trackLabelW + (sec / totalDur) * trackAreaW;
    ctx.fillStyle = '#3F4451';
    ctx.fillRect(rx, rulerY + 14, 1, 8);
    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`00:${String(sec).padStart(2, '0')}`, rx, rulerY + 8);
  }

  // Render actual project tracks & clips
  const trackRows: Array<{ label: string; match: (c: TimelineClip) => boolean; color: string; border: string }> = [
    { label: 'Text / Captions', match: (c) => c.trackType === 'text', color: 'rgba(245, 158, 11, 0.22)', border: '#F59E0B' },
    { label: 'Video 2 · Doc', match: (c) => c.trackType === 'overlay', color: 'rgba(56, 189, 248, 0.22)', border: '#38BDF8' },
    { label: 'Main Video', match: (c) => c.trackType === 'main', color: 'rgba(0, 229, 209, 0.18)', border: '#00E5D1' },
    { label: 'Audio 1 · Music', match: (c) => c.trackId === 'track-audio-1', color: 'rgba(16, 185, 129, 0.2)', border: '#10B981' },
    { label: 'Audio 2 · Voice', match: (c) => c.trackId === 'track-audio-2', color: 'rgba(168, 85, 247, 0.22)', border: '#A855F7' },
  ];

  trackRows.forEach((row, idx) => {
    const ry = rulerY + 26 + idx * 30;
    ctx.fillStyle = '#17191D';
    ctx.fillRect(0, ry, trackLabelW - 1, 26);
    ctx.fillStyle = '#A0A0A8';
    ctx.font = '500 10px "Inter", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(row.label, 12, ry + 13);

    const rowClips = project.clips.filter(row.match);
    for (const clip of rowClips) {
      const cx = trackLabelW + (clip.startTime / totalDur) * trackAreaW;
      const cw = Math.max(24, (clip.duration / totalDur) * trackAreaW - 3);
      drawRoundedPanel(ctx, cx, ry + 1, cw, 24, 5, row.color, row.border);
      ctx.save();
      ctx.beginPath();
      ctx.rect(cx + 4, ry + 1, cw - 8, 24);
      ctx.clip();
      ctx.fillStyle = '#F4F5F7';
      ctx.font = '500 10px "Inter", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(clip.name, cx + 6, ry + 13);
      ctx.restore();
    }
  });

  // Cyan Playhead Line across ruler & tracks
  const playX = trackLabelW + (seekTime / totalDur) * trackAreaW;
  ctx.fillStyle = '#00E5D1';
  ctx.fillRect(playX - 1, rulerY, 2, H - rulerY);
  ctx.beginPath();
  ctx.moveTo(playX - 6, rulerY);
  ctx.lineTo(playX + 6, rulerY);
  ctx.lineTo(playX, rulerY + 8);
  ctx.closePath();
  ctx.fill();

  return canvas.toDataURL('image/jpeg', 0.88);
}

function renderVerticalShortsScreenshot(
  project: ProjectDocument,
  mediaMap: Map<string, MediaAsset>,
  elementCache: MediaElementCache,
  seekTime: number
): string {
  const W = 1280;
  const H = 720;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#0A0C10';
  ctx.fillRect(0, 0, W, H);

  // Subtle ambient background glow from Earth sunrise
  const bgImg = elementCache.images.get(SHOWCASE_MEDIA_IDS.orbit);
  if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.filter = 'blur(26px)';
    ctx.drawImage(bgImg, -40, -40, W + 80, H + 80);
    ctx.restore();
  }

  // Vertical 9:16 Phone/Canvas Frame centered cleanly inside 16:9 stage
  const vH = 636;
  const vW = Math.round((vH * 9) / 16); // 358px
  const vx = Math.round(W * 0.34 - vW / 2);
  const vy = Math.round((H - vH) / 2);

  // Clone a 9:16 Shorts adaptation of the showcase project at seekTime
  const shortsClips = project.clips.map((c) => {
    if (c.id === 'sc-captions-bn') {
      return {
        ...c,
        transform: { ...c.transform, y: 0.24, scale: 0.94 },
        textStyle: c.textStyle ? { ...c.textStyle, fontSize: 32 } : undefined,
      };
    }
    return c;
  });

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(vx, vy, vW, vH, 16);
  ctx.clip();
  ctx.translate(vx, vy);
  renderProjectFrame({
    ctx,
    width: vW,
    height: vH,
    backgroundColor: '#0A0D14',
    canvasBlur: 22,
    tracks: project.tracks,
    clips: shortsClips,
    mediaMap,
    elementCache,
    time: seekTime,
    showSelectionGuides: false,
  });
  ctx.restore();

  ctx.strokeStyle = '#00E5D1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(vx, vy, vW, vH, 16);
  ctx.stroke();

  // Safe zone guides inside 9:16 preview
  ctx.save();
  ctx.strokeStyle = 'rgba(0, 229, 209, 0.35)';
  ctx.setLineDash([5, 5]);
  ctx.strokeRect(vx + 18, vy + 56, vW - 36, vH - 130);
  ctx.restore();

  // Studio Ratio Specs Panel on the right
  const infoX = vx + vW + 76;
  ctx.fillStyle = '#00E5D1';
  ctx.font = '600 13px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('9:16 VERTICAL SHORTS & REELS', infoX, 220);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 28px "Inter", sans-serif';
  ctx.fillText('Auto Canvas Blur & Reframe', infoX, 266);

  ctx.fillStyle = '#A0A0A8';
  ctx.font = '400 15px "Inter", sans-serif';
  const lines = [
    'Switch any 16:9 documentary to 9:16 vertical',
    'with blurred cosmos background fill, Reels',
    'safe-zone overlays, and Bangla word-punch',
    'captions rendered directly inside your browser.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, infoX, 314 + i * 26));

  const badges = ['1080 × 1920', 'Safe Zone Guides', 'Bangla Captions'];
  badges.forEach((b, i) => {
    const bx = infoX + i * 164;
    drawRoundedPanel(ctx, bx, 456, 150, 34, 8, '#17191D', '#2E3138');
    ctx.fillStyle = i === 0 ? '#00E5D1' : '#E4E4E7';
    ctx.font = '500 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(b, bx + 75, 477);
  });

  return canvas.toDataURL('image/jpeg', 0.88);
}

function renderStandardFrameScreenshot(
  project: ProjectDocument,
  mediaMap: Map<string, MediaAsset>,
  elementCache: MediaElementCache,
  seekTime: number
): string {
  const W = 1280;
  const H = 720;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  renderProjectFrame({
    ctx,
    width: W,
    height: H,
    backgroundColor: project.backgroundColor,
    canvasBlur: project.canvasBlur,
    tracks: project.tracks,
    clips: project.clips,
    mediaMap,
    elementCache,
    time: seekTime,
    showSelectionGuides: false,
  });

  return canvas.toDataURL('image/jpeg', 0.88);
}

export function captureShowcaseThumbAt480(
  project: ProjectDocument,
  mediaAssets: MediaAsset[],
  loadedImages: Map<string, HTMLImageElement>
): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const { mediaMap, elementCache } = resolveMediaMapForRender(mediaAssets, loadedImages);
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 270;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;

  renderProjectFrame({
    ctx,
    width: 480,
    height: 270,
    backgroundColor: project.backgroundColor,
    canvasBlur: project.canvasBlur,
    tracks: project.tracks,
    clips: project.clips,
    mediaMap,
    elementCache,
    time: 1.6,
    showSelectionGuides: false,
  });

  return canvas.toDataURL('image/jpeg', 0.82);
}

export function renderShowcaseSlideScreenshots(
  projectOverride: ProjectDocument | null,
  mediaAssetsOverride: MediaAsset[] | null,
  loadedImages: Map<string, HTMLImageElement> = new Map()
): RenderedShowcaseSlide[] {
  const seed = createShowcaseSeedBundle();
  const project = projectOverride || seed.project;
  const mediaAssets =
    mediaAssetsOverride && mediaAssetsOverride.length > 0 ? mediaAssetsOverride : seed.mediaAssets;

  if (typeof document === 'undefined') {
    return SHOWCASE_SLIDE_SPECS.map((spec) => ({
      ...spec,
      imageUrl: SHOWCASE_SCENE_URLS.cosmos,
    }));
  }

  const { mediaMap, elementCache } = resolveMediaMapForRender(mediaAssets, loadedImages);

  return SHOWCASE_SLIDE_SPECS.map((spec) => {
    let imageUrl = '';
    if (spec.id === 'timeline') {
      imageUrl = renderTimelineStudioScreenshot(project, mediaMap, elementCache, spec.seekTime);
    } else if (spec.id === 'shorts') {
      imageUrl = renderVerticalShortsScreenshot(project, mediaMap, elementCache, spec.seekTime);
    } else {
      imageUrl = renderStandardFrameScreenshot(project, mediaMap, elementCache, spec.seekTime);
    }
    return {
      ...spec,
      imageUrl: imageUrl || SHOWCASE_SCENE_URLS.cosmos,
    };
  });
}

export function loadShowcaseSceneImages(
  onUpdate: (loaded: Map<string, HTMLImageElement>) => void
): () => void {
  if (typeof Image === 'undefined') return () => {};
  let cancelled = false;
  const map = new Map<string, HTMLImageElement>();

  const entries: Array<[string, string]> = [
    [SHOWCASE_MEDIA_IDS.cosmos, SHOWCASE_SCENE_URLS.cosmos],
    [SHOWCASE_MEDIA_IDS.orbit, SHOWCASE_SCENE_URLS.orbit],
    [SHOWCASE_MEDIA_IDS.observatory, SHOWCASE_SCENE_URLS.observatory],
  ];

  for (const [assetId, url] of entries) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      map.set(assetId, img);
      onUpdate(new Map(map));
    };
    img.src = url;
    if (img.complete && img.naturalWidth > 0) {
      map.set(assetId, img);
    }
  }

  if (map.size > 0) {
    onUpdate(new Map(map));
  }

  return () => {
    cancelled = true;
  };
}
