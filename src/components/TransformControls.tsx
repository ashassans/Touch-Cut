import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Crosshair, FlipHorizontal2, RotateCcw } from 'lucide-react';
import type { ClipTransform, KeyframeProperty, TimelineClip } from '../types/editor';
import { SliderNumberInput } from './ui/SliderNumberInput';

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
  renderKfButton,
  onUpdateTransform,
  onResetTransform,
  onUpdateAnchor,
}) => {
  const anchorX = clip.transform.anchorX ?? 0;
  const anchorY = clip.transform.anchorY ?? 0;
  const [openPos, setOpenPos] = useState(true);
  const [openRot, setOpenRot] = useState(true);
  const [openAnchor, setOpenAnchor] = useState(false);
  const [openBlend, setOpenBlend] = useState(true);

  return (
    <div className="space-y-2.5">
      {/* Position & Size Accordion */}
      <section className="rounded-lg bg-[#222226]/70 border border-[#2C2C31] overflow-hidden">
        <div className="h-8 px-2.5 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setOpenPos((v) => !v)}
            className="flex items-center gap-1.5 text-[12px] font-medium text-[#F2F2F3] cursor-pointer"
          >
            {openPos ? (
              <ChevronDown className="w-3.5 h-3.5 text-[#A0A0A8]" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-[#A0A0A8]" />
            )}
            <span>Position & Size</span>
          </button>
          <button
            type="button"
            onClick={onResetTransform}
            aria-label="Reset transform"
            className="text-[11px] text-[#A0A0A8] hover:text-[#19D3E0] flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset</span>
          </button>
        </div>

        {openPos && (
          <div className="px-2.5 pb-3 pt-1 space-y-2.5 border-t border-[#2C2C31]/70">
            <SliderNumberInput
              label="Scale"
              ariaLabel="Clip scale"
              value={Math.round(evaluatedTransform.scale * 100)}
              min={20}
              max={250}
              step={1}
              defaultValue={100}
              unit="%"
              onChange={(val) => onUpdateTransform('scale', val / 100)}
              keyframeSlot={renderKfButton('scale', evaluatedTransform.scale, 'scale')}
            />

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label htmlFor={`pos-x-${clip.id}`} className="text-[11px] text-[#A0A0A8]">
                    X (%)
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
                      Math.max(-0.48, Math.min(0.48, (Number(e.target.value) || 0) / 100))
                    )
                  }
                  className="w-full h-7 rounded-md bg-[#0F0F11] border border-[#2C2C31] focus:border-[#19D3E0] px-2 text-[12px] font-mono-num tabular-nums text-[#F2F2F3] outline-none"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label htmlFor={`pos-y-${clip.id}`} className="text-[11px] text-[#A0A0A8]">
                    Y (%)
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
                      Math.max(-0.48, Math.min(0.48, (Number(e.target.value) || 0) / 100))
                    )
                  }
                  className="w-full h-7 rounded-md bg-[#0F0F11] border border-[#2C2C31] focus:border-[#19D3E0] px-2 text-[12px] font-mono-num tabular-nums text-[#F2F2F3] outline-none"
                />
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Rotation & Mirror Accordion */}
      <section className="rounded-lg bg-[#222226]/70 border border-[#2C2C31] overflow-hidden">
        <button
          type="button"
          onClick={() => setOpenRot((v) => !v)}
          className="w-full h-8 px-2.5 flex items-center justify-between text-[12px] font-medium text-[#F2F2F3] cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            {openRot ? (
              <ChevronDown className="w-3.5 h-3.5 text-[#A0A0A8]" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-[#A0A0A8]" />
            )}
            <span>Rotation & Flip</span>
          </span>
          <span className="text-[11px] font-mono-num tabular-nums text-[#A0A0A8]">
            {Math.round(evaluatedTransform.rotation)}°
          </span>
        </button>

        {openRot && (
          <div className="px-2.5 pb-3 pt-1 space-y-2.5 border-t border-[#2C2C31]/70">
            <SliderNumberInput
              label="Rotation"
              ariaLabel="Clip rotation"
              value={Math.round(evaluatedTransform.rotation)}
              min={-180}
              max={180}
              step={1}
              defaultValue={0}
              unit="°"
              onChange={(val) => onUpdateTransform('rotation', val)}
              keyframeSlot={renderKfButton('rotation', evaluatedTransform.rotation, 'rotation')}
            />

            <button
              type="button"
              onClick={() => onUpdateTransform('flipX', !clip.transform.flipX)}
              className={`w-full h-7 rounded-md px-2.5 text-[11px] font-medium flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
                clip.transform.flipX
                  ? 'bg-[#19D3E0]/15 border-[#19D3E0]/60 text-[#19D3E0]'
                  : 'bg-[#0F0F11] border-[#2C2C31] text-[#F2F2F3] hover:bg-[#2A2A30]'
              }`}
            >
              <FlipHorizontal2 className="w-3.5 h-3.5" />
              <span>Mirror Horizontal</span>
            </button>
          </div>
        )}
      </section>

      {/* Anchor Point Accordion */}
      <section className="rounded-lg bg-[#222226]/70 border border-[#2C2C31] overflow-hidden">
        <div className="h-8 px-2.5 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setOpenAnchor((v) => !v)}
            className="flex items-center gap-1.5 text-[12px] font-medium text-[#F2F2F3] cursor-pointer"
          >
            {openAnchor ? (
              <ChevronDown className="w-3.5 h-3.5 text-[#A0A0A8]" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-[#A0A0A8]" />
            )}
            <Crosshair className="w-3.5 h-3.5 text-[#FACC15]" />
            <span>Anchor Point</span>
          </button>
          <button
            type="button"
            onClick={() => onUpdateAnchor(0, 0)}
            className="text-[11px] text-[#A0A0A8] hover:text-[#19D3E0] cursor-pointer"
          >
            Center
          </button>
        </div>

        {openAnchor && (
          <div className="px-2.5 pb-3 pt-1.5 flex items-center gap-2.5 border-t border-[#2C2C31]/70">
            <div
              role="group"
              aria-label="Anchor point presets"
              className="grid grid-cols-3 gap-0.5 p-1 rounded-md bg-[#0F0F11] border border-[#2C2C31] shrink-0"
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
                    className={`w-5 h-5 rounded text-[11px] flex items-center justify-center cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#FACC15] text-[#0F0F11] font-bold'
                        : 'text-[#A0A0A8] hover:text-[#F2F2F3] hover:bg-white/10'
                    }`}
                  >
                    {pt.label}
                  </button>
                );
              })}
            </div>

            <div className="flex-1 grid grid-cols-2 gap-1.5">
              <div className="space-y-0.5">
                <label htmlFor={`anchor-x-${clip.id}`} className="text-[11px] text-[#A0A0A8] block">
                  Anchor X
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
                  className="w-full h-7 rounded-md bg-[#0F0F11] border border-[#2C2C31] focus:border-[#FACC15] px-1.5 text-[12px] font-mono-num tabular-nums text-[#F2F2F3] outline-none"
                />
              </div>
              <div className="space-y-0.5">
                <label htmlFor={`anchor-y-${clip.id}`} className="text-[11px] text-[#A0A0A8] block">
                  Anchor Y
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
                  className="w-full h-7 rounded-md bg-[#0F0F11] border border-[#2C2C31] focus:border-[#FACC15] px-1.5 text-[12px] font-mono-num tabular-nums text-[#F2F2F3] outline-none"
                />
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Opacity Accordion */}
      <section className="rounded-lg bg-[#222226]/70 border border-[#2C2C31] overflow-hidden">
        <button
          type="button"
          onClick={() => setOpenBlend((v) => !v)}
          className="w-full h-8 px-2.5 flex items-center justify-between text-[12px] font-medium text-[#F2F2F3] cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            {openBlend ? (
              <ChevronDown className="w-3.5 h-3.5 text-[#A0A0A8]" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-[#A0A0A8]" />
            )}
            <span>Opacity</span>
          </span>
          <span className="text-[11px] font-mono-num tabular-nums text-[#A0A0A8]">
            {Math.round(evaluatedTransform.opacity * 100)}%
          </span>
        </button>

        {openBlend && (
          <div className="px-2.5 pb-3 pt-1 border-t border-[#2C2C31]/70">
            <SliderNumberInput
              label="Opacity"
              ariaLabel="Clip opacity"
              value={Math.round(evaluatedTransform.opacity * 100)}
              min={0}
              max={100}
              step={1}
              defaultValue={100}
              unit="%"
              onChange={(val) => onUpdateTransform('opacity', val / 100)}
              keyframeSlot={renderKfButton('opacity', evaluatedTransform.opacity, 'opacity')}
            />
          </div>
        )}
      </section>
    </div>
  );
};
