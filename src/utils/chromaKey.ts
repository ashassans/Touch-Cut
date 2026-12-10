import type { ChromaKeyConfig } from '../types/editor';

export function createDefaultChromaKey(): ChromaKeyConfig {
  return {
    enabled: false,
    color: '#00FF00',
    similarity: 38,
    smoothness: 16,
    spillSuppression: 45,
  };
}

export function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if ([r, g, b].every(Number.isFinite)) return [r, g, b];
  } else if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if ([r, g, b].every(Number.isFinite)) return [r, g, b];
  }
  return [0, 255, 0];
}

function rgbToCbCr(r: number, g: number, b: number): [number, number] {
  // BT.601 chroma channels (lighting-invariant hue/saturation separation)
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return [cb, cr];
}

/**
 * Applies fast YCbCr chroma keying + spill suppression in-place on RGBA pixel data.
 */
export function applyChromaKeyToPixels(
  data: Uint8ClampedArray,
  config: ChromaKeyConfig
): void {
  if (!config.enabled) return;

  const [kr, kg, kb] = parseHexRgb(config.color);
  const [keyCb, keyCr] = rgbToCbCr(kr, kg, kb);

  // Similarity maps 0..100 -> distance threshold ~ 4..105 in CbCr space
  const sim = Math.max(0, Math.min(100, config.similarity));
  const smooth = Math.max(1, Math.min(100, config.smoothness));
  const spill = Math.max(0, Math.min(1, config.spillSuppression / 100));

  const tolA = 4 + sim * 1.05;
  const tolB = tolA + 2 + smooth * 0.85;
  const invBand = 1 / Math.max(1e-4, tolB - tolA);

  const isGreenKey = kg >= kr && kg >= kb;
  const isBlueKey = kb > kr && kb > kg;

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a === 0) continue;

    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
    const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
    const dCb = cb - keyCb;
    const dCr = cr - keyCr;
    const dist = Math.sqrt(dCb * dCb + dCr * dCr);

    if (dist < tolA) {
      data[i + 3] = 0;
    } else if (dist < tolB) {
      const mask = (dist - tolA) * invBand;
      const smoothMask = mask * mask * (3 - 2 * mask);
      data[i + 3] = Math.round(a * smoothMask);
    }

    // Spill suppression on semi-transparent edges and desaturated foreground bounce
    const spillLimit = Math.max(tolB * 1.65, tolA + 75);
    if (spill > 0 && dist < spillLimit && data[i + 3] > 0) {
      if (isGreenKey) {
        const avgOther = (r + b) * 0.5;
        if (g > avgOther) {
          data[i + 1] = Math.round(g - (g - avgOther) * spill);
        }
      } else if (isBlueKey) {
        const avgOther = (r + g) * 0.5;
        if (b > avgOther) {
          data[i + 2] = Math.round(b - (b - avgOther) * spill);
        }
      }
    }
  }
}
