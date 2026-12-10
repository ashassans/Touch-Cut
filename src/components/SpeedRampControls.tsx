import React, { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { SpeedRampConfig, SpeedRampPresetId, TimelineClip } from '../types/editor';
import {
  clampSpeed,
  createSpeedRampFromPreset,
  evaluateSpeedRampAtNorm,
  normalizeRampPoints,
  SPEED_RAMP_PRESETS,
} from '../utils/speedRamp';

interface SpeedRampControlsProps {
  clip: TimelineClip;
  showMotionBlur: boolean;
  onUpdateClip: (clipId: string, updater: (clip: TimelineClip) => TimelineClip) => void;
}

export const SpeedRampControls: React.FC<SpeedRampControlsProps> = ({
  clip,
  showMotionBlur,
  onUpdateClip,
}) => {
  const isCurveMode = Boolean(clip.speedRamp && clip.speedRamp.preset !== 'none');
  const activeRamp: SpeedRampConfig =
    clip.speedRamp && clip.speedRamp.preset !== 'none'
      ? clip.speedRamp
      : createSpeedRampFromPreset('montage');
  const points = normalizeRampPoints(activeRamp.points);
  const [selectedPtIdx, setSelectedPtIdx] = useState(0);
  const safePtIdx = Math.min(selectedPtIdx, Math.max(0, points.length - 1));

  const setMode = (mode: 'normal' | 'curve') => {
    if (mode === 'normal') {
      onUpdateClip(clip.id, (c) => ({ ...c, speedRamp: undefined }));
    } else {
      onUpdateClip(clip.id, (c) => ({
        ...c,
        speedRamp:
          c.speedRamp && c.speedRamp.preset !== 'none'
            ? c.speedRamp
            : createSpeedRampFromPreset('montage'),
      }));
      setSelectedPtIdx(0);
    }
  };

  const applyPreset = (preset: SpeedRampPresetId) => {
    const next = createSpeedRampFromPreset(preset);
    onUpdateClip(clip.id, (c) => ({
      ...c,
      speedRamp: preset === 'none' ? undefined : next,
    }));
    setSelectedPtIdx(0);
  };

  const updatePointSpeed = (idx: number, speedVal: number) => {
    const nextPts = points.map((pt, i) =>
      i === idx ? { ...pt, speed: clampSpeed(speedVal) } : pt
    );
    onUpdateClip(clip.id, (c) => ({
      ...c,
      speedRamp: {
        preset: 'custom',
        points: nextPts,
      },
    }));
  };

  // Build SVG path for speed curve (speed range 0.25..3.5x)
  const svgW = 240;
  const svgH = 84;
  const padX = 10;
  const padY = 10;
  const plotW = svgW - padX * 2;
  const plotH = svgH - padY * 2;
  const speedToY = (sp: number) => {
    const norm = Math.max(0, Math.min(1, (sp - 0.25) / 3.25));
    return padY + (1 - norm) * plotH;
  };
  const y1x = speedToY(1);

  const sampleCount = 32;
  const pathPoints: string[] = [];
  for (let i = 0; i <= sampleCount; i++) {
    const tNorm = i / sampleCount;
    const sp = evaluateSpeedRampAtNorm(activeRamp, tNorm);
    const x = padX + tNorm * plotW;
    const y = speedToY(sp);
    pathPoints.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
  }

  return (
    <div className="space-y-4">
      {/* Mode Segmented Toggle */}
      <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-lg bg-[#121213]">
        <button
          type="button"
          onClick={() => setMode('normal')}
          className={`h-7 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
            !isCurveMode ? 'bg-[#2A2A2D] text-white' : 'text-neutral-400 hover:text-neutral-200'
          }`}
        >
          Normal
        </button>
        <button
          type="button"
          onClick={() => setMode('curve')}
          className={`h-7 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
            isCurveMode ? 'bg-[#2A2A2D] text-white' : 'text-neutral-400 hover:text-neutral-200'
          }`}
        >
          Curve (Speed Ramp)
        </button>
      </div>

      {!isCurveMode ? (
        <div className="space-y-3">
          <div className="flex justify-between items-center text-[11px]">
            <span className="font-medium text-neutral-200">Playback Speed</span>
            <span className="font-mono-num text-[#00E5F5] font-semibold">
              {clip.speed.toFixed(2)}x
            </span>
          </div>

          <div className="grid grid-cols-4 gap-1 bg-[#121213] p-0.5 rounded-lg">
            {[0.5, 1, 1.5, 2].map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => onUpdateClip(clip.id, (c) => ({ ...c, speed: sp }))}
                className={`h-7 rounded-md text-[11px] font-mono-num transition-colors cursor-pointer ${
                  clip.speed === sp
                    ? 'bg-[#2A2A2D] text-white font-semibold'
                    : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                {sp}x
              </button>
            ))}
          </div>

          <input
            type="range"
            aria-label="Playback speed"
            min={0.25}
            max={3}
            step={0.05}
            value={clip.speed}
            onChange={(e) =>
              onUpdateClip(clip.id, (c) => ({ ...c, speed: Number(e.target.value) }))
            }
            className="w-full tc-range"
          />
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-neutral-200">Curve Presets</span>
            <button
              type="button"
              onClick={() => applyPreset('none')}
              className="text-[10px] text-neutral-400 hover:text-[#00E5F5] flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              <span>Reset</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {SPEED_RAMP_PRESETS.filter((p) => p.id !== 'none').map((preset) => {
              const active = activeRamp.preset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  title={preset.desc}
                  className={`h-7 px-2 rounded-md text-[11px] font-medium transition-colors cursor-pointer truncate ${
                    active
                      ? 'bg-[#112F33] text-[#00E5F5]'
                      : 'bg-[#222225] text-neutral-300 hover:bg-[#2A2A2D]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {/* Interactive SVG Speed Curve Preview */}
          <div className="rounded-lg bg-[#121213] p-2 space-y-2">
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="w-full h-[84px] overflow-visible select-none"
              aria-label="Speed ramp curve editor"
            >
              <line
                x1={padX}
                y1={y1x}
                x2={svgW - padX}
                y2={y1x}
                stroke="rgba(255,255,255,0.12)"
                strokeDasharray="3 3"
              />
              <text
                x={svgW - padX}
                y={y1x - 3}
                textAnchor="end"
                fill="rgba(148,163,184,0.7)"
                fontSize="8"
                fontFamily="JetBrains Mono, monospace"
              >
                1.0x
              </text>
              <path
                d={pathPoints.join(' ')}
                fill="none"
                stroke="#00E5F5"
                strokeWidth="2"
                strokeLinecap="round"
              />
              {points.map((pt, idx) => {
                const cx = padX + pt.tNorm * plotW;
                const cy = speedToY(pt.speed);
                const selected = idx === safePtIdx;
                return (
                  <g
                    key={idx}
                    onClick={() => setSelectedPtIdx(idx)}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={cx}
                      cy={cy}
                      r={selected ? 5.5 : 4}
                      fill={selected ? '#FFFFFF' : '#00E5F5'}
                      stroke="#121213"
                      strokeWidth="1.5"
                    />
                  </g>
                );
              })}
            </svg>

            {points[safePtIdx] && (
              <div className="space-y-1 pt-1 border-t border-white/[0.05]">
                <div className="flex justify-between text-[10px]">
                  <span className="text-neutral-400">
                    Point {safePtIdx + 1} ({Math.round(points[safePtIdx].tNorm * 100)}%)
                  </span>
                  <span className="font-mono-num text-[#00E5F5] font-semibold">
                    {points[safePtIdx].speed.toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Control point speed"
                  min={0.25}
                  max={3.5}
                  step={0.05}
                  value={points[safePtIdx].speed}
                  onChange={(e) => updatePointSpeed(safePtIdx, Number(e.target.value))}
                  className="w-full tc-range"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Motion Blur for Visual Clips */}
      {showMotionBlur && (
        <div className="space-y-1.5 pt-3.5 border-t border-white/[0.05]">
          <div className="flex justify-between text-[11px]">
            <span className="font-medium text-neutral-200">Motion Blur</span>
            <span className="font-mono-num text-neutral-300">{clip.motionBlur ?? 0}%</span>
          </div>
          <input
            type="range"
            aria-label="Motion blur"
            min={0}
            max={100}
            step={5}
            value={clip.motionBlur ?? 0}
            onChange={(e) =>
              onUpdateClip(clip.id, (c) => ({ ...c, motionBlur: Number(e.target.value) }))
            }
            className="w-full tc-range"
          />
        </div>
      )}
    </div>
  );
};
