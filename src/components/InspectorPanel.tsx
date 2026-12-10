import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Gauge,
  Info,
  Layers,
  Move,
  Palette,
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
import { VideoBlendMaskChromaControls } from './VideoBlendMaskChromaControls';

type VideoTab = 'video' | 'cutout' | 'audio' | 'speed' | 'animation' | 'adjustment';
type TextTab = 'text' | 'transform' | 'animation';
type AudioTab = 'basic' | 'speed';

interface InspectorPanelProps {
  project: ProjectDocument;
  playheadTime: number;
  selectedClip: TimelineClip | null;
  selectedMedia: MediaAsset | null;
  selectedAnnotationId: string | null;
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

export const InspectorPanel: React.FC<InspectorPanelProps> = React.memo(({
  project,
  playheadTime,
  selectedClip,
  selectedMedia,
  selectedAnnotationId,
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
  const [videoTab, setVideoTab] = useState<VideoTab>('video');
  const [textTab, setTextTab] = useState<TextTab>('text');
  const [audioTab, setAudioTab] = useState<AudioTab>('basic');
  const [kfEasing, setKfEasing] = useState<KeyframeEasing>('ease-in-out');
  const [drawerOpen, setDrawerOpen] = useState(true);

  useEffect(() => {
    if (!selectedClip) return;
    if (selectedClip.trackType === 'text') setTextTab('text');
    else if (selectedClip.trackType === 'audio') setAudioTab('basic');
    else if (selectedClip.trackType === 'main' || selectedClip.trackType === 'overlay') {
      setVideoTab('video');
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
        className={`text-xs leading-none px-1 py-0.5 rounded cursor-pointer ${
          active ? 'text-[#FDE047] bg-[#FDE047]/15' : 'text-neutral-500 hover:text-neutral-200'
        }`}
      >
        {active ? '◆' : '◇'}
      </button>
    );
  };

  const updateAdj = (key: 'brightness' | 'contrast' | 'saturation' | 'temperature' | 'tint' | 'vignette', val: number) => {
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

  const isVisualClip =
    selectedClip && (selectedClip.trackType === 'main' || selectedClip.trackType === 'overlay');

  const tabs: Array<{
    id: string;
    label: string;
    title: string;
    icon: React.ReactNode;
    active: boolean;
    onClick: () => void;
  }> = !selectedClip
    ? [
        {
          id: 'details',
          label: 'Basic',
          title: 'Project Details & Canvas',
          icon: <Info className="w-[17px] h-[17px]" />,
          active: true,
          onClick: () => {},
        },
      ]
    : isVisualClip
    ? (
        [
          { id: 'video', label: 'Basic', title: 'Transform & Framing', icon: <SlidersHorizontal className="w-[17px] h-[17px]" /> },
          { id: 'cutout', label: 'Mask', title: 'Blend, Mask & Chroma Key', icon: <Layers className="w-[17px] h-[17px]" /> },
          { id: 'audio', label: 'Audio', title: 'Volume, Ducking & Trim', icon: <Volume2 className="w-[17px] h-[17px]" /> },
          { id: 'speed', label: 'Speed', title: 'Speed Curve & Motion Blur', icon: <Gauge className="w-[17px] h-[17px]" /> },
          { id: 'animation', label: 'Anim', title: 'In Transitions', icon: <Wand2 className="w-[17px] h-[17px]" /> },
          { id: 'adjustment', label: 'Adjust', title: 'Filters & Color Grading', icon: <Palette className="w-[17px] h-[17px]" /> },
        ] as Array<{ id: VideoTab; label: string; title: string; icon: React.ReactNode }>
      ).map((t) => ({
        ...t,
        active: videoTab === t.id,
        onClick: () => setVideoTab(t.id),
      }))
    : selectedClip.trackType === 'text'
    ? (
        [
          { id: 'text', label: 'Text', title: 'Typography & Content', icon: <Type className="w-[17px] h-[17px]" /> },
          { id: 'transform', label: 'Basic', title: 'Position, Scale & Opacity', icon: <Move className="w-[17px] h-[17px]" /> },
          { id: 'animation', label: 'Anim', title: 'Text Animation', icon: <Wand2 className="w-[17px] h-[17px]" /> },
        ] as Array<{ id: TextTab; label: string; title: string; icon: React.ReactNode }>
      ).map((t) => ({
        ...t,
        active: textTab === t.id,
        onClick: () => setTextTab(t.id),
      }))
    : selectedClip.trackType === 'audio'
    ? (
        [
          { id: 'basic', label: 'Audio', title: 'Volume, Loudness & Beat Sync', icon: <Volume2 className="w-[17px] h-[17px]" /> },
          { id: 'speed', label: 'Speed', title: 'Playback Speed', icon: <Gauge className="w-[17px] h-[17px]" /> },
        ] as Array<{ id: AudioTab; label: string; title: string; icon: React.ReactNode }>
      ).map((t) => ({
        ...t,
        active: audioTab === t.id,
        onClick: () => setAudioTab(t.id),
      }))
    : [
        {
          id: 'effect',
          label: 'Effect',
          title: 'Effect Preset & Intensity',
          icon: <Sparkles className="w-[17px] h-[17px]" />,
          active: true,
          onClick: () => {},
        },
      ];

  const activeTabObj = tabs.find((t) => t.active) || tabs[0];

  const inspectorBody = (
    <div className="flex-1 min-h-0 overflow-y-auto tc-scroll p-3.5 space-y-4">
      {/* NO CLIP SELECTED -> Clean Unboxed Project Details */}
      {!selectedClip && (
        <div className="space-y-4">
          <div className="space-y-2.5 text-[11px] pb-3.5 border-b border-white/[0.06]">
            <div className="flex justify-between items-center">
              <span className="text-neutral-400">Name</span>
              <span className="text-neutral-100 font-medium truncate max-w-[155px]">{project.name}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-neutral-400">Aspect Ratio</span>
              <span className="font-mono-num text-neutral-200">{project.aspectRatio}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-neutral-400">Frame Rate</span>
              <span className="font-mono-num text-neutral-200">{project.fps} fps</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-neutral-400">Timeline Clips</span>
              <span className="font-mono-num text-neutral-200">{project.clips.length}</span>
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-[11px] font-medium text-neutral-300 block">Aspect Ratio</span>
            <div className="grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-[#121213]">
              {(['9:16', '16:9', '1:1', '4:5'] as AspectRatio[]).map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => onUpdateProject((p) => ({ ...p, aspectRatio: ratio }))}
                  className={`h-7 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    project.aspectRatio === ratio
                      ? 'bg-[#2A2A2D] text-white'
                      : 'text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  {ratio}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-[11px] font-medium text-neutral-300 block">Canvas Fill</span>
            <div className="flex items-center gap-2.5">
              {['#050608', '#111827', '#1E1B24', '#0B1E1D', '#FFFFFF'].map((bg) => (
                <button
                  key={bg}
                  type="button"
                  aria-label={`Set background ${bg}`}
                  onClick={() => onUpdateProject((p) => ({ ...p, backgroundColor: bg }))}
                  className={`w-5 h-5 rounded-full transition-transform cursor-pointer ${
                    project.backgroundColor === bg
                      ? 'ring-2 ring-white ring-offset-2 ring-offset-[#161617] scale-105'
                      : 'ring-1 ring-white/15 hover:scale-105'
                  }`}
                  style={{ backgroundColor: bg }}
                />
              ))}
            </div>
          </div>

          {project.beatMarkers.length > 0 && (
            <button
              type="button"
              onClick={() => onUpdateProject((p) => ({ ...p, beatMarkers: [] }))}
              className="w-full h-8 rounded-lg bg-[#222225] hover:bg-[#2A2A2D] text-[11px] text-neutral-300 cursor-pointer"
            >
              Clear {project.beatMarkers.length} Beat Markers
            </button>
          )}

          <p className="text-[11px] text-neutral-500 leading-relaxed pt-3 border-t border-white/[0.06]">
            Select any clip on the timeline or canvas to edit Transform, Mask, Chroma Key, Speed, or Color.
          </p>
        </div>
      )}

      {/* VISUAL CLIP: VIDEO / BASIC TAB */}
      {isVisualClip && selectedClip && evaluatedTransform && videoTab === 'video' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.06]">
            <span className="text-[11px] text-neutral-400">
              Easing {totalKeyframes > 0 ? `(${totalKeyframes} KF)` : ''}
            </span>
            <div className="flex items-center gap-2">
              <select
                aria-label="Keyframe easing curve"
                value={kfEasing}
                onChange={(e) => setKfEasing(e.target.value as KeyframeEasing)}
                className="h-6 rounded-md bg-[#222225] px-2 text-[11px] text-neutral-200 outline-none cursor-pointer"
              >
                {EASINGS.map((es) => (
                  <option key={es.id} value={es.id} className="bg-[#161617]">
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
                  className="text-[11px] text-rose-400 hover:text-rose-300 cursor-pointer"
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

          {!selectedClip.docMap && !selectedClip.docTimelineBar && (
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

      {/* VISUAL CLIP: MASK / BLEND / CHROMA KEY TAB */}
      {isVisualClip && selectedClip && videoTab === 'cutout' && (
        <VideoBlendMaskChromaControls clip={selectedClip} onUpdateClip={onUpdateClip} />
      )}

      {/* VISUAL CLIP: AUDIO TAB */}
      {isVisualClip && selectedClip && videoTab === 'audio' && (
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

      {/* VISUAL OR AUDIO CLIP: SPEED TAB */}
      {selectedClip &&
        ((isVisualClip && videoTab === 'speed') ||
          (selectedClip.trackType === 'audio' && audioTab === 'speed')) && (
          <SpeedRampControls
            clip={selectedClip}
            showMotionBlur={Boolean(isVisualClip)}
            onUpdateClip={onUpdateClip}
          />
        )}

      {/* VISUAL CLIP: ANIMATION / TRANSITION TAB */}
      {isVisualClip && selectedClip && videoTab === 'animation' && (
        <div className="space-y-4">
          <div className="space-y-2">
            <span className="text-[11px] font-medium text-neutral-200 block">In Transition</span>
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
                  className={`h-8 px-2.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    selectedClip.transitionIn === tr.id
                      ? 'bg-[#112F33] text-[#00E5F5]'
                      : 'bg-[#222225] text-neutral-300 hover:bg-[#2A2A2D]'
                  }`}
                >
                  {tr.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-[11px]">
              <span className="text-neutral-400">Transition Duration</span>
              <span className="font-mono-num text-neutral-200">
                {selectedClip.transitionDuration.toFixed(1)}s
              </span>
            </div>
            <input
              type="range"
              aria-label="Transition duration"
              min={0.2}
              max={1.5}
              step={0.1}
              value={selectedClip.transitionDuration}
              onChange={(e) =>
                onUpdateClip(selectedClip.id, (c) => ({
                  ...c,
                  transitionDuration: Number(e.target.value),
                }))
              }
              className="w-full tc-range"
            />
          </div>

          {selectedClip.transitionIn === 'custom' && (() => {
            const ct: CustomTransitionConfig =
              selectedClip.customTransition || createDefaultCustomTransition();
            const updateCt = (patch: Partial<CustomTransitionConfig>) =>
              onUpdateClip(selectedClip.id, (c) => ({
                ...c,
                customTransition: { ...(c.customTransition || createDefaultCustomTransition()), ...patch },
              }));
            return (
              <div className="space-y-2.5 pt-3.5 border-t border-white/[0.06]">
                <span className="text-[11px] font-medium text-neutral-200 block">
                  Custom Transition Builder
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-0.5">
                    <div className="flex justify-between text-[10px]">
                      <span className="text-neutral-400">Slide X</span>
                      <span className="font-mono-num text-neutral-200">{ct.directionX.toFixed(1)}</span>
                    </div>
                    <input
                      type="range"
                      aria-label="Custom transition slide X"
                      min={-1}
                      max={1}
                      step={0.1}
                      value={ct.directionX}
                      onChange={(e) => updateCt({ directionX: Number(e.target.value) })}
                      className="w-full tc-range"
                    />
                  </div>
                  <div className="space-y-0.5">
                    <div className="flex justify-between text-[10px]">
                      <span className="text-neutral-400">Slide Y</span>
                      <span className="font-mono-num text-neutral-200">{ct.directionY.toFixed(1)}</span>
                    </div>
                    <input
                      type="range"
                      aria-label="Custom transition slide Y"
                      min={-1}
                      max={1}
                      step={0.1}
                      value={ct.directionY}
                      onChange={(e) => updateCt({ directionY: Number(e.target.value) })}
                      className="w-full tc-range"
                    />
                  </div>
                </div>
                <div className="space-y-0.5">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-neutral-400">Scale From</span>
                    <span className="font-mono-num text-neutral-200">{Math.round(ct.scaleFrom * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    aria-label="Custom transition scale"
                    min={0.4}
                    max={1.8}
                    step={0.05}
                    value={ct.scaleFrom}
                    onChange={(e) => updateCt({ scaleFrom: Number(e.target.value) })}
                    className="w-full tc-range"
                  />
                </div>
                <div className="space-y-0.5">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-neutral-400">Spin / Rotate</span>
                    <span className="font-mono-num text-neutral-200">{ct.rotateDeg}°</span>
                  </div>
                  <input
                    type="range"
                    aria-label="Custom transition rotation"
                    min={-45}
                    max={45}
                    step={1}
                    value={ct.rotateDeg}
                    onChange={(e) => updateCt({ rotateDeg: Number(e.target.value) })}
                    className="w-full tc-range"
                  />
                </div>
                <div className="space-y-0.5">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-neutral-400">Optical Blur</span>
                    <span className="font-mono-num text-neutral-200">{ct.blurPx}px</span>
                  </div>
                  <input
                    type="range"
                    aria-label="Custom transition blur"
                    min={0}
                    max={20}
                    step={1}
                    value={ct.blurPx}
                    onChange={(e) => updateCt({ blurPx: Number(e.target.value) })}
                    className="w-full tc-range"
                  />
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* VISUAL CLIP: ADJUSTMENT & PRO COLOR GRADING TAB */}
      {isVisualClip && selectedClip && videoTab === 'adjustment' && (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-neutral-200">Color Filter</span>
            <select
              aria-label="Quick color filter"
              value={selectedClip.filter}
              onChange={(e) =>
                onUpdateClip(selectedClip.id, (c) => ({
                  ...c,
                  filter: e.target.value as FilterPresetId,
                }))
              }
              className="h-7 bg-[#222225] rounded-md px-2 text-[11px] text-neutral-200 outline-none cursor-pointer"
            >
              {FILTER_PRESETS.map((f) => (
                <option key={f.id} value={f.id} className="bg-[#161617]">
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
            <div key={adj.key} className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-neutral-400">{adj.label}</span>
                <span className="font-mono-num text-neutral-200">
                  {selectedClip.adjustments[adj.key] ?? 0}
                </span>
              </div>
              <input
                type="range"
                aria-label={adj.label}
                min={adj.min}
                max={adj.max}
                value={selectedClip.adjustments[adj.key] ?? 0}
                onChange={(e) => updateAdj(adj.key, Number(e.target.value))}
                className="w-full tc-range"
              />
            </div>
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
            className="w-full h-8 rounded-lg bg-[#222225] hover:bg-[#2A2A2D] text-[11px] text-neutral-300 cursor-pointer"
          >
            Reset All Color Grading
          </button>
        </div>
      )}

      {/* TEXT OR DOC-CARD CLIP INSPECTOR: STYLE TAB */}
      {selectedClip?.trackType === 'text' && textTab === 'text' && (
        <div className="space-y-4">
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
          <StoryNoteControl clip={selectedClip} onUpdateClip={onUpdateClip} />
        </div>
      )}

      {/* TEXT CLIP INSPECTOR: TRANSFORM TAB */}
      {selectedClip?.trackType === 'text' && evaluatedTransform && textTab === 'transform' && (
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
      )}

      {/* TEXT CLIP INSPECTOR: ANIMATION TAB */}
      {selectedClip?.trackType === 'text' && selectedClip.textStyle && textTab === 'animation' && (
        <div className="space-y-2.5">
          <span className="text-[11px] font-medium text-neutral-200 block">
            Animated Text ({TEXT_ANIMS.length} Presets)
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            {TEXT_ANIMS.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => updateText({ animation: a.id })}
                className={`h-8 px-2.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                  selectedClip.textStyle?.animation === a.id
                    ? 'bg-[#112F33] text-[#00E5F5]'
                    : 'bg-[#222225] text-neutral-300 hover:bg-[#2A2A2D]'
                }`}
              >
                {a.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* AUDIO CLIP: PRO AUDIO EDITOR TAB */}
      {selectedClip?.trackType === 'audio' && audioTab === 'basic' && (
        <div className="space-y-4">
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
        <div className="space-y-4">
          <div className="space-y-2">
            <span className="text-[11px] font-medium text-neutral-200 block">Effect Preset</span>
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
                  className={`w-full h-8 px-3 rounded-lg text-left text-[11px] font-medium transition-colors cursor-pointer ${
                    selectedClip.effectPreset === fx.id
                      ? 'bg-[#251E35] text-[#C4B5FD]'
                      : 'bg-[#222225] text-neutral-300 hover:bg-[#2A2A2D]'
                  }`}
                >
                  {fx.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 pt-3 border-t border-white/[0.06]">
            <div className="flex justify-between text-[11px]">
              <span className="text-neutral-400">Effect Intensity</span>
              <span className="font-mono-num text-neutral-200">
                {Math.round((selectedClip.effectIntensity ?? 1) * 100)}%
              </span>
            </div>
            <input
              type="range"
              aria-label="Effect intensity"
              min={0.2}
              max={2}
              step={0.05}
              value={selectedClip.effectIntensity ?? 1}
              onChange={(e) =>
                onUpdateClip(selectedClip.id, (c) => ({
                  ...c,
                  effectIntensity: Number(e.target.value),
                }))
              }
              className="w-full tc-range"
            />
          </div>
        </div>
      )}
    </div>
  );

  /* Mobile Sheet Layout: horizontal top tab bar */
  if (compactMobile) {
    return (
      <aside aria-label="Details inspector" className="flex flex-col h-full min-h-0 bg-[#161617] w-full overflow-hidden">
        <div className="h-9 shrink-0 border-b border-white/[0.06] bg-[#161617] px-3.5 flex items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Inspector sections"
            className="flex items-center gap-4 overflow-x-auto tc-scroll h-full"
          >
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={tab.active}
                onClick={tab.onClick}
                className={`h-full relative px-0.5 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  tab.active ? 'text-[#00E5F5]' : 'text-[#8E8E93] hover:text-white'
                }`}
              >
                {tab.label}
                {tab.active && (
                  <span className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#00E5F5] rounded-full" />
                )}
              </button>
            ))}
          </div>
          {selectedClip && (
            <button
              type="button"
              onClick={() => onDeleteClip(selectedClip.id)}
              aria-label={`Delete ${selectedClip.name}`}
              className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-white/[0.06] text-[#8E8E93] hover:text-rose-400 transition-colors shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        {inspectorBody}
      </aside>
    );
  }

  /* CapCut Web Desktop Layout: Collapsible Parameter Drawer + Far-Right Vertical Icon Rail */
  return (
    <aside
      aria-label="Details inspector"
      className="flex flex-row h-full min-h-0 shrink-0 select-none relative"
    >
      {/* Collapse / Expand Edge Handle */}
      <button
        type="button"
        onClick={() => setDrawerOpen((v) => !v)}
        aria-label={drawerOpen ? 'Collapse inspector panel' : 'Expand inspector panel'}
        title={drawerOpen ? 'Collapse inspector' : 'Expand inspector'}
        className="absolute -left-2.5 top-1/2 -translate-y-1/2 z-30 w-5 h-10 rounded-l-md bg-[#222225] border border-r-0 border-white/[0.08] text-[#8E8E93] hover:text-white flex items-center justify-center shadow-md cursor-pointer"
      >
        {drawerOpen ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
      </button>

      {/* Parameter Drawer */}
      {drawerOpen && (
        <div className="w-[272px] xl:w-[292px] flex flex-col h-full min-h-0 bg-[#161617] border-l border-white/[0.06] overflow-hidden">
          {/* Clean Section Header */}
          <div className="h-9 shrink-0 border-b border-white/[0.06] px-3.5 flex items-center justify-between gap-2">
            <div className="min-w-0 flex items-center gap-2">
              <span className="text-[12px] font-semibold text-white truncate">
                {activeTabObj?.title || 'Details'}
              </span>
            </div>
            {selectedClip && (
              <button
                type="button"
                onClick={() => onDeleteClip(selectedClip.id)}
                aria-label={`Delete ${selectedClip.name}`}
                title="Delete selected clip"
                className="w-6 h-6 flex items-center justify-center rounded-md hover:bg-white/[0.06] text-[#8E8E93] hover:text-rose-400 transition-colors shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          {inspectorBody}
        </div>
      )}

      {/* Far-Right Vertical Tool Rail (CapCut Web signature rail) */}
      <div
        role="tablist"
        aria-label="Inspector sections"
        aria-orientation="vertical"
        className="w-[56px] shrink-0 bg-[#121213] border-l border-white/[0.06] py-2 flex flex-col items-center gap-1 overflow-y-auto tc-scroll"
      >
        {tabs.map((tab) => {
          const active = tab.active && drawerOpen;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              title={tab.title}
              onClick={() => {
                if (tab.active && drawerOpen) {
                  setDrawerOpen(false);
                } else {
                  tab.onClick();
                  setDrawerOpen(true);
                }
              }}
              className={`w-[46px] py-2 rounded-lg flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                active
                  ? 'text-[#00E5F5] bg-[#222225]'
                  : 'text-[#8E8E93] hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              {tab.icon}
              <span className="text-[10px] font-medium leading-none tracking-tight whitespace-nowrap">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </aside>
  );
});
