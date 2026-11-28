import Dexie, {type Table} from 'dexie';
import type {
  MediaAsset,
  Project,
  ProjectHistoryRecord,
  ThumbnailRecord,
  TimelineClip,
  TimelineMarker,
  TimelineTrack,
  UserSettings,
} from '../types/editor';
import {DEFAULT_SHORTCUTS} from '../utils/presets';
import {uid} from '../utils/timecode';

export class TouchCutDatabase extends Dexie {
  projects!: Table<Project, string>;
  mediaAssets!: Table<MediaAsset, string>;
  timelineTracks!: Table<TimelineTrack, string>;
  timelineClips!: Table<TimelineClip, string>;
  thumbnails!: Table<ThumbnailRecord, string>;
  userSettings!: Table<UserSettings, string>;
  projectHistory!: Table<ProjectHistoryRecord, string>;
  timelineMarkers!: Table<TimelineMarker, string>;

  constructor() {
    super('TOUCH_CUT_DB');

    this.version(1).stores({
      projects: 'id, name, updatedAt, createdAt',
      mediaAssets: 'id, projectId, type, hash, createdAt',
      timelineTracks: 'id, projectId, order, type',
      timelineClips: 'id, projectId, trackId, mediaAssetId, startTime',
      thumbnails: 'id, projectId, mediaAssetId',
      userSettings: 'id',
      projectHistory: 'id, projectId, updatedAt',
    });

    this.version(2).stores({
      projects: 'id, name, updatedAt, createdAt',
      mediaAssets: 'id, projectId, type, hash, createdAt',
      timelineTracks: 'id, projectId, order, type',
      timelineClips: 'id, projectId, trackId, mediaAssetId, startTime',
      thumbnails: 'id, projectId, mediaAssetId',
      userSettings: 'id',
      projectHistory: 'id, projectId, updatedAt',
      timelineMarkers: 'id, projectId, time',
    });
  }
}

export const db = new TouchCutDatabase();

export interface StorageQuotaStatus {
  usageBytes: number;
  quotaBytes: number;
  percentUsed: number;
  isLow: boolean;
  supported: boolean;
}

export async function checkStorageQuota(): Promise<StorageQuotaStatus> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      const usage = est.usage ?? 0;
      const quota = est.quota ?? 0;
      const percent = quota > 0 ? Math.min(100, (usage / quota) * 100) : 0;
      return {
        usageBytes: usage,
        quotaBytes: quota,
        percentUsed: percent,
        isLow: percent >= 80 || (quota > 0 && quota - usage < 150 * 1024 * 1024),
        supported: true,
      };
    }
  } catch {
    // Ignore storage estimate errors in restricted contexts
  }
  return {
    usageBytes: 0,
    quotaBytes: 0,
    percentUsed: 0,
    isLow: false,
    supported: false,
  };
}

export async function getOrCreateSettings(): Promise<UserSettings> {
  const existing = await db.userSettings.get('default');
  if (existing) {
    return {
      ...existing,
      shortcuts: {...DEFAULT_SHORTCUTS, ...existing.shortcuts},
    };
  }
  const initial: UserSettings = {
    id: 'default',
    autosaveEnabled: true,
    autosaveIntervalSec: 4,
    defaultPreviewQuality: 'full',
    showSafeAreasByDefault: false,
    shortcuts: {...DEFAULT_SHORTCUTS},
  };
  await db.userSettings.put(initial);
  return initial;
}

export async function saveSettings(settings: UserSettings): Promise<void> {
  await db.userSettings.put(settings);
}

export function createDefaultTracksForProject(projectId: string): TimelineTrack[] {
  return [
    {
      id: uid(),
      projectId,
      type: 'text',
      name: 'Text 1',
      order: 0,
      height: 36,
      locked: false,
      hidden: false,
      muted: false,
      volume: 1,
    },
    {
      id: uid(),
      projectId,
      type: 'video',
      name: 'Video 1',
      order: 1,
      height: 54,
      locked: false,
      hidden: false,
      muted: false,
      volume: 1,
    },
    {
      id: uid(),
      projectId,
      type: 'audio',
      name: 'Audio 1',
      order: 2,
      height: 44,
      locked: false,
      hidden: false,
      muted: false,
      volume: 1,
    },
  ];
}

export async function createProjectInDb(params: {
  name: string;
  width: number;
  height: number;
  fps: Project['fps'];
  aspectRatio: Project['aspectRatio'];
}): Promise<Project> {
  const now = Date.now();
  const project: Project = {
    id: uid(),
    name: params.name.trim() || 'Untitled Project',
    width: params.width,
    height: params.height,
    fps: params.fps,
    aspectRatio: params.aspectRatio,
    createdAt: now,
    updatedAt: now,
  };
  const tracks = createDefaultTracksForProject(project.id);
  await db.transaction('rw', db.projects, db.timelineTracks, async () => {
    await db.projects.put(project);
    await db.timelineTracks.bulkPut(tracks);
  });
  return project;
}

export async function loadProjectBundle(projectId: string) {
  const project = await db.projects.get(projectId);
  if (!project) throw new Error('Project not found.');

  const [tracks, clips, mediaAssets, thumbnails, history, markers] = await Promise.all([
    db.timelineTracks.where('projectId').equals(projectId).sortBy('order'),
    db.timelineClips.where('projectId').equals(projectId).toArray(),
    db.mediaAssets.where('projectId').equals(projectId).sortBy('createdAt'),
    db.thumbnails.where('projectId').equals(projectId).toArray(),
    db.projectHistory.get(projectId),
    db.timelineMarkers.where('projectId').equals(projectId).sortBy('time'),
  ]);

  return {
    project,
    tracks: tracks.length > 0 ? tracks : createDefaultTracksForProject(projectId),
    clips,
    mediaAssets,
    thumbnails,
    history,
    markers,
  };
}

export async function persistTimelineState(params: {
  project: Project;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  markers: TimelineMarker[];
  historyRecord?: ProjectHistoryRecord;
}): Promise<void> {
  const {project, tracks, clips, markers, historyRecord} = params;
  await db.transaction(
    'rw',
    [db.projects, db.timelineTracks, db.timelineClips, db.timelineMarkers, db.projectHistory],
    async () => {
      await db.projects.put({...project, updatedAt: Date.now()});
      await db.timelineTracks.where('projectId').equals(project.id).delete();
      if (tracks.length > 0) await db.timelineTracks.bulkPut(tracks);
      await db.timelineClips.where('projectId').equals(project.id).delete();
      if (clips.length > 0) await db.timelineClips.bulkPut(clips);
      await db.timelineMarkers.where('projectId').equals(project.id).delete();
      if (markers.length > 0) await db.timelineMarkers.bulkPut(markers);
      if (historyRecord) {
        await db.projectHistory.put(historyRecord);
      }
    }
  );
}

export async function deleteProjectInDb(projectId: string): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.projects,
      db.mediaAssets,
      db.timelineTracks,
      db.timelineClips,
      db.thumbnails,
      db.projectHistory,
      db.timelineMarkers,
    ],
    async () => {
      await db.projects.delete(projectId);
      await db.mediaAssets.where('projectId').equals(projectId).delete();
      await db.timelineTracks.where('projectId').equals(projectId).delete();
      await db.timelineClips.where('projectId').equals(projectId).delete();
      await db.thumbnails.where('projectId').equals(projectId).delete();
      await db.projectHistory.delete(projectId);
      await db.timelineMarkers.where('projectId').equals(projectId).delete();
    }
  );
}

export async function duplicateProjectInDb(projectId: string): Promise<Project> {
  const bundle = await loadProjectBundle(projectId);
  const now = Date.now();
  const newProjectId = uid();
  const trackIdMap = new Map<string, string>();
  const mediaIdMap = new Map<string, string>();

  const newProject: Project = {
    ...bundle.project,
    id: newProjectId,
    name: `${bundle.project.name} (Copy)`,
    createdAt: now,
    updatedAt: now,
  };

  const newTracks: TimelineTrack[] = bundle.tracks.map((t) => {
    const newId = uid();
    trackIdMap.set(t.id, newId);
    return {...t, id: newId, projectId: newProjectId};
  });

  const newMedia: MediaAsset[] = bundle.mediaAssets.map((m) => {
    const newId = uid();
    mediaIdMap.set(m.id, newId);
    return {...m, id: newId, projectId: newProjectId, createdAt: now};
  });

  const newThumbs: ThumbnailRecord[] = bundle.thumbnails.map((th) => {
    const mappedMediaId = mediaIdMap.get(th.mediaAssetId) ?? th.mediaAssetId;
    return {
      ...th,
      id: mappedMediaId,
      projectId: newProjectId,
      mediaAssetId: mappedMediaId,
    };
  });

  const newClips: TimelineClip[] = bundle.clips.map((c) => ({
    ...c,
    id: uid(),
    projectId: newProjectId,
    trackId: trackIdMap.get(c.trackId) ?? c.trackId,
    mediaAssetId: c.mediaAssetId ? mediaIdMap.get(c.mediaAssetId) ?? c.mediaAssetId : undefined,
  }));

  const newMarkers: TimelineMarker[] = bundle.markers.map((m) => ({
    ...m,
    id: uid(),
    projectId: newProjectId,
  }));

  await db.transaction(
    'rw',
    [db.projects, db.timelineTracks, db.mediaAssets, db.thumbnails, db.timelineClips, db.timelineMarkers],
    async () => {
      await db.projects.put(newProject);
      if (newTracks.length) await db.timelineTracks.bulkPut(newTracks);
      if (newMedia.length) await db.mediaAssets.bulkPut(newMedia);
      if (newThumbs.length) await db.thumbnails.bulkPut(newThumbs);
      if (newClips.length) await db.timelineClips.bulkPut(newClips);
      if (newMarkers.length) await db.timelineMarkers.bulkPut(newMarkers);
    }
  );

  return newProject;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to encode media blob'));
    reader.readAsDataURL(blob);
  });
}

async function base64ToBlob(dataUrl: string, fallbackMime: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  if (!blob.type && fallbackMime) {
    return new Blob([blob], {type: fallbackMime});
  }
  return blob;
}

export async function exportProjectBackup(projectId: string): Promise<Blob> {
  const bundle = await loadProjectBundle(projectId);
  const serializedMedia = await Promise.all(
    bundle.mediaAssets.map(async (m) => ({
      ...m,
      blob: undefined,
      blobDataUrl: await blobToBase64(m.blob),
    }))
  );
  const payload = {
    format: 'TOUCH_CUT_BACKUP_V1',
    exportedAt: Date.now(),
    project: bundle.project,
    tracks: bundle.tracks,
    clips: bundle.clips,
    markers: bundle.markers,
    thumbnails: bundle.thumbnails,
    mediaAssets: serializedMedia,
  };
  return new Blob([JSON.stringify(payload)], {type: 'application/json'});
}

export async function restoreProjectBackup(file: File): Promise<Project> {
  const raw = await file.text();
  const parsed = JSON.parse(raw);
  if (parsed?.format !== 'TOUCH_CUT_BACKUP_V1' || !parsed?.project) {
    throw new Error('Invalid TOUCH CUT backup file (.touchcut.json).');
  }
  const now = Date.now();
  const newProjectId = uid();
  const trackMap = new Map<string, string>();
  const mediaMap = new Map<string, string>();

  const project: Project = {
    ...parsed.project,
    id: newProjectId,
    name: `${parsed.project.name} (Restored)`,
    updatedAt: now,
  };

  const tracks: TimelineTrack[] = (parsed.tracks ?? []).map((t: TimelineTrack) => {
    const id = uid();
    trackMap.set(t.id, id);
    return {...t, id, projectId: newProjectId};
  });

  const mediaAssets: MediaAsset[] = [];
  for (const item of parsed.mediaAssets ?? []) {
    const id = uid();
    mediaMap.set(item.id, id);
    const blob = await base64ToBlob(item.blobDataUrl, item.mimeType || 'application/octet-stream');
    mediaAssets.push({
      id,
      projectId: newProjectId,
      name: item.name,
      type: item.type,
      mimeType: item.mimeType,
      size: item.size,
      duration: item.duration,
      width: item.width,
      height: item.height,
      hash: item.hash,
      waveformPeaks: item.waveformPeaks,
      createdAt: item.createdAt ?? now,
      blob,
    });
  }

  const thumbnails: ThumbnailRecord[] = (parsed.thumbnails ?? []).map((th: ThumbnailRecord) => {
    const mappedMedia = mediaMap.get(th.mediaAssetId) ?? th.mediaAssetId;
    return {
      ...th,
      id: mappedMedia,
      projectId: newProjectId,
      mediaAssetId: mappedMedia,
    };
  });

  const clips: TimelineClip[] = (parsed.clips ?? []).map((c: TimelineClip) => ({
    ...c,
    id: uid(),
    projectId: newProjectId,
    trackId: trackMap.get(c.trackId) ?? c.trackId,
    mediaAssetId: c.mediaAssetId ? mediaMap.get(c.mediaAssetId) ?? c.mediaAssetId : undefined,
  }));

  const markers: TimelineMarker[] = (parsed.markers ?? []).map((m: TimelineMarker) => ({
    ...m,
    id: uid(),
    projectId: newProjectId,
  }));

  await db.transaction(
    'rw',
    [db.projects, db.timelineTracks, db.mediaAssets, db.thumbnails, db.timelineClips, db.timelineMarkers],
    async () => {
      await db.projects.put(project);
      if (tracks.length) await db.timelineTracks.bulkPut(tracks);
      if (mediaAssets.length) await db.mediaAssets.bulkPut(mediaAssets);
      if (thumbnails.length) await db.thumbnails.bulkPut(thumbnails);
      if (clips.length) await db.timelineClips.bulkPut(clips);
      if (markers.length) await db.timelineMarkers.bulkPut(markers);
    }
  );

  return project;
}
