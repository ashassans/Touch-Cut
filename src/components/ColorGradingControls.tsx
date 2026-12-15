import React, { useRef, useState } from 'react';
import { RotateCcw, Upload, X } from 'lucide-react';
import type {
  ClipAdjustments,
  ColorWheelTone,
  ColorWheelValues,
  CurvePoints,
  RgbCurves,
} from '../types/editor';
import {
  BUILTIN_LUTS,
  createDefaultColorWheels,
  createDefaultCurvePoints,
  createDefaultRgbCurves,
  parseCubeLut,
} from '../utils/colorGrading';

interface ColorGradingControlsProps {
  adjustments: ClipAdjustments;
  onChangeAdjustments: (next: ClipAdjustments) => void;
}

type CurveChannelKey = keyof RgbCurves;
type WheelToneKey = keyof ColorWheelValues;

const CURVE_CHANNEL_META: Array<{ id: CurveChannelKey; label: string; stroke: string }> = [
  { id: 'master', label: 'RGB', stroke: '#E2E8F0' },
  { id: 'r', label: 'Red', stroke: '#FB7185' },
  { id: 'g', label: 'Green', stroke: '#34D399' },
  { id: 'b', label: 'Blue', stroke: '#38BDF8' },
];

const WHEEL_META: Array<{ id: WheelToneKey; label: string }> = [
  { id: 'shadows', label: 'Shadows' },
  { id: 'midtones', label: 'Midtones' },
  { id: 'highlights', label: 'Highlights' },
];

function toneToXy(tone: ColorWheelTone): { x: number; y: number } {
  // Map R (angle 0), G (120deg), B (240deg) onto unit circle
  const angleR = -Math.PI / 2;
  const angleG = angleR + (2 * Math.PI) / 3;
  const angleB = angleR + (4 * Math.PI) / 3;
  const x =
    (tone.r * Math.cos(angleR) + tone.g * Math.cos(angleG) + tone.b * Math.cos(angleB)) * 0.72;
  const y =
    (tone.r * Math.sin(angleR) + tone.g * Math.sin(angleG) + tone.b * Math.sin(angleB)) * 0.72;
  return {
    x: Math.max(-1, Math.min(1, x)),
    y: Math.max(-1, Math.min(1, y)),
  };
}

function xyToTone(nx: number, ny: number): ColorWheelTone {
  const dist = Math.min(1, Math.hypot(nx, ny));
  if (dist < 0.04) return { r: 0, g: 0, b: 0 };
  const angle = Math.atan2(ny, nx);
  const angleR = -Math.PI / 2;
  const angleG = angleR + (2 * Math.PI) / 3;
  const angleB = angleR + (4 * Math.PI) / 3;
  const scale = dist * 0.75;
  return {
    r: Number((Math.cos(angle - angleR) * scale).toFixed(3)),
    g: Number((Math.cos(angle - angleG) * scale).toFixed(3)),
    b: Number((Math.cos(angle - angleB) * scale).toFixed(3)),
  };
}

export const ColorGradingControls: React.FC<ColorGradingControlsProps> = ({
  adjustments,
  onChangeAdjustments,
}) => {
  const [curveChannel, setCurveChannel] = useState<CurveChannelKey>('master');
  const [lutError, setLutError] = useState<string | null>(null);
  const lutInputRef = useRef<HTMLInputElement | null>(null);

  const curves = adjustments.curves || createDefaultRgbCurves();
  const wheels = adjustments.colorWheels || createDefaultColorWheels();
  const activeCurve: CurvePoints = curves[curveChannel];

  const updateCurvePoint = (key: keyof CurvePoints, value: number) => {
    onChangeAdjustments({
      ...adjustments,
      curves: {
        ...curves,
        [curveChannel]: {
          ...activeCurve,
          [key]: value,
        },
      },
    });
  };

  const handleWheelPointer = (toneKey: WheelToneKey, e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);

    const applyPos = (clientX: number, clientY: number) => {
      const rect = target.getBoundingClientRect();
      const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((clientY - rect.top) / rect.height) * 2 - 1;
      onChangeAdjustments({
        ...adjustments,
        colorWheels: {
          ...wheels,
          [toneKey]: xyToTone(nx, ny),
        },
      });
    };

    applyPos(e.clientX, e.clientY);

    const onMove = (ev: PointerEvent) => applyPos(ev.clientX, ev.clientY);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleLutUpload = async (file: File) => {
    setLutError(null);
    try {
      const text = await file.text();
      const parsed = parseCubeLut(text, file.name.replace(/\.cube$/i, ''));
      onChangeAdjustments({ ...adjustments, lut: parsed });
    } catch (err) {
      setLutError(err instanceof Error ? err.message : 'Unable to parse .cube file');
    }
  };

  // Build SVG path for active RGB curve
  const buildCurvePath = (pts: CurvePoints) => {
    const p1y = 75 - (pts.shadows / 40) * 26;
    const p2y = 50 - (pts.midtones / 40) * 32;
    const p3y = 25 - (pts.highlights / 40) * 26;
    return `M 0 100 C 18 ${p1y.toFixed(1)}, 38 ${p2y.toFixed(1)}, 50 ${p2y.toFixed(1)} S 82 ${p3y.toFixed(1)}, 100 0`;
  };

  const activeStroke = CURVE_CHANNEL_META.find((c) => c.id === curveChannel)?.stroke || '#E2E8F0';

  return (
    <div className="space-y-4 pt-3.5 border-t border-[#2E3138]">
      {/* RGB Curves */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-200">RGB Curves</span>
          <button
            type="button"
            onClick={() =>
              onChangeAdjustments({
                ...adjustments,
                curves: { ...curves, [curveChannel]: createDefaultCurvePoints() },
              })
            }
            className="text-[11px] text-zinc-400 hover:text-[#00E5D1] flex items-center gap-0.5 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-2.5 h-2.5" />
            <span>Reset</span>
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-[#0F1114] border border-[#2E3138]">
          {CURVE_CHANNEL_META.map((ch) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => setCurveChannel(ch.id)}
              className={`h-6 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                curveChannel === ch.id
                  ? 'bg-[#22252B] text-[#00E5D1]'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {ch.label}
            </button>
          ))}
        </div>

        <div className="rounded-lg bg-[#0F1114] border border-[#2E3138] p-2">
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="w-full h-20 overflow-visible block"
          >
            <line x1="25" y1="0" x2="25" y2="100" stroke="rgba(255,255,255,0.06)" strokeWidth="0.6" />
            <line x1="50" y1="0" x2="50" y2="100" stroke="rgba(255,255,255,0.06)" strokeWidth="0.6" />
            <line x1="75" y1="0" x2="75" y2="100" stroke="rgba(255,255,255,0.06)" strokeWidth="0.6" />
            <line x1="0" y1="25" x2="100" y2="25" stroke="rgba(255,255,255,0.06)" strokeWidth="0.6" />
            <line x1="0" y1="50" x2="100" y2="50" stroke="rgba(255,255,255,0.06)" strokeWidth="0.6" />
            <line x1="0" y1="75" x2="100" y2="75" stroke="rgba(255,255,255,0.06)" strokeWidth="0.6" />
            <line x1="0" y1="100" x2="100" y2="0" stroke="rgba(255,255,255,0.14)" strokeDasharray="2 2" strokeWidth="0.6" />
            <path d={buildCurvePath(activeCurve)} fill="none" stroke={activeStroke} strokeWidth="1.8" />
          </svg>
        </div>

        <div className="space-y-1.5">
          {(
            [
              { key: 'shadows', label: 'Shadows' },
              { key: 'midtones', label: 'Midtones' },
              { key: 'highlights', label: 'Highlights' },
            ] as const
          ).map((pt) => (
            <div key={pt.key} className="space-y-0.5">
              <div className="flex justify-between text-[10px]">
                <span className="text-zinc-400">{pt.label}</span>
                <span className="font-mono-num text-zinc-300">{activeCurve[pt.key]}</span>
              </div>
              <input
                type="range"
                aria-label={`${curveChannel} curve ${pt.label}`}
                min={-40}
                max={40}
                step={1}
                value={activeCurve[pt.key]}
                onChange={(e) => updateCurvePoint(pt.key, Number(e.target.value))}
                className="w-full tc-range"
              />
            </div>
          ))}
        </div>
      </div>

      {/* 3-Way Color Wheels */}
      <div className="space-y-2 pt-3 border-t border-[#2E3138]">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-200">Color Wheels</span>
          <button
            type="button"
            onClick={() =>
              onChangeAdjustments({
                ...adjustments,
                colorWheels: createDefaultColorWheels(),
              })
            }
            className="text-[11px] text-zinc-400 hover:text-[#00E5D1] flex items-center gap-0.5 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-2.5 h-2.5" />
            <span>Reset</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {WHEEL_META.map((w) => {
            const pos = toneToXy(wheels[w.id]);
            return (
              <div key={w.id} className="flex flex-col items-center gap-1">
                <div
                  role="slider"
                  tabIndex={0}
                  aria-label={`${w.label} color wheel`}
                  aria-valuetext={`R ${wheels[w.id].r.toFixed(2)}, G ${wheels[w.id].g.toFixed(2)}, B ${wheels[w.id].b.toFixed(2)}`}
                  onPointerDown={(e) => handleWheelPointer(w.id, e)}
                  onDoubleClick={() =>
                    onChangeAdjustments({
                      ...adjustments,
                      colorWheels: {
                        ...wheels,
                        [w.id]: { r: 0, g: 0, b: 0 },
                      },
                    })
                  }
                  className="w-16 h-16 rounded-full relative cursor-crosshair border border-zinc-700 shadow-inner touch-none"
                  style={{
                    background:
                      'radial-gradient(circle, rgba(255,255,255,0.08) 0%, rgba(16,17,22,0.5) 75%), conic-gradient(#ef4444, #eab308, #22c55e, #06b6d4, #3b82f6, #d946ef, #ef4444)',
                  }}
                >
                  <div className="absolute inset-0 rounded-full bg-zinc-950/65 pointer-events-none" />
                  <div
                    className="w-2.5 h-2.5 rounded-full bg-white border border-black/80 shadow absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none"
                    style={{
                      left: `${50 + pos.x * 40}%`,
                      top: `${50 + pos.y * 40}%`,
                    }}
                  />
                </div>
                <span className="text-[10px] text-zinc-400">{w.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* LUT Import & Presets */}
      <div className="space-y-2 pt-3 border-t border-[#2E3138]">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-200">3D LUT (.cube)</span>
          <input
            ref={lutInputRef}
            type="file"
            accept=".cube,.txt"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                handleLutUpload(file);
                e.target.value = '';
              }
            }}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => lutInputRef.current?.click()}
            className="h-7 px-2.5 rounded-lg bg-[#22252B] hover:bg-[#2A2E36] border border-[#2E3138] text-[11px] font-medium text-zinc-200 flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Upload className="w-2.5 h-2.5 text-[#00E5D1]" />
            <span>Import LUT</span>
          </button>
        </div>

        {adjustments.lut && (
          <div className="px-2.5 py-1.5 rounded-lg bg-[#00E5D1]/15 border border-[#00E5D1]/35 flex items-center justify-between gap-2">
            <span className="text-[11px] text-[#00E5D1] font-medium truncate">
              Active: {adjustments.lut.name}
            </span>
            <button
              type="button"
              onClick={() => onChangeAdjustments({ ...adjustments, lut: null })}
              aria-label="Clear active LUT"
              className="text-[#00E5D1] hover:text-white cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        {lutError && <p className="text-[11px] text-red-400">{lutError}</p>}

        <div className="grid grid-cols-3 gap-1.5">
          {BUILTIN_LUTS.map((preset) => {
            const active = adjustments.lut?.name === preset.name;
            return (
              <button
                key={preset.name}
                type="button"
                onClick={() =>
                  onChangeAdjustments({
                    ...adjustments,
                    lut: active ? null : preset,
                  })
                }
                className={`h-7 px-1.5 rounded-lg text-[11px] font-medium truncate transition-colors cursor-pointer border ${
                  active
                    ? 'bg-[#00E5D1]/15 text-[#00E5D1] border-[#00E5D1]/45'
                    : 'bg-[#22252B] border-[#2E3138] text-zinc-300 hover:bg-[#2A2E36]'
                }`}
              >
                {preset.name}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
