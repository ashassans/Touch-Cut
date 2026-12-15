import React from 'react';
import type {
  BlendMode,
  ChromaKeyConfig,
  ClipMaskConfig,
  ClipMaskShape,
  TimelineClip,
} from '../types/editor';
import { createDefaultChromaKey } from '../utils/chromaKey';
import { createDefaultClipMask } from '../utils/timeline';

interface VideoBlendMaskChromaControlsProps {
  clip: TimelineClip;
  onUpdateClip: (clipId: string, updater: (clip: TimelineClip) => TimelineClip) => void;
}

const BLEND_MODES: Array<{ id: BlendMode; label: string }> = [
  { id: 'source-over', label: 'Normal' },
  { id: 'screen', label: 'Screen' },
  { id: 'multiply', label: 'Multiply' },
  { id: 'overlay', label: 'Overlay' },
  { id: 'lighten', label: 'Lighten' },
  { id: 'darken', label: 'Darken' },
  { id: 'color-dodge', label: 'Color Dodge' },
];

const MASK_SHAPES: Array<{ id: ClipMaskShape; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'circle', label: 'Circle' },
  { id: 'rectangle', label: 'Rect' },
  { id: 'linear', label: 'Split' },
  { id: 'mirror', label: 'Mirror' },
];

export const VideoBlendMaskChromaControls: React.FC<VideoBlendMaskChromaControlsProps> = ({
  clip,
  onUpdateClip,
}) => {
  const mask: ClipMaskConfig = clip.mask || createDefaultClipMask();
  const chroma: ChromaKeyConfig = clip.chromaKey || createDefaultChromaKey();

  const updateMask = (patch: Partial<ClipMaskConfig>) => {
    onUpdateClip(clip.id, (c) => ({
      ...c,
      mask: { ...(c.mask || createDefaultClipMask()), ...patch },
    }));
  };

  const updateChroma = (patch: Partial<ChromaKeyConfig>) => {
    onUpdateClip(clip.id, (c) => ({
      ...c,
      chromaKey: { ...(c.chromaKey || createDefaultChromaKey()), ...patch },
    }));
  };

  return (
    <div className="space-y-4">
      {/* Blend Mode */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-zinc-200">Blend Mode</span>
        <select
          aria-label="Clip blend mode"
          value={clip.blendMode || 'source-over'}
          onChange={(e) =>
            onUpdateClip(clip.id, (c) => ({
              ...c,
              blendMode: e.target.value as BlendMode,
            }))
          }
          className="h-7 rounded-lg bg-[#0F1114] border border-[#2E3138] focus:border-[#00E5D1] px-2 text-xs text-zinc-200 outline-none cursor-pointer"
        >
          {BLEND_MODES.map((m) => (
            <option key={m.id} value={m.id} className="bg-[#17191D]">
              {m.label}
            </option>
          ))}
        </select>
      </div>

      {/* Geometric / Feathered Mask */}
      <div className="pt-3.5 border-t border-[#2E3138] space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-200">Mask</span>
          {mask.shape !== 'none' && (
            <button
              type="button"
              onClick={() => updateMask({ invert: !mask.invert })}
              className={`px-2 py-0.5 rounded-lg text-[11px] font-medium cursor-pointer transition-colors ${
                mask.invert
                  ? 'bg-[#00E5D1]/15 text-[#00E5D1] border border-[#00E5D1]/45'
                  : 'bg-[#22252B] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {mask.invert ? 'Inverted' : 'Invert'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-5 gap-1 p-0.5 rounded-lg bg-[#0F1114] border border-[#2E3138]">
          {MASK_SHAPES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => updateMask({ shape: s.id })}
              className={`h-7 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                mask.shape === s.id
                  ? 'bg-[#22252B] text-[#00E5D1]'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {mask.shape !== 'none' && (
          <div className="space-y-2 pt-1">
            <div className="space-y-0.5">
              <div className="flex justify-between text-[10px]">
                <span className="text-zinc-400">Feather</span>
                <span className="font-mono-num text-zinc-200">{mask.feather}px</span>
              </div>
              <input
                type="range"
                aria-label="Mask feather"
                min={0}
                max={50}
                step={1}
                value={mask.feather}
                onChange={(e) => updateMask({ feather: Number(e.target.value) })}
                className="w-full tc-range"
              />
            </div>

            {mask.shape !== 'linear' && (
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-0.5">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-zinc-400">Width</span>
                    <span className="font-mono-num text-zinc-200">
                      {Math.round(mask.width * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Mask width"
                    min={0.1}
                    max={1.3}
                    step={0.02}
                    value={mask.width}
                    onChange={(e) => updateMask({ width: Number(e.target.value) })}
                    className="w-full tc-range"
                  />
                </div>
                <div className="space-y-0.5">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-zinc-400">Height</span>
                    <span className="font-mono-num text-zinc-200">
                      {Math.round(mask.height * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Mask height"
                    min={0.1}
                    max={1.3}
                    step={0.02}
                    value={mask.height}
                    onChange={(e) => updateMask({ height: Number(e.target.value) })}
                    className="w-full tc-range"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-0.5">
                <div className="flex justify-between text-[10px]">
                  <span className="text-zinc-400">Center X</span>
                  <span className="font-mono-num text-zinc-200">
                    {Math.round(mask.x * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Mask position X"
                  min={-0.5}
                  max={0.5}
                  step={0.02}
                  value={mask.x}
                  onChange={(e) => updateMask({ x: Number(e.target.value) })}
                  className="w-full tc-range"
                />
              </div>
              <div className="space-y-0.5">
                <div className="flex justify-between text-[10px]">
                  <span className="text-zinc-400">Center Y</span>
                  <span className="font-mono-num text-zinc-200">
                    {Math.round(mask.y * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Mask position Y"
                  min={-0.5}
                  max={0.5}
                  step={0.02}
                  value={mask.y}
                  onChange={(e) => updateMask({ y: Number(e.target.value) })}
                  className="w-full tc-range"
                />
              </div>
            </div>

            <div className="space-y-0.5">
              <div className="flex justify-between text-[10px]">
                <span className="text-zinc-400">Rotation</span>
                <span className="font-mono-num text-zinc-200">{mask.rotation}°</span>
              </div>
              <input
                type="range"
                aria-label="Mask rotation"
                min={-180}
                max={180}
                step={2}
                value={mask.rotation}
                onChange={(e) => updateMask({ rotation: Number(e.target.value) })}
                className="w-full tc-range"
              />
            </div>
          </div>
        )}
      </div>

      {/* Chroma Key (Green Screen) */}
      <div className="pt-3.5 border-t border-[#2E3138] space-y-2.5">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-xs font-medium text-zinc-200 block">Chroma Key</span>
            <span className="text-[11px] text-zinc-400">Green / Blue screen removal</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={chroma.enabled}
            aria-label="Toggle chroma key"
            onClick={() => updateChroma({ enabled: !chroma.enabled })}
            className={`w-9 h-5 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 flex items-center ${
              chroma.enabled ? 'bg-[#00E5D1] justify-end' : 'bg-[#2E3138] justify-start'
            }`}
          >
            <span className={`w-4 h-4 rounded-full shadow-sm block ${chroma.enabled ? 'bg-[#090B0E]' : 'bg-white'}`} />
          </button>
        </div>

        {chroma.enabled && (
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-zinc-400">Key Color</span>
              <div className="flex items-center gap-1.5">
                {[
                  { label: 'Green', color: '#00FF00' },
                  { label: 'Blue', color: '#0047FF' },
                ].map((sw) => (
                  <button
                    key={sw.color}
                    type="button"
                    onClick={() => updateChroma({ color: sw.color })}
                    className={`h-6 px-2 rounded-lg text-[11px] font-medium cursor-pointer transition-colors ${
                      chroma.color.toUpperCase() === sw.color
                        ? 'bg-[#00E5D1]/15 text-[#00E5D1] border border-[#00E5D1]/45'
                        : 'bg-[#22252B] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {sw.label}
                  </button>
                ))}
                <input
                  type="color"
                  aria-label="Chroma key color"
                  value={chroma.color}
                  onChange={(e) => updateChroma({ color: e.target.value })}
                  className="w-6 h-6 rounded bg-transparent border border-[#2E3138] cursor-pointer p-0"
                />
              </div>
            </div>

            <div className="space-y-0.5">
              <div className="flex justify-between text-[10px]">
                <span className="text-zinc-400">Strength</span>
                <span className="font-mono-num text-zinc-200">{chroma.similarity}%</span>
              </div>
              <input
                type="range"
                aria-label="Chroma key strength"
                min={5}
                max={95}
                step={1}
                value={chroma.similarity}
                onChange={(e) => updateChroma({ similarity: Number(e.target.value) })}
                className="w-full tc-range"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-0.5">
                <div className="flex justify-between text-[10px]">
                  <span className="text-zinc-400">Smoothness</span>
                  <span className="font-mono-num text-zinc-200">{chroma.smoothness}%</span>
                </div>
                <input
                  type="range"
                  aria-label="Chroma key smoothness"
                  min={1}
                  max={80}
                  step={1}
                  value={chroma.smoothness}
                  onChange={(e) => updateChroma({ smoothness: Number(e.target.value) })}
                  className="w-full tc-range"
                />
              </div>
              <div className="space-y-0.5">
                <div className="flex justify-between text-[10px]">
                  <span className="text-zinc-400">Spill Suppress</span>
                  <span className="font-mono-num text-zinc-200">{chroma.spillSuppression}%</span>
                </div>
                <input
                  type="range"
                  aria-label="Chroma key spill suppression"
                  min={0}
                  max={100}
                  step={2}
                  value={chroma.spillSuppression}
                  onChange={(e) => updateChroma({ spillSuppression: Number(e.target.value) })}
                  className="w-full tc-range"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
