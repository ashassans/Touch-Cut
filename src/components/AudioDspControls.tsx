import React, { useEffect, useState } from 'react';
import { RotateCcw, Scissors, Volume2, VolumeX, Wand2 } from 'lucide-react';
import type {
  AudioDspSettings,
  AudioEqualizer,
  AudioRole,
  KeyframeEasing,
  MediaAsset,
  TimelineClip,
} from '../types/editor';
import {
  DEFAULT_SILENCE_OPTIONS,
  type SilenceCutSummary,
  type SilenceRemovalOptions,
} from '../utils/silenceRemoval';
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
  onApplyJCutLCut?: (clipId: string, leadSec: number, trailSec: number) => void;
  onLoudnessMatchClip?: (clipId: string) => void;
  onRemoveSilences?: (clipId: string, opts: SilenceRemovalOptions) => Promise<void> | void;
  onPreviewSilences?: (
    clipId: string,
    opts: SilenceRemovalOptions
  ) => Promise<SilenceCutSummary | null> | SilenceCutSummary | null;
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
  onApplyJCutLCut,
  onLoudnessMatchClip,
  onRemoveSilences,
  onPreviewSilences,
}) => {
  const [silThresholdDb, setSilThresholdDb] = useState(DEFAULT_SILENCE_OPTIONS.thresholdDb);
  const [silMinSec, setSilMinSec] = useState(DEFAULT_SILENCE_OPTIONS.minSilenceSec);
  const [silPaddingSec, setSilPaddingSec] = useState(DEFAULT_SILENCE_OPTIONS.paddingSec);
  const [silRippleClose, setSilRippleClose] = useState(DEFAULT_SILENCE_OPTIONS.rippleClose);
  const [silBusy, setSilBusy] = useState(false);
  const [cutPreview, setCutPreview] = useState<SilenceCutSummary | null>(null);

  useEffect(() => {
    if (!onPreviewSilences || !clip.mediaId) {
      setCutPreview(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await onPreviewSilences(clip.id, {
          thresholdDb: silThresholdDb,
          minSilenceSec: silMinSec,
          paddingSec: silPaddingSec,
          rippleClose: silRippleClose,
        });
        if (!cancelled) setCutPreview(res);
      } catch {
        if (!cancelled) setCutPreview(null);
      }
    }, 80);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    clip.id,
    clip.mediaId,
    clip.duration,
    clip.trimStart,
    silThresholdDb,
    silMinSec,
    silPaddingSec,
    silRippleClose,
    onPreviewSilences,
  ]);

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
      {/* Documentary Role, Loudness Match & J-Cut / L-Cut */}
      <div className="space-y-2.5 pb-3.5 border-b border-zinc-800">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-zinc-200">Audio Role</span>
          <select
            aria-label="Audio track role"
            value={clip.audioRole || (clip.trackType === 'audio' ? 'music' : 'dialogue')}
            onChange={(e) => {
              const role = e.target.value as AudioRole;
              onUpdateClip(clip.id, (c) => ({
                ...c,
                audioRole: role,
                audioDsp:
                  role === 'music' || role === 'ambient'
                    ? { ...(c.audioDsp || createDefaultAudioDsp()), ducking: true }
                    : c.audioDsp,
              }));
            }}
            className="h-7 rounded-md bg-zinc-950 border border-zinc-800 px-2 text-[11px] text-zinc-200 outline-none cursor-pointer"
          >
            <option value="dialogue" className="bg-zinc-900">Dialogue / Interview</option>
            <option value="voiceover" className="bg-zinc-900">Voiceover Narration</option>
            <option value="music" className="bg-zinc-900">Background Music</option>
            <option value="ambient" className="bg-zinc-900">Ambient Sound</option>
          </select>
        </div>

        {onLoudnessMatchClip && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-mono-num text-zinc-400">
              {clip.loudnessDb !== undefined ? `Measured: ${clip.loudnessDb} dBFS` : 'Target: -14 LUFS'}
            </span>
            <button
              type="button"
              onClick={() => onLoudnessMatchClip(clip.id)}
              className="h-7 px-2.5 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[10px] font-medium text-blue-400 cursor-pointer transition-colors"
            >
              Normalize Voice (-14 LUFS)
            </button>
          </div>
        )}

        {(clip.trackType === 'main' || clip.trackType === 'overlay') && onApplyJCutLCut && (
          <div className="pt-2.5 border-t border-zinc-800/80 space-y-1.5">
            <span className="text-[10px] font-medium text-zinc-400 block">
              J-Cut / L-Cut (Separate Audio & Video Trim)
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => onApplyJCutLCut(clip.id, 1.0, 0)}
                title="Start audio 1.0s before video cut"
                className="h-7 px-1.5 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[10px] font-medium text-zinc-200 cursor-pointer transition-colors"
              >
                J-Cut -1s
              </button>
              <button
                type="button"
                onClick={() => onApplyJCutLCut(clip.id, 0, 1.0)}
                title="Continue audio 1.0s after video cut"
                className="h-7 px-1.5 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[10px] font-medium text-zinc-200 cursor-pointer transition-colors"
              >
                L-Cut +1s
              </button>
              <button
                type="button"
                onClick={() => onApplyJCutLCut(clip.id, 0, 0)}
                title="Detach audio to Audio track for free independent trimming"
                className="h-7 px-1.5 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[10px] font-medium text-blue-400 cursor-pointer transition-colors"
              >
                Split A/V
              </button>
            </div>
          </div>
        )}

        {onRemoveSilences && clip.mediaId && (
          <div className="pt-2.5 border-t border-zinc-800/80 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-zinc-200">Auto Remove Silence</span>
              <span className="text-[10px] font-mono-num text-zinc-400">
                {silThresholdDb} dB · {silMinSec.toFixed(2)}s
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-0.5">
                <span className="text-[10px] text-zinc-400 block">Threshold</span>
                <input
                  type="range"
                  aria-label="Silence threshold dB"
                  min={-50}
                  max={-18}
                  step={2}
                  value={silThresholdDb}
                  onChange={(e) => setSilThresholdDb(Number(e.target.value))}
                  className="w-full tc-range"
                />
              </div>
              <div className="space-y-0.5">
                <span className="text-[10px] text-zinc-400 block">Min Pause</span>
                <input
                  type="range"
                  aria-label="Minimum silence duration"
                  min={0.25}
                  max={1.5}
                  step={0.05}
                  value={silMinSec}
                  onChange={(e) => setSilMinSec(Number(e.target.value))}
                  className="w-full tc-range"
                />
              </div>
              <div className="space-y-0.5">
                <div className="flex justify-between text-[10px] text-zinc-400">
                  <span>Pad</span>
                  <span className="font-mono-num">{silPaddingSec.toFixed(2)}s</span>
                </div>
                <input
                  type="range"
                  aria-label="Speech padding seconds"
                  min={0.02}
                  max={0.35}
                  step={0.01}
                  value={silPaddingSec}
                  onChange={(e) => setSilPaddingSec(Number(e.target.value))}
                  className="w-full tc-range"
                />
              </div>
            </div>
            {cutPreview && (
              <div
                data-testid="silence-cut-preview"
                className="px-2 py-1 rounded bg-zinc-950 border border-zinc-800 text-[10px] font-mono-num text-zinc-300 flex items-center justify-between"
              >
                <span>
                  {cutPreview.pauseCount > 0
                    ? `Preview: ${cutPreview.pauseCount} pauses · -${cutPreview.cutSec.toFixed(2)}s cut`
                    : 'Preview: No silence pauses matched'}
                </span>
                {cutPreview.cutPct > 0 && (
                  <span className="text-blue-400 font-semibold">-{cutPreview.cutPct}%</span>
                )}
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                role="switch"
                aria-checked={silRippleClose}
                onClick={() => setSilRippleClose((v) => !v)}
                className="flex items-center gap-1.5 text-[10px] text-zinc-300 cursor-pointer"
              >
                <span
                  className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                    silRippleClose ? 'bg-blue-600 justify-end' : 'bg-zinc-700 justify-start'
                  }`}
                >
                  <span className="w-3 h-3 rounded-full bg-white block" />
                </span>
                <span>{silRippleClose ? 'Ripple All Tracks' : 'Keep Timing'}</span>
              </button>
              <button
                type="button"
                disabled={silBusy}
                onClick={async () => {
                  setSilBusy(true);
                  try {
                    await onRemoveSilences(clip.id, {
                      thresholdDb: silThresholdDb,
                      minSilenceSec: silMinSec,
                      paddingSec: silPaddingSec,
                      rippleClose: silRippleClose,
                    });
                  } finally {
                    setSilBusy(false);
                  }
                }}
                className="h-7 px-2.5 rounded-md bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-[10px] font-medium text-blue-400 flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Scissors className="w-3 h-3" />
                <span>{silBusy ? 'Scanning...' : 'Remove Silences'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {clip.trackType === 'audio' && onAutoSyncAudio && (
        <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-100">Auto Audio Sync</span>
            <span className="font-mono-num text-[11px] text-blue-400">
              {media?.bpm ? `${media.bpm} BPM` : 'Beat Ready'}
            </span>
          </div>
          <p className="text-[11px] text-zinc-400 leading-relaxed">
            Align video cuts to detected beat transients.
          </p>
          <button
            type="button"
            onClick={() => onAutoSyncAudio(clip.id, 'cuts-to-beats')}
            className="w-full h-8 px-3 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>Sync Video Cuts to Beats</span>
          </button>
          <button
            type="button"
            onClick={() => onAutoSyncAudio(clip.id, 'audio-to-first-cut')}
            className="w-full h-7 px-3 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-medium text-[11px] cursor-pointer transition-colors"
          >
            Align Beat 1 to Cut Point
          </button>
        </div>
      )}

      {/* Waveform Monitor */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-zinc-200">Waveform</span>
          <button
            type="button"
            onClick={() => onUpdateClip(clip.id, (c) => ({ ...c, muted: !c.muted }))}
            className={`px-2 py-0.5 rounded-md text-[10px] font-medium flex items-center gap-1 cursor-pointer transition-colors ${
              clip.muted ? 'bg-red-500/15 text-red-400' : 'bg-zinc-800 text-zinc-300 hover:text-zinc-100'
            }`}
          >
            {clip.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
            <span>{clip.muted ? 'Muted' : 'Active'}</span>
          </button>
        </div>

        <div className="h-10 rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 flex items-center gap-[1.5px]">
          {waveform.map((amp, i) => (
            <div
              key={i}
              className={`flex-1 rounded-[1px] ${clip.muted ? 'bg-zinc-700' : 'bg-blue-400/85'}`}
              style={{ height: `${Math.max(12, Math.min(100, Math.round(amp * 100)))}%` }}
            />
          ))}
        </div>
      </div>

      {/* Volume + Keyframes */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px]">
          <div className="flex items-center gap-1.5">
            <span className="text-zinc-400">Volume</span>
            <button
              type="button"
              onClick={onToggleVolumeKeyframe}
              title={hasVolumeKeyframe ? 'Remove volume keyframe at playhead' : 'Add volume keyframe at playhead'}
              aria-label="Toggle volume keyframe"
              className={`text-xs leading-none px-1 py-0.5 rounded cursor-pointer ${
                hasVolumeKeyframe
                  ? 'text-amber-400 bg-amber-400/15'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {hasVolumeKeyframe ? '◆' : '◇'}
            </button>
            {keyframeCount > 0 && (
              <span className="text-[9px] font-mono-num text-amber-400">{keyframeCount} KF</span>
            )}
          </div>
          <span className="font-mono-num text-zinc-200">{Math.round(effectiveVolume * 100)}%</span>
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
            <span className="text-[10px] text-zinc-400">Volume Curve</span>
            <select
              aria-label="Volume keyframe easing"
              value={easing}
              onChange={(e) => onChangeEasing(e.target.value as KeyframeEasing)}
              className="h-6 rounded-md bg-zinc-950 border border-zinc-800 px-2 text-[10px] text-zinc-200 outline-none cursor-pointer"
            >
              <option value="linear" className="bg-zinc-900">Linear</option>
              <option value="ease-in" className="bg-zinc-900">Ease In</option>
              <option value="ease-out" className="bg-zinc-900">Ease Out</option>
              <option value="ease-in-out" className="bg-zinc-900">Ease In-Out</option>
              <option value="spring" className="bg-zinc-900">Spring</option>
            </select>
          </div>
        )}
      </div>

      {/* Fade In / Fade Out */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-zinc-400">Fade in</span>
            <span className="font-mono-num text-zinc-200">{clip.fadeIn.toFixed(1)}s</span>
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
            <span className="text-zinc-400">Fade out</span>
            <span className="font-mono-num text-zinc-200">{clip.fadeOut.toFixed(1)}s</span>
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
      <div className="space-y-3 pt-3 border-t border-zinc-800">
        <div className="space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-zinc-300 font-medium">Noise Reduction</span>
            <span className="font-mono-num text-zinc-200">{dsp.noiseReduction}%</span>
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

        <div className="space-y-2 pt-2 border-t border-zinc-800/80">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-medium text-zinc-200 block">Audio Ducking</span>
              <span className="text-[10px] text-zinc-400">Lower when other clips speak</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={dsp.ducking}
              aria-label="Toggle audio ducking"
              onClick={() => updateDsp({ ducking: !dsp.ducking })}
              className={`w-9 h-5 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 flex items-center ${
                dsp.ducking ? 'bg-blue-600 justify-end' : 'bg-zinc-700 justify-start'
              }`}
            >
              <span className="w-4 h-4 rounded-full bg-white shadow-sm block" />
            </button>
          </div>
          {dsp.ducking && (
            <div className="space-y-1">
              <div className="flex justify-between text-[10px]">
                <span className="text-zinc-400">Reduction</span>
                <span className="font-mono-num text-zinc-200">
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
      <div className="space-y-2 pt-3 border-t border-zinc-800">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-zinc-200">5-Band Equalizer</span>
          <button
            type="button"
            onClick={() =>
              updateDsp({ eq: { low: 0, lowMid: 0, mid: 0, highMid: 0, high: 0 } })
            }
            className="text-[10px] text-zinc-400 hover:text-blue-400 flex items-center gap-0.5 cursor-pointer transition-colors"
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
                <span className="w-8 text-[10px] font-mono-num text-zinc-400 shrink-0">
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
                <span className="w-9 text-right text-[10px] font-mono-num text-zinc-300 shrink-0">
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
