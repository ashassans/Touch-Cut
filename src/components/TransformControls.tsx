import React from 'react';
import { Crosshair, FlipHorizontal2, RotateCcw } from 'lucide-react';
import type { ClipTransform, KeyframeProperty, TimelineClip } from '../types/editor';

interface TransformControlsProps {
  clip: TimelineClip;
  evaluatedTransform: ClipTransform;
  clipLocalTime: number;
  totalKeyframes: number;
  renderKfButton: (prop: KeyframeProperty, value: number, label: string) => React.ReactNode;
  onUpdateTransform: (key: keyof ClipTransform, val: number | boolean) => void;
  onResetTransform: () => void;
  onUpdateAnchor: (anchorX: number, anchorY: number) => void;
}

const ANCHOR_PRESETS: Array<{ label: string; title: string; ax: number; ay: number }> = [
  { label: '↖', title: 'Top Left (-50%, -50%)', ax: -0.5, ay: -0.5 },
  { label: '↑', title: 'Top Center (0%, -50%)', ax: 0, ay: -0.5 },
  { label: '↗', title: 'Top Right (50%, -50%)', ax: 0.5, ay: -0.5 },
  { label: '←', title: 'Middle Left (-50%, 0%)', ax: -0.5, ay: 0 },
  { label: '•', title: 'Center (0%, 0%)', ax: 0, ay: 0 },
  { label: '→', title: 'Middle Right (50%, 0%)', ax: 0.5, ay: 0 },
  { label: '↙', title: 'Bottom Left (-50%, 50%)', ax: -0.5, ay: 0.5 },
  { label: '↓', title: 'Bottom Center (0%, 50%)', ax: 0, ay: 0.5 },
  { label: '↘', title: 'Bottom Right (50%, 50%)', ax: 0.5, ay: 0.5 },
];

export const TransformControls: React.FC<TransformControlsProps> = ({
  clip,
  evaluatedTransform,
  clipLocalTime,
  renderKfButton,
  onUpdateTransform,
  onResetTransform,
  onUpdateAnchor,
}) => {
  const anchorX = clip.transform.anchorX ?? 0;
  const anchorY = clip.transform.anchorY ?? 0;

  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between pb-2 border-b border-white/[0.06]">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-white truncate">{clip.name}</p>
          <p className="text-[10px] text-slate-400 font-mono-num">
            {clip.trackType.toUpperCase()} · t={clipLocalTime.toFixed(2)}s
          </p>
        </div>
        <button
          type="button"
          onClick={onResetTransform}
          aria-label="Reset transform"
          className="text-[11px] text-slate-400 hover:text-[#00C4CC] flex items-center gap-1 cursor-pointer shrink-0"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset</span>
        </button>
      </div>

      {/* Scale */}
      <div className="space-y-1">
        <div className="flex justify-between items-center text-[11px]">
          <span className="flex items-center gap-1 text-slate-400">
            Scale {renderKfButton('scale', evaluatedTransform.scale, 'scale')}
          </span>
          <span className="font-mono-num text-slate-200">
            {Math.round(evaluatedTransform.scale * 100)}%
          </span>
        </div>
        <input
          type="range"
          aria-label="Clip scale"
          min={0.2}
          max={2.5}
          step={0.05}
          value={evaluatedTransform.scale}
          onChange={(e) => onUpdateTransform('scale', Number(e.target.value))}
          className="w-full tc-range"
        />
      </div>

      {/* Position X / Y */}
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label htmlFor={`pos-x-${clip.id}`} className="text-[11px] text-slate-400">
              Position X (%)
            </label>
            {renderKfButton('x', evaluatedTransform.x, 'position X')}
          </div>
          <input
            id={`pos-x-${clip.id}`}
            type="number"
            min={-48}
            max={48}
            value={Math.round(evaluatedTransform.x * 100)}
            onChange={(e) =>
              onUpdateTransform(
                'x',
                Math.max(-0.48, Math.min(0.48, Number(e.target.value) / 100 || 0))
              )
            }
            className="w-full h-7 rounded bg-[#101114] border border-white/10 focus:border-[#00C4CC] px-2 text-xs font-mono-num text-white outline-none"
          />
        </div>
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label htmlFor={`pos-y-${clip.id}`} className="text-[11px] text-slate-400">
              Position Y (%)
            </label>
            {renderKfButton('y', evaluatedTransform.y, 'position Y')}
          </div>
          <input
            id={`pos-y-${clip.id}`}
            type="number"
            min={-48}
            max={48}
            value={Math.round(evaluatedTransform.y * 100)}
            onChange={(e) =>
              onUpdateTransform(
                'y',
                Math.max(-0.48, Math.min(0.48, Number(e.target.value) / 100 || 0))
              )
            }
            className="w-full h-7 rounded bg-[#101114] border border-white/10 focus:border-[#00C4CC] px-2 text-xs font-mono-num text-white outline-none"
          />
        </div>
      </div>

      {/* Rotation */}
      <div className="space-y-1">
        <div className="flex justify-between items-center text-[11px]">
          <span className="flex items-center gap-1 text-slate-400">
            Rotation {renderKfButton('rotation', evaluatedTransform.rotation, 'rotation')}
          </span>
          <span className="font-mono-num text-slate-200">
            {Math.round(evaluatedTransform.rotation)}°
          </span>
        </div>
        <input
          type="range"
          aria-label="Clip rotation"
          min={-180}
          max={180}
          step={1}
          value={evaluatedTransform.rotation}
          onChange={(e) => onUpdateTransform('rotation', Number(e.target.value))}
          className="w-full tc-range"
        />
      </div>

      {/* Anchor Point */}
      <div className="p-2.5 rounded-lg bg-[#101116] border border-white/[0.06] space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-slate-200 flex items-center gap-1.5">
            <Crosshair className="w-3.5 h-3.5 text-[#FACC15]" />
            <span>Anchor Point</span>
          </span>
          <button
            type="button"
            onClick={() => onUpdateAnchor(0, 0)}
            className="text-[10px] text-slate-400 hover:text-[#00C4CC] cursor-pointer"
          >
            Center
          </button>
        </div>

        <div className="flex items-center gap-2.5">
          <div
            role="group"
            aria-label="Anchor point presets"
            className="grid grid-cols-3 gap-0.5 p-1 rounded bg-[#181A20] border border-white/[0.06] shrink-0"
          >
            {ANCHOR_PRESETS.map((pt) => {
              const active =
                Math.abs(anchorX - pt.ax) < 0.02 && Math.abs(anchorY - pt.ay) < 0.02;
              return (
                <button
                  key={pt.title}
                  type="button"
                  title={pt.title}
                  aria-label={pt.title}
                  onClick={() => onUpdateAnchor(pt.ax, pt.ay)}
                  className={`w-5 h-5 rounded text-[10px] flex items-center justify-center cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#FACC15] text-[#080B0D] font-bold'
                      : 'text-slate-400 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {pt.label}
                </button>
              );
            })}
          </div>

          <div className="flex-1 grid grid-cols-2 gap-1.5">
            <div className="space-y-0.5">
              <label htmlFor={`anchor-x-${clip.id}`} className="text-[10px] text-slate-400 block">
                Anchor X (%)
              </label>
              <input
                id={`anchor-x-${clip.id}`}
                type="number"
                min={-50}
                max={50}
                value={Math.round(anchorX * 100)}
                onChange={(e) => {
                  const v = Math.max(-0.5, Math.min(0.5, (Number(e.target.value) || 0) / 100));
                  onUpdateAnchor(v, anchorY);
                }}
                className="w-full h-7 rounded bg-[#181A20] border border-white/10 focus:border-[#FACC15] px-1.5 text-xs font-mono-num text-white outline-none"
              />
            </div>
            <div className="space-y-0.5">
              <label htmlFor={`anchor-y-${clip.id}`} className="text-[10px] text-slate-400 block">
                Anchor Y (%)
              </label>
              <input
                id={`anchor-y-${clip.id}`}
                type="number"
                min={-50}
                max={50}
                value={Math.round(anchorY * 100)}
                onChange={(e) => {
                  const v = Math.max(-0.5, Math.min(0.5, (Number(e.target.value) || 0) / 100));
                  onUpdateAnchor(anchorX, v);
                }}
                className="w-full h-7 rounded bg-[#181A20] border border-white/10 focus:border-[#FACC15] px-1.5 text-xs font-mono-num text-white outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Flip Horizontal */}
      <button
        type="button"
        onClick={() => onUpdateTransform('flipX', !clip.transform.flipX)}
        className={`w-full min-h-[30px] rounded px-2.5 text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
          clip.transform.flipX
            ? 'bg-[#00C4CC]/20 text-[#00C4CC] border border-[#00C4CC]/50'
            : 'bg-[#21232B] text-slate-200 hover:bg-[#2A2D37]'
        }`}
      >
        <FlipHorizontal2 className="w-3.5 h-3.5" />
        <span>Mirror / Flip Horizontal</span>
      </button>

      {/* Blend / Opacity */}
      <div className="space-y-1.5 pt-2.5 border-t border-white/[0.06]">
        <div className="flex justify-between items-center text-[11px]">
          <span className="flex items-center gap-1 text-slate-400">
            Opacity {renderKfButton('opacity', evaluatedTransform.opacity, 'opacity')}
          </span>
          <span className="font-mono-num text-slate-200">
            {Math.round(evaluatedTransform.opacity * 100)}%
          </span>
        </div>
        <input
          type="range"
          aria-label="Clip opacity"
          min={0}
          max={1}
          step={0.05}
          value={evaluatedTransform.opacity}
          onChange={(e) => onUpdateTransform('opacity', Number(e.target.value))}
          className="w-full tc-range"
        />
      </div>
    </div>
  );
};
