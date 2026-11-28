import {create} from 'zustand';
import {
  checkStorageQuota,
  createProjectInDb,
  db,
  getOrCreateSettings,
  loadProjectBundle,
  persistTimelineState,
  saveSettings,
  type StorageQuotaStatus,
} from '../db/database';
import {audioEngine} from '../engine/audioEngine';
import {previewCompositor} from '../engine/compositor';
import {revokeAllAssetObjectUrls, revokeAssetObjectUrl} from '../engine/mediaProcessor';
import type {
  ClipTextData,
  HistorySnapshot,
  KeyframeEasing,
  KeyframeProperty,
  MediaAsset,
  PreviewQuality,
  Project,
  SidebarSection,
  StickerShape,
  ThumbnailRecord,
  TimelineClip,
  TimelineMarker,
  TimelineTrack,
  ToastMessage,
  TrackType,
  TransitionType,
  UserSettings,
} from '../types/editor';
import {
  findKeyframeAtLocalTime,
  removeKeyframeInList,
  upsertKeyframeInList,
} from '../utils/keyframes';
import {createDefaultColor, createDefaultTransform, DEFAULT_SHORTCUTS} from '../utils/presets';
import type {SrtCue} from '../utils/srt';
import {clamp, uid} from '../utils/timecode';

export type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'error';

export interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
}

interface EditorState {
  screen: 'dashboard' | 'editor';
  project: Project | null;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  markers: TimelineMarker[];
  mediaAssets: MediaAsset[];
  thumbnails: Record<string, ThumbnailRecord>;

  selectedClipIds: string[];
  selectedTrackId: string | null;
  clipboardClips: TimelineClip[];

  activeSidebarSection: SidebarSection;
  drawerOpen: boolean;
  inspectorOpen: boolean;
  previewQuality: PreviewQuality;
  showSafeAreas: boolean;
  zoomPxPerSec: number;
  magneticSnap: boolean;
  currentTime: number;
  isPlaying: boolean;
  masterVolume: number;
  isMuted: boolean;

  saveStatus: SaveStatus;
  lastSavedAt: number | null;
  undoStack: HistorySnapshot[];
  redoStack: HistorySnapshot[];
  settings: UserSettings;
  storageQuota: StorageQuotaStatus;
  toasts: ToastMessage[];
  confirmDialog: ConfirmDialogState | null;

  // Lifecycle & persistence
  initializeApp: () => Promise<void>;
  refreshStorageQuota: () => Promise<void>;
  openProject: (projectId: string) => Promise<void>;
  createAndOpenProject: (params: {
    name: string;
    width: number;
    height: number;
    fps: Project['fps'];
    aspectRatio: Project['aspectRatio'];
  }) => Promise<void>;
  closeProjectToDashboard: () => Promise<void>;
  updateProjectMeta: (patch: Partial<Project>) => void;
  saveNow: () => Promise<void>;
  updateSettings: (patch: Partial<UserSettings>) => Promise<void>;

  // Notifications & dialogs
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  openConfirm: (dialog: ConfirmDialogState) => void;
  closeConfirm: () => void;

  // UI & transport controls
  setSidebarSection: (section: SidebarSection) => void;
  setDrawerOpen: (open: boolean) => void;
  setInspectorOpen: (open: boolean) => void;
  setPreviewQuality: (q: PreviewQuality) => void;
  setShowSafeAreas: (show: boolean) => void;
  setZoomPxPerSec: (px: number) => void;
  setMagneticSnap: (snap: boolean) => void;
  setCurrentTime: (t: number) => void;
  setIsPlaying: (playing: boolean) => void;
  setMasterVolume: (vol: number) => void;
  setIsMuted: (muted: boolean) => void;
  selectClips: (ids: string[], append?: boolean) => void;
  selectTrack: (id: string | null) => void;

  // Media management
  addImportedMedia: (assets: MediaAsset[], thumbs: ThumbnailRecord[]) => void;
  deleteUnusedMedia: () => Promise<number>;
  deleteMediaAsset: (assetId: string) => Promise<void>;

  // History
  undo: () => void;
  redo: () => void;

  // Timeline & clip actions
  addMediaClipToTimeline: (asset: MediaAsset, trackId?: string, startTime?: number) => void;
  addTextClipToTimeline: (textData: ClipTextData, name: string, yOffset?: number, startTime?: number) => void;
  addStickerClipToTimeline: (shape: StickerShape, name: string, primaryColor: string, secondaryColor: string, label?: string) => void;
  addAdjustmentLayerToTimeline: () => void;
  importSrtSubtitles: (cues: SrtCue[]) => void;
  applyTemplateLayout: (templateId: string) => void;

  moveClip: (clipId: string, newStartTime: number, newTrackId?: string, recordHistory?: boolean) => void;
  trimClipEdge: (clipId: string, edge: 'left' | 'right', newEdgeTime: number, recordHistory?: boolean) => void;
  commitHistoryCheckpoint: (label: string, beforeSnapshot?: HistorySnapshot) => void;
  captureSnapshot: (label: string) => HistorySnapshot;

  splitClipAtPlayhead: () => void;
  deleteSelectedClips: (ripple?: boolean) => void;
  duplicateSelectedClips: () => void;
  copySelectedClips: () => void;
  pasteClipsAtPlayhead: () => void;
  freezeFrameSelectedClip: () => void;
  detachAudioFromClip: (clipId: string) => void;
  replaceClipMedia: (clipId: string, asset: MediaAsset) => void;
  updateClip: (clipId: string, updater: (clip: TimelineClip) => TimelineClip, recordHistory?: boolean, label?: string) => void;
  toggleClipKeyframe: (clipId: string, property: KeyframeProperty, value: number, easing?: KeyframeEasing) => void;
  updateClipKeyframeEasing: (clipId: string, property: KeyframeProperty, easing: KeyframeEasing) => void;
  deleteClipKeyframe: (clipId: string, keyframeId: string) => void;
  applyTransitionToSelected: (type: TransitionType, position: 'in' | 'out' | 'both', duration?: number) => void;
  applyJunctionTransition: (leftClipId: string, rightClipId: string, type: TransitionType, duration?: number) => void;

  // Track actions
  addTrack: (type: TrackType) => void;
  updateTrack: (trackId: string, patch: Partial<TimelineTrack>) => void;
  reorderTrack: (trackId: string, direction: 'up' | 'down') => void;
  deleteTrack: (trackId: string) => void;

  // Markers
  addMarkerAtPlayhead: (label?: string) => void;
  deleteMarker: (markerId: string) => void;
}

let autosaveTimer: number | null = null;

function scheduleAutosave(getState: () => EditorState, setState: (partial: Partial<EditorState>) => void) {
  const {project, settings} = getState();
  if (!project) return;
  setState({saveStatus: 'unsaved'});
  if (!settings.autosaveEnabled) return;

  if (autosaveTimer !== null) window.clearTimeout(autosaveTimer);
  autosaveTimer = window.setTimeout(() => {
    void getState().saveNow();
  }, Math.max(800, settings.autosaveIntervalSec * 500));
}

function cloneSnapshot(tracks: TimelineTrack[], clips: TimelineClip[], markers: TimelineMarker[], label: string): HistorySnapshot {
  return {
    tracks: tracks.map((t) => ({...t})),
    clips: clips.map((c) => ({
      ...c,
      transform: {...c.transform},
      color: {...c.color},
      audio: {...c.audio},
      transition: {...c.transition},
      keyframes: c.keyframes ? c.keyframes.map((k) => ({...k})) : undefined,
      blendMode: c.blendMode,
      mask: c.mask ? {...c.mask} : undefined,
      chromaKey: c.chromaKey ? {...c.chromaKey} : undefined,
      textData: c.textData ? {...c.textData} : undefined,
      stickerData: c.stickerData ? {...c.stickerData} : undefined,
    })),
    markers: markers.map((m) => ({...m})),
    label,
    timestamp: Date.now(),
  };
}

export const useEditorStore = create<EditorState>((set, get) => ({
  screen: 'dashboard',
  project: null,
  tracks: [],
  clips: [],
  markers: [],
  mediaAssets: [],
  thumbnails: {},

  selectedClipIds: [],
  selectedTrackId: null,
  clipboardClips: [],

  activeSidebarSection: 'media',
  drawerOpen: true,
  inspectorOpen: true,
  previewQuality: 'full',
  showSafeAreas: false,
  zoomPxPerSec: 42,
  magneticSnap: true,
  currentTime: 0,
  isPlaying: false,
  masterVolume: 1,
  isMuted: false,

  saveStatus: 'saved',
  lastSavedAt: null,
  undoStack: [],
  redoStack: [],
  settings: {
    id: 'default',
    autosaveEnabled: true,
    autosaveIntervalSec: 4,
    defaultPreviewQuality: 'full',
    showSafeAreasByDefault: false,
    shortcuts: {...DEFAULT_SHORTCUTS},
  },
  storageQuota: {
    usageBytes: 0,
    quotaBytes: 0,
    percentUsed: 0,
    isLow: false,
    supported: false,
  },
  toasts: [],
  confirmDialog: null,

  initializeApp: async () => {
    const settings = await getOrCreateSettings();
    const quota = await checkStorageQuota();
    set({
      settings,
      previewQuality: settings.defaultPreviewQuality,
      showSafeAreas: settings.showSafeAreasByDefault,
      storageQuota: quota,
    });
    if (quota.isLow) {
      get().pushToast({
        type: 'warning',
        title: 'Browser storage is running low',
        description: 'Consider exporting backups or deleting unused media assets.',
      });
    }
  },

  refreshStorageQuota: async () => {
    const quota = await checkStorageQuota();
    set({storageQuota: quota});
  },

  openProject: async (projectId: string) => {
    audioEngine.stopAll();
    previewCompositor.dispose();
    revokeAllAssetObjectUrls();

    const bundle = await loadProjectBundle(projectId);
    const thumbMap: Record<string, ThumbnailRecord> = {};
    for (const th of bundle.thumbnails) thumbMap[th.mediaAssetId] = th;

    set({
      screen: 'editor',
      project: bundle.project,
      tracks: bundle.tracks,
      clips: bundle.clips,
      markers: bundle.markers,
      mediaAssets: bundle.mediaAssets,
      thumbnails: thumbMap,
      selectedClipIds: [],
      selectedTrackId: null,
      currentTime: 0,
      isPlaying: false,
      saveStatus: 'saved',
      lastSavedAt: bundle.project.updatedAt,
      undoStack: bundle.history?.undoStack ?? [],
      redoStack: bundle.history?.redoStack ?? [],
    });
  },

  createAndOpenProject: async (params) => {
    const proj = await createProjectInDb(params);
    await get().openProject(proj.id);
    await get().refreshStorageQuota();
  },

  closeProjectToDashboard: async () => {
    const {saveStatus, project} = get();
    if (project && saveStatus === 'unsaved') {
      await get().saveNow();
    }
    audioEngine.stopAll();
    audioEngine.clearCache();
    previewCompositor.dispose();
    revokeAllAssetObjectUrls();
    set({
      screen: 'dashboard',
      project: null,
      tracks: [],
      clips: [],
      markers: [],
      mediaAssets: [],
      thumbnails: {},
      selectedClipIds: [],
      isPlaying: false,
      currentTime: 0,
    });
    await get().refreshStorageQuota();
  },

  updateProjectMeta: (patch) => {
    const {project} = get();
    if (!project) return;
    set({project: {...project, ...patch, updatedAt: Date.now()}});
    scheduleAutosave(get, set);
  },

  saveNow: async () => {
    const {project, tracks, clips, markers, undoStack, redoStack} = get();
    if (!project) return;
    if (autosaveTimer !== null) {
      window.clearTimeout(autosaveTimer);
      autosaveTimer = null;
    }
    set({saveStatus: 'saving'});
    try {
      const updatedProject = {...project, updatedAt: Date.now()};
      await persistTimelineState({
        project: updatedProject,
        tracks,
        clips,
        markers,
        historyRecord: {
          id: project.id,
          projectId: project.id,
          undoStack: undoStack.slice(-50),
          redoStack: redoStack.slice(-50),
          updatedAt: Date.now(),
        },
      });
      set({
        project: updatedProject,
        saveStatus: 'saved',
        lastSavedAt: updatedProject.updatedAt,
      });
    } catch (err) {
      set({saveStatus: 'error'});
      get().pushToast({
        type: 'error',
        title: 'Save failed',
        description: err instanceof Error ? err.message : 'Unable to save project changes.',
      });
    }
  },

  updateSettings: async (patch) => {
    const merged = {...get().settings, ...patch};
    set({settings: merged});
    await saveSettings(merged);
  },

  pushToast: (toast) => {
    const id = uid();
    set((s) => ({toasts: [...s.toasts, {...toast, id}]}));
    window.setTimeout(() => {
      get().dismissToast(id);
    }, 5200);
  },

  dismissToast: (id) => {
    set((s) => ({toasts: s.toasts.filter((t) => t.id !== id)}));
  },

  openConfirm: (dialog) => set({confirmDialog: dialog}),
  closeConfirm: () => set({confirmDialog: null}),

  setSidebarSection: (activeSidebarSection) => set({activeSidebarSection, drawerOpen: true}),
  setDrawerOpen: (drawerOpen) => set({drawerOpen}),
  setInspectorOpen: (inspectorOpen) => set({inspectorOpen}),
  setPreviewQuality: (previewQuality) => set({previewQuality}),
  setShowSafeAreas: (showSafeAreas) => set({showSafeAreas}),
  setZoomPxPerSec: (px) => set({zoomPxPerSec: clamp(px, 8, 220)}),
  setMagneticSnap: (magneticSnap) => set({magneticSnap}),
  setCurrentTime: (t) => set({currentTime: Math.max(0, t)}),
  setIsPlaying: (isPlaying) => {
    if (!isPlaying) {
      audioEngine.stopAll();
      previewCompositor.pauseAllVideos();
    }
    set({isPlaying});
  },
  setMasterVolume: (vol) => {
    const clamped = clamp(vol, 0, 1);
    audioEngine.setMasterVolume(clamped, get().isMuted);
    set({masterVolume: clamped});
  },
  setIsMuted: (muted) => {
    audioEngine.setMasterVolume(get().masterVolume, muted);
    set({isMuted: muted});
  },
  selectClips: (ids, append = false) => {
    if (!append) {
      set({selectedClipIds: ids});
      return;
    }
    const existing = new Set(get().selectedClipIds);
    for (const id of ids) {
      if (existing.has(id)) existing.delete(id);
      else existing.add(id);
    }
    set({selectedClipIds: Array.from(existing)});
  },
  selectTrack: (selectedTrackId) => set({selectedTrackId}),

  addImportedMedia: (assets, thumbs) => {
    const thumbMap = {...get().thumbnails};
    for (const th of thumbs) thumbMap[th.mediaAssetId] = th;
    set((s) => ({
      mediaAssets: [...s.mediaAssets, ...assets],
      thumbnails: thumbMap,
    }));
    // Set project thumbnail from first visual asset if missing
    const proj = get().project;
    if (proj && !proj.thumbnailDataUrl && thumbs.length > 0 && thumbs[0].coverDataUrl) {
      get().updateProjectMeta({thumbnailDataUrl: thumbs[0].coverDataUrl});
    }
    void get().refreshStorageQuota();
  },

  deleteUnusedMedia: async () => {
    const {mediaAssets, clips} = get();
    const usedIds = new Set(clips.map((c) => c.mediaAssetId).filter(Boolean));
    const unused = mediaAssets.filter((m) => !usedIds.has(m.id));
    if (unused.length === 0) return 0;

    const unusedIds = unused.map((m) => m.id);
    await db.transaction('rw', db.mediaAssets, db.thumbnails, async () => {
      await db.mediaAssets.bulkDelete(unusedIds);
      await db.thumbnails.bulkDelete(unusedIds);
    });
    for (const id of unusedIds) revokeAssetObjectUrl(id);

    set((s) => {
      const nextThumbs = {...s.thumbnails};
      for (const id of unusedIds) delete nextThumbs[id];
      return {
        mediaAssets: s.mediaAssets.filter((m) => !unusedIds.includes(m.id)),
        thumbnails: nextThumbs,
      };
    });
    await get().refreshStorageQuota();
    return unused.length;
  },

  deleteMediaAsset: async (assetId) => {
    const {clips} = get();
    const inUse = clips.some((c) => c.mediaAssetId === assetId);
    if (inUse) {
      get().pushToast({
        type: 'warning',
        title: 'Media is in use',
        description: 'Remove clips referencing this asset from the timeline before deleting it.',
      });
      return;
    }
    await db.transaction('rw', db.mediaAssets, db.thumbnails, async () => {
      await db.mediaAssets.delete(assetId);
      await db.thumbnails.delete(assetId);
    });
    revokeAssetObjectUrl(assetId);
    set((s) => {
      const nextThumbs = {...s.thumbnails};
      delete nextThumbs[assetId];
      return {
        mediaAssets: s.mediaAssets.filter((m) => m.id !== assetId),
        thumbnails: nextThumbs,
      };
    });
    await get().refreshStorageQuota();
  },

  captureSnapshot: (label) => {
    const {tracks, clips, markers} = get();
    return cloneSnapshot(tracks, clips, markers, label);
  },

  commitHistoryCheckpoint: (label, beforeSnapshot) => {
    const snap = beforeSnapshot ?? get().captureSnapshot(label);
    set((s) => ({
      undoStack: [...s.undoStack.slice(-59), snap],
      redoStack: [],
    }));
    scheduleAutosave(get, set);
  },

  undo: () => {
    const {undoStack, tracks, clips, markers} = get();
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    const currentSnap = cloneSnapshot(tracks, clips, markers, prev.label);
    set((s) => ({
      tracks: prev.tracks,
      clips: prev.clips,
      markers: prev.markers,
      undoStack: s.undoStack.slice(0, -1),
      redoStack: [...s.redoStack.slice(-59), currentSnap],
      selectedClipIds: [],
    }));
    scheduleAutosave(get, set);
  },

  redo: () => {
    const {redoStack, tracks, clips, markers} = get();
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    const currentSnap = cloneSnapshot(tracks, clips, markers, next.label);
    set((s) => ({
      tracks: next.tracks,
      clips: next.clips,
      markers: next.markers,
      redoStack: s.redoStack.slice(0, -1),
      undoStack: [...s.undoStack.slice(-59), currentSnap],
      selectedClipIds: [],
    }));
    scheduleAutosave(get, set);
  },

  addMediaClipToTimeline: (asset, trackId, startTime) => {
    const {project, tracks, clips, currentTime} = get();
    if (!project) return;

    let targetTrack = trackId ? tracks.find((t) => t.id === trackId) : undefined;
    if (!targetTrack) {
      if (asset.type === 'audio') {
        targetTrack = tracks.find((t) => t.type === 'audio' && !t.locked) ?? tracks.find((t) => t.type === 'audio');
      } else {
        targetTrack =
          tracks.find((t) => t.type === 'video' && !t.locked) ??
          tracks.find((t) => t.type === 'overlay' && !t.locked);
      }
    }
    if (!targetTrack) return;
    if (targetTrack.locked) {
      get().pushToast({type: 'warning', title: `${targetTrack.name} is locked`});
      return;
    }

    const before = get().captureSnapshot('Add clip');
    let insertStart = startTime;
    if (insertStart === undefined) {
      const trackClips = clips.filter((c) => c.trackId === targetTrack!.id);
      const trackEnd = trackClips.reduce((acc, c) => Math.max(acc, c.startTime + c.duration), 0);
      insertStart = targetTrack.type === 'video' ? trackEnd : currentTime;
    }

    const dur = Math.max(0.5, asset.duration || 5);
    const clip: TimelineClip = {
      id: uid(),
      projectId: project.id,
      trackId: targetTrack.id,
      mediaAssetId: asset.id,
      kind: asset.type,
      name: asset.name,
      startTime: Math.max(0, insertStart),
      duration: dur,
      sourceStart: 0,
      sourceEnd: dur,
      sourceDuration: dur,
      speed: 1,
      reversed: false,
      transform: createDefaultTransform(),
      color: createDefaultColor(),
      audio: {volume: 1, fadeIn: 0, fadeOut: 0, muted: false, effect: 'none'},
      transition: {inType: 'none', inDuration: 0.5, outType: 'none', outDuration: 0.5},
    };

    set((s) => ({
      clips: [...s.clips, clip],
      selectedClipIds: [clip.id],
      undoStack: [...s.undoStack.slice(-59), before],
      redoStack: [],
    }));
    scheduleAutosave(get, set);
  },

  addTextClipToTimeline: (textData, name, yOffset = 0, startTime) => {
    const {project, tracks, currentTime} = get();
    if (!project) return;
    const textTrack =
      tracks.find((t) => t.type === 'text' && !t.locked) ??
      tracks.find((t) => t.type === 'overlay' && !t.locked);
    if (!textTrack) return;

    const before = get().captureSnapshot('Add text');
    const transform = createDefaultTransform();
    transform.y = yOffset;

    const clip: TimelineClip = {
      id: uid(),
      projectId: project.id,
      trackId: textTrack.id,
      kind: 'text',
      name,
      startTime: startTime ?? currentTime,
      duration: 4,
      sourceStart: 0,
      sourceEnd: 4,
      sourceDuration: 4,
      speed: 1,
      reversed: false,
      transform,
      color: createDefaultColor(),
      audio: {volume: 1, fadeIn: 0, fadeOut: 0, muted: false, effect: 'none'},
      transition: {inType: 'none', inDuration: 0.4, outType: 'none', outDuration: 0.4},
      textData: {...textData},
    };

    set((s) => ({
      clips: [...s.clips, clip],
      selectedClipIds: [clip.id],
      undoStack: [...s.undoStack.slice(-59), before],
      redoStack: [],
    }));
    scheduleAutosave(get, set);
  },

  addStickerClipToTimeline: (shape, name, primaryColor, secondaryColor, label) => {
    const {project, tracks, currentTime} = get();
    if (!project) return;
    const overlayTrack =
      tracks.find((t) => t.type === 'overlay' && !t.locked) ??
      tracks.find((t) => t.type === 'text' && !t.locked);
    if (!overlayTrack) return;

    const before = get().captureSnapshot('Add sticker');
    const clip: TimelineClip = {
      id: uid(),
      projectId: project.id,
      trackId: overlayTrack.id,
      kind: 'sticker',
      name,
      startTime: currentTime,
      duration: 3.5,
      sourceStart: 0,
      sourceEnd: 3.5,
      sourceDuration: 3.5,
      speed: 1,
      reversed: false,
      transform: createDefaultTransform(),
      color: createDefaultColor(),
      audio: {volume: 1, fadeIn: 0, fadeOut: 0, muted: false, effect: 'none'},
      transition: {inType: 'fade', inDuration: 0.25, outType: 'fade', outDuration: 0.25},
      stickerData: {shape, primaryColor, secondaryColor, label},
    };

    set((s) => ({
      clips: [...s.clips, clip],
      selectedClipIds: [clip.id],
      undoStack: [...s.undoStack.slice(-59), before],
      redoStack: [],
    }));
    scheduleAutosave(get, set);
  },

  addAdjustmentLayerToTimeline: () => {
    const {project, tracks, currentTime} = get();
    if (!project) return;
    const targetTrack =
      tracks.find((t) => t.type === 'overlay' && !t.locked) ??
      tracks.find((t) => t.type === 'video' && !t.locked);
    if (!targetTrack) return;

    const before = get().captureSnapshot('Add adjustment layer');
    const clip: TimelineClip = {
      id: uid(),
      projectId: project.id,
      trackId: targetTrack.id,
      kind: 'adjustment',
      name: 'Adjustment Layer',
      startTime: currentTime,
      duration: 5,
      sourceStart: 0,
      sourceEnd: 5,
      sourceDuration: 5,
      speed: 1,
      reversed: false,
      transform: createDefaultTransform(),
      color: createDefaultColor(),
      audio: {volume: 1, fadeIn: 0, fadeOut: 0, muted: true, effect: 'none'},
      transition: {inType: 'none', inDuration: 0.4, outType: 'none', outDuration: 0.4},
    };

    set((s) => ({
      clips: [...s.clips, clip],
      selectedClipIds: [clip.id],
      undoStack: [...s.undoStack.slice(-59), before],
      redoStack: [],
    }));
    scheduleAutosave(get, set);
    get().pushToast({type: 'success', title: 'Adjustment layer added to timeline'});
  },

  importSrtSubtitles: (cues) => {
    const {project, tracks} = get();
    if (!project || cues.length === 0) return;
    let textTrack = tracks.find((t) => t.type === 'text' && !t.locked);
    let nextTracks = tracks;
    if (!textTrack) {
      const count = tracks.filter((t) => t.type === 'text').length + 1;
      textTrack = {
        id: uid(),
        projectId: project.id,
        type: 'text',
        name: `Text ${count}`,
        order: 0,
        height: 52,
        locked: false,
        hidden: false,
        muted: false,
        volume: 1,
      };
      nextTracks = [textTrack, ...tracks].map((t, idx) => ({...t, order: idx}));
    }

    const before = get().captureSnapshot('Import SRT subtitles');
    const importedClips: TimelineClip[] = cues.map((cue, idx) => {
      const hasBengali = /[\u0980-\u09FF]/.test(cue.text);
      const tf = createDefaultTransform();
      tf.y = 380;
      return {
        id: uid(),
        projectId: project.id,
        trackId: textTrack!.id,
        kind: 'text',
        name: `Subtitle ${idx + 1}`,
        startTime: cue.startTime,
        duration: Math.max(0.25, Number((cue.endTime - cue.startTime).toFixed(3))),
        sourceStart: 0,
        sourceEnd: Math.max(0.25, cue.endTime - cue.startTime),
        sourceDuration: Math.max(0.25, cue.endTime - cue.startTime),
        speed: 1,
        reversed: false,
        transform: tf,
        color: createDefaultColor(),
        audio: {volume: 1, fadeIn: 0, fadeOut: 0, muted: true, effect: 'none'},
        transition: {inType: 'none', inDuration: 0.2, outType: 'none', outDuration: 0.2},
        textData: {
          content: cue.text,
          fontFamily: hasBengali ? 'Noto Sans Bengali' : 'DM Sans',
          fontSize: 38,
          fontWeight: '600',
          color: '#FFFFFF',
          align: 'center',
          letterSpacing: 0,
          lineHeight: 1.3,
          strokeColor: '#000000',
          strokeWidth: 3,
          shadowColor: 'rgba(0,0,0,0.85)',
          shadowBlur: 8,
          backgroundColor: '#0B0C10',
          backgroundOpacity: 0.72,
          animationIn: 'fade',
          animationOut: 'fade',
          animationDuration: 0.15,
        },
      };
    });

    set((s) => ({
      tracks: nextTracks,
      clips: [...s.clips, ...importedClips],
      selectedClipIds: importedClips.length > 0 ? [importedClips[0].id] : s.selectedClipIds,
      undoStack: [...s.undoStack.slice(-59), before],
      redoStack: [],
    }));
    scheduleAutosave(get, set);
    get().pushToast({type: 'success', title: `Imported ${importedClips.length} subtitles`});
  },

  applyTemplateLayout: (templateId) => {
    const {project, tracks} = get();
    if (!project) return;
    const textTrack = tracks.find((t) => t.type === 'text') ?? tracks[0];
    if (!textTrack) return;
    const before = get().captureSnapshot('Apply template');

    const titleClip: TimelineClip = {
      id: uid(),
      projectId: project.id,
      trackId: textTrack.id,
      kind: 'text',
      name: templateId === 'reel-hook' ? 'Hook Headline' : 'Opening Title',
      startTime: 0,
      duration: 3.5,
      sourceStart: 0,
      sourceEnd: 3.5,
      sourceDuration: 3.5,
      speed: 1,
      reversed: false,
      transform: {...createDefaultTransform(), y: templateId === 'lower-third-pack' ? 320 : 0},
      color: createDefaultColor(),
      audio: {volume: 1, fadeIn: 0, fadeOut: 0, muted: false, effect: 'none'},
      transition: {inType: 'none', inDuration: 0.4, outType: 'none', outDuration: 0.4},
      textData: {
        content:
          templateId === 'reel-hook'
            ? '3 THINGS TO KNOW'
            : templateId === 'lower-third-pack'
            ? 'HOST NAME · EPISODE 01'
            : 'CHAPTER ONE',
        fontFamily: 'Plus Jakarta Sans',
        fontSize: templateId === 'lower-third-pack' ? 36 : 76,
        fontWeight: '700',
        color: '#FFFFFF',
        align: 'center',
        letterSpacing: 2,
        lineHeight: 1.15,
        strokeColor: '#000000',
        strokeWidth: 0,
        shadowColor: 'rgba(0,0,0,0.65)',
        shadowBlur: 12,
        backgroundColor: templateId === 'lower-third-pack' ? '#6D5DFB' : '#0B0C10',
        backgroundOpacity: templateId === 'lower-third-pack' ? 0.92 : 0.45,
        animationIn: 'slide-up',
        animationOut: 'fade',
        animationDuration: 0.4,
      },
    };

    set((s) => ({
      clips: [...s.clips, titleClip],
      selectedClipIds: [titleClip.id],
      undoStack: [...s.undoStack.slice(-59), before],
      redoStack: [],
    }));
    scheduleAutosave(get, set);
    get().pushToast({type: 'success', title: 'Template applied to timeline'});
  },

  moveClip: (clipId, newStartTime, newTrackId, recordHistory = false) => {
    const {tracks, clips} = get();
    const targetClip = clips.find((c) => c.id === clipId);
    if (!targetClip) return;
    const currentTrack = tracks.find((t) => t.id === targetClip.trackId);
    if (currentTrack?.locked) return;

    let finalTrackId = targetClip.trackId;
    if (newTrackId && newTrackId !== targetClip.trackId) {
      const destTrack = tracks.find((t) => t.id === newTrackId);
      const isCompatible =
        destTrack &&
        !destTrack.locked &&
        ((targetClip.kind === 'audio' && destTrack.type === 'audio') ||
          (targetClip.kind !== 'audio' && destTrack.type !== 'audio'));
      if (isCompatible) {
        finalTrackId = newTrackId;
      }
    }

    const before = recordHistory ? get().captureSnapshot('Move clip') : undefined;
    set((s) => ({
      clips: s.clips.map((c) =>
        c.id === clipId
          ? {
              ...c,
              startTime: Math.max(0, Number(newStartTime.toFixed(3))),
              trackId: finalTrackId,
            }
          : c
      ),
      ...(before ? {undoStack: [...s.undoStack.slice(-59), before], redoStack: []} : {}),
    }));
    if (recordHistory) scheduleAutosave(get, set);
  },

  trimClipEdge: (clipId, edge, newEdgeTime, recordHistory = false) => {
    const before = recordHistory ? get().captureSnapshot('Trim clip') : undefined;
    set((s) => ({
      clips: s.clips.map((c) => {
        if (c.id !== clipId) return c;
        const speed = Math.max(0.25, c.speed);
        const minDur = 0.2;

        if (edge === 'left') {
          const maxStart = c.startTime + c.duration - minDur;
          let clampedStart = clamp(newEdgeTime, 0, maxStart);
          const delta = clampedStart - c.startTime;
          let nextSourceStart = c.sourceStart + delta * speed;
          if ((c.kind === 'video' || c.kind === 'audio') && nextSourceStart < 0) {
            clampedStart = c.startTime - c.sourceStart / speed;
            nextSourceStart = 0;
          }
          const nextDur = Math.max(minDur, c.startTime + c.duration - clampedStart);
          return {
            ...c,
            startTime: Number(clampedStart.toFixed(3)),
            duration: Number(nextDur.toFixed(3)),
            sourceStart: Number(Math.max(0, nextSourceStart).toFixed(3)),
          };
        } else {
          const maxTimelineDur =
            c.kind === 'video' || c.kind === 'audio'
              ? Math.max(minDur, (c.sourceDuration - c.sourceStart) / speed)
              : 3600;
          const nextDur = clamp(newEdgeTime - c.startTime, minDur, maxTimelineDur);
          const nextSourceEnd = Math.min(c.sourceDuration, c.sourceStart + nextDur * speed);
          return {
            ...c,
            duration: Number(nextDur.toFixed(3)),
            sourceEnd: Number(nextSourceEnd.toFixed(3)),
          };
        }
      }),
      ...(before ? {undoStack: [...s.undoStack.slice(-59), before], redoStack: []} : {}),
    }));
    if (recordHistory) scheduleAutosave(get, set);
  },

  splitClipAtPlayhead: () => {
    const {clips, tracks, currentTime, selectedClipIds} = get();
    const trackMap = new Map(tracks.map((t) => [t.id, t]));
    const candidates = clips.filter((c) => {
      const tr = trackMap.get(c.trackId);
      if (tr?.locked) return false;
      const inRange = currentTime > c.startTime + 0.08 && currentTime < c.startTime + c.duration - 0.08;
      if (!inRange) return false;
      return selectedClipIds.length === 0 || selectedClipIds.includes(c.id);
    });

    if (candidates.length === 0) {
      get().pushToast({
        type: 'info',
        title: 'Nothing to split here',
        description: 'Place the playhead inside a clip (away from its edges) to split.',
      });
      return;
    }

    const before = get().captureSnapshot('Split clip');
    const nextClips: TimelineClip[] = [];
    const newSelections: string[] = [];

    for (const c of clips) {
      const hit = candidates.some((cand) => cand.id === c.id);
      if (!hit) {
        nextClips.push(c);
        continue;
      }

      const leftDur = Number((currentTime - c.startTime).toFixed(3));
      const rightDur = Number((c.duration - leftDur).toFixed(3));
      const splitSourceTime = Number((c.sourceStart + leftDur * c.speed).toFixed(3));

      const leftKfs = (c.keyframes ?? [])
        .filter((k) => k.time <= leftDur)
        .map((k) => ({...k}));
      const rightKfs = (c.keyframes ?? [])
        .filter((k) => k.time >= leftDur)
        .map((k) => ({...k, id: uid(), time: Number((k.time - leftDur).toFixed(3))}));

      const leftClip: TimelineClip = {
        ...c,
        duration: leftDur,
        sourceEnd: splitSourceTime,
        transition: {...c.transition, outType: 'none'},
        keyframes: leftKfs.length > 0 ? leftKfs : undefined,
      };
      const rightId = uid();
      const rightClip: TimelineClip = {
        ...c,
        id: rightId,
        startTime: Number(currentTime.toFixed(3)),
        duration: rightDur,
        sourceStart: splitSourceTime,
        transform: {...c.transform},
        color: {...c.color},
        audio: {...c.audio},
        transition: {...c.transition, inType: 'none'},
        keyframes: rightKfs.length > 0 ? rightKfs : undefined,
        blendMode: c.blendMode,
        mask: c.mask ? {...c.mask} : undefined,
        chromaKey: c.chromaKey ? {...c.chromaKey} : undefined,
        textData: c.textData ? {...c.textData} : undefined,
        stickerData: c.stickerData ? {...c.stickerData} : undefined,
      };
      nextClips.push(leftClip, rightClip);
      newSelections.push(rightId);
    }

    set((s) => ({
      clips: nextClips,
      selectedClipIds: newSelections,
      undoStack: [...s.undoStack.slice(-59), before],
      redoStack: [],
    }));
    scheduleAutosave(get, set);
  },

  deleteSelectedClips: (ripple = false) => {
    const {selectedClipIds, clips, tracks} = get();
    if (selectedClipIds.length === 0) return;
    const trackMap = new Map(tracks.map((t) => [t.id, t]));
    const deletable = clips.filter((c) => selectedClipIds.includes(c.id) && !trackMap.get(c.trackId)?.locked);
    if (deletable.length === 0) return;

    const before = get().captureSnapshot(ripple ? 'Ripple delete' : 'Delete clips');
    const delIds = new Set(deletable.map((c) => c.id));
    let remaining = clips.filter((c) => !delIds.has(c.id));

    if (ripple) {
      // Shift later clips on the same tracks backward by deleted clip durations
      for (const del of deletable.sort((a, b) => b.startTime - a.startTime)) {
        remaining = remaining.map((c) =>
          c.trackId === del.trackId && c.startTime >= del.startTime
            ? {...c, startTime: Math.max(0, Number((c.startTime - del.duration).toFixed(3)))}
            : c
        );
      }
    }

    set((s) => ({
      clips: remaining,
      selectedClipIds: [],
      undoStack: [...s.undoStack.slice(-59), before],
      redoStack: [],
    }));
    scheduleAutosave(get, set);
  },

  duplicateSelectedClips: () => {
    const {selectedClipIds, clips} = get();
    if (selectedClipIds.length === 0) return;
    const targets = clips.filter((c) => selectedClipIds.includes(c.id));
    if (targets.length === 0) return;

    const before = get().captureSnapshot('Duplicate clips');
    const newIds: string[] = [];
    const copies = targets.map((c) => {
      const id = uid();
      newIds.push(id);
      return {
        ...c,
        id,
        name: `${c.name} (Copy)`,
        startTime: Number((c.startTime + c.duration).toFixed(3)),
        transform: {...c.transform},
        color: {...c.color},
        audio: {...c.audio},
        transition: {...c.transition},
        keyframes: c.keyframes ? c.keyframes.map((k) => ({...k, id: uid()})) : undefined,
        blendMode: c.blendMode,
        mask: c.mask ? {...c.mask} : undefined,
        chromaKey: c.chromaKey ? {...c.chromaKey} : undefined,
        textData: c.textData ? {...c.textData} : undefined,
        stickerData: c.stickerData ? {...c.stickerData} : undefined,
      };
    });

    set((s) => ({
      clips: [...s.clips, ...copies],
      selectedClipIds: newIds,
      undoStack: [...s.undoStack.slice(-59), before],
      redoStack: [],
    }));
    scheduleAutosave(get, set);
  },

  copySelectedClips: () => {
    const {selectedClipIds, clips} = get();
    const targets = clips.filter((c) => selectedClipIds.includes(c.id));
    if (targets.length === 0) return;
    set({clipboardClips: targets});
    get().pushToast({type: 'info', title: `Copied ${targets.length} clip${targets.length > 1 ? 's' : ''}`});
  },

  pasteClipsAtPlayhead: () => {
    const {clipboardClips, currentTime} = get();
    if (clipboardClips.length === 0) return;

    const before = get().captureSnapshot('Paste clips');
    const minStart = Math.min(...clipboardClips.map((c) => c.startTime));
    const newIds: string[] = [];
    const pasted = clipboardClips.map((c) => {
      const id = uid();
      newIds.push(id);
      return {
        ...c,
        id,
        startTime: Number((currentTime + (c.startTime - minStart)).toFixed(3)),
        transform: {...c.transform},
        color: {...c.color},
        audio: {...c.audio},
        transition: {...c.transition},
        keyframes: c.keyframes ? c.keyframes.map((k) => ({...k, id: uid()})) : undefined,
        blendMode: c.blendMode,
        mask: c.mask ? {...c.mask} : undefined,
        chromaKey: c.chromaKey ? {...c.chromaKey} : undefined,
        textData: c.textData ? {...c.textData} : undefined,
        stickerData: c.stickerData ? {...c.stickerData} : undefined,
      };
    });

    set((s) => ({
      clips: [...s.clips, ...pasted],
      selectedClipIds: newIds,
      undoStack: [...s.undoStack.slice(-59), before],
      redoStack: [],
    }));
    scheduleAutosave(get, set);
  },

  freezeFrameSelectedClip: () => {
    const {selectedClipIds, clips, currentTime} = get();
    const target = clips.find((c) => selectedClipIds.includes(c.id) && c.kind === 'video');
    if (!target) {
      get().pushToast({type: 'info', title: 'Select a video clip first to freeze a frame'});
      return;
    }
    const before = get().captureSnapshot('Freeze frame');
    const offset = clamp(currentTime - target.startTime, 0, target.duration);
    const sourceTime = clamp(target.sourceStart + offset * target.speed, 0, target.sourceDuration);
    const frozenId = uid();
    const frozenClip: TimelineClip = {
      ...target,
      id: frozenId,
      name: `${target.name} (Freeze)`,
      startTime: Number((target.startTime + target.duration).toFixed(3)),
      duration: 3,
      freezeFrameAt: sourceTime,
      audio: {...target.audio, muted: true},
      transform: {...target.transform},
      color: {...target.color},
      transition: {inType: 'none', inDuration: 0.4, outType: 'none', outDuration: 0.4},
    };

    set((s) => ({
      clips: [...s.clips, frozenClip],
      selectedClipIds: [frozenId],
      undoStack: [...s.undoStack.slice(-59), before],
      redoStack: [],
    }));
    scheduleAutosave(get, set);
    get().pushToast({type: 'success', title: '3s Freeze frame inserted after clip'});
  },

  replaceClipMedia: (clipId, asset) => {
    const before = get().captureSnapshot('Replace clip media');
    const dur = Math.max(0.5, asset.duration || 5);
    set((s) => ({
      clips: s.clips.map((c) =>
        c.id === clipId
          ? {
              ...c,
              mediaAssetId: asset.id,
              kind: asset.type,
              name: asset.name,
              sourceStart: 0,
              sourceDuration: dur,
              sourceEnd: Math.min(dur, c.duration * c.speed),
              duration: asset.type === 'image' ? c.duration : Math.min(c.duration, dur / c.speed),
              freezeFrameAt: undefined,
            }
          : c
      ),
      undoStack: [...s.undoStack.slice(-59), before],
      redoStack: [],
    }));
    scheduleAutosave(get, set);
  },

  updateClip: (clipId, updater, recordHistory = true, label = 'Edit clip') => {
    const before = recordHistory ? get().captureSnapshot(label) : undefined;
    set((s) => ({
      clips: s.clips.map((c) => (c.id === clipId ? updater(c) : c)),
      ...(before ? {undoStack: [...s.undoStack.slice(-59), before], redoStack: []} : {}),
    }));
    scheduleAutosave(get, set);
  },

  detachAudioFromClip: (clipId) => {
    const {project, tracks, clips, mediaAssets} = get();
    if (!project) return;
    const videoClip = clips.find((c) => c.id === clipId && c.kind === 'video');
    if (!videoClip || !videoClip.mediaAssetId) return;

    const before = get().captureSnapshot('Detach audio');
    let audioTrack = tracks.find((t) => t.type === 'audio' && !t.locked);
    let nextTracks = tracks;
    if (!audioTrack) {
      const count = tracks.filter((t) => t.type === 'audio').length + 1;
      audioTrack = {
        id: uid(),
        projectId: project.id,
        type: 'audio',
        name: `Audio ${count}`,
        order: tracks.length,
        height: 44,
        locked: false,
        hidden: false,
        muted: false,
        volume: 1,
      };
      nextTracks = [...tracks, audioTrack].map((t, idx) => ({...t, order: idx}));
    }

    const asset = mediaAssets.find((m) => m.id === videoClip.mediaAssetId);
    const volKfs = (videoClip.keyframes ?? [])
      .filter((k) => k.property === 'volume')
      .map((k) => ({...k, id: uid()}));

    const audioClipId = uid();
    const audioClip: TimelineClip = {
      id: audioClipId,
      projectId: project.id,
      trackId: audioTrack.id,
      mediaAssetId: videoClip.mediaAssetId,
      kind: 'audio',
      name: `${asset?.name ?? videoClip.name} (Audio)`,
      startTime: videoClip.startTime,
      duration: videoClip.duration,
      sourceStart: videoClip.sourceStart,
      sourceEnd: videoClip.sourceEnd,
      sourceDuration: videoClip.sourceDuration,
      speed: videoClip.speed,
      reversed: false,
      transform: createDefaultTransform(),
      color: createDefaultColor(),
      audio: {...videoClip.audio, muted: false},
      transition: {inType: 'none', inDuration: 0.4, outType: 'none', outDuration: 0.4},
      keyframes: volKfs.length > 0 ? volKfs : undefined,
    };

    set((s) => ({
      tracks: nextTracks,
      clips: [
        ...s.clips.map((c) =>
          c.id === clipId ? {...c, audio: {...c.audio, muted: true}} : c
        ),
        audioClip,
      ],
      selectedClipIds: [audioClipId],
      undoStack: [...s.undoStack.slice(-59), before],
      redoStack: [],
    }));
    scheduleAutosave(get, set);
    get().pushToast({type: 'success', title: 'Audio detached to audio track'});
  },

  toggleClipKeyframe: (clipId, property, value, easing = 'ease-in-out') => {
    const {clips, currentTime} = get();
    const target = clips.find((c) => c.id === clipId);
    if (!target) return;
    const localTime = clamp(currentTime - target.startTime, 0, target.duration);
    const existing = findKeyframeAtLocalTime(target, property, localTime);
    const before = get().captureSnapshot(existing ? 'Remove keyframe' : 'Add keyframe');

    set((s) => ({
      clips: s.clips.map((c) => {
        if (c.id !== clipId) return c;
        const nextKfs = existing
          ? removeKeyframeInList(c.keyframes, existing.id)
          : upsertKeyframeInList(c.keyframes, property, localTime, value, easing);
        return {...c, keyframes: nextKfs.length > 0 ? nextKfs : undefined};
      }),
      undoStack: [...s.undoStack.slice(-59), before],
      redoStack: [],
    }));
    scheduleAutosave(get, set);
  },

  updateClipKeyframeEasing: (clipId, property, easing) => {
    const {clips, currentTime} = get();
    const target = clips.find((c) => c.id === clipId);
    if (!target) return;
    const localTime = clamp(currentTime - target.startTime, 0, target.duration);
    const existing = findKeyframeAtLocalTime(target, property, localTime);
    if (!existing) return;

    const before = get().captureSnapshot('Keyframe easing');
    set((s) => ({
      clips: s.clips.map((c) =>
        c.id === clipId
          ? {
              ...c,
              keyframes: c.keyframes?.map((k) => (k.id === existing.id ? {...k, easing} : k)),
            }
          : c
      ),
      undoStack: [...s.undoStack.slice(-59), before],
      redoStack: [],
    }));
    scheduleAutosave(get, set);
  },

  deleteClipKeyframe: (clipId, keyframeId) => {
    const before = get().captureSnapshot('Delete keyframe');
    set((s) => ({
      clips: s.clips.map((c) => {
        if (c.id !== clipId) return c;
        const nextKfs = removeKeyframeInList(c.keyframes, keyframeId);
        return {...c, keyframes: nextKfs.length > 0 ? nextKfs : undefined};
      }),
      undoStack: [...s.undoStack.slice(-59), before],
      redoStack: [],
    }));
    scheduleAutosave(get, set);
  },

  applyTransitionToSelected: (type, position, duration = 0.6) => {
    const {selectedClipIds, clips} = get();
    if (selectedClipIds.length === 0) {
      get().pushToast({type: 'info', title: 'Select a clip on the timeline to apply a transition'});
      return;
    }
    const before = get().captureSnapshot('Apply transition');
    set((s) => ({
      clips: s.clips.map((c) => {
        if (!selectedClipIds.includes(c.id)) return c;
        const safeDur = Math.min(duration, Math.max(0.15, c.duration * 0.45));
        return {
          ...c,
          transition: {
            inType: position === 'in' || position === 'both' ? type : c.transition.inType,
            inDuration: position === 'in' || position === 'both' ? safeDur : c.transition.inDuration,
            outType: position === 'out' || position === 'both' ? type : c.transition.outType,
            outDuration: position === 'out' || position === 'both' ? safeDur : c.transition.outDuration,
          },
        };
      }),
      undoStack: [...s.undoStack.slice(-59), before],
      redoStack: [],
    }));
    scheduleAutosave(get, set);
  },

  applyJunctionTransition: (leftClipId, rightClipId, type, duration = 0.6) => {
    const {clips} = get();
    const left = clips.find((c) => c.id === leftClipId);
    const right = clips.find((c) => c.id === rightClipId);
    if (!left || !right) return;
    const before = get().captureSnapshot('Junction transition');
    const halfDur = Math.min(duration / 2, Math.max(0.15, left.duration * 0.45), Math.max(0.15, right.duration * 0.45));

    set((s) => ({
      clips: s.clips.map((c) => {
        if (c.id === leftClipId) {
          return {
            ...c,
            transition: {
              ...c.transition,
              outType: type,
              outDuration: halfDur,
            },
          };
        }
        if (c.id === rightClipId) {
          return {
            ...c,
            transition: {
              ...c.transition,
              inType: type,
              inDuration: halfDur,
            },
          };
        }
        return c;
      }),
      undoStack: [...s.undoStack.slice(-59), before],
      redoStack: [],
    }));
    scheduleAutosave(get, set);
  },

  addTrack: (type) => {
    const {project, tracks} = get();
    if (!project) return;
    const before = get().captureSnapshot('Add track');
    const count = tracks.filter((t) => t.type === type).length + 1;
    const labelMap: Record<TrackType, string> = {
      video: 'Video',
      overlay: 'Overlay',
      text: 'Text',
      audio: 'Audio',
    };
    const newTrack: TimelineTrack = {
      id: uid(),
      projectId: project.id,
      type,
      name: `${labelMap[type]} ${count}`,
      order: type === 'audio' ? tracks.length : 0,
      height: type === 'video' ? 68 : 52,
      locked: false,
      hidden: false,
      muted: false,
      volume: 1,
    };
    const nextTracks =
      type === 'audio'
        ? [...tracks, newTrack].map((t, idx) => ({...t, order: idx}))
        : [newTrack, ...tracks].map((t, idx) => ({...t, order: idx}));
    set((s) => ({
      tracks: nextTracks,
      undoStack: [...s.undoStack.slice(-59), before],
      redoStack: [],
    }));
    scheduleAutosave(get, set);
  },

  updateTrack: (trackId, patch) => {
    set((s) => ({
      tracks: s.tracks.map((t) => (t.id === trackId ? {...t, ...patch} : t)),
    }));
    scheduleAutosave(get, set);
  },

  reorderTrack: (trackId, direction) => {
    const {tracks} = get();
    const sorted = [...tracks].sort((a, b) => a.order - b.order);
    const idx = sorted.findIndex((t) => t.id === trackId);
    if (idx < 0) return;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= sorted.length) return;
    const before = get().captureSnapshot('Reorder tracks');
    const copy = [...sorted];
    const [moved] = copy.splice(idx, 1);
    copy.splice(swapIdx, 0, moved);
    const normalized = copy.map((t, i) => ({...t, order: i}));
    set((s) => ({
      tracks: normalized,
      undoStack: [...s.undoStack.slice(-59), before],
      redoStack: [],
    }));
    scheduleAutosave(get, set);
  },

  deleteTrack: (trackId) => {
    const {tracks} = get();
    if (tracks.length <= 1) return;
    const before = get().captureSnapshot('Delete track');
    set((s) => ({
      tracks: s.tracks.filter((t) => t.id !== trackId).map((t, i) => ({...t, order: i})),
      clips: s.clips.filter((c) => c.trackId !== trackId),
      undoStack: [...s.undoStack.slice(-59), before],
      redoStack: [],
    }));
    scheduleAutosave(get, set);
  },

  addMarkerAtPlayhead: (label) => {
    const {project, currentTime, markers} = get();
    if (!project) return;
    const before = get().captureSnapshot('Add marker');
    const marker: TimelineMarker = {
      id: uid(),
      projectId: project.id,
      time: Number(currentTime.toFixed(3)),
      label: label?.trim() || `Marker ${markers.length + 1}`,
      color: '#F59E0B',
    };
    set((s) => ({
      markers: [...s.markers, marker].sort((a, b) => a.time - b.time),
      undoStack: [...s.undoStack.slice(-59), before],
      redoStack: [],
    }));
    scheduleAutosave(get, set);
  },

  deleteMarker: (markerId) => {
    const before = get().captureSnapshot('Delete marker');
    set((s) => ({
      markers: s.markers.filter((m) => m.id !== markerId),
      undoStack: [...s.undoStack.slice(-59), before],
      redoStack: [],
    }));
    scheduleAutosave(get, set);
  },
}));
