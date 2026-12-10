import type {
  ClipAdjustments,
  FilterPresetId,
  MediaAsset,
  TimelineClip,
  TimelineTrack,
} from '../types/editor';
import { computeAnchoredPivot } from './canvasGuides';
import { applyAdvancedGradingToPixels, hasAdvancedColorGrading } from './colorGrading';
import { applyEasing, evaluateClipTransformAtTime } from './keyframes';
import { getActiveClipsAtTime, getSourceTimeForClip } from '../utils/timeline';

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
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  mediaMap: Map<string, MediaAsset>;
  elementCache: MediaElementCache;
  time: number;
  selectedClipId?: string | null;
  showSelectionGuides?: boolean;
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
  // Cover-fit base scale inside project canvas
  const scaleCover = Math.max(canvasW / Math.max(1, srcW), canvasH / Math.max(1, srcH));
  const drawW = srcW * scaleCover;
  const drawH = srcH * scaleCover;

  // Evaluate keyframed transform smoothly at clip-local time
  const tr = evaluateClipTransformAtTime(clip, Math.max(0, clipLocalTime));
  const { pivotX, pivotY } = computeAnchoredPivot(
    canvasW,
    canvasH,
    tr.anchorX ?? 0,
    tr.anchorY ?? 0
  );

  ctx.save();
  ctx.translate(canvasW / 2 + tr.x * canvasW + pivotX, canvasH / 2 + tr.y * canvasH + pivotY);
  ctx.rotate((tr.rotation * Math.PI) / 180);
  ctx.scale(tr.scale * (tr.flipX ? -1 : 1), tr.scale);
  ctx.translate(-pivotX, -pivotY);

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
    } else if (clip.transitionIn === 'slide-left') {
      ctx.translate((1 - p) * canvasW * 0.65, 0);
      trAlpha = Math.min(1, p * 1.4);
    } else if (clip.transitionIn === 'zoom-in') {
      const z = 1.28 - 0.28 * p;
      ctx.scale(z, z);
      trAlpha = Math.min(1, p * 1.3);
    } else if (clip.transitionIn === 'zoom-out') {
      const z = 0.72 + 0.28 * p;
      ctx.scale(z, z);
      trAlpha = Math.min(1, p * 1.3);
    } else if (clip.transitionIn === 'blur') {
      trBlurPx = (1 - p) * 18;
      trAlpha = Math.min(1, 0.25 + p * 0.75);
    } else if (clip.transitionIn === 'glitch') {
      const decay = 1 - p;
      glitchShift = Math.sin(localT * 95) * decay * 28;
      ctx.translate(glitchShift, Math.cos(localT * 60) * decay * 6);
      trAlpha = Math.min(1, 0.4 + p * 0.6);
    } else if (clip.transitionIn === 'shake') {
      const decay = 1 - p;
      const dx = Math.sin(localT * 52) * decay * canvasW * 0.045;
      const dy = Math.cos(localT * 43) * decay * canvasH * 0.035;
      const rot = Math.sin(localT * 38) * decay * 0.06;
      ctx.translate(dx, dy);
      ctx.rotate(rot);
    } else if (clip.transitionIn === 'custom' && clip.customTransition) {
      const cfg = clip.customTransition;
      ctx.translate((1 - p) * cfg.directionX * canvasW * 0.6, (1 - p) * cfg.directionY * canvasH * 0.6);
      ctx.rotate(((1 - p) * cfg.rotateDeg * Math.PI) / 180);
      const z = cfg.scaleFrom + (1 - cfg.scaleFrom) * p;
      ctx.scale(z, z);
      trBlurPx = (1 - p) * cfg.blurPx;
      trAlpha = Math.min(1, 0.2 + p * 0.8);
    } else if (clip.transitionIn === 'flash') {
      trAlpha = 1;
    }
  }

  ctx.globalAlpha = Math.max(0, Math.min(1, tr.opacity * trAlpha));
  const baseFilter = buildCanvasFilterString(clip.filter, clip.adjustments);
  const fullFilter = trBlurPx > 0.4
    ? `${baseFilter === 'none' ? '' : `${baseFilter} `}blur(${trBlurPx.toFixed(1)}px)`
    : baseFilter;

  const useAdvancedGrading = hasAdvancedColorGrading(clip.adjustments);

  if (useAdvancedGrading) {
    // Render base visual into pooled scratch buffer at grading resolution, apply LUT/Curves/Wheels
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
      applyAdvancedGradingToPixels(imgData.data, clip.adjustments);
      sCtx.putImageData(imgData, 0, 0);

      ctx.drawImage(scratch, -canvasW / 2, -canvasH / 2, canvasW, canvasH);
    }
  } else {
    ctx.filter = fullFilter;
    if (asset?.source === 'procedural' && asset.sceneId) {
      ctx.save();
      ctx.translate(-canvasW / 2, -canvasH / 2);
      drawProceduralScene(ctx, asset.sceneId, asset.palette, canvasW, canvasH, sourceTime);
      ctx.restore();
    } else if (source) {
      ctx.drawImage(source, -drawW / 2, -drawH / 2, drawW, drawH);
    }
    ctx.filter = 'none';
  }

  // Glitch transition chromatic slices
  if (clip.transitionIn === 'glitch' && localT < trDur && Math.abs(glitchShift) > 2) {
    ctx.fillStyle = 'rgba(0, 229, 209, 0.14)';
    ctx.fillRect(-canvasW / 2 + glitchShift, -canvasH * 0.25, canvasW, canvasH * 0.12);
    ctx.fillStyle = 'rgba(255, 45, 115, 0.14)';
    ctx.fillRect(-canvasW / 2 - glitchShift, canvasH * 0.08, canvasW, canvasH * 0.1);
  }

  // Temperature overlay
  if (clip.adjustments.temperature !== 0) {
    const tempRatio = Math.min(0.35, Math.abs(clip.adjustments.temperature) / 280);
    ctx.fillStyle =
      clip.adjustments.temperature > 0
        ? `rgba(255, 165, 60, ${tempRatio})`
        : `rgba(70, 155, 255, ${tempRatio})`;
    ctx.fillRect(-canvasW / 2, -canvasH / 2, canvasW, canvasH);
  }

  // Tint overlay (Green ↔ Magenta)
  if (clip.adjustments.tint && clip.adjustments.tint !== 0) {
    const tintRatio = Math.min(0.32, Math.abs(clip.adjustments.tint) / 300);
    ctx.fillStyle =
      clip.adjustments.tint > 0
        ? `rgba(235, 72, 195, ${tintRatio})`
        : `rgba(60, 215, 120, ${tintRatio})`;
    ctx.fillRect(-canvasW / 2, -canvasH / 2, canvasW, canvasH);
  }

  // Vignette overlay
  if (clip.adjustments.vignette > 0) {
    const strength = Math.min(0.85, clip.adjustments.vignette / 100);
    const vig = ctx.createRadialGradient(
      0,
      0,
      Math.min(canvasW, canvasH) * 0.25,
      0,
      0,
      Math.max(canvasW, canvasH) * 0.72
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(0,0,0,${strength})`);
    ctx.fillStyle = vig;
    ctx.fillRect(-canvasW / 2, -canvasH / 2, canvasW, canvasH);
  }

  // Flash transition burst
  if (clip.transitionIn === 'flash' && localT < trDur) {
    const flashAlpha = Math.max(0, 1 - localT / trDur) * 0.85;
    ctx.fillStyle = `rgba(255,255,255,${flashAlpha})`;
    ctx.fillRect(-canvasW / 2, -canvasH / 2, canvasW, canvasH);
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
  showGuides: boolean
) {
  const style = clip.textStyle;
  if (!style) return;

  const elapsed = Math.max(0, timelineTime - clip.startTime);
  const animDur = 0.48;
  let animScale = 1;
  let animAlpha = 1;
  let animOffsetX = 0;
  let animOffsetY = 0;
  let visibleText = style.text || 'Tap to edit text';

  const skipZeroIntroInPreview = showGuides && elapsed <= 0.001;
  if (!skipZeroIntroInPreview) {
    if (style.animation === 'fade' && elapsed < animDur) {
      animAlpha = elapsed / animDur;
    } else if (style.animation === 'pop' && elapsed < animDur) {
      const p = elapsed / animDur;
      animScale = 0.65 + 0.35 * Math.sin(p * Math.PI * 0.65) * 1.08;
      animAlpha = Math.min(1, p * 2);
    } else if (style.animation === 'slide-up' && elapsed < animDur) {
      const p = 1 - Math.pow(1 - elapsed / animDur, 3);
      animOffsetY = (1 - p) * 42;
      animAlpha = p;
    } else if (style.animation === 'zoom-in' && elapsed < animDur) {
      const p = 1 - Math.pow(1 - elapsed / animDur, 3);
      animScale = 1.45 - 0.45 * p;
      animAlpha = Math.min(1, p * 1.4);
    } else if (style.animation === 'bounce' && elapsed < animDur * 1.35) {
      const p = Math.min(1, elapsed / (animDur * 1.35));
      const c4 = (2 * Math.PI) / 3;
      const bounce = p === 1 ? 1 : Math.pow(2, -8 * p) * Math.sin((p * 10 - 0.75) * c4) + 1;
      animScale = elapsed <= 0.01 ? 1 : Math.max(0.75, bounce);
      animAlpha = Math.min(1, 0.25 + p * 2.5);
    } else if (style.animation === 'glitch') {
      const burst = Math.sin(elapsed * 22) > 0.72 || elapsed < 0.25;
      if (burst) {
        animOffsetX = Math.sin(elapsed * 120) * 6;
        animOffsetY = Math.cos(elapsed * 95) * 2;
      }
    } else if (style.animation === 'typewriter') {
      const charWindow = Math.min(1, elapsed / Math.min(clip.duration * 0.7, 1.5));
      const count = Math.max(1, Math.floor(visibleText.length * charWindow));
      visibleText = visibleText.slice(0, count);
    }
  }

  const tr = evaluateClipTransformAtTime(clip, elapsed);
  const fontScale = Math.min(w, h) / 720;
  const pxSize = Math.max(16, Math.round(style.fontSize * fontScale));

  ctx.save();
  ctx.font = `700 ${pxSize}px "${style.fontFamily}", "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = style.align;
  ctx.textBaseline = 'middle';

  const lines = visibleText.split('\n');
  const lineHeight = pxSize * 1.24;
  const totalH = lines.length * lineHeight;

  let maxLineW = 40;
  for (const line of lines) {
    const m = ctx.measureText(line || ' ');
    if (m.width > maxLineW) maxLineW = m.width;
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
    if (style.shadowEnabled) {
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
      ? Math.max(0, Math.min(1, elapsed / Math.max(0.5, clip.duration * 0.85)))
      : 0;

  lines.forEach((line, idx) => {
    const ly = -totalH / 2 + lineHeight * (idx + 0.5);

    if (style.animation === 'wave' && line.length > 0) {
      // Draw per-character subtle vertical wave
      const totalLineW = ctx.measureText(line).width;
      let cursorX = style.align === 'left' ? 0 : style.align === 'right' ? -totalLineW : -totalLineW / 2;
      const savedAlign = ctx.textAlign;
      ctx.textAlign = 'left';
      for (let cIdx = 0; cIdx < line.length; cIdx++) {
        const ch = line[cIdx];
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
  }
  ctx.restore();
}

export function renderProjectFrame(opts: RenderProjectOptions): void {
  const {
    ctx,
    width,
    height,
    backgroundColor,
    tracks,
    clips,
    mediaMap,
    elementCache,
    time,
    selectedClipId,
    showSelectionGuides = true,
  } = opts;

  ctx.save();
  ctx.fillStyle = backgroundColor || '#050608';
  ctx.fillRect(0, 0, width, height);

  const active = getActiveClipsAtTime(clips, tracks, time);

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
      drawTextOverlay(ctx, clip, width, height, time, clip.id === selectedClipId, showSelectionGuides);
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
