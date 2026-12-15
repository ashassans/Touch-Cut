import type { AspectRatio, MediaAsset, ProjectDocument } from '../types/editor';
import { type MediaElementCache, renderProjectFrame } from './compositor';
import { getCanvasDimensions } from './timecode';

export type ProjectSortMode = 'updated-desc' | 'name-asc' | 'name-desc';

export interface AspectRatioStarter {
  ratio: AspectRatio;
  label: string;
  platformHint: string;
  shortDesc: string;
}

export const ASPECT_RATIO_STARTERS: AspectRatioStarter[] = [
  {
    ratio: '16:9',
    label: '16:9 Widescreen',
    platformHint: 'YouTube · Documentary',
    shortDesc: 'Landscape film & explainers',
  },
  {
    ratio: '9:16',
    label: '9:16 Vertical',
    platformHint: 'Shorts · Reels · TikTok',
    shortDesc: 'Full-screen mobile stories',
  },
  {
    ratio: '1:1',
    label: '1:1 Square',
    platformHint: 'Instagram · LinkedIn',
    shortDesc: 'Clean balanced feed cards',
  },
  {
    ratio: '4:5',
    label: '4:5 Portrait',
    platformHint: 'Facebook · IG Feed',
    shortDesc: 'Tall mobile feed frame',
  },
];

export function filterAndSortProjects(
  projects: ProjectDocument[],
  searchQuery: string,
  sortMode: ProjectSortMode
): ProjectDocument[] {
  const q = searchQuery.trim().toLowerCase();
  const filtered = q
    ? projects.filter((p) => p.name.toLowerCase().includes(q))
    : [...projects];

  filtered.sort((a, b) => {
    if (sortMode === 'name-asc') {
      const cmp = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      return cmp !== 0 ? cmp : b.updatedAt - a.updatedAt;
    }
    if (sortMode === 'name-desc') {
      const cmp = b.name.localeCompare(a.name, undefined, { sensitivity: 'base' });
      return cmp !== 0 ? cmp : b.updatedAt - a.updatedAt;
    }
    return b.updatedAt - a.updatedAt;
  });

  return filtered;
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

export function formatProjectTimestamp(timestamp: number, now = Date.now()): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return 'Recently';
  const diffMs = Math.max(0, now - timestamp);
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;

  const d = new Date(timestamp);
  const today = new Date(now);
  const yesterday = new Date(now - 86_400_000);

  const timeStr = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === today.toDateString()) {
    return `Today, ${timeStr}`;
  }
  if (d.toDateString() === yesterday.toDateString()) {
    return `Yesterday, ${timeStr}`;
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

export function pickFallbackThumbnailForProject(
  project: ProjectDocument,
  mediaMap: Map<string, MediaAsset>
): string | undefined {
  if (project.thumbnailDataUrl) return project.thumbnailDataUrl;

  const visualClips = project.clips
    .filter((c) => (c.trackType === 'main' || c.trackType === 'overlay') && c.mediaId)
    .sort((a, b) => a.startTime - b.startTime);

  for (const clip of visualClips) {
    if (!clip.mediaId) continue;
    const asset = mediaMap.get(clip.mediaId);
    if (asset?.thumbnailDataUrl) return asset.thumbnailDataUrl;
    if (asset?.filmstrip && asset.filmstrip.length > 0) return asset.filmstrip[0];
  }
  return undefined;
}

export function pickThumbnailCaptureTime(project: ProjectDocument, preferredTime = 0): number {
  if (project.clips.length === 0) return 0;
  const activeAtPreferred = project.clips.some(
    (c) =>
      c.trackType !== 'audio' &&
      preferredTime >= c.startTime &&
      preferredTime < c.startTime + c.duration
  );
  if (activeAtPreferred) return preferredTime;

  const firstVisual = [...project.clips]
    .filter((c) => c.trackType !== 'audio')
    .sort((a, b) => a.startTime - b.startTime)[0];
  if (!firstVisual) return 0;
  return firstVisual.startTime + Math.min(0.4, firstVisual.duration * 0.25);
}

export function captureProjectFrameThumbnail(
  project: ProjectDocument,
  mediaMap: Map<string, MediaAsset>,
  elementCache: MediaElementCache,
  preferredTime = 0
): string | undefined {
  if (typeof document === 'undefined' || project.clips.length === 0) return undefined;
  try {
    const dims = getCanvasDimensions(project.aspectRatio);
    const maxSide = 360;
    const scale = Math.min(1, maxSide / Math.max(dims.width, dims.height));
    const width = Math.max(120, Math.round(dims.width * scale));
    const height = Math.max(120, Math.round(dims.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const captureTime = pickThumbnailCaptureTime(project, preferredTime);
    renderProjectFrame({
      ctx,
      width,
      height,
      backgroundColor: project.backgroundColor,
      canvasBlur: project.canvasBlur,
      tracks: project.tracks,
      clips: project.clips,
      mediaMap,
      elementCache,
      time: captureTime,
      showSelectionGuides: false,
    });

    return canvas.toDataURL('image/jpeg', 0.72);
  } catch {
    return undefined;
  }
}
