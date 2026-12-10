import type {
  ClipAdjustments,
  ColorWheelValues,
  CurvePoints,
  LutData,
  RgbCurves,
} from '../types/editor';

export function createDefaultCurvePoints(): CurvePoints {
  return { shadows: 0, midtones: 0, highlights: 0 };
}

export function createDefaultRgbCurves(): RgbCurves {
  return {
    master: createDefaultCurvePoints(),
    r: createDefaultCurvePoints(),
    g: createDefaultCurvePoints(),
    b: createDefaultCurvePoints(),
  };
}

export function createDefaultColorWheels(): ColorWheelValues {
  return {
    shadows: { r: 0, g: 0, b: 0 },
    midtones: { r: 0, g: 0, b: 0 },
    highlights: { r: 0, g: 0, b: 0 },
  };
}

export function hasAdvancedColorGrading(adj: ClipAdjustments): boolean {
  if (adj.lut && adj.lut.size > 0 && adj.lut.table.length > 0) return true;
  if (adj.curves) {
    const channels = [adj.curves.master, adj.curves.r, adj.curves.g, adj.curves.b];
    if (channels.some((c) => c.shadows !== 0 || c.midtones !== 0 || c.highlights !== 0)) {
      return true;
    }
  }
  if (adj.colorWheels) {
    const tones = [
      adj.colorWheels.shadows,
      adj.colorWheels.midtones,
      adj.colorWheels.highlights,
    ];
    if (tones.some((t) => Math.abs(t.r) > 0.01 || Math.abs(t.g) > 0.01 || Math.abs(t.b) > 0.01)) {
      return true;
    }
  }
  return false;
}

/**
 * Builds a 256-entry 0..255 lookup table combining master & channel curves
 * plus shadow/midtone/highlight color wheel lifts.
 */
export function buildChannelLut256(
  masterCurve: CurvePoints,
  channelCurve: CurvePoints,
  shadowLift: number,
  midtoneGamma: number,
  highlightGain: number
): Uint8Array {
  const lut = new Uint8Array(256);

  for (let i = 0; i < 256; i++) {
    const x = i / 255;

    // Smooth quadratic weights for shadow (0.25), mid (0.5), highlight (0.75)
    const wShadow = Math.pow(1 - x, 2);
    const wMid = 2 * x * (1 - x);
    const wHigh = x * x;

    const masterOffset =
      (masterCurve.shadows * wShadow +
        masterCurve.midtones * wMid * 1.4 +
        masterCurve.highlights * wHigh) /
      100;
    const chOffset =
      (channelCurve.shadows * wShadow +
        channelCurve.midtones * wMid * 1.4 +
        channelCurve.highlights * wHigh) /
      100;

    let y = x + masterOffset + chOffset;

    // Apply shadow lift, midtone push, highlight gain
    y += shadowLift * 0.28 * wShadow;
    y += midtoneGamma * 0.34 * wMid;
    y += highlightGain * 0.32 * wHigh;

    lut[i] = Math.max(0, Math.min(255, Math.round(y * 255)));
  }

  return lut;
}

function sampleLut3D(lut: LutData, r01: number, g01: number, b01: number): [number, number, number] {
  const n = lut.size;
  const maxIdx = n - 1;
  const fr = Math.max(0, Math.min(maxIdx, r01 * maxIdx));
  const fg = Math.max(0, Math.min(maxIdx, g01 * maxIdx));
  const fb = Math.max(0, Math.min(maxIdx, b01 * maxIdx));

  const r0 = Math.floor(fr);
  const g0 = Math.floor(fg);
  const b0 = Math.floor(fb);
  const r1 = Math.min(maxIdx, r0 + 1);
  const g1 = Math.min(maxIdx, g0 + 1);
  const b1 = Math.min(maxIdx, b0 + 1);

  const dr = fr - r0;
  const dg = fg - g0;
  const db = fb - b0;

  // .cube standard layout: red varies fastest, then green, then blue
  const idx = (ri: number, gi: number, bi: number) => (bi * n * n + gi * n + ri) * 3;
  const tbl = lut.table;

  const out: [number, number, number] = [0, 0, 0];
  for (let ch = 0; ch < 3; ch++) {
    const c000 = tbl[idx(r0, g0, b0) + ch] ?? r01;
    const c100 = tbl[idx(r1, g0, b0) + ch] ?? r01;
    const c010 = tbl[idx(r0, g1, b0) + ch] ?? r01;
    const c110 = tbl[idx(r1, g1, b0) + ch] ?? r01;
    const c001 = tbl[idx(r0, g0, b1) + ch] ?? r01;
    const c101 = tbl[idx(r1, g0, b1) + ch] ?? r01;
    const c011 = tbl[idx(r0, g1, b1) + ch] ?? r01;
    const c111 = tbl[idx(r1, g1, b1) + ch] ?? r01;

    const c00 = c000 * (1 - dr) + c100 * dr;
    const c10 = c010 * (1 - dr) + c110 * dr;
    const c01 = c001 * (1 - dr) + c101 * dr;
    const c11 = c011 * (1 - dr) + c111 * dr;

    const c0 = c00 * (1 - dg) + c10 * dg;
    const c1 = c01 * (1 - dg) + c11 * dg;

    out[ch] = Math.max(0, Math.min(1, c0 * (1 - db) + c1 * db));
  }
  return out;
}

export function applyAdvancedGradingToPixels(
  data: Uint8ClampedArray,
  adj: ClipAdjustments
): void {
  const curves = adj.curves || createDefaultRgbCurves();
  const wheels = adj.colorWheels || createDefaultColorWheels();

  const lutR = buildChannelLut256(
    curves.master,
    curves.r,
    wheels.shadows.r,
    wheels.midtones.r,
    wheels.highlights.r
  );
  const lutG = buildChannelLut256(
    curves.master,
    curves.g,
    wheels.shadows.g,
    wheels.midtones.g,
    wheels.highlights.g
  );
  const lutB = buildChannelLut256(
    curves.master,
    curves.b,
    wheels.shadows.b,
    wheels.midtones.b,
    wheels.highlights.b
  );

  const has3dLut = Boolean(adj.lut && adj.lut.size >= 2 && adj.lut.table.length >= adj.lut.size ** 3 * 3);

  for (let i = 0; i < data.length; i += 4) {
    let r = lutR[data[i]];
    let g = lutG[data[i + 1]];
    let b = lutB[data[i + 2]];

    if (has3dLut && adj.lut) {
      const [lr, lg, lb] = sampleLut3D(adj.lut, r / 255, g / 255, b / 255);
      r = Math.round(lr * 255);
      g = Math.round(lg * 255);
      b = Math.round(lb * 255);
    }

    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
  }
}

/**
 * Parses standard .cube 3D LUT text files imported by the user.
 */
export function parseCubeLut(cubeText: string, fallbackName = 'Custom LUT'): LutData {
  const lines = cubeText.split(/\r?\n/);
  let title = fallbackName;
  let size = 0;
  let is1D = false;
  const values: number[] = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;

    if (line.startsWith('TITLE')) {
      const match = line.match(/TITLE\s+"?([^"]+)"?/i);
      if (match?.[1]) title = match[1].trim();
      continue;
    }
    if (line.startsWith('LUT_3D_SIZE')) {
      size = Number(line.split(/\s+/)[1]) || 0;
      continue;
    }
    if (line.startsWith('LUT_1D_SIZE')) {
      size = Number(line.split(/\s+/)[1]) || 0;
      is1D = true;
      continue;
    }
    if (
      line.startsWith('DOMAIN_MIN') ||
      line.startsWith('DOMAIN_MAX') ||
      line.startsWith('LUT_3D_INPUT_RANGE')
    ) {
      continue;
    }

    const parts = line.split(/\s+/).map(Number);
    if (parts.length >= 3 && parts.slice(0, 3).every((n) => Number.isFinite(n))) {
      values.push(
        Math.max(0, Math.min(1, parts[0])),
        Math.max(0, Math.min(1, parts[1])),
        Math.max(0, Math.min(1, parts[2]))
      );
    }
  }

  if (is1D && size >= 2 && values.length >= size * 3) {
    // Expand 1D LUT cleanly to 3D cube of size min(8, size)
    const outSize = 8;
    const table: number[] = [];
    for (let b = 0; b < outSize; b++) {
      for (let g = 0; g < outSize; g++) {
        for (let r = 0; r < outSize; r++) {
          const ri = Math.round((r / (outSize - 1)) * (size - 1));
          const gi = Math.round((g / (outSize - 1)) * (size - 1));
          const bi = Math.round((b / (outSize - 1)) * (size - 1));
          table.push(values[ri * 3], values[gi * 3 + 1], values[bi * 3 + 2]);
        }
      }
    }
    return { name: title, size: outSize, table };
  }

  if (size < 2) {
    // Infer cube size if header omitted
    const triplets = values.length / 3;
    const inferred = Math.round(Math.cbrt(triplets));
    if (inferred >= 2 && inferred ** 3 === triplets) {
      size = inferred;
    }
  }

  if (size < 2 || values.length < size ** 3 * 3) {
    throw new Error('Invalid .cube LUT file format');
  }

  return {
    name: title,
    size,
    table: values.slice(0, size ** 3 * 3),
  };
}

/**
 * Generates compact 4x4x4 built-in cinematic 3D LUT presets matching .cube behavior.
 */
function generatePreset3DLut(
  name: string,
  mapper: (r: number, g: number, b: number) => [number, number, number]
): LutData {
  const size = 4;
  const table: number[] = [];
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const [or, og, ob] = mapper(r / (size - 1), g / (size - 1), b / (size - 1));
        table.push(
          Math.max(0, Math.min(1, Number(or.toFixed(4)))),
          Math.max(0, Math.min(1, Number(og.toFixed(4)))),
          Math.max(0, Math.min(1, Number(ob.toFixed(4))))
        );
      }
    }
  }
  return { name, size, table };
}

export const BUILTIN_LUTS: LutData[] = [
  generatePreset3DLut('Teal & Orange', (r, g, b) => {
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const warm = Math.max(0, lum - 0.35);
    const cool = Math.max(0, 0.55 - lum);
    return [r + warm * 0.24 - cool * 0.1, g + warm * 0.05 + cool * 0.05, b - warm * 0.18 + cool * 0.24];
  }),
  generatePreset3DLut('Kodak 2383', (r, g, b) => [
    Math.pow(r, 0.94) * 1.04,
    Math.pow(g, 0.98),
    Math.pow(b, 1.06) * 0.95,
  ]),
  generatePreset3DLut('Bleach Bypass', (r, g, b) => {
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const c = (x: number) => Math.max(0, Math.min(1, (x - 0.5) * 1.28 + 0.5));
    return [c(r * 0.55 + lum * 0.45), c(g * 0.55 + lum * 0.45), c(b * 0.55 + lum * 0.45)];
  }),
];
