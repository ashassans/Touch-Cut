export type AspectRatio = '9:16' | '16:9' | '1:1' | '4:5';

export type TrackType = 'text' | 'effect' | 'overlay' | 'main' | 'audio';

export type TransitionType =
  | 'none'
  | 'fade'
  | 'cross-dissolve'
  | 'slide-left'
  | 'slide-right'
  | 'slide-up'
  | 'wipe-right'
  | 'iris-in'
  | 'spin-zoom'
  | 'fade-gold'
  | 'zoom-in'
  | 'zoom-out'
  | 'blur'
  | 'glitch'
  | 'shake'
  | 'flash'
  | 'custom';

export type KeyframeProperty = 'x' | 'y' | 'scale' | 'rotation' | 'opacity' | 'volume';

export type KeyframeEasing = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'spring';

export interface KeyframePoint {
  id: string;
  time: number; // clip-local seconds (0 .. duration)
  value: number;
  easing: KeyframeEasing;
}

export type ClipKeyframes = Partial<Record<KeyframeProperty, KeyframePoint[]>>;

export interface CustomTransitionConfig {
  directionX: number; // -1..1
  directionY: number; // -1..1
  scaleFrom: number;  // 0.3..2.0
  rotateDeg: number;  // -90..90
  blurPx: number;     // 0..24
  easing: KeyframeEasing;
}

export type FilterPresetId =
  | 'none'
  | 'vivid'
  | 'teal-orange'
  | 'bw-noir'
  | 'vintage'
  | 'cool-cine'
  | 'warm-sunset';

export type TextAnimation =
  | 'none'
  | 'fade'
  | 'pop'
  | 'slide-up'
  | 'slide-down'
  | 'reveal-bar'
  | 'scale-bounce'
  | 'neon-flicker'
  | 'typewriter'
  | 'bounce'
  | 'wave'
  | 'zoom-in'
  | 'glitch'
  | 'karaoke'
  | 'word-pop'
  | 'slam-shake'
  | 'keyword-punch'
  | 'line-reveal';

export type TextFontFamily =
  | 'Plus Jakarta Sans'
  | 'Noto Sans Bengali'
  | 'Baloo Da 2'
  | 'DM Sans'
  | 'Montserrat'
  | 'Poppins'
  | 'Space Grotesk'
  | 'Oswald'
  | 'Bebas Neue'
  | 'Anton'
  | 'Playfair Display'
  | 'Cinzel'
  | 'Pacifico'
  | 'JetBrains Mono';

export type EffectPresetId =
  | 'none'
  | 'cinematic-bars'
  | 'film-grain'
  | 'rgb-split'
  | 'vignette-pulse'
  | 'blur'
  | 'glitch'
  | 'shake'
  | 'light-leak'
  | 'crt-scanlines'
  | 'sepia-archive'
  | 'zoom-pulse'
  | 'prism-blur'
  | 'duotone-cine';

export type KenBurnsPreset =
  | 'none'
  | 'zoom-in'
  | 'zoom-out'
  | 'pan-left'
  | 'pan-right'
  | 'pan-up'
  | 'pan-down'
  | 'diagonal-zoom';

export type DocCardVariant =
  | 'lower-third-accent'
  | 'lower-third-glass'
  | 'lower-third-editorial'
  | 'location-pin'
  | 'date-stamp'
  | 'chapter-card';

export interface DocCardConfig {
  variant: DocCardVariant;
  primaryText: string;
  secondaryText: string;
  accentColor: string;
  position: 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right' | 'center';
}

export type AnnotationKind = 'highlight' | 'blur' | 'pixelate';

export interface AnnotationKeyframe {
  time: number; // clip-local seconds
  x: number; // normalized 0..1 center
  y: number; // normalized 0..1 center
  w: number; // normalized 0..1 width
  h: number; // normalized 0..1 height
}

export interface ClipAnnotation {
  id: string;
  kind: AnnotationKind;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color?: string;
  intensity?: number; // blur px (6..32), pixel size (8..36), or highlight alpha (0.25..0.75)
  animatedReveal?: boolean;
  revealDuration?: number;
  keyframes?: AnnotationKeyframe[];
}

export interface MapRoutePoint {
  label: string;
  x: number; // normalized 0..1 inside map box
  y: number; // normalized 0..1 inside map box
}

export interface DocMapConfig {
  title: string;
  style: 'dark-atlas' | 'vintage-parchment' | 'blueprint';
  points: MapRoutePoint[];
  lineColor: string;
  showVehicle: boolean;
}

export interface DocTimelineMilestone {
  year: string;
  label: string;
}

export interface DocTimelineBarConfig {
  title: string;
  milestones: DocTimelineMilestone[];
  accentColor: string;
  style: 'minimal-bar' | 'editorial-card';
}

export type DocChartMode = 'counter' | 'bar-chart' | 'line-trend';
export type DocChartTheme = 'dark-glass' | 'editorial-light' | 'blueprint';

export interface DocChartItem {
  label: string;
  value: number;
  color?: string;
}

export interface DocChartConfig {
  mode: DocChartMode;
  theme: DocChartTheme;
  title: string;
  subtitle: string;
  value: number;
  startValue: number;
  prefix: string;
  suffix: string;
  decimals: number;
  accentColor: string;
  items: DocChartItem[];
}

export type DocNewspaperStyle = 'aged-newsprint' | 'clean-editorial' | 'classified-memo';

export interface DocNewspaperConfig {
  publication: string;
  date: string;
  headline: string;
  highlightQuote: string;
  bodySnippet: string;
  sourceTag: string;
  paperStyle: DocNewspaperStyle;
  highlightColor: string;
  zoomIntensity: number; // 1.0 .. 1.45
  tiltDeg: number; // -6 .. 6
}

export type DocSplitLayout = 'vertical-wipe' | 'horizontal-split' | 'top-bottom';
export type DocSplitCompareMode = 'grade-vs-raw' | 'two-clips';

export interface DocSplitCompareConfig {
  layout: DocSplitLayout;
  compareMode: DocSplitCompareMode;
  secondaryMediaId?: string;
  splitPosition: number; // 0.1 .. 0.9
  animateWipe: boolean;
  leftLabel: string;
  rightLabel: string;
  dividerColor: string;
  dividerWidth: number;
}

export type TtsVoiceName = 'Charon' | 'Kore' | 'Fenrir' | 'Puck' | 'Zephyr';

export type AudioRole = 'dialogue' | 'voiceover' | 'music' | 'ambient';

export type MarkerColor = '#38BDF8' | '#00E5F5' | '#00C4CC' | '#F59E0B' | '#FB7185' | '#A78BFA' | '#10B981';

export interface TimelineMarker {
  id: string;
  time: number;
  label: string;
  note: string;
  color: MarkerColor;
}

export interface MediaAsset {
  id: string;
  name: string;
  mediaType: 'video' | 'image' | 'audio';
  source: 'local' | 'pixabay' | 'procedural' | 'synth-audio' | 'voiceover';
  duration: number;
  width: number;
  height: number;
  mimeType: string;
  sceneId?: string;
  palette?: [string, string, string];
  streamUrl?: string;
  thumbnailDataUrl?: string;
  filmstrip?: string[];
  waveform?: number[];
  beats?: number[];
  bpm?: number;
  lufs?: number;
  synthPreset?: string;
  createdAt: number;
}

export interface ClipTransform {
  x: number; // normalized -0.5..0.5 relative to canvas width (0 = centered)
  y: number; // normalized -0.5..0.5 relative to canvas height (0 = centered)
  scale: number; // 1 = fit
  rotation: number; // degrees
  opacity: number; // 0..1
  anchorX?: number; // normalized -0.5..0.5 relative to layer width (0 = center)
  anchorY?: number; // normalized -0.5..0.5 relative to layer height (0 = center)
  flipX?: boolean;
}

export interface CurvePoints {
  shadows: number; // -40..40
  midtones: number; // -40..40
  highlights: number; // -40..40
}

export interface RgbCurves {
  master: CurvePoints;
  r: CurvePoints;
  g: CurvePoints;
  b: CurvePoints;
}

export interface ColorWheelTone {
  r: number; // -1..1
  g: number; // -1..1
  b: number; // -1..1
}

export interface ColorWheelValues {
  shadows: ColorWheelTone;
  midtones: ColorWheelTone;
  highlights: ColorWheelTone;
}

export interface LutData {
  name: string;
  size: number;
  table: number[]; // size^3 * 3 flattened 0..1 RGB values
}

export interface ClipAdjustments {
  brightness: number; // -100..100
  contrast: number; // -100..100
  saturation: number; // -100..100
  temperature: number; // -100..100
  tint?: number; // -100..100 (green..magenta)
  vignette: number; // 0..100
  curves?: RgbCurves;
  colorWheels?: ColorWheelValues;
  lut?: LutData | null;
}

export interface AudioEqualizer {
  low: number; // -12..12 dB (100Hz)
  lowMid: number; // -12..12 dB (350Hz)
  mid: number; // -12..12 dB (1kHz)
  highMid: number; // -12..12 dB (4kHz)
  high: number; // -12..12 dB (10kHz)
}

export interface AudioDspSettings {
  noiseReduction: number; // 0..100
  ducking: boolean;
  duckingAmount: number; // 0..0.85
  eq: AudioEqualizer;
}

export type BlendMode =
  | 'source-over'
  | 'screen'
  | 'multiply'
  | 'overlay'
  | 'lighten'
  | 'darken'
  | 'color-dodge';

export type SpeedRampPresetId =
  | 'none'
  | 'montage'
  | 'hero'
  | 'bullet'
  | 'jump-cut'
  | 'flash-in'
  | 'flash-out'
  | 'custom';

export interface SpeedRampPoint {
  tNorm: number; // 0..1 normalized position along clip duration
  speed: number; // 0.25..4.0 playback multiplier
}

export interface SpeedRampConfig {
  preset: SpeedRampPresetId;
  points: SpeedRampPoint[];
}

export type ClipMaskShape = 'none' | 'circle' | 'rectangle' | 'linear' | 'mirror';

export interface ClipMaskConfig {
  shape: ClipMaskShape;
  x: number; // -0.5..0.5 center offset relative to canvas width
  y: number; // -0.5..0.5 center offset relative to canvas height
  width: number; // 0.05..1.5 normalized width
  height: number; // 0.05..1.5 normalized height
  rotation: number; // degrees
  feather: number; // 0..60 px soft edge
  invert: boolean;
}

export interface ChromaKeyConfig {
  enabled: boolean;
  color: string; // hex e.g. '#00FF00'
  similarity: number; // 0..100
  smoothness: number; // 0..100
  spillSuppression: number; // 0..100
}

export interface CaptionWordTiming {
  word: string;
  start: number; // cue-local seconds
  end: number; // cue-local seconds
}

export interface TimedSubtitleCue {
  id: string;
  startTime: number; // clip-local seconds (relative to clip.startTime)
  endTime: number; // clip-local seconds
  text: string;
  words?: CaptionWordTiming[];
}

export interface TextStyle {
  text: string;
  fontFamily: TextFontFamily;
  fontSize: number;
  color: string;
  backgroundColor: string;
  strokeColor: string;
  strokeWidth: number;
  shadowEnabled?: boolean;
  shadowColor?: string;
  shadowBlur?: number;
  shadowOffsetX?: number;
  shadowOffsetY?: number;
  gradientEnabled?: boolean;
  gradientStart?: string;
  gradientEnd?: string;
  gradientAngle?: number;
  isSubtitle?: boolean;
  wordHighlightEnabled?: boolean;
  wordHighlightColor?: string;
  wordActiveTextColor?: string;
  words?: CaptionWordTiming[];
  subtitleCues?: TimedSubtitleCue[];
  align: 'left' | 'center' | 'right';
  animation: TextAnimation;
}

export interface StickerConfig {
  id: string;
  label: string;
  kind:
    | 'badge-new'
    | 'arrow-right'
    | 'arrow-curved'
    | 'sparkle'
    | 'heart'
    | 'flame'
    | 'subscribe'
    | 'live-dot'
    | 'star-burst'
    | 'check-circle'
    | 'location-badge'
    | 'speech-callout'
    | 'thumbs-up'
    | 'bolt'
    | 'crown'
    | 'play-btn'
    | 'warning-tri'
    | 'rec-tag'
    | 'quote-marks'
    | 'target-reticle';
  primaryColor: string;
  secondaryColor?: string;
}

export interface TimelineClip {
  id: string;
  trackId: string;
  trackType: TrackType;
  mediaId?: string;
  groupId?: string;
  name: string;
  startTime: number;
  duration: number;
  trimStart: number;
  sourceDuration: number;
  speed: number;
  reverse?: boolean;
  speedRamp?: SpeedRampConfig;
  motionBlur?: number; // 0..100
  blendMode?: BlendMode;
  mask?: ClipMaskConfig;
  chromaKey?: ChromaKeyConfig;
  volume: number;
  muted: boolean;
  fadeIn: number;
  fadeOut: number;
  transitionIn: TransitionType;
  transitionDuration: number;
  customTransition?: CustomTransitionConfig;
  filter: FilterPresetId;
  adjustments: ClipAdjustments;
  transform: ClipTransform;
  keyframes?: ClipKeyframes;
  audioDsp?: AudioDspSettings;
  audioRole?: AudioRole;
  loudnessDb?: number;
  textStyle?: TextStyle;
  sticker?: StickerConfig;
  docCard?: DocCardConfig;
  docMap?: DocMapConfig;
  docTimelineBar?: DocTimelineBarConfig;
  docChart?: DocChartConfig;
  docNewspaper?: DocNewspaperConfig;
  docSplitCompare?: DocSplitCompareConfig;
  annotations?: ClipAnnotation[];
  kenBurns?: KenBurnsPreset;
  kenBurnsIntensity?: number; // 0.5..2
  storyNote?: string;
  effectPreset?: EffectPresetId;
  effectIntensity?: number; // 0.2..2
}

export interface TimelineTrack {
  id: string;
  type: TrackType;
  label: string;
  muted: boolean;
  hidden: boolean;
  locked: boolean;
  order: number;
}

export type ResolutionPreset = '720p' | '1080p' | '4k';

export type ExportFormatId = 'webm-vp8' | 'webm-vp9' | 'mp4-auto';
export type ExportQualityId = 'standard' | 'high' | 'ultra';

export interface ProjectExportSettings {
  resolution: ResolutionPreset;
  fps: 24 | 30 | 60;
  format: ExportFormatId;
  quality: ExportQualityId;
}

export interface TemplateCaptionStyle {
  fontFamily: TextFontFamily;
  fontSize: number;
  color: string;
  backgroundColor: string;
  strokeColor: string;
  strokeWidth: number;
  shadowEnabled?: boolean;
  shadowColor?: string;
  shadowBlur?: number;
  shadowOffsetX?: number;
  shadowOffsetY?: number;
  gradientEnabled?: boolean;
  gradientStart?: string;
  gradientEnd?: string;
  gradientAngle?: number;
  wordHighlightEnabled?: boolean;
  wordHighlightColor?: string;
  wordActiveTextColor?: string;
  align: 'left' | 'center' | 'right';
  animation: TextAnimation;
  positionY?: number;
}

export interface StyleTemplate {
  id: string;
  name: string;
  isDefault?: boolean;
  captionStyle: TemplateCaptionStyle;
  canvas: {
    aspectRatio: AspectRatio;
    backgroundColor: string;
    canvasBlur: number;
    canvasResolution: ResolutionPreset;
    fps: number;
  };
  ducking: {
    enabled: boolean;
    amount: number;
  };
  exportSettings: ProjectExportSettings;
  createdAt: number;
  updatedAt: number;
}

export interface ProjectDocument {
  id: string;
  name: string;
  aspectRatio: AspectRatio;
  fps: number;
  backgroundColor: string;
  canvasBlur?: number; // 0..40 background blur px
  canvasResolution?: ResolutionPreset;
  defaultCaptionStyle?: TemplateCaptionStyle;
  defaultDucking?: { enabled: boolean; amount: number };
  exportSettings?: ProjectExportSettings;
  appliedTemplateId?: string;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  beatMarkers: number[];
  markers?: TimelineMarker[];
  projectNotes?: string;
  updatedAt: number;
  createdAt: number;
}

export interface StockVideoHit {
  id: string;
  title: string;
  tags: string[];
  duration: number;
  width: number;
  height: number;
  kind: 'video' | 'procedural';
  streamUrl?: string;
  thumbnailUrl?: string;
  sceneId?: string;
  palette?: [string, string, string];
  user: string;
}
