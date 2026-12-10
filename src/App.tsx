import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { ContextMenu, type ContextMenuState } from './components/ContextMenu';
import { ExportModal } from './components/ExportModal';
import { InspectorPanel } from './components/InspectorPanel';
import { MobileBottomBar, type MobileSheetMode } from './components/MobileBottomBar';
import { PreviewPlayer } from './components/PreviewPlayer';
import { ProjectsModal } from './components/ProjectsModal';
import { ResourceSidebar, type SidebarTab } from './components/ResourceSidebar';
import { TimelinePanel } from './components/TimelinePanel';
import { TopBar } from './components/TopBar';
import {
  cachePixabayVideoAsset,
  createProceduralMediaAsset,
  generateSynthAudioAsset,
  importLocalMediaFile,
  type SynthAudioPreset,
} from './services/mediaEngine';
import {
  deleteMediaAssetFromDb,
  deleteProjectFromDb,
  getActiveProjectId,
  getMediaBlobFromDb,
  listMediaAssetsFromDb,
  listProjectsFromDb,
  saveMediaAssetToDb,
  saveProjectToDb,
  setActiveProjectId,
} from './services/storageDb';
import {
  buildAudioDspChain,
  computeEffectiveClipAudioGain,
  type DspChainNodes,
} from './services/audioDsp';
import type {
  EffectPresetId,
  FilterPresetId,
  MediaAsset,
  ProjectDocument,
  StockVideoHit,
  TextStyle,
  TimelineClip,
  TrackType,
  TransitionType,
} from './types/editor';
import {
  buildSubtitleCuesFromScript,
  cuesToSubtitleClips,
  exportClipsToSrt,
  parseSrtOrVtt,
} from './utils/subtitles';
import { syncClipsToAudioBeats } from './utils/audioSync';
import { type MediaElementCache, renderProjectFrame } from './utils/compositor';
import { computeMediaSyncDecision } from './utils/playbackSync';
import { getCanvasDimensions } from './utils/timecode';
import {
  addTimelineTrack,
  cloneClipForClipboard,
  collectSnapTargets,
  compactMainTrackClips,
  createDefaultAdjustments,
  createDefaultTracks,
  createDefaultTransform,
  getTimelineDuration,
  getTrackAppendTime,
  groupClips,
  moveClipWithGroup,
  pasteClipAtTime,
  removeTimelineTrack,
  rippleDeleteClips,
  snapTime,
  splitClipAtTime,
  trimClipEdge,
  ungroupClips,
} from './utils/timeline';

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function createEmptyProject(name: string): ProjectDocument {
  const now = Date.now();
  return {
    id: makeId('proj'),
    name,
    aspectRatio: '9:16',
    fps: 30,
    backgroundColor: '#050608',
    tracks: createDefaultTracks(),
    clips: [],
    beatMarkers: [],
    createdAt: now,
    updatedAt: now,
  };
}

export default function App() {
  const [projects, setProjects] = useState<ProjectDocument[]>([]);
  const [activeProject, setActiveProject] = useState<ProjectDocument>(() =>
    createEmptyProject('Touch Cut Reel')
  );
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const [past, setPast] = useState<ProjectDocument[]>([]);
  const [future, setFuture] = useState<ProjectDocument[]>([]);

  const [playheadTime, setPlayheadTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [selectedClipIds, setSelectedClipIds] = useState<string[]>([]);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('media');
  const [pixelsPerSecond, setPixelsPerSecond] = useState(56);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [rippleMode, setRippleMode] = useState(false);

  const selectedClipId = selectedClipIds[selectedClipIds.length - 1] ?? null;
  const setSelectedClipId = useCallback((id: string | null) => {
    setSelectedClipIds(id ? [id] : []);
  }, []);
  const handleSelectClip = useCallback((clipId: string | null, additive = false) => {
    if (!clipId) {
      setSelectedClipIds([]);
      return;
    }
    if (additive) {
      setSelectedClipIds((prev) =>
        prev.includes(clipId) ? prev.filter((id) => id !== clipId) : [...prev, clipId]
      );
    } else {
      setSelectedClipIds([clipId]);
    }
  }, []);

  const [clipboardClip, setClipboardClip] = useState<TimelineClip | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [mobileSheet, setMobileSheet] = useState<MobileSheetMode>(null);
  const [toast, setToast] = useState<string | null>(null);

  const elementCacheRef = useRef<MediaElementCache>({
    videos: new Map(),
    images: new Map(),
    lastFrames: new Map(),
  });
  const audioElMapRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const liveAudioCtxRef = useRef<AudioContext | null>(null);
  const liveDspMapRef = useRef<
    Map<string, { el: HTMLAudioElement; source: MediaElementAudioSourceNode; dsp: DspChainNodes }>
  >(new Map());
  const blobUrlMapRef = useRef<Map<string, string>>(new Map());
  const playheadRef = useRef(0);
  playheadRef.current = playheadTime;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(id);
  }, [toast]);

  const mediaMap = useMemo(() => {
    const map = new Map<string, MediaAsset>();
    for (const m of mediaAssets) map.set(m.id, m);
    return map;
  }, [mediaAssets]);

  const timelineMediaIds = useMemo(() => {
    const ids = new Set<string>();
    for (const c of activeProject.clips) {
      if (c.mediaId) ids.add(c.mediaId);
    }
    return ids;
  }, [activeProject.clips]);

  const totalDuration = useMemo(
    () => getTimelineDuration(activeProject.clips),
    [activeProject.clips]
  );

  const selectedClip = useMemo(
    () => activeProject.clips.find((c) => c.id === selectedClipId) || null,
    [activeProject.clips, selectedClipId]
  );

  const selectedMedia = useMemo(
    () => (selectedClip?.mediaId ? mediaMap.get(selectedClip.mediaId) || null : null),
    [selectedClip, mediaMap]
  );

  const hydrateMediaElement = useCallback(async (asset: MediaAsset) => {
    if (asset.source === 'procedural') return;
    if (
      elementCacheRef.current.videos.has(asset.id) ||
      elementCacheRef.current.images.has(asset.id) ||
      audioElMapRef.current.has(asset.id)
    ) {
      return;
    }

    let url = blobUrlMapRef.current.get(asset.id);
    if (!url) {
      const blob = await getMediaBlobFromDb(asset.id);
      if (blob) {
        url = URL.createObjectURL(blob);
        blobUrlMapRef.current.set(asset.id, url);
      } else if (asset.streamUrl) {
        url = asset.streamUrl;
      }
    }
    if (!url) return;

    if (asset.mediaType === 'video') {
      const vid = document.createElement('video');
      vid.src = url;
      vid.preload = 'auto';
      vid.muted = true;
      vid.playsInline = true;
      vid.crossOrigin = 'anonymous';
      elementCacheRef.current.videos.set(asset.id, vid);
    } else if (asset.mediaType === 'image') {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = url;
      elementCacheRef.current.images.set(asset.id, img);
    } else if (asset.mediaType === 'audio') {
      const aud = document.createElement('audio');
      aud.src = url;
      aud.preload = 'auto';
      audioElMapRef.current.set(asset.id, aud);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let dbProjects = await listProjectsFromDb();
        let dbMedia = await listMediaAssetsFromDb();

        if (dbProjects.length === 0) {
          const seedClip1 = await createProceduralMediaAsset({
            id: 'px-101',
            title: 'Golden Hour Ocean Swell',
            tags: ['ocean', 'sunset'],
            duration: 5,
            width: 1920,
            height: 1080,
            kind: 'procedural',
            sceneId: 'ocean-sunset',
            palette: ['#0E2439', '#E07A5F', '#F2CC8F'],
            user: 'Pixabay Studio',
          });
          const seedClip2 = await createProceduralMediaAsset({
            id: 'px-102',
            title: 'Tokyo Neon Rain Drive',
            tags: ['city', 'neon'],
            duration: 5,
            width: 1080,
            height: 1920,
            kind: 'procedural',
            sceneId: 'neon-city',
            palette: ['#0A0E1A', '#00E5D1', '#FF3B7F'],
            user: 'Kaito Visuals',
          });

          const starter = createEmptyProject('Golden Hour Reel');
          const mainTrack = starter.tracks.find((t) => t.type === 'main')!;
          const textTrack = starter.tracks.find((t) => t.type === 'text')!;
          starter.clips = [
            {
              id: makeId('clip'),
              trackId: mainTrack.id,
              trackType: 'main',
              mediaId: seedClip1.id,
              name: seedClip1.name,
              startTime: 0,
              duration: 4,
              trimStart: 0,
              sourceDuration: seedClip1.duration,
              speed: 1,
              volume: 1,
              muted: false,
              fadeIn: 0,
              fadeOut: 0,
              transitionIn: 'none',
              transitionDuration: 0.4,
              filter: 'none',
              adjustments: createDefaultAdjustments(),
              transform: createDefaultTransform(),
            },
            {
              id: makeId('clip'),
              trackId: mainTrack.id,
              trackType: 'main',
              mediaId: seedClip2.id,
              name: seedClip2.name,
              startTime: 4,
              duration: 4,
              trimStart: 0,
              sourceDuration: seedClip2.duration,
              speed: 1,
              volume: 1,
              muted: false,
              fadeIn: 0,
              fadeOut: 0,
              transitionIn: 'slide-left',
              transitionDuration: 0.4,
              filter: 'none',
              adjustments: createDefaultAdjustments(),
              transform: createDefaultTransform(),
            },
            {
              id: makeId('txt'),
              trackId: textTrack.id,
              trackType: 'text',
              name: 'TOUCH CUT',
              startTime: 0,
              duration: 3.2,
              trimStart: 0,
              sourceDuration: 0,
              speed: 1,
              volume: 1,
              muted: false,
              fadeIn: 0,
              fadeOut: 0,
              transitionIn: 'none',
              transitionDuration: 0,
              filter: 'none',
              adjustments: createDefaultAdjustments(),
              transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
              textStyle: {
                text: 'TOUCH CUT',
                fontFamily: 'Plus Jakarta Sans',
                fontSize: 64,
                color: '#FFFFFF',
                backgroundColor: 'transparent',
                strokeColor: '#000000',
                strokeWidth: 4,
                align: 'center',
                animation: 'none',
              },
            },
          ];

          await saveProjectToDb(starter);
          setActiveProjectId(starter.id);
          dbProjects = [starter];
          dbMedia = await listMediaAssetsFromDb();
        }

        if (cancelled) return;
        const storedActiveId = getActiveProjectId();
        const chosen = dbProjects.find((p) => p.id === storedActiveId) || dbProjects[0];

        setProjects(dbProjects);
        setActiveProject(chosen);
        setActiveProjectId(chosen.id);
        setMediaAssets(dbMedia);

        for (const asset of dbMedia) {
          await hydrateMediaElement(asset);
        }
        if (!cancelled) setHydrated(true);
      } catch (err) {
        console.error('Failed to initialize IndexedDB workspace:', err);
        setHydrated(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [hydrateMediaElement]);

  useEffect(() => {
    if (!hydrated) return;
    const timer = setTimeout(() => {
      saveProjectToDb(activeProject).catch(() => {});
      setProjects((prev) => {
        const exists = prev.some((p) => p.id === activeProject.id);
        const next = exists
          ? prev.map((p) => (p.id === activeProject.id ? activeProject : p))
          : [activeProject, ...prev];
        return [...next].sort((a, b) => b.updatedAt - a.updatedAt);
      });
    }, 150);
    return () => clearTimeout(timer);
  }, [activeProject, hydrated]);

  const commitProjectChange = useCallback(
    (updater: (prev: ProjectDocument) => ProjectDocument, recordHistory = true) => {
      setActiveProject((prev) => {
        const next = { ...updater(prev), updatedAt: Date.now() };
        if (recordHistory) {
          setPast((h) => [...h.slice(-29), prev]);
          setFuture([]);
        }
        return next;
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setPast((prevPast) => {
      if (prevPast.length === 0) return prevPast;
      const previous = prevPast[prevPast.length - 1];
      setFuture((f) => [activeProject, ...f]);
      setActiveProject(previous);
      return prevPast.slice(0, -1);
    });
  }, [activeProject]);

  const handleRedo = useCallback(() => {
    setFuture((prevFuture) => {
      if (prevFuture.length === 0) return prevFuture;
      const next = prevFuture[0];
      setPast((p) => [...p, activeProject]);
      setActiveProject(next);
      return prevFuture.slice(1);
    });
  }, [activeProject]);

  const ensureLiveAudioDsp = useCallback((mediaId: string, aud: HTMLAudioElement) => {
    const existing = liveDspMapRef.current.get(mediaId);
    if (existing && existing.el === aud) return existing;
    if (!aud.src.startsWith('blob:')) return null;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      if (!liveAudioCtxRef.current) {
        liveAudioCtxRef.current = new AudioCtx();
      }
      const ctx = liveAudioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const source = ctx.createMediaElementSource(aud);
      const dsp = buildAudioDspChain(ctx);
      source.connect(dsp.input);
      dsp.output.connect(ctx.destination);
      const entry = { el: aud, source, dsp };
      liveDspMapRef.current.set(mediaId, entry);
      return entry;
    } catch {
      return null;
    }
  }, []);

  const syncMediaPlayback = useCallback(
    (time: number, playing: boolean) => {
      const mutedTrackIds = new Set(
        activeProject.tracks.filter((t) => t.muted).map((t) => t.id)
      );

      for (const clip of activeProject.clips) {
        if (!clip.mediaId) continue;
        const speed = Math.max(0.25, clip.speed || 1);
        const effGain = computeEffectiveClipAudioGain(
          clip,
          activeProject.clips,
          activeProject.tracks,
          time,
          isMuted
        );

        if (clip.trackType === 'main' || clip.trackType === 'overlay') {
          const vid = elementCacheRef.current.videos.get(clip.mediaId);
          if (!vid) continue;
          vid.playbackRate = speed;
          vid.muted = isMuted || clip.muted || mutedTrackIds.has(clip.trackId) || effGain <= 0.001;
          vid.volume = Math.max(0, Math.min(1, effGain));

          const decision = computeMediaSyncDecision({
            clip,
            timelineTime: time,
            isPlaying: playing,
            currentMediaTime: vid.currentTime,
            mediaDuration: vid.duration || clip.sourceDuration || 0,
            isMediaPaused: vid.paused,
            isMediaSeeking: vid.seeking,
          });

          if (decision.shouldSeek) {
            try {
              vid.currentTime = decision.targetSourceTime;
            } catch {
              // ignore seek before ready
            }
          }
          if (decision.shouldPlay) {
            vid.play().catch(() => {});
          } else if (decision.shouldPause) {
            vid.pause();
          }
        } else if (clip.trackType === 'audio') {
          const aud = audioElMapRef.current.get(clip.mediaId);
          if (!aud) continue;
          aud.playbackRate = speed;
          aud.muted = isMuted || clip.muted || mutedTrackIds.has(clip.trackId);

          const dspEntry = playing ? ensureLiveAudioDsp(clip.mediaId, aud) : liveDspMapRef.current.get(clip.mediaId);
          if (dspEntry) {
            if (liveAudioCtxRef.current?.state === 'suspended' && playing) {
              liveAudioCtxRef.current.resume().catch(() => {});
            }
            dspEntry.dsp.updateSettings(clip.audioDsp);
            dspEntry.dsp.output.gain.value = aud.muted ? 0 : effGain;
            aud.volume = 1;
          } else {
            aud.volume = Math.max(0, Math.min(1, effGain));
          }

          const decision = computeMediaSyncDecision({
            clip,
            timelineTime: time,
            isPlaying: playing,
            currentMediaTime: aud.currentTime,
            mediaDuration: aud.duration || clip.sourceDuration || 0,
            isMediaPaused: aud.paused,
            isMediaSeeking: aud.seeking,
          });

          if (decision.shouldSeek) {
            try {
              aud.currentTime = decision.targetSourceTime;
            } catch {
              // ignore
            }
          }
          if (decision.shouldPlay) {
            aud.play().catch(() => {});
          } else if (decision.shouldPause) {
            aud.pause();
          }
        }
      }
    },
    [activeProject.clips, activeProject.tracks, isMuted, ensureLiveAudioDsp]
  );

  useEffect(() => {
    if (!isPlaying) {
      syncMediaPlayback(playheadRef.current, false);
      return;
    }

    let rafId = 0;
    let lastTs = performance.now();
    const maxEnd = Math.max(0.5, totalDuration);

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      let nextTime = playheadRef.current + dt;
      if (nextTime >= maxEnd) {
        nextTime = 0;
        setPlayheadTime(0);
        setIsPlaying(false);
        syncMediaPlayback(0, false);
        return;
      }
      setPlayheadTime(nextTime);
      syncMediaPlayback(nextTime, true);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      syncMediaPlayback(playheadRef.current, false);
    };
  }, [isPlaying, totalDuration, syncMediaPlayback]);

  const handleSeek = useCallback(
    (time: number) => {
      const clamped = Math.max(0, Math.min(Math.max(10, totalDuration + 4), time));
      setPlayheadTime(clamped);
      syncMediaPlayback(clamped, isPlaying);
    },
    [totalDuration, isPlaying, syncMediaPlayback]
  );

  const handleTogglePlay = useCallback(() => {
    if (totalDuration <= 0) return;
    if (!isPlaying && playheadRef.current >= totalDuration - 0.05) {
      setPlayheadTime(0);
    }
    setIsPlaying((p) => !p);
  }, [isPlaying, totalDuration]);

  const handleAddAssetToTimeline = useCallback(
    (asset: MediaAsset, targetType: TrackType) => {
      const track =
        activeProject.tracks.find((t) => t.type === targetType) || activeProject.tracks[0];
      if (!track) return;

      const startTime =
        targetType === 'main'
          ? getTrackAppendTime(activeProject.clips, track.id)
          : Math.max(0, playheadRef.current);

      const newClip: TimelineClip = {
        id: makeId('clip'),
        trackId: track.id,
        trackType: targetType,
        mediaId: asset.id,
        name: asset.name,
        startTime,
        duration: Math.min(asset.duration || 5, targetType === 'audio' ? asset.duration : 6),
        trimStart: 0,
        sourceDuration: asset.duration || 6,
        speed: 1,
        volume: 1,
        muted: false,
        fadeIn: 0,
        fadeOut: 0,
        transitionIn: 'none',
        transitionDuration: 0.4,
        filter: 'none',
        adjustments: createDefaultAdjustments(),
        transform:
          targetType === 'overlay'
            ? { x: 0, y: 0, scale: 0.55, rotation: 0, opacity: 1 }
            : createDefaultTransform(),
      };

      commitProjectChange((p) => ({
        ...p,
        clips: [...p.clips, newClip],
        beatMarkers:
          targetType === 'audio' && asset.beats
            ? asset.beats.map((b) => Number((b + startTime).toFixed(3)))
            : p.beatMarkers,
      }));
      setSelectedClipId(newClip.id);
      setMobileSheet(null);
      showToast(`Added "${asset.name}" to ${track.label}`);
    },
    [activeProject.clips, activeProject.tracks, commitProjectChange, showToast]
  );

  const handleAddStockHit = useCallback(
    async (hit: StockVideoHit, targetTrack: 'main' | 'overlay') => {
      try {
        const assetId = `media-${hit.id}`;
        let asset = mediaMap.get(assetId);
        if (!asset) {
          asset = await cachePixabayVideoAsset(hit);
          setMediaAssets((prev) => [asset!, ...prev.filter((a) => a.id !== asset!.id)]);
          await hydrateMediaElement(asset);
        }
        handleAddAssetToTimeline(asset, targetTrack);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to load stock clip');
      }
    },
    [mediaMap, hydrateMediaElement, handleAddAssetToTimeline, showToast]
  );

  const handleImportFiles = useCallback(
    async (files: FileList) => {
      for (const file of Array.from(files)) {
        try {
          const asset = await importLocalMediaFile(file);
          setMediaAssets((prev) => [asset, ...prev]);
          await hydrateMediaElement(asset);
          handleAddAssetToTimeline(asset, asset.mediaType === 'audio' ? 'audio' : 'main');
        } catch (err) {
          showToast(err instanceof Error ? err.message : `Failed to import ${file.name}`);
        }
      }
    },
    [hydrateMediaElement, handleAddAssetToTimeline, showToast]
  );

  const handleDeleteLocalAsset = useCallback(async (assetId: string) => {
    await deleteMediaAssetFromDb(assetId);
    setMediaAssets((prev) => prev.filter((a) => a.id !== assetId));
  }, []);

  const handleAutoSyncAudio = useCallback(
    (audioClipId: string, mode: 'cuts-to-beats' | 'audio-to-first-cut') => {
      const aClip = activeProject.clips.find((c) => c.id === audioClipId);
      if (!aClip) return;
      const asset = aClip.mediaId ? mediaMap.get(aClip.mediaId) : undefined;
      const sourceBeats =
        asset?.beats && asset.beats.length > 0
          ? asset.beats
          : Array.from({ length: 32 }, (_, i) => Number((i * 0.5).toFixed(3)));

      const result = syncClipsToAudioBeats(activeProject.clips, audioClipId, sourceBeats, mode);
      commitProjectChange((p) => ({
        ...p,
        clips: result.clips,
        beatMarkers: result.timelineBeats,
      }));
      showToast(
        mode === 'cuts-to-beats'
          ? `Auto-synced ${result.syncedCount} video cut${result.syncedCount === 1 ? '' : 's'} to ${asset?.bpm || 120} BPM beats`
          : `Aligned audio downbeat to video cut`
      );
    },
    [activeProject.clips, mediaMap, commitProjectChange, showToast]
  );

  const handleTimelineAutoSync = useCallback(() => {
    const audioClip =
      (selectedClip?.trackType === 'audio' ? selectedClip : null) ||
      activeProject.clips.find((c) => c.trackType === 'audio');
    if (!audioClip) {
      showToast('Add an Audio track first to run beat synchronization');
      return;
    }
    handleAutoSyncAudio(audioClip.id, 'cuts-to-beats');
  }, [selectedClip, activeProject.clips, handleAutoSyncAudio, showToast]);

  const handleAddSynthAudio = useCallback(
    async (preset: SynthAudioPreset, autoSync: boolean) => {
      let asset = mediaMap.get(preset.id);
      if (!asset) {
        const generated = generateSynthAudioAsset(preset);
        asset = generated.asset;
        await saveMediaAssetToDb(asset, generated.blob);
        setMediaAssets((prev) => [asset!, ...prev.filter((a) => a.id !== asset!.id)]);
        await hydrateMediaElement(asset);
      }

      const audioTrack = activeProject.tracks.find((t) => t.type === 'audio');
      if (!audioTrack) return;

      const audioClip: TimelineClip = {
        id: makeId('aud'),
        trackId: audioTrack.id,
        trackType: 'audio',
        mediaId: asset.id,
        name: asset.name,
        startTime: 0,
        duration: asset.duration,
        trimStart: 0,
        sourceDuration: asset.duration,
        speed: 1,
        volume: 0.9,
        muted: false,
        fadeIn: 0,
        fadeOut: 0,
        transitionIn: 'none',
        transitionDuration: 0,
        filter: 'none',
        adjustments: createDefaultAdjustments(),
        transform: createDefaultTransform(),
      };

      commitProjectChange((p) => {
        const nextClips = [...p.clips, audioClip];
        if (autoSync && asset?.beats) {
          const synced = syncClipsToAudioBeats(nextClips, audioClip.id, asset.beats, 'cuts-to-beats');
          return {
            ...p,
            clips: synced.clips,
            beatMarkers: synced.timelineBeats,
          };
        }
        return {
          ...p,
          clips: nextClips,
          beatMarkers: asset?.beats || p.beatMarkers,
        };
      });

      setSelectedClipId(audioClip.id);
      setMobileSheet(null);
      showToast(
        autoSync
          ? `Added "${preset.name}" (${preset.bpm} BPM) & synced video cuts`
          : `Added "${preset.name}" to Audio track`
      );
    },
    [mediaMap, hydrateMediaElement, activeProject.tracks, commitProjectChange, showToast]
  );

  const handleAddTextPreset = useCallback(
    (stylePatch: Partial<TextStyle>, label: string) => {
      const textTrack = activeProject.tracks.find((t) => t.type === 'text');
      if (!textTrack) return;

      const baseTransform = createDefaultTransform();
      if (stylePatch.isSubtitle) {
        baseTransform.y = 0.34;
      }

      const clip: TimelineClip = {
        id: makeId('txt'),
        trackId: textTrack.id,
        trackType: 'text',
        name: stylePatch.text || label,
        startTime: Number(playheadRef.current.toFixed(3)),
        duration: 3.5,
        trimStart: 0,
        sourceDuration: 0,
        speed: 1,
        volume: 1,
        muted: false,
        fadeIn: 0,
        fadeOut: 0,
        transitionIn: 'none',
        transitionDuration: 0,
        filter: 'none',
        adjustments: createDefaultAdjustments(),
        transform: baseTransform,
        textStyle: {
          text: stylePatch.text || 'New Caption',
          fontFamily: stylePatch.fontFamily || 'Plus Jakarta Sans',
          fontSize: stylePatch.fontSize || 56,
          color: stylePatch.color || '#FFFFFF',
          backgroundColor: stylePatch.backgroundColor || 'transparent',
          strokeColor: stylePatch.strokeColor || '#000000',
          strokeWidth: stylePatch.strokeWidth ?? 3,
          shadowEnabled: stylePatch.shadowEnabled ?? false,
          shadowColor: stylePatch.shadowColor || 'rgba(0,0,0,0.85)',
          shadowBlur: stylePatch.shadowBlur ?? 10,
          shadowOffsetX: stylePatch.shadowOffsetX ?? 2,
          shadowOffsetY: stylePatch.shadowOffsetY ?? 4,
          gradientEnabled: stylePatch.gradientEnabled ?? false,
          gradientStart: stylePatch.gradientStart || '#00E5D1',
          gradientEnd: stylePatch.gradientEnd || '#FF3B7F',
          gradientAngle: stylePatch.gradientAngle ?? 90,
          isSubtitle: stylePatch.isSubtitle ?? false,
          align: stylePatch.align || 'center',
          animation: stylePatch.animation || 'pop',
        },
      };

      commitProjectChange((p) => ({ ...p, clips: [...p.clips, clip] }));
      setSelectedClipId(clip.id);
      setMobileSheet(null);
      showToast(`Added "${label}" overlay`);
    },
    [activeProject.tracks, commitProjectChange, showToast]
  );

  const handleImportSubtitles = useCallback(
    (rawText: string) => {
      const cues = parseSrtOrVtt(rawText);
      if (cues.length === 0) {
        showToast('No valid .srt or .vtt cues found in file');
        return;
      }
      const textTrack = activeProject.tracks.find((t) => t.type === 'text');
      if (!textTrack) return;
      const newClips = cuesToSubtitleClips(cues, textTrack.id, (idx) => makeId(`sub${idx}`));
      commitProjectChange((p) => ({ ...p, clips: [...p.clips, ...newClips] }));
      setSelectedClipId(newClips[0].id);
      setMobileSheet(null);
      showToast(`Imported ${newClips.length} timed subtitle cues`);
    },
    [activeProject.tracks, commitProjectChange, showToast]
  );

  const handleGenerateSubtitles = useCallback(
    (scriptText: string, secPerCue: number) => {
      const cues = buildSubtitleCuesFromScript(scriptText, playheadRef.current, secPerCue);
      if (cues.length === 0) {
        showToast('Enter at least one caption line first');
        return;
      }
      const textTrack = activeProject.tracks.find((t) => t.type === 'text');
      if (!textTrack) return;
      const newClips = cuesToSubtitleClips(cues, textTrack.id, (idx) => makeId(`sub${idx}`));
      commitProjectChange((p) => ({ ...p, clips: [...p.clips, ...newClips] }));
      setSelectedClipId(newClips[0].id);
      setMobileSheet(null);
      showToast(`Generated ${newClips.length} timed subtitle clips`);
    },
    [activeProject.tracks, commitProjectChange, showToast]
  );

  const handleExportSrt = useCallback(() => {
    const srt = exportClipsToSrt(activeProject.clips);
    if (!srt) {
      showToast('Add text or subtitle clips before exporting .SRT');
      return;
    }
    const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeProject.name.replace(/[^a-z0-9-_]+/gi, '_')}.srt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Downloaded .SRT subtitle file');
  }, [activeProject.clips, activeProject.name, showToast]);

  const handleApplyFilter = useCallback(
    (filterId: FilterPresetId) => {
      const target =
        (selectedClip && (selectedClip.trackType === 'main' || selectedClip.trackType === 'overlay')
          ? selectedClip
          : null) ||
        activeProject.clips.find(
          (c) =>
            c.trackType === 'main' &&
            playheadRef.current >= c.startTime &&
            playheadRef.current < c.startTime + c.duration
        ) ||
        activeProject.clips.find((c) => c.trackType === 'main');

      if (!target) {
        showToast('Add a video clip first to apply a color filter');
        return;
      }

      commitProjectChange((p) => ({
        ...p,
        clips: p.clips.map((c) => (c.id === target.id ? { ...c, filter: filterId } : c)),
      }));
      setSelectedClipId(target.id);
      showToast(`Applied filter to "${target.name}"`);
    },
    [selectedClip, activeProject.clips, commitProjectChange, showToast]
  );

  const handleAddEffect = useCallback(
    (effectId: EffectPresetId, label: string) => {
      const fxTrack = activeProject.tracks.find((t) => t.type === 'effect');
      if (!fxTrack) return;

      const clip: TimelineClip = {
        id: makeId('fx'),
        trackId: fxTrack.id,
        trackType: 'effect',
        name: label,
        startTime: Number(playheadRef.current.toFixed(3)),
        duration: 3,
        trimStart: 0,
        sourceDuration: 0,
        speed: 1,
        volume: 1,
        muted: false,
        fadeIn: 0,
        fadeOut: 0,
        transitionIn: 'none',
        transitionDuration: 0,
        filter: 'none',
        adjustments: createDefaultAdjustments(),
        transform: createDefaultTransform(),
        effectPreset: effectId,
      };

      commitProjectChange((p) => ({ ...p, clips: [...p.clips, clip] }));
      setSelectedClipId(clip.id);
      setMobileSheet(null);
      showToast(`Added "${label}" to Effects track`);
    },
    [activeProject.tracks, commitProjectChange, showToast]
  );

  const handleSplitAtPlayhead = useCallback(() => {
    const t = playheadRef.current;
    const target =
      (selectedClip && t > selectedClip.startTime && t < selectedClip.startTime + selectedClip.duration
        ? selectedClip
        : null) ||
      activeProject.clips.find(
        (c) => c.trackType === 'main' && t > c.startTime && t < c.startTime + c.duration
      ) ||
      activeProject.clips.find((c) => t > c.startTime && t < c.startTime + c.duration);

    if (!target) {
      showToast('Move the playhead inside a clip to split it');
      return;
    }

    const updated = splitClipAtTime(activeProject.clips, target.id, t, () => makeId('clip'));
    if (updated.length === activeProject.clips.length) {
      showToast('Playhead is too close to the clip edge');
      return;
    }

    commitProjectChange((p) => ({ ...p, clips: updated }));
    showToast(`Split "${target.name}"`);
  }, [selectedClip, activeProject.clips, commitProjectChange, showToast]);

  const handleCopySelected = useCallback(() => {
    if (!selectedClip) return;
    setClipboardClip(cloneClipForClipboard(selectedClip));
    showToast(`Copied "${selectedClip.name}"`);
  }, [selectedClip, showToast]);

  const handleCutSelected = useCallback(() => {
    if (!selectedClip) return;
    setClipboardClip(cloneClipForClipboard(selectedClip));
    commitProjectChange((p) => ({
      ...p,
      clips: p.clips.filter((c) => c.id !== selectedClip.id),
    }));
    setSelectedClipId(null);
    showToast(`Cut "${selectedClip.name}"`);
  }, [selectedClip, commitProjectChange, showToast]);

  const handlePasteClipboard = useCallback(() => {
    if (!clipboardClip) return;
    const { clips, pastedId } = pasteClipAtTime(
      activeProject.clips,
      clipboardClip,
      playheadRef.current,
      () => makeId('clip')
    );
    commitProjectChange((p) => ({ ...p, clips }));
    setSelectedClipId(pastedId);
    showToast(`Pasted "${clipboardClip.name}"`);
  }, [clipboardClip, activeProject.clips, commitProjectChange, showToast]);

  const handleDuplicateSelected = useCallback(() => {
    if (!selectedClip) return;
    const { clips, pastedId } = pasteClipAtTime(
      activeProject.clips,
      selectedClip,
      selectedClip.startTime + selectedClip.duration,
      () => makeId('clip')
    );
    commitProjectChange((p) => ({ ...p, clips }));
    setSelectedClipId(pastedId);
  }, [selectedClip, activeProject.clips, commitProjectChange]);

  const handleDeleteSelected = useCallback(() => {
    if (selectedClipIds.length === 0) return;
    const targets = selectedClipIds;
    commitProjectChange((p) => ({
      ...p,
      clips: rippleMode
        ? rippleDeleteClips(p.clips, targets)
        : p.clips.filter((c) => !targets.includes(c.id)),
    }));
    setSelectedClipIds([]);
  }, [selectedClipIds, rippleMode, commitProjectChange]);

  const handleRippleDeleteSelected = useCallback(() => {
    if (selectedClipIds.length === 0) return;
    const targets = selectedClipIds;
    commitProjectChange((p) => ({
      ...p,
      clips: rippleDeleteClips(p.clips, targets),
    }));
    setSelectedClipIds([]);
    showToast('Ripple deleted clip');
  }, [selectedClipIds, commitProjectChange, showToast]);

  const handleGroupSelected = useCallback(() => {
    if (selectedClipIds.length < 2) return;
    commitProjectChange((p) => ({
      ...p,
      clips: groupClips(p.clips, selectedClipIds, () => makeId('grp')),
    }));
    showToast(`Grouped ${selectedClipIds.length} clips`);
  }, [selectedClipIds, commitProjectChange, showToast]);

  const handleUngroupSelected = useCallback(() => {
    if (selectedClipIds.length === 0) return;
    commitProjectChange((p) => ({
      ...p,
      clips: ungroupClips(p.clips, selectedClipIds),
    }));
    showToast('Ungrouped clips');
  }, [selectedClipIds, commitProjectChange, showToast]);

  const handleAddTrack = useCallback(
    (type: TrackType) => {
      let label = '';
      commitProjectChange((p) => {
        const res = addTimelineTrack(p.tracks, type, () => makeId('trk'));
        label = res.createdTrack.label;
        return { ...p, tracks: res.tracks };
      });
      if (label) showToast(`Added track "${label}"`);
    },
    [commitProjectChange, showToast]
  );

  const handleRemoveTrack = useCallback(
    (trackId: string) => {
      commitProjectChange((p) => {
        const res = removeTimelineTrack(p.tracks, p.clips, trackId);
        return { ...p, tracks: res.tracks, clips: res.clips };
      });
      showToast('Removed track');
    },
    [commitProjectChange, showToast]
  );

  const handleFlipSelected = useCallback(() => {
    if (!selectedClip) return;
    commitProjectChange((p) => ({
      ...p,
      clips: p.clips.map((c) =>
        c.id === selectedClip.id
          ? { ...c, transform: { ...c.transform, flipX: !c.transform.flipX } }
          : c
      ),
    }));
  }, [selectedClip, commitProjectChange]);

  const handleCycleClipTransition = useCallback(
    (clipId: string) => {
      const order: TransitionType[] = [
        'none',
        'fade',
        'cross-dissolve',
        'slide-left',
        'zoom-in',
        'zoom-out',
        'blur',
        'glitch',
        'shake',
        'flash',
      ];
      const labels: Record<TransitionType, string> = {
        none: 'None',
        fade: 'Fade',
        'cross-dissolve': 'Cross Dissolve',
        'slide-left': 'Slide',
        'zoom-in': 'Zoom In',
        'zoom-out': 'Zoom Out',
        blur: 'Blur',
        glitch: 'Glitch',
        shake: 'Shake',
        flash: 'Flash',
        custom: 'Custom',
      };
      let nextLabel = 'None';
      commitProjectChange((p) => ({
        ...p,
        clips: p.clips.map((c) => {
          if (c.id !== clipId) return c;
          const idx = order.indexOf(c.transitionIn);
          const next = order[(idx + 1) % order.length];
          nextLabel = labels[next];
          return { ...c, transitionIn: next };
        }),
      }));
      setSelectedClipId(clipId);
      showToast(`Transition: ${nextLabel}`);
    },
    [commitProjectChange, setSelectedClipId, showToast]
  );

  const handleCreateNewProject = useCallback(async () => {
    const name = `Project ${projects.length + 1}`;
    const fresh = createEmptyProject(name);
    await saveProjectToDb(fresh);
    setProjects((prev) => [fresh, ...prev]);
    setIsPlaying(false);
    setPlayheadTime(0);
    setSelectedClipId(null);
    setPast([]);
    setFuture([]);
    setActiveProject(fresh);
    setActiveProjectId(fresh.id);
    showToast(`Created "${name}"`);
  }, [projects.length, showToast]);

  const handleDownloadFramePng = useCallback(() => {
    const dims = getCanvasDimensions(activeProject.aspectRatio);
    const canvas = document.createElement('canvas');
    canvas.width = dims.width;
    canvas.height = dims.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderProjectFrame({
      ctx,
      width: dims.width,
      height: dims.height,
      backgroundColor: activeProject.backgroundColor,
      tracks: activeProject.tracks,
      clips: activeProject.clips,
      mediaMap,
      elementCache: elementCacheRef.current,
      time: playheadRef.current,
      showSelectionGuides: false,
    });
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeProject.name.replace(/[^a-z0-9-_]+/gi, '_')}_frame.png`;
    a.click();
    showToast('Saved current frame PNG');
  }, [activeProject, mediaMap, showToast]);

  const handleCompactMain = useCallback(() => {
    const mainTrack = activeProject.tracks.find((t) => t.type === 'main');
    if (!mainTrack) return;
    commitProjectChange((p) => ({
      ...p,
      clips: compactMainTrackClips(p.clips, mainTrack.id),
    }));
    showToast('Compacted Main video track');
  }, [activeProject.tracks, commitProjectChange, showToast]);

  // Keyboard shortcuts matching CapCut Web ContextMenu
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingText =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if (isEditingText) return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        handleSplitAtPlayhead();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c') {
        if (selectedClipId) {
          e.preventDefault();
          handleCopySelected();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'x') {
        if (selectedClipId) {
          e.preventDefault();
          handleCutSelected();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'v') {
        if (clipboardClip) {
          e.preventDefault();
          handlePasteClipboard();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
        if (selectedClipId) {
          e.preventDefault();
          handleDuplicateSelected();
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedClipId) {
          e.preventDefault();
          handleDeleteSelected();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleTogglePlay,
    handleUndo,
    handleRedo,
    handleSplitAtPlayhead,
    handleCopySelected,
    handleCutSelected,
    handlePasteClipboard,
    handleDuplicateSelected,
    handleDeleteSelected,
    selectedClipId,
    clipboardClip,
  ]);

  const handleRenameProject = useCallback(
    (name: string) => commitProjectChange((p) => ({ ...p, name })),
    [commitProjectChange]
  );
  const handleOpenProjects = useCallback(() => setProjectsOpen(true), []);
  const handleOpenShortcuts = useCallback(() => setShortcutsOpen(true), []);
  const handleOpenExport = useCallback(() => {
    setIsPlaying(false);
    setExportOpen(true);
  }, []);
  const handleToggleMute = useCallback(() => setIsMuted((m) => !m), []);
  const handleChangeAspectRatio = useCallback(
    (aspectRatio: ProjectDocument['aspectRatio']) =>
      commitProjectChange((p) => ({ ...p, aspectRatio })),
    [commitProjectChange]
  );
  const handleUpdateClipTransform = useCallback((clipId: string, x: number, y: number) => {
    setActiveProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c) =>
        c.id === clipId ? { ...c, transform: { ...c.transform, x, y } } : c
      ),
      updatedAt: Date.now(),
    }));
  }, []);
  const handleOpenContextMenu = useCallback(
    (e: React.MouseEvent, clip: TimelineClip) =>
      setContextMenu({ x: e.clientX, y: e.clientY, clip }),
    []
  );
  const handleUpdateClip = useCallback(
    (clipId: string, updater: (clip: TimelineClip) => TimelineClip) =>
      commitProjectChange((p) => ({
        ...p,
        clips: p.clips.map((c) => (c.id === clipId ? updater(c) : c)),
      })),
    [commitProjectChange]
  );
  const handleDeleteClipById = useCallback(
    (clipId: string) => {
      commitProjectChange((p) => ({
        ...p,
        clips: p.clips.filter((c) => c.id !== clipId),
      }));
      setSelectedClipId(null);
    },
    [commitProjectChange]
  );
  const handleUpdateProject = useCallback(
    (updater: (proj: ProjectDocument) => ProjectDocument) => commitProjectChange(updater),
    [commitProjectChange]
  );

  const activeFilter: FilterPresetId = selectedClip?.filter || 'none';
  const hasAudioClip = activeProject.clips.some((c) => c.trackType === 'audio');
  const hasTextClips = activeProject.clips.some((c) => c.trackType === 'text');

  return (
    <div className="h-dvh w-screen overflow-hidden flex flex-col bg-[#0B0C0E] text-[#F2F4F8] lg:gap-1.5">
      <TopBar
        projectName={activeProject.name}
        lastSavedAt={activeProject.updatedAt}
        onRenameProject={handleRenameProject}
        onOpenProjects={handleOpenProjects}
        onCreateNewProject={handleCreateNewProject}
        onOpenShortcuts={handleOpenShortcuts}
        onOpenExport={handleOpenExport}
      />

      {/* CapCut Desktop Upper Workspace: 3 Side-by-Side Rounded Studio Panes */}
      <main className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-[minmax(320px,35%)_minmax(320px,37%)_minmax(280px,28%)] lg:gap-1.5 lg:px-1.5 overflow-hidden">
        <div className="hidden lg:flex min-h-0 overflow-hidden">
          <ResourceSidebar
            activeTab={sidebarTab}
            onChangeTab={setSidebarTab}
            localAssets={mediaAssets}
            timelineMediaIds={timelineMediaIds}
            onImportFiles={handleImportFiles}
            onAddStockHit={handleAddStockHit}
            onAddAssetToTimeline={handleAddAssetToTimeline}
            onDeleteLocalAsset={handleDeleteLocalAsset}
            onAddSynthAudio={handleAddSynthAudio}
            onAddTextPreset={handleAddTextPreset}
            onImportSubtitles={handleImportSubtitles}
            onGenerateSubtitles={handleGenerateSubtitles}
            onExportSrt={handleExportSrt}
            hasTextClips={hasTextClips}
            onApplyFilter={handleApplyFilter}
            onAddEffect={handleAddEffect}
            activeFilter={activeFilter}
          />
        </div>

        <PreviewPlayer
          project={activeProject}
          playheadTime={playheadTime}
          totalDuration={totalDuration}
          isPlaying={isPlaying}
          isMuted={isMuted}
          selectedClip={selectedClip}
          mediaMap={mediaMap}
          elementCache={elementCacheRef.current}
          onTogglePlay={handleTogglePlay}
          onSeek={handleSeek}
          onToggleMute={handleToggleMute}
          onChangeAspectRatio={handleChangeAspectRatio}
          onUpdateClipTransform={handleUpdateClipTransform}
          onOpenContextMenu={handleOpenContextMenu}
        />

        <div className="hidden lg:flex min-h-0 overflow-hidden">
          <InspectorPanel
            project={activeProject}
            playheadTime={playheadTime}
            selectedClip={selectedClip}
            selectedMedia={selectedMedia}
            onUpdateClip={handleUpdateClip}
            onDeleteClip={handleDeleteClipById}
            onUpdateProject={handleUpdateProject}
            onAutoSyncAudio={handleAutoSyncAudio}
          />
        </div>
      </main>

      {/* CapCut Desktop Bottom Half: Compact Full-Width Multi-Track Timeline */}
      <div className="lg:px-1.5 lg:pb-1.5 shrink-0">
        <TimelinePanel
          project={activeProject}
          playheadTime={playheadTime}
          totalDuration={totalDuration}
          canUndo={past.length > 0}
          canRedo={future.length > 0}
          pixelsPerSecond={pixelsPerSecond}
          snapEnabled={snapEnabled}
          rippleMode={rippleMode}
          selectedClipIds={selectedClipIds}
          mediaMap={mediaMap}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onChangeZoom={setPixelsPerSecond}
          onToggleSnap={() => setSnapEnabled((s) => !s)}
          onToggleRippleMode={() => setRippleMode((r) => !r)}
          onSeek={handleSeek}
          onSelectClip={handleSelectClip}
          onSplitAtPlayhead={handleSplitAtPlayhead}
          onDuplicateSelected={handleDuplicateSelected}
          onDeleteSelected={handleDeleteSelected}
          onGroupSelected={handleGroupSelected}
          onUngroupSelected={handleUngroupSelected}
          onFlipSelected={handleFlipSelected}
          onCompactMain={handleCompactMain}
          onAutoSync={handleTimelineAutoSync}
          onCycleClipTransition={handleCycleClipTransition}
          onAddTrack={handleAddTrack}
          onRemoveTrack={handleRemoveTrack}
          onToggleTrackFlag={(trackId, flag) =>
            commitProjectChange((p) => ({
              ...p,
              tracks: p.tracks.map((t) => (t.id === trackId ? { ...t, [flag]: !t[flag] } : t)),
            }))
          }
          onMoveClip={(clipId, candidateStart, targetTrackId, targetTrackType) => {
            const targets = collectSnapTargets(
              activeProject.clips,
              clipId,
              playheadRef.current,
              activeProject.beatMarkers
            );
            const snapped = snapTime(candidateStart, targets, 12 / pixelsPerSecond, snapEnabled);
            setActiveProject((prev) => ({
              ...prev,
              clips: moveClipWithGroup(prev.clips, clipId, snapped, targetTrackId, targetTrackType),
              updatedAt: Date.now(),
            }));
          }}
          onTrimClip={(clipId, edge, deltaSec) => {
            setActiveProject((prev) => ({
              ...prev,
              clips: prev.clips.map((c) => {
                if (c.id !== clipId) return c;
                const isFiniteSrc = c.trackType === 'main' || c.trackType === 'overlay' || c.trackType === 'audio';
                return trimClipEdge(c, edge, deltaSec, isFiniteSrc && c.sourceDuration > 0);
              }),
              updatedAt: Date.now(),
            }));
          }}
          onOpenContextMenu={(e, clip) => setContextMenu({ x: e.clientX, y: e.clientY, clip })}
        />
      </div>

      {/* Mobile Bottom Tool Bar */}
      <MobileBottomBar
        selectedClip={selectedClip}
        hasAudioClip={hasAudioClip}
        onDeselectClip={() => setSelectedClipId(null)}
        onOpenResourceTab={(tab) => {
          setSidebarTab(tab);
          setMobileSheet({ type: 'resource', tab });
        }}
        onOpenInspector={() => setMobileSheet({ type: 'inspector' })}
        onSplitAtPlayhead={handleSplitAtPlayhead}
        onAutoSync={handleTimelineAutoSync}
        onDeleteSelected={handleDeleteSelected}
      />

      {/* Mobile Slide-Up Bottom Sheet */}
      {mobileSheet && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mobile tool drawer"
          className="lg:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-xs flex flex-col justify-end"
          onClick={() => setMobileSheet(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="h-[68vh] bg-[#16181D] rounded-t-3xl border-t border-white/15 flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between shrink-0 relative">
              <div className="w-10 h-1 rounded-full bg-white/20 mx-auto absolute left-1/2 -translate-x-1/2 top-2" />
              <span className="text-xs font-display font-semibold text-white">
                {mobileSheet.type === 'inspector' ? 'Clip & Canvas Adjust' : 'Studio Library'}
              </span>
              <button
                type="button"
                onClick={() => setMobileSheet(null)}
                aria-label="Close drawer"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-hidden">
              {mobileSheet.type === 'resource' ? (
                <ResourceSidebar
                  activeTab={sidebarTab}
                  onChangeTab={setSidebarTab}
                  localAssets={mediaAssets}
                  timelineMediaIds={timelineMediaIds}
                  onImportFiles={handleImportFiles}
                  onAddStockHit={handleAddStockHit}
                  onAddAssetToTimeline={handleAddAssetToTimeline}
                  onDeleteLocalAsset={handleDeleteLocalAsset}
                  onAddSynthAudio={handleAddSynthAudio}
                  onAddTextPreset={handleAddTextPreset}
                  onImportSubtitles={handleImportSubtitles}
                  onGenerateSubtitles={handleGenerateSubtitles}
                  onExportSrt={handleExportSrt}
                  hasTextClips={hasTextClips}
                  onApplyFilter={handleApplyFilter}
                  onAddEffect={handleAddEffect}
                  activeFilter={activeFilter}
                  compactMobile
                />
              ) : (
                <InspectorPanel
                  project={activeProject}
                  playheadTime={playheadTime}
                  selectedClip={selectedClip}
                  selectedMedia={selectedMedia}
                  onUpdateClip={(clipId, updater) =>
                    commitProjectChange((p) => ({
                      ...p,
                      clips: p.clips.map((c) => (c.id === clipId ? updater(c) : c)),
                    }))
                  }
                  onDeleteClip={(clipId) => {
                    commitProjectChange((p) => ({
                      ...p,
                      clips: rippleMode
                        ? rippleDeleteClips(p.clips, [clipId])
                        : p.clips.filter((c) => c.id !== clipId),
                    }));
                    setSelectedClipId(null);
                    setMobileSheet(null);
                  }}
                  onUpdateProject={(updater) => commitProjectChange(updater)}
                  onAutoSyncAudio={handleAutoSyncAudio}
                  compactMobile
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating CapCut Context Menu */}
      <ContextMenu
        menu={contextMenu}
        hasClipboard={Boolean(clipboardClip)}
        canGroup={selectedClipIds.length >= 2}
        canUngroup={activeProject.clips.some(
          (c) => selectedClipIds.includes(c.id) && Boolean(c.groupId)
        )}
        onClose={() => setContextMenu(null)}
        onSplit={handleSplitAtPlayhead}
        onCopy={handleCopySelected}
        onCut={handleCutSelected}
        onPaste={handlePasteClipboard}
        onDuplicate={handleDuplicateSelected}
        onDelete={handleDeleteSelected}
        onRippleDelete={handleRippleDeleteSelected}
        onGroup={handleGroupSelected}
        onUngroup={handleUngroupSelected}
        onFlip={handleFlipSelected}
        onDownloadFrame={handleDownloadFramePng}
      />

      {/* Projects Switcher Modal */}
      <ProjectsModal
        isOpen={projectsOpen}
        projects={projects}
        activeProjectId={activeProject.id}
        onClose={() => setProjectsOpen(false)}
        onSelectProject={(id) => {
          const target = projects.find((p) => p.id === id);
          if (target) {
            setIsPlaying(false);
            setPlayheadTime(0);
            setSelectedClipId(null);
            setPast([]);
            setFuture([]);
            setActiveProject(target);
            setActiveProjectId(target.id);
          }
        }}
        onCreateProject={async (name) => {
          const fresh = createEmptyProject(name);
          await saveProjectToDb(fresh);
          setProjects((prev) => [fresh, ...prev]);
          setIsPlaying(false);
          setPlayheadTime(0);
          setSelectedClipId(null);
          setPast([]);
          setFuture([]);
          setActiveProject(fresh);
          setActiveProjectId(fresh.id);
          showToast(`Created "${name}"`);
        }}
        onDuplicateProject={async (id) => {
          const src = projects.find((p) => p.id === id);
          if (!src) return;
          const dup: ProjectDocument = {
            ...src,
            id: makeId('proj'),
            name: `${src.name} Copy`,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
          await saveProjectToDb(dup);
          setProjects((prev) => [dup, ...prev]);
          showToast(`Duplicated "${src.name}"`);
        }}
        onDeleteProject={async (id) => {
          await deleteProjectFromDb(id);
          const remaining = projects.filter((p) => p.id !== id);
          setProjects(remaining);
          if (activeProject.id === id && remaining[0]) {
            setActiveProject(remaining[0]);
            setActiveProjectId(remaining[0].id);
          }
        }}
      />

      {/* Browser Video Export Modal */}
      <ExportModal
        isOpen={exportOpen}
        project={activeProject}
        mediaMap={mediaMap}
        elementCache={elementCacheRef.current}
        blobUrlMap={blobUrlMapRef.current}
        onClose={() => setExportOpen(false)}
      />

      {/* Keyboard Shortcuts Modal */}
      {shortcutsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Keyboard shortcuts"
          onClick={() => setShortcutsOpen(false)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl bg-[#18191E] border border-white/12 shadow-2xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-white/8 flex items-center justify-between">
              <h2 className="text-sm font-display font-semibold text-white">Keyboard Shortcuts</h2>
              <button
                type="button"
                onClick={() => setShortcutsOpen(false)}
                aria-label="Close shortcuts"
                className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-2 text-xs">
              {[
                ['Play / Pause', 'Space'],
                ['Split clip at playhead', 'Ctrl / Cmd + B'],
                ['Undo', 'Ctrl / Cmd + Z'],
                ['Redo', 'Ctrl / Cmd + Shift + Z'],
                ['Copy clip', 'Ctrl / Cmd + C'],
                ['Cut clip', 'Ctrl / Cmd + X'],
                ['Paste clip', 'Ctrl / Cmd + V'],
                ['Duplicate clip', 'Ctrl / Cmd + D'],
                ['Delete selected clip', 'Backspace / Delete'],
              ].map(([label, keys]) => (
                <div
                  key={label}
                  className="flex items-center justify-between py-1.5 border-b border-white/5 last:border-0"
                >
                  <span className="text-slate-300">{label}</span>
                  <kbd className="px-2 py-0.5 rounded bg-[#101114] border border-white/12 font-mono-num text-[11px] text-[#00C4CC]">
                    {keys}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Non-intrusive Action Feedback Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded-xl bg-[#1F222A] border border-[#00C4CC]/40 text-xs font-medium text-white shadow-xl pointer-events-none"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
