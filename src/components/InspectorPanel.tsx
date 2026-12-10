import React, { useEffect, useState } from 'react';
import {
  ChevronRight,
  Gauge,
  Layers,
  Monitor,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
  Volume2,
  Wand2,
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
import type { SilenceRemovalOptions } from '../utils/silenceRemoval';
import { AudioDspControls } from './AudioDspControls';
import { ColorGradingControls } from './ColorGradingControls';
import {
  AnnotationInspector,
  DocCardControls,
  DocMapControls,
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
  compactMobile?: boolean;
}

const TRANSITIONS: Array<{ id: TransitionType; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'fade', label: 'Fade' },
  { id: 'cross-dissolve', label: 'Cross Dissolve' },
  { id: 'slide-left', label: 'Slide' },
  { id: 'zoom-in', label: 'Zoom In' },
  { id: 'zoom-out', label: 'Zoom Out' },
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
  { id: 'slide-up', label: 'Slide Up' },
  { id: 'typewriter', label: 'Typewriter' },
  { id: 'bounce', label: 'Bounce' },
  { id: 'wave', label: 'Wave' },
  { id: 'zoom-in', label: 'Zoom In' },
  { id: 'glitch', label: 'Glitch' },
  { id: 'karaoke', label: 'Karaoke' },
];

const EFFECT_ITEMS: Array<{ id: EffectPresetId; label: string }> = [
  { id: 'cinematic-bars', label: 'Cinema 2.39:1 Bars' },
  { id: 'film-grain', label: '35mm Film Grain' },
  { id: 'rgb-split', label: 'Chromatic Pulse' },
  { id: 'vignette-pulse', label: 'Beat Vignette Pulse' },
  { id: 'blur', label: 'Dreamy Blur' },
  { id: 'glitch', label: 'VHS Glitch' },
  { id: 'shake', label: 'Camera Shake' },
];

const STICKER_SWATCHES = ['#19D3E0', '#FACC15', '#FF4D4F', '#FFFFFF', '#A78BFA', '#22C55E'];

export const InspectorPanel: React.FC<InspectorPanelProps> = React.memo(({
  project,
  playheadTime,
  selectedClip,
  selectedMedia,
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
          active ? 'text-[#FACC15] bg-[#FACC15]/15' : 'text-[#A0A0A8] hover:text-[#F2F2F3]'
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
    onUpdateClip(selectedClip.id, (c) => ({
      ...c,
      name: patch.text !== undefined ? patch.text.slice(0, 24) || 'Text' : c.name,
      textStyle: c.textStyle ? { ...c.textStyle, ...patch } : undefined,
    }));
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
        scale: c.trackType === 'overlay' && !c.sticker && !c.docMap && !c.docTimelineBar ? 0.55 : 1,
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
    ? [{ id: 'basic', label: 'Canvas', icon: <Monitor className="w-[18px] h-[18px] stroke-[1.6]" /> }]
    : isVisualClip
      ? [
          { id: 'basic', label: 'Basic', icon: <SlidersHorizontal className="w-[18px] h-[18px] stroke-[1.6]" /> },
          { id: 'animation', label: 'Fade', icon: <Sparkles className="w-[18px] h-[18px] stroke-[1.6]" /> },
          { id: 'adjust', label: 'Colors', icon: <Palette className="w-[18px] h-[18px] stroke-[1.6]" /> },
          { id: 'speed', label: 'Speed', icon: <Gauge className="w-[18px] h-[18px] stroke-[1.6]" /> },
          { id: 'mask', label: 'Mask', icon: <Layers className="w-[18px] h-[18px] stroke-[1.6]" /> },
          { id: 'audio', label: 'Audio', icon: <Volume2 className="w-[18px] h-[18px] stroke-[1.6]" /> },
        ]
      : selectedClip.trackType === 'text'
        ? [
            { id: 'basic', label: 'Text', icon: <Type className="w-[18px] h-[18px] stroke-[1.6]" /> },
            { id: 'animation', label: 'Anim', icon: <Sparkles className="w-[18px] h-[18px] stroke-[1.6]" /> },
          ]
        : selectedClip.trackType === 'audio'
          ? [
              { id: 'audio', label: 'Audio', icon: <Volume2 className="w-[18px] h-[18px] stroke-[1.6]" /> },
              { id: 'speed', label: 'Speed', icon: <Gauge className="w-[18px] h-[18px] stroke-[1.6]" /> },
            ]
          : [{ id: 'basic', label: 'Effect', icon: <Wand2 className="w-[18px] h-[18px] stroke-[1.6]" /> }];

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
        compactMobile ? 'w-full flex-col bg-[#18181D]' : 'flex-row bg-[#141417] border-l border-[#25252B]'
      }`}
    >
      {/* Expandable Property Drawer */}
      {drawerOpen && (
        <div
          style={compactMobile ? undefined : { width: panelWidth }}
          className={`flex flex-col min-w-0 min-h-0 bg-[#18181D] overflow-hidden ${
            compactMobile ? 'flex-1 w-full' : 'shrink-0 border-r border-[#25252B]'
          }`}
        >
          {/* Inspector Header */}
          <div className="h-11 shrink-0 px-3 border-b border-[#25252B] flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[12px] font-semibold text-[#F2F2F3] truncate">
                  {selectedClip ? selectedClip.name : project.name}
                </span>
                <span className="shrink-0 px-1.5 py-0.5 rounded bg-[#222228] border border-[#2C2C34] text-[10px] font-medium text-[#19D3E0] leading-none">
                  {trackBadgeLabel}
                </span>
              </div>
              <p className="text-[11px] tabular-nums text-[#A0A0A8] leading-tight mt-0.5">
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
                    className="h-7 px-2 rounded-md text-[11px] text-[#A0A0A8] hover:text-[#19D3E0] hover:bg-[#222228] flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteClip(selectedClip.id)}
                    aria-label={`Delete ${selectedClip.name}`}
                    title="Delete clip"
                    className="w-7 h-7 flex items-center justify-center rounded-md text-[#A0A0A8] hover:text-[#FF4D4F] hover:bg-[#FF4D4F]/10 transition-colors cursor-pointer"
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
                  className="w-7 h-7 flex items-center justify-center rounded-md text-[#A0A0A8] hover:text-[#F2F2F3] hover:bg-[#222228] cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Mobile Horizontal Tabs (Desktop uses the slim right icon rail!) */}
          {compactMobile && availableTabs.length > 1 && (
            <div
              role="tablist"
              aria-label="Inspector sections"
              className="h-9 shrink-0 px-3 border-b border-[#25252B] flex items-center gap-4 overflow-x-auto no-scrollbar"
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
                    className={`h-full relative text-[12px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      active ? 'text-[#19D3E0]' : 'text-[#A0A0A8] hover:text-[#F2F2F3]'
                    }`}
                  >
                    {tab.label}
                    {active && (
                      <span className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#19D3E0] rounded-full" />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Scrollable Body */}
          <div className="flex-1 min-h-0 overflow-y-auto tc-scroll p-3 space-y-3.5">
            {/* NO CLIP SELECTED -> Canvas & Project Settings */}
            {!selectedClip && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <span className="text-[12px] font-medium text-[#F2F2F3] block">Aspect Ratio</span>
                  <div className="grid grid-cols-4 gap-1 p-0.5 rounded-md bg-[#111114] border border-[#25252B]">
                    {(['9:16', '16:9', '1:1', '4:5'] as AspectRatio[]).map((ratio) => (
                      <button
                        key={ratio}
                        type="button"
                        onClick={() => onUpdateProject((p) => ({ ...p, aspectRatio: ratio }))}
                        className={`h-7 rounded text-[11px] font-medium tabular-nums transition-colors cursor-pointer ${
                          project.aspectRatio === ratio
                            ? 'bg-[#222228] text-[#19D3E0]'
                            : 'text-[#A0A0A8] hover:text-[#F2F2F3]'
                        }`}
                      >
                        {ratio}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-[12px] font-medium text-[#F2F2F3] block">Resolution</span>
                  <div className="grid grid-cols-3 gap-1 p-0.5 rounded-md bg-[#111114] border border-[#25252B]">
                    {(['720p', '1080p', '4k'] as const).map((res) => (
                      <button
                        key={res}
                        type="button"
                        onClick={() => onUpdateProject((p) => ({ ...p, canvasResolution: res }))}
                        className={`h-7 rounded text-[11px] font-medium uppercase tabular-nums transition-colors cursor-pointer ${
                          (project.canvasResolution || '1080p') === res
                            ? 'bg-[#222228] text-[#19D3E0]'
                            : 'text-[#A0A0A8] hover:text-[#F2F2F3]'
                        }`}
                      >
                        {res}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-[12px] font-medium text-[#F2F2F3] block">Frame Rate (FPS)</span>
                  <div className="grid grid-cols-3 gap-1 p-0.5 rounded-md bg-[#111114] border border-[#25252B]">
                    {([24, 30, 60] as const).map((fps) => (
                      <button
                        key={fps}
                        type="button"
                        onClick={() => onUpdateProject((p) => ({ ...p, fps }))}
                        className={`h-7 rounded text-[11px] font-medium tabular-nums transition-colors cursor-pointer ${
                          project.fps === fps
                            ? 'bg-[#222228] text-[#19D3E0]'
                            : 'text-[#A0A0A8] hover:text-[#F2F2F3]'
                        }`}
                      >
                        {fps} fps
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-[#25252B]">
                  <span className="text-[12px] font-medium text-[#F2F2F3] block">Background Color</span>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    {['#0F0F11', '#050608', '#111827', '#1E1B24', '#0B1E1D', '#FFFFFF'].map((bg) => (
                      <button
                        key={bg}
                        type="button"
                        aria-label={`Set background ${bg}`}
                        onClick={() => onUpdateProject((p) => ({ ...p, backgroundColor: bg }))}
                        className={`w-6 h-6 rounded-md transition-transform cursor-pointer ${
                          project.backgroundColor === bg
                            ? 'ring-2 ring-[#19D3E0] ring-offset-2 ring-offset-[#18181D] scale-105'
                            : 'ring-1 ring-[#2C2C34] hover:scale-105'
                        }`}
                        style={{ backgroundColor: bg }}
                      />
                    ))}
                    <label
                      title="Custom background color"
                      className="w-6 h-6 rounded-md border border-[#2C2C34] bg-[#222228] flex items-center justify-center text-[11px] text-[#A0A0A8] hover:text-[#F2F2F3] cursor-pointer overflow-hidden relative"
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
                    className="w-full h-8 rounded-md bg-[#222228] hover:bg-[#2A2A32] border border-[#2C2C34] text-[12px] text-[#F2F2F3] cursor-pointer"
                  >
                    Clear {project.beatMarkers.length} Beat Markers
                  </button>
                )}

                <p className="text-[11px] text-[#A0A0A8] leading-relaxed pt-2 border-t border-[#25252B]">
                  Select any clip on the timeline or stage to adjust transforms, colors, speed, fades, or audio.
                </p>
              </div>
            )}

            {/* VISUAL CLIP: BASIC TAB */}
            {isVisualClip && selectedClip && evaluatedTransform && resolvedTab === 'basic' && (
              <div className="space-y-3.5">
                {selectedClip.sticker && (
                  <div className="rounded-lg bg-[#222228]/70 border border-[#2C2C34] p-2.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-medium text-[#F2F2F3]">Sticker Style</span>
                      <span className="text-[11px] text-[#A0A0A8] capitalize">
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
                              ? 'ring-2 ring-white ring-offset-2 ring-offset-[#18181D]'
                              : 'ring-1 ring-[#2C2C34]'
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
                        className="w-full h-7 rounded-md bg-[#111114] border border-[#2C2C34] focus:border-[#19D3E0] px-2 text-[12px] text-[#F2F2F3] outline-none"
                      />
                    )}
                  </div>
                )}

                {/* Easing & Keyframe bar */}
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#25252B]">
                  <span className="text-[11px] text-[#A0A0A8]">
                    Keyframes {totalKeyframes > 0 ? `(${totalKeyframes})` : ''}
                  </span>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Keyframe easing curve"
                      value={kfEasing}
                      onChange={(e) => setKfEasing(e.target.value as KeyframeEasing)}
                      className="h-7 rounded-md bg-[#111114] border border-[#2C2C34] px-2 text-[11px] text-[#F2F2F3] outline-none cursor-pointer"
                    >
                      {EASINGS.map((es) => (
                        <option key={es.id} value={es.id} className="bg-[#18181D]">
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
                        className="text-[11px] text-[#FF4D4F] hover:underline cursor-pointer"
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
                        scale: c.trackType === 'overlay' && !c.sticker && !c.docMap && !c.docTimelineBar ? 0.55 : 1,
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

                {!selectedClip.docMap && !selectedClip.docTimelineBar && !selectedClip.sticker && (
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
                  <span className="text-[12px] font-medium text-[#F2F2F3] block">Fade / Transition</span>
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
                        className={`h-8 px-2.5 rounded-md border text-[12px] font-medium transition-colors cursor-pointer ${
                          selectedClip.transitionIn === tr.id
                            ? 'bg-[#19D3E0]/15 border-[#19D3E0]/60 text-[#19D3E0]'
                            : 'bg-[#222228] border-[#2C2C34] text-[#F2F2F3] hover:bg-[#2A2A32]'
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
                    <div className="space-y-2.5 pt-3 border-t border-[#25252B]">
                      <span className="text-[12px] font-medium text-[#F2F2F3] block">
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
                  <span className="text-[12px] font-medium text-[#F2F2F3]">Color Filter</span>
                  <select
                    aria-label="Quick color filter"
                    value={selectedClip.filter}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        filter: e.target.value as FilterPresetId,
                      }))
                    }
                    className="h-7 bg-[#111114] border border-[#2C2C34] rounded-md px-2 text-[12px] text-[#F2F2F3] outline-none cursor-pointer"
                  >
                    {FILTER_PRESETS.map((f) => (
                      <option key={f.id} value={f.id} className="bg-[#18181D]">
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
                  className="w-full h-8 rounded-md bg-[#222228] hover:bg-[#2A2A32] border border-[#2C2C34] text-[12px] text-[#F2F2F3] cursor-pointer"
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
                    <TextStyleControls style={selectedClip.textStyle} onChange={updateText} />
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
                <span className="text-[12px] font-medium text-[#F2F2F3] block">
                  Text Animation
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {TEXT_ANIMS.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => updateText({ animation: a.id })}
                      className={`h-8 px-2.5 rounded-md border text-[12px] font-medium transition-colors cursor-pointer ${
                        selectedClip.textStyle?.animation === a.id
                          ? 'bg-[#19D3E0]/15 border-[#19D3E0]/60 text-[#19D3E0]'
                          : 'bg-[#222228] border-[#2C2C34] text-[#F2F2F3] hover:bg-[#2A2A32]'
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
                />
                <StoryNoteControl clip={selectedClip} onUpdateClip={onUpdateClip} />
              </div>
            )}

            {/* EFFECT CLIP INSPECTOR */}
            {selectedClip?.trackType === 'effect' && (
              <div className="space-y-3.5">
                <div className="space-y-1.5">
                  <span className="text-[12px] font-medium text-[#F2F2F3] block">Effect Preset</span>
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
                        className={`w-full h-8 px-3 rounded-md border text-left text-[12px] font-medium transition-colors cursor-pointer ${
                          selectedClip.effectPreset === fx.id
                            ? 'bg-[#19D3E0]/15 border-[#19D3E0]/60 text-[#19D3E0]'
                            : 'bg-[#222228] border-[#2C2C34] text-[#F2F2F3] hover:bg-[#2A2A32]'
                        }`}
                      >
                        {fx.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2.5 border-t border-[#25252B]">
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

      {/* Slim 56px Clipchamp-style Right Vertical Icon Rail (Always visible on desktop) */}
      {!compactMobile && (
        <nav
          aria-label="Inspector properties"
          className="w-[56px] shrink-0 bg-[#141417] py-2 px-1 flex flex-col items-center gap-1 overflow-y-auto no-scrollbar"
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
                className={`w-full py-2 px-0.5 rounded-[7px] relative flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#222228] text-[#F2F2F3]'
                    : 'text-[#A0A0A8] hover:text-[#F2F2F3] hover:bg-[#222228]/60'
                }`}
              >
                {active && (
                  <span className="absolute right-0 top-2 bottom-2 w-[2px] rounded-l bg-[#19D3E0]" />
                )}
                <span className={active ? 'text-[#19D3E0]' : ''}>{tab.icon}</span>
                <span className="leading-none truncate max-w-full">{tab.label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </aside>
  );
});
