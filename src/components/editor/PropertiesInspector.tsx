import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Diamond,
  Layers,
  Palette,
  RotateCcw,
  Scan,
  Scissors,
  Sliders,
  SlidersHorizontal,
  Snowflake,
  Type as TypeIcon,
  Unlink,
  Volume2,
} from 'lucide-react';
import React, {useState} from 'react';
import {useEditorStore} from '../../store/editorStore';
import type {
  AspectRatioPreset,
  AudioEffectType,
  BlendMode,
  ClipChromaKey,
  ClipColorAdjustments,
  ClipMask,
  EffectPresetId,
  FilterPresetId,
  KeyframeEasing,
  KeyframeProperty,
  MaskShape,
  TextAnimationType,
  TimelineClip,
  TransitionType,
} from '../../types/editor';
import {
  evaluateKeyframedValue,
  findKeyframeAtLocalTime,
  getPropertyKeyframes,
  KEYFRAME_TIME_TOLERANCE,
  upsertKeyframeInList,
} from '../../utils/keyframes';
import {
  BLEND_MODES,
  createDefaultChromaKey,
  createDefaultColor,
  createDefaultMask,
  createDefaultTransform,
  EFFECT_PRESETS,
  FILTER_PRESETS,
  FONT_FAMILIES,
  FPS_OPTIONS,
  RESOLUTION_PRESETS,
  SPEED_PRESETS,
  TRANSITION_LIBRARY,
} from '../../utils/presets';

interface KeyframeControlConfig {
  hasKeyframes: boolean;
  isActiveAtPlayhead: boolean;
  canJumpPrev: boolean;
  canJumpNext: boolean;
  easing?: KeyframeEasing;
  onToggle: () => void;
  onJumpPrev: () => void;
  onJumpNext: () => void;
  onChangeEasing?: (easing: KeyframeEasing) => void;
}

const SliderRow: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  keyframe?: KeyframeControlConfig;
  onChange: (val: number) => void;
}> = ({label, value, min, max, step = 1, unit = '', keyframe, onChange}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const commitDraft = () => {
    const parsed = Number(draft);
    if (Number.isFinite(parsed)) {
      const clamped = Math.max(min, Math.min(max, parsed));
      onChange(clamped);
    }
    setEditing(false);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs gap-1">
        <div className="flex items-center gap-1 min-w-0">
          <span className="text-gray-400 truncate">{label}</span>
          {keyframe && (
            <div className="flex items-center gap-0.5 shrink-0">
              {keyframe.hasKeyframes && (
                <button
                  type="button"
                  disabled={!keyframe.canJumpPrev}
                  onClick={keyframe.onJumpPrev}
                  title="Previous keyframe"
                  className="p-0.5 rounded-md text-gray-400 hover:text-white disabled:opacity-25 cursor-pointer disabled:cursor-default"
                >
                  <ChevronLeft className="w-2.5 h-2.5" />
                </button>
              )}
              <button
                type="button"
                onClick={keyframe.onToggle}
                title={
                  keyframe.isActiveAtPlayhead
                    ? 'Remove keyframe at playhead'
                    : 'Add keyframe at playhead'
                }
                className={`p-0.5 rounded-md transition-colors cursor-pointer ${
                  keyframe.isActiveAtPlayhead
                    ? 'text-[#B5ABFA]'
                    : keyframe.hasKeyframes
                    ? 'text-[#8C7FF0]/80 hover:text-[#B5ABFA]'
                    : 'text-gray-500 hover:text-gray-300'
                }`}
              >
                <Diamond
                  className={`w-2.5 h-2.5 ${
                    keyframe.isActiveAtPlayhead ? 'fill-[#7C6EE6]' : ''
                  }`}
                />
              </button>
              {keyframe.hasKeyframes && (
                <button
                  type="button"
                  disabled={!keyframe.canJumpNext}
                  onClick={keyframe.onJumpNext}
                  title="Next keyframe"
                  className="p-0.5 rounded-md text-gray-400 hover:text-white disabled:opacity-25 cursor-pointer disabled:cursor-default"
                >
                  <ChevronRight className="w-2.5 h-2.5" />
                </button>
              )}
            </div>
          )}
        </div>
        {editing ? (
          <input
            autoFocus
            type="number"
            min={min}
            max={max}
            step={step}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitDraft();
              if (e.key === 'Escape') setEditing(false);
            }}
            className="w-16 rounded-md border border-[#7C6EE6] bg-[#1B1E29] px-1.5 py-0.5 text-right font-mono-tabular text-xs text-gray-200 focus:outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setDraft(step < 1 ? value.toFixed(2) : String(Math.round(value)));
              setEditing(true);
            }}
            title="Click to enter exact value"
            className="font-mono-tabular text-gray-200 hover:text-[#A297F2] rounded-md px-1.5 py-0.5 -mr-1 hover:bg-[#1B1E29] transition-colors cursor-text shrink-0"
          >
            {step < 1 ? value.toFixed(2) : Math.round(value)}
            {unit}
          </button>
        )}
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="tc-slider w-full"
      />
      {keyframe?.isActiveAtPlayhead && keyframe.onChangeEasing && (
        <div className="flex items-center justify-between pt-0.5">
          <span className="text-[11px] text-[#9E93ED]">Keyframe Curve</span>
          <select
            value={keyframe.easing ?? 'ease-in-out'}
            onChange={(e) => keyframe.onChangeEasing?.(e.target.value as KeyframeEasing)}
            className="rounded-md border border-gray-800 bg-[#1B1E29] px-1.5 py-0.5 text-[11px] text-gray-200 focus:border-[#7C6EE6] focus:outline-none"
          >
            <option value="linear">Linear</option>
            <option value="ease-in">Ease In</option>
            <option value="ease-out">Ease Out</option>
            <option value="ease-in-out">Ease In-Out</option>
          </select>
        </div>
      )}
    </div>
  );
};

export const PropertiesInspector: React.FC = () => {
  const inspectorOpen = useEditorStore((s) => s.inspectorOpen);
  const setInspectorOpen = useEditorStore((s) => s.setInspectorOpen);
  const project = useEditorStore((s) => s.project);
  const clips = useEditorStore((s) => s.clips);
  const mediaAssets = useEditorStore((s) => s.mediaAssets);
  const selectedClipIds = useEditorStore((s) => s.selectedClipIds);
  const currentTime = useEditorStore((s) => s.currentTime);
  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);

  const updateClip = useEditorStore((s) => s.updateClip);
  const replaceClipMedia = useEditorStore((s) => s.replaceClipMedia);
  const freezeFrameSelectedClip = useEditorStore((s) => s.freezeFrameSelectedClip);
  const detachAudioFromClip = useEditorStore((s) => s.detachAudioFromClip);
  const toggleClipKeyframe = useEditorStore((s) => s.toggleClipKeyframe);
  const updateClipKeyframeEasing = useEditorStore((s) => s.updateClipKeyframeEasing);
  const updateProjectMeta = useEditorStore((s) => s.updateProjectMeta);

  const [videoTab, setVideoTab] = useState<'basic' | 'crop' | 'color' | 'audio' | 'transition'>('basic');

  if (!project) return null;

  const clip: TimelineClip | undefined = clips.find((c) => c.id === selectedClipIds[0]);
  const clipLocalTime = clip ? Math.max(0, Math.min(clip.duration, currentTime - clip.startTime)) : 0;

  const getKeyframedDisplay = (prop: KeyframeProperty, baseVal: number): number => {
    if (!clip) return baseVal;
    return evaluateKeyframedValue(clip, prop, baseVal, currentTime);
  };

  const makeKeyframeConfig = (prop: KeyframeProperty, currentVal: number): KeyframeControlConfig | undefined => {
    if (!clip) return undefined;
    const list = getPropertyKeyframes(clip, prop);
    const activeKf = findKeyframeAtLocalTime(clip, prop, clipLocalTime);
    const prevKf = [...list].reverse().find((k) => k.time < clipLocalTime - KEYFRAME_TIME_TOLERANCE);
    const nextKf = list.find((k) => k.time > clipLocalTime + KEYFRAME_TIME_TOLERANCE);
    return {
      hasKeyframes: list.length > 0,
      isActiveAtPlayhead: Boolean(activeKf),
      canJumpPrev: Boolean(prevKf),
      canJumpNext: Boolean(nextKf),
      easing: activeKf?.easing,
      onToggle: () => toggleClipKeyframe(clip.id, prop, currentVal, activeKf?.easing ?? 'ease-in-out'),
      onJumpPrev: () => {
        if (prevKf) setCurrentTime(clip.startTime + prevKf.time);
      },
      onJumpNext: () => {
        if (nextKf) setCurrentTime(clip.startTime + nextKf.time);
      },
      onChangeEasing: (easing) => updateClipKeyframeEasing(clip.id, prop, easing),
    };
  };

  const updateTransformProp = (
    prop: 'x' | 'y' | 'scale' | 'rotation' | 'opacity',
    val: number
  ) => {
    if (!clip) return;
    updateClip(
      clip.id,
      (c) => {
        const hasKf = getPropertyKeyframes(c, prop).length > 0;
        if (hasKf) {
          const lt = Math.max(0, Math.min(c.duration, currentTime - c.startTime));
          const active = findKeyframeAtLocalTime(c, prop, lt);
          return {
            ...c,
            keyframes: upsertKeyframeInList(c.keyframes, prop, lt, val, active?.easing ?? 'ease-in-out'),
          };
        }
        return {...c, transform: {...c.transform, [prop]: val}};
      },
      true,
      'Adjust transform'
    );
  };

  const updateTransform = (patch: Partial<TimelineClip['transform']>) => {
    if (!clip) return;
    updateClip(clip.id, (c) => ({...c, transform: {...c.transform, ...patch}}), true, 'Adjust transform');
  };

  const updateColor = (patch: Partial<ClipColorAdjustments>) => {
    if (!clip) return;
    updateClip(clip.id, (c) => ({...c, color: {...c.color, ...patch}}), true, 'Adjust color');
  };

  const updateAudio = (patch: Partial<TimelineClip['audio']>) => {
    if (!clip) return;
    updateClip(clip.id, (c) => ({...c, audio: {...c.audio, ...patch}}), true, 'Adjust audio');
  };

  const updateVolumeValue = (volRatio: number) => {
    if (!clip) return;
    updateClip(
      clip.id,
      (c) => {
        const hasKf = getPropertyKeyframes(c, 'volume').length > 0;
        if (hasKf) {
          const lt = Math.max(0, Math.min(c.duration, currentTime - c.startTime));
          const active = findKeyframeAtLocalTime(c, 'volume', lt);
          return {
            ...c,
            keyframes: upsertKeyframeInList(c.keyframes, 'volume', lt, volRatio, active?.easing ?? 'ease-in-out'),
          };
        }
        return {...c, audio: {...c.audio, volume: volRatio}};
      },
      true,
      'Adjust volume'
    );
  };

  const updateMask = (patch: Partial<ClipMask>) => {
    if (!clip) return;
    updateClip(
      clip.id,
      (c) => ({...c, mask: {...(c.mask ?? createDefaultMask()), ...patch}}),
      true,
      'Adjust mask'
    );
  };

  const updateChromaKey = (patch: Partial<ClipChromaKey>) => {
    if (!clip) return;
    updateClip(
      clip.id,
      (c) => ({...c, chromaKey: {...(c.chromaKey ?? createDefaultChromaKey()), ...patch}}),
      true,
      'Adjust chroma key'
    );
  };

  const renderMaskSection = () => {
    if (!clip) return null;
    const mask = clip.mask ?? createDefaultMask();
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-gray-200 flex items-center gap-1.5">
            <Scan className="w-4 h-4 text-[#8C7FF0]" />
            Shape Mask
          </span>
          {mask.shape !== 'none' && (
            <button
              type="button"
              onClick={() => updateMask(createDefaultMask())}
              className="text-xs text-gray-400 hover:text-gray-200 cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {(
            [
              {id: 'none', label: 'None'},
              {id: 'rectangle', label: 'Rect'},
              {id: 'circle', label: 'Circle'},
              {id: 'linear', label: 'Split'},
            ] as const
          ).map((sh) => (
            <button
              key={sh.id}
              type="button"
              onClick={() => updateMask({shape: sh.id as MaskShape})}
              className={`rounded-md py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                mask.shape === sh.id
                  ? 'bg-[#7C6EE6] text-white'
                  : 'bg-[#1B1E29] text-gray-400 hover:text-gray-200 border border-gray-800'
              }`}
            >
              {sh.label}
            </button>
          ))}
        </div>

        {mask.shape !== 'none' && (
          <div className="space-y-2.5 pt-1">
            <SliderRow
              label="Mask X"
              value={mask.x}
              min={-50}
              max={50}
              unit="%"
              onChange={(v) => updateMask({x: v})}
            />
            <SliderRow
              label="Mask Y"
              value={mask.y}
              min={-50}
              max={50}
              unit="%"
              onChange={(v) => updateMask({y: v})}
            />
            {mask.shape !== 'linear' && (
              <>
                <SliderRow
                  label="Width"
                  value={mask.width}
                  min={5}
                  max={100}
                  unit="%"
                  onChange={(v) => updateMask({width: v})}
                />
                <SliderRow
                  label="Height"
                  value={mask.height}
                  min={5}
                  max={100}
                  unit="%"
                  onChange={(v) => updateMask({height: v})}
                />
              </>
            )}
            <SliderRow
              label="Rotation"
              value={mask.rotation}
              min={-180}
              max={180}
              unit="°"
              onChange={(v) => updateMask({rotation: v})}
            />
            <SliderRow
              label="Feather"
              value={mask.feather}
              min={0}
              max={60}
              unit="px"
              onChange={(v) => updateMask({feather: v})}
            />
            <label className="flex items-center justify-between text-xs text-gray-400 pt-1 cursor-pointer">
              <span>Invert Mask</span>
              <input
                type="checkbox"
                checked={mask.invert}
                onChange={(e) => updateMask({invert: e.target.checked})}
                className="accent-[#7C6EE6] cursor-pointer"
              />
            </label>
          </div>
        )}
      </div>
    );
  };

  const handleSpeedChange = (newSpeed: number) => {
    if (!clip) return;
    const clampedSpeed = Math.max(0.25, Math.min(4, newSpeed));
    updateClip(
      clip.id,
      (c) => {
        if (c.kind === 'video' || c.kind === 'audio') {
          const sourceSpan = Math.max(0.2, c.sourceEnd - c.sourceStart);
          return {
            ...c,
            speed: clampedSpeed,
            duration: Number((sourceSpan / clampedSpeed).toFixed(3)),
          };
        }
        return {...c, speed: clampedSpeed};
      },
      true,
      `Set speed ${clampedSpeed}x`
    );
  };

  const railItems: Array<{
    id: string;
    label: string;
    icon: React.ComponentType<{className?: string}>;
    active: boolean;
    onClick: () => void;
  }> = !clip
    ? [
        {
          id: 'canvas',
          label: 'Canvas',
          icon: SlidersHorizontal,
          active: inspectorOpen,
          onClick: () => setInspectorOpen(!inspectorOpen),
        },
      ]
    : clip.kind === 'audio'
    ? [
        {
          id: 'audio',
          label: 'Audio',
          icon: Volume2,
          active: inspectorOpen,
          onClick: () => setInspectorOpen(!inspectorOpen),
        },
      ]
    : clip.kind === 'text'
    ? [
        {
          id: 'text',
          label: 'Text',
          icon: TypeIcon,
          active: inspectorOpen,
          onClick: () => setInspectorOpen(!inspectorOpen),
        },
      ]
    : clip.kind === 'adjustment'
    ? [
        {
          id: 'adjust',
          label: 'Adjust',
          icon: Sliders,
          active: inspectorOpen,
          onClick: () => setInspectorOpen(!inspectorOpen),
        },
      ]
    : [
        {
          id: 'basic',
          label: 'Basic',
          icon: SlidersHorizontal,
          active: inspectorOpen && videoTab === 'basic',
          onClick: () => {
            if (inspectorOpen && videoTab === 'basic') setInspectorOpen(false);
            else {
              setVideoTab('basic');
              setInspectorOpen(true);
            }
          },
        },
        {
          id: 'crop',
          label: 'Mask',
          icon: Scan,
          active: inspectorOpen && videoTab === 'crop',
          onClick: () => {
            if (inspectorOpen && videoTab === 'crop') setInspectorOpen(false);
            else {
              setVideoTab('crop');
              setInspectorOpen(true);
            }
          },
        },
        {
          id: 'color',
          label: 'Color',
          icon: Palette,
          active: inspectorOpen && videoTab === 'color',
          onClick: () => {
            if (inspectorOpen && videoTab === 'color') setInspectorOpen(false);
            else {
              setVideoTab('color');
              setInspectorOpen(true);
            }
          },
        },
        ...(clip.kind === 'video'
          ? [
              {
                id: 'audio',
                label: 'Audio',
                icon: Volume2,
                active: inspectorOpen && videoTab === 'audio',
                onClick: () => {
                  if (inspectorOpen && videoTab === 'audio') setInspectorOpen(false);
                  else {
                    setVideoTab('audio');
                    setInspectorOpen(true);
                  }
                },
              },
            ]
          : []),
        {
          id: 'transition',
          label: 'Trans',
          icon: ArrowLeftRight,
          active: inspectorOpen && videoTab === 'transition',
          onClick: () => {
            if (inspectorOpen && videoTab === 'transition') setInspectorOpen(false);
            else {
              setVideoTab('transition');
              setInspectorOpen(true);
            }
          },
        },
      ];

  return (
    <div className="flex shrink-0 min-h-0 select-none">
      {inspectorOpen && (
        <aside className="w-[260px] xl:w-[280px] shrink-0 border-l border-gray-800 bg-[#13151C] flex flex-col min-h-0">
          {/* Header */}
          <div className="h-10 shrink-0 px-3.5 border-b border-gray-800 flex items-center justify-between">
            <span className="font-display text-sm font-semibold text-gray-200 truncate">
              {clip ? clip.name : 'Canvas'}
            </span>
            <button
              type="button"
              onClick={() => setInspectorOpen(false)}
              title="Collapse Panel"
              className="p-1 rounded-md text-gray-400 hover:bg-[#1B1E29] hover:text-gray-200 transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

      {!clip ? (
        <div className="flex-1 overflow-y-auto p-3.5">
          <div className="rounded-md border border-gray-800 bg-[#1B1E29] p-3.5 space-y-3">
            {/* Resolution Preset Card */}
            <div className="space-y-1">
              <label className="block text-xs text-gray-400">Resolution</label>
              <select
                value={project.aspectRatio}
                onChange={(e) => {
                  const preset = RESOLUTION_PRESETS.find((r) => r.id === e.target.value);
                  if (preset) {
                    updateProjectMeta({
                      aspectRatio: preset.id as AspectRatioPreset,
                      width: preset.width,
                      height: preset.height,
                    });
                  }
                }}
                className="w-full h-9 rounded-md border border-gray-800 bg-[#12141B] px-2.5 text-xs font-medium text-gray-200 focus:border-[#7C6EE6] focus:outline-none cursor-pointer"
              >
                {RESOLUTION_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Width & Height Input Cards */}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="block text-xs text-gray-400">Width</label>
                <input
                  type="number"
                  min={240}
                  max={3840}
                  step={2}
                  value={project.width}
                  onChange={(e) => {
                    const nextW = Math.max(240, Math.min(3840, Number(e.target.value) || 1920));
                    updateProjectMeta({width: nextW, aspectRatio: 'custom'});
                  }}
                  className="w-full h-9 rounded-md border border-gray-800 bg-[#12141B] px-2.5 text-xs font-mono-tabular text-gray-200 focus:border-[#7C6EE6] focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs text-gray-400">Height</label>
                <input
                  type="number"
                  min={240}
                  max={3840}
                  step={2}
                  value={project.height}
                  onChange={(e) => {
                    const nextH = Math.max(240, Math.min(3840, Number(e.target.value) || 1080));
                    updateProjectMeta({height: nextH, aspectRatio: 'custom'});
                  }}
                  className="w-full h-9 rounded-md border border-gray-800 bg-[#12141B] px-2.5 text-xs font-mono-tabular text-gray-200 focus:border-[#7C6EE6] focus:outline-none"
                />
              </div>
            </div>

            {/* Frame Rate Dropdown Card */}
            <div className="space-y-1">
              <label className="block text-xs text-gray-400">Frame Rate</label>
              <select
                value={project.fps}
                onChange={(e) => updateProjectMeta({fps: Number(e.target.value) as typeof project.fps})}
                className="w-full h-9 rounded-md border border-gray-800 bg-[#12141B] px-2.5 text-xs font-mono-tabular font-medium text-gray-200 focus:border-[#7C6EE6] focus:outline-none cursor-pointer"
              >
                {FPS_OPTIONS.map((f) => (
                  <option key={f} value={f}>
                    {f} FPS
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      ) : clip.kind === 'audio' ? (
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-200 flex items-center gap-1.5">
              <Volume2 className="w-4 h-4 text-emerald-400" />
              Audio Settings
            </span>
            <button
              type="button"
              onClick={() => updateAudio({muted: !clip.audio.muted})}
              className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                clip.audio.muted ? 'bg-rose-500/20 text-rose-300' : 'bg-[#1B1E29] text-gray-300 border border-gray-800'
              }`}
            >
              {clip.audio.muted ? 'Muted' : 'Active'}
            </button>
          </div>

          <SliderRow
            label="Volume"
            value={getKeyframedDisplay('volume', clip.audio.volume) * 100}
            min={0}
            max={200}
            unit="%"
            keyframe={makeKeyframeConfig('volume', getKeyframedDisplay('volume', clip.audio.volume))}
            onChange={(v) => updateVolumeValue(v / 100)}
          />
          <SliderRow
            label="Fade In"
            value={clip.audio.fadeIn}
            min={0}
            max={Math.min(5, clip.duration / 2)}
            step={0.1}
            unit="s"
            onChange={(v) => updateAudio({fadeIn: v})}
          />
          <SliderRow
            label="Fade Out"
            value={clip.audio.fadeOut}
            min={0}
            max={Math.min(5, clip.duration / 2)}
            step={0.1}
            unit="s"
            onChange={(v) => updateAudio({fadeOut: v})}
          />

          <div className="space-y-1.5">
            <label className="text-xs text-gray-400">Speed</label>
            <div className="grid grid-cols-4 gap-1.5">
              {SPEED_PRESETS.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => handleSpeedChange(sp)}
                  className={`rounded-md py-1 text-xs font-mono-tabular cursor-pointer ${
                    Math.abs(clip.speed - sp) < 0.01
                      ? 'bg-[#7C6EE6] text-white'
                      : 'bg-[#1B1E29] text-gray-400 hover:text-gray-200 border border-gray-800'
                  }`}
                >
                  {sp}x
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-gray-400">Audio Effect</label>
            <select
              value={clip.audio.effect}
              onChange={(e) => updateAudio({effect: e.target.value as AudioEffectType})}
              className="w-full rounded-md border border-gray-800 bg-[#1B1E29] px-2.5 py-2 text-xs text-gray-200 focus:border-[#7C6EE6] focus:outline-none"
            >
              <option value="none">None (Original)</option>
              <option value="warm">Warm (Low-pass)</option>
              <option value="bright">Bright (Presence Boost)</option>
              <option value="bass-boost">Bass Boost</option>
              <option value="telephone">Telephone Bandpass</option>
            </select>
          </div>
        </div>
      ) : clip.kind === 'text' && clip.textData ? (
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs text-gray-400">Text Content</label>
            <textarea
              rows={3}
              value={clip.textData.content}
              onChange={(e) =>
                updateClip(
                  clip.id,
                  (c) => ({...c, textData: {...c.textData!, content: e.target.value}}),
                  true,
                  'Edit text content'
                )
              }
              className="w-full rounded-md border border-gray-800 bg-[#1B1E29] px-2.5 py-2 text-xs text-gray-200 focus:border-[#7C6EE6] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-xs text-gray-400">Font Family</label>
              <select
                value={clip.textData.fontFamily}
                onChange={(e) =>
                  updateClip(clip.id, (c) => ({...c, textData: {...c.textData!, fontFamily: e.target.value}}))
                }
                className="w-full rounded-md border border-gray-800 bg-[#1B1E29] px-2 py-1.5 text-xs text-gray-200 focus:border-[#7C6EE6] focus:outline-none"
              >
                {FONT_FAMILIES.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs text-gray-400">Weight</label>
              <select
                value={clip.textData.fontWeight}
                onChange={(e) =>
                  updateClip(clip.id, (c) => ({
                    ...c,
                    textData: {...c.textData!, fontWeight: e.target.value as NonNullable<TimelineClip['textData']>['fontWeight']},
                  }))
                }
                className="w-full rounded-md border border-gray-800 bg-[#1B1E29] px-2 py-1.5 text-xs text-gray-200 focus:border-[#7C6EE6] focus:outline-none"
              >
                <option value="400">Regular</option>
                <option value="500">Medium</option>
                <option value="600">SemiBold</option>
                <option value="700">Bold</option>
                <option value="800">ExtraBold</option>
              </select>
            </div>
          </div>

          <SliderRow
            label="Font Size"
            value={clip.textData.fontSize}
            min={16}
            max={160}
            unit="px"
            onChange={(v) =>
              updateClip(clip.id, (c) => ({...c, textData: {...c.textData!, fontSize: v}}))
            }
          />

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-xs text-gray-400">Text Color</label>
              <input
                type="color"
                value={clip.textData.color}
                onChange={(e) =>
                  updateClip(clip.id, (c) => ({...c, textData: {...c.textData!, color: e.target.value}}))
                }
                className="w-full h-8 rounded-md border border-gray-800 bg-[#1B1E29] cursor-pointer"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-gray-400">Align</label>
              <div className="flex rounded-md border border-gray-800 bg-[#1B1E29] overflow-hidden">
                {(['left', 'center', 'right'] as const).map((al) => (
                  <button
                    key={al}
                    type="button"
                    onClick={() =>
                      updateClip(clip.id, (c) => ({...c, textData: {...c.textData!, align: al}}))
                    }
                    className={`flex-1 py-1.5 text-xs capitalize cursor-pointer ${
                      clip.textData?.align === al ? 'bg-[#7C6EE6] text-white' : 'text-gray-400 hover:text-gray-200'
                    }`}
                  >
                    {al}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <SliderRow
            label="Letter Spacing"
            value={clip.textData.letterSpacing}
            min={-4}
            max={20}
            unit="px"
            onChange={(v) =>
              updateClip(clip.id, (c) => ({...c, textData: {...c.textData!, letterSpacing: v}}))
            }
          />
          <SliderRow
            label="Line Height"
            value={clip.textData.lineHeight}
            min={0.9}
            max={2}
            step={0.05}
            onChange={(v) =>
              updateClip(clip.id, (c) => ({...c, textData: {...c.textData!, lineHeight: v}}))
            }
          />

          <div className="border-t border-gray-800 pt-3 space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-xs text-gray-400">Stroke Color</label>
                <input
                  type="color"
                  value={clip.textData.strokeColor}
                  onChange={(e) =>
                    updateClip(clip.id, (c) => ({...c, textData: {...c.textData!, strokeColor: e.target.value}}))
                  }
                  className="w-full h-7 rounded-md border border-gray-800 bg-[#1B1E29]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-gray-400">Box Fill</label>
                <input
                  type="color"
                  value={clip.textData.backgroundColor}
                  onChange={(e) =>
                    updateClip(clip.id, (c) => ({
                      ...c,
                      textData: {...c.textData!, backgroundColor: e.target.value},
                    }))
                  }
                  className="w-full h-7 rounded-md border border-gray-800 bg-[#1B1E29]"
                />
              </div>
            </div>
            <SliderRow
              label="Stroke Width"
              value={clip.textData.strokeWidth}
              min={0}
              max={16}
              unit="px"
              onChange={(v) =>
                updateClip(clip.id, (c) => ({...c, textData: {...c.textData!, strokeWidth: v}}))
              }
            />
            <SliderRow
              label="Shadow Blur"
              value={clip.textData.shadowBlur}
              min={0}
              max={40}
              unit="px"
              onChange={(v) =>
                updateClip(clip.id, (c) => ({...c, textData: {...c.textData!, shadowBlur: v}}))
              }
            />
            <SliderRow
              label="Background Opacity"
              value={clip.textData.backgroundOpacity * 100}
              min={0}
              max={100}
              unit="%"
              onChange={(v) =>
                updateClip(clip.id, (c) => ({...c, textData: {...c.textData!, backgroundOpacity: v / 100}}))
              }
            />
          </div>

          <div className="border-t border-gray-800 pt-3 space-y-2.5">
            <SliderRow
              label="Position X"
              value={getKeyframedDisplay('x', clip.transform.x)}
              min={-960}
              max={960}
              unit="px"
              keyframe={makeKeyframeConfig('x', getKeyframedDisplay('x', clip.transform.x))}
              onChange={(v) => updateTransformProp('x', v)}
            />
            <SliderRow
              label="Position Y"
              value={getKeyframedDisplay('y', clip.transform.y)}
              min={-640}
              max={640}
              unit="px"
              keyframe={makeKeyframeConfig('y', getKeyframedDisplay('y', clip.transform.y))}
              onChange={(v) => updateTransformProp('y', v)}
            />
            <SliderRow
              label="Rotation"
              value={getKeyframedDisplay('rotation', clip.transform.rotation)}
              min={-180}
              max={180}
              unit="°"
              keyframe={makeKeyframeConfig('rotation', getKeyframedDisplay('rotation', clip.transform.rotation))}
              onChange={(v) => updateTransformProp('rotation', v)}
            />
            <SliderRow
              label="Opacity"
              value={getKeyframedDisplay('opacity', clip.transform.opacity) * 100}
              min={0}
              max={100}
              unit="%"
              keyframe={makeKeyframeConfig('opacity', getKeyframedDisplay('opacity', clip.transform.opacity))}
              onChange={(v) => updateTransformProp('opacity', v / 100)}
            />
            <div className="space-y-1">
              <label className="text-xs text-gray-400">Blend Mode</label>
              <select
                value={clip.blendMode ?? 'source-over'}
                onChange={(e) =>
                  updateClip(clip.id, (c) => ({...c, blendMode: e.target.value as BlendMode}), true, 'Blend mode')
                }
                className="w-full rounded-md border border-gray-800 bg-[#1B1E29] px-2.5 py-1.5 text-xs text-gray-200 focus:border-[#7C6EE6] focus:outline-none"
              >
                {BLEND_MODES.map((bm) => (
                  <option key={bm.id} value={bm.id}>
                    {bm.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="border-t border-gray-800 pt-3 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-xs text-gray-400">Animate In</label>
                <select
                  value={clip.textData.animationIn}
                  onChange={(e) =>
                    updateClip(clip.id, (c) => ({
                      ...c,
                      textData: {...c.textData!, animationIn: e.target.value as TextAnimationType},
                    }))
                  }
                  className="w-full rounded-md border border-gray-800 bg-[#1B1E29] px-2 py-1.5 text-xs text-gray-200 focus:border-[#7C6EE6] focus:outline-none"
                >
                  <option value="none">None</option>
                  <option value="fade">Fade In</option>
                  <option value="slide-up">Slide Up</option>
                  <option value="slide-down">Slide Down</option>
                  <option value="slide-left">Slide Left</option>
                  <option value="scale">Scale In</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs text-gray-400">Animate Out</label>
                <select
                  value={clip.textData.animationOut}
                  onChange={(e) =>
                    updateClip(clip.id, (c) => ({
                      ...c,
                      textData: {...c.textData!, animationOut: e.target.value as TextAnimationType},
                    }))
                  }
                  className="w-full rounded-md border border-gray-800 bg-[#1B1E29] px-2 py-1.5 text-xs text-gray-200 focus:border-[#7C6EE6] focus:outline-none"
                >
                  <option value="none">None</option>
                  <option value="fade">Fade Out</option>
                  <option value="slide-up">Slide Up</option>
                  <option value="slide-down">Slide Down</option>
                  <option value="slide-left">Slide Left</option>
                  <option value="scale">Scale Out</option>
                </select>
              </div>
            </div>
            <SliderRow
              label="Animation Duration"
              value={clip.textData.animationDuration}
              min={0.1}
              max={2}
              step={0.05}
              unit="s"
              onChange={(v) =>
                updateClip(clip.id, (c) => ({...c, textData: {...c.textData!, animationDuration: v}}))
              }
            />
          </div>
        </div>
      ) : clip.kind === 'adjustment' ? (
        /* Adjustment Layer Inspector */
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-cyan-200 flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-cyan-400" />
              Adjustment Layer
            </span>
            <button
              type="button"
              onClick={() => updateClip(clip.id, (c) => ({...c, color: createDefaultColor()}))}
              className="text-xs text-gray-400 hover:text-gray-200 cursor-pointer"
            >
              Reset
            </button>
          </div>

          <SliderRow
            label="Strength (Opacity)"
            value={getKeyframedDisplay('opacity', clip.transform.opacity) * 100}
            min={0}
            max={100}
            unit="%"
            keyframe={makeKeyframeConfig('opacity', getKeyframedDisplay('opacity', clip.transform.opacity))}
            onChange={(v) => updateTransformProp('opacity', v / 100)}
          />

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-xs text-gray-400">Filter Preset</label>
              <select
                value={clip.color.filterPreset}
                onChange={(e) => updateColor({filterPreset: e.target.value as FilterPresetId})}
                className="w-full rounded-md border border-gray-800 bg-[#1B1E29] px-2 py-1.5 text-xs text-gray-200 focus:border-[#7C6EE6] focus:outline-none"
              >
                {FILTER_PRESETS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs text-gray-400">Effect Preset</label>
              <select
                value={clip.color.effectPreset}
                onChange={(e) => updateColor({effectPreset: e.target.value as EffectPresetId})}
                className="w-full rounded-md border border-gray-800 bg-[#1B1E29] px-2 py-1.5 text-xs text-gray-200 focus:border-[#7C6EE6] focus:outline-none"
              >
                {EFFECT_PRESETS.map((fx) => (
                  <option key={fx.id} value={fx.id}>
                    {fx.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="border-t border-gray-800 pt-3 space-y-3">
            <SliderRow label="Brightness" value={clip.color.brightness} min={-100} max={100} onChange={(v) => updateColor({brightness: v})} />
            <SliderRow label="Contrast" value={clip.color.contrast} min={-100} max={100} onChange={(v) => updateColor({contrast: v})} />
            <SliderRow label="Saturation" value={clip.color.saturation} min={-100} max={100} onChange={(v) => updateColor({saturation: v})} />
            <SliderRow label="Exposure" value={clip.color.exposure} min={-100} max={100} onChange={(v) => updateColor({exposure: v})} />
            <SliderRow label="Temperature" value={clip.color.temperature} min={-100} max={100} onChange={(v) => updateColor({temperature: v})} />
            <SliderRow label="Tint" value={clip.color.tint} min={-100} max={100} onChange={(v) => updateColor({tint: v})} />
            <SliderRow label="Highlights" value={clip.color.highlights} min={-100} max={100} onChange={(v) => updateColor({highlights: v})} />
            <SliderRow label="Shadows" value={clip.color.shadows} min={-100} max={100} onChange={(v) => updateColor({shadows: v})} />
            <SliderRow label="Sharpness" value={clip.color.sharpness} min={0} max={100} onChange={(v) => updateColor({sharpness: v})} />
            <SliderRow label="Vignette" value={clip.color.vignette} min={0} max={100} onChange={(v) => updateColor({vignette: v})} />
          </div>

          <div className="border-t border-gray-800 pt-3">
            {renderMaskSection()}
          </div>
        </div>
      ) : (
        /* Video / Image / Sticker Inspector */
        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
            {videoTab === 'basic' && (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-gray-200">Transform & Speed</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateClip(clip.id, (c) => ({
                        ...c,
                        transform: createDefaultTransform(),
                        keyframes: c.keyframes?.filter((k) => k.property === 'volume'),
                      }))
                    }
                    className="flex items-center gap-1 text-xs text-gray-400 hover:text-gray-200 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset
                  </button>
                </div>

                <SliderRow
                  label="Scale"
                  value={getKeyframedDisplay('scale', clip.transform.scale) * 100}
                  min={10}
                  max={300}
                  unit="%"
                  keyframe={makeKeyframeConfig('scale', getKeyframedDisplay('scale', clip.transform.scale))}
                  onChange={(v) => updateTransformProp('scale', v / 100)}
                />
                <SliderRow
                  label="Position X"
                  value={getKeyframedDisplay('x', clip.transform.x)}
                  min={-960}
                  max={960}
                  unit="px"
                  keyframe={makeKeyframeConfig('x', getKeyframedDisplay('x', clip.transform.x))}
                  onChange={(v) => updateTransformProp('x', v)}
                />
                <SliderRow
                  label="Position Y"
                  value={getKeyframedDisplay('y', clip.transform.y)}
                  min={-640}
                  max={640}
                  unit="px"
                  keyframe={makeKeyframeConfig('y', getKeyframedDisplay('y', clip.transform.y))}
                  onChange={(v) => updateTransformProp('y', v)}
                />
                <SliderRow
                  label="Rotation"
                  value={getKeyframedDisplay('rotation', clip.transform.rotation)}
                  min={-180}
                  max={180}
                  unit="°"
                  keyframe={makeKeyframeConfig('rotation', getKeyframedDisplay('rotation', clip.transform.rotation))}
                  onChange={(v) => updateTransformProp('rotation', v)}
                />
                <SliderRow
                  label="Opacity"
                  value={getKeyframedDisplay('opacity', clip.transform.opacity) * 100}
                  min={0}
                  max={100}
                  unit="%"
                  keyframe={makeKeyframeConfig('opacity', getKeyframedDisplay('opacity', clip.transform.opacity))}
                  onChange={(v) => updateTransformProp('opacity', v / 100)}
                />

                <div className="space-y-1">
                  <label className="text-xs text-gray-400">Blend Mode</label>
                  <select
                    value={clip.blendMode ?? 'source-over'}
                    onChange={(e) =>
                      updateClip(clip.id, (c) => ({...c, blendMode: e.target.value as BlendMode}), true, 'Blend mode')
                    }
                    className="w-full rounded-md border border-gray-800 bg-[#1B1E29] px-2.5 py-1.5 text-xs text-gray-200 focus:border-[#7C6EE6] focus:outline-none"
                  >
                    {BLEND_MODES.map((bm) => (
                      <option key={bm.id} value={bm.id}>
                        {bm.name}
                      </option>
                    ))}
                  </select>
                </div>

                {(clip.kind === 'video' || clip.kind === 'image') && (() => {
                  const ck = clip.chromaKey ?? createDefaultChromaKey();
                  return (
                    <div className="border-t border-gray-800 pt-3 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-gray-200">Chroma Key</span>
                        <label className="flex items-center gap-1.5 text-xs text-gray-400 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={ck.enabled}
                            onChange={(e) => updateChromaKey({enabled: e.target.checked})}
                            className="accent-[#7C6EE6] cursor-pointer"
                          />
                          <span>{ck.enabled ? 'On' : 'Off'}</span>
                        </label>
                      </div>
                      {ck.enabled && (
                        <div className="space-y-2.5 rounded-md border border-gray-800 bg-[#1B1E29]/80 p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs text-gray-400">Key Color</span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => updateChromaKey({color: '#00D936'})}
                                title="Green Screen"
                                className="w-4 h-4 rounded-full bg-[#00D936] border border-white/30 cursor-pointer"
                              />
                              <button
                                type="button"
                                onClick={() => updateChromaKey({color: '#0047FF'})}
                                title="Blue Screen"
                                className="w-4 h-4 rounded-full bg-[#0047FF] border border-white/30 cursor-pointer"
                              />
                              <input
                                type="color"
                                value={ck.color}
                                onChange={(e) => updateChromaKey({color: e.target.value})}
                                className="w-7 h-5 rounded-md border border-gray-800 bg-[#12141B] cursor-pointer"
                              />
                            </div>
                          </div>
                          <SliderRow
                            label="Similarity"
                            value={ck.similarity}
                            min={1}
                            max={100}
                            unit="%"
                            onChange={(v) => updateChromaKey({similarity: v})}
                          />
                          <SliderRow
                            label="Smoothness"
                            value={ck.smoothness}
                            min={0}
                            max={100}
                            unit="%"
                            onChange={(v) => updateChromaKey({smoothness: v})}
                          />
                          <SliderRow
                            label="Spill"
                            value={ck.spill}
                            min={0}
                            max={100}
                            unit="%"
                            onChange={(v) => updateChromaKey({spill: v})}
                          />
                        </div>
                      )}
                    </div>
                  );
                })()}

                {clip.kind === 'video' && (
                  <div className="border-t border-gray-800 pt-3 space-y-3">
                    <div className="space-y-1.5">
                      <label className="text-xs text-gray-400">Playback Speed</label>
                      <div className="grid grid-cols-4 gap-1.5">
                        {SPEED_PRESETS.map((sp) => (
                          <button
                            key={sp}
                            type="button"
                            onClick={() => handleSpeedChange(sp)}
                            className={`rounded-md py-1 text-xs font-mono-tabular cursor-pointer ${
                              Math.abs(clip.speed - sp) < 0.01
                                ? 'bg-[#7C6EE6] text-white'
                                : 'bg-[#1B1E29] text-gray-400 hover:text-gray-200 border border-gray-800'
                            }`}
                          >
                            {sp}x
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          updateClip(clip.id, (c) => ({...c, reversed: !c.reversed}), true, 'Toggle reverse')
                        }
                        className={`flex-1 rounded-md border py-1.5 text-xs font-medium cursor-pointer ${
                          clip.reversed
                            ? 'border-[#7C6EE6] bg-[#7C6EE6]/20 text-white'
                            : 'border-gray-800 bg-[#1B1E29] text-gray-400 hover:text-gray-200'
                        }`}
                      >
                        {clip.reversed ? 'Reverse: On' : 'Reverse Clip'}
                      </button>
                      <button
                        type="button"
                        onClick={freezeFrameSelectedClip}
                        className="flex-1 flex items-center justify-center gap-1.5 rounded-md border border-gray-800 bg-[#1B1E29] py-1.5 text-xs text-gray-200 hover:border-[#7C6EE6] cursor-pointer"
                      >
                        <Snowflake className="w-3.5 h-3.5 text-[#8C7FF0]" />
                        Freeze
                      </button>
                    </div>

                    {mediaAssets.filter((m) => m.type === 'video' || m.type === 'image').length > 1 && (
                      <div className="space-y-1">
                        <label className="text-xs text-gray-400">Replace Media Source</label>
                        <select
                          value={clip.mediaAssetId ?? ''}
                          onChange={(e) => {
                            const found = mediaAssets.find((m) => m.id === e.target.value);
                            if (found) replaceClipMedia(clip.id, found);
                          }}
                          className="w-full rounded-md border border-gray-800 bg-[#1B1E29] px-2.5 py-1.5 text-xs text-gray-200 focus:border-[#7C6EE6] focus:outline-none"
                        >
                          {mediaAssets
                            .filter((m) => m.type === 'video' || m.type === 'image')
                            .map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name}
                              </option>
                            ))}
                        </select>
                      </div>
                    )}
                  </div>
                )}

                {clip.kind === 'sticker' && clip.stickerData && (
                  <div className="border-t border-gray-800 pt-3 space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <label className="text-xs text-gray-400">Primary Color</label>
                        <input
                          type="color"
                          value={clip.stickerData.primaryColor}
                          onChange={(e) =>
                            updateClip(clip.id, (c) => ({
                              ...c,
                              stickerData: {...c.stickerData!, primaryColor: e.target.value},
                            }))
                          }
                          className="w-full h-8 rounded-md border border-gray-800 bg-[#1B1E29]"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs text-gray-400">Secondary</label>
                        <input
                          type="color"
                          value={clip.stickerData.secondaryColor}
                          onChange={(e) =>
                            updateClip(clip.id, (c) => ({
                              ...c,
                              stickerData: {...c.stickerData!, secondaryColor: e.target.value},
                            }))
                          }
                          className="w-full h-8 rounded-md border border-gray-800 bg-[#1B1E29]"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            {videoTab === 'crop' && (
              <div className="space-y-5">
                {renderMaskSection()}

                <div className="border-t border-gray-800 pt-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-gray-200 flex items-center gap-1.5">
                      <Scissors className="w-4 h-4 text-[#8C7FF0]" />
                      Frame Crop
                    </span>
                    <button
                      type="button"
                      onClick={() => updateTransform({cropTop: 0, cropRight: 0, cropBottom: 0, cropLeft: 0})}
                      className="text-xs text-gray-400 hover:text-gray-200 cursor-pointer"
                    >
                      Reset Crop
                    </button>
                  </div>
                  <SliderRow
                    label="Crop Top"
                    value={clip.transform.cropTop * 100}
                    min={0}
                    max={45}
                    unit="%"
                    onChange={(v) => updateTransform({cropTop: v / 100})}
                  />
                  <SliderRow
                    label="Crop Bottom"
                    value={clip.transform.cropBottom * 100}
                    min={0}
                    max={45}
                    unit="%"
                    onChange={(v) => updateTransform({cropBottom: v / 100})}
                  />
                  <SliderRow
                    label="Crop Left"
                    value={clip.transform.cropLeft * 100}
                    min={0}
                    max={45}
                    unit="%"
                    onChange={(v) => updateTransform({cropLeft: v / 100})}
                  />
                  <SliderRow
                    label="Crop Right"
                    value={clip.transform.cropRight * 100}
                    min={0}
                    max={45}
                    unit="%"
                    onChange={(v) => updateTransform({cropRight: v / 100})}
                  />
                </div>
              </div>
            )}

            {videoTab === 'color' && (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-gray-200">Color Adjustments</span>
                  <button
                    type="button"
                    onClick={() => updateClip(clip.id, (c) => ({...c, color: createDefaultColor()}))}
                    className="text-xs text-gray-400 hover:text-gray-200 cursor-pointer"
                  >
                    Reset All
                  </button>
                </div>
                <SliderRow label="Brightness" value={clip.color.brightness} min={-100} max={100} onChange={(v) => updateColor({brightness: v})} />
                <SliderRow label="Contrast" value={clip.color.contrast} min={-100} max={100} onChange={(v) => updateColor({contrast: v})} />
                <SliderRow label="Saturation" value={clip.color.saturation} min={-100} max={100} onChange={(v) => updateColor({saturation: v})} />
                <SliderRow label="Exposure" value={clip.color.exposure} min={-100} max={100} onChange={(v) => updateColor({exposure: v})} />
                <SliderRow label="Temperature" value={clip.color.temperature} min={-100} max={100} onChange={(v) => updateColor({temperature: v})} />
                <SliderRow label="Tint" value={clip.color.tint} min={-100} max={100} onChange={(v) => updateColor({tint: v})} />
                <SliderRow label="Highlights" value={clip.color.highlights} min={-100} max={100} onChange={(v) => updateColor({highlights: v})} />
                <SliderRow label="Shadows" value={clip.color.shadows} min={-100} max={100} onChange={(v) => updateColor({shadows: v})} />
                <SliderRow label="Sharpness" value={clip.color.sharpness} min={0} max={100} onChange={(v) => updateColor({sharpness: v})} />
                <SliderRow label="Vignette" value={clip.color.vignette} min={0} max={100} onChange={(v) => updateColor({vignette: v})} />
              </div>
            )}

            {videoTab === 'audio' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-gray-200">Clip Audio</span>
                  <button
                    type="button"
                    onClick={() => updateAudio({muted: !clip.audio.muted})}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                      clip.audio.muted ? 'bg-rose-500/20 text-rose-300' : 'bg-[#1B1E29] text-gray-300 border border-gray-800'
                    }`}
                  >
                    {clip.audio.muted ? 'Muted' : 'Active'}
                  </button>
                </div>
                <SliderRow
                  label="Volume"
                  value={getKeyframedDisplay('volume', clip.audio.volume) * 100}
                  min={0}
                  max={200}
                  unit="%"
                  keyframe={makeKeyframeConfig('volume', getKeyframedDisplay('volume', clip.audio.volume))}
                  onChange={(v) => updateVolumeValue(v / 100)}
                />
                <SliderRow
                  label="Fade In"
                  value={clip.audio.fadeIn}
                  min={0}
                  max={Math.min(4, clip.duration / 2)}
                  step={0.1}
                  unit="s"
                  onChange={(v) => updateAudio({fadeIn: v})}
                />
                <SliderRow
                  label="Fade Out"
                  value={clip.audio.fadeOut}
                  min={0}
                  max={Math.min(4, clip.duration / 2)}
                  step={0.1}
                  unit="s"
                  onChange={(v) => updateAudio({fadeOut: v})}
                />
                <div className="border-t border-gray-800 pt-3">
                  <button
                    type="button"
                    onClick={() => detachAudioFromClip(clip.id)}
                    className="w-full flex items-center justify-center gap-1.5 rounded-md border border-gray-800 bg-[#1B1E29] py-2 text-xs font-medium text-gray-200 hover:border-[#7C6EE6] hover:bg-[#232736] transition-colors cursor-pointer"
                  >
                    <Unlink className="w-3.5 h-3.5 text-[#8C7FF0]" />
                    Detach Audio to Track
                  </button>
                </div>
              </div>
            )}

            {videoTab === 'transition' && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-gray-200">In Transition</label>
                  <select
                    value={clip.transition.inType}
                    onChange={(e) =>
                      updateClip(clip.id, (c) => ({
                        ...c,
                        transition: {...c.transition, inType: e.target.value as TransitionType},
                      }))
                    }
                    className="w-full rounded-md border border-gray-800 bg-[#1B1E29] px-2.5 py-1.5 text-xs text-gray-200 focus:border-[#7C6EE6] focus:outline-none"
                  >
                    <option value="none">None</option>
                    {TRANSITION_LIBRARY.map((tr) => (
                      <option key={tr.id} value={tr.id}>
                        {tr.name}
                      </option>
                    ))}
                  </select>
                  <SliderRow
                    label="In Duration"
                    value={clip.transition.inDuration}
                    min={0.1}
                    max={Math.max(0.2, clip.duration * 0.45)}
                    step={0.05}
                    unit="s"
                    onChange={(v) =>
                      updateClip(clip.id, (c) => ({
                        ...c,
                        transition: {...c.transition, inDuration: v},
                      }))
                    }
                  />
                </div>

                <div className="border-t border-gray-800 pt-3 space-y-2">
                  <label className="text-sm font-semibold text-gray-200">Out Transition</label>
                  <select
                    value={clip.transition.outType}
                    onChange={(e) =>
                      updateClip(clip.id, (c) => ({
                        ...c,
                        transition: {...c.transition, outType: e.target.value as TransitionType},
                      }))
                    }
                    className="w-full rounded-md border border-gray-800 bg-[#1B1E29] px-2.5 py-1.5 text-xs text-gray-200 focus:border-[#7C6EE6] focus:outline-none"
                  >
                    <option value="none">None</option>
                    {TRANSITION_LIBRARY.map((tr) => (
                      <option key={tr.id} value={tr.id}>
                        {tr.name}
                      </option>
                    ))}
                  </select>
                  <SliderRow
                    label="Out Duration"
                    value={clip.transition.outDuration}
                    min={0.1}
                    max={Math.max(0.2, clip.duration * 0.45)}
                    step={0.05}
                    unit="s"
                    onChange={(v) =>
                      updateClip(clip.id, (c) => ({
                        ...c,
                        transition: {...c.transition, outDuration: v},
                      }))
                    }
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}
        </aside>
      )}

      {/* CapCut-Style Far-Right Compact Tool Rail */}
      <div className="w-[62px] shrink-0 border-l border-gray-800 bg-[#13151C] py-2 px-1.5 flex flex-col items-center gap-1">
        {railItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              title={item.label}
              className={`w-full py-2 rounded-md flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                item.active
                  ? 'bg-[#7C6EE6]/20 text-white'
                  : 'text-gray-400 hover:bg-[#1B1E29] hover:text-gray-200'
              }`}
            >
              <Icon className={`w-5 h-5 ${item.active ? 'text-[#A297F2]' : ''}`} />
              <span className="text-[10px] font-medium leading-tight">{item.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
