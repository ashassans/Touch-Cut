export type AspectRatioPreset = '16:9' | '9:16' | '1:1' | 'custom';
export type FrameRateOption = 24 | 25 | 30 | 50 | 60;
export type PreviewQuality = 'full' | 'half' | 'quarter';
export type SidebarSection =
  | 'media'
  | 'stock'
  | 'audio'
  | 'text'
  | 'stickers'
  | 'transitions'
  | 'effects'
  | 'filters'
  | 'templates';

export type StockCategory = 'all' | 'videos' | 'graphics' | 'photos';
export type StockOrientation = 'all' | 'horizontal' | 'vertical';

export interface StockVideoItem {
  id: number;
  kind: 'video';
  title: string;
  tags: string;
  duration: number;
  width: number;
  height: number;
  thumbnailUrl: string;
  previewUrl: string;
  downloadUrl: string;
  author: string;
  pageUrl: string;
}

export interface StockImageItem {
  id: number;
  kind: 'graphics' | 'photo';
  title: string;
  tags: string;
  width: number;
  height: number;
  thumbnailUrl: string;
  downloadUrl: string;
  author: string;
  pageUrl: string;
}

export type StockItem = StockVideoItem | StockImageItem;

export interface StockSearchResponse {
  query: string;
  type: StockCategory;
  page: number;
  videos: StockVideoItem[];
  graphics: StockImageItem[];
  photos: StockImageItem[];
  totalVideos: number;
  totalGraphics: number;
  totalPhotos: number;
}

export type MediaType = 'video' | 'image' | 'audio';
export type TrackType = 'video' | 'overlay' | 'text' | 'audio';
export type ClipKind = 'video' | 'image' | 'audio' | 'text' | 'sticker' | 'adjustment';

export type TransitionType =
  | 'none'
  | 'fade'
  | 'dissolve'
  | 'crossfade'
  | 'wipe-left'
  | 'wipe-right'
  | 'wipe-up'
  | 'wipe-down'
  | 'slide-left'
  | 'slide-right'
  | 'zoom-in'
  | 'zoom-out'
  | 'blur'
  | 'push-left'
  | 'push-right';

export type FilterPresetId =
  | 'none'
  | 'cinematic'
  | 'warm-film'
  | 'cool-noir'
  | 'vivid'
  | 'vintage'
  | 'matte'
  | 'monochrome';

export type EffectPresetId =
  | 'none'
  | 'film-grain'
  | 'soft-glow'
  | 'chromatic'
  | 'blur-soft'
  | 'vignette-heavy'
  | 'crisp-sharpen';

export type TextAnimationType = 'none' | 'fade' | 'slide-up' | 'slide-down' | 'slide-left' | 'scale';

export type AudioEffectType = 'none' | 'warm' | 'bright' | 'telephone' | 'bass-boost';

export type StickerShape =
  | 'arrow-right'
  | 'circle-badge'
  | 'callout-box'
  | 'progress-bar'
  | 'starburst'
  | 'play-ring'
  | 'frame-corner'
  | 'divider-line';

export interface Project {
  id: string;
  name: string;
  width: number;
  height: number;
  fps: FrameRateOption;
  aspectRatio: AspectRatioPreset;
  thumbnailDataUrl?: string;
  createdAt: number;
  updatedAt: number;
}

export interface MediaAsset {
  id: string;
  projectId: string;
  name: string;
  type: MediaType;
  mimeType: string;
  size: number;
  duration: number;
  width?: number;
  height?: number;
  hash: string;
  blob: Blob;
  waveformPeaks?: number[];
  createdAt: number;
}

export interface ThumbnailRecord {
  id: string; // `${mediaAssetId}`
  projectId: string;
  mediaAssetId: string;
  coverDataUrl: string;
  filmstripDataUrls: string[];
  createdAt: number;
}

export interface TimelineTrack {
  id: string;
  projectId: string;
  type: TrackType;
  name: string;
  order: number; // 0 is top visual layer or ordered visually
  height: number; // px
  locked: boolean;
  hidden: boolean;
  muted: boolean;
  volume: number; // 0..1
}

export interface ClipTransform {
  x: number; // normalized offset from center in px at project resolution
  y: number;
  scale: number; // 1 = 100%
  rotation: number; // degrees
  opacity: number; // 0..1
  cropTop: number; // 0..0.45
  cropRight: number;
  cropBottom: number;
  cropLeft: number;
}

export interface ClipColorAdjustments {
  brightness: number; // -100..100
  contrast: number; // -100..100
  saturation: number; // -100..100
  exposure: number; // -100..100
  temperature: number; // -100..100
  tint: number; // -100..100
  highlights: number; // -100..100
  shadows: number; // -100..100
  sharpness: number; // 0..100
  vignette: number; // 0..100
  filterPreset: FilterPresetId;
  effectPreset: EffectPresetId;
}

export interface ClipAudioSettings {
  volume: number; // 0..2 (1 = 100%)
  fadeIn: number; // seconds
  fadeOut: number; // seconds
  muted: boolean;
  effect: AudioEffectType;
}

export interface ClipTransition {
  inType: TransitionType;
  inDuration: number; // seconds
  outType: TransitionType;
  outDuration: number; // seconds
}

export interface ClipTextData {
  content: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: '400' | '500' | '600' | '700' | '800';
  color: string;
  align: 'left' | 'center' | 'right';
  letterSpacing: number;
  lineHeight: number;
  strokeColor: string;
  strokeWidth: number;
  shadowColor: string;
  shadowBlur: number;
  backgroundColor: string;
  backgroundOpacity: number;
  animationIn: TextAnimationType;
  animationOut: TextAnimationType;
  animationDuration: number;
}

export interface ClipStickerData {
  shape: StickerShape;
  primaryColor: string;
  secondaryColor: string;
  label?: string;
}

export type BlendMode =
  | 'source-over'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'color-dodge'
  | 'soft-light';

export type MaskShape = 'none' | 'rectangle' | 'circle' | 'linear';

export interface ClipMask {
  shape: MaskShape;
  x: number; // -50..50 %
  y: number; // -50..50 %
  width: number; // 5..100 %
  height: number; // 5..100 %
  rotation: number; // -180..180 deg
  feather: number; // 0..60 px
  invert: boolean;
}

export interface ClipChromaKey {
  enabled: boolean;
  color: string;
  similarity: number; // 0..100
  smoothness: number; // 0..100
  spill: number; // 0..100
}

export type KeyframeProperty = 'x' | 'y' | 'scale' | 'rotation' | 'opacity' | 'volume';
export type KeyframeEasing = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out';

export interface ClipKeyframe {
  id: string;
  time: number; // local seconds offset from clip.startTime (0..clip.duration)
  property: KeyframeProperty;
  value: number;
  easing: KeyframeEasing;
}

export interface TimelineClip {
  id: string;
  projectId: string;
  trackId: string;
  mediaAssetId?: string;
  kind: ClipKind;
  name: string;
  startTime: number; // seconds on timeline
  duration: number; // seconds on timeline
  sourceStart: number; // seconds into source media
  sourceEnd: number; // seconds into source media
  sourceDuration: number; // total native media duration
  speed: number; // 0.25..4
  reversed: boolean;
  freezeFrameAt?: number; // source time if frozen frame
  transform: ClipTransform;
  color: ClipColorAdjustments;
  audio: ClipAudioSettings;
  transition: ClipTransition;
  keyframes?: ClipKeyframe[];
  blendMode?: BlendMode;
  mask?: ClipMask;
  chromaKey?: ClipChromaKey;
  textData?: ClipTextData;
  stickerData?: ClipStickerData;
}

export interface TimelineMarker {
  id: string;
  projectId: string;
  time: number;
  label: string;
  color: string;
}

export interface HistorySnapshot {
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  markers: TimelineMarker[];
  label: string;
  timestamp: number;
}

export interface ProjectHistoryRecord {
  id: string; // `${projectId}`
  projectId: string;
  undoStack: HistorySnapshot[];
  redoStack: HistorySnapshot[];
  updatedAt: number;
}

export interface KeyboardShortcutMap {
  playPause: string;
  splitAtPlayhead: string;
  deleteSelected: string;
  undo: string;
  redo: string;
  copy: string;
  paste: string;
  duplicate: string;
  zoomIn: string;
  zoomOut: string;
  goToStart: string;
  prevFrame: string;
  nextFrame: string;
  toggleSnap: string;
}

export interface UserSettings {
  id: string; // 'default'
  autosaveEnabled: boolean;
  autosaveIntervalSec: number;
  defaultPreviewQuality: PreviewQuality;
  showSafeAreasByDefault: boolean;
  shortcuts: KeyboardShortcutMap;
}

export type ExportResolution = '720p' | '1080p' | '1440p' | '4k';
export type ExportFormat = 'mp4' | 'webm' | 'wav' | 'gif';
export type ExportQualityPreset = 'standard' | 'high' | 'master';

export interface ExportSettings {
  resolution: ExportResolution;
  fps: FrameRateOption;
  format: ExportFormat;
  qualityPreset: ExportQualityPreset;
  videoBitrateMbps: number;
  audioBitrateKbps: number;
  filename: string;
}

export interface ExportProgress {
  phase: 'preparing' | 'audio' | 'video' | 'muxing' | 'complete' | 'error' | 'cancelled';
  percent: number;
  currentFrame: number;
  totalFrames: number;
  elapsedMs: number;
  engineUsed: 'webcodecs' | 'mediarecorder' | 'wav' | 'gif';
  message: string;
}

export interface ToastMessage {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title: string;
  description?: string;
}
