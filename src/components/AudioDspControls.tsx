import React from 'react';
import { RotateCcw, Volume2, VolumeX, Wand2 } from 'lucide-react';
import type {
  AudioDspSettings,
  AudioEqualizer,
  KeyframeEasing,
  MediaAsset,
  TimelineClip,
} from '../types/editor';
import { createDefaultAudioDsp } from '../utils/timeline';

interface AudioDspControlsProps {
  clip: TimelineClip;
  media: MediaAsset | null;
  effectiveVolume: number;
  hasVolumeKeyframe: boolean;
  keyframeCount: number;
  easing: KeyframeEasing;
  onChangeEasing: (easing: KeyframeEasing) => void;
  onToggleVolumeKeyframe: () => void;
  onChangeVolume: (vol: number) => void;
  onUpdateClip: (clipId: string, updater: (clip: TimelineClip) => TimelineClip) => void;
  onAutoSyncAudio?: (audioClipId: string, mode: 'cuts-to-beats' | 'audio-to-first-cut') => void;
}

const EQ_BANDS: Array<{ key: keyof AudioEqualizer; label: string }> = [
  { key: 'low', label: '100' },
  { key: 'lowMid', label: '350' },
  { key: 'mid', label: '1k' },
  { key: 'highMid', label: '4k' },
  { key: 'high', label: '10k' },
];

export const AudioDspControls: React.FC<AudioDspControlsProps> = ({
  clip,
  media,
  effectiveVolume,
  hasVolumeKeyframe,
  keyframeCount,
  easing,
  onChangeEasing,
  onToggleVolumeKeyframe,
  onChangeVolume,
  onUpdateClip,
  onAutoSyncAudio,
}) => {
  const dsp: AudioDspSettings = clip.audioDsp || createDefaultAudioDsp();

  const updateDsp = (patch: Partial<AudioDspSettings>) => {
    onUpdateClip(clip.id, (c) => ({
      ...c,
      audioDsp: {
        ...(c.audioDsp || createDefaultAudioDsp()),
        ...patch,
      },
    }));
  };

  const updateEq = (band: keyof AudioEqualizer, val: number) => {
    updateDsp({
      eq: {
        ...dsp.eq,
        [band]: val,
      },
    });
  };

  const waveform = media?.waveform?.slice(0, 48) || [
    0.25, 0.45, 0.72, 0.55, 0.85, 0.4, 0.62, 0.9, 0.5, 0.35, 0.75, 0.68, 0.42, 0.82, 0.58, 0.3,
    0.66, 0.88, 0.52, 0.44, 0.78, 0.6, 0.38, 0.7,
  ];

  return (
    <div className="space-y-4">
      {clip.trackType === 'audio' && onAutoSyncAudio && (
        <div className="p-2.5 rounded-md bg-[#122628] border border-[#00C4CC]/30 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-white">Auto Audio Sync</span>
            <span className="font-mono-num text-[11px] text-[#00C4CC]">
              {media?.bpm ? `${media.bpm} BPM` : 'Beat Ready'}
            </span>
          </div>
          <p className="text-[11px] text-slate-300 leading-relaxed">
            Align video cuts to detected beat transients.
          </p>
          <button
            type="button"
            onClick={() => onAutoSyncAudio(clip.id, 'cuts-to-beats')}
            className="w-full min-h-[30px] px-3 rounded bg-[#00C4CC] hover:bg-[#00D8E0] text-[#080B0D] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>Sync Video Cuts to Beats</span>
          </button>
          <button
            type="button"
            onClick={() => onAutoSyncAudio(clip.id, 'audio-to-first-cut')}
            className="w-full min-h-[28px] px-3 rounded bg-white/10 hover:bg-white/15 text-white font-medium text-xs cursor-pointer"
          >
            Align Beat 1 to Cut Point
          </button>
        </div>
      )}

      {/* Waveform Monitor */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-200">Waveform</span>
          <button
            type="button"
            onClick={() => onUpdateClip(clip.id, (c) => ({ ...c, muted: !c.muted }))}
            className={`px-2 py-0.5 rounded text-[10px] font-medium flex items-center gap-1 cursor-pointer ${
              clip.muted ? 'bg-rose-500/20 text-rose-300' : 'bg-[#21232B] text-slate-200'
            }`}
          >
            {clip.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
            <span>{clip.muted ? 'Muted' : 'Active'}</span>
          </button>
        </div>

        <div className="h-10 rounded bg-[#0E0F13] border border-white/[0.06] px-2 py-1.5 flex items-center gap-[1.5px]">
          {waveform.map((amp, i) => (
            <div
              key={i}
              className={`flex-1 rounded-[1px] ${clip.muted ? 'bg-slate-600' : 'bg-[#00C4CC]/90'}`}
              style={{ height: `${Math.max(12, Math.min(100, Math.round(amp * 100)))}%` }}
            />
          ))}
        </div>
      </div>

      {/* Volume + Keyframes */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px]">
          <div className="flex items-center gap-1.5">
            <span className="text-slate-400">Volume</span>
            <button
              type="button"
              onClick={onToggleVolumeKeyframe}
              title={hasVolumeKeyframe ? 'Remove volume keyframe at playhead' : 'Add volume keyframe at playhead'}
              aria-label="Toggle volume keyframe"
              className={`text-xs leading-none px-1 py-0.5 rounded cursor-pointer ${
                hasVolumeKeyframe
                  ? 'text-[#FDE047] bg-[#FDE047]/15'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {hasVolumeKeyframe ? '◆' : '◇'}
            </button>
            {keyframeCount > 0 && (
              <span className="text-[9px] font-mono-num text-[#FDE047]">{keyframeCount} KF</span>
            )}
          </div>
          <span className="font-mono-num text-slate-200">{Math.round(effectiveVolume * 100)}%</span>
        </div>
        <input
          type="range"
          aria-label="Audio volume"
          min={0}
          max={2}
          step={0.05}
          value={effectiveVolume}
          onChange={(e) => onChangeVolume(Number(e.target.value))}
          className="w-full tc-range"
        />
        {keyframeCount > 0 && (
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="text-[10px] text-slate-400">Volume Curve</span>
            <select
              aria-label="Volume keyframe easing"
              value={easing}
              onChange={(e) => onChangeEasing(e.target.value as KeyframeEasing)}
              className="h-6 rounded bg-[#101114] border border-white/10 px-1.5 text-[10px] text-slate-200 outline-none"
            >
              <option value="linear">Linear</option>
              <option value="ease-in">Ease In</option>
              <option value="ease-out">Ease Out</option>
              <option value="ease-in-out">Ease In-Out</option>
              <option value="spring">Spring</option>
            </select>
          </div>
        )}
      </div>

      {/* Fade In / Fade Out */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-slate-400">Fade in</span>
            <span className="font-mono-num text-slate-200">{clip.fadeIn.toFixed(1)}s</span>
          </div>
          <input
            type="range"
            aria-label="Fade in"
            min={0}
            max={3}
            step={0.1}
            value={clip.fadeIn}
            onChange={(e) => onUpdateClip(clip.id, (c) => ({ ...c, fadeIn: Number(e.target.value) }))}
            className="w-full tc-range"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-slate-400">Fade out</span>
            <span className="font-mono-num text-slate-200">{clip.fadeOut.toFixed(1)}s</span>
          </div>
          <input
            type="range"
            aria-label="Fade out"
            min={0}
            max={3}
            step={0.1}
            value={clip.fadeOut}
            onChange={(e) => onUpdateClip(clip.id, (c) => ({ ...c, fadeOut: Number(e.target.value) }))}
            className="w-full tc-range"
          />
        </div>
      </div>

      {/* Noise Reduction & Audio Ducking */}
      <div className="space-y-3 pt-2 border-t border-white/[0.06]">
        <div className="space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-slate-300 font-medium">Noise Reduction</span>
            <span className="font-mono-num text-slate-200">{dsp.noiseReduction}%</span>
          </div>
          <input
            type="range"
            aria-label="Noise reduction"
            min={0}
            max={100}
            step={5}
            value={dsp.noiseReduction}
            onChange={(e) => updateDsp({ noiseReduction: Number(e.target.value) })}
            className="w-full tc-range"
          />
        </div>

        <div className="space-y-2 p-2 rounded bg-[#101116] border border-white/[0.05]">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-medium text-slate-200 block">Audio Ducking</span>
              <span className="text-[10px] text-slate-500">Lower when other clips speak</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={dsp.ducking}
              aria-label="Toggle audio ducking"
              onClick={() => updateDsp({ ducking: !dsp.ducking })}
              className={`px-2 py-0.5 rounded text-[10px] font-medium cursor-pointer ${
                dsp.ducking
                  ? 'bg-[#00C4CC]/20 text-[#00C4CC] ring-1 ring-[#00C4CC]/50'
                  : 'bg-[#21232B] text-slate-400'
              }`}
            >
              {dsp.ducking ? 'On' : 'Off'}
            </button>
          </div>
          {dsp.ducking && (
            <div className="space-y-1">
              <div className="flex justify-between text-[10px]">
                <span className="text-slate-400">Reduction</span>
                <span className="font-mono-num text-slate-200">
                  -{Math.round(dsp.duckingAmount * 100)}%
                </span>
              </div>
              <input
                type="range"
                aria-label="Ducking reduction amount"
                min={0.15}
                max={0.85}
                step={0.05}
                value={dsp.duckingAmount}
                onChange={(e) => updateDsp({ duckingAmount: Number(e.target.value) })}
                className="w-full tc-range"
              />
            </div>
          )}
        </div>
      </div>

      {/* 5-Band Equalizer */}
      <div className="space-y-2 pt-2 border-t border-white/[0.06]">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-200">5-Band Equalizer</span>
          <button
            type="button"
            onClick={() =>
              updateDsp({ eq: { low: 0, lowMid: 0, mid: 0, highMid: 0, high: 0 } })
            }
            className="text-[10px] text-slate-400 hover:text-[#00C4CC] flex items-center gap-0.5 cursor-pointer"
          >
            <RotateCcw className="w-2.5 h-2.5" />
            <span>Flat</span>
          </button>
        </div>

        <div className="space-y-1.5">
          {EQ_BANDS.map((band) => {
            const val = dsp.eq[band.key];
            return (
              <div key={band.key} className="flex items-center gap-2">
                <span className="w-8 text-[10px] font-mono-num text-slate-400 shrink-0">
                  {band.label}
                </span>
                <input
                  type="range"
                  aria-label={`${band.label} Hz equalizer band`}
                  min={-12}
                  max={12}
                  step={1}
                  value={val}
                  onChange={(e) => updateEq(band.key, Number(e.target.value))}
                  className="flex-1 tc-range"
                />
                <span className="w-9 text-right text-[10px] font-mono-num text-slate-300 shrink-0">
                  {val > 0 ? `+${val}` : val}dB
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
