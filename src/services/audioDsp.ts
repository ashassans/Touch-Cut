import type { AudioDspSettings, TimelineClip, TimelineTrack } from '../types/editor';
import { evaluateClipVolumeAtTime } from '../utils/keyframes';

function isTrackAudioMuted(tracks: TimelineTrack[], trackId: string): boolean {
  const anySolo = tracks.some((t) => Boolean(t.solo));
  const track = tracks.find((t) => t.id === trackId);
  if (!track) return anySolo;
  if (track.muted) return true;
  if (anySolo && !track.solo) return true;
  return false;
}

export function computeDuckedMultiplier(
  clip: TimelineClip,
  allClips: TimelineClip[],
  tracks: TimelineTrack[],
  timelineTime: number
): number {
  const dsp = clip.audioDsp;
  if (!dsp?.ducking) return 1;

  const amount = Math.max(0, Math.min(0.85, dsp.duckingAmount ?? 0.55));
  const rampSec = 0.18;

  let maxDuckFactor = 0;
  for (const other of allClips) {
    if (other.id === clip.id) continue;
    if (other.muted || isTrackAudioMuted(tracks, other.trackId)) continue;
    if (other.trackType !== 'audio' && other.trackType !== 'main' && other.trackType !== 'overlay') {
      continue;
    }
    if (other.audioRole === 'music' || other.audioRole === 'ambient') continue;
    if (other.trackType === 'audio' && other.audioDsp?.ducking) {
      continue; // two background beds don't duck each other
    }
    if (other.volume <= 0.05) continue;

    const start = other.startTime;
    const end = other.startTime + other.duration;
    if (timelineTime >= start && timelineTime < end) {
      maxDuckFactor = 1;
      break;
    }
    // Smooth attack just before speech begins and smooth release after speech ends
    if (timelineTime >= start - rampSec && timelineTime < start) {
      const p = (timelineTime - (start - rampSec)) / rampSec;
      maxDuckFactor = Math.max(maxDuckFactor, p);
    } else if (timelineTime >= end && timelineTime < end + rampSec) {
      const p = 1 - (timelineTime - end) / rampSec;
      maxDuckFactor = Math.max(maxDuckFactor, p);
    }
  }

  if (maxDuckFactor <= 0) return 1;
  return 1 - amount * maxDuckFactor;
}

export function computeEffectiveClipAudioGain(
  clip: TimelineClip,
  allClips: TimelineClip[],
  tracks: TimelineTrack[],
  timelineTime: number,
  globalMuted = false
): number {
  if (globalMuted || clip.muted) return 0;
  if (isTrackAudioMuted(tracks, clip.trackId)) return 0;

  const localT = Math.max(0, timelineTime - clip.startTime);
  const keyframedVol = evaluateClipVolumeAtTime(clip, localT);
  const duckMul = computeDuckedMultiplier(clip, allClips, tracks, timelineTime);
  return Math.max(0, Math.min(3, keyframedVol * duckMul));
}

export interface DspChainNodes {
  input: AudioNode;
  output: GainNode;
  updateSettings: (dsp: AudioDspSettings | undefined) => void;
  dispose: () => void;
}

/**
 * Builds a real Web Audio API DSP graph:
 * Input -> HighPass (Noise Reduction) -> LowPass (Hiss Cut) -> 5-Band EQ -> Compressor -> Gain
 */
export function buildAudioDspChain(ctx: BaseAudioContext, initialDsp?: AudioDspSettings): DspChainNodes {
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';

  const eqLow = ctx.createBiquadFilter();
  eqLow.type = 'lowshelf';
  eqLow.frequency.value = 100;

  const eqLowMid = ctx.createBiquadFilter();
  eqLowMid.type = 'peaking';
  eqLowMid.frequency.value = 350;
  eqLowMid.Q.value = 1.1;

  const eqMid = ctx.createBiquadFilter();
  eqMid.type = 'peaking';
  eqMid.frequency.value = 1000;
  eqMid.Q.value = 1.1;

  const eqHighMid = ctx.createBiquadFilter();
  eqHighMid.type = 'peaking';
  eqHighMid.frequency.value = 4000;
  eqHighMid.Q.value = 1.1;

  const eqHigh = ctx.createBiquadFilter();
  eqHigh.type = 'highshelf';
  eqHigh.frequency.value = 10000;

  const comp = ctx.createDynamicsCompressor();
  const output = ctx.createGain();

  hp.connect(lp);
  lp.connect(eqLow);
  eqLow.connect(eqLowMid);
  eqLowMid.connect(eqMid);
  eqMid.connect(eqHighMid);
  eqHighMid.connect(eqHigh);
  eqHigh.connect(comp);
  comp.connect(output);

  const updateSettings = (dsp: AudioDspSettings | undefined) => {
    const nr = Math.max(0, Math.min(100, dsp?.noiseReduction ?? 0));
    hp.frequency.value = 20 + (nr / 100) * 200; // up to 220Hz rumble cleanup
    lp.frequency.value = 20000 - (nr / 100) * 12500; // down to 7.5kHz hiss reduction
    comp.threshold.value = nr > 5 ? -28 + (nr / 100) * 10 : -4;
    comp.ratio.value = nr > 5 ? 2.5 + (nr / 100) * 3.5 : 1.2;

    const eq = dsp?.eq;
    eqLow.gain.value = eq?.low ?? 0;
    eqLowMid.gain.value = eq?.lowMid ?? 0;
    eqMid.gain.value = eq?.mid ?? 0;
    eqHighMid.gain.value = eq?.highMid ?? 0;
    eqHigh.gain.value = eq?.high ?? 0;
  };

  updateSettings(initialDsp);

  return {
    input: hp,
    output,
    updateSettings,
    dispose: () => {
      try {
        hp.disconnect();
        lp.disconnect();
        eqLow.disconnect();
        eqLowMid.disconnect();
        eqMid.disconnect();
        eqHighMid.disconnect();
        eqHigh.disconnect();
        comp.disconnect();
        output.disconnect();
      } catch {
        // ignore
      }
    },
  };
}
