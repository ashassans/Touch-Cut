import type {AudioEffectType, MediaAsset, TimelineClip, TimelineTrack} from '../types/editor';
import {evaluateClipVolumeAtTime, getPropertyKeyframes} from '../utils/keyframes';
import {getAssetObjectUrl} from './mediaProcessor';

interface ActiveAudioNode {
  clipId: string;
  source: AudioBufferSourceNode;
  gain: GainNode;
  filter?: BiquadFilterNode;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private decodedBuffers = new Map<string, AudioBuffer>();
  private decodingPromises = new Map<string, Promise<AudioBuffer | null>>();
  private activeNodes: ActiveAudioNode[] = [];
  private masterVolume = 1;
  private isMasterMuted = false;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.isMasterMuted ? 0 : this.masterVolume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public setMasterVolume(volume: number, muted: boolean): void {
    this.masterVolume = Math.max(0, Math.min(2, volume));
    this.isMasterMuted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.masterVolume, this.ctx.currentTime, 0.02);
    }
  }

  public async preloadAsset(asset: MediaAsset): Promise<AudioBuffer | null> {
    if (asset.type === 'image') return null;
    const cached = this.decodedBuffers.get(asset.id);
    if (cached) return cached;
    const pending = this.decodingPromises.get(asset.id);
    if (pending) return pending;

    const promise = (async () => {
      try {
        const ctx = this.ensureContext();
        const arrayBuf = await asset.blob.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arrayBuf);
        this.decodedBuffers.set(asset.id, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.decodingPromises.delete(asset.id);
      }
    })();

    this.decodingPromises.set(asset.id, promise);
    return promise;
  }

  public stopAll(): void {
    for (const node of this.activeNodes) {
      try {
        node.source.stop();
        node.source.disconnect();
        node.gain.disconnect();
        node.filter?.disconnect();
      } catch {
        // Node already stopped
      }
    }
    this.activeNodes = [];
  }

  public async startPlayback(
    timelineTime: number,
    clips: TimelineClip[],
    tracks: TimelineTrack[],
    assetsById: Map<string, MediaAsset>
  ): Promise<void> {
    this.stopAll();
    const ctx = this.ensureContext();
    if (!this.masterGain) return;

    const trackMap = new Map(tracks.map((t) => [t.id, t]));
    const audibleClips = clips.filter((c) => {
      if (c.kind !== 'audio' && c.kind !== 'video') return false;
      if (!c.mediaAssetId) return false;
      const track = trackMap.get(c.trackId);
      if (!track || track.muted || track.hidden) return false;
      const hasVolKf = getPropertyKeyframes(c, 'volume').length > 0;
      if (c.audio.muted || (c.audio.volume <= 0 && !hasVolKf)) return false;
      return c.startTime + c.duration > timelineTime;
    });

    const now = ctx.currentTime;

    for (const clip of audibleClips) {
      const asset = clip.mediaAssetId ? assetsById.get(clip.mediaAssetId) : undefined;
      if (!asset) continue;
      const buffer = await this.preloadAsset(asset);
      if (!buffer) continue;

      const track = trackMap.get(clip.trackId)!;
      const baseVol = Math.max(0, Math.min(2, clip.audio.volume * track.volume));
      const speed = Math.max(0.25, Math.min(4, clip.speed));

      const startsInFuture = clip.startTime > timelineTime;
      const delay = startsInFuture ? clip.startTime - timelineTime : 0;
      const timelineOffset = startsInFuture ? 0 : timelineTime - clip.startTime;
      const remainingTimelineDur = clip.duration - timelineOffset;
      if (remainingTimelineDur <= 0.01) continue;

      const sourceOffset = Math.max(
        0,
        Math.min(buffer.duration - 0.05, clip.sourceStart + timelineOffset * speed)
      );
      const maxSourcePlayable = Math.max(0.05, (buffer.duration - sourceOffset) / speed);
      const playDuration = Math.min(remainingTimelineDur, maxSourcePlayable);

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = speed;

      const gainNode = ctx.createGain();
      const startAudioTime = now + delay;
      const endAudioTime = startAudioTime + playDuration;

      // Apply fade-in & fade-out + volume keyframe gain envelope
      const fadeIn = Math.min(clip.audio.fadeIn, clip.duration * 0.45);
      const fadeOut = Math.min(clip.audio.fadeOut, clip.duration * 0.45);
      const volKeyframes = getPropertyKeyframes(clip, 'volume');

      if (volKeyframes.length > 0) {
        const sampleStep = 0.05;
        const calcGain = (localT: number) => {
          const kfVol = evaluateClipVolumeAtTime(clip, clip.startTime + localT) * track.volume;
          let fadeMul = 1;
          if (fadeIn > 0 && localT < fadeIn) fadeMul *= Math.max(0, localT / fadeIn);
          if (fadeOut > 0 && localT > clip.duration - fadeOut) {
            fadeMul *= Math.max(0, (clip.duration - localT) / fadeOut);
          }
          return Math.max(0.0001, Math.min(2, kfVol * fadeMul));
        };
        gainNode.gain.setValueAtTime(calcGain(timelineOffset), startAudioTime);
        for (let t = sampleStep; t < playDuration; t += sampleStep) {
          gainNode.gain.linearRampToValueAtTime(calcGain(timelineOffset + t), startAudioTime + t);
        }
        gainNode.gain.linearRampToValueAtTime(calcGain(timelineOffset + playDuration), endAudioTime);
      } else {
        gainNode.gain.setValueAtTime(baseVol, startAudioTime);
        if (fadeIn > 0 && timelineOffset < fadeIn) {
          const startRatio = timelineOffset / fadeIn;
          gainNode.gain.setValueAtTime(baseVol * startRatio, startAudioTime);
          gainNode.gain.linearRampToValueAtTime(baseVol, startAudioTime + (fadeIn - timelineOffset));
        }
        if (fadeOut > 0) {
          const fadeOutStartTimeline = clip.duration - fadeOut;
          if (timelineOffset >= fadeOutStartTimeline) {
            const remainRatio = Math.max(0, (clip.duration - timelineOffset) / fadeOut);
            gainNode.gain.setValueAtTime(baseVol * remainRatio, startAudioTime);
            gainNode.gain.linearRampToValueAtTime(0.0001, endAudioTime);
          } else {
            const fadeOutBeginAudioTime = now + delay + (fadeOutStartTimeline - timelineOffset);
            gainNode.gain.setValueAtTime(baseVol, fadeOutBeginAudioTime);
            gainNode.gain.linearRampToValueAtTime(0.0001, endAudioTime);
          }
        }
      }

      const filter = this.createEffectFilter(ctx, clip.audio.effect);
      if (filter) {
        source.connect(filter);
        filter.connect(gainNode);
      } else {
        source.connect(gainNode);
      }
      gainNode.connect(this.masterGain);

      source.start(startAudioTime, sourceOffset, playDuration * speed);
      this.activeNodes.push({clipId: clip.id, source, gain: gainNode, filter});
    }
  }

  private createEffectFilter(ctx: BaseAudioContext, effect: AudioEffectType): BiquadFilterNode | undefined {
    if (effect === 'none') return undefined;
    const filter = ctx.createBiquadFilter();
    if (effect === 'warm') {
      filter.type = 'lowpass';
      filter.frequency.value = 3200;
    } else if (effect === 'bright') {
      filter.type = 'highshelf';
      filter.frequency.value = 3500;
      filter.gain.value = 6;
    } else if (effect === 'telephone') {
      filter.type = 'bandpass';
      filter.frequency.value = 1100;
      filter.Q.value = 1.6;
    } else if (effect === 'bass-boost') {
      filter.type = 'lowshelf';
      filter.frequency.value = 160;
      filter.gain.value = 9;
    }
    return filter;
  }

  public clearCache(): void {
    this.stopAll();
    this.decodedBuffers.clear();
    this.decodingPromises.clear();
  }
}

export const audioEngine = new AudioEngine();

export async function renderOfflineAudioMix(
  totalDuration: number,
  sampleRate: number,
  clips: TimelineClip[],
  tracks: TimelineTrack[],
  assetsById: Map<string, MediaAsset>
): Promise<AudioBuffer | null> {
  const safeDuration = Math.max(0.1, totalDuration);
  const trackMap = new Map(tracks.map((t) => [t.id, t]));
  const audibleClips = clips.filter((c) => {
    if (c.kind !== 'audio' && c.kind !== 'video') return false;
    if (!c.mediaAssetId) return false;
    const tr = trackMap.get(c.trackId);
    if (!tr || tr.muted || tr.hidden) return false;
    const hasVolKf = getPropertyKeyframes(c, 'volume').length > 0;
    if (c.audio.muted || (c.audio.volume <= 0 && !hasVolKf)) return false;
    return c.duration > 0;
  });

  if (audibleClips.length === 0) return null;

  const totalSamples = Math.ceil(safeDuration * sampleRate);
  const offline = new OfflineAudioContext(2, totalSamples, sampleRate);

  for (const clip of audibleClips) {
    const asset = assetsById.get(clip.mediaAssetId!);
    if (!asset) continue;
    let decoded: AudioBuffer | null = null;
    try {
      const arr = await asset.blob.arrayBuffer();
      decoded = await offline.decodeAudioData(arr);
    } catch {
      decoded = null;
    }
    if (!decoded) continue;

    const track = trackMap.get(clip.trackId)!;
    const baseVol = Math.max(0, Math.min(2, clip.audio.volume * track.volume));
    const speed = Math.max(0.25, Math.min(4, clip.speed));

    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.playbackRate.value = speed;

    const gainNode = offline.createGain();
    const start = Math.max(0, clip.startTime);
    const dur = Math.min(clip.duration, (decoded.duration - clip.sourceStart) / speed);
    if (dur <= 0) continue;

    const fadeIn = Math.min(clip.audio.fadeIn, dur * 0.45);
    const fadeOut = Math.min(clip.audio.fadeOut, dur * 0.45);
    const volKeyframes = getPropertyKeyframes(clip, 'volume');

    if (volKeyframes.length > 0) {
      const sampleStep = 0.05;
      const calcGain = (localT: number) => {
        const kfVol = evaluateClipVolumeAtTime(clip, clip.startTime + localT) * track.volume;
        let fadeMul = 1;
        if (fadeIn > 0 && localT < fadeIn) fadeMul *= Math.max(0, localT / fadeIn);
        if (fadeOut > 0 && localT > dur - fadeOut) fadeMul *= Math.max(0, (dur - localT) / fadeOut);
        return Math.max(0.0001, Math.min(2, kfVol * fadeMul));
      };
      gainNode.gain.setValueAtTime(calcGain(0), start);
      for (let t = sampleStep; t < dur; t += sampleStep) {
        gainNode.gain.linearRampToValueAtTime(calcGain(t), start + t);
      }
      gainNode.gain.linearRampToValueAtTime(calcGain(dur), start + dur);
    } else {
      gainNode.gain.setValueAtTime(fadeIn > 0 ? 0.0001 : baseVol, start);
      if (fadeIn > 0) {
        gainNode.gain.linearRampToValueAtTime(baseVol, start + fadeIn);
      }
      if (fadeOut > 0) {
        gainNode.gain.setValueAtTime(baseVol, start + dur - fadeOut);
        gainNode.gain.linearRampToValueAtTime(0.0001, start + dur);
      }
    }

    if (clip.audio.effect !== 'none') {
      const filter = offline.createBiquadFilter();
      if (clip.audio.effect === 'warm') {
        filter.type = 'lowpass';
        filter.frequency.value = 3200;
      } else if (clip.audio.effect === 'bright') {
        filter.type = 'highshelf';
        filter.frequency.value = 3500;
        filter.gain.value = 6;
      } else if (clip.audio.effect === 'telephone') {
        filter.type = 'bandpass';
        filter.frequency.value = 1100;
        filter.Q.value = 1.6;
      } else if (clip.audio.effect === 'bass-boost') {
        filter.type = 'lowshelf';
        filter.frequency.value = 160;
        filter.gain.value = 9;
      }
      source.connect(filter);
      filter.connect(gainNode);
    } else {
      source.connect(gainNode);
    }

    gainNode.connect(offline.destination);
    source.start(start, Math.max(0, clip.sourceStart), dur * speed);
  }

  return offline.startRendering();
}

export class VoiceOverRecorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private analyser: AnalyserNode | null = null;
  private audioCtx: AudioContext | null = null;

  public async start(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone recording is not supported in this browser.');
    }
    this.stream = await navigator.mediaDevices.getUserMedia({audio: true});
    const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
    this.audioCtx = new AudioCtx();
    const src = this.audioCtx.createMediaStreamSource(this.stream);
    this.analyser = this.audioCtx.createAnalyser();
    this.analyser.fftSize = 256;
    src.connect(this.analyser);

    this.chunks = [];
    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : 'audio/webm';
    this.recorder = new MediaRecorder(this.stream, {mimeType});
    this.recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    };
    this.recorder.start(100);
  }

  public getLevel(): number {
    if (!this.analyser) return 0;
    const data = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteTimeDomainData(data);
    let max = 0;
    for (let i = 0; i < data.length; i++) {
      const v = Math.abs(data[i] - 128) / 128;
      if (v > max) max = v;
    }
    return Math.min(1, max * 2.5);
  }

  public async stop(): Promise<File> {
    const recorder = this.recorder;
    if (!recorder) throw new Error('Recorder is not active.');

    const blob = await new Promise<Blob>((resolve) => {
      recorder.onstop = () => {
        resolve(new Blob(this.chunks, {type: recorder.mimeType || 'audio/webm'}));
      };
      recorder.stop();
    });

    this.cleanup();
    const stamp = new Date().toTimeString().slice(0, 8).replace(/:/g, '-');
    return new File([blob], `Voiceover_${stamp}.webm`, {type: blob.type || 'audio/webm'});
  }

  public cleanup(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.recorder = null;
    this.analyser = null;
    if (this.audioCtx) {
      void this.audioCtx.close();
      this.audioCtx = null;
    }
  }
}

export function previewAudioBlob(asset: MediaAsset): HTMLAudioElement {
  const audio = new Audio(getAssetObjectUrl(asset));
  void audio.play();
  return audio;
}
