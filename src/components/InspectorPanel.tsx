import React, { useEffect, useState } from 'react';
import {
  ChevronRight,
  Monitor,
  Palette,
  RotateCcw,
  Trash2,
  Type,
  Volume2,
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
  evaluateClipTransformAtTime,
  evaluateKeyframeProperty,
  hasKeyframeNear,
  removeKeyframeAt,
  upsertKeyframe,
} from '../utils/keyframes';
import { createDefaultAdjustments, createDefaultCustomTransition } from '../utils/timeline';
import type { SilenceCutSummary, SilenceRemovalOptions } from '../utils/silenceRemoval';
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

const STICKER_SWATCHES = ['#3B82F6', '#F59E0B', '#EF4444', '#FFFFFF', '#A78BFA', '#22C55E'];

const InspBasicIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px]">
    <rect x="4" y="5.5" width="16" height="13" rx="2.2" />
    <path d="M8 5.5v13M16 5.5v13M4 9.5h4M4 14.5h4M16 9.5h4M16 14.5h4" />
  </svg>
);

const InspMaskHatchIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px]">
    <rect x="4.5" y="4.5" width="15" height="15" rx="3" />
    <path d="m5.5 11.5 6-6M5.5 17l11.5-11.5M9.5 19l9.5-9.5M15.5 19l3.5-3.5" />
  </svg>
);

const InspSparkleToolsIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px]">
    <path d="m11 4.5 1.8 4.7 4.7 1.8-4.7 1.8L11 17.5l-1.8-4.7-4.7-1.8 4.7-1.8L11 4.5Z" />
    <path d="M18.5 4.5v3.4M16.8 6.2h3.4" />
  </svg>
);

const InspMotionRingsIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px]">
    <circle cx="14.5" cy="9.5" r="4.5" />
    <path d="M13 15.2a4.5 4.5 0 0 1-5.8-5.8" opacity="0.7" />
    <path d="M10.5 17.7a4.5 4.5 0 0 1-5.8-5.8" opacity="0.4" />
  </svg>
);

const InspSpeedDialIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px]">
    <circle cx="12" cy="12" r="7.5" />
    <circle cx="12" cy="12" r="2" />
    <path d="m13.5 10.5 3.6-3.6" />
  </svg>
);

export const InspectorPanel: React.FC<InspectorPanelProps> = React.memo(({
  project,
  playheadTime,
  selectedClip,
  selectedMedia,
  mediaAssets = [],
  selectedAnnotationId,
  panelWidth = 296,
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
}) => {
  const [activeTab, setActiveTab] = useState<InspectorTabId>('basic');
  const [kfEasing, setKfEasing] = useState<KeyframeEasing>('ease-in-out');

  useEffect(() => {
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
          active ? 'text-amber-400 bg-amber-400/15' : 'text-zinc-400 hover:text-zinc-100'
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

  const availableTabs: Array<{ id: InspectorTabId; label: string; icon: React.ReactNode }> = !selectedClip
    ? [{ id: 'basic', label: 'Canvas', icon: <Monitor className="w-[18px] h-[18px] stroke-[1.65]" /> }]
    : isVisualClip
      ? [
          { id: 'basic', label: 'Basic', icon: <InspBasicIcon /> },
          { id: 'animation', label: 'Fade', icon: <InspMotionRingsIcon /> },
          { id: 'adjust', label: 'Colors', icon: <Palette className="w-[18px] h-[18px] stroke-[1.65]" /> },
          { id: 'speed', label: 'Speed', icon: <InspSpeedDialIcon /> },
          { id: 'mask', label: 'Mask', icon: <InspMaskHatchIcon /> },
          { id: 'audio', label: 'Audio', icon: <Volume2 className="w-[18px] h-[18px] stroke-[1.65]" /> },
        ]
      : selectedClip.trackType === 'text'
        ? [
            { id: 'basic', label: 'Text', icon: <Type className="w-[18px] h-[18px] stroke-[1.65]" /> },
            { id: 'animation', label: 'Anim', icon: <InspMotionRingsIcon /> },
          ]
        : selectedClip.trackType === 'audio'
          ? [
              { id: 'audio', label: 'Audio', icon: <Volume2 className="w-[18px] h-[18px] stroke-[1.65]" /> },
              { id: 'speed', label: 'Speed', icon: <InspSpeedDialIcon /> },
            ]
          : [{ id: 'basic', label: 'Effect', icon: <InspSparkleToolsIcon /> }];

  const resolvedTab: InspectorTabId = availableTabs.some((t) => t.id === activeTab)
    ? activeTab
    : availableTabs[0].id;

  const trackBadgeLabel = selectedClip
    ? selectedClip.sticker
      ? 'STICKER'
      : selectedClip.trackType.toUpperCase()
    : 'PROJECT';

  const handleRailTabClick = (tabId: InspectorTabId) => {
    if (collapsed) {
      setActiveTab(tabId);
      if (onExpandDrawer) onExpandDrawer();
      else onToggleCollapse?.();
    } else if (resolvedTab === tabId) {
      onToggleCollapse?.();
    } else {
      setActiveTab(tabId);
    }
  };

  const drawerOpen = compactMobile || !collapsed;

  return (
    <aside
      aria-label="Details inspector"
      className={`flex h-full min-h-0 shrink-0 select-none ${
        compactMobile ? 'w-full flex-col bg-zinc-900' : 'flex-row bg-zinc-950 border-l border-zinc-800'
      }`}
    >
      {/* Expandable Property Drawer */}
      {drawerOpen && (
        <div
          style={compactMobile ? undefined : { width: panelWidth }}
          className={`flex flex-col min-w-0 min-h-0 bg-zinc-900 overflow-hidden ${
            compactMobile ? 'flex-1 w-full' : 'shrink-0 border-r border-zinc-800'
          }`}
        >
          {/* Inspector Header */}
          <div className="h-11 shrink-0 px-3 border-b border-zinc-800 flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-sm font-semibold text-zinc-200 truncate">
                  {selectedClip ? selectedClip.name : project.name}
                </span>
                <span className="shrink-0 px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-[10px] font-medium text-blue-400 leading-none">
                  {trackBadgeLabel}
                </span>
              </div>
              <p className="text-xs tabular-nums text-zinc-400 leading-tight mt-0.5">
                {selectedClip
                  ? `${selectedClip.duration.toFixed(2)}s · ${clipLocalTime.toFixed(2)}s`
                  : `${project.aspectRatio} · ${project.fps} fps`}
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
                    className="h-7 px-2 rounded-md text-xs text-zinc-400 hover:text-blue-400 hover:bg-zinc-800 flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteClip(selectedClip.id)}
                    aria-label={`Delete ${selectedClip.name}`}
                    title="Delete clip"
                    className="w-7 h-7 flex items-center justify-center rounded-md text-zinc-400 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
              {!compactMobile && onToggleCollapse && (
                <button
                  type="button"
                  onClick={onToggleCollapse}
                  title="Collapse inspector"
                  aria-label="Collapse inspector"
                  className="w-7 h-7 flex items-center justify-center rounded-md text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Mobile Horizontal Tabs (Desktop uses the right icon rail) */}
          {compactMobile && availableTabs.length > 1 && (
            <div
              role="tablist"
              aria-label="Inspector sections"
              className="h-9 shrink-0 px-3 border-b border-zinc-800 flex items-center gap-4 overflow-x-auto no-scrollbar"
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
                      active ? 'text-blue-400' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {tab.label}
                    {active && (
                      <span className="absolute left-0 right-0 bottom-0 h-[2px] bg-blue-500 rounded-full" />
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
                  <div className="grid grid-cols-4 gap-1 p-0.5 rounded-md bg-zinc-950 border border-zinc-800">
                    {(['9:16', '16:9', '1:1', '4:5'] as AspectRatio[]).map((ratio) => (
                      <button
                        key={ratio}
                        type="button"
                        onClick={() => onUpdateProject((p) => ({ ...p, aspectRatio: ratio }))}
                        className={`tc-smooth-btn h-7 rounded text-xs font-medium tabular-nums cursor-pointer ${
                          project.aspectRatio === ratio
                            ? 'bg-zinc-800 text-blue-400 shadow-sm'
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
                  <div className="grid grid-cols-3 gap-1 p-0.5 rounded-md bg-zinc-950 border border-zinc-800">
                    {(['720p', '1080p', '4k'] as const).map((res) => (
                      <button
                        key={res}
                        type="button"
                        onClick={() => onUpdateProject((p) => ({ ...p, canvasResolution: res }))}
                        className={`tc-smooth-btn h-7 rounded text-xs font-medium uppercase tabular-nums cursor-pointer ${
                          (project.canvasResolution || '1080p') === res
                            ? 'bg-zinc-800 text-blue-400 shadow-sm'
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
                  <div className="grid grid-cols-3 gap-1 p-0.5 rounded-md bg-zinc-950 border border-zinc-800">
                    {([24, 30, 60] as const).map((fps) => (
                      <button
                        key={fps}
                        type="button"
                        onClick={() => onUpdateProject((p) => ({ ...p, fps }))}
                        className={`tc-smooth-btn h-7 rounded text-xs font-medium tabular-nums cursor-pointer ${
                          project.fps === fps
                            ? 'bg-zinc-800 text-blue-400 shadow-sm'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {fps} fps
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-zinc-800">
                  <span className="text-xs font-medium text-zinc-200 block">Background Color</span>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    {['#09090B', '#050608', '#111827', '#1E1B24', '#0B1E1D', '#FFFFFF'].map((bg) => (
                      <button
                        key={bg}
                        type="button"
                        aria-label={`Set background ${bg}`}
                        onClick={() => onUpdateProject((p) => ({ ...p, backgroundColor: bg }))}
                        className={`w-6 h-6 rounded-md transition-transform cursor-pointer ${
                          project.backgroundColor === bg
                            ? 'ring-2 ring-blue-500 ring-offset-2 ring-offset-zinc-900 scale-105'
                            : 'ring-1 ring-zinc-700 hover:scale-105'
                        }`}
                        style={{ backgroundColor: bg }}
                      />
                    ))}
                    <label
                      title="Custom background color"
                      className="w-6 h-6 rounded-md border border-zinc-700 bg-zinc-800 flex items-center justify-center text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer overflow-hidden relative"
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
                    className="w-full h-8 rounded-md bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs text-zinc-200 cursor-pointer"
                  >
                    Clear {project.beatMarkers.length} Beat Markers
                  </button>
                )}

                <p className="text-xs text-zinc-400 leading-relaxed pt-2 border-t border-zinc-800">
                  Select any clip on the timeline or stage to adjust transforms, colors, speed, fades, or audio.
                </p>
              </div>
            )}

            {/* VISUAL CLIP: BASIC TAB */}
            {isVisualClip && selectedClip && evaluatedTransform && resolvedTab === 'basic' && (
              <div className="space-y-3.5">
                {selectedClip.sticker && (
                  <div className="rounded-lg bg-zinc-800/70 border border-zinc-800 p-2.5 space-y-2.5">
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
                              ? 'ring-2 ring-white ring-offset-2 ring-offset-zinc-900'
                              : 'ring-1 ring-zinc-700'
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
                        className="w-full h-7 rounded-md bg-zinc-950 border border-zinc-800 focus:border-blue-500 px-2 text-xs text-zinc-100 outline-none"
                      />
                    )}
                  </div>
                )}

                {/* Easing & Keyframe bar */}
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-800">
                  <span className="text-xs text-zinc-400">
                    Keyframes {totalKeyframes > 0 ? `(${totalKeyframes})` : ''}
                  </span>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Keyframe easing curve"
                      value={kfEasing}
                      onChange={(e) => setKfEasing(e.target.value as KeyframeEasing)}
                      className="h-7 rounded-md bg-zinc-950 border border-zinc-800 px-2 text-xs text-zinc-200 outline-none cursor-pointer"
                    >
                      {EASINGS.map((es) => (
                        <option key={es.id} value={es.id} className="bg-zinc-900">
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
              </div>
            )}

            {/* VISUAL CLIP: MASK / BLEND / CHROMA KEY */}
            {isVisualClip && selectedClip && resolvedTab === 'mask' && (
              <VideoBlendMaskChromaControls clip={selectedClip} onUpdateClip={onUpdateClip} />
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
                        className={`h-8 px-2.5 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
                          selectedClip.transitionIn === tr.id
                            ? 'bg-blue-500/15 border-blue-500/70 text-blue-400'
                            : 'bg-zinc-800 border-zinc-700 text-zinc-200 hover:bg-zinc-700'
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
                    <div className="space-y-2.5 pt-3 border-t border-zinc-800">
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
                    className="h-7 bg-zinc-950 border border-zinc-800 rounded-md px-2 text-xs text-zinc-200 outline-none cursor-pointer"
                  >
                    {FILTER_PRESETS.map((f) => (
                      <option key={f.id} value={f.id} className="bg-zinc-900">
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
                  className="w-full h-8 rounded-md bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs text-zinc-200 cursor-pointer"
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
                      className={`h-8 px-2.5 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
                        selectedClip.textStyle?.animation === a.id
                          ? 'bg-blue-500/15 border-blue-500/70 text-blue-400'
                          : 'bg-zinc-800 border-zinc-700 text-zinc-200 hover:bg-zinc-700'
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
                        className={`w-full h-8 px-3 rounded-md border text-left text-xs font-medium transition-colors cursor-pointer ${
                          selectedClip.effectPreset === fx.id
                            ? 'bg-blue-500/15 border-blue-500/70 text-blue-400'
                            : 'bg-zinc-800 border-zinc-700 text-zinc-200 hover:bg-zinc-700'
                        }`}
                      >
                        {fx.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2.5 border-t border-zinc-800">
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
        </div>
      )}

      {/* Right Properties Icon Rail (Matches Left Tool Rail geometry without floating inner box void) */}
      {!compactMobile && (
        <nav
          aria-label="Inspector properties"
          className="w-20 h-full shrink-0 bg-zinc-950 py-2 px-1.5 flex flex-col items-stretch gap-1 overflow-y-auto no-scrollbar"
        >
          {availableTabs.map((tab) => {
            const active = !collapsed && resolvedTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleRailTabClick(tab.id)}
                aria-pressed={active}
                aria-label={`Inspect ${tab.label}`}
                title={tab.label}
                className={`tc-rail-btn w-full py-2.5 px-1 rounded-lg relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-zinc-800 text-zinc-100 ring-1 ring-inset ring-zinc-700/80'
                    : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100'
                }`}
              >
                <span className={`transition-transform duration-150 ${active ? 'text-blue-400 scale-105' : ''}`}>
                  {tab.icon}
                </span>
                <span className="leading-none max-w-full">{tab.label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </aside>
  );
});
