import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { CommandPalette, type CommandPaletteItem } from './components/CommandPalette';
import { ContextMenu, type ContextMenuState } from './components/ContextMenu';
import { ExportModal } from './components/ExportModal';
import { HomePage } from './components/HomePage';
import { InspectorPanel } from './components/InspectorPanel';
import { MobileBottomBar, type MobileSheetMode } from './components/MobileBottomBar';
import { PreviewPlayer } from './components/PreviewPlayer';
import { ProjectsModal } from './components/ProjectsModal';
import { ResourceSidebar, type SidebarTab } from './components/ResourceSidebar';
import { TimelinePanel } from './components/TimelinePanel';
import { TopBar } from './components/TopBar';
import {
  cachePixabayVideoAsset,
  generateSynthAudioAsset,
  importLocalMediaFile,
  type SynthAudioPreset,
} from './services/mediaEngine';
import {
  clearActiveProjectId,
  deleteMediaAssetFromDb,
  deleteProjectFromDb,
  deleteStyleTemplateFromDb,
  getActiveProjectId,
  getMediaBlobFromDb,
  listMediaAssetsFromDb,
  listProjectsFromDb,
  listStyleTemplatesFromDb,
  measureLocalWorkspaceUsage,
  saveMediaAssetToDb,
  saveProjectToDb,
  saveStyleTemplateToDb,
  setActiveProjectId,
  setDefaultStyleTemplateInDb,
  type WorkspaceStorageUsage,
} from './services/storageDb';
import {
  buildAudioDspChain,
  computeEffectiveClipAudioGain,
  type DspChainNodes,
} from './services/audioDsp';
import type {
  AnnotationKind,
  AspectRatio,
  ClipAdjustments,
  ClipAnnotation,
  DocCardConfig,
  DocChartConfig,
  DocMapConfig,
  DocNewspaperConfig,
  DocSplitCompareConfig,
  DocTimelineBarConfig,
  EffectPresetId,
  FilterPresetId,
  KenBurnsPreset,
  MarkerColor,
  MediaAsset,
  ProjectDocument,
  ProjectExportSettings,
  StickerConfig,
  StockVideoHit,
  StyleTemplate,
  TextStyle,
  TimelineClip,
  TimelineMarker,
  TrackType,
  TransitionType,
} from './types/editor';
import {
  buildSrtImportBatch,
  buildSubtitleCuesFromScript,
  cuesToSingleSubtitleClip,
  DEFAULT_SRT_IMPORT_OPTIONS,
  exportClipsToSrt,
  type SrtImportOptions,
} from './utils/subtitles';
import { analyzeAudioSamples, syncClipsToAudioBeats } from './utils/audioSync';
import { type MediaElementCache, renderProjectFrame } from './utils/compositor';
import {
  applyJCutLCut,
  computeLoudnessMatchVolume,
  measureSamplesRmsDb,
  upsertAnnotationKeyframe,
} from './utils/docFeatures';
import { computeMediaSyncDecision } from './utils/playbackSync';
import {
  analyzeSilenceCutSummary,
  detectActiveSpeechSegmentsFromPcm,
  detectActiveSpeechSegmentsFromWaveform,
  rippleRemoveSilenceAcrossAllTracks,
  shiftTimeAcrossRemovedIntervals,
  type SilenceCutSummary,
  type SilenceRemovalOptions,
} from './utils/silenceRemoval';
import {
  applyStyleTemplateToProject,
  createProjectFromStyleTemplate,
  extractStyleTemplateFromProject,
} from './utils/styleTemplates';
import { evaluateClipSpeedAtTime } from './utils/speedRamp';
import { captureProjectFrameThumbnail } from './utils/projectHome';
import {
  clearShowcaseDismissed,
  createShowcaseSeedBundle,
  hasShowcaseBeenDismissed,
  markShowcaseDismissed,
  mergeShowcaseIntoProjects,
  SHOWCASE_PROJECT_ID,
} from './utils/showcaseProject';
import { getCanvasDimensions } from './utils/timecode';
import {
  addTimelineTrack,
  cloneClipForClipboard,
  collectSnapTargets,
  compactMainTrackClips,
  createDefaultAdjustments,
  createDefaultAudioDsp,
  createDefaultCustomTransition,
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
import { loadUiLocale, saveUiLocale, type UiLocale } from './utils/uiLocale';

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

const LAYOUT_STORAGE_KEY = 'touchcut.layout.v3';

interface StudioLayoutPrefs {
  leftDrawerWidth: number;
  inspectorWidth: number;
  timelineHeight: number;
  leftCollapsed: boolean;
  inspectorCollapsed: boolean;
}

function clampLayoutPrefs(prefs: Partial<StudioLayoutPrefs>, viewportH: number): StudioLayoutPrefs {
  const maxTimeline = Math.max(240, Math.round(viewportH * 0.56));
  return {
    leftDrawerWidth: Math.max(210, Math.min(360, prefs.leftDrawerWidth ?? 284)),
    inspectorWidth: Math.max(230, Math.min(340, prefs.inspectorWidth ?? 284)),
    timelineHeight: Math.max(200, Math.min(maxTimeline, prefs.timelineHeight ?? 224)),
    leftCollapsed: Boolean(prefs.leftCollapsed ?? false),
    inspectorCollapsed: Boolean(prefs.inspectorCollapsed ?? false),
  };
}

function loadLayoutPrefs(): StudioLayoutPrefs {
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
  try {
    const raw = window.localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (raw) {
      return clampLayoutPrefs(JSON.parse(raw) as Partial<StudioLayoutPrefs>, vh);
    }
  } catch {
    // ignore invalid stored prefs
  }
  return clampLayoutPrefs({}, vh);
}

function createEmptyProject(name: string): ProjectDocument {
  const now = Date.now();
  return {
    id: makeId('proj'),
    name,
    aspectRatio: '9:16',
    fps: 30,
    backgroundColor: '#0F0F11',
    canvasBlur: 0,
    canvasResolution: '1080p',
    tracks: createDefaultTracks(),
    clips: [],
    beatMarkers: [],
    markers: [],
    projectNotes: '',
    createdAt: now,
    updatedAt: now,
  };
}

export default function App() {
  const [activeView, setActiveView] = useState<'home' | 'editor'>('home');
  const [projects, setProjects] = useState<ProjectDocument[]>([]);
  const [activeProject, setActiveProject] = useState<ProjectDocument>(() =>
    createEmptyProject('Untitled Cut')
  );
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const persistedProjectIdsRef = useRef<Set<string>>(new Set());
  const [storageUsage, setStorageUsage] = useState<WorkspaceStorageUsage>({
    projectsCount: 0,
    projectsBytes: 0,
    mediaCount: 0,
    mediaBytes: 0,
    totalBytes: 0,
  });
  const refreshStorageUsage = useCallback(() => {
    measureLocalWorkspaceUsage()
      .then((usage) => setStorageUsage(usage))
      .catch(() => {});
  }, []);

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

  const [layoutPrefs, setLayoutPrefs] = useState<StudioLayoutPrefs>(loadLayoutPrefs);
  const [uiLocale, setUiLocale] = useState<UiLocale>(loadUiLocale);
  const handleChangeUiLocale = useCallback((next: UiLocale) => {
    setUiLocale(next);
    saveUiLocale(next);
  }, []);

  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );
  const [viewportHeight, setViewportHeight] = useState(() =>
    typeof window !== 'undefined' ? window.innerHeight : 900
  );
  const isMobileViewport = viewportWidth < 700;
  const isTabletViewport = viewportWidth >= 700 && viewportWidth < 1100;
  const effectiveLeftDrawerWidth = isTabletViewport
    ? Math.min(320, Math.max(260, Math.round(viewportWidth * 0.36)))
    : layoutPrefs.leftDrawerWidth;
  const effectiveInspectorWidth = isTabletViewport
    ? Math.min(320, Math.max(270, Math.round(viewportWidth * 0.36)))
    : layoutPrefs.inspectorWidth;
  const effectiveTimelineHeight =
    viewportHeight <= 680
      ? Math.min(layoutPrefs.timelineHeight, Math.max(196, Math.round(viewportHeight * 0.32)))
      : layoutPrefs.timelineHeight;
  const hiddenImportInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layoutPrefs));
    } catch {
      // ignore storage errors
    }
  }, [layoutPrefs]);

  useEffect(() => {
    if (isTabletViewport && !layoutPrefs.leftCollapsed && !layoutPrefs.inspectorCollapsed) {
      setLayoutPrefs((p) => ({ ...p, inspectorCollapsed: true }));
    }
  }, [isTabletViewport, layoutPrefs.leftCollapsed, layoutPrefs.inspectorCollapsed]);

  useEffect(() => {
    const onResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setViewportWidth(w);
      setViewportHeight(h);
      if (w >= 700) {
        setMobileSheet(null);
      }
      setLayoutPrefs((prev) => clampLayoutPrefs(prev, h));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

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
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [isRecordingVo, setIsRecordingVo] = useState(false);
  const [voElapsedSec, setVoElapsedSec] = useState(0);
  const [voLevel, setVoLevel] = useState(0);
  const [playWhileRecording, setPlayWhileRecording] = useState(true);
  const [autoDuckOnVo, setAutoDuckOnVo] = useState(true);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [projectsModalTab, setProjectsModalTab] = useState<'projects' | 'templates'>('projects');
  const [styleTemplates, setStyleTemplates] = useState<StyleTemplate[]>([]);
  const styleTemplatesRef = useRef<StyleTemplate[]>([]);
  styleTemplatesRef.current = styleTemplates;
  const cachedPcmRef = useRef<Map<string, { samples: Float32Array; sampleRate: number }>>(new Map());
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [mobileSheet, setMobileSheet] = useState<MobileSheetMode>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [mediaFrameTick, setMediaFrameTick] = useState(0);
  const [hoverTransition, setHoverTransition] = useState<{
    transitionIn: TransitionType;
    duration: number;
  } | null>(null);
  const [hoverFilter, setHoverFilter] = useState<FilterPresetId | null>(null);
  const [hoverEffect, setHoverEffect] = useState<EffectPresetId | null>(null);
  const [hoverAnimElapsed, setHoverAnimElapsed] = useState(0);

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
  const activeProjectRef = useRef(activeProject);
  activeProjectRef.current = activeProject;
  const gestureSnapshotRef = useRef<ProjectDocument | null>(null);
  const lastVideoSeekMsRef = useRef<Map<string, number>>(new Map());
  const scrubSettleTimerRef = useRef<number>(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const voChunksRef = useRef<Blob[]>([]);
  const voStreamRef = useRef<MediaStream | null>(null);
  const voAudioCtxRef = useRef<AudioContext | null>(null);
  const voRafRef = useRef<number>(0);
  const voTimerRef = useRef<number>(0);
  const voStartTimelineTimeRef = useRef<number>(0);
  const voStartWallMsRef = useRef<number>(0);
  const autoDuckOnVoRef = useRef(autoDuckOnVo);
  autoDuckOnVoRef.current = autoDuckOnVo;

  useEffect(() => {
    setSelectedAnnotationId(null);
  }, [selectedClipId]);

  useEffect(() => {
    return () => {
      if (voRafRef.current) cancelAnimationFrame(voRafRef.current);
      if (voTimerRef.current) window.clearInterval(voTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      voStreamRef.current?.getTracks().forEach((t) => t.stop());
      voAudioCtxRef.current?.close().catch(() => {});
    };
  }, []);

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
    const hasMainEl =
      asset.mediaType === 'video'
        ? elementCacheRef.current.videos.has(asset.id) && audioElMapRef.current.has(asset.id)
        : asset.mediaType === 'image'
          ? elementCacheRef.current.images.has(asset.id)
          : audioElMapRef.current.has(asset.id);
    if (hasMainEl) return;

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
    if (!url || url.startsWith('procedural:')) return;

    const bumpFrame = () => setMediaFrameTick((n) => (n + 1) % 1_000_000);

    if (asset.mediaType === 'video') {
      if (!elementCacheRef.current.videos.has(asset.id)) {
        const vid = document.createElement('video');
        vid.preload = 'auto';
        vid.muted = true;
        vid.playsInline = true;
        vid.crossOrigin = 'anonymous';
        vid.addEventListener('loadeddata', bumpFrame);
        vid.addEventListener('canplay', bumpFrame);
        vid.addEventListener('seeked', bumpFrame);
        vid.src = url;
        vid.load();
        elementCacheRef.current.videos.set(asset.id, vid);
      }
      if (!audioElMapRef.current.has(asset.id)) {
        const aud = document.createElement('audio');
        aud.crossOrigin = 'anonymous';
        aud.src = url;
        aud.preload = 'auto';
        audioElMapRef.current.set(asset.id, aud);
      }
    } else if (asset.mediaType === 'image') {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = bumpFrame;
      img.src = url;
      elementCacheRef.current.images.set(asset.id, img);
    } else if (asset.mediaType === 'audio') {
      const aud = document.createElement('audio');
      aud.crossOrigin = 'anonymous';
      aud.src = url;
      aud.preload = 'auto';
      audioElMapRef.current.set(asset.id, aud);
    }
  }, []);

  const createProjectWithDefaults = useCallback((name: string): ProjectDocument => {
    const defTpl = styleTemplatesRef.current.find((t) => t.isDefault);
    return defTpl
      ? createProjectFromStyleTemplate(name, defTpl, makeId('proj'))
      : createEmptyProject(name);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [loadedProjects, loadedMedia, dbTemplates] = await Promise.all([
          listProjectsFromDb(),
          listMediaAssetsFromDb(),
          listStyleTemplatesFromDb(),
        ]);
        let dbProjects = loadedProjects;
        let dbMedia = loadedMedia;

        const hasShowcaseInDb = dbProjects.some((p) => p.id === SHOWCASE_PROJECT_ID);
        if (!hasShowcaseInDb && !hasShowcaseBeenDismissed()) {
          const seed = createShowcaseSeedBundle();
          const existingMediaIds = new Set(dbMedia.map((m) => m.id));
          const blobMap = new Map(seed.blobs.map((b) => [b.assetId, b.blob]));

          for (const asset of seed.mediaAssets) {
            if (!existingMediaIds.has(asset.id)) {
              await saveMediaAssetToDb(asset, blobMap.get(asset.id)).catch(() => {});
              dbMedia = [asset, ...dbMedia];
            }
          }
          await saveProjectToDb(seed.project).catch(() => {});
          dbProjects = mergeShowcaseIntoProjects(dbProjects, seed.project);
        }

        styleTemplatesRef.current = dbTemplates;
        if (!cancelled) {
          setStyleTemplates(dbTemplates);
        }

        if (cancelled) return;
        if (dbProjects.length === 0) {
          persistedProjectIdsRef.current = new Set();
          clearActiveProjectId();
          setProjects([]);
        } else {
          persistedProjectIdsRef.current = new Set(dbProjects.map((p) => p.id));
          const storedActiveId = getActiveProjectId();
          const nonShowcaseFallback =
            loadedProjects.find((p) => p.id === storedActiveId) ||
            loadedProjects[0] ||
            dbProjects[0];
          const chosen =
            dbProjects.find((p) => p.id === storedActiveId) || nonShowcaseFallback;

          setProjects(dbProjects);
          setActiveProject(chosen);
          setActiveProjectId(chosen.id);
        }
        setMediaAssets(dbMedia);
        refreshStorageUsage();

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
  }, [hydrateMediaElement, refreshStorageUsage]);

  useEffect(() => {
    if (!hydrated || gestureSnapshotRef.current) return;
    const isPersisted = persistedProjectIdsRef.current.has(activeProject.id);
    const hasMeaningfulEdits =
      activeView === 'editor' &&
      (activeProject.clips.length > 0 || activeProject.name !== 'Untitled Cut');
    if (!isPersisted && !hasMeaningfulEdits) return;

    const timer = setTimeout(() => {
      persistedProjectIdsRef.current.add(activeProject.id);
      setActiveProjectId(activeProject.id);
      saveProjectToDb(activeProject).catch(() => {});
      setProjects((prev) => {
        const exists = prev.some((p) => p.id === activeProject.id);
        const next = exists
          ? prev.map((p) => (p.id === activeProject.id ? activeProject : p))
          : [activeProject, ...prev];
        return [...next].sort((a, b) => b.updatedAt - a.updatedAt);
      });
    }, 180);
    return () => clearTimeout(timer);
  }, [activeProject, activeView, hydrated]);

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

  const handleBeginClipGesture = useCallback(() => {
    gestureSnapshotRef.current = activeProjectRef.current;
  }, []);

  const handleCommitClipGesture = useCallback(() => {
    const startSnap = gestureSnapshotRef.current;
    gestureSnapshotRef.current = null;
    if (!startSnap) return;
    const current = activeProjectRef.current;
    if (startSnap.clips !== current.clips) {
      setPast((h) => [...h.slice(-29), startSnap]);
      setFuture([]);
      setActiveProject((prev) => ({ ...prev, updatedAt: Date.now() }));
    }
  }, []);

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
      const anySolo = activeProject.tracks.some((t) => Boolean(t.solo));
      const mutedTrackIds = new Set(
        activeProject.tracks.filter((t) => t.muted || (anySolo && !t.solo)).map((t) => t.id)
      );

      for (const clip of activeProject.clips) {
        if (!clip.mediaId) continue;
        const speed = Math.max(
          0.25,
          Math.min(4, evaluateClipSpeedAtTime(clip, Math.max(0, time - clip.startTime)))
        );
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
            const nowMs = performance.now();
            const lastSeekMs = lastVideoSeekMsRef.current.get(clip.mediaId) ?? 0;
            // While scrubbing paused, pace seeks to ~25fps and avoid starving an active seek
            if (playing || (!vid.seeking && nowMs - lastSeekMs >= 40)) {
              lastVideoSeekMsRef.current.set(clip.mediaId, nowMs);
              try {
                vid.currentTime = decision.targetSourceTime;
              } catch {
                // ignore seek before ready
              }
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
            const targetGain = aud.muted ? 0 : effGain;
            if (liveAudioCtxRef.current) {
              dspEntry.dsp.output.gain.setTargetAtTime(
                targetGain,
                liveAudioCtxRef.current.currentTime,
                0.03
              );
            } else {
              dspEntry.dsp.output.gain.value = targetGain;
            }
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
      syncMediaPlayback(playheadTime, false);
      if (scrubSettleTimerRef.current) {
        window.clearTimeout(scrubSettleTimerRef.current);
      }
      scrubSettleTimerRef.current = window.setTimeout(() => {
        syncMediaPlayback(playheadRef.current, false);
      }, 65);
      return () => {
        if (scrubSettleTimerRef.current) {
          window.clearTimeout(scrubSettleTimerRef.current);
        }
      };
    }
  }, [isPlaying, playheadTime, syncMediaPlayback]);

  useEffect(() => {
    if (!isPlaying) {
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
    (asset: MediaAsset, targetType: TrackType, startTimeOverride?: number) => {
      const clipId = makeId('clip');
      let addedTrackLabel = 'Main Video';
      let jumpToTime: number | null = null;

      commitProjectChange((p) => {
        const track = p.tracks.find((t) => t.type === targetType) || p.tracks[0];
        if (!track) return p;
        addedTrackLabel = track.label;

        const startTime =
          startTimeOverride !== undefined
            ? Math.max(0, Number(startTimeOverride.toFixed(3)))
            : targetType === 'main'
              ? getTrackAppendTime(p.clips, track.id)
              : Math.max(0, playheadRef.current);

        const isVoice = asset.source === 'voiceover';
        const duckEnabled = p.defaultDucking?.enabled ?? true;
        const duckAmount = p.defaultDucking?.amount ?? 0.55;

        const newClip: TimelineClip = {
          id: clipId,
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
          ...(targetType === 'audio'
            ? {
                audioRole: isVoice ? ('voiceover' as const) : ('music' as const),
                audioDsp: {
                  ...createDefaultAudioDsp(),
                  ducking: isVoice ? false : duckEnabled,
                  duckingAmount: duckAmount,
                },
              }
            : {}),
        };

        if (targetType === 'main' || targetType === 'overlay') {
          jumpToTime = Number((startTime + 0.05).toFixed(3));
        }

        return {
          ...p,
          clips: [...p.clips, newClip],
          beatMarkers:
            targetType === 'audio' && asset.beats
              ? asset.beats.map((b) => Number((b + startTime).toFixed(3)))
              : p.beatMarkers,
        };
      });

      setSelectedClipId(clipId);
      if (jumpToTime !== null) {
        setPlayheadTime(jumpToTime);
        setMediaFrameTick((n) => (n + 1) % 1_000_000);
      }
      setMobileSheet(null);
      showToast(`Added "${asset.name}" to ${addedTrackLabel}`);
    },
    [commitProjectChange, setSelectedClipId, showToast]
  );

  const handleAddStockHit = useCallback(
    async (hit: StockVideoHit, targetTrack: 'main' | 'overlay', startTimeOverride?: number) => {
      try {
        const assetId = `media-${hit.id}`;
        let asset = mediaMap.get(assetId);
        if (!asset) {
          asset = await cachePixabayVideoAsset(hit);
          setMediaAssets((prev) => [asset!, ...prev.filter((a) => a.id !== asset!.id)]);
          await hydrateMediaElement(asset);
        }
        handleAddAssetToTimeline(asset, targetTrack, startTimeOverride);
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
        audioRole: 'music',
        audioDsp: {
          ...createDefaultAudioDsp(),
          ducking: activeProject.defaultDucking?.enabled ?? true,
          duckingAmount: activeProject.defaultDucking?.amount ?? 0.55,
        },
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
    (stylePatch: Partial<TextStyle>, label: string, startTimeOverride?: number) => {
      const textTrack = activeProject.tracks.find((t) => t.type === 'text');
      if (!textTrack) return;

      const baseTransform = createDefaultTransform();
      const capDefaults = stylePatch.isSubtitle ? activeProject.defaultCaptionStyle : undefined;
      if (stylePatch.isSubtitle) {
        baseTransform.y = capDefaults?.positionY ?? 0.34;
      }

      const clip: TimelineClip = {
        id: makeId('txt'),
        trackId: textTrack.id,
        trackType: 'text',
        name: stylePatch.text || label,
        startTime: Math.max(0, Number((startTimeOverride ?? playheadRef.current).toFixed(3))),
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
          fontFamily: stylePatch.fontFamily || capDefaults?.fontFamily || 'Plus Jakarta Sans',
          fontSize: stylePatch.fontSize || capDefaults?.fontSize || 56,
          color: stylePatch.color || capDefaults?.color || '#FFFFFF',
          backgroundColor: stylePatch.backgroundColor || capDefaults?.backgroundColor || 'transparent',
          strokeColor: stylePatch.strokeColor || capDefaults?.strokeColor || '#000000',
          strokeWidth: stylePatch.strokeWidth ?? capDefaults?.strokeWidth ?? 3,
          shadowEnabled: stylePatch.shadowEnabled ?? capDefaults?.shadowEnabled ?? false,
          shadowColor: stylePatch.shadowColor || capDefaults?.shadowColor || 'rgba(0,0,0,0.85)',
          shadowBlur: stylePatch.shadowBlur ?? capDefaults?.shadowBlur ?? 10,
          shadowOffsetX: stylePatch.shadowOffsetX ?? capDefaults?.shadowOffsetX ?? 2,
          shadowOffsetY: stylePatch.shadowOffsetY ?? capDefaults?.shadowOffsetY ?? 4,
          gradientEnabled: stylePatch.gradientEnabled ?? capDefaults?.gradientEnabled ?? false,
          gradientStart: stylePatch.gradientStart || capDefaults?.gradientStart || '#00E5D1',
          gradientEnd: stylePatch.gradientEnd || capDefaults?.gradientEnd || '#FF3B7F',
          gradientAngle: stylePatch.gradientAngle ?? capDefaults?.gradientAngle ?? 90,
          wordHighlightEnabled: stylePatch.wordHighlightEnabled ?? capDefaults?.wordHighlightEnabled,
          wordHighlightColor: stylePatch.wordHighlightColor || capDefaults?.wordHighlightColor,
          wordActiveTextColor: stylePatch.wordActiveTextColor || capDefaults?.wordActiveTextColor,
          isSubtitle: stylePatch.isSubtitle ?? false,
          align: stylePatch.align || capDefaults?.align || 'center',
          animation: stylePatch.animation || capDefaults?.animation || 'pop',
        },
      };

      commitProjectChange((p) => ({ ...p, clips: [...p.clips, clip] }));
      setSelectedClipId(clip.id);
      setMobileSheet(null);
      showToast(`Added "${label}" overlay`);
    },
    [activeProject.tracks, activeProject.defaultCaptionStyle, commitProjectChange, setSelectedClipId, showToast]
  );

  const handleAddSticker = useCallback(
    (sticker: StickerConfig, startTimeOverride?: number) => {
      let overlayTrack = activeProject.tracks.find((t) => t.type === 'overlay');
      let nextTracks = activeProject.tracks;
      if (!overlayTrack) {
        const added = addTimelineTrack(activeProject.tracks, 'overlay', () => makeId('trk'));
        nextTracks = added.tracks;
        overlayTrack = added.createdTrack;
      }

      const clip: TimelineClip = {
        id: makeId('stk'),
        trackId: overlayTrack.id,
        trackType: 'overlay',
        name: sticker.label || `Sticker · ${sticker.kind}`,
        startTime: Math.max(0, Number((startTimeOverride ?? playheadRef.current).toFixed(3))),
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
        transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
        sticker: structuredClone(sticker),
      };

      commitProjectChange((p) => ({
        ...p,
        tracks: nextTracks,
        clips: [...p.clips, clip],
      }));
      setSelectedClipId(clip.id);
      setMobileSheet(null);
      showToast(`Added "${clip.name}" sticker`);
    },
    [activeProject.tracks, commitProjectChange, setSelectedClipId, showToast]
  );

  const handleImportSubtitles = useCallback(
    (rawText: string, options: SrtImportOptions = DEFAULT_SRT_IMPORT_OPTIONS) => {
      const batch = buildSrtImportBatch(
        activeProject,
        rawText,
        {
          ...options,
          baseStyle: activeProject.defaultCaptionStyle,
          positionY: activeProject.defaultCaptionStyle?.positionY,
        },
        makeId
      );
      if (batch.cueCount === 0) {
        showToast('No valid .srt cues found inside the timeline bounds');
        return;
      }
      commitProjectChange(() => batch.nextProject);
      if (batch.createdSubClipId) {
        setSelectedClipId(batch.createdSubClipId);
      }
      setMobileSheet(null);
      const parts: string[] = [`${batch.cueCount} cues`];
      if (batch.createdSubClipId) parts.push('captions');
      if (batch.addedMarkersCount > 0) parts.push(`${batch.addedMarkersCount} markers`);
      if (batch.splitClipsCount > 0) parts.push(`${batch.splitClipsCount} main video splits`);
      if (batch.skippedCount > 0) parts.push(`${batch.skippedCount} skipped`);
      showToast(`SRT batch imported (${parts.join(' · ')}) — Ctrl+Z undoes all`);
    },
    [activeProject, commitProjectChange, setSelectedClipId, showToast]
  );

  const handleGenerateSubtitles = useCallback(
    (scriptText: string, secPerCue: number, wordHighlight = false) => {
      const cues = buildSubtitleCuesFromScript(scriptText, playheadRef.current, secPerCue);
      if (cues.length === 0) {
        showToast('Enter at least one caption line first');
        return;
      }
      const textTrack = activeProject.tracks.find((t) => t.type === 'text');
      if (!textTrack) return;
      const unifiedClip = cuesToSingleSubtitleClip(cues, textTrack.id, makeId('sub'), {
        wordHighlight,
        highlightColor: activeProject.defaultCaptionStyle?.wordHighlightColor || '#00E5D1',
      });
      if (!unifiedClip) return;
      if (activeProject.defaultCaptionStyle && unifiedClip.textStyle) {
        unifiedClip.textStyle = {
          ...unifiedClip.textStyle,
          ...activeProject.defaultCaptionStyle,
          text: unifiedClip.textStyle.text,
          words: unifiedClip.textStyle.words,
          subtitleCues: unifiedClip.textStyle.subtitleCues,
          wordHighlightEnabled: wordHighlight || activeProject.defaultCaptionStyle.wordHighlightEnabled,
          isSubtitle: true,
        };
        if (activeProject.defaultCaptionStyle.positionY !== undefined) {
          unifiedClip.transform = {
            ...unifiedClip.transform,
            y: activeProject.defaultCaptionStyle.positionY,
          };
        }
      }
      commitProjectChange((p) => ({
        ...p,
        clips: [
          ...p.clips.filter((c) => !(c.trackType === 'text' && c.textStyle?.isSubtitle)),
          unifiedClip,
        ],
      }));
      setSelectedClipId(unifiedClip.id);
      setMobileSheet(null);
      showToast(`Created 1 subtitle clip with ${cues.length} timed cues`);
    },
    [activeProject.tracks, activeProject.defaultCaptionStyle, commitProjectChange, setSelectedClipId, showToast]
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

  const handleUpdateAdjustments = useCallback(
    (patch: Partial<ClipAdjustments>, label?: string) => {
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
        showToast('Add a video clip first to adjust color');
        return;
      }

      commitProjectChange((p) => ({
        ...p,
        clips: p.clips.map((c) =>
          c.id === target.id ? { ...c, adjustments: { ...c.adjustments, ...patch } } : c
        ),
      }));
      setSelectedClipId(target.id);
      if (label) showToast(`Applied ${label} to "${target.name}"`);
    },
    [selectedClip, activeProject.clips, commitProjectChange, setSelectedClipId, showToast]
  );

  const handleResetAdjustments = useCallback(() => {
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

    if (!target) return;
    commitProjectChange((p) => ({
      ...p,
      clips: p.clips.map((c) =>
        c.id === target.id ? { ...c, filter: 'none', adjustments: createDefaultAdjustments() } : c
      ),
    }));
    showToast(`Reset color adjustments on "${target.name}"`);
  }, [selectedClip, activeProject.clips, commitProjectChange, showToast]);

  const handleAddEffect = useCallback(
    (effectId: EffectPresetId, label: string, startTimeOverride?: number) => {
      const fxTrack = activeProject.tracks.find((t) => t.type === 'effect');
      if (!fxTrack) return;

      const clip: TimelineClip = {
        id: makeId('fx'),
        trackId: fxTrack.id,
        trackType: 'effect',
        name: label,
        startTime: Math.max(0, Number((startTimeOverride ?? playheadRef.current).toFixed(3))),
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
    [activeProject.tracks, commitProjectChange, setSelectedClipId, showToast]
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
        'fade-gold',
        'slide-left',
        'slide-right',
        'slide-up',
        'wipe-right',
        'iris-in',
        'zoom-in',
        'zoom-out',
        'spin-zoom',
        'blur',
        'glitch',
        'shake',
        'flash',
      ];
      const labels: Record<TransitionType, string> = {
        none: 'None',
        fade: 'Fade',
        'cross-dissolve': 'Cross Dissolve',
        'fade-gold': 'Warm Gold',
        'slide-left': 'Slide Left',
        'slide-right': 'Slide Right',
        'slide-up': 'Slide Up',
        'wipe-right': 'Wipe Right',
        'iris-in': 'Iris Reveal',
        'zoom-in': 'Zoom In',
        'zoom-out': 'Zoom Out',
        'spin-zoom': 'Spin Zoom',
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

  const handleUpdateClipTransition = useCallback(
    (clipId: string, transition: TransitionType, duration: number, applyAll = false) => {
      if (applyAll) {
        const mainClips = activeProject.clips
          .filter((c) => c.trackType === 'main')
          .sort((a, b) => a.startTime - b.startTime);
        const targets = mainClips.length > 1 ? mainClips.slice(1) : mainClips;
        const ids = new Set(targets.map((c) => c.id));
        commitProjectChange((p) => ({
          ...p,
          clips: p.clips.map((c) =>
            ids.has(c.id)
              ? {
                  ...c,
                  transitionIn: transition,
                  transitionDuration: duration,
                  customTransition:
                    transition === 'custom' && !c.customTransition
                      ? createDefaultCustomTransition()
                      : c.customTransition,
                }
              : c
          ),
        }));
        showToast(
          transition === 'none'
            ? 'Removed transitions from cuts'
            : `Applied ${transition} (${duration.toFixed(1)}s) to ${targets.length} cut(s)`
        );
        return;
      }

      commitProjectChange((p) => ({
        ...p,
        clips: p.clips.map((c) =>
          c.id === clipId
            ? {
                ...c,
                transitionIn: transition,
                transitionDuration: duration,
                customTransition:
                  transition === 'custom' && !c.customTransition
                    ? createDefaultCustomTransition()
                    : c.customTransition,
              }
            : c
        ),
      }));
      setSelectedClipId(clipId);
    },
    [activeProject.clips, commitProjectChange, setSelectedClipId, showToast]
  );

  const handleApplyTransition = useCallback(
    (transitionId: TransitionType, duration: number, applyAll = false) => {
      const mainClips = activeProject.clips
        .filter((c) => c.trackType === 'main')
        .sort((a, b) => a.startTime - b.startTime);

      if (applyAll) {
        const targets = mainClips.length > 1 ? mainClips.slice(1) : mainClips;
        if (targets.length === 0) {
          showToast('Add video clips first to apply transitions');
          return;
        }
        const ids = new Set(targets.map((c) => c.id));
        commitProjectChange((p) => ({
          ...p,
          clips: p.clips.map((c) =>
            ids.has(c.id)
              ? {
                  ...c,
                  transitionIn: transitionId,
                  transitionDuration: duration,
                  customTransition:
                    transitionId === 'custom' && !c.customTransition
                      ? createDefaultCustomTransition()
                      : c.customTransition,
                }
              : c
          ),
        }));
        showToast(`Applied ${transitionId} transition to ${targets.length} cut(s)`);
        return;
      }

      const target =
        (selectedClip && (selectedClip.trackType === 'main' || selectedClip.trackType === 'overlay')
          ? selectedClip
          : null) ||
        mainClips.find(
          (c) => playheadRef.current >= c.startTime && playheadRef.current < c.startTime + c.duration
        ) ||
        mainClips[0];

      if (!target) {
        showToast('Add a video clip first to apply a transition');
        return;
      }

      commitProjectChange((p) => ({
        ...p,
        clips: p.clips.map((c) =>
          c.id === target.id
            ? {
                ...c,
                transitionIn: transitionId,
                transitionDuration: duration,
                customTransition:
                  transitionId === 'custom' && !c.customTransition
                    ? createDefaultCustomTransition()
                    : c.customTransition,
              }
            : c
        ),
      }));
      setSelectedClipId(target.id);
      showToast(`Applied "${transitionId}" transition to "${target.name}"`);
    },
    [activeProject.clips, selectedClip, commitProjectChange, setSelectedClipId, showToast]
  );

  const handleCreateNewProject = useCallback(async () => {
    const name = `Project ${projects.length + 1}`;
    const fresh = createProjectWithDefaults(name);
    persistedProjectIdsRef.current.add(fresh.id);
    activeProjectRef.current = fresh;
    await saveProjectToDb(fresh);
    setProjects((prev) => [fresh, ...prev]);
    setIsPlaying(false);
    setPlayheadTime(0);
    setSelectedClipId(null);
    setPast([]);
    setFuture([]);
    setActiveProject(fresh);
    setActiveProjectId(fresh.id);
    setActiveView('editor');
    refreshStorageUsage();
    showToast(`Created "${name}"`);
  }, [projects.length, createProjectWithDefaults, setSelectedClipId, refreshStorageUsage, showToast]);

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

  const resolveTargetVisualClip = useCallback((): TimelineClip | null => {
    if (selectedClip && (selectedClip.trackType === 'main' || selectedClip.trackType === 'overlay')) {
      return selectedClip;
    }
    const t = playheadRef.current;
    return (
      activeProject.clips.find(
        (c) =>
          (c.trackType === 'main' || c.trackType === 'overlay') &&
          !c.docMap &&
          !c.docTimelineBar &&
          !c.docChart &&
          !c.docNewspaper &&
          !c.docSplitCompare &&
          t >= c.startTime &&
          t < c.startTime + c.duration
      ) ||
      activeProject.clips.find((c) => c.trackType === 'main') ||
      null
    );
  }, [selectedClip, activeProject.clips]);

  // Clear hover previews if playback begins or tab changes away
  useEffect(() => {
    if (isPlaying) {
      setHoverTransition(null);
      setHoverFilter(null);
      setHoverEffect(null);
    }
  }, [isPlaying]);

  useEffect(() => {
    setHoverTransition(null);
    setHoverFilter(null);
    setHoverEffect(null);
  }, [sidebarTab]);

  // Lightweight rAF clock while hovering a Transition or Effect card
  useEffect(() => {
    if (isPlaying || (!hoverTransition && !hoverEffect)) {
      setHoverAnimElapsed(0);
      return;
    }
    let rafId = 0;
    const startMs = performance.now();
    const tick = (now: number) => {
      setHoverAnimElapsed((now - startMs) / 1000);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, hoverTransition, hoverEffect]);

  const handlePreviewTransition = useCallback(
    (transitionId: TransitionType | null, duration = 0.5) => {
      if (!transitionId) {
        setHoverTransition(null);
        return;
      }
      setHoverTransition({ transitionIn: transitionId, duration });
    },
    []
  );

  const stagePreview = useMemo<{
    project: ProjectDocument;
    renderTimeOverride: number | null;
    badge: string | null;
  }>(() => {
    if (isPlaying) {
      return { project: activeProject, renderTimeOverride: null, badge: null };
    }

    const target = resolveTargetVisualClip();

    if (hoverTransition && target) {
      const trDur = Math.max(0.2, Math.min(target.duration, hoverTransition.duration || 0.5));
      const cycle = trDur + 0.55;
      const localT = Math.min(Math.max(0.01, target.duration - 0.01), hoverAnimElapsed % cycle);
      const patchedClips = activeProject.clips.map((c) =>
        c.id === target.id
          ? {
              ...c,
              transitionIn: hoverTransition.transitionIn,
              transitionDuration: trDur,
              customTransition:
                hoverTransition.transitionIn === 'custom' && !c.customTransition
                  ? createDefaultCustomTransition()
                  : c.customTransition,
            }
          : c
      );
      const labels: Record<TransitionType, string> = {
        none: 'None (Hard Cut)',
        fade: 'Fade',
        'cross-dissolve': 'Dissolve',
        'fade-gold': 'Warm Gold',
        'slide-left': 'Slide Left',
        'slide-right': 'Slide Right',
        'slide-up': 'Slide Up',
        'wipe-right': 'Wipe Right',
        'iris-in': 'Iris Reveal',
        'zoom-in': 'Zoom In',
        'zoom-out': 'Zoom Out',
        'spin-zoom': 'Spin Zoom',
        blur: 'Mix Blur',
        glitch: 'Glitch',
        shake: 'Whip Shake',
        flash: 'White Flash',
        custom: 'Custom',
      };
      return {
        project: { ...activeProject, clips: patchedClips },
        renderTimeOverride: target.startTime + localT,
        badge: `Preview: ${labels[hoverTransition.transitionIn] || hoverTransition.transitionIn}`,
      };
    }

    if (hoverFilter && target) {
      const patchedClips = activeProject.clips.map((c) =>
        c.id === target.id ? { ...c, filter: hoverFilter } : c
      );
      return {
        project: { ...activeProject, clips: patchedClips },
        renderTimeOverride: null,
        badge: `Preview: ${hoverFilter === 'none' ? 'Original' : hoverFilter}`,
      };
    }

    if (hoverEffect) {
      const fxTrack = activeProject.tracks.find((t) => t.type === 'effect') || activeProject.tracks[0];
      if (fxTrack) {
        const virtualEffectClip: TimelineClip = {
          id: '__hover_fx_preview__',
          trackId: fxTrack.id,
          trackType: 'effect',
          name: hoverEffect,
          startTime: Math.max(0, playheadTime - 1),
          duration: 12,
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
          effectPreset: hoverEffect,
          effectIntensity: 1,
        };
        return {
          project: { ...activeProject, clips: [...activeProject.clips, virtualEffectClip] },
          renderTimeOverride: playheadTime + (hoverAnimElapsed % 2.4) * 0.05,
          badge: `Preview: ${hoverEffect}`,
        };
      }
    }

    return { project: activeProject, renderTimeOverride: null, badge: null };
  }, [
    isPlaying,
    activeProject,
    resolveTargetVisualClip,
    hoverTransition,
    hoverFilter,
    hoverEffect,
    hoverAnimElapsed,
    playheadTime,
  ]);

  const handleApplyKenBurns = useCallback(
    (preset: KenBurnsPreset) => {
      const target = resolveTargetVisualClip();
      if (!target) {
        showToast('Add a photo or video clip first to apply Ken Burns motion');
        return;
      }
      commitProjectChange((p) => ({
        ...p,
        clips: p.clips.map((c) =>
          c.id === target.id
            ? { ...c, kenBurns: preset, kenBurnsIntensity: c.kenBurnsIntensity ?? 1 }
            : c
        ),
      }));
      setSelectedClipId(target.id);
      showToast(
        preset === 'none' ? `Disabled Ken Burns on "${target.name}"` : `Applied Ken Burns (${preset})`
      );
    },
    [resolveTargetVisualClip, commitProjectChange, setSelectedClipId, showToast]
  );

  const handleAddDocCard = useCallback(
    (card: DocCardConfig, label: string) => {
      let textTrack = activeProject.tracks.find((t) => t.type === 'text');
      let extraTracks = activeProject.tracks;
      if (!textTrack) {
        const res = addTimelineTrack(activeProject.tracks, 'text', () => makeId('trk'));
        extraTracks = res.tracks;
        textTrack = res.createdTrack;
      }
      const clip: TimelineClip = {
        id: makeId('card'),
        trackId: textTrack.id,
        trackType: 'text',
        name: card.primaryText.slice(0, 24) || label,
        startTime: Number(playheadRef.current.toFixed(3)),
        duration: 4.5,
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
        docCard: structuredClone(card),
      };
      commitProjectChange((p) => ({
        ...p,
        tracks: extraTracks,
        clips: [...p.clips, clip],
      }));
      setSelectedClipId(clip.id);
      setMobileSheet(null);
      showToast(`Added "${label}" card`);
    },
    [activeProject.tracks, commitProjectChange, setSelectedClipId, showToast]
  );

  const handleAddAnnotation = useCallback(
    (kind: AnnotationKind) => {
      const target = resolveTargetVisualClip();
      if (!target) {
        showToast('Select or add a photo/video clip first');
        return;
      }
      const ann: ClipAnnotation = {
        id: makeId('ann'),
        kind,
        label: kind === 'highlight' ? 'Highlight' : kind === 'blur' ? 'Face Blur' : 'Pixelate',
        x: 0.5,
        y: 0.5,
        w: kind === 'highlight' ? 0.48 : 0.22,
        h: kind === 'highlight' ? 0.065 : 0.22,
        color: kind === 'highlight' ? '#FACC15' : undefined,
        intensity: kind === 'highlight' ? 0.44 : kind === 'blur' ? 16 : 18,
        animatedReveal: kind === 'highlight',
        revealDuration: 0.65,
      };
      commitProjectChange((p) => ({
        ...p,
        clips: p.clips.map((c) =>
          c.id === target.id ? { ...c, annotations: [...(c.annotations || []), ann] } : c
        ),
      }));
      setSelectedClipId(target.id);
      setSelectedAnnotationId(ann.id);
      setMobileSheet(null);
      showToast(`Added ${ann.label} to "${target.name}" — drag on player to position`);
    },
    [resolveTargetVisualClip, commitProjectChange, setSelectedClipId, showToast]
  );

  const handleUpdateAnnotationRect = useCallback(
    (clipId: string, annId: string, rect: { x: number; y: number; w: number; h: number }) => {
      setActiveProject((prev) => ({
        ...prev,
        clips: prev.clips.map((c) => {
          if (c.id !== clipId || !c.annotations) return c;
          const localT = Math.max(0, playheadRef.current - c.startTime);
          return {
            ...c,
            annotations: c.annotations.map((a) => {
              if (a.id !== annId) return a;
              if (a.keyframes && a.keyframes.length > 0) {
                return upsertAnnotationKeyframe(a, localT, rect);
              }
              return { ...a, ...rect };
            }),
          };
        }),
        updatedAt: Date.now(),
      }));
    },
    []
  );

  const handleAddDocMap = useCallback(
    (cfg: DocMapConfig, label: string) => {
      let overlayTrack = activeProject.tracks.find((t) => t.type === 'overlay');
      let nextTracks = activeProject.tracks;
      if (!overlayTrack) {
        const res = addTimelineTrack(activeProject.tracks, 'overlay', () => makeId('trk'));
        nextTracks = res.tracks;
        overlayTrack = res.createdTrack;
      }
      const clip: TimelineClip = {
        id: makeId('map'),
        trackId: overlayTrack.id,
        trackType: 'overlay',
        name: cfg.title || label,
        startTime: Number(playheadRef.current.toFixed(3)),
        duration: 6,
        trimStart: 0,
        sourceDuration: 0,
        speed: 1,
        volume: 1,
        muted: false,
        fadeIn: 0,
        fadeOut: 0,
        transitionIn: 'none',
        transitionDuration: 0.3,
        filter: 'none',
        adjustments: createDefaultAdjustments(),
        transform: createDefaultTransform(),
        docMap: structuredClone(cfg),
      };
      commitProjectChange((p) => ({
        ...p,
        tracks: nextTracks,
        clips: [...p.clips, clip],
      }));
      setSelectedClipId(clip.id);
      setMobileSheet(null);
      showToast(`Added "${label}" overlay`);
    },
    [activeProject.tracks, commitProjectChange, setSelectedClipId, showToast]
  );

  const handleAddDocTimelineBar = useCallback(
    (cfg: DocTimelineBarConfig, label: string) => {
      let overlayTrack = activeProject.tracks.find((t) => t.type === 'overlay');
      let nextTracks = activeProject.tracks;
      if (!overlayTrack) {
        const res = addTimelineTrack(activeProject.tracks, 'overlay', () => makeId('trk'));
        nextTracks = res.tracks;
        overlayTrack = res.createdTrack;
      }
      const clip: TimelineClip = {
        id: makeId('tbar'),
        trackId: overlayTrack.id,
        trackType: 'overlay',
        name: cfg.title || label,
        startTime: Number(playheadRef.current.toFixed(3)),
        duration: 6,
        trimStart: 0,
        sourceDuration: 0,
        speed: 1,
        volume: 1,
        muted: false,
        fadeIn: 0,
        fadeOut: 0,
        transitionIn: 'none',
        transitionDuration: 0.3,
        filter: 'none',
        adjustments: createDefaultAdjustments(),
        transform: createDefaultTransform(),
        docTimelineBar: structuredClone(cfg),
      };
      commitProjectChange((p) => ({
        ...p,
        tracks: nextTracks,
        clips: [...p.clips, clip],
      }));
      setSelectedClipId(clip.id);
      setMobileSheet(null);
      showToast(`Added "${label}" overlay`);
    },
    [activeProject.tracks, commitProjectChange, setSelectedClipId, showToast]
  );

  const handleAddDocChart = useCallback(
    (cfg: DocChartConfig, label: string) => {
      let overlayTrack = activeProject.tracks.find((t) => t.type === 'overlay');
      let nextTracks = activeProject.tracks;
      if (!overlayTrack) {
        const res = addTimelineTrack(activeProject.tracks, 'overlay', () => makeId('trk'));
        nextTracks = res.tracks;
        overlayTrack = res.createdTrack;
      }
      const clip: TimelineClip = {
        id: makeId('chart'),
        trackId: overlayTrack.id,
        trackType: 'overlay',
        name: cfg.title || label,
        startTime: Number(playheadRef.current.toFixed(3)),
        duration: 5,
        trimStart: 0,
        sourceDuration: 0,
        speed: 1,
        volume: 1,
        muted: false,
        fadeIn: 0,
        fadeOut: 0,
        transitionIn: 'none',
        transitionDuration: 0.3,
        filter: 'none',
        adjustments: createDefaultAdjustments(),
        transform: createDefaultTransform(),
        docChart: structuredClone(cfg),
      };
      commitProjectChange((p) => ({
        ...p,
        tracks: nextTracks,
        clips: [...p.clips, clip],
      }));
      setSelectedClipId(clip.id);
      setMobileSheet(null);
      showToast(`Added "${label}" overlay`);
    },
    [activeProject.tracks, commitProjectChange, setSelectedClipId, showToast]
  );

  const handleAddDocNewspaper = useCallback(
    (cfg: DocNewspaperConfig, label: string) => {
      let overlayTrack = activeProject.tracks.find((t) => t.type === 'overlay');
      let nextTracks = activeProject.tracks;
      if (!overlayTrack) {
        const res = addTimelineTrack(activeProject.tracks, 'overlay', () => makeId('trk'));
        nextTracks = res.tracks;
        overlayTrack = res.createdTrack;
      }
      const clip: TimelineClip = {
        id: makeId('news'),
        trackId: overlayTrack.id,
        trackType: 'overlay',
        name: cfg.headline.slice(0, 26) || label,
        startTime: Number(playheadRef.current.toFixed(3)),
        duration: 5.5,
        trimStart: 0,
        sourceDuration: 0,
        speed: 1,
        volume: 1,
        muted: false,
        fadeIn: 0,
        fadeOut: 0,
        transitionIn: 'none',
        transitionDuration: 0.3,
        filter: 'none',
        adjustments: createDefaultAdjustments(),
        transform: createDefaultTransform(),
        docNewspaper: structuredClone(cfg),
      };
      commitProjectChange((p) => ({
        ...p,
        tracks: nextTracks,
        clips: [...p.clips, clip],
      }));
      setSelectedClipId(clip.id);
      setMobileSheet(null);
      showToast(`Added "${label}" card`);
    },
    [activeProject.tracks, commitProjectChange, setSelectedClipId, showToast]
  );

  const handleAddDocSplitCompare = useCallback(
    (cfg: DocSplitCompareConfig, label: string) => {
      let overlayTrack = activeProject.tracks.find((t) => t.type === 'overlay');
      let nextTracks = activeProject.tracks;
      if (!overlayTrack) {
        const res = addTimelineTrack(activeProject.tracks, 'overlay', () => makeId('trk'));
        nextTracks = res.tracks;
        overlayTrack = res.createdTrack;
      }
      const visualAssets = mediaAssets.filter(
        (a) => a.mediaType === 'video' || a.mediaType === 'image'
      );
      const activeVisual = resolveTargetVisualClip();
      const primaryMediaId = activeVisual?.mediaId || visualAssets[0]?.id;
      const secondaryMediaId =
        cfg.secondaryMediaId ||
        visualAssets.find((a) => a.id !== primaryMediaId)?.id ||
        primaryMediaId;

      const nextCfg: DocSplitCompareConfig = {
        ...structuredClone(cfg),
        secondaryMediaId,
      };

      const clip: TimelineClip = {
        id: makeId('split'),
        trackId: overlayTrack.id,
        trackType: 'overlay',
        mediaId: primaryMediaId,
        name: label,
        startTime: Number(playheadRef.current.toFixed(3)),
        duration: 6,
        trimStart: 0,
        sourceDuration: 0,
        speed: 1,
        volume: 1,
        muted: true,
        fadeIn: 0,
        fadeOut: 0,
        transitionIn: 'none',
        transitionDuration: 0.3,
        filter: 'none',
        adjustments: createDefaultAdjustments(),
        transform: createDefaultTransform(),
        docSplitCompare: nextCfg,
      };
      commitProjectChange((p) => ({
        ...p,
        tracks: nextTracks,
        clips: [...p.clips, clip],
      }));
      setSelectedClipId(clip.id);
      setMobileSheet(null);
      showToast(`Added "${label}" comparison`);
    },
    [
      activeProject.tracks,
      mediaAssets,
      resolveTargetVisualClip,
      commitProjectChange,
      setSelectedClipId,
      showToast,
    ]
  );

  const handleAddMarker = useCallback(
    (label?: string, color: MarkerColor = '#F59E0B') => {
      const t = Number(playheadRef.current.toFixed(3));
      const existingCount = activeProject.markers?.length || 0;
      const marker: TimelineMarker = {
        id: makeId('mkr'),
        time: t,
        label: label || `Cue ${existingCount + 1}`,
        note: '',
        color,
      };
      commitProjectChange((p) => ({
        ...p,
        markers: [...(p.markers || []), marker],
      }));
      showToast(`Added marker "${marker.label}" at ${t.toFixed(1)}s`);
    },
    [activeProject.markers, commitProjectChange, showToast]
  );

  const handleUpdateMarker = useCallback(
    (markerId: string, patch: Partial<TimelineMarker>) => {
      commitProjectChange((p) => ({
        ...p,
        markers: (p.markers || []).map((m) => (m.id === markerId ? { ...m, ...patch } : m)),
      }));
    },
    [commitProjectChange]
  );

  const handleDeleteMarker = useCallback(
    (markerId: string) => {
      commitProjectChange((p) => ({
        ...p,
        markers: (p.markers || []).filter((m) => m.id !== markerId),
      }));
      showToast('Removed timeline marker');
    },
    [commitProjectChange, showToast]
  );

  const handleUpdateProjectNotes = useCallback(
    (notes: string) => {
      setActiveProject((prev) => ({
        ...prev,
        projectNotes: notes,
        updatedAt: Date.now(),
      }));
    },
    []
  );

  const handleApplyJCutLCut = useCallback(
    (clipId: string, leadSec: number, trailSec: number) => {
      const res = applyJCutLCut({
        clips: activeProject.clips,
        tracks: activeProject.tracks,
        videoClipId: clipId,
        audioLeadSec: leadSec,
        audioTrailSec: trailSec,
        idFactory: makeId,
      });
      if (!res.audioClipId) {
        showToast('Select a video clip with media to split or offset audio');
        return;
      }
      commitProjectChange((p) => ({
        ...p,
        tracks: res.tracks,
        clips: res.clips,
      }));
      showToast(
        leadSec > 0
          ? `Applied ${leadSec.toFixed(1)}s J-Cut (audio leads video)`
          : trailSec > 0
            ? `Applied ${trailSec.toFixed(1)}s L-Cut (audio trails video)`
            : 'Separated clip audio onto Audio track'
      );
    },
    [activeProject.clips, activeProject.tracks, commitProjectChange, showToast]
  );

  const loadClipAudioBuffer = useCallback(
    async (clip: TimelineClip): Promise<ArrayBuffer | null> => {
      if (!clip.mediaId) return null;
      const asset = mediaMap.get(clip.mediaId);
      if (asset?.source === 'procedural') return null;

      const blob = await getMediaBlobFromDb(clip.mediaId);
      if (blob) {
        return blob.arrayBuffer();
      }
      const url = blobUrlMapRef.current.get(clip.mediaId) || asset?.streamUrl;
      if (url && !url.startsWith('procedural:')) {
        const resp = await fetch(url);
        if (resp.ok) return resp.arrayBuffer();
      }
      return null;
    },
    [mediaMap]
  );

  const measureClipLoudnessDb = useCallback(
    async (clip: TimelineClip): Promise<number | null> => {
      if (!clip.mediaId) return null;
      const asset = mediaMap.get(clip.mediaId);
      if (asset?.lufs !== undefined && Number.isFinite(asset.lufs)) {
        return asset.lufs;
      }
      const arrayBuffer = await loadClipAudioBuffer(clip);
      if (!arrayBuffer) return null;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      try {
        const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
        const db = measureSamplesRmsDb(decoded.getChannelData(0));
        setMediaAssets((prev) =>
          prev.map((m) => (m.id === clip.mediaId ? { ...m, lufs: db } : m))
        );
        return db;
      } catch {
        return null;
      } finally {
        ctx.close().catch(() => {});
      }
    },
    [mediaMap, loadClipAudioBuffer]
  );

  const handleLoudnessMatchClip = useCallback(
    async (clipId: string) => {
      const target = activeProject.clips.find((c) => c.id === clipId);
      if (!target) return;
      const db = await measureClipLoudnessDb(target);
      if (db === null) {
        showToast('No decodable audio track found on this clip');
        return;
      }
      const nextVol = computeLoudnessMatchVolume(db, -14);
      commitProjectChange((p) => ({
        ...p,
        clips: p.clips.map((c) =>
          c.id === clipId ? { ...c, loudnessDb: db, volume: nextVol } : c
        ),
      }));
      showToast(`Normalized "${target.name}" (${db.toFixed(1)} dB → -14 LUFS)`);
    },
    [activeProject.clips, measureClipLoudnessDb, commitProjectChange, showToast]
  );

  const handleLoudnessMatchAll = useCallback(async () => {
    const speechClips = activeProject.clips.filter(
      (c) =>
        !c.muted &&
        Boolean(c.mediaId) &&
        (c.audioRole === 'voiceover' ||
          c.audioRole === 'dialogue' ||
          ((c.trackType === 'main' || c.trackType === 'audio') &&
            c.audioRole !== 'music' &&
            c.audioRole !== 'ambient'))
    );
    if (speechClips.length === 0) {
      showToast('No speech or voiceover clips found to normalize');
      return;
    }
    const updates = new Map<string, { db: number; vol: number }>();
    for (const c of speechClips) {
      const db = await measureClipLoudnessDb(c);
      if (db !== null) {
        updates.set(c.id, { db, vol: computeLoudnessMatchVolume(db, -14) });
      }
    }
    if (updates.size === 0) {
      showToast('No decodable speech audio found');
      return;
    }
    commitProjectChange((p) => ({
      ...p,
      clips: p.clips.map((c) => {
        const u = updates.get(c.id);
        return u ? { ...c, loudnessDb: u.db, volume: u.vol } : c;
      }),
    }));
    showToast(`Normalized ${updates.size} speech clip${updates.size === 1 ? '' : 's'} to -14 LUFS`);
  }, [activeProject.clips, measureClipLoudnessDb, commitProjectChange, showToast]);

  const resolveActiveSpeechSegmentsForClip = useCallback(
    async (
      clip: TimelineClip,
      opts: SilenceRemovalOptions
    ): Promise<Array<{ start: number; end: number }>> => {
      const asset = clip.mediaId ? mediaMap.get(clip.mediaId) : undefined;
      if (clip.mediaId) {
        let cached = cachedPcmRef.current.get(clip.mediaId);
        if (!cached) {
          const arrayBuffer = await loadClipAudioBuffer(clip);
          if (arrayBuffer) {
            const AudioCtx =
              window.AudioContext ||
              (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
            if (AudioCtx) {
              const ctx = new AudioCtx();
              try {
                const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
                cached = {
                  samples: new Float32Array(decoded.getChannelData(0)),
                  sampleRate: decoded.sampleRate,
                };
                cachedPcmRef.current.set(clip.mediaId, cached);
              } catch {
                // fallback to waveform below
              } finally {
                ctx.close().catch(() => {});
              }
            }
          }
        }
        if (cached) {
          return detectActiveSpeechSegmentsFromPcm(cached.samples, cached.sampleRate, opts);
        }
      }

      if (asset?.waveform && asset.waveform.length > 0) {
        return detectActiveSpeechSegmentsFromWaveform(
          asset.waveform,
          asset.duration || clip.sourceDuration || clip.duration,
          opts
        );
      }
      return [];
    },
    [mediaMap, loadClipAudioBuffer]
  );

  const handlePreviewClipSilences = useCallback(
    async (clipId: string, opts: SilenceRemovalOptions): Promise<SilenceCutSummary | null> => {
      const clip = activeProject.clips.find((c) => c.id === clipId);
      if (!clip) return null;
      const segs = await resolveActiveSpeechSegmentsForClip(clip, opts);
      if (segs.length === 0) {
        return {
          pauseCount: 0,
          keptSec: clip.duration,
          cutSec: 0,
          cutPct: 0,
          removedIntervals: [],
          removedClipNormSegments: [],
        };
      }
      return analyzeSilenceCutSummary(clip, segs);
    },
    [activeProject.clips, resolveActiveSpeechSegmentsForClip]
  );

  const handleRemoveClipSilences = useCallback(
    async (clipId: string, opts: SilenceRemovalOptions) => {
      const clip = activeProject.clips.find((c) => c.id === clipId);
      if (!clip) return;

      const activeSegments = await resolveActiveSpeechSegmentsForClip(clip, opts);
      if (activeSegments.length === 0) {
        showToast('No decodable audio stream or silent gaps detected in this clip');
        return;
      }

      const res = rippleRemoveSilenceAcrossAllTracks(
        activeProject.clips,
        clipId,
        activeSegments,
        opts.rippleClose,
        makeId
      );

      if (res.removedIntervals.length === 0) {
        showToast('No silent gaps detected with current threshold & padding');
        return;
      }

      const totalCutSec = res.removedIntervals.reduce((acc, g) => acc + (g.end - g.start), 0);

      commitProjectChange((p) => {
        const nextMarkers =
          opts.rippleClose && res.removedIntervals.length > 0
            ? (p.markers || []).map((m) => ({
                ...m,
                time: shiftTimeAcrossRemovedIntervals(m.time, res.removedIntervals),
              }))
            : p.markers;
        const nextBeats =
          opts.rippleClose && res.removedIntervals.length > 0
            ? p.beatMarkers.map((b) => shiftTimeAcrossRemovedIntervals(b, res.removedIntervals))
            : p.beatMarkers;

        return {
          ...p,
          clips: res.clips,
          markers: nextMarkers,
          beatMarkers: nextBeats,
        };
      });

      setSelectedClipId(res.clips.find((c) => c.id === clipId)?.id || res.clips[0]?.id || null);
      showToast(
        opts.rippleClose
          ? `Cut ${res.removedIntervals.length} pauses (-${totalCutSec.toFixed(1)}s) · synced across all tracks`
          : `Split into ${res.sourceReplacementCount} active speech segments`
      );
    },
    [activeProject.clips, resolveActiveSpeechSegmentsForClip, commitProjectChange, setSelectedClipId, showToast]
  );

  const handleStartVoiceoverRecording = useCallback(async () => {
    if (isRecordingVo) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast('Microphone recording is unavailable in this browser');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        voAudioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const data = new Uint8Array(analyser.fftSize);
        const updateLevel = () => {
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) {
            const v = (data[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / data.length);
          setVoLevel(Math.min(1, rms * 3.5));
          voRafRef.current = requestAnimationFrame(updateLevel);
        };
        voRafRef.current = requestAnimationFrame(updateLevel);
      }

      const preferredMime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) =>
        MediaRecorder.isTypeSupported(m)
      );
      const recorder = new MediaRecorder(
        stream,
        preferredMime ? { mimeType: preferredMime } : undefined
      );
      mediaRecorderRef.current = recorder;
      voChunksRef.current = [];
      voStartTimelineTimeRef.current = playheadRef.current;
      voStartWallMsRef.current = Date.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          voChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        if (voRafRef.current) cancelAnimationFrame(voRafRef.current);
        if (voTimerRef.current) window.clearInterval(voTimerRef.current);
        voStreamRef.current?.getTracks().forEach((t) => t.stop());
        voStreamRef.current = null;
        voAudioCtxRef.current?.close().catch(() => {});
        voAudioCtxRef.current = null;
        setIsRecordingVo(false);
        setVoLevel(0);
        setVoElapsedSec(0);

        const blob = new Blob(voChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        voChunksRef.current = [];
        if (blob.size === 0) return;

        let duration = Math.max(0.5, (Date.now() - voStartWallMsRef.current) / 1000);
        let waveform: number[] = Array.from({ length: 48 }, () => 0.35);
        let beats: number[] = [];
        let lufs = -18;

        try {
          const DecodeCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          if (DecodeCtx) {
            const dCtx = new DecodeCtx();
            try {
              const decoded = await dCtx.decodeAudioData(await blob.arrayBuffer());
              duration = Math.max(0.4, decoded.duration);
              const ch0 = decoded.getChannelData(0);
              const analysis = analyzeAudioSamples(ch0, decoded.sampleRate, 96);
              waveform = analysis.waveform;
              beats = analysis.beats;
              lufs = measureSamplesRmsDb(ch0);
            } finally {
              dCtx.close().catch(() => {});
            }
          }
        } catch {
          // fallback to elapsed wall duration
        }

        const assetId = makeId('vo');
        const label = `Voiceover ${new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })}`;
        const asset: MediaAsset = {
          id: assetId,
          name: label,
          mediaType: 'audio',
          source: 'voiceover',
          duration: Number(duration.toFixed(2)),
          width: 0,
          height: 0,
          mimeType: blob.type || 'audio/webm',
          waveform,
          beats,
          lufs,
          createdAt: Date.now(),
        };

        await saveMediaAssetToDb(asset, blob);
        setMediaAssets((prev) => [asset, ...prev]);
        await hydrateMediaElement(asset);

        const startAt = Number(voStartTimelineTimeRef.current.toFixed(3));
        const newVoId = makeId('aud');
        commitProjectChange((p) => {
          let nextTracks = p.tracks;
          let voTrack = nextTracks.find(
            (t) =>
              t.type === 'audio' &&
              !p.clips.some(
                (c) =>
                  c.trackId === t.id &&
                  startAt < c.startTime + c.duration - 0.02 &&
                  startAt + asset.duration > c.startTime + 0.02
              )
          );
          if (!voTrack) {
            const added = addTimelineTrack(nextTracks, 'audio', () => makeId('trk'));
            nextTracks = added.tracks;
            voTrack = added.createdTrack;
          }

          const voClip: TimelineClip = {
            id: newVoId,
            trackId: voTrack.id,
            trackType: 'audio',
            mediaId: asset.id,
            name: label,
            startTime: startAt,
            duration: asset.duration,
            trimStart: 0,
            sourceDuration: asset.duration,
            speed: 1,
            volume: 1,
            muted: false,
            fadeIn: 0.08,
            fadeOut: 0.12,
            transitionIn: 'none',
            transitionDuration: 0,
            filter: 'none',
            adjustments: createDefaultAdjustments(),
            transform: createDefaultTransform(),
            audioDsp: createDefaultAudioDsp(),
            audioRole: 'voiceover',
            loudnessDb: lufs,
          };

          const updatedClips = p.clips.map((c) => {
            if (
              autoDuckOnVoRef.current &&
              c.trackType === 'audio' &&
              c.audioRole !== 'voiceover' &&
              c.audioRole !== 'dialogue'
            ) {
              return {
                ...c,
                audioRole: c.audioRole || ('music' as const),
                audioDsp: {
                  ...(c.audioDsp || createDefaultAudioDsp()),
                  ducking: true,
                },
              };
            }
            return c;
          });

          return {
            ...p,
            tracks: nextTracks,
            clips: [...updatedClips, voClip],
          };
        });

        setSelectedClipId(newVoId);
        showToast(
          autoDuckOnVoRef.current
            ? `Recorded voiceover (${asset.duration.toFixed(1)}s) with BGM auto-duck`
            : `Recorded voiceover (${asset.duration.toFixed(1)}s)`
        );
      };

      recorder.start(150);
      setIsRecordingVo(true);
      setVoElapsedSec(0);
      voTimerRef.current = window.setInterval(() => {
        setVoElapsedSec(Number(((Date.now() - voStartWallMsRef.current) / 1000).toFixed(1)));
      }, 100);

      if (playWhileRecording && totalDuration > 0.1) {
        setIsPlaying(true);
      }
    } catch (err) {
      voStreamRef.current?.getTracks().forEach((t) => t.stop());
      voStreamRef.current = null;
      showToast(err instanceof Error ? err.message : 'Microphone access denied');
    }
  }, [
    isRecordingVo,
    playWhileRecording,
    totalDuration,
    hydrateMediaElement,
    commitProjectChange,
    setSelectedClipId,
    showToast,
  ]);

  const handleStopVoiceoverRecording = useCallback(() => {
    if (playWhileRecording) {
      setIsPlaying(false);
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
  }, [playWhileRecording]);

  const handleToggleRecordVo = useCallback(() => {
    if (isRecordingVo) handleStopVoiceoverRecording();
    else void handleStartVoiceoverRecording();
  }, [isRecordingVo, handleStopVoiceoverRecording, handleStartVoiceoverRecording]);

  const handleRenameProject = useCallback(
    (name: string) => commitProjectChange((p) => ({ ...p, name })),
    [commitProjectChange]
  );
  const handleOpenProjects = useCallback(() => {
    setProjectsModalTab('projects');
    setProjectsOpen(true);
  }, []);
  const handleOpenTemplates = useCallback(() => {
    setProjectsModalTab('templates');
    setProjectsOpen(true);
  }, []);

  const handleSaveStyleTemplate = useCallback(
    async (name: string) => {
      const tpl = extractStyleTemplateFromProject(activeProject, name, {
        id: makeId('tpl'),
        selectedClipId,
        exportSettings: activeProject.exportSettings,
        isDefault: styleTemplatesRef.current.length === 0,
      });
      await saveStyleTemplateToDb(tpl);
      setStyleTemplates((prev) => [tpl, ...prev]);
      showToast(`Saved style template "${tpl.name}"`);
    },
    [activeProject, selectedClipId, showToast]
  );

  const handleApplyStyleTemplate = useCallback(
    (templateId: string) => {
      const tpl = styleTemplatesRef.current.find((t) => t.id === templateId);
      if (!tpl) return;
      commitProjectChange((p) => applyStyleTemplateToProject(p, tpl));
      showToast(`Applied "${tpl.name}" (all media preserved)`);
    },
    [commitProjectChange, showToast]
  );

  const handleRenameStyleTemplate = useCallback(
    async (templateId: string, nextName: string) => {
      const clean = nextName.trim();
      if (!clean) return;
      const target = styleTemplatesRef.current.find((t) => t.id === templateId);
      if (!target) return;
      const updated = { ...target, name: clean, updatedAt: Date.now() };
      await saveStyleTemplateToDb(updated);
      setStyleTemplates((prev) => prev.map((t) => (t.id === templateId ? updated : t)));
      showToast(`Renamed template to "${clean}"`);
    },
    [showToast]
  );

  const handleDeleteStyleTemplate = useCallback(
    async (templateId: string) => {
      await deleteStyleTemplateFromDb(templateId);
      setStyleTemplates((prev) => prev.filter((t) => t.id !== templateId));
      showToast('Deleted style template');
    },
    [showToast]
  );

  const handleSetDefaultStyleTemplate = useCallback(
    async (templateId: string | null) => {
      const next = await setDefaultStyleTemplateInDb(templateId);
      setStyleTemplates(next);
      showToast(
        templateId
          ? `Set "${next.find((t) => t.id === templateId)?.name || 'template'}" as default for new projects`
          : 'Cleared default template'
      );
    },
    [showToast]
  );

  const handleCreateProjectFromTemplate = useCallback(
    async (templateId: string, projectName: string) => {
      const tpl = styleTemplatesRef.current.find((t) => t.id === templateId);
      const fresh = createProjectFromStyleTemplate(projectName, tpl, makeId('proj'));
      persistedProjectIdsRef.current.add(fresh.id);
      activeProjectRef.current = fresh;
      await saveProjectToDb(fresh);
      setProjects((prev) => [fresh, ...prev]);
      setIsPlaying(false);
      setPlayheadTime(0);
      setSelectedClipId(null);
      setPast([]);
      setFuture([]);
      setActiveProject(fresh);
      setActiveProjectId(fresh.id);
      setActiveView('editor');
      refreshStorageUsage();
      showToast(`Created "${projectName}" from template`);
    },
    [setSelectedClipId, refreshStorageUsage, showToast]
  );

  const handleOpenShortcuts = useCallback(() => setShortcutsOpen(true), []);
  const handleOpenExport = useCallback(() => {
    setIsPlaying(false);
    setExportOpen(true);
  }, []);

  // Keyboard shortcuts across desktop & documentary workflows
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        if (activeView !== 'editor') return;
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
        return;
      }

      const target = e.target as HTMLElement | null;
      const isEditingText =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditingText) return;

      if (e.key === 'Escape') {
        setContextMenu(null);
        setCommandPaletteOpen(false);
        setShortcutsOpen(false);
        setExportOpen(false);
        setProjectsOpen(false);
        setMobileSheet(null);
        return;
      }

      if (activeView !== 'editor') {
        if (e.key === '?') {
          e.preventDefault();
          setShortcutsOpen((v) => !v);
        }
        return;
      }

      const frameStep = 1 / (activeProject.fps || 30);

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleSeek(Math.max(0, playheadRef.current - frameStep));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleSeek(playheadRef.current + frameStep);
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        setPixelsPerSecond((z) => Math.min(180, Math.round(z * 1.2)));
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey && (e.key === '-' || e.key === '_')) {
        e.preventDefault();
        setPixelsPerSecond((z) => Math.max(16, Math.round(z / 1.2)));
      } else if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSplitAtPlayhead();
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        handleAddMarker();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        handleOpenExport();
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
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 's') {
        if (
          selectedClip &&
          (selectedClip.trackType === 'main' || selectedClip.trackType === 'overlay') &&
          selectedClip.mediaId
        ) {
          e.preventDefault();
          handleApplyJCutLCut(selectedClip.id, 0, 0);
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
    activeView,
    activeProject.fps,
    handleTogglePlay,
    handleSeek,
    handleAddMarker,
    handleOpenExport,
    handleUndo,
    handleRedo,
    handleSplitAtPlayhead,
    handleCopySelected,
    handleCutSelected,
    handlePasteClipboard,
    handleDuplicateSelected,
    handleDeleteSelected,
    handleApplyJCutLCut,
    selectedClipId,
    selectedClip,
    clipboardClip,
  ]);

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
    }));
  }, []);
  const handleUpdateClipScale = useCallback((clipId: string, scale: number) => {
    const clamped = Math.max(0.2, Math.min(3, scale));
    setActiveProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c) =>
        c.id === clipId ? { ...c, transform: { ...c.transform, scale: clamped } } : c
      ),
    }));
  }, []);
  const handleUpdateClipRotation = useCallback((clipId: string, rotationDeg: number) => {
    setActiveProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c) =>
        c.id === clipId ? { ...c, transform: { ...c.transform, rotation: rotationDeg } } : c
      ),
    }));
  }, []);
  const handleUpdateClipText = useCallback(
    (clipId: string, text: string) => {
      commitProjectChange((p) => ({
        ...p,
        clips: p.clips.map((c) => {
          if (c.id !== clipId || !c.textStyle) return c;
          const cues = c.textStyle.subtitleCues;
          if (cues && cues.length > 0) {
            const localT = Math.max(0, playheadRef.current - c.startTime);
            const activeIdx = cues.findIndex(
              (cue) => localT >= cue.startTime - 0.02 && localT <= cue.endTime + 0.02
            );
            const targetIdx = activeIdx >= 0 ? activeIdx : 0;
            const nextCues = cues.map((cue, idx) =>
              idx === targetIdx ? { ...cue, text } : cue
            );
            return {
              ...c,
              textStyle: {
                ...c.textStyle,
                text: targetIdx === 0 ? text : c.textStyle.text,
                subtitleCues: nextCues,
              },
            };
          }
          return {
            ...c,
            name: text.trim().slice(0, 28) || 'Text',
            textStyle: {
              ...c.textStyle,
              text,
            },
          };
        }),
      }));
    },
    [commitProjectChange]
  );
  const handleEditTextClip = useCallback(
    (clipId: string) => {
      setSelectedClipId(clipId);
      if (isMobileViewport) setMobileSheet({ type: 'inspector' });
      else setLayoutPrefs((p) => ({ ...p, inspectorCollapsed: false }));
      window.setTimeout(() => {
        const el = document.getElementById('text-overlay-editor') as HTMLTextAreaElement | null;
        if (el) {
          el.focus();
          el.select();
        }
      }, 60);
    },
    [isMobileViewport, setSelectedClipId]
  );
  const handleFitSelectedToFrame = useCallback(() => {
    if (!selectedClip) return;
    commitProjectChange((p) => ({
      ...p,
      clips: p.clips.map((c) =>
        c.id === selectedClip.id
          ? {
              ...c,
              transform: {
                ...c.transform,
                x: 0,
                y: 0,
                scale: 1,
                rotation: 0,
              },
            }
          : c
      ),
    }));
    showToast('Fitted clip to frame');
  }, [selectedClip, commitProjectChange, showToast]);
  const handleSetClipSpeed = useCallback(
    (clipId: string, speed: number) => {
      const clamped = Math.max(0.25, Math.min(4, speed));
      commitProjectChange((p) => ({
        ...p,
        clips: p.clips.map((c) =>
          c.id === clipId ? { ...c, speed: clamped, speedRamp: undefined } : c
        ),
      }));
      showToast(`Speed set to ${clamped}x`);
    },
    [commitProjectChange, showToast]
  );
  const handleToggleClipReverse = useCallback(
    (clipId: string) => {
      let enabled = false;
      commitProjectChange((p) => ({
        ...p,
        clips: p.clips.map((c) => {
          if (c.id !== clipId) return c;
          enabled = !c.reverse;
          return { ...c, reverse: enabled };
        }),
      }));
      showToast(enabled ? 'Reverse playback enabled' : 'Reverse playback disabled');
    },
    [commitProjectChange, showToast]
  );
  const handleDropAssetId = useCallback(
    (assetId: string, trackType: TrackType, time: number) => {
      const asset = mediaMap.get(assetId);
      if (asset) handleAddAssetToTimeline(asset, trackType, time);
    },
    [mediaMap, handleAddAssetToTimeline]
  );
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
    [commitProjectChange, setSelectedClipId]
  );
  const handleUpdateProject = useCallback(
    (updater: (proj: ProjectDocument) => ProjectDocument) => commitProjectChange(updater),
    [commitProjectChange]
  );

  const startPanelResize = useCallback(
    (panel: 'left' | 'right' | 'timeline', e: React.PointerEvent) => {
      e.preventDefault();
      const startX = e.clientX;
      const startY = e.clientY;
      const init = layoutPrefs;
      const onMove = (ev: PointerEvent) => {
        if (panel === 'left') {
          const dx = ev.clientX - startX;
          setLayoutPrefs((p) =>
            clampLayoutPrefs({ ...p, leftDrawerWidth: init.leftDrawerWidth + dx }, window.innerHeight)
          );
        } else if (panel === 'right') {
          const dx = startX - ev.clientX;
          setLayoutPrefs((p) =>
            clampLayoutPrefs({ ...p, inspectorWidth: init.inspectorWidth + dx }, window.innerHeight)
          );
        } else {
          const dy = startY - ev.clientY;
          setLayoutPrefs((p) =>
            clampLayoutPrefs({ ...p, timelineHeight: init.timelineHeight + dy }, window.innerHeight)
          );
        }
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [layoutPrefs]
  );

  const openToolTab = useCallback(
    (tab: SidebarTab) => {
      setSidebarTab(tab);
      if (isMobileViewport) {
        setMobileSheet({ type: 'resource', tab });
      } else {
        setLayoutPrefs((p) => ({
          ...p,
          leftCollapsed: false,
          ...(isTabletViewport ? { inspectorCollapsed: true } : {}),
        }));
      }
    },
    [isMobileViewport, isTabletViewport]
  );

  const handleGoHome = useCallback(async () => {
    setIsPlaying(false);
    setContextMenu(null);
    setCommandPaletteOpen(false);
    setMobileSheet(null);

    const current = activeProjectRef.current;
    const isPersisted = persistedProjectIdsRef.current.has(current.id);
    if (isPersisted || current.clips.length > 0 || current.name !== 'Untitled Cut') {
      const thumb = captureProjectFrameThumbnail(
        current,
        mediaMap,
        elementCacheRef.current,
        playheadRef.current
      );
      const updated: ProjectDocument = thumb
        ? { ...current, thumbnailDataUrl: thumb, updatedAt: Date.now() }
        : { ...current, updatedAt: Date.now() };
      persistedProjectIdsRef.current.add(updated.id);
      activeProjectRef.current = updated;
      setActiveProject(updated);
      setActiveProjectId(updated.id);
      await saveProjectToDb(updated).catch(() => {});
      setProjects((prev) => {
        const exists = prev.some((p) => p.id === updated.id);
        const next = exists
          ? prev.map((p) => (p.id === updated.id ? updated : p))
          : [updated, ...prev];
        return [...next].sort((a, b) => b.updatedAt - a.updatedAt);
      });
    }

    setActiveView('home');
    refreshStorageUsage();
  }, [mediaMap, refreshStorageUsage]);

  const handleHomeOpenProject = useCallback(
    (id: string) => {
      const target = projects.find((p) => p.id === id);
      if (!target) return;
      persistedProjectIdsRef.current.add(target.id);
      activeProjectRef.current = target;
      setIsPlaying(false);
      setPlayheadTime(0);
      setSelectedClipId(null);
      setPast([]);
      setFuture([]);
      setActiveProject(target);
      setActiveProjectId(target.id);
      setActiveView('editor');
    },
    [projects, setSelectedClipId]
  );

  const handleHomeOpenShowcase = useCallback(
    async (seekTime = 0, initialTab?: SidebarTab) => {
      let target = projects.find((p) => p.id === SHOWCASE_PROJECT_ID);
      if (!target) {
        clearShowcaseDismissed();
        const seed = createShowcaseSeedBundle();
        const blobMap = new Map(seed.blobs.map((b) => [b.assetId, b.blob]));
        const addedAssets: MediaAsset[] = [];
        for (const asset of seed.mediaAssets) {
          if (!mediaMap.has(asset.id)) {
            await saveMediaAssetToDb(asset, blobMap.get(asset.id)).catch(() => {});
            addedAssets.push(asset);
            await hydrateMediaElement(asset);
          }
        }
        if (addedAssets.length > 0) {
          setMediaAssets((prev) => [...addedAssets, ...prev]);
        }
        await saveProjectToDb(seed.project).catch(() => {});
        target = seed.project;
        setProjects((prev) => mergeShowcaseIntoProjects(prev, seed.project));
        refreshStorageUsage();
      }
      persistedProjectIdsRef.current.add(target.id);
      activeProjectRef.current = target;
      setIsPlaying(false);
      setPlayheadTime(seekTime);
      setSelectedClipId(null);
      setPast([]);
      setFuture([]);
      setActiveProject(target);
      setActiveProjectId(target.id);
      setActiveView('editor');
      if (initialTab) {
        openToolTab(initialTab);
      }
    },
    [projects, mediaMap, hydrateMediaElement, refreshStorageUsage, setSelectedClipId, openToolTab]
  );

  const handleHomeCreateProject = useCallback(
    async (aspectRatio?: AspectRatio, initialTab?: SidebarTab) => {
      const name = `Project ${projects.length + 1}`;
      const base = createProjectWithDefaults(name);
      const fresh: ProjectDocument = {
        ...base,
        aspectRatio: aspectRatio || base.aspectRatio || '16:9',
        thumbnailDataUrl: undefined,
      };
      persistedProjectIdsRef.current.add(fresh.id);
      activeProjectRef.current = fresh;
      await saveProjectToDb(fresh);
      setProjects((prev) => [fresh, ...prev]);
      setIsPlaying(false);
      setPlayheadTime(0);
      setSelectedClipId(null);
      setPast([]);
      setFuture([]);
      setActiveProject(fresh);
      setActiveProjectId(fresh.id);
      setActiveView('editor');
      if (initialTab) {
        openToolTab(initialTab);
      }
      refreshStorageUsage();
      showToast(`Created "${name}" (${fresh.aspectRatio})`);
    },
    [projects.length, createProjectWithDefaults, setSelectedClipId, openToolTab, refreshStorageUsage, showToast]
  );

  const handleHomeImportFilesStart = useCallback(
    async (files: FileList) => {
      if (!files || files.length === 0) return;
      const name = `Project ${projects.length + 1}`;
      const base = createProjectWithDefaults(name);
      const fresh: ProjectDocument = {
        ...base,
        aspectRatio: '16:9',
        thumbnailDataUrl: undefined,
      };
      persistedProjectIdsRef.current.add(fresh.id);
      activeProjectRef.current = fresh;
      await saveProjectToDb(fresh);
      setProjects((prev) => [fresh, ...prev]);
      setIsPlaying(false);
      setPlayheadTime(0);
      setSelectedClipId(null);
      setPast([]);
      setFuture([]);
      setActiveProject(fresh);
      setActiveProjectId(fresh.id);
      setActiveView('editor');
      openToolTab('media');
      await handleImportFiles(files);
      refreshStorageUsage();
    },
    [
      projects.length,
      createProjectWithDefaults,
      setSelectedClipId,
      openToolTab,
      handleImportFiles,
      refreshStorageUsage,
    ]
  );

  const handleHomeRenameProject = useCallback(
    async (id: string, nextName: string) => {
      const clean = nextName.trim();
      if (!clean) return;
      const target = projects.find((p) => p.id === id);
      if (!target) return;
      const updated: ProjectDocument = { ...target, name: clean, updatedAt: Date.now() };
      await saveProjectToDb(updated);
      setProjects((prev) =>
        prev
          .map((p) => (p.id === id ? updated : p))
          .sort((a, b) => b.updatedAt - a.updatedAt)
      );
      if (activeProjectRef.current.id === id) {
        setActiveProject((prev) => (prev.id === id ? updated : prev));
      }
      showToast(`Renamed to "${clean}"`);
    },
    [projects, showToast]
  );

  const handleHomeDuplicateProject = useCallback(
    async (id: string) => {
      const src = projects.find((p) => p.id === id);
      if (!src) return;
      const dup: ProjectDocument = {
        ...src,
        id: makeId('proj'),
        name: `${src.name} Copy`,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      persistedProjectIdsRef.current.add(dup.id);
      await saveProjectToDb(dup);
      setProjects((prev) => [dup, ...prev]);
      refreshStorageUsage();
      showToast(`Duplicated "${src.name}"`);
    },
    [projects, refreshStorageUsage, showToast]
  );

  const handleHomeDeleteProject = useCallback(
    async (id: string) => {
      if (id === SHOWCASE_PROJECT_ID) {
        markShowcaseDismissed();
      }
      await deleteProjectFromDb(id);
      persistedProjectIdsRef.current.delete(id);
      const remaining = projects.filter((p) => p.id !== id);
      setProjects(remaining);
      if (activeProjectRef.current.id === id) {
        if (remaining[0]) {
          activeProjectRef.current = remaining[0];
          setActiveProject(remaining[0]);
          setActiveProjectId(remaining[0].id);
        } else {
          const blank = createEmptyProject('Untitled Cut');
          activeProjectRef.current = blank;
          setActiveProject(blank);
          clearActiveProjectId();
        }
      }
      refreshStorageUsage();
      showToast('Deleted project');
    },
    [projects, refreshStorageUsage, showToast]
  );

  const commandItems = useMemo<CommandPaletteItem[]>(() => {
    const tabs: Array<{ id: SidebarTab; title: string; keywords: string }> = [
      { id: 'media', title: 'Media Library & Stock Video', keywords: 'upload video image pixabay import' },
      { id: 'audio', title: 'Audio & Music Tracks', keywords: 'sound bgm voiceover audio' },
      { id: 'text', title: 'Text & Titles', keywords: 'title caption typography bangla' },
      { id: 'stickers', title: 'Stickers & Badges', keywords: 'emoji subscribe live badge' },
      { id: 'effects', title: 'Video Effects (FX)', keywords: 'fx bars grain glow glitch' },
      { id: 'transitions', title: 'Cut Transitions', keywords: 'dissolve fade slide wipe iris' },
      { id: 'captions', title: 'Captions & SRT Subtitles', keywords: 'subtitles captions srt' },
      { id: 'filters', title: 'Color Filters & LUTs', keywords: 'color lut cinema mood' },
      { id: 'adjustment', title: 'Color Adjustments & Grading', keywords: 'exposure contrast saturation vignette' },
      { id: 'doc', title: 'Documentary Studio (Doc)', keywords: 'voiceover ken burns map chart blur lower third' },
    ];

    const items: CommandPaletteItem[] = tabs.map((t) => ({
      id: `tab-${t.id}`,
      title: `Open ${t.title}`,
      category: 'Panel',
      keywords: t.keywords,
      onRun: () => openToolTab(t.id),
    }));

    items.push(
      {
        id: 'import-media',
        title: 'Import Local Media Files',
        category: 'Media',
        keywords: 'upload file video audio photo',
        onRun: () => hiddenImportInputRef.current?.click(),
      },
      {
        id: 'split-playhead',
        title: 'Split Clip at Playhead',
        category: 'Timeline',
        shortcut: 'S',
        keywords: 'cut trim blade slice',
        onRun: handleSplitAtPlayhead,
      },
      {
        id: 'duplicate-clip',
        title: 'Duplicate Selected Clip',
        category: 'Timeline',
        shortcut: '⌘D',
        keywords: 'clone copy clip',
        onRun: handleDuplicateSelected,
      },
      {
        id: 'delete-clip',
        title: 'Delete Selected Clip',
        category: 'Timeline',
        shortcut: 'Del',
        keywords: 'remove trash clip',
        onRun: handleDeleteSelected,
      },
      {
        id: 'flip-clip',
        title: 'Flip Clip Horizontally',
        category: 'Transform',
        keywords: 'mirror horizontal reverse',
        onRun: handleFlipSelected,
      },
      {
        id: 'fit-frame',
        title: 'Fit & Center Clip to Frame',
        category: 'Transform',
        keywords: 'reset center scale fit',
        onRun: handleFitSelectedToFrame,
      },
      {
        id: 'compact-main',
        title: 'Compact Main Track (Remove Gaps)',
        category: 'Timeline',
        keywords: 'close gaps ripple pack',
        onRun: handleCompactMain,
      },
      {
        id: 'auto-sync-beats',
        title: 'Auto Sync Clips to Beats',
        category: 'Timeline',
        keywords: 'beat rhythm music sync',
        onRun: handleTimelineAutoSync,
      },
      {
        id: 'add-marker',
        title: 'Add Timeline Marker at Playhead',
        category: 'Timeline',
        shortcut: 'M',
        keywords: 'bookmark chapter cue',
        onRun: () => handleAddMarker(),
      },
      {
        id: 'toggle-snap',
        title: snapEnabled ? 'Disable Magnetic Snap' : 'Enable Magnetic Snap',
        category: 'Timeline',
        keywords: 'magnet align snap',
        onRun: () => setSnapEnabled((s) => !s),
      },
      {
        id: 'toggle-ripple',
        title: rippleMode ? 'Disable Ripple Edit Mode' : 'Enable Ripple Edit Mode',
        category: 'Timeline',
        keywords: 'ripple auto shift',
        onRun: () => setRippleMode((r) => !r),
      },
      {
        id: 'undo-action',
        title: 'Undo Last Change',
        category: 'Edit',
        shortcut: '⌘Z',
        keywords: 'revert history',
        onRun: handleUndo,
      },
      {
        id: 'redo-action',
        title: 'Redo Change',
        category: 'Edit',
        shortcut: '⌘Y',
        keywords: 'forward history',
        onRun: handleRedo,
      },
      {
        id: 'fx-cinema-bars',
        title: 'Add Effect: Cinema 2.39:1 Bars',
        category: 'Effect',
        keywords: 'letterbox widescreen film',
        onRun: () => handleAddEffect('cinematic-bars', 'Cinema 2.39:1 Bars'),
      },
      {
        id: 'fx-film-grain',
        title: 'Add Effect: 35mm Film Grain',
        category: 'Effect',
        keywords: 'vintage grain texture',
        onRun: () => handleAddEffect('film-grain', '35mm Film Grain'),
      },
      {
        id: 'tr-dissolve',
        title: 'Apply Transition: Cross Dissolve',
        category: 'Transition',
        keywords: 'fade blend cut',
        onRun: () => handleApplyTransition('cross-dissolve', 0.6, false),
      },
      {
        id: 'filter-cine',
        title: 'Apply Filter: Teal & Orange',
        category: 'Filter',
        keywords: 'color grade teal orange cinema mood',
        onRun: () => handleApplyFilter('teal-orange'),
      },
      {
        id: 'doc-ken-burns',
        title: 'Apply Ken Burns Slow Zoom In',
        category: 'Doc Studio',
        keywords: 'photo motion zoom documentary',
        onRun: () => handleApplyKenBurns('zoom-in'),
      },
      {
        id: 'doc-face-blur',
        title: 'Add Privacy Face Blur Box',
        category: 'Doc Studio',
        keywords: 'redact censor privacy blur',
        onRun: () => handleAddAnnotation('blur'),
      },
      {
        id: 'doc-highlight',
        title: 'Add Document Yellow Highlight',
        category: 'Doc Studio',
        keywords: 'newspaper marker callout highlight',
        onRun: () => handleAddAnnotation('highlight'),
      },
      {
        id: 'doc-map',
        title: 'Add Animated City Route Map',
        category: 'Doc Studio',
        keywords: 'map dhaka route atlas travel',
        onRun: () =>
          handleAddDocMap(
            {
              title: 'Route · Dhaka to Chattogram',
              style: 'dark-atlas',
              points: [
                { label: 'Dhaka', x: 0.24, y: 0.36 },
                { label: 'Cumilla', x: 0.54, y: 0.52 },
                { label: 'Chattogram', x: 0.8, y: 0.72 },
              ],
              lineColor: '#00E5D1',
              showVehicle: true,
            },
            'Animated Map Route'
          ),
      },
      {
        id: 'doc-lower-third',
        title: 'Add Speaker Lower Third Card',
        category: 'Doc Studio',
        keywords: 'nameplate speaker title card',
        onRun: () =>
          handleAddDocCard(
            {
              variant: 'lower-third-accent',
              primaryText: 'Speaker Name',
              secondaryText: 'Role · Documentary Desk',
              accentColor: '#3B82F6',
              position: 'bottom-left',
            },
            'Speaker Lower Third'
          ),
      },
      {
        id: 'toggle-locale',
        title: uiLocale === 'bn' ? 'Switch Interface to English (EN)' : 'বাংলা ইন্টারফেস চালু করুন (BN)',
        category: 'Settings',
        keywords: 'bangla english language locale',
        onRun: () => handleChangeUiLocale(uiLocale === 'bn' ? 'en' : 'bn'),
      },
      {
        id: 'open-projects',
        title: 'Open Saved Projects',
        category: 'Project',
        keywords: 'switch library file',
        onRun: handleOpenProjects,
      },
      {
        id: 'open-templates',
        title: 'Open Style Templates',
        category: 'Project',
        keywords: 'preset theme template',
        onRun: handleOpenTemplates,
      },
      {
        id: 'open-shortcuts',
        title: 'View Keyboard Shortcuts',
        category: 'Help',
        shortcut: '?',
        keywords: 'keys hotkeys help',
        onRun: handleOpenShortcuts,
      },
      {
        id: 'open-export',
        title: 'Export Video (MP4 / WebM)',
        category: 'Export',
        shortcut: '⌘E',
        keywords: 'render download 1080p 4k reels youtube',
        onRun: handleOpenExport,
      }
    );

    return items;
  }, [
    openToolTab,
    handleSplitAtPlayhead,
    handleDuplicateSelected,
    handleDeleteSelected,
    handleFlipSelected,
    handleFitSelectedToFrame,
    handleCompactMain,
    handleTimelineAutoSync,
    handleAddMarker,
    snapEnabled,
    rippleMode,
    handleUndo,
    handleRedo,
    handleAddEffect,
    handleApplyTransition,
    handleApplyFilter,
    handleApplyKenBurns,
    handleAddAnnotation,
    handleAddDocMap,
    handleAddDocCard,
    uiLocale,
    handleChangeUiLocale,
    handleOpenProjects,
    handleOpenTemplates,
    handleOpenShortcuts,
    handleOpenExport,
  ]);

  const activeFilter: FilterPresetId = selectedClip?.filter || 'none';
  const hasAudioClip = activeProject.clips.some((c) => c.trackType === 'audio');
  const hasTextClips = activeProject.clips.some((c) => c.trackType === 'text');

  return (
    <div className="h-dvh w-screen overflow-hidden flex flex-col bg-[#0F1114] text-zinc-100">
      <input
        ref={hiddenImportInputRef}
        type="file"
        multiple
        accept="video/*,audio/*,image/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleImportFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {activeView === 'home' ? (
        <HomePage
          hydrated={hydrated}
          projects={projects}
          activeProjectId={
            persistedProjectIdsRef.current.has(activeProject.id) ? activeProject.id : null
          }
          mediaMap={mediaMap}
          templates={styleTemplates}
          storageUsage={storageUsage}
          uiLocale={uiLocale}
          onChangeUiLocale={handleChangeUiLocale}
          onCreateNewProject={(ratio, initialTab) => void handleHomeCreateProject(ratio, initialTab)}
          onOpenProject={handleHomeOpenProject}
          onOpenShowcaseProject={(seekTime, tab) => void handleHomeOpenShowcase(seekTime, tab)}
          onRenameProject={(id, name) => void handleHomeRenameProject(id, name)}
          onDuplicateProject={(id) => void handleHomeDuplicateProject(id)}
          onDeleteProject={(id) => void handleHomeDeleteProject(id)}
          onImportFilesStart={(files) => void handleHomeImportFilesStart(files)}
          onOpenTemplates={handleOpenTemplates}
          onOpenShortcuts={handleOpenShortcuts}
        />
      ) : (
        <>
          <TopBar
            projectName={activeProject.name}
            lastSavedAt={activeProject.updatedAt}
            aspectRatio={activeProject.aspectRatio}
            canvasResolution={activeProject.canvasResolution || '1080p'}
            fps={activeProject.fps || 30}
            canUndo={past.length > 0}
            canRedo={future.length > 0}
            uiLocale={uiLocale}
            onChangeUiLocale={handleChangeUiLocale}
            onOpenCommandPalette={() => setCommandPaletteOpen(true)}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onOpenProjectDetails={() => {
              setSelectedClipId(null);
              if (isMobileViewport) setMobileSheet({ type: 'inspector' });
              else {
                setLayoutPrefs((p) => ({
                  ...p,
                  inspectorCollapsed: false,
                  ...(isTabletViewport ? { leftCollapsed: true } : {}),
                }));
              }
            }}
            onRenameProject={handleRenameProject}
            onOpenProjects={handleOpenProjects}
            onOpenTemplates={handleOpenTemplates}
            onCreateNewProject={handleCreateNewProject}
            onImportMedia={() => hiddenImportInputRef.current?.click()}
            onOpenShortcuts={handleOpenShortcuts}
            onOpenExport={handleOpenExport}
            onGoHome={() => void handleGoHome()}
          />

      {/* CapCut Desktop Studio Shell: Top 3-Pane Workspace (Left Library | Center Player | Right Details) above Full-Width Bottom Timeline */}
      <div className="flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden bg-[#0F1114]">
        {/* Middle Row: Left Library + Center Player + Right Details Inspector */}
        <div className="flex-1 min-h-0 min-w-0 flex overflow-hidden relative">
          {/* Desktop / Tablet Left Sidebar (>= 700px; drawer floats on 700–1099px) */}
          <div
            className={`hidden min-[700px]:flex h-full min-h-0 shrink-0 relative ${
              isTabletViewport && !layoutPrefs.leftCollapsed ? 'z-40' : 'z-20'
            }`}
          >
            <ResourceSidebar
              activeTab={sidebarTab}
              onChangeTab={(tab) => {
                setSidebarTab(tab);
                if (isTabletViewport) {
                  setLayoutPrefs((p) => ({ ...p, inspectorCollapsed: true }));
                }
              }}
              drawerWidth={effectiveLeftDrawerWidth}
              drawerCollapsed={layoutPrefs.leftCollapsed}
              overlayDrawer={isTabletViewport}
              uiLocale={uiLocale}
              onToggleDrawerCollapsed={() =>
                setLayoutPrefs((p) => {
                  const nextLeftCollapsed = !p.leftCollapsed;
                  return {
                    ...p,
                    leftCollapsed: nextLeftCollapsed,
                    ...(isTabletViewport && !nextLeftCollapsed ? { inspectorCollapsed: true } : {}),
                  };
                })
              }
              localAssets={mediaAssets}
              timelineMediaIds={timelineMediaIds}
              onImportFiles={handleImportFiles}
              onAddStockHit={handleAddStockHit}
              onAddAssetToTimeline={handleAddAssetToTimeline}
              onDeleteLocalAsset={handleDeleteLocalAsset}
              onAddSynthAudio={handleAddSynthAudio}
              onAddTextPreset={handleAddTextPreset}
              onAddSticker={handleAddSticker}
              onImportSubtitles={handleImportSubtitles}
              onGenerateSubtitles={handleGenerateSubtitles}
              onExportSrt={handleExportSrt}
              hasTextClips={hasTextClips}
              onApplyFilter={handleApplyFilter}
              onPreviewFilter={setHoverFilter}
              onUpdateAdjustments={handleUpdateAdjustments}
              onResetAdjustments={handleResetAdjustments}
              onAddEffect={handleAddEffect}
              onPreviewEffect={setHoverEffect}
              onApplyTransition={handleApplyTransition}
              onPreviewTransition={handlePreviewTransition}
              activeFilter={activeFilter}
              project={activeProject}
              playheadTime={playheadTime}
              selectedClip={selectedClip}
              isRecordingVo={isRecordingVo}
              voElapsedSec={voElapsedSec}
              voLevel={voLevel}
              playWhileRecording={playWhileRecording}
              autoDuckOnVo={autoDuckOnVo}
              onTogglePlayWhileRecording={() => setPlayWhileRecording((v) => !v)}
              onToggleAutoDuckOnVo={() => setAutoDuckOnVo((v) => !v)}
              onStartVoiceoverRecording={() => void handleStartVoiceoverRecording()}
              onStopVoiceoverRecording={handleStopVoiceoverRecording}
              onApplyKenBurns={handleApplyKenBurns}
              onAddDocCard={handleAddDocCard}
              onAddDocChart={handleAddDocChart}
              onAddDocNewspaper={handleAddDocNewspaper}
              onAddDocSplitCompare={handleAddDocSplitCompare}
              onAddAnnotation={handleAddAnnotation}
              onAddDocMap={handleAddDocMap}
              onAddDocTimelineBar={handleAddDocTimelineBar}
              onAddMarker={handleAddMarker}
              onUpdateMarker={handleUpdateMarker}
              onDeleteMarker={handleDeleteMarker}
              onSeek={handleSeek}
              onUpdateProjectNotes={handleUpdateProjectNotes}
              onLoudnessMatchAll={() => void handleLoudnessMatchAll()}
              onPreviewSilences={handlePreviewClipSilences}
              onRemoveSilences={handleRemoveClipSilences}
            />
            {!layoutPrefs.leftCollapsed && !isTabletViewport && (
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize media drawer"
                onPointerDown={(e) => startPanelResize('left', e)}
                className="w-1 h-full cursor-col-resize bg-transparent hover:bg-[#00E5D1]/50 active:bg-[#00E5D1] transition-colors shrink-0"
              />
            )}
          </div>

          {/* Center Preview Stage */}
          <main className="flex-1 min-w-0 min-h-0 flex relative overflow-hidden">
            {isTabletViewport && (!layoutPrefs.leftCollapsed || !layoutPrefs.inspectorCollapsed) && (
              <div
                aria-label="Close overlay drawer"
                onClick={() =>
                  setLayoutPrefs((p) => ({ ...p, leftCollapsed: true, inspectorCollapsed: true }))
                }
                className="absolute inset-0 z-30 bg-black/45 backdrop-blur-[1px] transition-opacity cursor-pointer"
              />
            )}
            <PreviewPlayer
              project={stagePreview.project}
              playheadTime={playheadTime}
              totalDuration={totalDuration}
              isPlaying={isPlaying}
              isMuted={isMuted}
              selectedClip={selectedClip}
              selectedAnnotationId={selectedAnnotationId}
              mediaMap={mediaMap}
              elementCache={elementCacheRef.current}
              onTogglePlay={handleTogglePlay}
              onSeek={handleSeek}
              onToggleMute={handleToggleMute}
              onChangeAspectRatio={handleChangeAspectRatio}
              onBeginClipGesture={handleBeginClipGesture}
              onCommitClipGesture={handleCommitClipGesture}
              onUpdateClipTransform={handleUpdateClipTransform}
              onUpdateClipScale={handleUpdateClipScale}
              onUpdateClipRotation={handleUpdateClipRotation}
              onUpdateClipText={handleUpdateClipText}
              onFitSelectedToFrame={handleFitSelectedToFrame}
              onSelectAnnotation={setSelectedAnnotationId}
              onUpdateAnnotationRect={handleUpdateAnnotationRect}
              onOpenContextMenu={handleOpenContextMenu}
              onImportFiles={handleImportFiles}
              onSplitSelected={handleSplitAtPlayhead}
              onFlipSelected={handleFlipSelected}
              onDuplicateSelected={handleDuplicateSelected}
              onDeleteSelected={handleDeleteSelected}
              mediaFrameTick={mediaFrameTick}
              renderTimeOverride={stagePreview.renderTimeOverride}
              previewBadge={stagePreview.badge}
              uiLocale={uiLocale}
            />
          </main>

          {/* Desktop / Tablet Right Details Inspector Panel (>= 700px; floats on 700–1099px) */}
          <div
            className={`hidden min-[700px]:flex h-full min-h-0 shrink-0 relative ${
              isTabletViewport && !layoutPrefs.inspectorCollapsed ? 'z-40' : 'z-20'
            }`}
          >
            {!layoutPrefs.inspectorCollapsed && !isTabletViewport && (
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize inspector panel"
                onPointerDown={(e) => startPanelResize('right', e)}
                className="w-1 h-full cursor-col-resize bg-transparent hover:bg-[#00E5D1]/50 active:bg-[#00E5D1] transition-colors shrink-0"
              />
            )}
            <InspectorPanel
              project={activeProject}
              playheadTime={playheadTime}
              selectedClip={selectedClip}
              selectedMedia={selectedMedia}
              mediaAssets={mediaAssets}
              selectedAnnotationId={selectedAnnotationId}
              panelWidth={effectiveInspectorWidth}
              collapsed={layoutPrefs.inspectorCollapsed}
              overlayDrawer={isTabletViewport}
              uiLocale={uiLocale}
              onToggleCollapse={() =>
                setLayoutPrefs((p) => ({ ...p, inspectorCollapsed: !p.inspectorCollapsed }))
              }
              onExpandDrawer={() =>
                setLayoutPrefs((p) => ({
                  ...p,
                  inspectorCollapsed: false,
                  ...(isTabletViewport ? { leftCollapsed: true } : {}),
                }))
              }
              onSelectAnnotation={setSelectedAnnotationId}
              onAddAnnotation={handleAddAnnotation}
              onUpdateClip={handleUpdateClip}
              onDeleteClip={handleDeleteClipById}
              onUpdateProject={handleUpdateProject}
              onAutoSyncAudio={handleAutoSyncAudio}
              onApplyJCutLCut={handleApplyJCutLCut}
              onLoudnessMatchClip={(id) => void handleLoudnessMatchClip(id)}
              onRemoveSilences={handleRemoveClipSilences}
              onPreviewSilences={handlePreviewClipSilences}
              onSeek={handleSeek}
            />
          </div>
        </div>

        {/* Full-Width Horizontal Resize Divider Above Timeline */}
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize timeline height"
          onPointerDown={(e) => startPanelResize('timeline', e)}
          className="hidden min-[700px]:block h-1.5 w-full cursor-row-resize bg-[#17191D] hover:bg-[#00E5D1]/60 active:bg-[#00E5D1] border-t border-[#2E3138] transition-colors shrink-0"
        />

        {/* Full-Width Multi-Track Timeline (CapCut Desktop Bottom Dock) */}
        <div className="shrink-0 w-full">
          <TimelinePanel
            project={activeProject}
            playheadTime={playheadTime}
            totalDuration={totalDuration}
            pixelsPerSecond={pixelsPerSecond}
            snapEnabled={snapEnabled}
            rippleMode={rippleMode}
            selectedClipIds={selectedClipIds}
            mediaMap={mediaMap}
            heightPx={isMobileViewport ? undefined : effectiveTimelineHeight}
            onChangeZoom={setPixelsPerSecond}
            onToggleSnap={() => setSnapEnabled((s) => !s)}
            onToggleRippleMode={() => setRippleMode((r) => !r)}
            onSeek={handleSeek}
            onSelectClip={handleSelectClip}
            onSelectClipIds={(ids) => setSelectedClipIds(ids)}
            onSplitAtPlayhead={handleSplitAtPlayhead}
            onDuplicateSelected={handleDuplicateSelected}
            onDeleteSelected={handleDeleteSelected}
            onGroupSelected={handleGroupSelected}
            onUngroupSelected={handleUngroupSelected}
            onFlipSelected={handleFlipSelected}
            onReverseSelected={() => {
              if (selectedClip) handleToggleClipReverse(selectedClip.id);
            }}
            selectedCanReverse={Boolean(
              selectedClip &&
                (selectedClip.trackType === 'main' ||
                  selectedClip.trackType === 'overlay' ||
                  selectedClip.trackType === 'audio')
            )}
            selectedIsReversed={Boolean(selectedClip?.reverse)}
            onEditTextClip={handleEditTextClip}
            onCompactMain={handleCompactMain}
            onAutoSync={handleTimelineAutoSync}
            onCycleClipTransition={handleCycleClipTransition}
            onUpdateClipTransition={handleUpdateClipTransition}
            onAddTrack={handleAddTrack}
            onRemoveTrack={handleRemoveTrack}
            onToggleTrackFlag={(trackId, flag) =>
              commitProjectChange((p) => ({
                ...p,
                tracks: p.tracks.map((t) => (t.id === trackId ? { ...t, [flag]: !t[flag] } : t)),
              }))
            }
            onBeginClipGesture={handleBeginClipGesture}
            onCommitClipGesture={handleCommitClipGesture}
            onMoveClip={(clipId, candidateStart, targetTrackId, targetTrackType) => {
              const targets = collectSnapTargets(
                activeProjectRef.current.clips,
                clipId,
                playheadRef.current,
                activeProjectRef.current.beatMarkers,
                activeProjectRef.current.markers
              );
              const snapped = snapTime(candidateStart, targets, 12 / pixelsPerSecond, snapEnabled);
              setActiveProject((prev) => ({
                ...prev,
                clips: moveClipWithGroup(prev.clips, clipId, snapped, targetTrackId, targetTrackType),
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
              }));
            }}
            onOpenContextMenu={(e, clip) => setContextMenu({ x: e.clientX, y: e.clientY, clip })}
            onImportFiles={handleImportFiles}
            onDropStockHit={(hit, trackType, time) => void handleAddStockHit(hit, trackType, time)}
            onDropAssetId={handleDropAssetId}
            onDropTextPreset={(style, label, time) => handleAddTextPreset(style, label, time)}
            onDropSticker={(sticker, time) => handleAddSticker(sticker, time)}
            onDropEffect={(effectId, label, time) => handleAddEffect(effectId, label, time)}
            onQuickAddText={() => {
              setSidebarTab('text');
              if (isMobileViewport) setMobileSheet({ type: 'resource', tab: 'text' });
              else setLayoutPrefs((p) => ({ ...p, leftCollapsed: false }));
            }}
            onQuickAddAudio={() => {
              setSidebarTab('audio');
              if (isMobileViewport) setMobileSheet({ type: 'resource', tab: 'audio' });
              else setLayoutPrefs((p) => ({ ...p, leftCollapsed: false }));
            }}
            isRecordingVo={isRecordingVo}
            onQuickToggleRecordVo={handleToggleRecordVo}
            onAddMarkerAtPlayhead={() => handleAddMarker()}
            onSelectMarker={() => setSidebarTab('doc')}
          />
        </div>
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
          className="min-[700px]:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-xs flex flex-col justify-end"
          onClick={() => setMobileSheet(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="h-[68vh] bg-[#17191D] rounded-t-2xl border-t border-[#2E3138] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-4 pt-4 pb-2.5 border-b border-[#2E3138] flex items-center justify-between shrink-0 relative">
              <div className="w-10 h-1 rounded-full bg-[#2E3138] mx-auto absolute left-1/2 -translate-x-1/2 top-2" />
              <span className="text-sm font-semibold text-zinc-100">
                {mobileSheet.type === 'inspector'
                  ? 'Details'
                  : (
                      {
                        media: 'Media',
                        audio: 'Audio',
                        text: 'Text',
                        stickers: 'Stickers',
                        effects: 'Effects',
                        transitions: 'Transitions',
                        captions: 'Captions',
                        filters: 'Filters',
                        adjustment: 'Adjustment',
                        doc: 'Doc',
                      }[sidebarTab] || 'Media'
                    )}
              </span>
              <button
                type="button"
                onClick={() => setMobileSheet(null)}
                aria-label="Close drawer"
                className="w-8 h-8 flex items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-[#22252B]"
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
                  onAddSticker={handleAddSticker}
                  onImportSubtitles={handleImportSubtitles}
                  onGenerateSubtitles={handleGenerateSubtitles}
                  onExportSrt={handleExportSrt}
                  hasTextClips={hasTextClips}
                  onApplyFilter={handleApplyFilter}
                  onUpdateAdjustments={handleUpdateAdjustments}
                  onResetAdjustments={handleResetAdjustments}
                  onAddEffect={handleAddEffect}
                  onApplyTransition={handleApplyTransition}
                  activeFilter={activeFilter}
                  project={activeProject}
                  playheadTime={playheadTime}
                  selectedClip={selectedClip}
                  isRecordingVo={isRecordingVo}
                  voElapsedSec={voElapsedSec}
                  voLevel={voLevel}
                  playWhileRecording={playWhileRecording}
                  autoDuckOnVo={autoDuckOnVo}
                  onTogglePlayWhileRecording={() => setPlayWhileRecording((v) => !v)}
                  onToggleAutoDuckOnVo={() => setAutoDuckOnVo((v) => !v)}
                  onStartVoiceoverRecording={() => void handleStartVoiceoverRecording()}
                  onStopVoiceoverRecording={handleStopVoiceoverRecording}
                  onApplyKenBurns={handleApplyKenBurns}
                  onAddDocCard={handleAddDocCard}
                  onAddDocChart={handleAddDocChart}
                  onAddDocNewspaper={handleAddDocNewspaper}
                  onAddDocSplitCompare={handleAddDocSplitCompare}
                  onAddAnnotation={handleAddAnnotation}
                  onAddDocMap={handleAddDocMap}
                  onAddDocTimelineBar={handleAddDocTimelineBar}
                  onAddMarker={handleAddMarker}
                  onUpdateMarker={handleUpdateMarker}
                  onDeleteMarker={handleDeleteMarker}
                  onSeek={handleSeek}
                  onUpdateProjectNotes={handleUpdateProjectNotes}
                  onLoudnessMatchAll={() => void handleLoudnessMatchAll()}
                  onPreviewSilences={handlePreviewClipSilences}
                  onRemoveSilences={handleRemoveClipSilences}
                  compactMobile
                  uiLocale={uiLocale}
                />
              ) : (
                <InspectorPanel
                  project={activeProject}
                  playheadTime={playheadTime}
                  selectedClip={selectedClip}
                  selectedMedia={selectedMedia}
                  mediaAssets={mediaAssets}
                  selectedAnnotationId={selectedAnnotationId}
                  onSelectAnnotation={setSelectedAnnotationId}
                  onAddAnnotation={handleAddAnnotation}
                  onUpdateClip={handleUpdateClip}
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
                  onApplyJCutLCut={handleApplyJCutLCut}
                  onLoudnessMatchClip={(id) => void handleLoudnessMatchClip(id)}
                  onRemoveSilences={handleRemoveClipSilences}
                  onPreviewSilences={handlePreviewClipSilences}
                  onSeek={handleSeek}
                  compactMobile
                  uiLocale={uiLocale}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating Context Menu */}
      {activeView === 'editor' && (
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
          onSeparateAudio={() => {
            if (contextMenu) handleApplyJCutLCut(contextMenu.clip.id, 0, 0);
          }}
          onSetSpeed={handleSetClipSpeed}
          onToggleReverse={handleToggleClipReverse}
        />
      )}

      {/* Browser Video Export Modal */}
      {activeView === 'editor' && (
        <ExportModal
          isOpen={exportOpen}
          project={activeProject}
          mediaMap={mediaMap}
          elementCache={elementCacheRef.current}
          blobUrlMap={blobUrlMapRef.current}
          uiLocale={uiLocale}
          onChangeAspectRatio={handleChangeAspectRatio}
          onSaveExportSettings={(settings: ProjectExportSettings) =>
            commitProjectChange(
              (p) => ({
                ...p,
                exportSettings: settings,
                canvasResolution: settings.resolution,
                fps: settings.fps,
              }),
              false
            )
          }
          onClose={() => setExportOpen(false)}
        />
      )}

      {/* Global Quick Command Palette (Ctrl/Cmd + K) */}
      {activeView === 'editor' && (
        <CommandPalette
          isOpen={commandPaletteOpen}
          uiLocale={uiLocale}
          commands={commandItems}
          onClose={() => setCommandPaletteOpen(false)}
        />
      )}
      </>
      )}

      {/* Projects & Style Templates Modal */}
      <ProjectsModal
        isOpen={projectsOpen}
        initialTab={projectsModalTab}
        projects={projects}
        activeProjectId={activeProject.id}
        activeProject={activeProject}
        templates={styleTemplates}
        onClose={() => setProjectsOpen(false)}
        onSelectProject={(id) => handleHomeOpenProject(id)}
        onCreateProject={async (name) => {
          const fresh = createProjectWithDefaults(name);
          persistedProjectIdsRef.current.add(fresh.id);
          activeProjectRef.current = fresh;
          await saveProjectToDb(fresh);
          setProjects((prev) => [fresh, ...prev]);
          setIsPlaying(false);
          setPlayheadTime(0);
          setSelectedClipId(null);
          setPast([]);
          setFuture([]);
          setActiveProject(fresh);
          setActiveProjectId(fresh.id);
          setActiveView('editor');
          refreshStorageUsage();
          showToast(`Created "${name}"`);
        }}
        onDuplicateProject={(id) => void handleHomeDuplicateProject(id)}
        onDeleteProject={(id) => void handleHomeDeleteProject(id)}
        onSaveTemplate={(name) => void handleSaveStyleTemplate(name)}
        onApplyTemplate={handleApplyStyleTemplate}
        onRenameTemplate={(id, name) => void handleRenameStyleTemplate(id, name)}
        onDeleteTemplate={(id) => void handleDeleteStyleTemplate(id)}
        onSetDefaultTemplate={(id) => void handleSetDefaultStyleTemplate(id)}
        onCreateProjectFromTemplate={(tplId, projName) =>
          void handleCreateProjectFromTemplate(tplId, projName)
        }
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
            className="w-full max-w-md rounded-lg bg-[#17191D] border border-[#2E3138] shadow-2xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[#2E3138] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Keyboard Shortcuts</h2>
              <button
                type="button"
                onClick={() => setShortcutsOpen(false)}
                aria-label="Close shortcuts"
                className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-[#22252B] text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-1.5 text-xs max-h-[70vh] overflow-y-auto tc-scroll">
              {[
                ['Quick command palette', 'Ctrl / Cmd + K'],
                ['Play / Pause', 'Space'],
                ['Step 1 frame back / forward', '← / →'],
                ['Split clip at playhead', 'S  or  Ctrl / Cmd + B'],
                ['Zoom timeline in / out', '+ / -'],
                ['Delete selected clip', 'Delete / Backspace'],
                ['Undo / Redo', 'Ctrl / Cmd + Z / Shift + Z'],
                ['Copy / Cut / Paste', 'Ctrl / Cmd + C / X / V'],
                ['Duplicate clip', 'Ctrl / Cmd + D'],
                ['Separate audio track', 'Ctrl / Cmd + Shift + S'],
                ['Add timeline marker', 'M'],
                ['Export video', 'Ctrl / Cmd + E'],
                ['Toggle shortcuts help', '?'],
              ].map(([label, keys]) => (
                <div
                  key={label}
                  className="flex items-center justify-between py-1.5 border-b border-[#2E3138]/80 last:border-0"
                >
                  <span className="text-zinc-200">{label}</span>
                  <kbd className="px-2 py-0.5 rounded bg-[#22252B] border border-[#2E3138] font-mono-num text-[11px] text-[#00E5D1]">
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
          className="fixed bottom-16 min-[700px]:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-[#17191D] border border-[#00E5D1]/50 text-xs font-medium text-zinc-100 shadow-2xl pointer-events-none"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
