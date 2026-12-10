import React, { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type {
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
import { AudioDspControls } from './AudioDspControls';
import { ColorGradingControls } from './ColorGradingControls';
import { TextStyleControls } from './TextStyleControls';
import { TransformControls } from './TransformControls';

type VideoTab = 'video' | 'audio' | 'speed' | 'animation' | 'adjustment';
type TextTab = 'text' | 'transform' | 'animation';
type AudioTab = 'basic' | 'speed';

interface InspectorPanelProps {
  project: ProjectDocument;
  playheadTime: number;
  selectedClip: TimelineClip | null;
  selectedMedia: MediaAsset | null;
  onUpdateClip: (clipId: string, updater: (clip: TimelineClip) => TimelineClip) => void;
  onDeleteClip: (clipId: string) => void;
  onUpdateProject: (updater: (proj: ProjectDocument) => ProjectDocument) => void;
  onAutoSyncAudio: (audioClipId: string, mode: 'cuts-to-beats' | 'audio-to-first-cut') => void;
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
  onUpdateClip,
  onDeleteClip,
  onUpdateProject,
  onAutoSyncAudio,
  compactMobile = false,
}) => {
  const [videoTab, setVideoTab] = useState<VideoTab>('video');
  const [textTab, setTextTab] = useState<TextTab>('text');
  const [audioTab, setAudioTab] = useState<AudioTab>('basic');
  const [kfEasing, setKfEasing] = useState<KeyframeEasing>('ease-in-out');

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
          active ? 'text-[#FDE047] bg-[#FDE047]/15' : 'text-slate-500 hover:text-slate-200'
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

  const tabs: Array<{ id: string; label: string; active: boolean; onClick: () => void }> =
    !selectedClip
      ? [{ id: 'details', label: 'Details', active: true, onClick: () => {} }]
      : isVisualClip
      ? (
          [
            { id: 'video', label: 'Video' },
            { id: 'audio', label: 'Audio' },
            { id: 'speed', label: 'Speed' },
            { id: 'animation', label: 'Animation' },
            { id: 'adjustment', label: 'Adjustment' },
          ] as Array<{ id: VideoTab; label: string }>
        ).map((t) => ({
          ...t,
          active: videoTab === t.id,
          onClick: () => setVideoTab(t.id),
        }))
      : selectedClip.trackType === 'text'
      ? (
          [
            { id: 'text', label: 'Text' },
            { id: 'transform', label: 'Transform' },
            { id: 'animation', label: 'Animation' },
          ] as Array<{ id: TextTab; label: string }>
        ).map((t) => ({
          ...t,
          active: textTab === t.id,
          onClick: () => setTextTab(t.id),
        }))
      : selectedClip.trackType === 'audio'
      ? (
          [
            { id: 'basic', label: 'Basic' },
            { id: 'speed', label: 'Speed' },
          ] as Array<{ id: AudioTab; label: string }>
        ).map((t) => ({
          ...t,
          active: audioTab === t.id,
          onClick: () => setAudioTab(t.id),
        }))
      : [{ id: 'effect', label: 'Effect', active: true, onClick: () => {} }];

  return (
    <aside
      aria-label="Details inspector"
      className={`flex flex-col h-full min-h-0 bg-[#15161A] overflow-hidden ${
        compactMobile ? 'w-full' : 'w-full lg:rounded-lg lg:border lg:border-white/[0.05]'
      }`}
    >
      {/* CapCut Desktop Right Pane Horizontal Tab Header */}
      <div className="h-9 shrink-0 border-b border-white/[0.05] bg-[#18191E] px-3 flex items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Inspector sections"
          className="flex items-center gap-3.5 overflow-x-auto tc-scroll h-full"
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={tab.active}
              onClick={tab.onClick}
              className={`h-full relative px-0.5 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                tab.active ? 'text-[#00C4CC]' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {tab.label}
              {tab.active && (
                <span className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#00C4CC] rounded-full" />
              )}
            </button>
          ))}
        </div>

        {selectedClip && (
          <button
            type="button"
            onClick={() => onDeleteClip(selectedClip.id)}
            aria-label={`Delete ${selectedClip.name}`}
            title="Delete selected clip"
            className="min-h-[26px] min-w-[26px] flex items-center justify-center rounded hover:bg-rose-500/15 text-slate-400 hover:text-rose-400 transition-colors shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Inspector Scroll Body */}
      <div className="flex-1 min-h-0 overflow-y-auto tc-scroll p-3.5 space-y-4">
        {/* NO CLIP SELECTED -> Clean Unboxed Project Details */}
        {!selectedClip && (
          <div className="space-y-4">
            <div className="space-y-2 text-[11px] pb-3 border-b border-white/[0.05]">
              <div className="flex justify-between items-center">
                <span className="text-slate-400">Name</span>
                <span className="text-slate-100 font-medium truncate max-w-[165px]">{project.name}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-400">Aspect Ratio</span>
                <span className="font-mono-num text-slate-200">{project.aspectRatio}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-400">Frame Rate</span>
                <span className="font-mono-num text-slate-200">{project.fps} fps</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-400">Timeline Clips</span>
                <span className="font-mono-num text-slate-200">{project.clips.length}</span>
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-[11px] font-medium text-slate-300 block">Aspect Ratio</span>
              <div className="grid grid-cols-4 gap-1 p-1 rounded-md bg-[#0F1014]">
                {(['9:16', '16:9', '1:1', '4:5'] as AspectRatio[]).map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => onUpdateProject((p) => ({ ...p, aspectRatio: ratio }))}
                    className={`min-h-[26px] rounded text-[11px] font-medium transition-colors cursor-pointer ${
                      project.aspectRatio === ratio
                        ? 'bg-[#262933] text-[#00C4CC] ring-1 ring-[#00C4CC]/50'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {ratio}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-[11px] font-medium text-slate-300 block">Canvas Fill</span>
              <div className="flex items-center gap-2">
                {['#050608', '#111827', '#1E1B24', '#0B1E1D', '#FFFFFF'].map((bg) => (
                  <button
                    key={bg}
                    type="button"
                    aria-label={`Set background ${bg}`}
                    onClick={() => onUpdateProject((p) => ({ ...p, backgroundColor: bg }))}
                    className={`w-5 h-5 rounded-full border transition-transform cursor-pointer ${
                      project.backgroundColor === bg
                        ? 'border-[#00C4CC] ring-2 ring-[#00C4CC]/30 scale-105'
                        : 'border-white/20 hover:scale-105'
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
                className="w-full min-h-[30px] rounded bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-slate-300 cursor-pointer"
              >
                Clear {project.beatMarkers.length} Beat Markers
              </button>
            )}

            <p className="text-[11px] text-slate-500 leading-relaxed pt-2 border-t border-white/[0.05]">
              Click any clip on the timeline to edit Transform, Speed, Transitions, or Color Adjustments.
            </p>
          </div>
        )}

        {/* VISUAL CLIP: VIDEO TAB */}
        {isVisualClip && selectedClip && evaluatedTransform && videoTab === 'video' && (
          <div className="space-y-3.5">
            {/* Keyframe Easing & Clear Bar */}
            <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-[#101116] border border-white/[0.05]">
              <span className="text-[10px] text-slate-400">
                Easing {totalKeyframes > 0 ? `(${totalKeyframes} KF)` : ''}
              </span>
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Keyframe easing curve"
                  value={kfEasing}
                  onChange={(e) => setKfEasing(e.target.value as KeyframeEasing)}
                  className="h-6 rounded bg-[#1A1C23] border border-white/10 px-1.5 text-[10px] text-slate-200 outline-none"
                >
                  {EASINGS.map((es) => (
                    <option key={es.id} value={es.id}>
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
                    className="text-[10px] text-rose-400 hover:text-rose-300 cursor-pointer"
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
          </div>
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
          />
        )}

        {/* VISUAL OR AUDIO CLIP: SPEED TAB */}
        {selectedClip &&
          ((isVisualClip && videoTab === 'speed') ||
            (selectedClip.trackType === 'audio' && audioTab === 'speed')) && (
            <div className="space-y-4">
              <div className="flex justify-between items-center text-[11px]">
                <span className="font-semibold text-slate-200">Normal Speed</span>
                <span className="font-mono-num text-[#00C4CC] font-semibold">
                  {selectedClip.speed.toFixed(2)}x
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1 bg-[#0F1014] p-0.5 rounded-md border border-white/[0.04]">
                {[0.5, 1, 1.5, 2].map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => onUpdateClip(selectedClip.id, (c) => ({ ...c, speed: sp }))}
                    className={`min-h-[28px] rounded text-[11px] font-mono-num transition-colors cursor-pointer ${
                      selectedClip.speed === sp
                        ? 'bg-[#262933] text-white ring-1 ring-[#00C4CC]/70 font-semibold'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
                    }`}
                  >
                    {sp}x
                  </button>
                ))}
              </div>

              <input
                type="range"
                aria-label="Playback speed"
                min={0.25}
                max={3}
                step={0.05}
                value={selectedClip.speed}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, (c) => ({ ...c, speed: Number(e.target.value) }))
                }
                className="w-full tc-range"
              />
            </div>
          )}

        {/* VISUAL CLIP: ANIMATION / TRANSITION TAB */}
        {isVisualClip && selectedClip && videoTab === 'animation' && (
          <div className="space-y-4">
            <div className="space-y-2">
              <span className="text-[11px] font-semibold text-slate-200 block">In Transition</span>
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
                    className={`min-h-[30px] px-2 rounded text-[11px] font-medium cursor-pointer ${
                      selectedClip.transitionIn === tr.id
                        ? 'bg-[#00C4CC]/20 text-[#00C4CC] ring-1 ring-[#00C4CC]/60'
                        : 'bg-[#21232B] text-slate-300 hover:bg-[#2A2D37]'
                    }`}
                  >
                    {tr.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-slate-400">Transition Duration</span>
                <span className="font-mono-num text-slate-200">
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
                <div className="space-y-2.5 pt-3 border-t border-white/[0.06]">
                  <span className="text-[11px] font-semibold text-slate-200 block">
                    Custom Transition Builder
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-0.5">
                      <div className="flex justify-between text-[10px]">
                        <span className="text-slate-400">Slide X</span>
                        <span className="font-mono-num text-slate-200">{ct.directionX.toFixed(1)}</span>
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
                        <span className="text-slate-400">Slide Y</span>
                        <span className="font-mono-num text-slate-200">{ct.directionY.toFixed(1)}</span>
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
                      <span className="text-slate-400">Scale From</span>
                      <span className="font-mono-num text-slate-200">{Math.round(ct.scaleFrom * 100)}%</span>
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
                      <span className="text-slate-400">Spin / Rotate</span>
                      <span className="font-mono-num text-slate-200">{ct.rotateDeg}°</span>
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
                      <span className="text-slate-400">Optical Blur</span>
                      <span className="font-mono-num text-slate-200">{ct.blurPx}px</span>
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
              <span className="text-[11px] font-semibold text-slate-200">Color Filter</span>
              <select
                aria-label="Quick color filter"
                value={selectedClip.filter}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, (c) => ({
                    ...c,
                    filter: e.target.value as FilterPresetId,
                  }))
                }
                className="bg-[#21232B] border border-white/10 rounded px-2 py-1 text-[11px] text-slate-200 outline-none"
              >
                {FILTER_PRESETS.map((f) => (
                  <option key={f.id} value={f.id}>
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
                  <span className="text-slate-400">{adj.label}</span>
                  <span className="font-mono-num text-slate-200">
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
              className="w-full min-h-[30px] rounded bg-white/6 hover:bg-white/12 text-[11px] text-slate-300 cursor-pointer"
            >
              Reset All Color Grading
            </button>
          </div>
        )}

        {/* TEXT CLIP INSPECTOR: STYLE TAB */}
        {selectedClip?.trackType === 'text' && selectedClip.textStyle && textTab === 'text' && (
          <TextStyleControls style={selectedClip.textStyle} onChange={updateText} />
        )}

        {/* TEXT CLIP INSPECTOR: TRANSFORM TAB (Position, Scale, Rotation, Anchor Point, Opacity) */}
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
          <div className="space-y-2">
            <span className="text-[11px] font-semibold text-slate-200 block">
              Animated Text ({TEXT_ANIMS.length} Presets)
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {TEXT_ANIMS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => updateText({ animation: a.id })}
                  className={`min-h-[30px] px-2 rounded text-[11px] font-medium cursor-pointer ${
                    selectedClip.textStyle?.animation === a.id
                      ? 'bg-[#00C4CC]/20 text-[#00C4CC] ring-1 ring-[#00C4CC]/60'
                      : 'bg-[#21232B] text-slate-300 hover:bg-[#2A2D37]'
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
          />
        )}

        {/* EFFECT CLIP INSPECTOR */}
        {selectedClip?.trackType === 'effect' && (
          <div className="space-y-4">
            <div className="space-y-2">
              <span className="text-[11px] font-semibold text-slate-200 block">Effect Preset</span>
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
                    className={`w-full min-h-[30px] px-3 rounded text-left text-xs font-medium cursor-pointer ${
                      selectedClip.effectPreset === fx.id
                        ? 'bg-[#A78BFA]/20 text-[#A78BFA] ring-1 ring-[#A78BFA]/50'
                        : 'bg-[#21232B] text-slate-300 hover:bg-[#2A2D37]'
                    }`}
                  >
                    {fx.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1 pt-2 border-t border-white/[0.06]">
              <div className="flex justify-between text-[11px]">
                <span className="text-slate-400">Effect Intensity</span>
                <span className="font-mono-num text-slate-200">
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
    </aside>
  );
});
