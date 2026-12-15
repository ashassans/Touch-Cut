import React from 'react';
import {
  Crosshair,
  EyeOff,
  FileText,
  Highlighter,
  Plus,
  Trash2,
  ZoomIn,
} from 'lucide-react';
import type {
  AnnotationKind,
  ClipAnnotation,
  DocCardConfig,
  DocCardVariant,
  DocChartConfig,
  DocMapConfig,
  DocNewspaperConfig,
  DocSplitCompareConfig,
  DocTimelineBarConfig,
  MediaAsset,
  TimelineClip,
} from '../types/editor';
import {
  evaluateAnnotationAtTime,
  KEN_BURNS_PRESETS,
  upsertAnnotationKeyframe,
} from '../utils/docFeatures';

export const KenBurnsControls: React.FC<{
  clip: TimelineClip;
  onUpdateClip: (clipId: string, updater: (clip: TimelineClip) => TimelineClip) => void;
}> = ({ clip, onUpdateClip }) => {
  const active = clip.kenBurns || 'none';
  const intensity = clip.kenBurnsIntensity ?? 1;

  return (
    <div className="pt-3.5 border-t border-[#2E3138] space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium text-zinc-200 flex items-center gap-1.5">
          <ZoomIn className="w-3.5 h-3.5 text-[#00E5D1]" />
          <span>Ken Burns Auto Zoom</span>
        </span>
        {active !== 'none' && (
          <button
            type="button"
            onClick={() => onUpdateClip(clip.id, (c) => ({ ...c, kenBurns: 'none' }))}
            className="text-[10px] text-zinc-400 hover:text-red-400 cursor-pointer"
          >
            Off
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        {KEN_BURNS_PRESETS.map((kb) => (
          <button
            key={kb.id}
            type="button"
            onClick={() => onUpdateClip(clip.id, (c) => ({ ...c, kenBurns: kb.id }))}
            className={`min-h-7 py-1 px-2 rounded-md text-[10px] font-medium text-left leading-tight transition-colors cursor-pointer ${
              active === kb.id
                ? 'bg-[#00E5D1]/15 text-[#00E5D1] border border-[#00E5D1]/45'
                : 'bg-[#22252B] text-zinc-300 hover:bg-[#2A2E36]'
            }`}
          >
            {kb.label}
          </button>
        ))}
      </div>

      {active !== 'none' && (
        <div className="space-y-1 pt-1">
          <div className="flex justify-between text-[10px]">
            <span className="text-zinc-400">Motion Intensity</span>
            <span className="font-mono-num text-zinc-200">{Math.round(intensity * 100)}%</span>
          </div>
          <input
            type="range"
            aria-label="Ken Burns intensity"
            min={0.5}
            max={2}
            step={0.1}
            value={intensity}
            onChange={(e) =>
              onUpdateClip(clip.id, (c) => ({ ...c, kenBurnsIntensity: Number(e.target.value) }))
            }
            className="w-full tc-range"
          />
        </div>
      )}
    </div>
  );
};

export const AnnotationInspector: React.FC<{
  clip: TimelineClip;
  clipLocalTime: number;
  selectedAnnotationId: string | null;
  onSelectAnnotation: (id: string | null) => void;
  onAddAnnotation: (kind: AnnotationKind) => void;
  onUpdateClip: (clipId: string, updater: (clip: TimelineClip) => TimelineClip) => void;
}> = ({
  clip,
  clipLocalTime,
  selectedAnnotationId,
  onSelectAnnotation,
  onAddAnnotation,
  onUpdateClip,
}) => {
  const list = clip.annotations || [];
  const activeAnn = list.find((a) => a.id === selectedAnnotationId) || list[0] || null;

  const updateAnn = (annId: string, updater: (a: ClipAnnotation) => ClipAnnotation) => {
    onUpdateClip(clip.id, (c) => ({
      ...c,
      annotations: (c.annotations || []).map((a) => (a.id === annId ? updater(a) : a)),
    }));
  };

  const deleteAnn = (annId: string) => {
    onUpdateClip(clip.id, (c) => ({
      ...c,
      annotations: (c.annotations || []).filter((a) => a.id !== annId),
    }));
    if (selectedAnnotationId === annId) onSelectAnnotation(null);
  };

  const evaluated = activeAnn ? evaluateAnnotationAtTime(activeAnn, clipLocalTime) : null;

  return (
    <div className="pt-3.5 border-t border-[#2E3138] space-y-2.5">
      <div className="flex items-center justify-between gap-1">
        <span className="text-[11px] font-medium text-zinc-200">
          Highlight & Blur
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onAddAnnotation('highlight')}
            title="Add Yellow Highlighter"
            className="h-6 px-2 rounded-md bg-[#22252B] hover:bg-[#2A2E36] text-amber-300 text-[10px] font-medium flex items-center gap-1 cursor-pointer"
          >
            <Highlighter className="w-2.5 h-2.5" />
            <span>Mark</span>
          </button>
          <button
            type="button"
            onClick={() => onAddAnnotation('blur')}
            title="Add Face / Info Blur"
            className="h-6 px-2 rounded-md bg-[#22252B] hover:bg-[#2A2E36] text-zinc-200 text-[10px] font-medium flex items-center gap-1 cursor-pointer"
          >
            <EyeOff className="w-2.5 h-2.5 text-[#00E5D1]" />
            <span>Blur</span>
          </button>
          <button
            type="button"
            onClick={() => onAddAnnotation('pixelate')}
            title="Add Pixelate Redaction"
            className="h-6 px-2 rounded-md bg-[#22252B] hover:bg-[#2A2E36] text-zinc-200 text-[10px] font-medium cursor-pointer"
          >
            Pix
          </button>
        </div>
      </div>

      {list.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {list.map((ann) => {
            const isSel = activeAnn?.id === ann.id;
            return (
              <button
                key={ann.id}
                type="button"
                onClick={() => onSelectAnnotation(ann.id)}
                className={`px-2 py-1 rounded-md text-[10px] font-medium flex items-center gap-1 cursor-pointer ${
                  isSel
                    ? 'bg-[#00E5D1]/15 text-[#00E5D1] border border-[#00E5D1]/45'
                    : 'bg-[#22252B] text-zinc-300 hover:bg-[#2A2E36]'
                }`}
              >
                <span>{ann.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {activeAnn && evaluated && (
        <div className="space-y-2 pt-2 border-t border-[#2E3138]/80">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] text-zinc-400">
              {activeAnn.keyframes && activeAnn.keyframes.length > 0
                ? `${activeAnn.keyframes.length} track KF`
                : 'Drag box on preview to move'}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  updateAnn(activeAnn.id, (a) =>
                    upsertAnnotationKeyframe(a, clipLocalTime, evaluated)
                  )
                }
                title="Keyframe current box position at playhead to track moving faces/plates"
                className="h-6 px-2 rounded-md bg-[#22252B] hover:bg-[#2A2E36] text-amber-300 text-[10px] font-medium flex items-center gap-1 cursor-pointer"
              >
                <Crosshair className="w-2.5 h-2.5" />
                <span>Track @ {clipLocalTime.toFixed(1)}s</span>
              </button>
              <button
                type="button"
                onClick={() => deleteAnn(activeAnn.id)}
                aria-label="Remove annotation"
                className="p-1 text-zinc-400 hover:text-red-400 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-0.5">
              <div className="flex justify-between text-[10px] text-zinc-400">
                <span>Width</span>
                <span className="font-mono-num">{Math.round(evaluated.w * 100)}%</span>
              </div>
              <input
                type="range"
                aria-label="Annotation width"
                min={0.08}
                max={0.9}
                step={0.02}
                value={evaluated.w}
                onChange={(e) => {
                  const nextW = Number(e.target.value);
                  updateAnn(activeAnn.id, (a) =>
                    a.keyframes && a.keyframes.length > 0
                      ? upsertAnnotationKeyframe(a, clipLocalTime, { ...evaluated, w: nextW })
                      : { ...a, w: nextW }
                  );
                }}
                className="w-full tc-range"
              />
            </div>
            <div className="space-y-0.5">
              <div className="flex justify-between text-[10px] text-zinc-400">
                <span>Height</span>
                <span className="font-mono-num">{Math.round(evaluated.h * 100)}%</span>
              </div>
              <input
                type="range"
                aria-label="Annotation height"
                min={0.04}
                max={0.8}
                step={0.02}
                value={evaluated.h}
                onChange={(e) => {
                  const nextH = Number(e.target.value);
                  updateAnn(activeAnn.id, (a) =>
                    a.keyframes && a.keyframes.length > 0
                      ? upsertAnnotationKeyframe(a, clipLocalTime, { ...evaluated, h: nextH })
                      : { ...a, h: nextH }
                  );
                }}
                className="w-full tc-range"
              />
            </div>
          </div>

          <div className="space-y-0.5">
            <div className="flex justify-between text-[10px] text-zinc-400">
              <span>
                {activeAnn.kind === 'highlight'
                  ? 'Marker Opacity'
                  : activeAnn.kind === 'blur'
                    ? 'Blur Strength'
                    : 'Pixel Block Size'}
              </span>
              <span className="font-mono-num text-zinc-200">
                {activeAnn.kind === 'highlight'
                  ? `${Math.round((activeAnn.intensity ?? 0.44) * 100)}%`
                  : `${Math.round(activeAnn.intensity ?? 16)}px`}
              </span>
            </div>
            <input
              type="range"
              aria-label="Annotation intensity"
              min={activeAnn.kind === 'highlight' ? 0.2 : 6}
              max={activeAnn.kind === 'highlight' ? 0.75 : 36}
              step={activeAnn.kind === 'highlight' ? 0.05 : 2}
              value={activeAnn.intensity ?? (activeAnn.kind === 'highlight' ? 0.44 : 16)}
              onChange={(e) =>
                updateAnn(activeAnn.id, (a) => ({ ...a, intensity: Number(e.target.value) }))
              }
              className="w-full tc-range"
            />
          </div>
        </div>
      )}
    </div>
  );
};

export const DocCardControls: React.FC<{
  card: DocCardConfig;
  onChange: (patch: Partial<DocCardConfig>) => void;
}> = ({ card, onChange }) => {
  const variants: Array<{ id: DocCardVariant; label: string }> = [
    { id: 'lower-third-accent', label: 'Accent Bar' },
    { id: 'lower-third-glass', label: 'Glass Tag' },
    { id: 'lower-third-editorial', label: 'Editorial Serif' },
    { id: 'location-pin', label: 'Location Pin' },
    { id: 'date-stamp', label: 'Date Stamp' },
    { id: 'chapter-card', label: 'Chapter Card' },
  ];

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <label htmlFor="doc-card-primary" className="text-[11px] font-medium text-zinc-300 block">
          Primary Line (Name / Place / Year)
        </label>
        <input
          id="doc-card-primary"
          type="text"
          value={card.primaryText}
          onChange={(e) => onChange({ primaryText: e.target.value })}
          className="w-full h-8 rounded-lg bg-[#0F1114] border border-[#2E3138] focus:border-[#00E5D1] px-2.5 text-xs text-zinc-100 outline-none"
        />
      </div>

      <div className="space-y-1">
        <label htmlFor="doc-card-secondary" className="text-[11px] font-medium text-zinc-300 block">
          Secondary Line (Role / Subtitle / Date)
        </label>
        <input
          id="doc-card-secondary"
          type="text"
          value={card.secondaryText}
          onChange={(e) => onChange({ secondaryText: e.target.value })}
          className="w-full h-8 rounded-lg bg-[#0F1114] border border-[#2E3138] focus:border-[#00E5D1] px-2.5 text-xs text-zinc-100 outline-none"
        />
      </div>

      <div className="space-y-1.5">
        <span className="text-[11px] font-medium text-zinc-300 block">Template Style</span>
        <div className="grid grid-cols-2 gap-1.5">
          {variants.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => onChange({ variant: v.id })}
              className={`h-7 px-2 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                card.variant === v.id
                  ? 'bg-[#00E5D1]/15 text-[#00E5D1] border border-[#00E5D1]/45'
                  : 'bg-[#22252B] text-zinc-300 hover:bg-[#2A2E36]'
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="space-y-1">
          <span className="text-[11px] text-zinc-400 block">Position</span>
          <select
            aria-label="Card screen position"
            value={card.position}
            onChange={(e) => onChange({ position: e.target.value as DocCardConfig['position'] })}
            className="w-full h-7 rounded-lg bg-[#0F1114] border border-[#2E3138] px-2 text-[11px] text-zinc-100 outline-none"
          >
            <option value="bottom-left" className="bg-[#17191D]">Bottom Left</option>
            <option value="bottom-right" className="bg-[#17191D]">Bottom Right</option>
            <option value="top-left" className="bg-[#17191D]">Top Left</option>
            <option value="top-right" className="bg-[#17191D]">Top Right</option>
            <option value="center" className="bg-[#17191D]">Center</option>
          </select>
        </div>
        <div className="space-y-1">
          <span className="text-[11px] text-zinc-400 block">Accent Color</span>
          <div className="flex items-center gap-1.5 h-7">
            {['#3B82F6', '#38BDF8', '#F59E0B', '#FB7185', '#FFFFFF'].map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Card accent ${c}`}
                onClick={() => onChange({ accentColor: c })}
                className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                  card.accentColor === c
                    ? 'ring-2 ring-[#00E5D1] ring-offset-1 ring-offset-[#17191D] scale-105'
                    : 'ring-1 ring-[#2E3138]'
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export const DocMapControls: React.FC<{
  mapCfg: DocMapConfig;
  onChange: (patch: Partial<DocMapConfig>) => void;
}> = ({ mapCfg, onChange }) => {
  return (
    <div className="space-y-3 pt-3.5 border-t border-[#2E3138]">
      <div className="space-y-1">
        <label htmlFor="doc-map-title" className="text-[11px] font-medium text-zinc-300 block">
          Map Header Title
        </label>
        <input
          id="doc-map-title"
          type="text"
          value={mapCfg.title}
          onChange={(e) => onChange({ title: e.target.value })}
          className="w-full h-8 rounded-lg bg-[#0F1114] border border-[#2E3138] focus:border-[#00E5D1] px-2.5 text-xs text-zinc-100 outline-none"
        />
      </div>

      <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#0F1114] border border-[#2E3138]">
        {(
          [
            { id: 'dark-atlas', label: 'Dark Atlas' },
            { id: 'vintage-parchment', label: 'Parchment' },
            { id: 'blueprint', label: 'Blueprint' },
          ] as const
        ).map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => onChange({ style: s.id })}
            className={`h-7 rounded-md text-[10px] font-medium transition-colors cursor-pointer ${
              mapCfg.style === s.id
                ? 'bg-[#22252B] text-[#00E5D1]'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div className="space-y-2 pt-2 border-t border-[#2E3138]/80">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-zinc-200">Route Waypoints</span>
          <button
            type="button"
            onClick={() =>
              onChange({
                points: [
                  ...mapCfg.points,
                  { label: `Stop ${mapCfg.points.length + 1}`, x: 0.65, y: 0.5 },
                ],
              })
            }
            className="h-6 px-2 rounded-md bg-[#22252B] hover:bg-[#2A2E36] text-[10px] text-[#00E5D1] flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-2.5 h-2.5" />
            <span>Add Stop</span>
          </button>
        </div>

        <div className="space-y-2">
          {mapCfg.points.map((pt, idx) => (
            <div key={idx} className="py-2 border-t border-[#2E3138]/70 first:border-0 first:pt-0 space-y-1.5">
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={pt.label}
                  aria-label={`Waypoint ${idx + 1} label`}
                  onChange={(e) =>
                    onChange({
                      points: mapCfg.points.map((p, i) =>
                        i === idx ? { ...p, label: e.target.value } : p
                      ),
                    })
                  }
                  className="flex-1 h-7 rounded-md bg-[#0F1114] border border-[#2E3138] px-2 text-[11px] text-zinc-100 outline-none"
                />
                {mapCfg.points.length > 2 && (
                  <button
                    type="button"
                    onClick={() =>
                      onChange({ points: mapCfg.points.filter((_, i) => i !== idx) })
                    }
                    className="p-1 text-zinc-400 hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="range"
                  aria-label={`Waypoint ${idx + 1} X`}
                  min={0.1}
                  max={0.9}
                  step={0.02}
                  value={pt.x}
                  onChange={(e) =>
                    onChange({
                      points: mapCfg.points.map((p, i) =>
                        i === idx ? { ...p, x: Number(e.target.value) } : p
                      ),
                    })
                  }
                  className="w-full tc-range"
                />
                <input
                  type="range"
                  aria-label={`Waypoint ${idx + 1} Y`}
                  min={0.22}
                  max={0.85}
                  step={0.02}
                  value={pt.y}
                  onChange={(e) =>
                    onChange({
                      points: mapCfg.points.map((p, i) =>
                        i === idx ? { ...p, y: Number(e.target.value) } : p
                      ),
                    })
                  }
                  className="w-full tc-range"
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const DocTimelineBarControls: React.FC<{
  barCfg: DocTimelineBarConfig;
  onChange: (patch: Partial<DocTimelineBarConfig>) => void;
}> = ({ barCfg, onChange }) => {
  return (
    <div className="space-y-3 pt-3.5 border-t border-[#2E3138]">
      <div className="space-y-1">
        <label htmlFor="doc-tbar-title" className="text-[11px] font-medium text-zinc-300 block">
          Timeline Title
        </label>
        <input
          id="doc-tbar-title"
          type="text"
          value={barCfg.title}
          onChange={(e) => onChange({ title: e.target.value })}
          className="w-full h-8 rounded-lg bg-[#0F1114] border border-[#2E3138] focus:border-[#00E5D1] px-2.5 text-xs text-zinc-100 outline-none"
        />
      </div>

      <div className="space-y-2 pt-2 border-t border-[#2E3138]/80">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-zinc-200">Milestones</span>
          <button
            type="button"
            onClick={() =>
              onChange({
                milestones: [...barCfg.milestones, { year: '2026', label: 'Milestone' }],
              })
            }
            className="h-6 px-2 rounded-md bg-[#22252B] hover:bg-[#2A2E36] text-[10px] text-[#00E5D1] flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-2.5 h-2.5" />
            <span>Add Year</span>
          </button>
        </div>

        <div className="space-y-1.5">
          {barCfg.milestones.map((m, idx) => (
            <div key={idx} className="flex items-center gap-1.5">
              <input
                type="text"
                value={m.year}
                aria-label={`Milestone ${idx + 1} year`}
                onChange={(e) =>
                  onChange({
                    milestones: barCfg.milestones.map((item, i) =>
                      i === idx ? { ...item, year: e.target.value } : item
                    ),
                  })
                }
                className="w-16 h-7 rounded-md bg-[#0F1114] border border-[#2E3138] px-2 text-[11px] font-mono-num text-[#00E5D1] outline-none"
              />
              <input
                type="text"
                value={m.label}
                aria-label={`Milestone ${idx + 1} label`}
                onChange={(e) =>
                  onChange({
                    milestones: barCfg.milestones.map((item, i) =>
                      i === idx ? { ...item, label: e.target.value } : item
                    ),
                  })
                }
                className="flex-1 h-7 rounded-md bg-[#0F1114] border border-[#2E3138] px-2 text-[11px] text-zinc-100 outline-none"
              />
              {barCfg.milestones.length > 2 && (
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      milestones: barCfg.milestones.filter((_, i) => i !== idx),
                    })
                  }
                  className="p-1 text-zinc-400 hover:text-red-400 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const StoryNoteControl: React.FC<{
  clip: TimelineClip;
  onUpdateClip: (clipId: string, updater: (clip: TimelineClip) => TimelineClip) => void;
}> = ({ clip, onUpdateClip }) => (
  <div className="pt-3.5 border-t border-[#2E3138] space-y-1.5">
    <label htmlFor={`story-note-${clip.id}`} className="text-[11px] font-medium text-zinc-300 flex items-center gap-1.5">
      <FileText className="w-3.5 h-3.5 text-amber-400" />
      <span>Clip Story Note</span>
    </label>
    <textarea
      id={`story-note-${clip.id}`}
      rows={2}
      value={clip.storyNote || ''}
      onChange={(e) =>
        onUpdateClip(clip.id, (c) => ({ ...c, storyNote: e.target.value }))
      }
      placeholder="Interview quote, archive source citation, or edit note..."
      className="w-full rounded-lg bg-[#0F1114] border border-[#2E3138] focus:border-[#00E5D1] p-2.5 text-[11px] text-zinc-100 placeholder:text-zinc-500 outline-none resize-none"
    />
  </div>
);

export const DocChartControls: React.FC<{
  chartCfg: DocChartConfig;
  onChange: (patch: Partial<DocChartConfig>) => void;
}> = ({ chartCfg, onChange }) => {
  const accentColors = ['#3B82F6', '#38BDF8', '#F59E0B', '#10B981', '#FB7185', '#FFFFFF'];

  return (
    <div className="space-y-3 pt-3.5 border-t border-[#2E3138]">
      <div className="space-y-1">
        <span className="text-xs font-medium text-zinc-200 block">Chart Type</span>
        <div className="grid grid-cols-3 gap-1 p-0.5 rounded-md bg-[#0F1114] border border-[#2E3138]">
          {(
            [
              { id: 'counter', label: 'Counter' },
              { id: 'bar-chart', label: 'Bars' },
              { id: 'line-trend', label: 'Trend' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onChange({ mode: m.id })}
              className={`h-7 rounded text-xs font-medium transition-colors cursor-pointer ${
                chartCfg.mode === m.id
                  ? 'bg-[#22252B] text-[#00E5D1]'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1">
        <span className="text-xs font-medium text-zinc-200 block">Card Theme</span>
        <div className="grid grid-cols-3 gap-1 p-0.5 rounded-md bg-[#0F1114] border border-[#2E3138]">
          {(
            [
              { id: 'dark-glass', label: 'Dark Glass' },
              { id: 'editorial-light', label: 'Editorial' },
              { id: 'blueprint', label: 'Blueprint' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onChange({ theme: t.id })}
              className={`h-7 rounded text-xs font-medium transition-colors cursor-pointer ${
                chartCfg.theme === t.id
                  ? 'bg-[#22252B] text-[#00E5D1]'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1">
        <label htmlFor="doc-chart-title" className="text-xs font-medium text-zinc-300 block">
          Chart / Stat Title
        </label>
        <input
          id="doc-chart-title"
          type="text"
          value={chartCfg.title}
          onChange={(e) => onChange({ title: e.target.value })}
          className="w-full h-8 rounded-md bg-[#0F1114] border border-[#2E3138] focus:border-[#00E5D1] px-2.5 text-xs text-white outline-none"
        />
      </div>

      <div className="space-y-1">
        <label htmlFor="doc-chart-subtitle" className="text-xs font-medium text-zinc-300 block">
          Subtitle / Unit Note
        </label>
        <input
          id="doc-chart-subtitle"
          type="text"
          value={chartCfg.subtitle}
          onChange={(e) => onChange({ subtitle: e.target.value })}
          className="w-full h-8 rounded-md bg-[#0F1114] border border-[#2E3138] focus:border-[#00E5D1] px-2.5 text-xs text-white outline-none"
        />
      </div>

      {chartCfg.mode === 'counter' ? (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label htmlFor="doc-chart-start" className="text-[11px] text-zinc-400 block">
                Start Value
              </label>
              <input
                id="doc-chart-start"
                type="number"
                value={chartCfg.startValue}
                onChange={(e) => onChange({ startValue: Number(e.target.value) || 0 })}
                className="w-full h-8 rounded-md bg-[#0F1114] border border-[#2E3138] focus:border-[#00E5D1] px-2 text-xs tabular-nums text-white outline-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="doc-chart-target" className="text-[11px] text-zinc-400 block">
                Target Value
              </label>
              <input
                id="doc-chart-target"
                type="number"
                step="any"
                value={chartCfg.value}
                onChange={(e) => onChange({ value: Number(e.target.value) || 0 })}
                className="w-full h-8 rounded-md bg-[#0F1114] border border-[#2E3138] focus:border-[#00E5D1] px-2 text-xs tabular-nums text-white outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <label htmlFor="doc-chart-prefix" className="text-[11px] text-zinc-400 block">
                Prefix
              </label>
              <input
                id="doc-chart-prefix"
                type="text"
                value={chartCfg.prefix}
                onChange={(e) => onChange({ prefix: e.target.value })}
                placeholder="+$"
                className="w-full h-7 rounded-md bg-[#0F1114] border border-[#2E3138] px-2 text-xs text-white outline-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="doc-chart-suffix" className="text-[11px] text-zinc-400 block">
                Suffix
              </label>
              <input
                id="doc-chart-suffix"
                type="text"
                value={chartCfg.suffix}
                onChange={(e) => onChange({ suffix: e.target.value })}
                placeholder="% / M"
                className="w-full h-7 rounded-md bg-[#0F1114] border border-[#2E3138] px-2 text-xs text-white outline-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="doc-chart-decimals" className="text-[11px] text-zinc-400 block">
                Decimals
              </label>
              <select
                id="doc-chart-decimals"
                value={chartCfg.decimals}
                onChange={(e) => onChange({ decimals: Number(e.target.value) || 0 })}
                className="w-full h-7 rounded-md bg-[#0F1114] border border-[#2E3138] px-2 text-xs text-white outline-none"
              >
                <option value={0} className="bg-[#17191D]">0</option>
                <option value={1} className="bg-[#17191D]">1</option>
                <option value={2} className="bg-[#17191D]">2</option>
              </select>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-2 pt-2 border-t border-[#2E3138]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-200">Data Points</span>
            <button
              type="button"
              onClick={() =>
                onChange({
                  items: [
                    ...(chartCfg.items || []),
                    { label: `Item ${(chartCfg.items?.length || 0) + 1}`, value: 50 },
                  ],
                })
              }
              className="h-6 px-2 rounded-md bg-[#22252B] hover:bg-[#2A2E36] text-[11px] text-[#00E5D1] flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Add</span>
            </button>
          </div>
          <div className="space-y-1.5">
            {(chartCfg.items || []).map((it, idx) => (
              <div key={idx} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={it.label}
                  aria-label={`Chart item ${idx + 1} label`}
                  onChange={(e) =>
                    onChange({
                      items: chartCfg.items.map((row, i) =>
                        i === idx ? { ...row, label: e.target.value } : row
                      ),
                    })
                  }
                  className="flex-1 h-7 rounded-md bg-[#0F1114] border border-[#2E3138] px-2 text-xs text-white outline-none"
                />
                <input
                  type="number"
                  value={it.value}
                  aria-label={`Chart item ${idx + 1} value`}
                  onChange={(e) =>
                    onChange({
                      items: chartCfg.items.map((row, i) =>
                        i === idx ? { ...row, value: Number(e.target.value) || 0 } : row
                      ),
                    })
                  }
                  className="w-20 h-7 rounded-md bg-[#0F1114] border border-[#2E3138] px-2 text-xs tabular-nums text-[#00E5D1] outline-none"
                />
                {chartCfg.items.length > 2 && (
                  <button
                    type="button"
                    onClick={() =>
                      onChange({ items: chartCfg.items.filter((_, i) => i !== idx) })
                    }
                    className="p-1 text-zinc-500 hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-1">
        <span className="text-xs text-zinc-400 block">Accent Color</span>
        <div className="flex items-center gap-1.5">
          {accentColors.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Chart accent ${c}`}
              onClick={() => onChange({ accentColor: c })}
              className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                chartCfg.accentColor === c
                  ? 'ring-2 ring-[#00E5D1] ring-offset-1 ring-offset-[#17191D] scale-105'
                  : 'ring-1 ring-[#2E3138]'
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </div>
    </div>
  );
};

export const DocNewspaperControls: React.FC<{
  newsCfg: DocNewspaperConfig;
  onChange: (patch: Partial<DocNewspaperConfig>) => void;
}> = ({ newsCfg, onChange }) => {
  const hlColors = ['#FACC15', '#38BDF8', '#FB7185', '#4ADE80'];

  return (
    <div className="space-y-3 pt-3.5 border-t border-[#2E3138]">
      <div className="space-y-1">
        <span className="text-xs font-medium text-zinc-200 block">Document Paper Style</span>
        <div className="grid grid-cols-3 gap-1 p-0.5 rounded-md bg-[#0F1114] border border-[#2E3138]">
          {(
            [
              { id: 'aged-newsprint', label: 'Newsprint' },
              { id: 'clean-editorial', label: 'Editorial' },
              { id: 'classified-memo', label: 'Memo' },
            ] as const
          ).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => onChange({ paperStyle: st.id })}
              className={`h-7 rounded text-xs font-medium transition-colors cursor-pointer ${
                newsCfg.paperStyle === st.id
                  ? 'bg-[#22252B] text-[#00E5D1]'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <label htmlFor="doc-news-pub" className="text-[11px] text-zinc-400 block">
            Publication
          </label>
          <input
            id="doc-news-pub"
            type="text"
            value={newsCfg.publication}
            onChange={(e) => onChange({ publication: e.target.value })}
            className="w-full h-7 rounded-md bg-[#0F1114] border border-[#2E3138] px-2 text-xs text-white outline-none"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="doc-news-date" className="text-[11px] text-zinc-400 block">
            Date / Issue
          </label>
          <input
            id="doc-news-date"
            type="text"
            value={newsCfg.date}
            onChange={(e) => onChange({ date: e.target.value })}
            className="w-full h-7 rounded-md bg-[#0F1114] border border-[#2E3138] px-2 text-xs text-white outline-none"
          />
        </div>
      </div>

      <div className="space-y-1">
        <label htmlFor="doc-news-headline" className="text-xs font-medium text-zinc-300 block">
          Headline
        </label>
        <input
          id="doc-news-headline"
          type="text"
          value={newsCfg.headline}
          onChange={(e) => onChange({ headline: e.target.value })}
          className="w-full h-8 rounded-md bg-[#0F1114] border border-[#2E3138] focus:border-[#00E5D1] px-2.5 text-xs text-white outline-none"
        />
      </div>

      <div className="space-y-1">
        <label htmlFor="doc-news-quote" className="text-xs font-medium text-zinc-300 block">
          Highlighted Quote (Animated Marker)
        </label>
        <textarea
          id="doc-news-quote"
          rows={2}
          value={newsCfg.highlightQuote}
          onChange={(e) => onChange({ highlightQuote: e.target.value })}
          className="w-full rounded-md bg-[#0F1114] border border-[#2E3138] focus:border-[#00E5D1] p-2 text-xs text-white outline-none resize-none"
        />
      </div>

      <div className="space-y-1">
        <label htmlFor="doc-news-body" className="text-xs font-medium text-zinc-300 block">
          Supporting Column Text
        </label>
        <textarea
          id="doc-news-body"
          rows={2}
          value={newsCfg.bodySnippet}
          onChange={(e) => onChange({ bodySnippet: e.target.value })}
          className="w-full rounded-md bg-[#0F1114] border border-[#2E3138] focus:border-[#00E5D1] p-2 text-xs text-white outline-none resize-none"
        />
      </div>

      <div className="space-y-1">
        <label htmlFor="doc-news-source" className="text-[11px] text-zinc-400 block">
          Archive Source Citation
        </label>
        <input
          id="doc-news-source"
          type="text"
          value={newsCfg.sourceTag}
          onChange={(e) => onChange({ sourceTag: e.target.value })}
          className="w-full h-7 rounded-md bg-[#0F1114] border border-[#2E3138] px-2 text-xs text-white outline-none"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <div className="flex justify-between text-[11px] text-zinc-400">
            <span>Zoom In</span>
            <span className="tabular-nums text-zinc-200">{Math.round((newsCfg.zoomIntensity ?? 1.2) * 100)}%</span>
          </div>
          <input
            type="range"
            aria-label="Newspaper zoom intensity"
            min={1}
            max={1.45}
            step={0.02}
            value={newsCfg.zoomIntensity ?? 1.2}
            onChange={(e) => onChange({ zoomIntensity: Number(e.target.value) })}
            className="w-full tc-range"
          />
        </div>
        <div className="space-y-1">
          <div className="flex justify-between text-[11px] text-zinc-400">
            <span>Tilt</span>
            <span className="tabular-nums text-zinc-200">{(newsCfg.tiltDeg ?? 0).toFixed(1)}°</span>
          </div>
          <input
            type="range"
            aria-label="Newspaper tilt degrees"
            min={-6}
            max={6}
            step={0.5}
            value={newsCfg.tiltDeg ?? 0}
            onChange={(e) => onChange({ tiltDeg: Number(e.target.value) })}
            className="w-full tc-range"
          />
        </div>
      </div>

      <div className="space-y-1">
        <span className="text-[11px] text-zinc-400 block">Marker Highlight Color</span>
        <div className="flex items-center gap-1.5">
          {hlColors.map((col) => (
            <button
              key={col}
              type="button"
              aria-label={`Highlight color ${col}`}
              onClick={() => onChange({ highlightColor: col })}
              className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                newsCfg.highlightColor === col
                  ? 'ring-2 ring-[#00E5D1] ring-offset-1 ring-offset-[#17191D] scale-105'
                  : 'ring-1 ring-[#2E3138]'
              }`}
              style={{ backgroundColor: col }}
            />
          ))}
        </div>
      </div>
    </div>
  );
};

export const DocSplitCompareControls: React.FC<{
  clip: TimelineClip;
  splitCfg: DocSplitCompareConfig;
  visualAssets: MediaAsset[];
  onChange: (patch: Partial<DocSplitCompareConfig>) => void;
  onChangePrimaryMedia: (mediaId: string | undefined) => void;
}> = ({ clip, splitCfg, visualAssets, onChange, onChangePrimaryMedia }) => {
  return (
    <div className="space-y-3 pt-3.5 border-t border-[#2E3138]">
      <div className="space-y-1">
        <span className="text-xs font-medium text-zinc-200 block">Comparison Mode</span>
        <div className="grid grid-cols-2 gap-1 p-0.5 rounded-md bg-[#0F1114] border border-[#2E3138]">
          {(
            [
              { id: 'grade-vs-raw', label: 'Before / After Grade' },
              { id: 'two-clips', label: 'Two Footages' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onChange({ compareMode: m.id })}
              className={`h-7 rounded text-xs font-medium transition-colors cursor-pointer ${
                splitCfg.compareMode === m.id
                  ? 'bg-[#22252B] text-[#00E5D1]'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1">
        <span className="text-xs font-medium text-zinc-200 block">Split Layout</span>
        <div className="grid grid-cols-3 gap-1 p-0.5 rounded-md bg-[#0F1114] border border-[#2E3138]">
          {(
            [
              { id: 'vertical-wipe', label: 'Wipe' },
              { id: 'horizontal-split', label: 'Side / Side' },
              { id: 'top-bottom', label: 'Top / Bot' },
            ] as const
          ).map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => onChange({ layout: l.id })}
              className={`h-7 rounded text-xs font-medium transition-colors cursor-pointer ${
                splitCfg.layout === l.id
                  ? 'bg-[#22252B] text-[#00E5D1]'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <div className="space-y-1">
          <label htmlFor="split-media-a" className="text-[11px] text-zinc-400 block">
            Left / Top Footage (A)
          </label>
          <select
            id="split-media-a"
            value={clip.mediaId || ''}
            onChange={(e) => onChangePrimaryMedia(e.target.value || undefined)}
            className="w-full h-7 rounded-md bg-[#0F1114] border border-[#2E3138] px-2 text-xs text-zinc-200 outline-none cursor-pointer"
          >
            <option value="" className="bg-[#17191D]">Use underlying main track</option>
            {visualAssets.map((a) => (
              <option key={a.id} value={a.id} className="bg-[#17191D]">
                {a.name}
              </option>
            ))}
          </select>
        </div>

        {splitCfg.compareMode === 'two-clips' && (
          <div className="space-y-1">
            <label htmlFor="split-media-b" className="text-[11px] text-zinc-400 block">
              Right / Bottom Footage (B)
            </label>
            <select
              id="split-media-b"
              value={splitCfg.secondaryMediaId || ''}
              onChange={(e) => onChange({ secondaryMediaId: e.target.value || undefined })}
              className="w-full h-7 rounded-md bg-[#0F1114] border border-[#2E3138] px-2 text-xs text-zinc-200 outline-none cursor-pointer"
            >
              <option value="" className="bg-[#17191D]">Select second footage...</option>
              {visualAssets.map((a) => (
                <option key={a.id} value={a.id} className="bg-[#17191D]">
                  {a.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="space-y-1">
        <div className="flex justify-between text-[11px] text-zinc-400">
          <span>Split Position</span>
          <span className="tabular-nums text-zinc-200">
            {Math.round((splitCfg.splitPosition ?? 0.5) * 100)}%
          </span>
        </div>
        <input
          type="range"
          aria-label="Split comparison position"
          min={0.1}
          max={0.9}
          step={0.01}
          value={splitCfg.splitPosition ?? 0.5}
          onChange={(e) => onChange({ splitPosition: Number(e.target.value) })}
          className="w-full tc-range"
        />
      </div>

      <button
        type="button"
        onClick={() => onChange({ animateWipe: !splitCfg.animateWipe })}
        className="w-full h-8 px-2.5 rounded-md bg-[#0F1114] border border-[#2E3138] flex items-center justify-between text-xs text-zinc-200 cursor-pointer"
      >
        <span>Animate Wipe Reveal</span>
        <span
          className={`w-7 h-4 rounded-full p-0.5 flex items-center transition-colors ${
            splitCfg.animateWipe ? 'bg-[#00E5D1]' : 'bg-[#2E3138]'
          }`}
        >
          <span
            className={`w-3 h-3 rounded-full bg-white transition-transform ${
              splitCfg.animateWipe ? 'translate-x-3' : 'translate-x-0'
            }`}
          />
        </span>
      </button>

      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <label htmlFor="split-label-left" className="text-[11px] text-zinc-400 block">
            Left / Top Badge
          </label>
          <input
            id="split-label-left"
            type="text"
            value={splitCfg.leftLabel}
            onChange={(e) => onChange({ leftLabel: e.target.value })}
            className="w-full h-7 rounded-md bg-[#0F1114] border border-[#2E3138] px-2 text-xs text-white outline-none"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="split-label-right" className="text-[11px] text-zinc-400 block">
            Right / Bot Badge
          </label>
          <input
            id="split-label-right"
            type="text"
            value={splitCfg.rightLabel}
            onChange={(e) => onChange({ rightLabel: e.target.value })}
            className="w-full h-7 rounded-md bg-[#0F1114] border border-[#2E3138] px-2 text-xs text-white outline-none"
          />
        </div>
      </div>
    </div>
  );
};

