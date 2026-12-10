import React, { useState } from 'react';
import { ArrowLeftRight, RotateCcw } from 'lucide-react';
import type { SpeedRampConfig, SpeedRampPresetId, TimelineClip } from '../types/editor';
import {
  clampSpeed,
  createSpeedRampFromPreset,
  evaluateSpeedRampAtNorm,
  normalizeRampPoints,
  SPEED_RAMP_PRESETS,
} from '../utils/speedRamp';
import { SliderNumberInput } from './ui/SliderNumberInput';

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
    <div className="space-y-3.5">
      {/* Reverse Playback Toggle */}
      <button
        type="button"
        onClick={() => onUpdateClip(clip.id, (c) => ({ ...c, reverse: !c.reverse }))}
        aria-pressed={Boolean(clip.reverse)}
        className={`w-full h-8 px-3 rounded-md border text-[12px] font-medium flex items-center justify-between transition-colors cursor-pointer ${
          clip.reverse
            ? 'bg-[#19D3E0]/15 border-[#19D3E0]/60 text-[#19D3E0]'
            : 'bg-[#222226] border-[#2C2C31] text-[#F2F2F3] hover:bg-[#2A2A30]'
        }`}
      >
        <span className="flex items-center gap-2">
          <ArrowLeftRight className="w-3.5 h-3.5" />
          <span>Reverse Playback</span>
        </span>
        <span className="text-[11px] font-mono-num uppercase">
          {clip.reverse ? 'ON' : 'OFF'}
        </span>
      </button>

      {/* Mode Segmented Toggle */}
      <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-md bg-[#0F0F11] border border-[#2C2C31]">
        <button
          type="button"
          onClick={() => setMode('normal')}
          className={`h-7 rounded text-[12px] font-medium transition-colors cursor-pointer ${
            !isCurveMode ? 'bg-[#222226] text-[#F2F2F3]' : 'text-[#A0A0A8] hover:text-[#F2F2F3]'
          }`}
        >
          Normal
        </button>
        <button
          type="button"
          onClick={() => setMode('curve')}
          className={`h-7 rounded text-[12px] font-medium transition-colors cursor-pointer ${
            isCurveMode ? 'bg-[#222226] text-[#F2F2F3]' : 'text-[#A0A0A8] hover:text-[#F2F2F3]'
          }`}
        >
          Speed Curve
        </button>
      </div>

      {!isCurveMode ? (
        <div className="space-y-3">
          <div className="grid grid-cols-4 gap-1 bg-[#0F0F11] border border-[#2C2C31] p-0.5 rounded-md">
            {[0.5, 1, 1.5, 2].map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => onUpdateClip(clip.id, (c) => ({ ...c, speed: sp }))}
                className={`h-7 rounded text-[11px] font-mono-num tabular-nums transition-colors cursor-pointer ${
                  Math.abs(clip.speed - sp) < 0.01
                    ? 'bg-[#19D3E0]/15 text-[#19D3E0] font-semibold'
                    : 'text-[#A0A0A8] hover:text-[#F2F2F3]'
                }`}
              >
                {sp}x
              </button>
            ))}
          </div>

          <SliderNumberInput
            label="Speed"
            ariaLabel="Playback speed"
            value={Number(clip.speed.toFixed(2))}
            min={0.25}
            max={3}
            step={0.05}
            defaultValue={1}
            unit="x"
            precision={2}
            onChange={(val) => onUpdateClip(clip.id, (c) => ({ ...c, speed: val }))}
          />
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-medium text-[#F2F2F3]">Curve Presets</span>
            <button
              type="button"
              onClick={() => applyPreset('none')}
              className="text-[11px] text-[#A0A0A8] hover:text-[#19D3E0] flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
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
                  className={`h-7 px-2 rounded-md text-[11px] font-medium border transition-colors cursor-pointer truncate ${
                    active
                      ? 'bg-[#19D3E0]/15 border-[#19D3E0]/60 text-[#19D3E0]'
                      : 'bg-[#222226] border-[#2C2C31] text-[#A0A0A8] hover:text-[#F2F2F3]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="rounded-lg bg-[#0F0F11] border border-[#2C2C31] p-2.5 space-y-2">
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
                fill="rgba(160,160,168,0.8)"
                fontSize="8"
                fontFamily="JetBrains Mono, monospace"
              >
                1.0x
              </text>
              <path
                d={pathPoints.join(' ')}
                fill="none"
                stroke="#19D3E0"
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
                      fill={selected ? '#F2F2F3' : '#19D3E0'}
                      stroke="#0F0F11"
                      strokeWidth="1.5"
                    />
                  </g>
                );
              })}
            </svg>

            {points[safePtIdx] && (
              <div className="pt-1.5 border-t border-[#2C2C31]">
                <SliderNumberInput
                  label={`Point ${safePtIdx + 1} (${Math.round(points[safePtIdx].tNorm * 100)}%)`}
                  ariaLabel="Control point speed"
                  value={Number(points[safePtIdx].speed.toFixed(2))}
                  min={0.25}
                  max={3.5}
                  step={0.05}
                  defaultValue={1}
                  unit="x"
                  precision={2}
                  onChange={(val) => updatePointSpeed(safePtIdx, val)}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Motion Blur for Visual Clips */}
      {showMotionBlur && (
        <div className="pt-2.5 border-t border-[#2C2C31]">
          <SliderNumberInput
            label="Motion Blur"
            ariaLabel="Motion blur"
            value={clip.motionBlur ?? 0}
            min={0}
            max={100}
            step={5}
            defaultValue={0}
            unit="%"
            onChange={(val) =>
              onUpdateClip(clip.id, (c) => ({ ...c, motionBlur: val }))
            }
          />
        </div>
      )}
    </div>
  );
};
