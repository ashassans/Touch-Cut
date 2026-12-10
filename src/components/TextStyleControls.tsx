import React from 'react';
import { AlignCenter, AlignLeft, AlignRight } from 'lucide-react';
import type { TextFontFamily, TextStyle } from '../types/editor';

interface TextStyleControlsProps {
  style: TextStyle;
  onChange: (patch: Partial<TextStyle>) => void;
}

export const TEXT_FONT_LIBRARY: Array<{ family: TextFontFamily; tag: string }> = [
  { family: 'Plus Jakarta Sans', tag: 'Modern Sans' },
  { family: 'DM Sans', tag: 'Clean UI' },
  { family: 'Montserrat', tag: 'Geometric' },
  { family: 'Poppins', tag: 'Rounded' },
  { family: 'Space Grotesk', tag: 'Tech' },
  { family: 'Oswald', tag: 'Condensed' },
  { family: 'Bebas Neue', tag: 'Impact Title' },
  { family: 'Anton', tag: 'Heavy Bold' },
  { family: 'Playfair Display', tag: 'Editorial Serif' },
  { family: 'Cinzel', tag: 'Cinema' },
  { family: 'Pacifico', tag: 'Script' },
  { family: 'JetBrains Mono', tag: 'Monospace' },
];

const TEXT_COLORS = ['#FFFFFF', '#00C4CC', '#FDE68A', '#FB7185', '#38BDF8', '#080B0D'];
const STROKE_COLORS = ['#000000', '#FFFFFF', '#00C4CC', '#E11D48', '#F59E0B'];
const BG_COLORS = ['transparent', 'rgba(0,0,0,0.72)', '#00C4CC', '#FFFFFF', '#E11D48'];

const GRADIENT_PRESETS: Array<{ label: string; start: string; end: string }> = [
  { label: 'Cyber Teal', start: '#00E5D1', end: '#38BDF8' },
  { label: 'Sunset', start: '#FDE68A', end: '#FB7185' },
  { label: 'Gold', start: '#FFFBEB', end: '#F59E0B' },
  { label: 'Neon Rose', start: '#FF3B7F', end: '#A855F7' },
];

export const TextStyleControls: React.FC<TextStyleControlsProps> = ({ style, onChange }) => {
  return (
    <div className="space-y-3.5">
      {/* Text Content */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="text-overlay-editor" className="text-[11px] font-medium text-slate-300">
            {style.isSubtitle ? 'Subtitle Cue Text' : 'Text'}
          </label>
          {style.isSubtitle && (
            <span className="px-1.5 py-0.5 rounded bg-[#00C4CC]/15 text-[#00C4CC] text-[9px] font-semibold">
              Subtitle
            </span>
          )}
        </div>
        <textarea
          id="text-overlay-editor"
          rows={2}
          value={style.text}
          onChange={(e) => onChange({ text: e.target.value })}
          className="w-full rounded bg-[#101114] border border-white/12 focus:border-[#00C4CC] p-2 text-xs text-white outline-none resize-none"
        />
      </div>

      {/* Font Library */}
      <div className="space-y-1.5">
        <label htmlFor="text-font-select" className="text-[11px] font-medium text-slate-300 block">
          Font Library ({TEXT_FONT_LIBRARY.length} Fonts)
        </label>
        <select
          id="text-font-select"
          value={style.fontFamily}
          onChange={(e) => onChange({ fontFamily: e.target.value as TextFontFamily })}
          className="w-full h-8 rounded bg-[#101114] border border-white/12 px-2 text-xs text-white outline-none"
          style={{ fontFamily: `"${style.fontFamily}", sans-serif` }}
        >
          {TEXT_FONT_LIBRARY.map((f) => (
            <option key={f.family} value={f.family} style={{ fontFamily: `"${f.family}", sans-serif` }}>
              {f.family} — {f.tag}
            </option>
          ))}
        </select>
      </div>

      {/* Font Size & Alignment */}
      <div className="space-y-1">
        <div className="flex justify-between text-[11px]">
          <span className="text-slate-400">Font Size</span>
          <span className="font-mono-num text-slate-200">{style.fontSize}px</span>
        </div>
        <input
          type="range"
          aria-label="Font Size"
          min={18}
          max={120}
          value={style.fontSize}
          onChange={(e) => onChange({ fontSize: Number(e.target.value) })}
          className="w-full tc-range"
        />
      </div>

      <div className="flex items-center gap-1 bg-[#0F1014] p-0.5 rounded-md border border-white/[0.04]">
        {(
          [
            { id: 'left', icon: <AlignLeft className="w-3.5 h-3.5" /> },
            { id: 'center', icon: <AlignCenter className="w-3.5 h-3.5" /> },
            { id: 'right', icon: <AlignRight className="w-3.5 h-3.5" /> },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            aria-label={`Align ${item.id}`}
            onClick={() => onChange({ align: item.id })}
            className={`flex-1 min-h-[28px] rounded flex items-center justify-center transition-colors cursor-pointer ${
              style.align === item.id
                ? 'bg-[#262933] text-[#00C4CC] ring-1 ring-[#00C4CC]/60'
                : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
            }`}
          >
            {item.icon}
          </button>
        ))}
      </div>

      {/* Solid Fill vs Gradient Fill */}
      <div className="p-2.5 rounded-lg bg-[#101116] border border-white/[0.06] space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-slate-200">Color & Gradient</span>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(style.gradientEnabled)}
            aria-label="Toggle text gradient"
            onClick={() =>
              onChange({
                gradientEnabled: !style.gradientEnabled,
                gradientStart: style.gradientStart || '#00E5D1',
                gradientEnd: style.gradientEnd || '#FF3B7F',
                gradientAngle: style.gradientAngle ?? 90,
              })
            }
            className={`px-2 py-0.5 rounded text-[10px] font-medium cursor-pointer transition-colors ${
              style.gradientEnabled
                ? 'bg-[#00C4CC]/20 text-[#00C4CC] ring-1 ring-[#00C4CC]/50'
                : 'bg-[#1D2028] text-slate-400 hover:text-slate-200'
            }`}
          >
            {style.gradientEnabled ? 'Gradient On' : 'Use Gradient'}
          </button>
        </div>

        {!style.gradientEnabled ? (
          <div className="flex items-center gap-2">
            {TEXT_COLORS.map((col) => (
              <button
                key={col}
                type="button"
                aria-label={`Text color ${col}`}
                onClick={() => onChange({ color: col })}
                className={`w-6 h-6 rounded-full border cursor-pointer ${
                  style.color === col ? 'border-[#00C4CC] scale-110' : 'border-white/20'
                }`}
                style={{ backgroundColor: col }}
              />
            ))}
            <input
              type="color"
              aria-label="Custom text color"
              value={style.color.startsWith('#') ? style.color : '#FFFFFF'}
              onChange={(e) => onChange({ color: e.target.value })}
              className="w-6 h-6 rounded bg-transparent border border-white/20 cursor-pointer p-0"
            />
          </div>
        ) : (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-1.5">
              {GRADIENT_PRESETS.map((gp) => (
                <button
                  key={gp.label}
                  type="button"
                  onClick={() => onChange({ gradientStart: gp.start, gradientEnd: gp.end })}
                  className="h-6 rounded px-2 text-[10px] font-semibold text-[#080B0D] cursor-pointer truncate"
                  style={{ background: `linear-gradient(90deg, ${gp.start}, ${gp.end})` }}
                >
                  {gp.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 text-[10px] text-slate-400">
              <label className="flex items-center gap-1">
                <span>Start</span>
                <input
                  type="color"
                  aria-label="Gradient start color"
                  value={style.gradientStart || '#00E5D1'}
                  onChange={(e) => onChange({ gradientStart: e.target.value })}
                  className="w-6 h-6 rounded bg-transparent border border-white/15 cursor-pointer"
                />
              </label>
              <label className="flex items-center gap-1">
                <span>End</span>
                <input
                  type="color"
                  aria-label="Gradient end color"
                  value={style.gradientEnd || '#FF3B7F'}
                  onChange={(e) => onChange({ gradientEnd: e.target.value })}
                  className="w-6 h-6 rounded bg-transparent border border-white/15 cursor-pointer"
                />
              </label>
              <div className="flex-1 flex items-center gap-1">
                <span>{style.gradientAngle ?? 90}°</span>
                <input
                  type="range"
                  aria-label="Gradient angle"
                  min={0}
                  max={360}
                  step={15}
                  value={style.gradientAngle ?? 90}
                  onChange={(e) => onChange({ gradientAngle: Number(e.target.value) })}
                  className="w-full tc-range"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Outline / Stroke */}
      <div className="p-2.5 rounded-lg bg-[#101116] border border-white/[0.06] space-y-2">
        <div className="flex justify-between items-center text-[11px]">
          <span className="font-medium text-slate-200">Outline / Stroke</span>
          <span className="font-mono-num text-slate-300">{style.strokeWidth}px</span>
        </div>
        <input
          type="range"
          aria-label="Outline stroke width"
          min={0}
          max={14}
          step={1}
          value={style.strokeWidth}
          onChange={(e) => onChange({ strokeWidth: Number(e.target.value) })}
          className="w-full tc-range"
        />
        <div className="flex items-center gap-2">
          {STROKE_COLORS.map((col) => (
            <button
              key={col}
              type="button"
              aria-label={`Stroke color ${col}`}
              onClick={() => onChange({ strokeColor: col })}
              className={`w-5 h-5 rounded-full border cursor-pointer ${
                style.strokeColor === col ? 'border-[#00C4CC] scale-110' : 'border-white/20'
              }`}
              style={{ backgroundColor: col }}
            />
          ))}
          <input
            type="color"
            aria-label="Custom stroke color"
            value={style.strokeColor.startsWith('#') ? style.strokeColor : '#000000'}
            onChange={(e) => onChange({ strokeColor: e.target.value })}
            className="w-5 h-5 rounded bg-transparent border border-white/20 cursor-pointer"
          />
        </div>
      </div>

      {/* Drop Shadow */}
      <div className="p-2.5 rounded-lg bg-[#101116] border border-white/[0.06] space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-slate-200">Drop Shadow</span>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(style.shadowEnabled)}
            aria-label="Toggle text shadow"
            onClick={() =>
              onChange({
                shadowEnabled: !style.shadowEnabled,
                shadowColor: style.shadowColor || 'rgba(0,0,0,0.85)',
                shadowBlur: style.shadowBlur ?? 10,
                shadowOffsetX: style.shadowOffsetX ?? 2,
                shadowOffsetY: style.shadowOffsetY ?? 4,
              })
            }
            className={`px-2 py-0.5 rounded text-[10px] font-medium cursor-pointer ${
              style.shadowEnabled
                ? 'bg-[#00C4CC]/20 text-[#00C4CC] ring-1 ring-[#00C4CC]/50'
                : 'bg-[#1D2028] text-slate-400 hover:text-slate-200'
            }`}
          >
            {style.shadowEnabled ? 'Shadow On' : 'Enable'}
          </button>
        </div>

        {style.shadowEnabled && (
          <div className="space-y-2 pt-1">
            <div className="space-y-0.5">
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>Blur</span>
                <span className="font-mono-num text-slate-200">{style.shadowBlur ?? 10}px</span>
              </div>
              <input
                type="range"
                aria-label="Shadow blur"
                min={0}
                max={28}
                step={1}
                value={style.shadowBlur ?? 10}
                onChange={(e) => onChange({ shadowBlur: Number(e.target.value) })}
                className="w-full tc-range"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-0.5">
                <div className="flex justify-between text-[10px] text-slate-400">
                  <span>Offset X</span>
                  <span className="font-mono-num text-slate-200">{style.shadowOffsetX ?? 2}</span>
                </div>
                <input
                  type="range"
                  aria-label="Shadow offset X"
                  min={-20}
                  max={20}
                  step={1}
                  value={style.shadowOffsetX ?? 2}
                  onChange={(e) => onChange({ shadowOffsetX: Number(e.target.value) })}
                  className="w-full tc-range"
                />
              </div>
              <div className="space-y-0.5">
                <div className="flex justify-between text-[10px] text-slate-400">
                  <span>Offset Y</span>
                  <span className="font-mono-num text-slate-200">{style.shadowOffsetY ?? 4}</span>
                </div>
                <input
                  type="range"
                  aria-label="Shadow offset Y"
                  min={-20}
                  max={20}
                  step={1}
                  value={style.shadowOffsetY ?? 4}
                  onChange={(e) => onChange({ shadowOffsetY: Number(e.target.value) })}
                  className="w-full tc-range"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Canvas / Subtitle Box Fill */}
      <div className="space-y-1.5">
        <span className="text-[11px] font-medium text-slate-400 block">Canvas / Caption Box</span>
        <div className="flex items-center gap-2">
          {BG_COLORS.map((col) => (
            <button
              key={col}
              type="button"
              aria-label={`Background ${col}`}
              onClick={() => onChange({ backgroundColor: col })}
              className={`w-6 h-6 rounded border text-[10px] flex items-center justify-center cursor-pointer ${
                style.backgroundColor === col ? 'border-[#00C4CC] scale-110' : 'border-white/20'
              }`}
              style={{
                backgroundColor: col === 'transparent' ? '#131519' : col,
              }}
            >
              {col === 'transparent' ? '×' : ''}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
