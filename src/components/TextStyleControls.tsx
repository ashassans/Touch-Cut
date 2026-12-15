import React from 'react';
import { AlignCenter, AlignLeft, AlignRight, Plus, Trash2 } from 'lucide-react';
import type { TextFontFamily, TextStyle, TimedSubtitleCue } from '../types/editor';
import { distributeWordTimingsForText } from '../utils/subtitles';

interface TextStyleControlsProps {
  style: TextStyle;
  onChange: (patch: Partial<TextStyle>) => void;
  clipDuration?: number;
  clipLocalTime?: number;
  onSeekCue?: (localSec: number) => void;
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
  { family: 'Noto Sans Bengali', tag: 'Bangla Sans' },
  { family: 'Baloo Da 2', tag: 'Bangla Display' },
];

const TEXT_COLORS = ['#FFFFFF', '#38BDF8', '#FDE68A', '#FB7185', '#3B82F6', '#09090B'];
const STROKE_COLORS = ['#000000', '#FFFFFF', '#38BDF8', '#E11D48', '#F59E0B'];
const BG_COLORS = ['transparent', 'rgba(0,0,0,0.72)', '#38BDF8', '#FFFFFF', '#E11D48'];

const GRADIENT_PRESETS: Array<{ label: string; start: string; end: string }> = [
  { label: 'Sky Teal', start: '#38BDF8', end: '#3B82F6' },
  { label: 'Sunset', start: '#FDE68A', end: '#FB7185' },
  { label: 'Gold', start: '#FFFBEB', end: '#F59E0B' },
  { label: 'Neon Rose', start: '#FF3B7F', end: '#A855F7' },
];

export const TextStyleControls: React.FC<TextStyleControlsProps> = ({
  style,
  onChange,
  clipLocalTime = 0,
  onSeekCue,
}) => {
  const cues = style.subtitleCues && style.subtitleCues.length > 0 ? style.subtitleCues : null;

  const updateCueText = (cueId: string, nextText: string) => {
    if (!cues) return;
    const nextCues: TimedSubtitleCue[] = cues.map((cue) => {
      if (cue.id !== cueId) return cue;
      const cueDur = Math.max(0.4, cue.endTime - cue.startTime);
      return {
        ...cue,
        text: nextText,
        words: distributeWordTimingsForText(nextText, cueDur),
      };
    });
    const first = nextCues[0];
    onChange({
      subtitleCues: nextCues,
      text: first ? first.text : style.text,
      words: first?.words,
    });
  };

  const handleAddCue = () => {
    if (!cues) return;
    const lastEnd = cues.reduce((m, c) => Math.max(m, c.endTime), 0);
    const startTime = Number(lastEnd.toFixed(3));
    const endTime = Number((startTime + 2.0).toFixed(3));
    const text = 'New caption line';
    const newCue: TimedSubtitleCue = {
      id: `cue-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      startTime,
      endTime,
      text,
      words: distributeWordTimingsForText(text, endTime - startTime),
    };
    onChange({ subtitleCues: [...cues, newCue] });
    onSeekCue?.(startTime + 0.05);
  };

  const handleDeleteCue = (cueId: string) => {
    if (!cues || cues.length <= 1) return;
    const nextCues = cues.filter((c) => c.id !== cueId);
    const first = nextCues[0];
    onChange({
      subtitleCues: nextCues,
      text: first ? first.text : style.text,
      words: first?.words,
    });
  };

  return (
    <div className="space-y-4">
      {/* Text Content or Unified Timed Subtitle Cues */}
      {cues ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-200">
              Subtitle Cues ({cues.length})
            </span>
            <button
              type="button"
              onClick={handleAddCue}
              className="h-6 px-2 rounded-lg bg-[#00E5D1]/15 hover:bg-[#00E5D1]/25 border border-[#00E5D1]/40 text-[11px] font-medium text-[#00E5D1] flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              Add Cue
            </button>
          </div>
          <div className="max-h-56 overflow-y-auto tc-scroll space-y-1.5 pr-0.5">
            {cues.map((cue, idx) => {
              const isActive =
                clipLocalTime >= cue.startTime - 0.01 && clipLocalTime <= cue.endTime + 0.01;
              return (
                <div
                  key={cue.id}
                  className={`rounded-lg p-2 border transition-colors ${
                    isActive
                      ? 'bg-[#00E5D1]/10 border-[#00E5D1]/50'
                      : 'bg-[#0F1114] border-[#2E3138]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 mb-1">
                    <button
                      type="button"
                      onClick={() => onSeekCue?.(cue.startTime + 0.05)}
                      title="Jump playhead to this subtitle cue"
                      className={`text-[10px] font-mono-num px-1.5 py-0.5 rounded cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-[#00E5D1] text-[#090B0E] font-semibold'
                          : 'bg-[#22252B] hover:bg-[#2A2E36] text-zinc-300'
                      }`}
                    >
                      #{idx + 1} · {cue.startTime.toFixed(1)}s–{cue.endTime.toFixed(1)}s
                    </button>
                    {cues.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Delete cue ${idx + 1}`}
                        onClick={() => handleDeleteCue(cue.id)}
                        className="p-0.5 rounded text-zinc-500 hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={2}
                    aria-label={`Subtitle cue ${idx + 1} text`}
                    value={cue.text}
                    onChange={(e) => updateCueText(cue.id, e.target.value)}
                    className="w-full rounded-lg bg-[#17191D] border border-[#2E3138] focus:border-[#00E5D1] px-2 py-1 text-xs text-zinc-100 outline-none resize-none"
                  />
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="text-overlay-editor" className="text-xs font-medium text-zinc-200">
              {style.isSubtitle ? 'Subtitle Cue Text' : 'Text'}
            </label>
            {style.isSubtitle && (
              <span className="text-[10px] font-medium text-[#00E5D1]">
                Subtitle
              </span>
            )}
          </div>
          <textarea
            id="text-overlay-editor"
            rows={2}
            value={style.text}
            onChange={(e) => onChange({ text: e.target.value })}
            className="w-full rounded-lg bg-[#0F1114] border border-[#2E3138] focus:border-[#00E5D1] p-2.5 text-xs text-zinc-100 outline-none resize-none"
          />
        </div>
      )}

      {/* Font Library */}
      <div className="space-y-1.5">
        <label htmlFor="text-font-select" className="text-xs font-medium text-zinc-200 block">
          Font ({TEXT_FONT_LIBRARY.length} Fonts)
        </label>
        <select
          id="text-font-select"
          value={style.fontFamily}
          onChange={(e) => onChange({ fontFamily: e.target.value as TextFontFamily })}
          className="w-full h-8 rounded-lg bg-[#0F1114] border border-[#2E3138] focus:border-[#00E5D1] px-2.5 text-xs text-zinc-100 outline-none cursor-pointer"
          style={{ fontFamily: `"${style.fontFamily}", sans-serif` }}
        >
          {TEXT_FONT_LIBRARY.map((f) => (
            <option key={f.family} value={f.family} className="bg-[#17191D]" style={{ fontFamily: `"${f.family}", sans-serif` }}>
              {f.family} — {f.tag}
            </option>
          ))}
        </select>
      </div>

      {/* Font Size & Alignment */}
      <div className="space-y-1">
        <div className="flex justify-between text-xs">
          <span className="text-zinc-400">Font Size</span>
          <span className="font-mono-num text-zinc-200">{style.fontSize}px</span>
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

      <div className="flex items-center gap-1 bg-[#0F1114] border border-[#2E3138] p-0.5 rounded-lg">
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
            className={`flex-1 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
              style.align === item.id
                ? 'bg-[#22252B] text-[#00E5D1]'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {item.icon}
          </button>
        ))}
      </div>

      {/* Solid Fill vs Gradient Fill */}
      <div className="pt-3.5 border-t border-[#2E3138] space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-200">Color & Gradient</span>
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
            className={`w-9 h-5 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 flex items-center ${
              style.gradientEnabled ? 'bg-[#00E5D1] justify-end' : 'bg-[#2E3138] justify-start'
            }`}
          >
            <span className={`w-4 h-4 rounded-full shadow-sm block ${style.gradientEnabled ? 'bg-[#090B0E]' : 'bg-white'}`} />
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
                className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                  style.color === col
                    ? 'ring-2 ring-white ring-offset-2 ring-offset-zinc-900 scale-105'
                    : 'ring-1 ring-zinc-700'
                }`}
                style={{ backgroundColor: col }}
              />
            ))}
            <input
              type="color"
              aria-label="Custom text color"
              value={style.color.startsWith('#') ? style.color : '#FFFFFF'}
              onChange={(e) => onChange({ color: e.target.value })}
              className="w-5 h-5 rounded bg-transparent border border-zinc-700 cursor-pointer p-0"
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
                  className="h-6 rounded-md px-2 text-[10px] font-semibold text-zinc-950 cursor-pointer truncate"
                  style={{ background: `linear-gradient(90deg, ${gp.start}, ${gp.end})` }}
                >
                  {gp.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 text-[10px] text-zinc-400">
              <label className="flex items-center gap-1">
                <span>Start</span>
                <input
                  type="color"
                  aria-label="Gradient start color"
                  value={style.gradientStart || '#3B82F6'}
                  onChange={(e) => onChange({ gradientStart: e.target.value })}
                  className="w-6 h-6 rounded bg-transparent border border-zinc-700 cursor-pointer"
                />
              </label>
              <label className="flex items-center gap-1">
                <span>End</span>
                <input
                  type="color"
                  aria-label="Gradient end color"
                  value={style.gradientEnd || '#FF3B7F'}
                  onChange={(e) => onChange({ gradientEnd: e.target.value })}
                  className="w-6 h-6 rounded bg-transparent border border-zinc-700 cursor-pointer"
                />
              </label>
              <div className="flex-1 flex items-center gap-1">
                <span className="font-mono-num">{style.gradientAngle ?? 90}°</span>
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
      <div className="pt-3.5 border-t border-[#2E3138] space-y-2">
        <div className="flex justify-between items-center text-xs">
          <span className="font-medium text-zinc-200">Outline / Stroke</span>
          <span className="font-mono-num text-zinc-300">{style.strokeWidth}px</span>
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
              className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                style.strokeColor === col
                  ? 'ring-2 ring-[#00E5D1] ring-offset-2 ring-offset-[#17191D] scale-105'
                  : 'ring-1 ring-[#2E3138]'
              }`}
              style={{ backgroundColor: col }}
            />
          ))}
          <input
            type="color"
            aria-label="Custom stroke color"
            value={style.strokeColor.startsWith('#') ? style.strokeColor : '#000000'}
            onChange={(e) => onChange({ strokeColor: e.target.value })}
            className="w-5 h-5 rounded bg-transparent border border-[#2E3138] cursor-pointer"
          />
        </div>
      </div>

      {/* Drop Shadow */}
      <div className="pt-3.5 border-t border-[#2E3138] space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-200">Drop Shadow</span>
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
            className={`w-9 h-5 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 flex items-center ${
              style.shadowEnabled ? 'bg-[#00E5D1] justify-end' : 'bg-[#2E3138] justify-start'
            }`}
          >
            <span className={`w-4 h-4 rounded-full shadow-sm block ${style.shadowEnabled ? 'bg-[#090B0E]' : 'bg-white'}`} />
          </button>
        </div>

        {style.shadowEnabled && (
          <div className="space-y-2 pt-1">
            <div className="space-y-0.5">
              <div className="flex justify-between text-[10px] text-zinc-400">
                <span>Blur</span>
                <span className="font-mono-num text-zinc-200">{style.shadowBlur ?? 10}px</span>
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
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-0.5">
                <div className="flex justify-between text-[10px] text-zinc-400">
                  <span>Offset X</span>
                  <span className="font-mono-num text-zinc-200">{style.shadowOffsetX ?? 2}</span>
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
                <div className="flex justify-between text-[10px] text-zinc-400">
                  <span>Offset Y</span>
                  <span className="font-mono-num text-zinc-200">{style.shadowOffsetY ?? 4}</span>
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
      <div className="pt-3.5 border-t border-[#2E3138] space-y-2">
        <span className="text-xs font-medium text-zinc-400 block">Canvas / Caption Box</span>
        <div className="flex items-center gap-2">
          {BG_COLORS.map((col) => (
            <button
              key={col}
              type="button"
              aria-label={`Background ${col}`}
              onClick={() => onChange({ backgroundColor: col })}
              className={`w-6 h-6 rounded-lg text-[10px] flex items-center justify-center cursor-pointer transition-transform ${
                style.backgroundColor === col
                  ? 'ring-2 ring-[#00E5D1] ring-offset-1 ring-offset-[#17191D] scale-105'
                  : 'ring-1 ring-[#2E3138]'
              }`}
              style={{
                backgroundColor: col === 'transparent' ? '#0F1114' : col,
              }}
            >
              {col === 'transparent' ? '×' : ''}
            </button>
          ))}
        </div>
      </div>

      {/* Word-by-Word Active Caption Highlight */}
      <div className="pt-3.5 border-t border-[#2E3138] space-y-2.5">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-xs font-medium text-zinc-200 block">
              Word-by-Word Highlight
            </span>
            <span className="text-[11px] text-zinc-400">
              Sync pill highlight to spoken words
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(style.wordHighlightEnabled)}
            aria-label="Toggle word highlight"
            onClick={() =>
              onChange({
                wordHighlightEnabled: !style.wordHighlightEnabled,
                wordHighlightColor: style.wordHighlightColor || '#00E5D1',
                wordActiveTextColor: style.wordActiveTextColor || '#090B0E',
              })
            }
            className={`w-9 h-5 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 flex items-center ${
              style.wordHighlightEnabled ? 'bg-[#00E5D1] justify-end' : 'bg-[#2E3138] justify-start'
            }`}
          >
            <span className={`w-4 h-4 rounded-full shadow-sm block ${style.wordHighlightEnabled ? 'bg-[#090B0E]' : 'bg-white'}`} />
          </button>
        </div>

        {style.wordHighlightEnabled && (
          <div className="flex items-center gap-2">
            {['#00E5D1', '#3B82F6', '#FACC15', '#FB7185', '#FFFFFF'].map((col) => (
              <button
                key={col}
                type="button"
                aria-label={`Word highlight color ${col}`}
                onClick={() =>
                  onChange({
                    wordHighlightColor: col,
                    wordActiveTextColor: col === '#FB7185' || col === '#3B82F6' ? '#FFFFFF' : '#090B0E',
                  })
                }
                className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                  (style.wordHighlightColor || '#00E5D1') === col
                    ? 'ring-2 ring-[#00E5D1] ring-offset-2 ring-offset-[#17191D] scale-105'
                    : 'ring-1 ring-[#2E3138]'
                }`}
                style={{ backgroundColor: col }}
              />
            ))}
            <input
              type="color"
              aria-label="Custom word highlight color"
              value={style.wordHighlightColor || '#00E5D1'}
              onChange={(e) => onChange({ wordHighlightColor: e.target.value })}
              className="w-5 h-5 rounded bg-transparent border border-[#2E3138] cursor-pointer p-0"
            />
          </div>
        )}

        {style.animation === 'keyword-punch' && (
          <div className="pt-2.5 border-t border-zinc-800/70 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-amber-300">
                Keyword Punch Accent
              </span>
              <span className="text-[10px] text-zinc-400">Use *word*</span>
            </div>
            <div className="flex items-center gap-2">
              {['#FACC15', '#38BDF8', '#FB7185', '#22C55E', '#F97316'].map((col) => (
                <button
                  key={col}
                  type="button"
                  aria-label={`Keyword punch accent ${col}`}
                  onClick={() => onChange({ wordHighlightColor: col })}
                  className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                    (style.wordHighlightColor || '#FACC15') === col
                      ? 'ring-2 ring-white ring-offset-2 ring-offset-zinc-900 scale-105'
                      : 'ring-1 ring-zinc-700'
                  }`}
                  style={{ backgroundColor: col }}
                />
              ))}
              <input
                type="color"
                aria-label="Custom keyword punch color"
                value={style.wordHighlightColor || '#FACC15'}
                onChange={(e) => onChange({ wordHighlightColor: e.target.value })}
                className="w-5 h-5 rounded bg-transparent border border-zinc-700 cursor-pointer p-0"
              />
            </div>
            <p className="text-[10px] text-zinc-400 leading-snug">
              Wrap emphasized words in *asterisks* (e.g. বাংলাদেশের *অসাধারণ* গল্প).
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
