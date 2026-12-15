import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type {
  AnnotationKind,
  AspectRatio,
  CustomTransitionConfig,
  EffectPresetId,
  FilterPresetId,
  KeyframeEasing,
  KeyframeProperty,
  MediaAsset,
  ProjectDocument,
  TextAnimation,
  TextStyle,
  TimelineClip,
  TransitionType,
} from '../types/editor';
import { FILTER_PRESETS } from '../utils/compositor';
import {
  applyEasing,
  evaluateClipTransformAtTime,
  evaluateKeyframeProperty,
  getAllClipKeyframeTimes,
  hasKeyframeNear,
  removeKeyframeAt,
  upsertKeyframe,
} from '../utils/keyframes';
import { createDefaultAdjustments, createDefaultCustomTransition } from '../utils/timeline';
import type { SilenceCutSummary, SilenceRemovalOptions } from '../utils/silenceRemoval';
import { getUiCopy, type UiLocale } from '../utils/uiLocale';
import { AudioDspControls } from './AudioDspControls';
import { ColorGradingControls } from './ColorGradingControls';
import {
  AnnotationInspector,
  DocCardControls,
  DocChartControls,
  DocMapControls,
  DocNewspaperControls,
  DocSplitCompareControls,
  DocTimelineBarControls,
  KenBurnsControls,
  StoryNoteControl,
} from './DocInspectorControls';
import { SpeedRampControls } from './SpeedRampControls';
import { TextStyleControls } from './TextStyleControls';
import { TransformControls } from './TransformControls';
import { SliderNumberInput } from './ui/SliderNumberInput';
import { VideoBlendMaskChromaControls } from './VideoBlendMaskChromaControls';

export type InspectorTabId = 'basic' | 'animation' | 'adjust' | 'speed' | 'mask' | 'audio';

interface InspectorPanelProps {
  project: ProjectDocument;
  playheadTime: number;
  selectedClip: TimelineClip | null;
  selectedMedia: MediaAsset | null;
  mediaAssets?: MediaAsset[];
  selectedAnnotationId: string | null;
  panelWidth?: number;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onExpandDrawer?: () => void;
  onSelectAnnotation: (id: string | null) => void;
  onAddAnnotation: (kind: AnnotationKind) => void;
  onUpdateClip: (clipId: string, updater: (clip: TimelineClip) => TimelineClip) => void;
  onDeleteClip: (clipId: string) => void;
  onUpdateProject: (updater: (proj: ProjectDocument) => ProjectDocument) => void;
  onAutoSyncAudio: (audioClipId: string, mode: 'cuts-to-beats' | 'audio-to-first-cut') => void;
  onApplyJCutLCut: (clipId: string, leadSec: number, trailSec: number) => void;
  onLoudnessMatchClip: (clipId: string) => void;
  onRemoveSilences?: (clipId: string, opts: SilenceRemovalOptions) => Promise<void> | void;
  onPreviewSilences?: (
    clipId: string,
    opts: SilenceRemovalOptions
  ) => Promise<SilenceCutSummary | null> | SilenceCutSummary | null;
  onSeek?: (timeSec: number) => void;
  compactMobile?: boolean;
  overlayDrawer?: boolean;
  uiLocale?: UiLocale;
}

const TRANSITIONS: Array<{ id: TransitionType; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'fade', label: 'Fade' },
  { id: 'cross-dissolve', label: 'Cross Dissolve' },
  { id: 'fade-gold', label: 'Warm Gold' },
  { id: 'slide-left', label: 'Slide Left' },
  { id: 'slide-right', label: 'Slide Right' },
  { id: 'slide-up', label: 'Slide Up' },
  { id: 'wipe-right', label: 'Wipe Right' },
  { id: 'iris-in', label: 'Iris Reveal' },
  { id: 'zoom-in', label: 'Zoom In' },
  { id: 'zoom-out', label: 'Zoom Out' },
  { id: 'spin-zoom', label: 'Spin Zoom' },
  { id: 'blur', label: 'Blur' },
  { id: 'glitch', label: 'Glitch' },
  { id: 'shake', label: 'Shake' },
  { id: 'flash', label: 'Flash' },
  { id: 'custom', label: 'Custom' },
];

const EASINGS: Array<{ id: KeyframeEasing; label: string }> = [
  { id: 'linear', label: 'Linear' },
  { id: 'ease-in', label: 'Ease In' },
  { id: 'ease-out', label: 'Ease Out' },
  { id: 'ease-in-out', label: 'Ease In-Out' },
  { id: 'spring', label: 'Spring' },
];

const TEXT_ANIMS: Array<{ id: TextAnimation; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'fade', label: 'Fade' },
  { id: 'pop', label: 'Pop' },
  { id: 'scale-bounce', label: 'Elastic Pop' },
  { id: 'slide-up', label: 'Slide Up' },
  { id: 'slide-down', label: 'Slide Down' },
  { id: 'reveal-bar', label: 'Wipe Reveal' },
  { id: 'typewriter', label: 'Typewriter' },
  { id: 'bounce', label: 'Bounce' },
  { id: 'wave', label: 'Wave' },
  { id: 'zoom-in', label: 'Zoom In' },
  { id: 'neon-flicker', label: 'Neon Flicker' },
  { id: 'glitch', label: 'Glitch' },
  { id: 'karaoke', label: 'Karaoke' },
  { id: 'word-pop', label: 'Word Pop' },
  { id: 'slam-shake', label: 'Slam Shake' },
  { id: 'keyword-punch', label: 'Keyword Punch' },
  { id: 'line-reveal', label: 'Line Reveal' },
];

const EFFECT_ITEMS: Array<{ id: EffectPresetId; label: string }> = [
  { id: 'cinematic-bars', label: 'Cinema 2.39:1 Bars' },
  { id: 'film-grain', label: '35mm Film Grain' },
  { id: 'light-leak', label: 'Warm Light Leak' },
  { id: 'sepia-archive', label: 'Archive Reel' },
  { id: 'crt-scanlines', label: 'CRT Scanlines' },
  { id: 'rgb-split', label: 'Chromatic Pulse' },
  { id: 'vignette-pulse', label: 'Beat Vignette Pulse' },
  { id: 'zoom-pulse', label: 'Beat Zoom Pulse' },
  { id: 'prism-blur', label: 'Radial Halo' },
  { id: 'duotone-cine', label: 'Duotone Cobalt' },
  { id: 'blur', label: 'Dreamy Blur' },
  { id: 'glitch', label: 'VHS Glitch' },
  { id: 'shake', label: 'Camera Shake' },
];

const STICKER_SWATCHES = ['#00E5D1', '#3B82F6', '#F59E0B', '#EF4444', '#FFFFFF', '#A78BFA', '#22C55E'];

export const InspectorPanel: React.FC<InspectorPanelProps> = React.memo(({
  project,
  playheadTime,
  selectedClip,
  selectedMedia,
  mediaAssets = [],
  selectedAnnotationId,
  panelWidth = 304,
  collapsed = false,
  onToggleCollapse,
  onExpandDrawer,
  onSelectAnnotation,
  onAddAnnotation,
  onUpdateClip,
  onDeleteClip,
  onUpdateProject,
  onAutoSyncAudio,
  onApplyJCutLCut,
  onLoudnessMatchClip,
  onRemoveSilences,
  onPreviewSilences,
  onSeek,
  compactMobile = false,
  overlayDrawer = false,
  uiLocale = 'en',
}) => {
  const copy = getUiCopy(uiLocale);
  const [activeTab, setActiveTab] = useState<InspectorTabId>('basic');
  const [videoSubTab, setVideoSubTab] = useState<'basic' | 'mask'>('basic');
  const [kfEasing, setKfEasing] = useState<KeyframeEasing>('ease-in-out');

  useEffect(() => {
    setVideoSubTab('basic');
    if (!selectedClip) {
      setActiveTab('basic');
      return;
    }
    if (selectedClip.trackType === 'audio') {
      setActiveTab('audio');
    } else {
      setActiveTab('basic');
    }
  }, [selectedClip?.id, selectedClip?.trackType]);

  const clipLocalTime = selectedClip
    ? Math.max(0, Math.min(selectedClip.duration, Number((playheadTime - selectedClip.startTime).toFixed(3))))
    : 0;

  const evaluatedTransform = selectedClip
    ? evaluateClipTransformAtTime(selectedClip, clipLocalTime)
    : null;

  const evaluatedVolume = selectedClip
    ? evaluateKeyframeProperty(selectedClip.keyframes, 'volume', clipLocalTime, selectedClip.volume)
    : 1;

  const toggleKeyframe = (prop: KeyframeProperty, value: number) => {
    if (!selectedClip) return;
    onUpdateClip(selectedClip.id, (c) => {
      const active = hasKeyframeNear(c.keyframes, prop, clipLocalTime);
      return {
        ...c,
        keyframes: active
          ? removeKeyframeAt(c.keyframes, prop, clipLocalTime)
          : upsertKeyframe(c.keyframes, prop, clipLocalTime, value, kfEasing),
      };
    });
  };

  const renderKfButton = (prop: KeyframeProperty, value: number, label: string) => {
    if (!selectedClip) return null;
    const active = hasKeyframeNear(selectedClip.keyframes, prop, clipLocalTime);
    return (
      <button
        type="button"
        onClick={() => toggleKeyframe(prop, value)}
        title={active ? `Remove ${label} keyframe` : `Add ${label} keyframe at ${clipLocalTime.toFixed(2)}s`}
        aria-label={`Toggle ${label} keyframe`}
        className={`text-[11px] leading-none px-1 py-0.5 rounded cursor-pointer ${
          active ? 'text-[#00E5D1] bg-[#00E5D1]/15' : 'text-zinc-400 hover:text-white'
        }`}
      >
        {active ? '◆' : '◇'}
      </button>
    );
  };

  const updateAdj = (
    key: 'brightness' | 'contrast' | 'saturation' | 'temperature' | 'tint' | 'vignette',
    val: number
  ) => {
    if (!selectedClip) return;
    onUpdateClip(selectedClip.id, (c) => ({
      ...c,
      adjustments: { ...c.adjustments, [key]: val },
    }));
  };

  const updateTransform = (key: keyof TimelineClip['transform'], val: number | boolean) => {
    if (!selectedClip) return;
    onUpdateClip(selectedClip.id, (c) => {
      const kfProp =
        key === 'x' || key === 'y' || key === 'scale' || key === 'rotation' || key === 'opacity'
          ? (key as KeyframeProperty)
          : null;
      const hasKfs = kfProp && (c.keyframes?.[kfProp]?.length ?? 0) > 0;
      return {
        ...c,
        transform: { ...c.transform, [key]: val },
        keyframes:
          hasKfs && typeof val === 'number' && kfProp
            ? upsertKeyframe(c.keyframes, kfProp, clipLocalTime, val, kfEasing)
            : c.keyframes,
      };
    });
  };

  const updateVolumeValue = (val: number) => {
    if (!selectedClip) return;
    onUpdateClip(selectedClip.id, (c) => {
      const hasKfs = (c.keyframes?.volume?.length ?? 0) > 0;
      return {
        ...c,
        volume: val,
        keyframes: hasKfs
          ? upsertKeyframe(c.keyframes, 'volume', clipLocalTime, val, kfEasing)
          : c.keyframes,
      };
    });
  };

  const totalKeyframes = selectedClip?.keyframes
    ? Object.values(selectedClip.keyframes).reduce((acc, arr) => acc + (arr?.length || 0), 0)
    : 0;

  const updateText = (patch: Partial<TextStyle>) => {
    if (!selectedClip) return;
    onUpdateClip(selectedClip.id, (c) => {
      const nextStyle = c.textStyle ? { ...c.textStyle, ...patch } : undefined;
      const cues = nextStyle?.subtitleCues;
      const maxCueEnd =
        cues && cues.length > 0
          ? cues.reduce((m, cue) => Math.max(m, cue.endTime), 0)
          : c.duration;
      const nextName =
        cues && cues.length > 1
          ? `Subtitles (${cues.length})`
          : cues && cues.length === 1
            ? `Sub: ${cues[0].text.slice(0, 22) || 'Subtitle'}`
            : patch.text !== undefined
              ? patch.text.slice(0, 24) || 'Text'
              : c.name;

      return {
        ...c,
        name: nextName,
        duration: cues && maxCueEnd > c.duration ? Number(maxCueEnd.toFixed(3)) : c.duration,
        textStyle: nextStyle,
      };
    });
  };

  const handleResetClip = () => {
    if (!selectedClip) return;
    onUpdateClip(selectedClip.id, (c) => ({
      ...c,
      speed: 1,
      reverse: false,
      speedRamp: undefined,
      motionBlur: 0,
      filter: 'none',
      transitionIn: 'none',
      adjustments: createDefaultAdjustments(),
      keyframes: undefined,
      transform: {
        x: 0,
        y: c.textStyle?.isSubtitle ? 0.34 : 0,
        scale:
          c.trackType === 'overlay' &&
          !c.sticker &&
          !c.docMap &&
          !c.docTimelineBar &&
          !c.docChart &&
          !c.docNewspaper &&
          !c.docSplitCompare
            ? 0.55
            : 1,
        rotation: 0,
        opacity: 1,
        anchorX: 0,
        anchorY: 0,
        flipX: false,
      },
    }));
  };

  const isVisualClip =
    Boolean(selectedClip && (selectedClip.trackType === 'main' || selectedClip.trackType === 'overlay'));

  const availableTabs: Array<{ id: InspectorTabId; label: string }> = !selectedClip
    ? [{ id: 'basic', label: 'Details' }]
    : isVisualClip
      ? [
          { id: 'basic', label: 'Video' },
          { id: 'audio', label: 'Audio' },
          { id: 'speed', label: 'Speed' },
          { id: 'animation', label: 'Animation' },
          { id: 'adjust', label: 'Adjustment' },
        ]
      : selectedClip.trackType === 'text'
        ? [
            { id: 'basic', label: 'Text' },
            { id: 'animation', label: 'Animation' },
          ]
        : selectedClip.trackType === 'audio'
          ? [
              { id: 'audio', label: 'Audio' },
              { id: 'speed', label: 'Speed' },
            ]
          : [{ id: 'basic', label: 'Effect' }];

  const resolvedTab: InspectorTabId = availableTabs.some((t) => t.id === activeTab)
    ? activeTab
    : availableTabs[0].id;

  const trackBadgeLabel = selectedClip
    ? selectedClip.sticker
      ? 'STICKER'
      : selectedClip.trackType.toUpperCase()
    : 'PROJECT';

  const drawerOpen = compactMobile || !collapsed;

  if (!drawerOpen) {
    return (
      <aside
        aria-label="Details inspector collapsed"
        className="w-9 h-full shrink-0 bg-[#17191D] border-l border-[#2E3138] flex flex-col items-center py-2.5 gap-3 select-none"
      >
        <button
          type="button"
          onClick={() => (onExpandDrawer ? onExpandDrawer() : onToggleCollapse?.())}
          title="Expand Details panel"
          aria-label="Expand Details panel"
          className="w-7 h-7 rounded-lg bg-[#22252B] hover:bg-[#2A2E36] border border-[#2E3138] text-zinc-300 hover:text-[#00E5D1] flex items-center justify-center cursor-pointer transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span
          className="text-[11px] font-medium text-zinc-400 tracking-wide"
          style={{ writingMode: 'vertical-rl' }}
        >
          {copy.details}
        </span>
      </aside>
    );
  }

  return (
    <aside
      aria-label="Details inspector"
      style={compactMobile ? undefined : { width: panelWidth }}
      className={`flex flex-col h-full min-h-0 shrink-0 select-none bg-[#17191D] overflow-hidden ${
        compactMobile
          ? 'w-full flex-1'
          : overlayDrawer
            ? 'absolute right-0 top-0 bottom-0 z-40 border-l border-[#2E3138] shadow-2xl'
            : 'border-l border-[#2E3138]'
      }`}
    >
      {/* CapCut Details Header */}
      <div className="min-h-11 py-2 shrink-0 px-3 border-b border-[#2E3138] flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[13px] font-semibold text-white leading-snug break-words">
              {selectedClip ? selectedClip.name : copy.details}
            </span>
            <span className="shrink-0 px-1.5 py-0.5 rounded bg-[#22252B] border border-[#2E3138] text-[10px] font-medium text-[#00E5D1] leading-none">
              {trackBadgeLabel}
            </span>
          </div>
          <p className="text-[11px] font-mono-num text-zinc-400 leading-tight mt-0.5 break-words">
            {selectedClip
              ? `${selectedClip.duration.toFixed(2)}s · ${clipLocalTime.toFixed(2)}s`
              : `${project.name} · ${project.aspectRatio} · ${project.fps} fps`}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {selectedClip && (
            <>
              <button
                type="button"
                onClick={handleResetClip}
                title="Reset clip transforms & color"
                aria-label="Reset clip properties"
                className="h-7 px-2 rounded-lg text-xs text-zinc-400 hover:text-[#00E5D1] hover:bg-[#22252B] flex items-center gap-1 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{copy.reset}</span>
              </button>
              <button
                type="button"
                onClick={() => onDeleteClip(selectedClip.id)}
                aria-label={`Delete ${selectedClip.name}`}
                title="Delete clip"
                className="w-7 h-7 flex items-center justify-center rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          {!compactMobile && onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Collapse Details panel"
              aria-label="Collapse inspector"
              className="w-7 h-7 flex items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-[#22252B] cursor-pointer transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* CapCut Horizontal Category Tabs */}
      {availableTabs.length > 1 && (
        <div
          role="tablist"
          aria-label="Inspector sections"
          className="h-9 shrink-0 px-3 border-b border-[#2E3138] flex items-center gap-3.5 overflow-x-auto no-scrollbar bg-[#17191D]"
        >
          {availableTabs.map((tab) => {
            const active = resolvedTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`h-full relative text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active ? 'text-[#00E5D1]' : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {tab.label}
                {active && (
                  <span className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#00E5D1] rounded-full" />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Scrollable Body */}
      <div
        key={resolvedTab + (selectedClip?.id || 'proj')}
        className="tc-panel-enter flex-1 min-h-0 overflow-y-auto tc-scroll p-3 space-y-3.5"
      >
        {/* NO CLIP SELECTED -> Canvas & Project Settings */}
        {!selectedClip && (
          <div className="space-y-4">
            <div className="space-y-2">
              <span className="text-xs font-medium text-zinc-200 block">Aspect Ratio</span>
              <div className="grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-[#0F1114] border border-[#2E3138]">
                {(['9:16', '16:9', '1:1', '4:5'] as AspectRatio[]).map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => onUpdateProject((p) => ({ ...p, aspectRatio: ratio }))}
                    className={`tc-smooth-btn h-7 rounded-lg text-xs font-medium tabular-nums cursor-pointer ${
                      project.aspectRatio === ratio
                        ? 'bg-[#22252B] text-[#00E5D1] shadow-sm'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {ratio}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-medium text-zinc-200 block">Resolution</span>
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#0F1114] border border-[#2E3138]">
                {(['720p', '1080p', '4k'] as const).map((res) => (
                  <button
                    key={res}
                    type="button"
                    onClick={() => onUpdateProject((p) => ({ ...p, canvasResolution: res }))}
                    className={`tc-smooth-btn h-7 rounded-lg text-xs font-medium uppercase tabular-nums cursor-pointer ${
                      (project.canvasResolution || '1080p') === res
                        ? 'bg-[#22252B] text-[#00E5D1] shadow-sm'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {res}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-medium text-zinc-200 block">Frame Rate (FPS)</span>
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#0F1114] border border-[#2E3138]">
                {([24, 30, 60] as const).map((fps) => (
                  <button
                    key={fps}
                    type="button"
                    onClick={() => onUpdateProject((p) => ({ ...p, fps }))}
                    className={`tc-smooth-btn h-7 rounded-lg text-xs font-medium tabular-nums cursor-pointer ${
                      project.fps === fps
                        ? 'bg-[#22252B] text-[#00E5D1] shadow-sm'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {fps} fps
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-[#2E3138]">
              <span className="text-xs font-medium text-zinc-200 block">Background Color</span>
              <div className="flex items-center gap-2.5 flex-wrap">
                {['#09090B', '#050608', '#111827', '#1E1B24', '#0B1E1D', '#FFFFFF'].map((bg) => (
                  <button
                    key={bg}
                    type="button"
                    aria-label={`Set background ${bg}`}
                    onClick={() => onUpdateProject((p) => ({ ...p, backgroundColor: bg }))}
                    className={`w-6 h-6 rounded-lg transition-transform cursor-pointer ${
                      project.backgroundColor === bg
                        ? 'ring-2 ring-[#00E5D1] ring-offset-2 ring-offset-[#17191D] scale-105'
                        : 'ring-1 ring-[#2E3138] hover:scale-105'
                    }`}
                    style={{ backgroundColor: bg }}
                  />
                ))}
                <label
                  title="Custom background color"
                  className="w-6 h-6 rounded-lg border border-[#2E3138] bg-[#22252B] flex items-center justify-center text-xs text-zinc-400 hover:text-white cursor-pointer overflow-hidden relative"
                >
                  +
                  <input
                    type="color"
                    aria-label="Custom canvas background color"
                    value={project.backgroundColor}
                    onChange={(e) =>
                      onUpdateProject((p) => ({ ...p, backgroundColor: e.target.value }))
                    }
                    className="absolute inset-0 opacity-0 cursor-pointer"
                  />
                </label>
              </div>
            </div>

            <SliderNumberInput
              label="Canvas Backdrop Blur"
              ariaLabel="Canvas backdrop blur"
              value={project.canvasBlur ?? 0}
              min={0}
              max={40}
              step={1}
              defaultValue={0}
              unit="px"
              onChange={(val) => onUpdateProject((p) => ({ ...p, canvasBlur: val }))}
            />

            {project.beatMarkers.length > 0 && (
              <button
                type="button"
                onClick={() => onUpdateProject((p) => ({ ...p, beatMarkers: [] }))}
                className="w-full h-8 rounded-lg bg-[#22252B] hover:bg-[#2A2E36] border border-[#2E3138] text-xs text-zinc-200 cursor-pointer transition-colors"
              >
                Clear {project.beatMarkers.length} Beat Markers
              </button>
            )}

            <p className="text-xs text-zinc-400 leading-relaxed pt-2 border-t border-[#2E3138]">
              Select any clip on the timeline or stage to adjust transforms, colors, speed, fades, or audio.
            </p>
          </div>
        )}

        {/* VISUAL CLIP: VIDEO TAB (Basic | Cutout & Mask sub-tabs) */}
        {isVisualClip && selectedClip && evaluatedTransform && resolvedTab === 'basic' && (
          <div className="space-y-3.5">
            <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[#0F1114] border border-[#2E3138]">
              <button
                type="button"
                onClick={() => setVideoSubTab('basic')}
                className={`h-7 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  videoSubTab === 'basic'
                    ? 'bg-[#22252B] text-[#00E5D1]'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Basic
              </button>
              <button
                type="button"
                onClick={() => setVideoSubTab('mask')}
                className={`h-7 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  videoSubTab === 'mask'
                    ? 'bg-[#22252B] text-[#00E5D1]'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Mask & Cutout
              </button>
            </div>

            {videoSubTab === 'mask' ? (
              <VideoBlendMaskChromaControls clip={selectedClip} onUpdateClip={onUpdateClip} />
            ) : (
              <>
                {selectedClip.sticker && (
                  <div className="rounded-lg bg-[#22252B]/70 border border-[#2E3138] p-2.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-zinc-200">Sticker Style</span>
                      <span className="text-xs text-zinc-400 capitalize">
                        {selectedClip.sticker.kind}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {STICKER_SWATCHES.map((sw) => (
                        <button
                          key={sw}
                          type="button"
                          onClick={() =>
                            onUpdateClip(selectedClip.id, (c) => ({
                              ...c,
                              sticker: c.sticker ? { ...c.sticker, primaryColor: sw } : undefined,
                            }))
                          }
                          aria-label={`Set sticker color ${sw}`}
                          className={`w-5 h-5 rounded-full cursor-pointer ${
                            selectedClip.sticker?.primaryColor === sw
                              ? 'ring-2 ring-[#00E5D1] ring-offset-2 ring-offset-[#17191D]'
                              : 'ring-1 ring-[#2E3138]'
                          }`}
                          style={{ backgroundColor: sw }}
                        />
                      ))}
                    </div>
                    {selectedClip.sticker.label !== undefined && (
                      <input
                        type="text"
                        aria-label="Sticker label"
                        value={selectedClip.sticker.label || ''}
                        onChange={(e) =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            sticker: c.sticker ? { ...c.sticker, label: e.target.value } : undefined,
                          }))
                        }
                        placeholder="Sticker label..."
                        className="w-full h-7 rounded-lg bg-[#0F1114] border border-[#2E3138] focus:border-[#00E5D1] px-2 text-xs text-zinc-100 outline-none"
                      />
                    )}
                  </div>
                )}

                {/* Easing & Keyframe bar with Prev/Next Navigation & Easing Curve SVG */}
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#2E3138]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-xs text-zinc-400">
                      Keyframes {totalKeyframes > 0 ? `(${totalKeyframes})` : ''}
                    </span>
                    {totalKeyframes > 0 && onSeek && (() => {
                      const kfTimes = getAllClipKeyframeTimes(selectedClip.keyframes);
                      const prevKf = [...kfTimes].reverse().find((t) => t < clipLocalTime - 0.04);
                      const nextKf = kfTimes.find((t) => t > clipLocalTime + 0.04);
                      const onKf = kfTimes.some((t) => Math.abs(t - clipLocalTime) <= 0.06);
                      return (
                        <div className="flex items-center gap-0.5 bg-[#0F1114] border border-[#2E3138] rounded-md px-0.5 h-6">
                          <button
                            type="button"
                            disabled={prevKf === undefined}
                            onClick={() => {
                              if (prevKf !== undefined) onSeek(selectedClip.startTime + prevKf);
                            }}
                            title={prevKf !== undefined ? `Previous keyframe (${prevKf.toFixed(2)}s)` : 'No previous keyframe'}
                            aria-label="Previous keyframe"
                            className="w-4 h-5 flex items-center justify-center text-zinc-300 hover:text-[#00E5D1] disabled:opacity-30 cursor-pointer"
                          >
                            <ChevronLeft className="w-3 h-3" />
                          </button>
                          <span
                            title={`Current local time ${clipLocalTime.toFixed(2)}s`}
                            className={`text-[10px] leading-none px-0.5 ${
                              onKf ? 'text-[#00E5D1]' : 'text-zinc-500'
                            }`}
                          >
                            {onKf ? '◆' : '◇'}
                          </span>
                          <button
                            type="button"
                            disabled={nextKf === undefined}
                            onClick={() => {
                              if (nextKf !== undefined) onSeek(selectedClip.startTime + nextKf);
                            }}
                            title={nextKf !== undefined ? `Next keyframe (${nextKf.toFixed(2)}s)` : 'No next keyframe'}
                            aria-label="Next keyframe"
                            className="w-4 h-5 flex items-center justify-center text-zinc-300 hover:text-[#00E5D1] disabled:opacity-30 cursor-pointer"
                          >
                            <ChevronRight className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })()}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <div
                      data-testid="keyframe-easing-curve"
                      title={`Easing curve: ${kfEasing}`}
                      className="w-[26px] h-7 rounded-md bg-[#0F1114] border border-[#2E3138] flex items-center justify-center px-0.5"
                    >
                      <svg viewBox="0 0 22 16" className="w-[22px] h-[16px] overflow-visible">
                        <path
                          d={(() => {
                            const pts: string[] = [];
                            for (let i = 0; i <= 12; i++) {
                              const t = i / 12;
                              const val = applyEasing(t, kfEasing);
                              const x = (2 + t * 18).toFixed(1);
                              const y = (14 - val * 12).toFixed(1);
                              pts.push(`${i === 0 ? 'M' : 'L'}${x} ${y}`);
                            }
                            return pts.join(' ');
                          })()}
                          fill="none"
                          stroke="#00E5D1"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </div>
                    <select
                      aria-label="Keyframe easing curve"
                      value={kfEasing}
                      onChange={(e) => setKfEasing(e.target.value as KeyframeEasing)}
                      className="h-7 rounded-lg bg-[#0F1114] border border-[#2E3138] focus:border-[#00E5D1] px-2 text-xs text-zinc-200 outline-none cursor-pointer"
                    >
                      {EASINGS.map((es) => (
                        <option key={es.id} value={es.id} className="bg-[#17191D]">
                          {es.label}
                        </option>
                      ))}
                    </select>
                    {totalKeyframes > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateClip(selectedClip.id, (c) => ({ ...c, keyframes: undefined }))
                        }
                        className="text-xs text-red-400 hover:underline cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                <TransformControls
                  clip={selectedClip}
                  evaluatedTransform={evaluatedTransform}
                  clipLocalTime={clipLocalTime}
                  totalKeyframes={totalKeyframes}
                  renderKfButton={renderKfButton}
                  onUpdateTransform={updateTransform}
                  onResetTransform={() =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      transform: {
                        x: 0,
                        y: 0,
                        scale:
                          c.trackType === 'overlay' &&
                          !c.sticker &&
                          !c.docMap &&
                          !c.docTimelineBar &&
                          !c.docChart &&
                          !c.docNewspaper &&
                          !c.docSplitCompare
                            ? 0.55
                            : 1,
                        rotation: 0,
                        opacity: 1,
                        anchorX: 0,
                        anchorY: 0,
                        flipX: false,
                      },
                      keyframes: undefined,
                    }))
                  }
                  onUpdateAnchor={(ax, ay) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      transform: { ...c.transform, anchorX: ax, anchorY: ay },
                    }))
                  }
                />

                {selectedClip.docMap && (
                  <DocMapControls
                    mapCfg={selectedClip.docMap}
                    onChange={(patch) =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        name: patch.title !== undefined ? patch.title || 'Map Route' : c.name,
                        docMap: c.docMap ? { ...c.docMap, ...patch } : undefined,
                      }))
                    }
                  />
                )}

                {selectedClip.docTimelineBar && (
                  <DocTimelineBarControls
                    barCfg={selectedClip.docTimelineBar}
                    onChange={(patch) =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        name: patch.title !== undefined ? patch.title || 'Timeline Bar' : c.name,
                        docTimelineBar: c.docTimelineBar ? { ...c.docTimelineBar, ...patch } : undefined,
                      }))
                    }
                  />
                )}

                {selectedClip.docChart && (
                  <DocChartControls
                    chartCfg={selectedClip.docChart}
                    onChange={(patch) =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        name: patch.title !== undefined ? patch.title || 'Data Chart' : c.name,
                        docChart: c.docChart ? { ...c.docChart, ...patch } : undefined,
                      }))
                    }
                  />
                )}

                {selectedClip.docNewspaper && (
                  <DocNewspaperControls
                    newsCfg={selectedClip.docNewspaper}
                    onChange={(patch) =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        name: patch.headline !== undefined ? patch.headline.slice(0, 26) || 'News Card' : c.name,
                        docNewspaper: c.docNewspaper ? { ...c.docNewspaper, ...patch } : undefined,
                      }))
                    }
                  />
                )}

                {selectedClip.docSplitCompare && (
                  <DocSplitCompareControls
                    clip={selectedClip}
                    splitCfg={selectedClip.docSplitCompare}
                    visualAssets={mediaAssets.filter((a) => a.mediaType === 'video' || a.mediaType === 'image')}
                    onChange={(patch) =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        docSplitCompare: c.docSplitCompare ? { ...c.docSplitCompare, ...patch } : undefined,
                      }))
                    }
                    onChangePrimaryMedia={(mediaId) =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        mediaId,
                      }))
                    }
                  />
                )}

                {!selectedClip.docMap &&
                  !selectedClip.docTimelineBar &&
                  !selectedClip.docChart &&
                  !selectedClip.docNewspaper &&
                  !selectedClip.docSplitCompare &&
                  !selectedClip.sticker && (
                    <>
                      <KenBurnsControls clip={selectedClip} onUpdateClip={onUpdateClip} />
                      <AnnotationInspector
                        clip={selectedClip}
                        clipLocalTime={clipLocalTime}
                        selectedAnnotationId={selectedAnnotationId}
                        onSelectAnnotation={onSelectAnnotation}
                        onAddAnnotation={onAddAnnotation}
                        onUpdateClip={onUpdateClip}
                      />
                    </>
                  )}

                <StoryNoteControl clip={selectedClip} onUpdateClip={onUpdateClip} />
              </>
            )}
          </div>
        )}

            {/* VISUAL CLIP: AUDIO */}
            {isVisualClip && selectedClip && resolvedTab === 'audio' && (
              <AudioDspControls
                clip={selectedClip}
                media={selectedMedia}
                effectiveVolume={evaluatedVolume}
                hasVolumeKeyframe={hasKeyframeNear(selectedClip.keyframes, 'volume', clipLocalTime)}
                keyframeCount={selectedClip.keyframes?.volume?.length || 0}
                easing={kfEasing}
                onChangeEasing={setKfEasing}
                onToggleVolumeKeyframe={() => toggleKeyframe('volume', evaluatedVolume)}
                onChangeVolume={updateVolumeValue}
                onUpdateClip={onUpdateClip}
                onApplyJCutLCut={onApplyJCutLCut}
                onLoudnessMatchClip={onLoudnessMatchClip}
                onRemoveSilences={onRemoveSilences}
                onPreviewSilences={onPreviewSilences}
              />
            )}

            {/* VISUAL OR AUDIO CLIP: SPEED */}
            {selectedClip &&
              resolvedTab === 'speed' &&
              (isVisualClip || selectedClip.trackType === 'audio') && (
                <SpeedRampControls
                  clip={selectedClip}
                  showMotionBlur={Boolean(isVisualClip)}
                  onUpdateClip={onUpdateClip}
                />
              )}

            {/* VISUAL CLIP: ANIMATION / TRANSITIONS */}
            {isVisualClip && selectedClip && resolvedTab === 'animation' && (
              <div className="space-y-3.5">
                <div className="space-y-2">
                  <span className="text-xs font-medium text-zinc-200 block">Fade / Transition</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {TRANSITIONS.map((tr) => (
                      <button
                        key={tr.id}
                        type="button"
                        onClick={() =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            transitionIn: tr.id,
                            customTransition:
                              tr.id === 'custom' && !c.customTransition
                                ? createDefaultCustomTransition()
                                : c.customTransition,
                          }))
                        }
                        className={`h-8 px-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                          selectedClip.transitionIn === tr.id
                            ? 'bg-[#00E5D1]/15 border-[#00E5D1]/60 text-[#00E5D1]'
                            : 'bg-[#22252B] border-[#2E3138] text-zinc-200 hover:bg-[#2A2E36]'
                        }`}
                      >
                        {tr.label}
                      </button>
                    ))}
                  </div>
                </div>

                <SliderNumberInput
                  label="Transition Duration"
                  ariaLabel="Transition duration"
                  value={Number(selectedClip.transitionDuration.toFixed(1))}
                  min={0.2}
                  max={1.5}
                  step={0.1}
                  defaultValue={0.4}
                  unit="s"
                  precision={1}
                  onChange={(val) =>
                    onUpdateClip(selectedClip.id, (c) => ({ ...c, transitionDuration: val }))
                  }
                />

                {selectedClip.transitionIn === 'custom' && (() => {
                  const ct: CustomTransitionConfig =
                    selectedClip.customTransition || createDefaultCustomTransition();
                  const updateCt = (patch: Partial<CustomTransitionConfig>) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      customTransition: { ...(c.customTransition || createDefaultCustomTransition()), ...patch },
                    }));
                  return (
                    <div className="space-y-2.5 pt-3 border-t border-[#2E3138]">
                      <span className="text-xs font-medium text-zinc-200 block">
                        Custom Transition Builder
                      </span>
                      <SliderNumberInput
                        label="Slide X"
                        ariaLabel="Custom transition slide X"
                        value={Number(ct.directionX.toFixed(1))}
                        min={-1}
                        max={1}
                        step={0.1}
                        defaultValue={0}
                        precision={1}
                        onChange={(v) => updateCt({ directionX: v })}
                      />
                      <SliderNumberInput
                        label="Slide Y"
                        ariaLabel="Custom transition slide Y"
                        value={Number(ct.directionY.toFixed(1))}
                        min={-1}
                        max={1}
                        step={0.1}
                        defaultValue={0}
                        precision={1}
                        onChange={(v) => updateCt({ directionY: v })}
                      />
                      <SliderNumberInput
                        label="Scale From"
                        ariaLabel="Custom transition scale"
                        value={Math.round(ct.scaleFrom * 100)}
                        min={40}
                        max={180}
                        step={5}
                        defaultValue={100}
                        unit="%"
                        onChange={(v) => updateCt({ scaleFrom: v / 100 })}
                      />
                      <SliderNumberInput
                        label="Rotate"
                        ariaLabel="Custom transition rotation"
                        value={ct.rotateDeg}
                        min={-45}
                        max={45}
                        step={1}
                        defaultValue={0}
                        unit="°"
                        onChange={(v) => updateCt({ rotateDeg: v })}
                      />
                      <SliderNumberInput
                        label="Optical Blur"
                        ariaLabel="Custom transition blur"
                        value={ct.blurPx}
                        min={0}
                        max={20}
                        step={1}
                        defaultValue={0}
                        unit="px"
                        onChange={(v) => updateCt({ blurPx: v })}
                      />
                    </div>
                  );
                })()}
              </div>
            )}

            {/* VISUAL CLIP: ADJUST (FILTERS & COLOR GRADING) */}
            {isVisualClip && selectedClip && resolvedTab === 'adjust' && (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-zinc-200">Color Filter</span>
                  <select
                    aria-label="Quick color filter"
                    value={selectedClip.filter}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        filter: e.target.value as FilterPresetId,
                      }))
                    }
                    className="h-7 bg-[#0F1114] border border-[#2E3138] focus:border-[#00E5D1] rounded-lg px-2 text-xs text-zinc-200 outline-none cursor-pointer"
                  >
                    {FILTER_PRESETS.map((f) => (
                      <option key={f.id} value={f.id} className="bg-[#17191D]">
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>

                {(
                  [
                    { key: 'brightness', label: 'Brightness', min: -50, max: 50 },
                    { key: 'contrast', label: 'Contrast', min: -50, max: 50 },
                    { key: 'saturation', label: 'Saturation', min: -100, max: 100 },
                    { key: 'temperature', label: 'Temperature', min: -60, max: 60 },
                    { key: 'tint', label: 'Tint', min: -60, max: 60 },
                    { key: 'vignette', label: 'Vignette', min: 0, max: 100 },
                  ] as const
                ).map((adj) => (
                  <SliderNumberInput
                    key={adj.key}
                    label={adj.label}
                    ariaLabel={adj.label}
                    value={selectedClip.adjustments[adj.key] ?? 0}
                    min={adj.min}
                    max={adj.max}
                    step={1}
                    defaultValue={0}
                    onChange={(val) => updateAdj(adj.key, val)}
                  />
                ))}

                <ColorGradingControls
                  adjustments={selectedClip.adjustments}
                  onChangeAdjustments={(nextAdj) =>
                    onUpdateClip(selectedClip.id, (c) => ({ ...c, adjustments: nextAdj }))
                  }
                />

                <button
                  type="button"
                  onClick={() =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      filter: 'none',
                      adjustments: createDefaultAdjustments(),
                    }))
                  }
                  className="w-full h-8 rounded-lg bg-[#22252B] hover:bg-[#2A2E36] border border-[#2E3138] text-xs text-zinc-200 cursor-pointer transition-colors"
                >
                  Reset Color Grading
                </button>
              </div>
            )}

            {/* TEXT OR DOC-CARD CLIP: BASIC TAB */}
            {selectedClip?.trackType === 'text' && evaluatedTransform && resolvedTab === 'basic' && (
              <div className="space-y-3.5">
                {selectedClip.docCard ? (
                  <DocCardControls
                    card={selectedClip.docCard}
                    onChange={(patch) =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        name: patch.primaryText !== undefined ? patch.primaryText.slice(0, 24) || 'Doc Card' : c.name,
                        docCard: c.docCard ? { ...c.docCard, ...patch } : undefined,
                      }))
                    }
                  />
                ) : (
                  selectedClip.textStyle && (
                    <TextStyleControls
                      style={selectedClip.textStyle}
                      onChange={updateText}
                      clipDuration={selectedClip.duration}
                      clipLocalTime={clipLocalTime}
                      onSeekCue={
                        onSeek ? (localSec) => onSeek(selectedClip.startTime + localSec) : undefined
                      }
                    />
                  )
                )}

                <TransformControls
                  clip={selectedClip}
                  evaluatedTransform={evaluatedTransform}
                  clipLocalTime={clipLocalTime}
                  totalKeyframes={totalKeyframes}
                  renderKfButton={renderKfButton}
                  onUpdateTransform={updateTransform}
                  onResetTransform={() =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      transform: {
                        x: 0,
                        y: c.textStyle?.isSubtitle ? 0.34 : 0,
                        scale: 1,
                        rotation: 0,
                        opacity: 1,
                        anchorX: 0,
                        anchorY: 0,
                        flipX: false,
                      },
                      keyframes: undefined,
                    }))
                  }
                  onUpdateAnchor={(ax, ay) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      transform: { ...c.transform, anchorX: ax, anchorY: ay },
                    }))
                  }
                />

                <StoryNoteControl clip={selectedClip} onUpdateClip={onUpdateClip} />
              </div>
            )}

            {/* TEXT CLIP: ANIMATION TAB */}
            {selectedClip?.trackType === 'text' && selectedClip.textStyle && resolvedTab === 'animation' && (
              <div className="space-y-2.5">
                <span className="text-xs font-medium text-zinc-200 block">
                  Text Animation
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {TEXT_ANIMS.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => updateText({ animation: a.id })}
                      className={`h-8 px-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        selectedClip.textStyle?.animation === a.id
                          ? 'bg-[#00E5D1]/15 border-[#00E5D1]/60 text-[#00E5D1]'
                          : 'bg-[#22252B] border-[#2E3138] text-zinc-200 hover:bg-[#2A2E36]'
                      }`}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* AUDIO CLIP: AUDIO TAB */}
            {selectedClip?.trackType === 'audio' && resolvedTab === 'audio' && (
              <div className="space-y-3.5">
                <AudioDspControls
                  clip={selectedClip}
                  media={selectedMedia}
                  effectiveVolume={evaluatedVolume}
                  hasVolumeKeyframe={hasKeyframeNear(selectedClip.keyframes, 'volume', clipLocalTime)}
                  keyframeCount={selectedClip.keyframes?.volume?.length || 0}
                  easing={kfEasing}
                  onChangeEasing={setKfEasing}
                  onToggleVolumeKeyframe={() => toggleKeyframe('volume', evaluatedVolume)}
                  onChangeVolume={updateVolumeValue}
                  onUpdateClip={onUpdateClip}
                  onAutoSyncAudio={onAutoSyncAudio}
                  onLoudnessMatchClip={onLoudnessMatchClip}
                  onRemoveSilences={onRemoveSilences}
                  onPreviewSilences={onPreviewSilences}
                />
                <StoryNoteControl clip={selectedClip} onUpdateClip={onUpdateClip} />
              </div>
            )}

            {/* EFFECT CLIP INSPECTOR */}
            {selectedClip?.trackType === 'effect' && (
              <div className="space-y-3.5">
                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-zinc-200 block">Effect Preset</span>
                  <div className="space-y-1.5">
                    {EFFECT_ITEMS.map((fx) => (
                      <button
                        key={fx.id}
                        type="button"
                        onClick={() =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            effectPreset: fx.id,
                            name: fx.label,
                          }))
                        }
                        className={`w-full h-8 px-3 rounded-lg border text-left text-xs font-medium transition-colors cursor-pointer ${
                          selectedClip.effectPreset === fx.id
                            ? 'bg-[#00E5D1]/15 border-[#00E5D1]/60 text-[#00E5D1]'
                            : 'bg-[#22252B] border-[#2E3138] text-zinc-200 hover:bg-[#2A2E36]'
                        }`}
                      >
                        {fx.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2.5 border-t border-[#2E3138]">
                  <SliderNumberInput
                    label="Intensity"
                    ariaLabel="Effect intensity"
                    value={Math.round((selectedClip.effectIntensity ?? 1) * 100)}
                    min={20}
                    max={200}
                    step={5}
                    defaultValue={100}
                    unit="%"
                    onChange={(val) =>
                      onUpdateClip(selectedClip.id, (c) => ({ ...c, effectIntensity: val / 100 }))
                    }
                  />
                </div>
              </div>
            )}
      </div>
    </aside>
  );
});
