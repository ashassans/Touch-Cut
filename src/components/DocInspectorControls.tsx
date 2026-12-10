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
  DocMapConfig,
  DocTimelineBarConfig,
  KenBurnsPreset,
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
    <div className="pt-3.5 border-t border-white/[0.05] space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium text-neutral-200 flex items-center gap-1.5">
          <ZoomIn className="w-3.5 h-3.5 text-[#00E5F5]" />
          <span>Ken Burns Auto Zoom</span>
        </span>
        {active !== 'none' && (
          <button
            type="button"
            onClick={() => onUpdateClip(clip.id, (c) => ({ ...c, kenBurns: 'none' }))}
            className="text-[10px] text-neutral-400 hover:text-rose-400 cursor-pointer"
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
            className={`h-7 px-2 rounded-md text-[10px] font-medium text-left truncate transition-colors cursor-pointer ${
              active === kb.id
                ? 'bg-[#112F33] text-[#00E5F5]'
                : 'bg-[#222225] text-neutral-300 hover:bg-[#2A2A2D]'
            }`}
          >
            {kb.label}
          </button>
        ))}
      </div>

      {active !== 'none' && (
        <div className="space-y-1 pt-1">
          <div className="flex justify-between text-[10px]">
            <span className="text-neutral-400">Motion Intensity</span>
            <span className="font-mono-num text-neutral-200">{Math.round(intensity * 100)}%</span>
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
    <div className="pt-3.5 border-t border-white/[0.05] space-y-2.5">
      <div className="flex items-center justify-between gap-1">
        <span className="text-[11px] font-medium text-neutral-200">
          Highlight & Blur
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onAddAnnotation('highlight')}
            title="Add Yellow Highlighter"
            className="h-6 px-2 rounded-md bg-[#222225] hover:bg-[#2A2A2D] text-amber-300 text-[10px] font-medium flex items-center gap-1 cursor-pointer"
          >
            <Highlighter className="w-2.5 h-2.5" />
            <span>Mark</span>
          </button>
          <button
            type="button"
            onClick={() => onAddAnnotation('blur')}
            title="Add Face / Info Blur"
            className="h-6 px-2 rounded-md bg-[#222225] hover:bg-[#2A2A2D] text-neutral-200 text-[10px] font-medium flex items-center gap-1 cursor-pointer"
          >
            <EyeOff className="w-2.5 h-2.5 text-[#00E5F5]" />
            <span>Blur</span>
          </button>
          <button
            type="button"
            onClick={() => onAddAnnotation('pixelate')}
            title="Add Pixelate Redaction"
            className="h-6 px-2 rounded-md bg-[#222225] hover:bg-[#2A2A2D] text-neutral-200 text-[10px] font-medium cursor-pointer"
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
                    ? 'bg-[#112F33] text-[#00E5F5]'
                    : 'bg-[#222225] text-neutral-300 hover:bg-[#2A2A2D]'
                }`}
              >
                <span>{ann.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {activeAnn && evaluated && (
        <div className="space-y-2 pt-2 border-t border-white/[0.04]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] text-neutral-400">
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
                className="h-6 px-2 rounded-md bg-[#222225] hover:bg-[#2A2A2D] text-[#FDE047] text-[10px] font-medium flex items-center gap-1 cursor-pointer"
              >
                <Crosshair className="w-2.5 h-2.5" />
                <span>Track @ {clipLocalTime.toFixed(1)}s</span>
              </button>
              <button
                type="button"
                onClick={() => deleteAnn(activeAnn.id)}
                aria-label="Remove annotation"
                className="p-1 text-neutral-400 hover:text-rose-400 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-0.5">
              <div className="flex justify-between text-[10px] text-neutral-400">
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
              <div className="flex justify-between text-[10px] text-neutral-400">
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
            <div className="flex justify-between text-[10px] text-neutral-400">
              <span>
                {activeAnn.kind === 'highlight'
                  ? 'Marker Opacity'
                  : activeAnn.kind === 'blur'
                    ? 'Blur Strength'
                    : 'Pixel Block Size'}
              </span>
              <span className="font-mono-num text-neutral-200">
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
        <label htmlFor="doc-card-primary" className="text-[11px] font-medium text-neutral-300 block">
          Primary Line (Name / Place / Year)
        </label>
        <input
          id="doc-card-primary"
          type="text"
          value={card.primaryText}
          onChange={(e) => onChange({ primaryText: e.target.value })}
          className="w-full h-8 rounded-lg bg-[#121213] border border-white/[0.06] focus:border-[#00E5F5] px-2.5 text-xs text-white outline-none"
        />
      </div>

      <div className="space-y-1">
        <label htmlFor="doc-card-secondary" className="text-[11px] font-medium text-neutral-300 block">
          Secondary Line (Role / Subtitle / Date)
        </label>
        <input
          id="doc-card-secondary"
          type="text"
          value={card.secondaryText}
          onChange={(e) => onChange({ secondaryText: e.target.value })}
          className="w-full h-8 rounded-lg bg-[#121213] border border-white/[0.06] focus:border-[#00E5F5] px-2.5 text-xs text-white outline-none"
        />
      </div>

      <div className="space-y-1.5">
        <span className="text-[11px] font-medium text-neutral-300 block">Template Style</span>
        <div className="grid grid-cols-2 gap-1.5">
          {variants.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => onChange({ variant: v.id })}
              className={`h-7 px-2 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                card.variant === v.id
                  ? 'bg-[#112F33] text-[#00E5F5]'
                  : 'bg-[#222225] text-neutral-300 hover:bg-[#2A2A2D]'
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="space-y-1">
          <span className="text-[11px] text-neutral-400 block">Position</span>
          <select
            aria-label="Card screen position"
            value={card.position}
            onChange={(e) => onChange({ position: e.target.value as DocCardConfig['position'] })}
            className="w-full h-7 rounded-lg bg-[#121213] border border-white/[0.06] px-2 text-[11px] text-white outline-none"
          >
            <option value="bottom-left" className="bg-[#161617]">Bottom Left</option>
            <option value="bottom-right" className="bg-[#161617]">Bottom Right</option>
            <option value="top-left" className="bg-[#161617]">Top Left</option>
            <option value="top-right" className="bg-[#161617]">Top Right</option>
            <option value="center" className="bg-[#161617]">Center</option>
          </select>
        </div>
        <div className="space-y-1">
          <span className="text-[11px] text-neutral-400 block">Accent Color</span>
          <div className="flex items-center gap-1.5 h-7">
            {['#00E5F5', '#F59E0B', '#38BDF8', '#FB7185', '#FFFFFF'].map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Card accent ${c}`}
                onClick={() => onChange({ accentColor: c })}
                className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                  card.accentColor === c
                    ? 'ring-2 ring-white ring-offset-1 ring-offset-[#161617] scale-105'
                    : 'ring-1 ring-white/15'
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
    <div className="space-y-3 pt-3.5 border-t border-white/[0.05]">
      <div className="space-y-1">
        <label htmlFor="doc-map-title" className="text-[11px] font-medium text-neutral-300 block">
          Map Header Title
        </label>
        <input
          id="doc-map-title"
          type="text"
          value={mapCfg.title}
          onChange={(e) => onChange({ title: e.target.value })}
          className="w-full h-8 rounded-lg bg-[#121213] border border-white/[0.06] focus:border-[#00E5F5] px-2.5 text-xs text-white outline-none"
        />
      </div>

      <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#121213]">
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
                ? 'bg-[#2A2A2D] text-white'
                : 'text-neutral-400 hover:text-neutral-200'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div className="space-y-2 pt-2 border-t border-white/[0.04]">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-neutral-200">Route Waypoints</span>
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
            className="h-6 px-2 rounded-md bg-[#222225] hover:bg-[#2A2A2D] text-[10px] text-[#00E5F5] flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-2.5 h-2.5" />
            <span>Add Stop</span>
          </button>
        </div>

        <div className="space-y-2">
          {mapCfg.points.map((pt, idx) => (
            <div key={idx} className="py-2 border-t border-white/[0.04] first:border-0 first:pt-0 space-y-1.5">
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
                  className="flex-1 h-7 rounded-md bg-[#121213] border border-white/[0.06] px-2 text-[11px] text-white outline-none"
                />
                {mapCfg.points.length > 2 && (
                  <button
                    type="button"
                    onClick={() =>
                      onChange({ points: mapCfg.points.filter((_, i) => i !== idx) })
                    }
                    className="p-1 text-neutral-500 hover:text-rose-400 cursor-pointer"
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
    <div className="space-y-3 pt-3.5 border-t border-white/[0.05]">
      <div className="space-y-1">
        <label htmlFor="doc-tbar-title" className="text-[11px] font-medium text-neutral-300 block">
          Timeline Title
        </label>
        <input
          id="doc-tbar-title"
          type="text"
          value={barCfg.title}
          onChange={(e) => onChange({ title: e.target.value })}
          className="w-full h-8 rounded-lg bg-[#121213] border border-white/[0.06] focus:border-[#00E5F5] px-2.5 text-xs text-white outline-none"
        />
      </div>

      <div className="space-y-2 pt-2 border-t border-white/[0.04]">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-neutral-200">Milestones</span>
          <button
            type="button"
            onClick={() =>
              onChange({
                milestones: [...barCfg.milestones, { year: '2026', label: 'Milestone' }],
              })
            }
            className="h-6 px-2 rounded-md bg-[#222225] hover:bg-[#2A2A2D] text-[10px] text-[#00E5F5] flex items-center gap-1 cursor-pointer"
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
                className="w-16 h-7 rounded-md bg-[#121213] border border-white/[0.06] px-2 text-[11px] font-mono-num text-[#00E5F5] outline-none"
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
                className="flex-1 h-7 rounded-md bg-[#121213] border border-white/[0.06] px-2 text-[11px] text-white outline-none"
              />
              {barCfg.milestones.length > 2 && (
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      milestones: barCfg.milestones.filter((_, i) => i !== idx),
                    })
                  }
                  className="p-1 text-neutral-500 hover:text-rose-400 cursor-pointer"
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
  <div className="pt-3.5 border-t border-white/[0.05] space-y-1.5">
    <label htmlFor={`story-note-${clip.id}`} className="text-[11px] font-medium text-neutral-300 flex items-center gap-1.5">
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
      className="w-full rounded-lg bg-[#121213] border border-white/[0.06] focus:border-[#00E5F5] p-2.5 text-[11px] text-white placeholder:text-neutral-500 outline-none resize-none"
    />
  </div>
);
