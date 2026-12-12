import type {
  ClipAdjustments,
  ClipAnnotation,
  ClipMaskConfig,
  DocCardConfig,
  DocChartConfig,
  DocMapConfig,
  DocNewspaperConfig,
  DocSplitCompareConfig,
  DocTimelineBarConfig,
  FilterPresetId,
  MediaAsset,
  StickerConfig,
  TimelineClip,
  TimelineTrack,
} from '../types/editor';
import {
  computeAnchoredPivot,
  evaluateBoxSafeZoneOverlap,
  type PlatformSafeZone,
  type SafeZoneWarningItem,
} from './canvasGuides';
import {
  parseKeywordPunchTokens,
  segmentOrthographicClusters,
  segmentWaveTokens,
  stripKeywordMarkers,
} from './banglaText';
import { applyChromaKeyToPixels } from './chromaKey';
import { applyAdvancedGradingToPixels, hasAdvancedColorGrading } from './colorGrading';
import {
  evaluateAnnotationAtTime,
  evaluateDocChartState,
  evaluateKenBurnsDelta,
  evaluateNewspaperAnimation,
  evaluateSplitComparePosition,
} from './docFeatures';
import { applyEasing, evaluateClipTransformAtTime } from './keyframes';
import { evaluateClipSpeedAtTime } from './speedRamp';
import { distributeWordTimingsForText, resolveSubtitleCueAtTime } from './subtitles';
import { getActiveClipsAtTime, getSourceTimeForClip } from '../utils/timeline';

let pixelateScratchCanvas: HTMLCanvasElement | null = null;
function getPixelateScratch(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (!pixelateScratchCanvas) {
    pixelateScratchCanvas = document.createElement('canvas');
  }
  if (pixelateScratchCanvas.width !== w || pixelateScratchCanvas.height !== h) {
    pixelateScratchCanvas.width = w;
    pixelateScratchCanvas.height = h;
  }
  return pixelateScratchCanvas;
}

let gradingScratchCanvas: HTMLCanvasElement | null = null;
function getGradingScratch(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (!gradingScratchCanvas) {
    gradingScratchCanvas = document.createElement('canvas');
  }
  if (gradingScratchCanvas.width !== w || gradingScratchCanvas.height !== h) {
    gradingScratchCanvas.width = w;
    gradingScratchCanvas.height = h;
  }
  return gradingScratchCanvas;
}

let layerScratchCanvas: HTMLCanvasElement | null = null;
function getLayerScratch(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (!layerScratchCanvas) {
    layerScratchCanvas = document.createElement('canvas');
  }
  if (layerScratchCanvas.width !== w || layerScratchCanvas.height !== h) {
    layerScratchCanvas.width = w;
    layerScratchCanvas.height = h;
  }
  return layerScratchCanvas;
}

let maskScratchCanvas: HTMLCanvasElement | null = null;
function getMaskScratch(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (!maskScratchCanvas) {
    maskScratchCanvas = document.createElement('canvas');
  }
  if (maskScratchCanvas.width !== w || maskScratchCanvas.height !== h) {
    maskScratchCanvas.width = w;
    maskScratchCanvas.height = h;
  }
  return maskScratchCanvas;
}

function drawMaskShape(
  mCtx: CanvasRenderingContext2D,
  mask: ClipMaskConfig,
  canvasW: number,
  canvasH: number
): void {
  const cx = canvasW / 2 + mask.x * canvasW;
  const cy = canvasH / 2 + mask.y * canvasH;
  const mw = Math.max(16, mask.width * canvasW);
  const mh = Math.max(16, mask.height * canvasH);
  const feather = Math.max(0, Math.min(60, mask.feather || 0));

  mCtx.save();
  mCtx.clearRect(0, 0, canvasW, canvasH);
  mCtx.translate(cx, cy);
  mCtx.rotate((mask.rotation * Math.PI) / 180);

  if (mask.shape === 'linear') {
    const fadeSpan = Math.max(4, feather * 2.5);
    const grad = mCtx.createLinearGradient(0, -fadeSpan, 0, fadeSpan);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    mCtx.fillStyle = grad;
    const big = Math.max(canvasW, canvasH) * 2.5;
    mCtx.fillRect(-big, -big, big * 2, big + fadeSpan);
    mCtx.restore();
    return;
  }

  if (feather > 0) {
    mCtx.filter = `blur(${feather.toFixed(1)}px)`;
  }
  mCtx.fillStyle = '#FFFFFF';

  if (mask.shape === 'circle') {
    mCtx.beginPath();
    mCtx.ellipse(0, 0, mw / 2, mh / 2, 0, 0, Math.PI * 2);
    mCtx.fill();
  } else if (mask.shape === 'rectangle') {
    const rad = Math.min(24, Math.min(mw, mh) * 0.08);
    mCtx.beginPath();
    mCtx.roundRect(-mw / 2, -mh / 2, mw, mh, rad);
    mCtx.fill();
  } else if (mask.shape === 'mirror') {
    const bigH = Math.max(canvasW, canvasH) * 2.5;
    mCtx.fillRect(-mw / 2, -bigH, mw, bigH * 2);
  }
  mCtx.filter = 'none';
  mCtx.restore();
}

export const FILTER_PRESETS: Array<{ id: FilterPresetId; label: string; css: string; accent: string }> = [
  { id: 'none', label: 'Original', css: 'none', accent: '#6B7280' },
  { id: 'vivid', label: 'Vivid', css: 'saturate(1.42) contrast(1.12) brightness(1.04)', accent: '#00E5D1' },
  { id: 'teal-orange', label: 'Teal & Orange', css: 'contrast(1.18) saturate(1.28) hue-rotate(-8deg)', accent: '#F59E0B' },
  { id: 'bw-noir', label: 'Noir B&W', css: 'grayscale(1) contrast(1.32) brightness(0.95)', accent: '#D1D5DB' },
  { id: 'vintage', label: 'Vintage 94', css: 'sepia(0.38) contrast(1.06) brightness(0.98) saturate(0.9)', accent: '#D97706' },
  { id: 'cool-cine', label: 'Nordic Cool', css: 'saturate(0.88) contrast(1.14) hue-rotate(12deg) brightness(0.98)', accent: '#38BDF8' },
  { id: 'warm-sunset', label: 'Golden Glow', css: 'sepia(0.18) saturate(1.36) brightness(1.06)', accent: '#FB7185' },
];

export function buildCanvasFilterString(filter: FilterPresetId, adj: ClipAdjustments): string {
  const parts: string[] = [];
  const preset = FILTER_PRESETS.find((f) => f.id === filter);
  if (preset && preset.css !== 'none') {
    parts.push(preset.css);
  }

  const b = Math.max(0.2, 1 + adj.brightness / 100);
  const c = Math.max(0.2, 1 + adj.contrast / 100);
  const s = Math.max(0, 1 + adj.saturation / 100);

  if (adj.brightness !== 0) parts.push(`brightness(${b.toFixed(2)})`);
  if (adj.contrast !== 0) parts.push(`contrast(${c.toFixed(2)})`);
  if (adj.saturation !== 0) parts.push(`saturate(${s.toFixed(2)})`);

  return parts.length > 0 ? parts.join(' ') : 'none';
}

/**
 * Deterministic high-definition procedural stock video renderer.
 * Renders rich animated scenes at any timestamp `t` in <1ms without network latency.
 */
export function drawProceduralScene(
  ctx: CanvasRenderingContext2D,
  sceneId: string,
  palette: [string, string, string] | undefined,
  w: number,
  h: number,
  t: number
): void {
  const [c0, c1, c2] = palette || ['#0E2439', '#00C4CC', '#F2CC8F'];
  ctx.save();

  if (sceneId === 'ocean-sunset') {
    // Rich golden-hour marine twilight sky + horizon haze + sun reflection shimmer
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.56);
    sky.addColorStop(0, '#162436');
    sky.addColorStop(0.45, '#594A58');
    sky.addColorStop(0.82, '#C87158');
    sky.addColorStop(1, '#F3C58F');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h * 0.56);

    const sunX = w * 0.52;
    const sunY = h * (0.42 + Math.sin(t * 0.3) * 0.01);
    const halo = ctx.createRadialGradient(sunX, sunY, 2, sunX, sunY, Math.min(w, h) * 0.34);
    halo.addColorStop(0, 'rgba(255, 249, 232, 0.96)');
    halo.addColorStop(0.18, 'rgba(255, 214, 153, 0.65)');
    halo.addColorStop(0.55, 'rgba(224, 122, 95, 0.18)');
    halo.addColorStop(1, 'rgba(224, 122, 95, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);

    // Distant coastal headland silhouette
    ctx.beginPath();
    ctx.moveTo(0, h * 0.55);
    ctx.lineTo(w * 0.18, h * 0.51);
    ctx.lineTo(w * 0.38, h * 0.545);
    ctx.lineTo(w * 0.44, h * 0.555);
    ctx.lineTo(0, h * 0.555);
    ctx.closePath();
    ctx.fillStyle = 'rgba(28, 34, 48, 0.55)';
    ctx.fill();

    // Deep ocean base
    const sea = ctx.createLinearGradient(0, h * 0.54, 0, h);
    sea.addColorStop(0, '#3C475B');
    sea.addColorStop(0.35, '#1D2B3D');
    sea.addColorStop(1, '#0B131E');
    ctx.fillStyle = sea;
    ctx.fillRect(0, h * 0.54, w, h * 0.46);

    // Specular sun path reflections on water
    for (let r = 0; r < 22; r++) {
      const p = r / 22;
      const ry = h * (0.55 + p * 0.42);
      const rw = (18 + p * 75) * (0.65 + 0.35 * Math.sin(t * 2.1 + r * 1.7));
      const rx = sunX - rw * 0.5 + Math.sin(t * 1.4 + r * 2.3) * (6 + p * 10);
      ctx.fillStyle = `rgba(255, 218, 165, ${0.42 - p * 0.28})`;
      ctx.fillRect(rx, ry, rw, Math.max(1.2, 1.5 + p * 2.5));
    }

    // Subtle rolling swells
    for (let layer = 0; layer < 4; layer++) {
      ctx.beginPath();
      const baseY = h * (0.64 + layer * 0.085);
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += Math.max(10, Math.floor(w / 36))) {
        const wave =
          Math.sin(x * 0.011 + t * (0.9 + layer * 0.25) + layer * 1.7) * (5 + layer * 2.5) +
          Math.cos(x * 0.023 - t * 0.6) * 2.5;
        ctx.lineTo(x, baseY + wave);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = `rgba(8, 14, 22, ${0.22 + layer * 0.14})`;
      ctx.fill();
    }
  } else if (sceneId === 'alpine-mist') {
    // Crisp high-altitude mountain sky + layered jagged peaks + drifting valley mist
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.72);
    sky.addColorStop(0, '#1B2836');
    sky.addColorStop(0.5, '#3E5769');
    sky.addColorStop(1, '#A7BCC7');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Soft diffused morning cloud glow
    const mistSun = ctx.createRadialGradient(w * 0.72, h * 0.24, 6, w * 0.72, h * 0.24, Math.max(w, h) * 0.42);
    mistSun.addColorStop(0, 'rgba(240, 247, 250, 0.55)');
    mistSun.addColorStop(0.5, 'rgba(190, 212, 222, 0.18)');
    mistSun.addColorStop(1, 'rgba(190, 212, 222, 0)');
    ctx.fillStyle = mistSun;
    ctx.fillRect(0, 0, w, h);

    // 4 layered jagged alpine ridges
    const ridgeColors = ['rgba(62, 84, 98, 0.65)', 'rgba(40, 56, 68, 0.8)', 'rgba(24, 34, 42, 0.92)', '#0F161D'];
    for (let layer = 0; layer < 4; layer++) {
      ctx.beginPath();
      const baseY = h * (0.44 + layer * 0.12);
      ctx.moveTo(0, h);
      const step = Math.max(10, Math.floor(w / 28));
      for (let x = 0; x <= w + step; x += step) {
        const n1 = Math.sin(x * (0.008 + layer * 0.002) + layer * 2.4) * (h * 0.09);
        const n2 = Math.abs(Math.sin(x * 0.021 + layer * 4.1)) * (h * 0.05);
        const n3 = Math.cos(x * 0.047 + layer) * (h * 0.015);
        ctx.lineTo(x, baseY - n1 - n2 + n3);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = ridgeColors[layer];
      ctx.fill();

      // Atmospheric valley fog ribbon between ridges
      if (layer < 3) {
        const fogY = baseY + h * 0.04;
        const fogGrad = ctx.createLinearGradient(0, fogY - h * 0.08, 0, fogY + h * 0.09);
        fogGrad.addColorStop(0, 'rgba(218, 231, 237, 0)');
        fogGrad.addColorStop(0.5, `rgba(218, 231, 237, ${0.22 - layer * 0.04})`);
        fogGrad.addColorStop(1, 'rgba(218, 231, 237, 0)');
        ctx.fillStyle = fogGrad;
        ctx.fillRect(Math.sin(t * 0.2 + layer) * 18 - 20, fogY - h * 0.08, w + 40, h * 0.17);
      }
    }
  } else if (sceneId === 'desert-dunes') {
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.58);
    sky.addColorStop(0, '#302026');
    sky.addColorStop(0.55, '#9F5D46');
    sky.addColorStop(1, '#F0C79E');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    for (let layer = 0; layer < 4; layer++) {
      ctx.beginPath();
      const baseY = h * (0.5 + layer * 0.11);
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 12) {
        const crest = Math.sin(x * 0.006 + layer * 1.9 + t * 0.12) * (h * 0.07);
        ctx.lineTo(x, baseY + crest);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, baseY - 25, w, h);
      g.addColorStop(0, layer % 2 === 0 ? '#C97B4B' : '#A65B35');
      g.addColorStop(1, '#2B1710');
      ctx.fillStyle = g;
      ctx.fill();
    }
  } else if (sceneId === 'neon-city' || sceneId === 'city-dusk') {
    const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0, '#070912');
    skyGrad.addColorStop(0.55, c0);
    skyGrad.addColorStop(1, '#101522');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);

    // Distant atmospheric city haze
    const haze = ctx.createRadialGradient(w * 0.5, h * 0.65, 10, w * 0.5, h * 0.65, Math.max(w, h) * 0.55);
    haze.addColorStop(0, `${c1}2A`);
    haze.addColorStop(0.6, `${c2}18`);
    haze.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, w, h);

    const cols = 16;
    const colW = w / cols;
    for (let i = 0; i < cols; i++) {
      const seed = ((i * 73 + 19) % 100) / 100;
      const bH = h * (0.3 + seed * 0.36);
      const bx = i * colW;
      const by = h - bH;
      ctx.fillStyle = i % 2 === 0 ? '#0B0F19' : '#111827';
      ctx.fillRect(bx, by, colW + 1, bH);

      ctx.fillStyle = i % 3 === 0 ? '#FDE68A' : i % 2 === 0 ? c1 : c2;
      ctx.globalAlpha = 0.24 + 0.14 * Math.sin(t * 1.6 + i);
      for (let wy = by + 16; wy < h - 36; wy += 18) {
        if (((i + Math.floor(wy)) % 3) !== 0) {
          ctx.fillRect(bx + colW * 0.22, wy, colW * 0.2, 6);
          ctx.fillRect(bx + colW * 0.58, wy, colW * 0.2, 6);
        }
      }
      ctx.globalAlpha = 1;
    }

    // Wet street bokeh reflections
    for (let s = 0; s < 8; s++) {
      const speed = 135 + s * 36;
      const xPos = ((t * speed + s * 190) % (w + 240)) - 240;
      const yPos = h * (0.78 + (s % 4) * 0.045);
      const streakGrad = ctx.createLinearGradient(xPos, yPos, xPos + 190, yPos);
      streakGrad.addColorStop(0, 'rgba(0,0,0,0)');
      streakGrad.addColorStop(0.75, s % 2 === 0 ? c1 : c2);
      streakGrad.addColorStop(1, '#ffffff');
      ctx.strokeStyle = streakGrad;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(xPos, yPos);
      ctx.lineTo(xPos + 190, yPos);
      ctx.stroke();
    }
  } else if (sceneId === 'cosmos-drift') {
    ctx.fillStyle = '#04060D';
    ctx.fillRect(0, 0, w, h);
    const neb = ctx.createRadialGradient(
      w * (0.5 + Math.sin(t * 0.25) * 0.08),
      h * (0.45 + Math.cos(t * 0.2) * 0.06),
      20,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.65
    );
    neb.addColorStop(0, `${c2}44`);
    neb.addColorStop(0.5, `${c1}55`);
    neb.addColorStop(1, 'rgba(4,6,13,0)');
    ctx.fillStyle = neb;
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 95; i++) {
      const px = (((i * 197.3 + t * (10 + (i % 7) * 4)) % w) + w) % w;
      const py = (i * 313.7) % h;
      const r = 0.7 + (i % 3) * 0.7;
      ctx.fillStyle = `rgba(255,255,255,${0.3 + 0.55 * Math.abs(Math.sin(t * 1.4 + i))})`;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (sceneId === 'audio-pulse' || sceneId === 'kinetic-rings') {
    ctx.fillStyle = '#090C12';
    ctx.fillRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    const maxR = Math.min(w, h) * 0.42;

    for (let ring = 0; ring < 5; ring++) {
      const phase = (t * 0.55 + ring / 5) % 1;
      const radius = phase * maxR;
      ctx.strokeStyle = ring % 2 === 0 ? c1 : c2;
      ctx.globalAlpha = (1 - phase) * 0.7;
      ctx.lineWidth = 2.5 + (1 - phase) * 3;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    const barCount = 24;
    const barW = (w * 0.66) / barCount;
    const startX = w * 0.17;
    for (let b = 0; b < barCount; b++) {
      const amp = 0.2 + 0.8 * Math.abs(Math.sin(t * 4.5 + b * 0.42));
      const bh = h * 0.16 * amp;
      ctx.fillStyle = b % 2 === 0 ? c1 : c2;
      ctx.fillRect(startX + b * barW + 2, cy - bh / 2, Math.max(2, barW - 4), bh);
    }
  } else if (sceneId === 'studio-portrait') {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#0B0D14');
    bg.addColorStop(0.55, c0);
    bg.addColorStop(1, '#090B10');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Warm/cool studio rim lights & bokeh
    const rimX = w * (0.52 + Math.sin(t * 0.35) * 0.05);
    const rimY = h * 0.4;
    const keyGlow = ctx.createRadialGradient(rimX, rimY, 8, rimX, rimY, Math.max(w, h) * 0.48);
    keyGlow.addColorStop(0, `${c1}66`);
    keyGlow.addColorStop(0.45, `${c2}33`);
    keyGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = keyGlow;
    ctx.fillRect(0, 0, w, h);

    for (let b = 0; b < 9; b++) {
      const bx = w * (0.12 + ((b * 37) % 78) / 100) + Math.sin(t * 0.4 + b) * 10;
      const by = h * (0.18 + ((b * 53) % 64) / 100);
      const br = Math.min(w, h) * (0.04 + (b % 3) * 0.02);
      const bokeh = ctx.createRadialGradient(bx, by, 1, bx, by, br);
      bokeh.addColorStop(0, b % 2 === 0 ? `${c1}44` : `${c2}38`);
      bokeh.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = bokeh;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle presenter silhouette in studio lighting
    const cx = w * 0.5;
    const headY = h * 0.42;
    const headR = Math.min(w, h) * 0.11;
    ctx.fillStyle = '#0D1017';
    ctx.beginPath();
    ctx.arc(cx, headY, headR, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, h * 0.84, headR * 2.35, h * 0.3, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `${c1}88`;
    ctx.lineWidth = Math.max(1.5, Math.min(w, h) * 0.006);
    ctx.beginPath();
    ctx.arc(cx, headY, headR, -Math.PI * 0.85, -Math.PI * 0.15);
    ctx.stroke();
  } else {
    // Forest rays & liquid silk studio gradient
    const base = ctx.createLinearGradient(0, 0, w * 0.6, h);
    base.addColorStop(0, c0);
    base.addColorStop(0.55, c1);
    base.addColorStop(1, '#0A0D12');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 4; i++) {
      const cx = w * (0.2 + i * 0.2) + Math.sin(t * 0.55 + i) * w * 0.06;
      const cy = h * (0.3 + (i % 2) * 0.22) + Math.cos(t * 0.45 + i) * h * 0.06;
      const rad = Math.min(w, h) * (0.36 + i * 0.05);
      const orb = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad);
      orb.addColorStop(0, i % 2 === 0 ? `${c1}66` : `${c2}55`);
      orb.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = orb;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    if (sceneId === 'forest-rays') {
      // Diagonal volumetric sunbeams
      for (let r = 0; r < 5; r++) {
        ctx.beginPath();
        const rx = w * (0.12 + r * 0.18);
        ctx.moveTo(rx, 0);
        ctx.lineTo(rx + w * 0.08, 0);
        ctx.lineTo(rx + w * 0.26, h);
        ctx.lineTo(rx + w * 0.12, h);
        ctx.closePath();
        ctx.fillStyle = `rgba(216, 243, 220, ${0.06 + 0.03 * Math.sin(t + r)})`;
        ctx.fill();
      }
    }
  }

  // Subtle natural lens vignette across all procedural footage
  const vig = ctx.createRadialGradient(
    w * 0.5,
    h * 0.5,
    Math.min(w, h) * 0.35,
    w * 0.5,
    h * 0.5,
    Math.max(w, h) * 0.78
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.32)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  ctx.restore();
}

export interface MediaElementCache {
  videos: Map<string, HTMLVideoElement>;
  images: Map<string, HTMLImageElement>;
  lastFrames?: Map<string, HTMLCanvasElement>;
}

export interface RenderProjectOptions {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  backgroundColor: string;
  canvasBlur?: number;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  mediaMap: Map<string, MediaAsset>;
  elementCache: MediaElementCache;
  time: number;
  selectedClipId?: string | null;
  showSelectionGuides?: boolean;
  previewSnap?: boolean;
}

export interface ProjectedClipBounds {
  centerXNorm: number; // 0..1 across canvas width
  centerYNorm: number; // 0..1 across canvas height
  widthNorm: number;   // 0..1+ fraction of canvas width
  heightNorm: number;  // 0..1+ fraction of canvas height
  rotation: number;    // degrees
}

/**
 * Geometric source of truth for PreviewPlayer transform selection box & handles.
 * Returns normalized 0..1 canvas coordinates for the currently active clip.
 */
export function computeClipProjectedBounds(
  clip: TimelineClip,
  canvasW: number,
  canvasH: number,
  timelineTime: number
): ProjectedClipBounds {
  const elapsed = Math.max(0, timelineTime - clip.startTime);
  const tr = evaluateClipTransformAtTime(clip, elapsed);
  const kb = evaluateKenBurnsDelta(clip.kenBurns, clip.kenBurnsIntensity ?? 1, elapsed, clip.duration);

  if (clip.sticker) {
    const baseSide = Math.min(canvasW, canvasH) * 0.24 * Math.max(0.15, tr.scale);
    return {
      centerXNorm: 0.5 + tr.x,
      centerYNorm: 0.5 + tr.y,
      widthNorm: baseSide / Math.max(1, canvasW),
      heightNorm: baseSide / Math.max(1, canvasH),
      rotation: tr.rotation,
    };
  }

  if (clip.docCard) {
    let ax = 0.26;
    let ay = 0.8;
    if (clip.docCard.position === 'bottom-right') {
      ax = 0.74;
      ay = 0.8;
    } else if (clip.docCard.position === 'top-left') {
      ax = 0.26;
      ay = 0.14;
    } else if (clip.docCard.position === 'top-right') {
      ax = 0.74;
      ay = 0.14;
    } else if (clip.docCard.position === 'center' || clip.docCard.variant === 'chapter-card') {
      ax = 0.5;
      ay = 0.5;
    }
    return {
      centerXNorm: ax + tr.x,
      centerYNorm: ay + tr.y,
      widthNorm: Math.min(0.95, 0.5 * Math.max(0.2, tr.scale)),
      heightNorm: Math.min(0.95, 0.16 * Math.max(0.2, tr.scale)),
      rotation: tr.rotation,
    };
  }

  if (clip.docMap) {
    return {
      centerXNorm: 0.5 + tr.x,
      centerYNorm: 0.5 + tr.y,
      widthNorm: 0.78 * Math.max(0.2, tr.scale),
      heightNorm: 0.44 * Math.max(0.2, tr.scale),
      rotation: tr.rotation,
    };
  }

  if (clip.docTimelineBar) {
    return {
      centerXNorm: 0.5 + tr.x,
      centerYNorm: 0.82 + tr.y,
      widthNorm: 0.84 * Math.max(0.2, tr.scale),
      heightNorm: 0.14 * Math.max(0.2, tr.scale),
      rotation: tr.rotation,
    };
  }

  if (clip.docChart) {
    const isCounter = clip.docChart.mode === 'counter';
    return {
      centerXNorm: 0.5 + tr.x,
      centerYNorm: 0.5 + tr.y,
      widthNorm: (isCounter ? 0.48 : 0.72) * Math.max(0.2, tr.scale),
      heightNorm: (isCounter ? 0.28 : 0.46) * Math.max(0.2, tr.scale),
      rotation: tr.rotation,
    };
  }

  if (clip.docNewspaper) {
    return {
      centerXNorm: 0.5 + tr.x,
      centerYNorm: 0.5 + tr.y,
      widthNorm: 0.76 * Math.max(0.2, tr.scale),
      heightNorm: 0.58 * Math.max(0.2, tr.scale),
      rotation: tr.rotation + (clip.docNewspaper.tiltDeg || 0),
    };
  }

  if (clip.docSplitCompare) {
    return {
      centerXNorm: 0.5 + tr.x,
      centerYNorm: 0.5 + tr.y,
      widthNorm: Math.max(0.2, tr.scale),
      heightNorm: Math.max(0.2, tr.scale),
      rotation: tr.rotation,
    };
  }

  if (clip.trackType === 'text' && clip.textStyle) {
    const activeCue = resolveSubtitleCueAtTime(clip.textStyle, elapsed);
    const rawDisplayText =
      clip.textStyle.subtitleCues && clip.textStyle.subtitleCues.length > 0
        ? (activeCue?.text || clip.textStyle.subtitleCues[0]?.text || clip.textStyle.text || 'Subtitle')
        : (clip.textStyle.text || 'Tap to edit text');
    const displayText =
      clip.textStyle.animation === 'keyword-punch'
        ? stripKeywordMarkers(rawDisplayText)
        : rawDisplayText;
    const lines = displayText.split('\n');
    const longest = lines.reduce((m, l) => Math.max(m, l.length), 4);
    const fontScale = Math.min(canvasW, canvasH) / 720;
    const pxSize = Math.max(16, Math.round(clip.textStyle.fontSize * fontScale));
    const estW = Math.min(canvasW * 0.94, Math.max(96, longest * pxSize * 0.62 + pxSize * 0.9)) * tr.scale;
    const estH = Math.max(44, lines.length * pxSize * 1.24 + pxSize * 0.6) * tr.scale;
    return {
      centerXNorm: 0.5 + tr.x,
      centerYNorm: 0.5 + tr.y,
      widthNorm: estW / Math.max(1, canvasW),
      heightNorm: estH / Math.max(1, canvasH),
      rotation: tr.rotation,
    };
  }

  const effScale = Math.max(0.1, tr.scale * kb.scaleMul);
  return {
    centerXNorm: 0.5 + tr.x + kb.offsetX,
    centerYNorm: 0.5 + tr.y + kb.offsetY,
    widthNorm: effScale,
    heightNorm: effScale,
    rotation: tr.rotation,
  };
}

/**
 * Checks visible text & caption clips at `timelineTime` against the active platform
 * safe zone and returns warnings for any text sitting mostly (>=50%) inside shaded UI areas.
 */
export function computeTextClipsSafeZoneWarnings(
  clips: TimelineClip[],
  tracks: TimelineTrack[],
  timelineTime: number,
  canvasW: number,
  canvasH: number,
  platformSafeZone: PlatformSafeZone
): SafeZoneWarningItem[] {
  if (platformSafeZone === 'off') return [];
  const active = getActiveClipsAtTime(clips, tracks, timelineTime);
  const warnings: SafeZoneWarningItem[] = [];

  for (const clip of active) {
    if (clip.trackType !== 'text' || !clip.textStyle) continue;
    const bounds = computeClipProjectedBounds(clip, canvasW, canvasH, timelineTime);
    const evalRes = evaluateBoxSafeZoneOverlap(bounds, platformSafeZone);
    if (evalRes.isMostlyBlocked) {
      const activeCue = resolveSubtitleCueAtTime(
        clip.textStyle,
        Math.max(0, timelineTime - clip.startTime)
      );
      const rawName = activeCue?.text || clip.textStyle.text || clip.name;
      warnings.push({
        clipId: clip.id,
        clipName: rawName.replace(/\n/g, ' ').trim().slice(0, 24) || clip.name,
        overlapFraction: evalRes.overlapFraction,
        zones: evalRes.zones,
      });
    }
  }

  return warnings;
}

function drawVisualFit(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource | null,
  srcW: number,
  srcH: number,
  canvasW: number,
  canvasH: number,
  clip: TimelineClip,
  asset?: MediaAsset,
  sourceTime = 0,
  clipLocalTime = sourceTime,
  alphaOverride?: number
) {
  // Motion blur trailing ghost samples when motionBlur > 0 (skipped for sub-samples via alphaOverride)
  const motionBlurPct = clip.motionBlur ?? 0;
  if (alphaOverride === undefined && motionBlurPct > 1) {
    const mb = Math.min(1, motionBlurPct / 100);
    const instSpeed = evaluateClipSpeedAtTime(clip, clipLocalTime);
    const speedFactor = Math.max(0.6, Math.min(2.5, instSpeed));
    const subOffsets = [-0.036, -0.018];
    for (let sIdx = 0; sIdx < subOffsets.length; sIdx++) {
      const dt = subOffsets[sIdx] * speedFactor * (0.4 + mb * 0.8);
      const subLocal = Math.max(0, clipLocalTime + dt);
      const subSource = Math.max(0, sourceTime + dt * instSpeed);
      const trSub = evaluateClipTransformAtTime(clip, subLocal);
      const ghostAlpha = trSub.opacity * (sIdx === 0 ? 0.16 : 0.24) * mb;
      if (ghostAlpha > 0.02) {
        drawVisualFit(
          ctx,
          source,
          srcW,
          srcH,
          canvasW,
          canvasH,
          clip,
          asset,
          subSource,
          subLocal,
          ghostAlpha
        );
      }
    }
  }

  const hasMask = Boolean(clip.mask && clip.mask.shape !== 'none');
  const hasChroma = Boolean(clip.chromaKey?.enabled);
  const blendMode = clip.blendMode && clip.blendMode !== 'source-over' ? clip.blendMode : null;

  // Render onto an offscreen canvas first when masking is active so destination-in/out only clips this layer
  let targetCtx = ctx;
  let layerScratch: HTMLCanvasElement | null = null;
  if (hasMask) {
    layerScratch = getLayerScratch(canvasW, canvasH);
    const lCtx = layerScratch?.getContext('2d');
    if (layerScratch && lCtx) {
      lCtx.clearRect(0, 0, canvasW, canvasH);
      targetCtx = lCtx;
    }
  }

  // Cover-fit base scale inside project canvas
  const scaleCover = Math.max(canvasW / Math.max(1, srcW), canvasH / Math.max(1, srcH));
  const drawW = srcW * scaleCover;
  const drawH = srcH * scaleCover;

  // Evaluate keyframed transform smoothly at clip-local time + Ken Burns motion
  const tr = evaluateClipTransformAtTime(clip, Math.max(0, clipLocalTime));
  const kb = evaluateKenBurnsDelta(clip.kenBurns, clip.kenBurnsIntensity ?? 1, clipLocalTime, clip.duration);
  const { pivotX, pivotY } = computeAnchoredPivot(
    canvasW,
    canvasH,
    tr.anchorX ?? 0,
    tr.anchorY ?? 0
  );

  targetCtx.save();
  if (!hasMask && blendMode) {
    targetCtx.globalCompositeOperation = blendMode;
  }
  targetCtx.translate(
    canvasW / 2 + (tr.x + kb.offsetX) * canvasW + pivotX,
    canvasH / 2 + (tr.y + kb.offsetY) * canvasH + pivotY
  );
  targetCtx.rotate((tr.rotation * Math.PI) / 180);
  targetCtx.scale(tr.scale * kb.scaleMul * (tr.flipX ? -1 : 1), tr.scale * kb.scaleMul);
  targetCtx.translate(-pivotX, -pivotY);

  // Transition progress (first transitionDuration seconds of clip)
  const localT = Math.max(0, clipLocalTime);
  const trDur = Math.max(0.1, clip.transitionDuration || 0.4);
  let trAlpha = 1;
  let trBlurPx = 0;
  let glitchShift = 0;

  if (alphaOverride !== undefined) {
    trAlpha = alphaOverride;
  } else if (clip.transitionIn !== 'none' && localT < trDur) {
    const rawP = Math.min(1, localT / trDur);
    const p = clip.transitionIn === 'custom' && clip.customTransition
      ? applyEasing(rawP, clip.customTransition.easing)
      : rawP;

    if (clip.transitionIn === 'fade' || clip.transitionIn === 'cross-dissolve') {
      trAlpha = p;
    } else if (clip.transitionIn === 'fade-gold') {
      trAlpha = Math.min(1, 0.15 + p * 0.85);
    } else if (clip.transitionIn === 'slide-left') {
      targetCtx.translate((1 - p) * canvasW * 0.65, 0);
      trAlpha = Math.min(1, p * 1.4);
    } else if (clip.transitionIn === 'slide-right') {
      targetCtx.translate(-(1 - p) * canvasW * 0.65, 0);
      trAlpha = Math.min(1, p * 1.4);
    } else if (clip.transitionIn === 'slide-up') {
      targetCtx.translate(0, (1 - p) * canvasH * 0.65);
      trAlpha = Math.min(1, p * 1.4);
    } else if (clip.transitionIn === 'wipe-right') {
      const easeW = 1 - Math.pow(1 - p, 2);
      targetCtx.beginPath();
      targetCtx.rect(-canvasW / 2, -canvasH / 2, canvasW * easeW, canvasH);
      targetCtx.clip();
    } else if (clip.transitionIn === 'iris-in') {
      const easeI = 1 - Math.pow(1 - p, 2.2);
      const maxRad = Math.hypot(canvasW, canvasH) * 0.56;
      targetCtx.beginPath();
      targetCtx.arc(0, 0, Math.max(4, maxRad * easeI), 0, Math.PI * 2);
      targetCtx.clip();
    } else if (clip.transitionIn === 'spin-zoom') {
      const easeS = 1 - Math.pow(1 - p, 2.4);
      const z = 1.32 - 0.32 * easeS;
      targetCtx.rotate((((1 - easeS) * 18) * Math.PI) / 180);
      targetCtx.scale(z, z);
      trAlpha = Math.min(1, easeS * 1.35);
    } else if (clip.transitionIn === 'zoom-in') {
      const z = 1.28 - 0.28 * p;
      targetCtx.scale(z, z);
      trAlpha = Math.min(1, p * 1.3);
    } else if (clip.transitionIn === 'zoom-out') {
      const z = 0.72 + 0.28 * p;
      targetCtx.scale(z, z);
      trAlpha = Math.min(1, p * 1.3);
    } else if (clip.transitionIn === 'blur') {
      trBlurPx = (1 - p) * 18;
      trAlpha = Math.min(1, 0.25 + p * 0.75);
    } else if (clip.transitionIn === 'glitch') {
      const decay = 1 - p;
      glitchShift = Math.sin(localT * 95) * decay * 28;
      targetCtx.translate(glitchShift, Math.cos(localT * 60) * decay * 6);
      trAlpha = Math.min(1, 0.4 + p * 0.6);
    } else if (clip.transitionIn === 'shake') {
      const decay = 1 - p;
      const dx = Math.sin(localT * 52) * decay * canvasW * 0.045;
      const dy = Math.cos(localT * 43) * decay * canvasH * 0.035;
      const rot = Math.sin(localT * 38) * decay * 0.06;
      targetCtx.translate(dx, dy);
      targetCtx.rotate(rot);
    } else if (clip.transitionIn === 'custom' && clip.customTransition) {
      const cfg = clip.customTransition;
      targetCtx.translate((1 - p) * cfg.directionX * canvasW * 0.6, (1 - p) * cfg.directionY * canvasH * 0.6);
      targetCtx.rotate(((1 - p) * cfg.rotateDeg * Math.PI) / 180);
      const z = cfg.scaleFrom + (1 - cfg.scaleFrom) * p;
      targetCtx.scale(z, z);
      trBlurPx = (1 - p) * cfg.blurPx;
      trAlpha = Math.min(1, 0.2 + p * 0.8);
    } else if (clip.transitionIn === 'flash') {
      trAlpha = 1;
    }
  }

  targetCtx.globalAlpha = Math.max(0, Math.min(1, alphaOverride !== undefined ? trAlpha : tr.opacity * trAlpha));
  const baseFilter = buildCanvasFilterString(clip.filter, clip.adjustments);
  const fullFilter = trBlurPx > 0.4
    ? `${baseFilter === 'none' ? '' : `${baseFilter} `}blur(${trBlurPx.toFixed(1)}px)`
    : baseFilter;

  const useAdvancedGrading = hasAdvancedColorGrading(clip.adjustments);

  if (useAdvancedGrading || hasChroma) {
    // Render base visual into pooled scratch buffer, apply pixel-level Color Grading & Chroma Key
    const gradScale = Math.min(1, 540 / Math.max(canvasW, canvasH));
    const gw = Math.max(120, Math.round(canvasW * gradScale));
    const gh = Math.max(120, Math.round(canvasH * gradScale));
    const scratch = getGradingScratch(gw, gh);
    const sCtx = scratch?.getContext('2d', { willReadFrequently: true });
    if (scratch && sCtx) {
      sCtx.save();
      sCtx.clearRect(0, 0, gw, gh);
      sCtx.filter = fullFilter;
      if (asset?.source === 'procedural' && asset.sceneId) {
        drawProceduralScene(sCtx, asset.sceneId, asset.palette, gw, gh, sourceTime);
      } else if (source) {
        const sCover = Math.max(gw / Math.max(1, srcW), gh / Math.max(1, srcH));
        const sdW = srcW * sCover;
        const sdH = srcH * sCover;
        sCtx.drawImage(source, (gw - sdW) / 2, (gh - sdH) / 2, sdW, sdH);
      }
      sCtx.filter = 'none';
      sCtx.restore();

      const imgData = sCtx.getImageData(0, 0, gw, gh);
      if (useAdvancedGrading) {
        applyAdvancedGradingToPixels(imgData.data, clip.adjustments);
      }
      if (hasChroma && clip.chromaKey) {
        applyChromaKeyToPixels(imgData.data, clip.chromaKey);
      }
      sCtx.putImageData(imgData, 0, 0);

      targetCtx.drawImage(scratch, -canvasW / 2, -canvasH / 2, canvasW, canvasH);
    }
  } else {
    targetCtx.filter = fullFilter;
    if (asset?.source === 'procedural' && asset.sceneId) {
      targetCtx.save();
      targetCtx.translate(-canvasW / 2, -canvasH / 2);
      drawProceduralScene(targetCtx, asset.sceneId, asset.palette, canvasW, canvasH, sourceTime);
      targetCtx.restore();
    } else if (source) {
      targetCtx.drawImage(source, -drawW / 2, -drawH / 2, drawW, drawH);
    }
    targetCtx.filter = 'none';
  }

  // Glitch transition chromatic slices
  if (clip.transitionIn === 'glitch' && localT < trDur && Math.abs(glitchShift) > 2) {
    targetCtx.fillStyle = 'rgba(0, 229, 209, 0.14)';
    targetCtx.fillRect(-canvasW / 2 + glitchShift, -canvasH * 0.25, canvasW, canvasH * 0.12);
    targetCtx.fillStyle = 'rgba(255, 45, 115, 0.14)';
    targetCtx.fillRect(-canvasW / 2 - glitchShift, canvasH * 0.08, canvasW, canvasH * 0.1);
  }

  // Temperature overlay
  if (clip.adjustments.temperature !== 0) {
    const tempRatio = Math.min(0.35, Math.abs(clip.adjustments.temperature) / 280);
    targetCtx.fillStyle =
      clip.adjustments.temperature > 0
        ? `rgba(255, 165, 60, ${tempRatio})`
        : `rgba(70, 155, 255, ${tempRatio})`;
    targetCtx.fillRect(-canvasW / 2, -canvasH / 2, canvasW, canvasH);
  }

  // Tint overlay (Green ↔ Magenta)
  if (clip.adjustments.tint && clip.adjustments.tint !== 0) {
    const tintRatio = Math.min(0.32, Math.abs(clip.adjustments.tint) / 300);
    targetCtx.fillStyle =
      clip.adjustments.tint > 0
        ? `rgba(235, 72, 195, ${tintRatio})`
        : `rgba(60, 215, 120, ${tintRatio})`;
    targetCtx.fillRect(-canvasW / 2, -canvasH / 2, canvasW, canvasH);
  }

  // Vignette overlay
  if (clip.adjustments.vignette > 0) {
    const strength = Math.min(0.85, clip.adjustments.vignette / 100);
    const vig = targetCtx.createRadialGradient(
      0,
      0,
      Math.min(canvasW, canvasH) * 0.25,
      0,
      0,
      Math.max(canvasW, canvasH) * 0.72
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(0,0,0,${strength})`);
    targetCtx.fillStyle = vig;
    targetCtx.fillRect(-canvasW / 2, -canvasH / 2, canvasW, canvasH);
  }

  // Flash transition burst
  if (clip.transitionIn === 'flash' && localT < trDur) {
    const flashAlpha = Math.max(0, 1 - localT / trDur) * 0.85;
    targetCtx.fillStyle = `rgba(255,255,255,${flashAlpha})`;
    targetCtx.fillRect(-canvasW / 2, -canvasH / 2, canvasW, canvasH);
  }

  // Warm Gold Fade veil
  if (clip.transitionIn === 'fade-gold' && localT < trDur) {
    const goldAlpha = Math.max(0, 1 - localT / trDur) * 0.62;
    const goldGrad = targetCtx.createRadialGradient(0, 0, 10, 0, 0, Math.max(canvasW, canvasH) * 0.72);
    goldGrad.addColorStop(0, `rgba(253, 224, 71, ${goldAlpha})`);
    goldGrad.addColorStop(1, `rgba(180, 83, 9, ${goldAlpha * 0.75})`);
    targetCtx.fillStyle = goldGrad;
    targetCtx.fillRect(-canvasW / 2, -canvasH / 2, canvasW, canvasH);
  }

  // Wipe edge sheen highlight
  if (clip.transitionIn === 'wipe-right' && localT < trDur) {
    const rawP = Math.min(1, localT / trDur);
    const easeW = 1 - Math.pow(1 - rawP, 2);
    const edgeX = -canvasW / 2 + canvasW * easeW;
    const sheen = targetCtx.createLinearGradient(edgeX - 24, 0, edgeX + 4, 0);
    sheen.addColorStop(0, 'rgba(255,255,255,0)');
    sheen.addColorStop(1, 'rgba(147,197,253,0.45)');
    targetCtx.fillStyle = sheen;
    targetCtx.fillRect(edgeX - 24, -canvasH / 2, 28, canvasH);
  }

  targetCtx.restore();

  // Composite feathered mask & blend mode onto main canvas when mask is active
  if (hasMask && clip.mask && layerScratch && targetCtx !== ctx) {
    const maskCanvas = getMaskScratch(canvasW, canvasH);
    const mCtx = maskCanvas?.getContext('2d');
    if (maskCanvas && mCtx) {
      drawMaskShape(mCtx, clip.mask, canvasW, canvasH);
      targetCtx.save();
      targetCtx.globalCompositeOperation = clip.mask.invert ? 'destination-out' : 'destination-in';
      targetCtx.drawImage(maskCanvas, 0, 0);
      targetCtx.restore();
    }
    ctx.save();
    if (blendMode) ctx.globalCompositeOperation = blendMode;
    ctx.drawImage(layerScratch, 0, 0);
    ctx.restore();
  }

  if (alphaOverride === undefined && clip.annotations && clip.annotations.length > 0) {
    drawClipAnnotations(ctx, clip.annotations, canvasW, canvasH, Math.max(0, clipLocalTime));
  }
}

function drawClipAnnotations(
  ctx: CanvasRenderingContext2D,
  annotations: ClipAnnotation[],
  w: number,
  h: number,
  localTime: number
): void {
  for (const ann of annotations) {
    const rect = evaluateAnnotationAtTime(ann, localTime);
    const bw = Math.max(12, rect.w * w);
    const bh = Math.max(12, rect.h * h);
    const bx = rect.x * w - bw / 2;
    const by = rect.y * h - bh / 2;
    const radius = Math.min(14, Math.min(bw, bh) * 0.22);

    ctx.save();
    if (ann.kind === 'highlight') {
      const revealDur = Math.max(0.15, ann.revealDuration ?? 0.65);
      const p = ann.animatedReveal === false ? 1 : Math.min(1, Math.max(0.05, localTime / revealDur));
      const drawW = bw * p;
      const alpha = Math.max(0.15, Math.min(0.8, ann.intensity ?? 0.44));
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = ann.color || '#FACC15';
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.roundRect(bx, by, drawW, bh, Math.min(6, bh * 0.25));
      ctx.fill();

      // Subtle bright top edge sheen
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = alpha * 0.45;
      ctx.fillStyle = '#FEF08A';
      ctx.fillRect(bx, by, drawW, Math.max(2, bh * 0.14));
    } else if (ann.kind === 'blur') {
      const blurPx = Math.max(4, Math.min(36, ann.intensity ?? 16));
      const pad = Math.ceil(blurPx * 1.4);
      const sx = Math.max(0, Math.floor(bx - pad));
      const sy = Math.max(0, Math.floor(by - pad));
      const sw = Math.min(w - sx, Math.ceil(bw + pad * 2));
      const sh = Math.min(h - sy, Math.ceil(bh + pad * 2));
      const scratch = getGradingScratch(Math.max(1, sw), Math.max(1, sh));
      const sCtx = scratch?.getContext('2d');
      if (scratch && sCtx && sw > 2 && sh > 2) {
        sCtx.clearRect(0, 0, sw, sh);
        sCtx.filter = `blur(${blurPx}px)`;
        sCtx.drawImage(ctx.canvas, sx, sy, sw, sh, 0, 0, sw, sh);
        sCtx.filter = 'none';

        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, radius);
        ctx.clip();
        ctx.drawImage(scratch, sx, sy, sw, sh, sx, sy, sw, sh);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
        ctx.fillRect(bx, by, bw, bh);
      }
    } else if (ann.kind === 'pixelate') {
      const blockSize = Math.max(6, Math.min(42, ann.intensity ?? 18));
      const sx = Math.max(0, Math.floor(bx));
      const sy = Math.max(0, Math.floor(by));
      const sw = Math.max(4, Math.min(w - sx, Math.ceil(bw)));
      const sh = Math.max(4, Math.min(h - sy, Math.ceil(bh)));
      const tinyW = Math.max(3, Math.round(sw / blockSize));
      const tinyH = Math.max(3, Math.round(sh / blockSize));
      const tiny = getPixelateScratch(tinyW, tinyH);
      const tCtx = tiny?.getContext('2d');
      if (tiny && tCtx) {
        tCtx.imageSmoothingEnabled = true;
        tCtx.clearRect(0, 0, tinyW, tinyH);
        tCtx.drawImage(ctx.canvas, sx, sy, sw, sh, 0, 0, tinyW, tinyH);

        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, radius);
        ctx.clip();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(tiny, 0, 0, tinyW, tinyH, bx, by, bw, bh);
        ctx.imageSmoothingEnabled = true;
      }
    }
    ctx.restore();
  }
}

function drawDocCardOverlay(
  ctx: CanvasRenderingContext2D,
  clip: TimelineClip,
  card: DocCardConfig,
  w: number,
  h: number,
  timelineTime: number,
  isSelected: boolean,
  showGuides: boolean,
  snapIntro = false
): void {
  const elapsed = Math.max(0, timelineTime - clip.startTime);
  const tr = evaluateClipTransformAtTime(clip, elapsed);
  const introDur = 0.45;
  const outroDur = 0.35;
  const remaining = Math.max(0, clip.duration - elapsed);
  const inP = (showGuides || snapIntro) && elapsed <= 0.001 ? 1 : Math.min(1, elapsed / introDur);
  const outP = remaining < outroDur ? Math.max(0, remaining / outroDur) : 1;
  const ease = 1 - Math.pow(1 - inP, 3);
  const alpha = Math.max(0, Math.min(1, tr.opacity * ease * outP));

  const scaleBase = Math.min(w, h) / 720;
  const accent = card.accentColor || '#00C4CC';
  const primary = card.primaryText || 'Speaker Name';
  const secondary = card.secondaryText || '';

  // Base anchor position from card.position + user drag offset tr.x / tr.y
  let anchorX = w * 0.07;
  let anchorY = h * 0.8;
  if (card.position === 'bottom-right') {
    anchorX = w * 0.93;
    anchorY = h * 0.8;
  } else if (card.position === 'top-left') {
    anchorX = w * 0.07;
    anchorY = h * 0.12;
  } else if (card.position === 'top-right') {
    anchorX = w * 0.93;
    anchorY = h * 0.12;
  } else if (card.position === 'center') {
    anchorX = w * 0.5;
    anchorY = h * 0.5;
  }

  ctx.save();
  ctx.translate(anchorX + tr.x * w, anchorY + tr.y * h);
  ctx.rotate((tr.rotation * Math.PI) / 180);
  ctx.scale(tr.scale, tr.scale);
  ctx.globalAlpha = alpha;

  const pSize = Math.max(18, Math.round(30 * scaleBase));
  const sSize = Math.max(12, Math.round(17 * scaleBase));

  ctx.font = `700 ${pSize}px "Plus Jakarta Sans", sans-serif`;
  const pWidth = ctx.measureText(primary).width;
  ctx.font = `500 ${sSize}px "DM Sans", sans-serif`;
  const sWidth = secondary ? ctx.measureText(secondary).width : 0;

  const padX = Math.round(20 * scaleBase);
  const padY = Math.round(14 * scaleBase);
  const barW = Math.max(4, Math.round(5 * scaleBase));
  const iconSpace = card.variant === 'location-pin' ? Math.round(28 * scaleBase) : 0;
  const boxW = Math.max(pWidth, sWidth) + padX * 2 + barW + iconSpace;
  const boxH = secondary ? pSize + sSize + padY * 2.1 : pSize + padY * 1.8;

  const isRight = card.position === 'bottom-right' || card.position === 'top-right';
  const isCenter = card.position === 'center' || card.variant === 'chapter-card';
  const bx = isCenter ? -boxW / 2 : isRight ? -boxW : 0;
  const by = -boxH / 2;

  const slideOffset = (1 - ease) * (isRight ? 28 : -28);
  ctx.translate(slideOffset, 0);

  if (card.variant === 'chapter-card') {
    const cw = Math.max(boxW, w * 0.48);
    const cx = -cw / 2;
    ctx.fillStyle = 'rgba(10, 12, 16, 0.78)';
    ctx.beginPath();
    ctx.roundRect(cx, by - 8 * scaleBase, cw, boxH + 16 * scaleBase, 10 * scaleBase);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(1.5, 2 * scaleBase);
    ctx.beginPath();
    ctx.moveTo(cx + 28 * scaleBase, by + 6 * scaleBase);
    ctx.lineTo(cx + cw - 28 * scaleBase, by + 6 * scaleBase);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = accent;
    ctx.font = `600 ${Math.max(11, Math.round(14 * scaleBase))}px "JetBrains Mono", monospace`;
    if (secondary) ctx.fillText(secondary.toUpperCase(), 0, by + padY * 1.1);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.round(pSize * 1.15)}px "Playfair Display", serif`;
    ctx.fillText(primary, 0, secondary ? by + boxH - padY * 1.15 : 0);
  } else if (card.variant === 'date-stamp') {
    ctx.fillStyle = 'rgba(12, 14, 18, 0.88)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(1.5, 2 * scaleBase);
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, 6 * scaleBase);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const tx = bx + padX;
    ctx.fillStyle = accent;
    ctx.font = `700 ${pSize}px "JetBrains Mono", monospace`;
    ctx.fillText(primary, tx, secondary ? by + padY + pSize * 0.45 : 0);
    if (secondary) {
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `500 ${sSize}px "JetBrains Mono", monospace`;
      ctx.fillText(secondary.toUpperCase(), tx, by + boxH - padY - sSize * 0.35);
    }
  } else {
    // lower-third-accent, lower-third-glass, lower-third-editorial, location-pin
    ctx.fillStyle =
      card.variant === 'lower-third-glass'
        ? 'rgba(18, 22, 30, 0.68)'
        : card.variant === 'lower-third-editorial'
          ? 'rgba(10, 10, 12, 0.82)'
          : 'rgba(14, 16, 22, 0.88)';
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, 8 * scaleBase);
    ctx.fill();

    if (card.variant === 'lower-third-glass') {
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Accent bar
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.roundRect(bx, by, barW, boxH, [8 * scaleBase, 0, 0, 8 * scaleBase]);
    ctx.fill();

    // Location pin vector icon if location-pin
    if (card.variant === 'location-pin') {
      const px = bx + barW + padX + 8 * scaleBase;
      const py = -2 * scaleBase;
      const pr = 7.5 * scaleBase;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(px, py - pr * 0.35, pr, Math.PI, 0);
      ctx.lineTo(px, py + pr * 1.15);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#0B0C0E';
      ctx.beginPath();
      ctx.arc(px, py - pr * 0.35, pr * 0.36, 0, Math.PI * 2);
      ctx.fill();
    }

    const tx = bx + barW + padX + iconSpace;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#F8FAFC';
    ctx.font =
      card.variant === 'lower-third-editorial'
        ? `700 ${pSize}px "Playfair Display", serif`
        : `700 ${pSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(primary, tx, secondary ? by + padY + pSize * 0.42 : 0);

    if (secondary) {
      ctx.fillStyle = accent;
      ctx.font = `600 ${sSize}px "DM Sans", sans-serif`;
      ctx.fillText(secondary, tx, by + boxH - padY - sSize * 0.35);
    }
  }

  if (isSelected && showGuides) {
    ctx.strokeStyle = '#00E5D1';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(bx - 6, by - 6, boxW + 12, boxH + 12);
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function drawDocMapOverlay(
  ctx: CanvasRenderingContext2D,
  clip: TimelineClip,
  mapCfg: DocMapConfig,
  w: number,
  h: number,
  timelineTime: number,
  isSelected: boolean,
  showGuides: boolean
): void {
  const elapsed = Math.max(0, timelineTime - clip.startTime);
  const tr = evaluateClipTransformAtTime(clip, elapsed);
  const progress = Math.min(1, Math.max(0.02, elapsed / Math.max(0.4, clip.duration * 0.85)));

  const boxW = Math.round(w * 0.78);
  const boxH = Math.round(h * 0.44);
  const bx = -boxW / 2;
  const by = -boxH / 2;
  const scaleBase = Math.min(w, h) / 720;

  ctx.save();
  ctx.translate(w / 2 + tr.x * w, h / 2 + tr.y * h);
  ctx.rotate((tr.rotation * Math.PI) / 180);
  ctx.scale(tr.scale, tr.scale);
  ctx.globalAlpha = Math.max(0, Math.min(1, tr.opacity));

  // Map backdrop theme
  const palette =
    mapCfg.style === 'vintage-parchment'
      ? { bg: '#2A2218', grid: 'rgba(245, 222, 179, 0.12)', land: '#3C3022', text: '#FDE68A', border: 'rgba(245, 158, 11, 0.45)' }
      : mapCfg.style === 'blueprint'
        ? { bg: '#0B1D36', grid: 'rgba(56, 189, 248, 0.16)', land: '#112B4E', text: '#E0F2FE', border: 'rgba(56, 189, 248, 0.5)' }
        : { bg: '#10141C', grid: 'rgba(255, 255, 255, 0.08)', land: '#1A2230', text: '#F8FAFC', border: 'rgba(0, 196, 204, 0.45)' };

  ctx.fillStyle = palette.bg;
  ctx.beginPath();
  ctx.roundRect(bx, by, boxW, boxH, 14 * scaleBase);
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = Math.max(1.5, 2 * scaleBase);
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(bx, by, boxW, boxH, 14 * scaleBase);
  ctx.clip();

  // Stylized landmass silhouettes + lat/lon grid
  ctx.fillStyle = palette.land;
  ctx.beginPath();
  ctx.ellipse(bx + boxW * 0.25, by + boxH * 0.52, boxW * 0.24, boxH * 0.34, 0.25, 0, Math.PI * 2);
  ctx.ellipse(bx + boxW * 0.72, by + boxH * 0.44, boxW * 0.22, boxH * 0.3, -0.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = palette.grid;
  ctx.lineWidth = 1;
  for (let gx = 1; gx < 8; gx++) {
    const x = bx + (boxW * gx) / 8;
    ctx.beginPath();
    ctx.moveTo(x, by);
    ctx.lineTo(x, by + boxH);
    ctx.stroke();
  }
  for (let gy = 1; gy < 5; gy++) {
    const y = by + (boxH * gy) / 5;
    ctx.beginPath();
    ctx.moveTo(bx, y);
    ctx.lineTo(bx + boxW, y);
    ctx.stroke();
  }

  // Title header
  if (mapCfg.title) {
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.fillRect(bx, by, boxW, 32 * scaleBase);
    ctx.fillStyle = palette.text;
    ctx.font = `700 ${Math.max(11, Math.round(15 * scaleBase))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(mapCfg.title.toUpperCase(), bx + 14 * scaleBase, by + 16 * scaleBase);
  }

  const pts = mapCfg.points.length >= 2
    ? mapCfg.points
    : [{ label: 'Origin', x: 0.2, y: 0.65 }, { label: 'Destination', x: 0.8, y: 0.35 }];
  const pxPts = pts.map((p) => ({
    label: p.label,
    x: bx + boxW * Math.max(0.08, Math.min(0.92, p.x)),
    y: by + boxH * Math.max(0.2, Math.min(0.88, p.y)),
  }));

  // Faint full route dashed preview
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = Math.max(2, 2.5 * scaleBase);
  ctx.setLineDash([6 * scaleBase, 6 * scaleBase]);
  ctx.beginPath();
  pxPts.forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.stroke();
  ctx.setLineDash([]);

  // Animated progressive route line
  const segCount = pxPts.length - 1;
  const totalSegProg = progress * segCount;
  const lineCol = mapCfg.lineColor || '#00E5D1';
  ctx.strokeStyle = lineCol;
  ctx.lineWidth = Math.max(3, 4 * scaleBase);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pxPts[0].x, pxPts[0].y);
  let headX = pxPts[0].x;
  let headY = pxPts[0].y;
  let heading = 0;

  for (let s = 0; s < segCount; s++) {
    const a = pxPts[s];
    const b = pxPts[s + 1];
    if (totalSegProg >= s + 1) {
      ctx.lineTo(b.x, b.y);
      headX = b.x;
      headY = b.y;
      heading = Math.atan2(b.y - a.y, b.x - a.x);
    } else if (totalSegProg > s) {
      const localP = totalSegProg - s;
      headX = a.x + (b.x - a.x) * localP;
      headY = a.y + (b.y - a.y) * localP;
      heading = Math.atan2(b.y - a.y, b.x - a.x);
      ctx.lineTo(headX, headY);
    }
  }
  ctx.stroke();

  // Waypoint pins + labels
  pxPts.forEach((pt, idx) => {
    const reached = totalSegProg >= idx - 0.05;
    ctx.fillStyle = reached ? lineCol : '#64748B';
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 5.5 * scaleBase, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0B0C0E';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = `700 ${Math.max(11, Math.round(14 * scaleBase))}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = palette.text;
    ctx.fillText(pt.label, pt.x, pt.y - 10 * scaleBase);
  });

  // Moving route indicator arrow / plane
  if (mapCfg.showVehicle) {
    ctx.save();
    ctx.translate(headX, headY);
    ctx.rotate(heading);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(10 * scaleBase, 0);
    ctx.lineTo(-6 * scaleBase, -5.5 * scaleBase);
    ctx.lineTo(-3 * scaleBase, 0);
    ctx.lineTo(-6 * scaleBase, 5.5 * scaleBase);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();

  if (isSelected && showGuides) {
    ctx.strokeStyle = '#00E5D1';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(bx - 6, by - 6, boxW + 12, boxH + 12);
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function drawDocTimelineBarOverlay(
  ctx: CanvasRenderingContext2D,
  clip: TimelineClip,
  barCfg: DocTimelineBarConfig,
  w: number,
  h: number,
  timelineTime: number,
  isSelected: boolean,
  showGuides: boolean
): void {
  const elapsed = Math.max(0, timelineTime - clip.startTime);
  const tr = evaluateClipTransformAtTime(clip, elapsed);
  const progress = Math.min(1, Math.max(0.02, elapsed / Math.max(0.4, clip.duration * 0.85)));
  const scaleBase = Math.min(w, h) / 720;

  const boxW = Math.round(w * 0.84);
  const boxH = Math.round(88 * scaleBase);
  const bx = -boxW / 2;
  const by = -boxH / 2;
  const accent = barCfg.accentColor || '#00C4CC';

  ctx.save();
  ctx.translate(w / 2 + tr.x * w, h * 0.82 + tr.y * h);
  ctx.rotate((tr.rotation * Math.PI) / 180);
  ctx.scale(tr.scale, tr.scale);
  ctx.globalAlpha = Math.max(0, Math.min(1, tr.opacity));

  ctx.fillStyle = barCfg.style === 'editorial-card' ? 'rgba(12, 14, 18, 0.9)' : 'rgba(14, 16, 22, 0.78)';
  ctx.beginPath();
  ctx.roundRect(bx, by, boxW, boxH, 10 * scaleBase);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1;
  ctx.stroke();

  if (barCfg.title) {
    ctx.fillStyle = '#94A3B8';
    ctx.font = `600 ${Math.max(10, Math.round(12 * scaleBase))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(barCfg.title.toUpperCase(), bx + 16 * scaleBase, by + 10 * scaleBase);
  }

  const milestones = barCfg.milestones.length >= 2
    ? barCfg.milestones
    : [{ year: '1952', label: 'Start' }, { year: '1971', label: 'Turning Point' }, { year: '2026', label: 'Present' }];
  const padX = 36 * scaleBase;
  const trackX0 = bx + padX;
  const trackX1 = bx + boxW - padX;
  const trackW = Math.max(40, trackX1 - trackX0);
  const trackY = by + boxH * 0.56;

  // Base track
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = Math.max(3, 4 * scaleBase);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(trackX0, trackY);
  ctx.lineTo(trackX1, trackY);
  ctx.stroke();

  // Animated progress fill
  ctx.strokeStyle = accent;
  ctx.beginPath();
  ctx.moveTo(trackX0, trackY);
  ctx.lineTo(trackX0 + trackW * progress, trackY);
  ctx.stroke();

  milestones.forEach((m, idx) => {
    const frac = milestones.length === 1 ? 0 : idx / (milestones.length - 1);
    const mx = trackX0 + trackW * frac;
    const reached = progress >= frac - 0.02;

    ctx.fillStyle = reached ? accent : '#334155';
    ctx.beginPath();
    ctx.arc(mx, trackY, (reached ? 6 : 4.5) * scaleBase, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.fillStyle = reached ? '#FFFFFF' : '#94A3B8';
    ctx.font = `700 ${Math.max(11, Math.round(14 * scaleBase))}px "JetBrains Mono", monospace`;
    ctx.textBaseline = 'bottom';
    ctx.fillText(m.year, mx, trackY - 9 * scaleBase);

    if (m.label) {
      ctx.fillStyle = reached ? accent : '#64748B';
      ctx.font = `500 ${Math.max(9, Math.round(11 * scaleBase))}px "DM Sans", sans-serif`;
      ctx.textBaseline = 'top';
      ctx.fillText(m.label, mx, trackY + 10 * scaleBase);
    }
  });

  if (isSelected && showGuides) {
    ctx.strokeStyle = '#00E5D1';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(bx - 6, by - 6, boxW + 12, boxH + 12);
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function wrapCanvasTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length >= maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].join(' ');
        let trimmed = rest;
        while (trimmed.length > 3 && ctx.measureText(`${trimmed}...`).width > maxWidth) {
          trimmed = trimmed.slice(0, -1);
        }
        lines.push(trimmed === rest ? rest : `${trimmed.trim()}...`);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines;
}

function drawDocChartOverlay(
  ctx: CanvasRenderingContext2D,
  clip: TimelineClip,
  cfg: DocChartConfig,
  w: number,
  h: number,
  timelineTime: number,
  isSelected: boolean,
  showGuides: boolean,
  snapIntro = false
): void {
  const elapsed = Math.max(0, timelineTime - clip.startTime);
  const tr = evaluateClipTransformAtTime(clip, elapsed);
  const state = evaluateDocChartState(cfg, elapsed, clip.duration, showGuides || snapIntro);
  const scaleBase = Math.min(w, h) / 720;
  const accent = cfg.accentColor || '#3B82F6';

  const isCounter = cfg.mode === 'counter';
  const boxW = Math.round(w * (isCounter ? 0.48 : 0.72));
  const boxH = Math.round(h * (isCounter ? 0.28 : 0.46));
  const bx = -boxW / 2;
  const by = -boxH / 2;

  const palette =
    cfg.theme === 'editorial-light'
      ? {
          bg: 'rgba(248, 250, 252, 0.95)',
          border: 'rgba(15, 23, 42, 0.14)',
          title: '#0F172A',
          muted: '#475569',
          track: 'rgba(15, 23, 42, 0.1)',
          grid: 'rgba(15, 23, 42, 0.08)',
        }
      : cfg.theme === 'blueprint'
        ? {
            bg: 'rgba(9, 25, 48, 0.92)',
            border: 'rgba(56, 189, 248, 0.45)',
            title: '#F0F9FF',
            muted: '#93C5FD',
            track: 'rgba(56, 189, 248, 0.16)',
            grid: 'rgba(56, 189, 248, 0.14)',
          }
        : {
            bg: 'rgba(15, 18, 25, 0.88)',
            border: 'rgba(255, 255, 255, 0.14)',
            title: '#F8FAFC',
            muted: '#94A3B8',
            track: 'rgba(255, 255, 255, 0.12)',
            grid: 'rgba(255, 255, 255, 0.08)',
          };

  ctx.save();
  ctx.translate(w / 2 + tr.x * w, h / 2 + tr.y * h);
  ctx.rotate((tr.rotation * Math.PI) / 180);
  ctx.scale(tr.scale, tr.scale);
  ctx.globalAlpha = Math.max(0, Math.min(1, tr.opacity * state.introAlpha));

  // Soft drop shadow + card body
  ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
  ctx.shadowBlur = 24 * scaleBase;
  ctx.shadowOffsetY = 10 * scaleBase;
  ctx.fillStyle = palette.bg;
  ctx.beginPath();
  ctx.roundRect(bx, by, boxW, boxH, 14 * scaleBase);
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = Math.max(1.2, 1.5 * scaleBase);
  ctx.stroke();

  // Top accent rule
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.roundRect(bx, by, boxW, Math.max(4, 4.5 * scaleBase), [14 * scaleBase, 14 * scaleBase, 0, 0]);
  ctx.fill();

  const padX = Math.round(24 * scaleBase);
  const padY = Math.round(20 * scaleBase);

  // Header
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = palette.muted;
  ctx.font = `700 ${Math.max(10, Math.round(13 * scaleBase))}px "JetBrains Mono", monospace`;
  ctx.fillText((cfg.title || 'KEY STATISTIC').toUpperCase(), bx + padX, by + padY);

  if (cfg.mode === 'counter') {
    const bigFont = Math.max(28, Math.round(58 * scaleBase));
    ctx.font = `800 ${bigFont}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = palette.title;
    ctx.textBaseline = 'middle';
    ctx.fillText(state.formattedValue, bx + padX, by + boxH * 0.54);

    if (cfg.subtitle) {
      ctx.font = `500 ${Math.max(11, Math.round(14 * scaleBase))}px "DM Sans", sans-serif`;
      ctx.fillStyle = accent;
      ctx.textBaseline = 'bottom';
      ctx.fillText(cfg.subtitle, bx + padX, by + boxH - padY * 0.95);
    }

    // Progress meter at bottom edge
    const barY = by + boxH - 8 * scaleBase;
    const barW = boxW - padX * 2;
    ctx.fillStyle = palette.track;
    ctx.fillRect(bx + padX, barY, barW, 3.5 * scaleBase);
    ctx.fillStyle = accent;
    ctx.fillRect(bx + padX, barY, barW * state.countProgress, 3.5 * scaleBase);
  } else {
    const items =
      cfg.items && cfg.items.length > 0
        ? cfg.items.slice(0, 6)
        : [
            { label: '1990', value: 28 },
            { label: '2005', value: 56 },
            { label: '2026', value: 92 },
          ];
    const maxVal = Math.max(1, ...items.map((it) => Math.abs(it.value) || 0));
    const plotX = bx + padX;
    const plotY = by + padY + 30 * scaleBase;
    const plotW = boxW - padX * 2;
    const plotH = boxH - (padY * 2 + 42 * scaleBase);

    if (cfg.subtitle) {
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillStyle = palette.muted;
      ctx.font = `500 ${Math.max(10, Math.round(12 * scaleBase))}px "DM Sans", sans-serif`;
      ctx.fillText(cfg.subtitle, bx + boxW - padX, by + padY);
    }

    if (cfg.mode === 'bar-chart') {
      const rowH = plotH / items.length;
      const barH = Math.max(8, Math.min(26 * scaleBase, rowH * 0.46));
      const labelW = Math.min(110 * scaleBase, plotW * 0.28);
      const valW = 58 * scaleBase;
      const barMaxW = Math.max(40, plotW - labelW - valW - 16 * scaleBase);

      items.forEach((item, idx) => {
        const p = state.itemProgresses[idx] ?? state.countProgress;
        const cy = plotY + rowH * (idx + 0.5);
        const ratio = Math.max(0, Math.min(1, Math.abs(item.value) / maxVal)) * p;
        const fillW = Math.max(4, barMaxW * ratio);
        const col = item.color || accent;

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = palette.title;
        ctx.font = `600 ${Math.max(11, Math.round(13 * scaleBase))}px "DM Sans", sans-serif`;
        ctx.fillText(item.label, plotX, cy);

        const barX = plotX + labelW;
        ctx.fillStyle = palette.track;
        ctx.beginPath();
        ctx.roundRect(barX, cy - barH / 2, barMaxW, barH, barH / 2);
        ctx.fill();

        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.roundRect(barX, cy - barH / 2, fillW, barH, barH / 2);
        ctx.fill();

        ctx.textAlign = 'right';
        ctx.fillStyle = palette.title;
        ctx.font = `700 ${Math.max(11, Math.round(13 * scaleBase))}px "JetBrains Mono", monospace`;
        ctx.fillText(
          `${cfg.prefix || ''}${Math.round(item.value * p)}${cfg.suffix || ''}`,
          plotX + plotW,
          cy
        );
      });
    } else {
      // line-trend chart
      const innerPadX = 18 * scaleBase;
      const innerPadY = 18 * scaleBase;
      const gx0 = plotX + innerPadX;
      const gx1 = plotX + plotW - innerPadX;
      const gy0 = plotY + innerPadY;
      const gy1 = plotY + plotH - 26 * scaleBase;
      const gw = Math.max(40, gx1 - gx0);
      const gh = Math.max(30, gy1 - gy0);

      // Horizontal reference grid
      ctx.strokeStyle = palette.grid;
      ctx.lineWidth = 1;
      for (let g = 0; g <= 3; g++) {
        const y = gy0 + (gh * g) / 3;
        ctx.beginPath();
        ctx.moveTo(gx0, y);
        ctx.lineTo(gx1, y);
        ctx.stroke();
      }

      const pts = items.map((item, idx) => ({
        x: items.length === 1 ? gx0 + gw / 2 : gx0 + (gw * idx) / (items.length - 1),
        y: gy1 - (Math.max(0, Math.abs(item.value)) / maxVal) * gh,
        label: item.label,
        value: item.value,
      }));

      const prog = state.countProgress;
      const segTotal = Math.max(1, pts.length - 1);
      const reachedSeg = prog * segTotal;

      // Build animated polyline points
      const drawPts: Array<{ x: number; y: number }> = [pts[0]];
      for (let s = 0; s < segTotal; s++) {
        if (reachedSeg >= s + 1) {
          drawPts.push(pts[s + 1]);
        } else if (reachedSeg > s) {
          const lp = reachedSeg - s;
          drawPts.push({
            x: pts[s].x + (pts[s + 1].x - pts[s].x) * lp,
            y: pts[s].y + (pts[s + 1].y - pts[s].y) * lp,
          });
        }
      }

      if (drawPts.length >= 2) {
        const areaGrad = ctx.createLinearGradient(0, gy0, 0, gy1);
        areaGrad.addColorStop(0, `${accent}55`);
        areaGrad.addColorStop(1, `${accent}00`);
        ctx.fillStyle = areaGrad;
        ctx.beginPath();
        ctx.moveTo(drawPts[0].x, gy1);
        drawPts.forEach((p) => ctx.lineTo(p.x, p.y));
        ctx.lineTo(drawPts[drawPts.length - 1].x, gy1);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = accent;
        ctx.lineWidth = Math.max(2.5, 3.5 * scaleBase);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        drawPts.forEach((p, idx) => {
          if (idx === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.stroke();
      }

      pts.forEach((pt, idx) => {
        const active = reachedSeg >= idx - 0.05;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = palette.muted;
        ctx.font = `600 ${Math.max(10, Math.round(11 * scaleBase))}px "JetBrains Mono", monospace`;
        ctx.fillText(pt.label, pt.x, gy1 + 8 * scaleBase);

        if (active) {
          ctx.fillStyle = accent;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 4.5 * scaleBase, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = palette.title;
          ctx.textBaseline = 'bottom';
          ctx.font = `700 ${Math.max(10, Math.round(12 * scaleBase))}px "JetBrains Mono", monospace`;
          ctx.fillText(`${cfg.prefix || ''}${pt.value}${cfg.suffix || ''}`, pt.x, pt.y - 7 * scaleBase);
        }
      });
    }
  }

  if (isSelected && showGuides) {
    ctx.strokeStyle = '#3B82F6';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(bx - 6, by - 6, boxW + 12, boxH + 12);
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function drawDocNewspaperOverlay(
  ctx: CanvasRenderingContext2D,
  clip: TimelineClip,
  cfg: DocNewspaperConfig,
  w: number,
  h: number,
  timelineTime: number,
  isSelected: boolean,
  showGuides: boolean,
  snapIntro = false
): void {
  const elapsed = Math.max(0, timelineTime - clip.startTime);
  const tr = evaluateClipTransformAtTime(clip, elapsed);
  const anim = evaluateNewspaperAnimation(cfg, elapsed, clip.duration, showGuides || snapIntro);
  const scaleBase = Math.min(w, h) / 720;

  const boxW = Math.round(w * 0.76);
  const boxH = Math.round(h * 0.58);
  const bx = -boxW / 2;
  const by = -boxH / 2;

  const palette =
    cfg.paperStyle === 'classified-memo'
      ? {
          bg: '#EDEAE0',
          border: '#A8A29E',
          ink: '#1C1917',
          muted: '#57534E',
          rule: '#78716C',
          badgeBg: '#B91C1C',
          badgeText: '#FEF2F2',
          headlineFont: '"JetBrains Mono", monospace',
        }
      : cfg.paperStyle === 'clean-editorial'
        ? {
            bg: '#F8FAFC',
            border: '#CBD5E1',
            ink: '#0F172A',
            muted: '#475569',
            rule: '#334155',
            badgeBg: '#0F172A',
            badgeText: '#F8FAFC',
            headlineFont: '"Playfair Display", serif',
          }
        : {
            bg: '#EFE5CE',
            border: '#C6B490',
            ink: '#1E1A14',
            muted: '#5D5240',
            rule: '#3E3528',
            badgeBg: '#292218',
            badgeText: '#F5EBD6',
            headlineFont: '"Playfair Display", serif',
          };

  ctx.save();
  ctx.translate(w / 2 + tr.x * w, h / 2 + tr.y * h);
  ctx.rotate(((tr.rotation + (cfg.tiltDeg || 0)) * Math.PI) / 180);
  ctx.scale(tr.scale, tr.scale);
  ctx.globalAlpha = Math.max(0, Math.min(1, tr.opacity * anim.introAlpha));

  // Archival paper shadow
  ctx.shadowColor = 'rgba(0, 0, 0, 0.58)';
  ctx.shadowBlur = 32 * scaleBase;
  ctx.shadowOffsetX = 6 * scaleBase;
  ctx.shadowOffsetY = 14 * scaleBase;
  ctx.fillStyle = palette.bg;
  ctx.beginPath();
  ctx.roundRect(bx, by, boxW, boxH, 6 * scaleBase);
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = Math.max(1, 1.5 * scaleBase);
  ctx.stroke();

  // Clip inner paper content for documentary camera zoom-in
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(bx, by, boxW, boxH, 6 * scaleBase);
  ctx.clip();

  ctx.translate(0, anim.panY * scaleBase);
  ctx.scale(anim.zoomScale, anim.zoomScale);

  // Subtle vintage grain horizontal fiber lines
  ctx.fillStyle = 'rgba(0, 0, 0, 0.035)';
  for (let ly = by + 10; ly < by + boxH; ly += 14 * scaleBase) {
    ctx.fillRect(bx, ly, boxW, 1);
  }

  const padX = Math.round(28 * scaleBase);
  const innerW = boxW - padX * 2;
  let cursorY = by + Math.round(22 * scaleBase);

  // Masthead + Date row
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.ink;
  ctx.font = `800 ${Math.max(11, Math.round(14 * scaleBase))}px "JetBrains Mono", monospace`;
  ctx.fillText((cfg.publication || 'ARCHIVE CHRONICLE').toUpperCase(), bx + padX, cursorY);

  ctx.textAlign = 'right';
  ctx.fillStyle = palette.muted;
  ctx.font = `600 ${Math.max(10, Math.round(12 * scaleBase))}px "JetBrains Mono", monospace`;
  ctx.fillText((cfg.date || 'ARCHIVE EDITION').toUpperCase(), bx + boxW - padX, cursorY);

  cursorY += Math.round(22 * scaleBase);

  // Double newspaper masthead rule
  ctx.fillStyle = palette.rule;
  ctx.fillRect(bx + padX, cursorY, innerW, Math.max(2, 2.5 * scaleBase));
  ctx.fillRect(bx + padX, cursorY + 4.5 * scaleBase, innerW, 1);
  cursorY += Math.round(14 * scaleBase);

  // Headline
  const hlFontPx = Math.max(17, Math.round(27 * scaleBase));
  ctx.font = `800 ${hlFontPx}px ${palette.headlineFont}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.ink;
  const hlLines = wrapCanvasTextLines(
    ctx,
    cfg.headline || 'Headline Goes Here',
    innerW,
    2
  );
  for (const line of hlLines) {
    ctx.fillText(line, bx + padX, cursorY);
    cursorY += Math.round(hlFontPx * 1.18);
  }

  cursorY += Math.round(8 * scaleBase);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
  ctx.fillRect(bx + padX, cursorY, innerW, 1);
  cursorY += Math.round(14 * scaleBase);

  // Highlighted quote section with animated yellow marker sweep
  const quoteFontPx = Math.max(13, Math.round(18 * scaleBase));
  ctx.font = `700 ${quoteFontPx}px "DM Sans", sans-serif`;
  const quoteLines = wrapCanvasTextLines(
    ctx,
    cfg.highlightQuote || 'Highlighted documentary excerpt.',
    innerW - 12 * scaleBase,
    3
  );
  const hlColor = cfg.highlightColor || '#FACC15';
  const totalQuoteLines = Math.max(1, quoteLines.length);

  quoteLines.forEach((line, idx) => {
    const lineW = ctx.measureText(line).width;
    const lineH = quoteFontPx * 1.32;
    const segStart = idx / totalQuoteLines;
    const segSpan = 1 / totalQuoteLines;
    const lineProg = Math.max(0, Math.min(1, (anim.highlightProgress - segStart) / segSpan));

    if (lineProg > 0.01) {
      ctx.save();
      ctx.fillStyle = hlColor;
      ctx.globalAlpha = ctx.globalAlpha * 0.56;
      ctx.beginPath();
      ctx.roundRect(
        bx + padX - 4 * scaleBase,
        cursorY - 2 * scaleBase,
        (lineW + 8 * scaleBase) * lineProg,
        lineH * 0.94,
        3 * scaleBase
      );
      ctx.fill();
      ctx.restore();
    }

    ctx.fillStyle = palette.ink;
    ctx.fillText(line, bx + padX, cursorY);
    cursorY += Math.round(lineH);
  });

  cursorY += Math.round(10 * scaleBase);

  // Body snippet
  if (cfg.bodySnippet) {
    const bodyPx = Math.max(11, Math.round(13 * scaleBase));
    ctx.font = `400 ${bodyPx}px "DM Sans", sans-serif`;
    ctx.fillStyle = palette.muted;
    const bodyLines = wrapCanvasTextLines(ctx, cfg.bodySnippet, innerW, 2);
    for (const bLine of bodyLines) {
      ctx.fillText(bLine, bx + padX, cursorY);
      cursorY += Math.round(bodyPx * 1.35);
    }
  }

  // Footer source badge
  if (cfg.sourceTag) {
    const footY = by + boxH - Math.round(28 * scaleBase);
    ctx.fillStyle = palette.badgeBg;
    ctx.font = `700 ${Math.max(9, Math.round(11 * scaleBase))}px "JetBrains Mono", monospace`;
    const tagTxt = cfg.sourceTag.toUpperCase();
    const tw = ctx.measureText(tagTxt).width;
    ctx.beginPath();
    ctx.roundRect(bx + padX, footY - 3 * scaleBase, tw + 14 * scaleBase, 18 * scaleBase, 3 * scaleBase);
    ctx.fill();
    ctx.fillStyle = palette.badgeText;
    ctx.fillText(tagTxt, bx + padX + 7 * scaleBase, footY);
  }

  ctx.restore();

  if (isSelected && showGuides) {
    ctx.strokeStyle = '#3B82F6';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(bx - 6, by - 6, boxW + 12, boxH + 12);
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function drawMediaIntoRect(
  ctx: CanvasRenderingContext2D,
  asset: MediaAsset | undefined,
  elementCache: MediaElementCache,
  sourceTime: number,
  rectX: number,
  rectY: number,
  rectW: number,
  rectH: number,
  filterCss: string
): boolean {
  ctx.save();
  ctx.beginPath();
  ctx.rect(rectX, rectY, rectW, rectH);
  ctx.clip();
  ctx.filter = filterCss || 'none';

  if (asset?.source === 'procedural' && asset.sceneId) {
    ctx.save();
    ctx.translate(rectX, rectY);
    drawProceduralScene(ctx, asset.sceneId, asset.palette, rectW, rectH, sourceTime);
    ctx.restore();
    ctx.filter = 'none';
    ctx.restore();
    return true;
  }

  if (asset?.mediaType === 'video') {
    const vid = elementCache.videos.get(asset.id);
    const fallback = elementCache.lastFrames?.get(asset.id);
    const src = vid && vid.readyState >= 2 ? vid : fallback;
    if (src) {
      const sw = src instanceof HTMLVideoElement ? src.videoWidth || asset.width || rectW : src.width;
      const sh = src instanceof HTMLVideoElement ? src.videoHeight || asset.height || rectH : src.height;
      const cover = Math.max(rectW / Math.max(1, sw), rectH / Math.max(1, sh));
      const dw = sw * cover;
      const dh = sh * cover;
      ctx.drawImage(src, rectX + (rectW - dw) / 2, rectY + (rectH - dh) / 2, dw, dh);
      ctx.filter = 'none';
      ctx.restore();
      return true;
    }
  } else if (asset?.mediaType === 'image') {
    const img = elementCache.images.get(asset.id);
    if (img && img.complete && img.naturalWidth > 0) {
      const sw = img.naturalWidth || asset.width || rectW;
      const sh = img.naturalHeight || asset.height || rectH;
      const cover = Math.max(rectW / Math.max(1, sw), rectH / Math.max(1, sh));
      const dw = sw * cover;
      const dh = sh * cover;
      ctx.drawImage(img, rectX + (rectW - dw) / 2, rectY + (rectH - dh) / 2, dw, dh);
      ctx.filter = 'none';
      ctx.restore();
      return true;
    }
  }

  ctx.filter = 'none';
  ctx.restore();
  return false;
}

function drawDocSplitCompareOverlay(
  ctx: CanvasRenderingContext2D,
  clip: TimelineClip,
  cfg: DocSplitCompareConfig,
  w: number,
  h: number,
  timelineTime: number,
  mediaMap: Map<string, MediaAsset>,
  elementCache: MediaElementCache,
  fallbackMainClip: TimelineClip | undefined,
  isSelected: boolean,
  showGuides: boolean,
  snapIntro = false
): void {
  const elapsed = Math.max(0, timelineTime - clip.startTime);
  const tr = evaluateClipTransformAtTime(clip, elapsed);
  const splitFrac = evaluateSplitComparePosition(cfg, elapsed, clip.duration, showGuides || snapIntro);
  const scaleBase = Math.min(w, h) / 720;

  const primarySourceClip = clip.mediaId ? clip : fallbackMainClip || clip;
  const primaryAsset = primarySourceClip.mediaId
    ? mediaMap.get(primarySourceClip.mediaId)
    : undefined;
  const primaryTime = primarySourceClip.mediaId
    ? getSourceTimeForClip(primarySourceClip, timelineTime)
    : elapsed;

  const secondaryAsset = cfg.secondaryMediaId
    ? mediaMap.get(cfg.secondaryMediaId)
    : primaryAsset;
  const secondaryTime = elapsed;

  const rawFilter = 'none';
  const customAfterFilter = buildCanvasFilterString(clip.filter, clip.adjustments);
  const afterFilter =
    customAfterFilter !== 'none'
      ? customAfterFilter
      : 'contrast(1.22) saturate(1.36) brightness(1.04)';

  const leftFilter = cfg.compareMode === 'grade-vs-raw' ? rawFilter : customAfterFilter;
  const rightFilter = cfg.compareMode === 'grade-vs-raw' ? afterFilter : customAfterFilter;

  ctx.save();
  ctx.translate(w / 2 + tr.x * w, h / 2 + tr.y * h);
  ctx.rotate((tr.rotation * Math.PI) / 180);
  ctx.scale(tr.scale, tr.scale);
  ctx.globalAlpha = Math.max(0, Math.min(1, tr.opacity));

  const x0 = -w / 2;
  const y0 = -h / 2;
  const splitX = x0 + w * splitFrac;
  const splitY = y0 + h * splitFrac;

  if (cfg.layout === 'vertical-wipe') {
    // Left half clipped from full frame
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, w * splitFrac, h);
    ctx.clip();
    const okLeft = drawMediaIntoRect(ctx, primaryAsset, elementCache, primaryTime, x0, y0, w, h, leftFilter);
    if (!okLeft) {
      ctx.save();
      ctx.translate(x0, y0);
      drawProceduralScene(ctx, 'ocean-sunset', ['#1E293B', '#64748B', '#CBD5E1'], w, h, primaryTime);
      ctx.restore();
    }
    ctx.restore();

    // Right half clipped from full frame
    ctx.save();
    ctx.beginPath();
    ctx.rect(splitX, y0, w * (1 - splitFrac), h);
    ctx.clip();
    const rightAsset = cfg.compareMode === 'two-clips' ? secondaryAsset : primaryAsset;
    const okRight = drawMediaIntoRect(
      ctx,
      rightAsset,
      elementCache,
      cfg.compareMode === 'two-clips' ? secondaryTime : primaryTime,
      x0,
      y0,
      w,
      h,
      rightFilter
    );
    if (!okRight) {
      ctx.save();
      ctx.translate(x0, y0);
      drawProceduralScene(ctx, 'neon-city', ['#0B132B', '#3B82F6', '#F59E0B'], w, h, secondaryTime);
      ctx.restore();
    }
    ctx.restore();
  } else if (cfg.layout === 'horizontal-split') {
    const leftW = w * splitFrac;
    const rightW = w - leftW;
    const okLeft = drawMediaIntoRect(ctx, primaryAsset, elementCache, primaryTime, x0, y0, leftW, h, leftFilter);
    if (!okLeft) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, y0, leftW, h);
      ctx.clip();
      ctx.translate(x0, y0);
      drawProceduralScene(ctx, 'alpine-mist', ['#1E293B', '#475569', '#94A3B8'], leftW, h, primaryTime);
      ctx.restore();
    }
    const rightAsset = cfg.compareMode === 'two-clips' ? secondaryAsset : primaryAsset;
    const okRight = drawMediaIntoRect(
      ctx,
      rightAsset,
      elementCache,
      cfg.compareMode === 'two-clips' ? secondaryTime : primaryTime,
      splitX,
      y0,
      rightW,
      h,
      rightFilter
    );
    if (!okRight) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(splitX, y0, rightW, h);
      ctx.clip();
      ctx.translate(splitX, y0);
      drawProceduralScene(ctx, 'ocean-sunset', ['#0F172A', '#3B82F6', '#F59E0B'], rightW, h, secondaryTime);
      ctx.restore();
    }
  } else {
    // top-bottom split
    const topH = h * splitFrac;
    const botH = h - topH;
    const okTop = drawMediaIntoRect(ctx, primaryAsset, elementCache, primaryTime, x0, y0, w, topH, leftFilter);
    if (!okTop) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, y0, w, topH);
      ctx.clip();
      ctx.translate(x0, y0);
      drawProceduralScene(ctx, 'alpine-mist', ['#1E293B', '#475569', '#94A3B8'], w, topH, primaryTime);
      ctx.restore();
    }
    const rightAsset = cfg.compareMode === 'two-clips' ? secondaryAsset : primaryAsset;
    const okBot = drawMediaIntoRect(
      ctx,
      rightAsset,
      elementCache,
      cfg.compareMode === 'two-clips' ? secondaryTime : primaryTime,
      x0,
      splitY,
      w,
      botH,
      rightFilter
    );
    if (!okBot) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, splitY, w, botH);
      ctx.clip();
      ctx.translate(x0, splitY);
      drawProceduralScene(ctx, 'ocean-sunset', ['#0F172A', '#3B82F6', '#F59E0B'], w, botH, secondaryTime);
      ctx.restore();
    }
  }

  // Crisp divider line & slider knob
  const divCol = cfg.dividerColor || '#FFFFFF';
  const divW = Math.max(2, (cfg.dividerWidth || 3) * scaleBase);
  ctx.strokeStyle = divCol;
  ctx.lineWidth = divW;
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 8 * scaleBase;

  if (cfg.layout === 'top-bottom') {
    ctx.beginPath();
    ctx.moveTo(x0, splitY);
    ctx.lineTo(x0 + w, splitY);
    ctx.stroke();

    ctx.fillStyle = divCol;
    ctx.beginPath();
    ctx.arc(0, splitY, 12 * scaleBase, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(splitX, y0);
    ctx.lineTo(splitX, y0 + h);
    ctx.stroke();

    if (cfg.layout === 'vertical-wipe') {
      ctx.fillStyle = divCol;
      ctx.beginPath();
      ctx.arc(splitX, 0, 14 * scaleBase, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#09090B';
      ctx.font = `800 ${Math.max(9, Math.round(12 * scaleBase))}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('‹›', splitX, 0);
    }
  }
  ctx.shadowBlur = 0;

  // Label badges
  const drawBadge = (text: string, bxPos: number, byPos: number, alignRight = false) => {
    if (!text.trim()) return;
    ctx.font = `700 ${Math.max(10, Math.round(13 * scaleBase))}px "JetBrains Mono", monospace`;
    const tw = ctx.measureText(text).width;
    const padX = 10 * scaleBase;
    const bw = tw + padX * 2;
    const bh = 26 * scaleBase;
    const rx = alignRight ? bxPos - bw : bxPos;
    ctx.fillStyle = 'rgba(9, 9, 11, 0.78)';
    ctx.beginPath();
    ctx.roundRect(rx, byPos, bw, bh, 5 * scaleBase);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#F8FAFC';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, rx + bw / 2, byPos + bh / 2);
  };

  const margin = 18 * scaleBase;
  if (cfg.layout === 'top-bottom') {
    drawBadge(cfg.leftLabel, x0 + margin, y0 + margin, false);
    drawBadge(cfg.rightLabel, x0 + margin, splitY + margin, false);
  } else {
    drawBadge(cfg.leftLabel, x0 + margin, y0 + margin, false);
    drawBadge(cfg.rightLabel, x0 + w - margin, y0 + margin, true);
  }

  if (isSelected && showGuides) {
    ctx.strokeStyle = '#3B82F6';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(x0 + 2, y0 + 2, w - 4, h - 4);
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function drawTextOverlay(
  ctx: CanvasRenderingContext2D,
  clip: TimelineClip,
  w: number,
  h: number,
  timelineTime: number,
  isSelected: boolean,
  showGuides: boolean,
  snapIntro = false
) {
  const style = clip.textStyle;
  if (!style) return;

  const elapsed = Math.max(0, timelineTime - clip.startTime);
  const hasCueList = Boolean(style.subtitleCues && style.subtitleCues.length > 0);
  const activeCue = hasCueList ? resolveSubtitleCueAtTime(style, elapsed) : null;
  if (hasCueList && !activeCue) {
    return;
  }

  const cueElapsed = activeCue ? Math.max(0, elapsed - activeCue.startTime) : elapsed;
  const cueDuration = activeCue
    ? Math.max(0.2, activeCue.endTime - activeCue.startTime)
    : Math.max(0.2, clip.duration);

  const animDur = 0.48;
  let animScale = 1;
  let animAlpha = 1;
  let animOffsetX = 0;
  let animOffsetY = 0;
  let visibleText = (activeCue ? activeCue.text : style.text) || 'Tap to edit text';

  const skipZeroIntroInPreview = (showGuides || snapIntro) && cueElapsed <= 0.001;
  let revealFrac = 1;
  let neonGlow = false;
  if (!skipZeroIntroInPreview) {
    if (style.animation === 'fade' && cueElapsed < animDur) {
      animAlpha = cueElapsed / animDur;
    } else if (style.animation === 'pop' && cueElapsed < animDur) {
      const p = cueElapsed / animDur;
      animScale = 0.65 + 0.35 * Math.sin(p * Math.PI * 0.65) * 1.08;
      animAlpha = Math.min(1, p * 2);
    } else if (style.animation === 'slide-up' && cueElapsed < animDur) {
      const p = 1 - Math.pow(1 - cueElapsed / animDur, 3);
      animOffsetY = (1 - p) * 42;
      animAlpha = p;
    } else if (style.animation === 'slide-down' && cueElapsed < animDur) {
      const p = 1 - Math.pow(1 - cueElapsed / animDur, 3);
      animOffsetY = -(1 - p) * 42;
      animAlpha = p;
    } else if (style.animation === 'reveal-bar' && cueElapsed < animDur * 1.15) {
      const p = 1 - Math.pow(1 - Math.min(1, cueElapsed / (animDur * 1.15)), 3);
      revealFrac = Math.max(0.05, p);
      animAlpha = Math.min(1, p * 1.4);
    } else if (style.animation === 'scale-bounce' && cueElapsed < animDur * 1.25) {
      const p = Math.min(1, cueElapsed / (animDur * 1.25));
      const overshoot = p < 0.7 ? (p / 0.7) * 1.14 : 1.14 - ((p - 0.7) / 0.3) * 0.14;
      animScale = Math.max(0.45, overshoot);
      animAlpha = Math.min(1, p * 2.4);
    } else if (style.animation === 'slam-shake') {
      const slamDur = 0.22;
      const shakeDur = 0.34;
      if (cueElapsed < slamDur) {
        const p = Math.min(1, cueElapsed / slamDur);
        const ease = 1 - Math.pow(1 - p, 3);
        animScale = 1.92 - 0.94 * ease;
        animAlpha = Math.min(1, 0.25 + p * 1.5);
      } else if (cueElapsed < slamDur + shakeDur) {
        const sp = (cueElapsed - slamDur) / shakeDur;
        const decay = Math.pow(1 - sp, 2.2);
        const scaleFactor = Math.min(w, h) / 720;
        animOffsetX = Math.sin(sp * Math.PI * 8) * 11 * decay * scaleFactor;
        animOffsetY = Math.cos(sp * Math.PI * 7) * 7 * decay * scaleFactor;
        animScale = 1 + 0.04 * decay * Math.cos(sp * Math.PI * 3);
      }
    } else if (style.animation === 'neon-flicker') {
      neonGlow = true;
      if (cueElapsed < 0.45) {
        const flick = Math.sin(cueElapsed * 78) * Math.cos(cueElapsed * 43);
        animAlpha = flick > -0.25 ? 1 : 0.25;
      }
    } else if (style.animation === 'zoom-in' && cueElapsed < animDur) {
      const p = 1 - Math.pow(1 - cueElapsed / animDur, 3);
      animScale = 1.45 - 0.45 * p;
      animAlpha = Math.min(1, p * 1.4);
    } else if (style.animation === 'bounce' && cueElapsed < animDur * 1.35) {
      const p = Math.min(1, cueElapsed / (animDur * 1.35));
      const c4 = (2 * Math.PI) / 3;
      const bounce = p === 1 ? 1 : Math.pow(2, -8 * p) * Math.sin((p * 10 - 0.75) * c4) + 1;
      animScale = cueElapsed <= 0.01 ? 1 : Math.max(0.75, bounce);
      animAlpha = Math.min(1, 0.25 + p * 2.5);
    } else if (style.animation === 'glitch') {
      const burst = Math.sin(cueElapsed * 22) > 0.72 || cueElapsed < 0.25;
      if (burst) {
        animOffsetX = Math.sin(cueElapsed * 120) * 6;
        animOffsetY = Math.cos(cueElapsed * 95) * 2;
      }
    } else if (style.animation === 'typewriter') {
      const clusters = segmentOrthographicClusters(visibleText);
      const charWindow = Math.min(1, cueElapsed / Math.min(cueDuration * 0.7, 1.5));
      const count = Math.max(1, Math.floor(clusters.length * charWindow));
      visibleText = clusters.slice(0, count).join('');
    }
  } else if (style.animation === 'neon-flicker') {
    neonGlow = true;
  }

  const tr = evaluateClipTransformAtTime(clip, elapsed);
  const fontScale = Math.min(w, h) / 720;
  const pxSize = Math.max(16, Math.round(style.fontSize * fontScale));
  const baseFontFamily = `"${style.fontFamily}", "Noto Sans Bengali", "Baloo Da 2", "Plus Jakarta Sans", sans-serif`;
  const buildFont = (weight: number, sizePx: number) => `${weight} ${sizePx}px ${baseFontFamily}`;

  ctx.save();
  ctx.font = buildFont(700, pxSize);
  ctx.textAlign = style.align;
  ctx.textBaseline = 'middle';

  const lines = visibleText.split('\n');
  const isKeywordPunch = style.animation === 'keyword-punch';
  const keywordSizePx = Math.round(pxSize * 1.28);
  const lineHeight = isKeywordPunch ? Math.round(pxSize * 1.38) : pxSize * 1.24;
  const totalH = lines.length * lineHeight;

  let maxLineW = 40;
  for (const line of lines) {
    if (isKeywordPunch) {
      const segs = parseKeywordPunchTokens(line);
      let lw = 0;
      for (const seg of segs) {
        ctx.font = seg.isKeyword ? buildFont(800, keywordSizePx) : buildFont(700, pxSize);
        lw += ctx.measureText(seg.text).width;
      }
      ctx.font = buildFont(700, pxSize);
      if (lw > maxLineW) maxLineW = lw;
    } else {
      const m = ctx.measureText(line || ' ');
      if (m.width > maxLineW) maxLineW = m.width;
    }
  }

  const padX = pxSize * 0.42;
  const padY = pxSize * 0.25;
  const boxW = maxLineW + padX * 2;
  const boxH = totalH + padY * 2;
  const boxX = style.align === 'left' ? -padX : style.align === 'right' ? -boxW + padX : -boxW / 2;
  const boxY = -boxH / 2;

  const { pivotX, pivotY } = computeAnchoredPivot(boxW, boxH, tr.anchorX ?? 0, tr.anchorY ?? 0);
  const cx = w / 2 + tr.x * w + animOffsetX + pivotX;
  const cy = h / 2 + tr.y * h + animOffsetY + pivotY;

  ctx.translate(cx, cy);
  ctx.rotate((tr.rotation * Math.PI) / 180);
  ctx.scale(tr.scale * animScale * (tr.flipX ? -1 : 1), tr.scale * animScale);
  ctx.translate(-pivotX, -pivotY);
  ctx.globalAlpha = Math.max(0, Math.min(1, tr.opacity * animAlpha));

  ctx.save();
  if (revealFrac < 0.999) {
    ctx.beginPath();
    ctx.rect(boxX - 4, boxY - 4, (boxW + 8) * revealFrac, boxH + 8);
    ctx.clip();
  }

  if (style.backgroundColor && style.backgroundColor !== 'transparent') {
    ctx.fillStyle = style.backgroundColor;
    const r = Math.min(14, pxSize * 0.22);
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, r);
    ctx.fill();
  }

  // Configure fill style (solid or linear gradient across text bounds)
  let textFillStyle: string | CanvasGradient = style.color || '#FFFFFF';
  if (style.gradientEnabled) {
    const angleRad = (((style.gradientAngle ?? 90) - 90) * Math.PI) / 180;
    const halfSpan = Math.max(boxW, boxH) * 0.55;
    const gx = Math.cos(angleRad) * halfSpan;
    const gy = Math.sin(angleRad) * halfSpan;
    const grad = ctx.createLinearGradient(-gx, -gy, gx, gy);
    grad.addColorStop(0, style.gradientStart || '#00E5D1');
    grad.addColorStop(1, style.gradientEnd || '#FF3B7F');
    textFillStyle = grad;
  }

  const applyShadow = () => {
    if (neonGlow) {
      ctx.shadowColor = style.color || '#3B82F6';
      ctx.shadowBlur = Math.round(18 * fontScale);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
    } else if (style.shadowEnabled) {
      ctx.shadowColor = style.shadowColor || 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = (style.shadowBlur ?? 10) * fontScale;
      ctx.shadowOffsetX = (style.shadowOffsetX ?? 2) * fontScale;
      ctx.shadowOffsetY = (style.shadowOffsetY ?? 4) * fontScale;
    } else {
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
    }
  };

  const clearShadow = () => {
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
  };

  const karaokeProgress =
    style.animation === 'karaoke'
      ? Math.max(0, Math.min(1, cueElapsed / Math.max(0.5, cueDuration * 0.85)))
      : 0;

  if (style.wordHighlightEnabled && visibleText.trim().length > 0 && !isKeywordPunch && style.animation !== 'word-pop') {
    const cleanTextForWords = stripKeywordMarkers(visibleText);
    const cleanLines = cleanTextForWords.split('\n');
    const cueWordsSource = activeCue ? activeCue.words : style.words;
    const baseWords =
      cueWordsSource && cueWordsSource.length > 0
        ? cueWordsSource
        : distributeWordTimingsForText(cleanTextForWords, cueDuration);

    let globalWordIdx = 0;
    cleanLines.forEach((line, idx) => {
      const ly = -totalH / 2 + lineHeight * (idx + 0.5);
      const tokens = line.trim().split(/\s+/).filter(Boolean);
      const spaceW = ctx.measureText(' ').width;
      const wordWidths = tokens.map((tok) => ctx.measureText(tok).width);
      const totalLineW =
        wordWidths.reduce((a, b) => a + b, 0) + Math.max(0, tokens.length - 1) * spaceW;

      let cursorX =
        style.align === 'left'
          ? 0
          : style.align === 'right'
            ? -totalLineW
            : -totalLineW / 2;
      const savedAlign = ctx.textAlign;
      ctx.textAlign = 'left';

      for (let wIdx = 0; wIdx < tokens.length; wIdx++) {
        const tok = tokens[wIdx];
        const ww = wordWidths[wIdx];
        const timing = baseWords[globalWordIdx];
        globalWordIdx++;

        const isActive = timing
          ? cueElapsed >= timing.start - 0.02 && cueElapsed <= timing.end + 0.02
          : false;

        if (isActive) {
          clearShadow();
          const padPillX = pxSize * 0.16;
          const padPillY = pxSize * 0.14;
          ctx.fillStyle = style.wordHighlightColor || '#00E5D1';
          ctx.beginPath();
          ctx.roundRect(
            cursorX - padPillX,
            ly - pxSize * 0.5 - padPillY * 0.4,
            ww + padPillX * 2,
            pxSize + padPillY,
            Math.max(4, pxSize * 0.18)
          );
          ctx.fill();
          ctx.fillStyle = style.wordActiveTextColor || '#071316';
          ctx.fillText(tok, cursorX, ly);
        } else {
          if (style.strokeWidth > 0) {
            clearShadow();
            ctx.lineJoin = 'round';
            ctx.lineWidth = style.strokeWidth * fontScale * 2;
            ctx.strokeStyle = style.strokeColor || '#000000';
            ctx.strokeText(tok, cursorX, ly);
          }
          applyShadow();
          ctx.fillStyle = textFillStyle;
          ctx.fillText(tok, cursorX, ly);
          clearShadow();
        }
        cursorX += ww + spaceW;
      }
      ctx.textAlign = savedAlign;
    });
  } else if (style.animation === 'word-pop') {
    const cleanLines = lines.map((l) => stripKeywordMarkers(l));
    const allWordTokens = cleanLines.flatMap((l) => l.trim().split(/\s+/).filter(Boolean));
    const totalWords = Math.max(1, allWordTokens.length);
    const staggerStep = Math.min(0.28, (cueDuration * 0.72) / totalWords);
    const popWindow = 0.22;

    let runningWordIdx = 0;
    cleanLines.forEach((line, idx) => {
      const ly = -totalH / 2 + lineHeight * (idx + 0.5);
      const tokens = line.trim().split(/\s+/).filter(Boolean);
      const spaceW = ctx.measureText(' ').width;
      const wordWidths = tokens.map((tok) => ctx.measureText(tok).width);
      const totalLineW =
        wordWidths.reduce((a, b) => a + b, 0) + Math.max(0, tokens.length - 1) * spaceW;

      let cursorX =
        style.align === 'left'
          ? 0
          : style.align === 'right'
            ? -totalLineW
            : -totalLineW / 2;
      const savedAlign = ctx.textAlign;
      ctx.textAlign = 'left';

      for (let wIdx = 0; wIdx < tokens.length; wIdx++) {
        const tok = tokens[wIdx];
        const ww = wordWidths[wIdx];
        const wordOrder = runningWordIdx++;
        const wordAppearAt = wordOrder * staggerStep;
        const wordElapsed = cueElapsed - wordAppearAt;

        if (skipZeroIntroInPreview || wordElapsed >= 0) {
          let wScale = 1;
          let wAlpha = 1;
          if (!skipZeroIntroInPreview && wordElapsed < popWindow) {
            const p = Math.max(0, Math.min(1, wordElapsed / popWindow));
            wScale = p < 0.68 ? 0.42 + (p / 0.68) * 0.74 : 1.16 - ((p - 0.68) / 0.32) * 0.16;
            wAlpha = Math.min(1, p * 2.4);
          }

          ctx.save();
          ctx.globalAlpha *= wAlpha;
          ctx.translate(cursorX + ww / 2, ly);
          ctx.scale(wScale, wScale);
          if (style.strokeWidth > 0) {
            clearShadow();
            ctx.lineJoin = 'round';
            ctx.lineWidth = style.strokeWidth * fontScale * 2;
            ctx.strokeStyle = style.strokeColor || '#000000';
            ctx.strokeText(tok, -ww / 2, 0);
          }
          applyShadow();
          ctx.fillStyle = textFillStyle;
          ctx.fillText(tok, -ww / 2, 0);
          clearShadow();
          ctx.restore();
        }
        cursorX += ww + spaceW;
      }
      ctx.textAlign = savedAlign;
    });
  } else if (isKeywordPunch) {
    const accentColor = style.wordHighlightColor || '#FACC15';
    const punchProgress = skipZeroIntroInPreview ? 1 : Math.min(1, cueElapsed / 0.32);
    const punchScale =
      skipZeroIntroInPreview || punchProgress >= 1
        ? 1
        : 1.24 - 0.24 * (1 - Math.pow(1 - punchProgress, 3));

    lines.forEach((line, idx) => {
      const ly = -totalH / 2 + lineHeight * (idx + 0.5);
      const segments = parseKeywordPunchTokens(line);
      const widths = segments.map((seg) => {
        ctx.font = seg.isKeyword ? buildFont(800, keywordSizePx) : buildFont(700, pxSize);
        return ctx.measureText(seg.text).width;
      });
      const totalLineW = widths.reduce((a, b) => a + b, 0);

      let cursorX =
        style.align === 'left'
          ? 0
          : style.align === 'right'
            ? -totalLineW
            : -totalLineW / 2;
      const savedAlign = ctx.textAlign;
      ctx.textAlign = 'left';

      for (let sIdx = 0; sIdx < segments.length; sIdx++) {
        const seg = segments[sIdx];
        const sw = widths[sIdx];
        ctx.save();
        ctx.font = seg.isKeyword ? buildFont(800, keywordSizePx) : buildFont(700, pxSize);
        if (seg.isKeyword) {
          ctx.translate(cursorX + sw / 2, ly);
          ctx.scale(punchScale, punchScale);
          ctx.translate(-(cursorX + sw / 2), -ly);
        }
        if (style.strokeWidth > 0) {
          clearShadow();
          ctx.lineJoin = 'round';
          ctx.lineWidth = style.strokeWidth * fontScale * (seg.isKeyword ? 2.2 : 2);
          ctx.strokeStyle = style.strokeColor || '#000000';
          ctx.strokeText(seg.text, cursorX, ly);
        }
        applyShadow();
        ctx.fillStyle = seg.isKeyword ? accentColor : textFillStyle;
        ctx.fillText(seg.text, cursorX, ly);
        clearShadow();
        ctx.restore();
        cursorX += sw;
      }

      ctx.font = buildFont(700, pxSize);
      ctx.textAlign = savedAlign;
    });
  } else {
    lines.forEach((line, idx) => {
      const ly = -totalH / 2 + lineHeight * (idx + 0.5);

      if (style.animation === 'line-reveal') {
        const lineStart = idx * 0.16;
        const lineDur = 0.36;
        const lineP = skipZeroIntroInPreview
          ? 1
          : Math.max(0, Math.min(1, (cueElapsed - lineStart) / lineDur));
        const eased = 1 - Math.pow(1 - lineP, 3);
        if (eased <= 0.001) return;

        const lineW = ctx.measureText(line || ' ').width;
        const lineStartX =
          style.align === 'left' ? 0 : style.align === 'right' ? -lineW : -lineW / 2;
        const riseY = (1 - eased) * (pxSize * 0.28);

        ctx.save();
        ctx.globalAlpha *= Math.min(1, eased * 1.4);
        ctx.beginPath();
        ctx.rect(
          lineStartX - 10,
          ly - lineHeight * 0.65,
          (lineW + 20) * eased,
          lineHeight * 1.3
        );
        ctx.clip();

        if (style.strokeWidth > 0) {
          clearShadow();
          ctx.lineJoin = 'round';
          ctx.lineWidth = style.strokeWidth * fontScale * 2;
          ctx.strokeStyle = style.strokeColor || '#000000';
          ctx.strokeText(line, 0, ly + riseY);
        }
        applyShadow();
        ctx.fillStyle = textFillStyle;
        ctx.fillText(line, 0, ly + riseY);
        clearShadow();
        ctx.restore();
        return;
      }

      if (style.animation === 'wave' && line.length > 0) {
        // Use orthographic clusters for Latin or whole words for Bengali so conjuncts never split
        const units = segmentWaveTokens(line);
        const totalLineW = ctx.measureText(line).width;
        let cursorX = style.align === 'left' ? 0 : style.align === 'right' ? -totalLineW : -totalLineW / 2;
        const savedAlign = ctx.textAlign;
        ctx.textAlign = 'left';
        for (let cIdx = 0; cIdx < units.length; cIdx++) {
          const ch = units[cIdx];
          const chW = ctx.measureText(ch).width;
          const wy = ly + Math.sin(elapsed * 7 + cIdx * 0.55) * (pxSize * 0.14);
          if (style.strokeWidth > 0) {
            clearShadow();
            ctx.lineJoin = 'round';
            ctx.lineWidth = style.strokeWidth * fontScale * 2;
            ctx.strokeStyle = style.strokeColor || '#000000';
            ctx.strokeText(ch, cursorX, wy);
          }
          applyShadow();
          ctx.fillStyle = textFillStyle;
          ctx.fillText(ch, cursorX, wy);
          cursorX += chW;
        }
        ctx.textAlign = savedAlign;
        clearShadow();
        return;
      }

      if (style.animation === 'glitch') {
        clearShadow();
        const shift = Math.sin(elapsed * 42) * 3.5 * fontScale;
        ctx.fillStyle = 'rgba(0, 229, 209, 0.55)';
        ctx.fillText(line, shift, ly);
        ctx.fillStyle = 'rgba(255, 59, 127, 0.55)';
        ctx.fillText(line, -shift, ly);
      }

      if (style.strokeWidth > 0) {
        clearShadow();
        ctx.lineJoin = 'round';
        ctx.lineWidth = style.strokeWidth * fontScale * 2;
        ctx.strokeStyle = style.strokeColor || '#000000';
        ctx.strokeText(line, 0, ly);
      }

      applyShadow();
      if (style.animation === 'karaoke' && line.length > 0) {
        // Dim unreached text and highlight reached portion in crisp cyan/gold
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.fillText(line, 0, ly);
        clearShadow();
        const totalLineW = ctx.measureText(line).width;
        const startX = style.align === 'left' ? 0 : style.align === 'right' ? -totalLineW : -totalLineW / 2;
        ctx.save();
        ctx.beginPath();
        ctx.rect(startX - 4, ly - lineHeight * 0.6, (totalLineW + 8) * karaokeProgress, lineHeight * 1.2);
        ctx.clip();
        ctx.fillStyle = style.gradientEnabled ? textFillStyle : style.color || '#00E5D1';
        ctx.fillText(line, 0, ly);
        ctx.restore();
      } else {
        ctx.fillStyle = textFillStyle;
        ctx.fillText(line, 0, ly);
      }
      clearShadow();
    });
  }

  ctx.restore();

  if (revealFrac < 0.999) {
    const barX = boxX + (boxW + 8) * revealFrac - 2;
    ctx.fillStyle = '#3B82F6';
    ctx.fillRect(barX, boxY, 4 * fontScale, boxH);
  }

  if (isSelected && showGuides) {
    ctx.strokeStyle = '#00E5D1';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(boxX - 6, boxY - 6, boxW + 12, boxH + 12);
    ctx.setLineDash([]);

    ctx.fillStyle = '#00E5D1';
    ctx.beginPath();
    ctx.arc(boxX + boxW + 6, boxY + boxH + 6, 6, 0, Math.PI * 2);
    ctx.fill();

    // Anchor Point Pivot Target Marker
    ctx.strokeStyle = '#FACC15';
    ctx.fillStyle = '#0B0C0E';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(pivotX, pivotY, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(pivotX - 8, pivotY);
    ctx.lineTo(pivotX + 8, pivotY);
    ctx.moveTo(pivotX, pivotY - 8);
    ctx.lineTo(pivotX, pivotY + 8);
    ctx.stroke();
  }

  ctx.restore();
}

function drawEffectLayer(
  ctx: CanvasRenderingContext2D,
  clip: TimelineClip,
  w: number,
  h: number,
  t: number
) {
  const preset = clip.effectPreset || 'none';
  if (preset === 'none') return;
  const intensity = Math.max(0.2, Math.min(2, clip.effectIntensity ?? 1));

  ctx.save();
  if (preset === 'cinematic-bars') {
    const barH = Math.round(h * 0.11 * intensity);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, barH);
    ctx.fillRect(0, h - barH, w, barH);
  } else if (preset === 'film-grain') {
    ctx.fillStyle = `rgba(255,255,255,${Math.min(0.2, 0.055 * intensity)})`;
    const seed = Math.floor(t * 24);
    const count = Math.round(120 * intensity);
    for (let i = 0; i < count; i++) {
      const gx = (i * 193 + seed * 97) % w;
      const gy = (i * 271 + seed * 53) % h;
      ctx.fillRect(gx, gy, 2, 2);
    }
  } else if (preset === 'rgb-split') {
    ctx.globalCompositeOperation = 'screen';
    const shift = Math.sin(t * 14) * 7 * intensity;
    ctx.fillStyle = 'rgba(0, 229, 209, 0.1)';
    ctx.fillRect(shift, 0, w, h);
    ctx.fillStyle = 'rgba(255, 59, 127, 0.1)';
    ctx.fillRect(-shift, 0, w, h);
  } else if (preset === 'vignette-pulse') {
    const pulse = Math.min(0.9, (0.45 + 0.2 * Math.sin(t * 5)) * intensity);
    const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.2, w / 2, h / 2, Math.max(w, h) * 0.7);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(0,0,0,${pulse})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  } else if (preset === 'blur') {
    // Soft dreamy glow pass over underlying rendered canvas
    ctx.globalAlpha = Math.min(0.75, 0.45 * intensity);
    ctx.filter = `blur(${Math.round(8 * intensity)}px)`;
    ctx.drawImage(ctx.canvas, 0, 0, w, h);
    ctx.filter = 'none';
  } else if (preset === 'glitch') {
    const bandCount = 5;
    for (let b = 0; b < bandCount; b++) {
      const bandY = (((b * 173 + Math.floor(t * 18) * 59) % 100) / 100) * h;
      const bandH = 8 + ((b * 13) % 24);
      const shiftX = Math.sin(t * 42 + b * 2.1) * 18 * intensity;
      ctx.drawImage(ctx.canvas, 0, bandY, w, bandH, shiftX, bandY, w, bandH);
      ctx.fillStyle = b % 2 === 0 ? 'rgba(0,229,209,0.12)' : 'rgba(255,40,120,0.12)';
      ctx.fillRect(0, bandY, w, 2);
    }
  } else if (preset === 'shake') {
    const sx = Math.sin(t * 34) * 8 * intensity;
    const sy = Math.cos(t * 29) * 6 * intensity;
    ctx.drawImage(ctx.canvas, sx, sy, w, h);
  } else if (preset === 'light-leak') {
    ctx.globalCompositeOperation = 'screen';
    const lx = w * (0.2 + 0.35 * (0.5 + 0.5 * Math.sin(t * 1.1)));
    const ly = h * (0.25 + 0.25 * Math.cos(t * 0.8));
    const rad = Math.max(w, h) * (0.48 + 0.08 * Math.sin(t * 2));
    const g1 = ctx.createRadialGradient(lx, ly, 4, lx, ly, rad);
    g1.addColorStop(0, `rgba(251, 146, 60, ${Math.min(0.75, 0.42 * intensity)})`);
    g1.addColorStop(0.45, `rgba(244, 63, 94, ${Math.min(0.45, 0.22 * intensity)})`);
    g1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);
  } else if (preset === 'crt-scanlines') {
    ctx.fillStyle = `rgba(0, 0, 0, ${Math.min(0.42, 0.24 * intensity)})`;
    const step = Math.max(3, Math.round(h / 110));
    for (let y = 0; y < h; y += step * 2) {
      ctx.fillRect(0, y, w, step);
    }
    const barY = ((t * 140) % (h + 60)) - 60;
    const scanGrad = ctx.createLinearGradient(0, barY, 0, barY + 60);
    scanGrad.addColorStop(0, 'rgba(59, 130, 246, 0)');
    scanGrad.addColorStop(0.5, `rgba(96, 165, 250, ${Math.min(0.18, 0.09 * intensity)})`);
    scanGrad.addColorStop(1, 'rgba(59, 130, 246, 0)');
    ctx.fillStyle = scanGrad;
    ctx.fillRect(0, barY, w, 60);
  } else if (preset === 'sepia-archive') {
    ctx.fillStyle = `rgba(180, 130, 70, ${Math.min(0.42, 0.24 * intensity)})`;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = `rgba(255, 245, 220, ${Math.min(0.28, 0.14 * intensity)})`;
    ctx.lineWidth = 1;
    const seed = Math.floor(t * 12);
    for (let s = 0; s < 3; s++) {
      const sx = (((s * 317 + seed * 149) % 100) / 100) * w;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx + Math.sin(t + s) * 3, h);
      ctx.stroke();
    }
    const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(20, 12, 4, ${Math.min(0.68, 0.42 * intensity)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  } else if (preset === 'zoom-pulse') {
    const z = 1 + Math.abs(Math.sin(t * 4.2)) * 0.065 * intensity;
    const zw = w * z;
    const zh = h * z;
    ctx.drawImage(ctx.canvas, (w - zw) / 2, (h - zh) / 2, zw, zh);
  } else if (preset === 'prism-blur') {
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = Math.min(0.45, 0.28 * intensity);
    ctx.filter = `blur(${Math.round(10 * intensity)}px)`;
    ctx.drawImage(ctx.canvas, -6 * intensity, 0, w, h);
    ctx.drawImage(ctx.canvas, 6 * intensity, 0, w, h);
    ctx.filter = 'none';
  } else if (preset === 'duotone-cine') {
    ctx.globalCompositeOperation = 'color';
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, `rgba(30, 64, 175, ${Math.min(0.7, 0.48 * intensity)})`);
    g.addColorStop(1, `rgba(6, 182, 212, ${Math.min(0.6, 0.36 * intensity)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

function drawStickerOverlay(
  ctx: CanvasRenderingContext2D,
  clip: TimelineClip,
  sticker: StickerConfig,
  w: number,
  h: number,
  timelineTime: number
): void {
  const elapsed = Math.max(0, timelineTime - clip.startTime);
  const tr = evaluateClipTransformAtTime(clip, elapsed);
  const baseSide = Math.min(w, h) * 0.22;
  const { pivotX, pivotY } = computeAnchoredPivot(baseSide, baseSide, tr.anchorX ?? 0, tr.anchorY ?? 0);

  // Subtle pop-in bounce
  const popP = Math.min(1, elapsed / 0.25);
  const popScale = 0.8 + 0.2 * (1 - Math.pow(1 - popP, 3));

  ctx.save();
  ctx.translate(w / 2 + tr.x * w + pivotX, h / 2 + tr.y * h + pivotY);
  ctx.rotate((tr.rotation * Math.PI) / 180);
  ctx.scale(tr.scale * popScale * (tr.flipX ? -1 : 1), tr.scale * popScale);
  ctx.translate(-pivotX, -pivotY);
  ctx.globalAlpha = Math.max(0, Math.min(1, tr.opacity));

  const primary = sticker.primaryColor || '#19D3E0';
  const secondary = sticker.secondaryColor || '#F59E0B';
  const r = baseSide * 0.45;

  if (sticker.kind === 'arrow-right') {
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.moveTo(-r * 0.85, -r * 0.22);
    ctx.lineTo(r * 0.2, -r * 0.22);
    ctx.lineTo(r * 0.2, -r * 0.56);
    ctx.lineTo(r * 0.9, 0);
    ctx.lineTo(r * 0.2, r * 0.56);
    ctx.lineTo(r * 0.2, r * 0.22);
    ctx.lineTo(-r * 0.85, r * 0.22);
    ctx.closePath();
    ctx.fill();
  } else if (sticker.kind === 'arrow-curved') {
    ctx.strokeStyle = primary;
    ctx.lineWidth = Math.max(4, baseSide * 0.085);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.75, r * 0.45);
    ctx.quadraticCurveTo(-r * 0.15, -r * 0.65, r * 0.7, -r * 0.15);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(r * 0.35, -r * 0.42);
    ctx.lineTo(r * 0.75, -r * 0.14);
    ctx.lineTo(r * 0.42, r * 0.24);
    ctx.stroke();
  } else if (sticker.kind === 'heart') {
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.moveTo(0, r * 0.75);
    ctx.bezierCurveTo(-r * 1.1, r * 0.05, -r * 0.9, -r * 0.85, 0, -r * 0.25);
    ctx.bezierCurveTo(r * 0.9, -r * 0.85, r * 1.1, r * 0.05, 0, r * 0.75);
    ctx.fill();
  } else if (sticker.kind === 'sparkle' || sticker.kind === 'star-burst') {
    const spikes = sticker.kind === 'star-burst' ? 8 : 4;
    ctx.fillStyle = primary;
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const ang = (i * Math.PI) / spikes - Math.PI / 2;
      const rad = i % 2 === 0 ? r * 0.9 : r * 0.3;
      const px = Math.cos(ang) * rad;
      const py = Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  } else if (sticker.kind === 'flame') {
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.9);
    ctx.bezierCurveTo(r * 0.65, -r * 0.2, r * 0.8, r * 0.6, 0, r * 0.85);
    ctx.bezierCurveTo(-r * 0.8, r * 0.6, -r * 0.65, -r * 0.2, 0, -r * 0.9);
    ctx.fill();
    ctx.fillStyle = secondary;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.25);
    ctx.bezierCurveTo(r * 0.35, r * 0.1, r * 0.38, r * 0.55, 0, r * 0.72);
    ctx.bezierCurveTo(-r * 0.38, r * 0.55, -r * 0.35, r * 0.1, 0, -r * 0.25);
    ctx.fill();
  } else if (sticker.kind === 'check-circle') {
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0F0F11';
    ctx.lineWidth = Math.max(4, baseSide * 0.085);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.34, r * 0.02);
    ctx.lineTo(-r * 0.08, r * 0.28);
    ctx.lineTo(r * 0.38, -r * 0.26);
    ctx.stroke();
  } else if (sticker.kind === 'location-badge') {
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.arc(0, -r * 0.18, r * 0.52, Math.PI, 0);
    ctx.lineTo(0, r * 0.82);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#0F0F11';
    ctx.beginPath();
    ctx.arc(0, -r * 0.18, r * 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (sticker.kind === 'speech-callout') {
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.roundRect(-r * 0.9, -r * 0.55, r * 1.8, r * 0.95, r * 0.24);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-r * 0.25, r * 0.38);
    ctx.lineTo(-r * 0.52, r * 0.78);
    ctx.lineTo(r * 0.08, r * 0.38);
    ctx.closePath();
    ctx.fill();
  } else if (sticker.kind === 'thumbs-up') {
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.roundRect(-r * 0.78, -r * 0.1, r * 0.38, r * 0.76, r * 0.1);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(-r * 0.32, -r * 0.18, r * 0.95, r * 0.84, r * 0.22);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(-r * 0.22, -r * 0.78, r * 0.32, r * 0.68, r * 0.14);
    ctx.fill();
  } else if (sticker.kind === 'bolt') {
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.moveTo(r * 0.12, -r * 0.92);
    ctx.lineTo(-r * 0.58, r * 0.08);
    ctx.lineTo(-r * 0.04, r * 0.08);
    ctx.lineTo(-r * 0.2, r * 0.92);
    ctx.lineTo(r * 0.58, -r * 0.08);
    ctx.lineTo(r * 0.04, -r * 0.08);
    ctx.closePath();
    ctx.fill();
  } else if (sticker.kind === 'crown') {
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.moveTo(-r * 0.82, r * 0.52);
    ctx.lineTo(-r * 0.88, -r * 0.34);
    ctx.lineTo(-r * 0.36, r * 0.06);
    ctx.lineTo(0, -r * 0.62);
    ctx.lineTo(r * 0.36, r * 0.06);
    ctx.lineTo(r * 0.88, -r * 0.34);
    ctx.lineTo(r * 0.82, r * 0.52);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = secondary;
    ctx.fillRect(-r * 0.8, r * 0.58, r * 1.6, r * 0.16);
  } else if (sticker.kind === 'play-btn') {
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.roundRect(-r * 0.9, -r * 0.64, r * 1.8, r * 1.28, r * 0.34);
    ctx.fill();
    ctx.fillStyle = '#09090B';
    ctx.beginPath();
    ctx.moveTo(-r * 0.24, -r * 0.34);
    ctx.lineTo(-r * 0.24, r * 0.34);
    ctx.lineTo(r * 0.42, 0);
    ctx.closePath();
    ctx.fill();
  } else if (sticker.kind === 'warning-tri') {
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.84);
    ctx.lineTo(r * 0.88, r * 0.72);
    ctx.lineTo(-r * 0.88, r * 0.72);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#09090B';
    ctx.fillRect(-r * 0.08, -r * 0.28, r * 0.16, r * 0.52);
    ctx.beginPath();
    ctx.arc(0, r * 0.44, r * 0.09, 0, Math.PI * 2);
    ctx.fill();
  } else if (sticker.kind === 'quote-marks') {
    ctx.fillStyle = primary;
    ctx.font = `900 ${Math.round(baseSide * 1.08)}px "Playfair Display", Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('“ ”', 0, r * 0.14);
  } else if (sticker.kind === 'target-reticle') {
    ctx.strokeStyle = primary;
    ctx.lineWidth = Math.max(3, baseSide * 0.055);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
    ctx.stroke();
    const tick = r * 0.92;
    const inner = r * 0.48;
    ctx.beginPath();
    ctx.moveTo(-tick, 0);
    ctx.lineTo(-inner, 0);
    ctx.moveTo(inner, 0);
    ctx.lineTo(tick, 0);
    ctx.moveTo(0, -tick);
    ctx.lineTo(0, -inner);
    ctx.moveTo(0, inner);
    ctx.lineTo(0, tick);
    ctx.stroke();
  } else if (sticker.kind === 'rec-tag') {
    const bw = baseSide * 1.12;
    const bh = baseSide * 0.46;
    ctx.fillStyle = 'rgba(9, 9, 11, 0.88)';
    ctx.beginPath();
    ctx.roundRect(-bw / 2, -bh / 2, bw, bh, bh * 0.25);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = Math.max(1.5, bh * 0.05);
    ctx.stroke();
    const blink = Math.sin(elapsed * 5) > -0.3;
    ctx.fillStyle = blink ? '#EF4444' : 'rgba(239,68,68,0.25)';
    ctx.beginPath();
    ctx.arc(-bw * 0.26, 0, bh * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#F8FAFC';
    ctx.font = `700 ${Math.round(bh * 0.44)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('REC', bw * 0.12, 1);
  } else {
    // badge-new / subscribe / live-dot pill badge
    const bw = baseSide * 1.15;
    const bh = baseSide * 0.44;
    ctx.fillStyle = sticker.kind === 'live-dot' ? 'rgba(24,24,27,0.92)' : primary;
    ctx.beginPath();
    ctx.roundRect(-bw / 2, -bh / 2, bw, bh, bh * 0.3);
    ctx.fill();
    if (sticker.kind === 'live-dot') {
      ctx.strokeStyle = '#FF4D4F';
      ctx.lineWidth = Math.max(2, bh * 0.06);
      ctx.stroke();
      ctx.fillStyle = '#FF4D4F';
      ctx.beginPath();
      ctx.arc(-bw * 0.28, 0, bh * 0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F2F2F3';
      ctx.font = `700 ${Math.round(bh * 0.44)}px "Inter", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('LIVE', bw * 0.1, 0);
    } else {
      ctx.fillStyle = '#0F0F11';
      ctx.font = `800 ${Math.round(bh * 0.44)}px "Inter", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sticker.kind === 'subscribe' ? 'SUBSCRIBE' : 'NEW', 0, 1);
    }
  }

  ctx.restore();
}

export function renderProjectFrame(opts: RenderProjectOptions): void {
  const {
    ctx,
    width,
    height,
    backgroundColor,
    canvasBlur = 0,
    tracks,
    clips,
    mediaMap,
    elementCache,
    time,
    selectedClipId,
    showSelectionGuides = true,
    previewSnap = false,
  } = opts;

  ctx.save();
  ctx.fillStyle = backgroundColor || '#09090B';
  ctx.fillRect(0, 0, width, height);

  const active = getActiveClipsAtTime(clips, tracks, time);

  // Blurred backdrop fill when canvasBlur > 0 and an active main/overlay media exists
  if (canvasBlur > 0.5) {
    const bgVisual = active.find((c) => (c.trackType === 'main' || c.trackType === 'overlay') && c.mediaId);
    const bgAsset = bgVisual?.mediaId ? mediaMap.get(bgVisual.mediaId) : undefined;
    if (bgVisual && bgAsset) {
      ctx.save();
      ctx.filter = `blur(${Math.min(40, canvasBlur).toFixed(1)}px) brightness(0.75)`;
      const pad = Math.ceil(canvasBlur * 1.5);
      if (bgAsset.source === 'procedural' && bgAsset.sceneId) {
        drawProceduralScene(ctx, bgAsset.sceneId, bgAsset.palette, width + pad * 2, height + pad * 2, getSourceTimeForClip(bgVisual, time));
      } else if (bgAsset.mediaType === 'video') {
        const bvid = elementCache.videos.get(bgAsset.id);
        const fallback = elementCache.lastFrames?.get(bgAsset.id);
        const bsrc = bvid && bvid.readyState >= 2 ? bvid : fallback;
        if (bsrc) {
          ctx.drawImage(bsrc, -pad, -pad, width + pad * 2, height + pad * 2);
        }
      } else if (bgAsset.mediaType === 'image') {
        const bimg = elementCache.images.get(bgAsset.id);
        if (bimg && bimg.complete && bimg.naturalWidth > 0) {
          ctx.drawImage(bimg, -pad, -pad, width + pad * 2, height + pad * 2);
        }
      }
      ctx.filter = 'none';
      ctx.restore();
    }
  }

  // If an active visual clip is inside a cross-dissolve transition, render the outgoing clip underneath
  for (const clip of active) {
    if (
      (clip.trackType === 'main' || clip.trackType === 'overlay') &&
      clip.transitionIn === 'cross-dissolve'
    ) {
      const localT = time - clip.startTime;
      const trDur = Math.max(0.1, clip.transitionDuration || 0.4);
      if (localT >= 0 && localT < trDur) {
        const outgoing = clips
          .filter((c) => c.trackId === clip.trackId && c.id !== clip.id && c.startTime < clip.startTime)
          .sort((a, b) => b.startTime - a.startTime)[0];
        if (outgoing) {
          const outAsset = outgoing.mediaId ? mediaMap.get(outgoing.mediaId) : undefined;
          const outSourceT = getSourceTimeForClip(outgoing, outgoing.startTime + outgoing.duration);
          const outAlpha = 1 - localT / trDur;
          if (outAsset?.source === 'procedural' && outAsset.sceneId) {
            drawVisualFit(ctx, null, width, height, width, height, outgoing, outAsset, outSourceT, outgoing.duration, outAlpha);
          } else if (outAsset?.mediaType === 'video') {
            const ovid = elementCache.videos.get(outAsset.id);
            const fallback = elementCache.lastFrames?.get(outAsset.id);
            const src = ovid && ovid.readyState >= 2 ? ovid : fallback;
            if (src) {
              const sw = src instanceof HTMLVideoElement ? src.videoWidth || width : src.width;
              const sh = src instanceof HTMLVideoElement ? src.videoHeight || height : src.height;
              drawVisualFit(ctx, src, sw, sh, width, height, outgoing, outAsset, outSourceT, outgoing.duration, outAlpha);
            }
          }
        }
      }
    }
  }

  for (const clip of active) {
    if (clip.trackType === 'audio') continue;

    if (clip.trackType === 'text') {
      if (clip.docCard) {
        drawDocCardOverlay(ctx, clip, clip.docCard, width, height, time, clip.id === selectedClipId, showSelectionGuides, previewSnap);
      } else {
        drawTextOverlay(ctx, clip, width, height, time, clip.id === selectedClipId, showSelectionGuides, previewSnap);
      }
      continue;
    }

    if (clip.sticker) {
      drawStickerOverlay(ctx, clip, clip.sticker, width, height, time);
      continue;
    }

    if (clip.docMap) {
      drawDocMapOverlay(ctx, clip, clip.docMap, width, height, time, clip.id === selectedClipId, showSelectionGuides);
      continue;
    }

    if (clip.docTimelineBar) {
      drawDocTimelineBarOverlay(ctx, clip, clip.docTimelineBar, width, height, time, clip.id === selectedClipId, showSelectionGuides);
      continue;
    }

    if (clip.docChart) {
      drawDocChartOverlay(ctx, clip, clip.docChart, width, height, time, clip.id === selectedClipId, showSelectionGuides, previewSnap);
      continue;
    }

    if (clip.docNewspaper) {
      drawDocNewspaperOverlay(ctx, clip, clip.docNewspaper, width, height, time, clip.id === selectedClipId, showSelectionGuides, previewSnap);
      continue;
    }

    if (clip.docSplitCompare) {
      const mainFallback = active.find((c) => c.id !== clip.id && c.trackType === 'main' && c.mediaId);
      drawDocSplitCompareOverlay(
        ctx,
        clip,
        clip.docSplitCompare,
        width,
        height,
        time,
        mediaMap,
        elementCache,
        mainFallback,
        clip.id === selectedClipId,
        showSelectionGuides,
        previewSnap
      );
      continue;
    }

    if (clip.trackType === 'effect') {
      drawEffectLayer(ctx, clip, width, height, time);
      continue;
    }

    // Main or Overlay visual clip
    const asset = clip.mediaId ? mediaMap.get(clip.mediaId) : undefined;
    const sourceTime = getSourceTimeForClip(clip, time);
    const clipLocalTime = time - clip.startTime;

    if (asset?.source === 'procedural' && asset.sceneId) {
      drawVisualFit(ctx, null, width, height, width, height, clip, asset, sourceTime, clipLocalTime);
      continue;
    }

    if (asset?.mediaType === 'video') {
      const vid = elementCache.videos.get(asset.id);
      if (vid && vid.readyState >= 2) {
        if (elementCache.lastFrames && !vid.seeking) {
          let frameBuf = elementCache.lastFrames.get(asset.id);
          if (!frameBuf && typeof document !== 'undefined') {
            frameBuf = document.createElement('canvas');
            const srcW = vid.videoWidth || asset.width || 480;
            const srcH = vid.videoHeight || asset.height || 270;
            frameBuf.width = Math.min(480, srcW);
            frameBuf.height = Math.max(270, Math.round((frameBuf.width * srcH) / Math.max(1, srcW)));
            elementCache.lastFrames.set(asset.id, frameBuf);
          }
          if (frameBuf) {
            frameBuf.getContext('2d')?.drawImage(vid, 0, 0, frameBuf.width, frameBuf.height);
          }
        }
        drawVisualFit(
          ctx,
          vid,
          vid.videoWidth || asset.width || width,
          vid.videoHeight || asset.height || height,
          width,
          height,
          clip,
          asset,
          sourceTime,
          clipLocalTime
        );
      } else {
        const fallbackCanvas = elementCache.lastFrames?.get(asset.id);
        if (fallbackCanvas) {
          drawVisualFit(
            ctx,
            fallbackCanvas,
            fallbackCanvas.width,
            fallbackCanvas.height,
            width,
            height,
            clip,
            asset,
            sourceTime,
            clipLocalTime
          );
        }
      }
    } else if (asset?.mediaType === 'image') {
      const img = elementCache.images.get(asset.id);
      if (img && img.complete && img.naturalWidth > 0) {
        drawVisualFit(
          ctx,
          img,
          img.naturalWidth || asset.width || width,
          img.naturalHeight || asset.height || height,
          width,
          height,
          clip,
          asset,
          clipLocalTime,
          clipLocalTime
        );
      }
    }
  }

  ctx.restore();
}
