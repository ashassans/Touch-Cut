export type AspectRatio = '9:16' | '16:9' | '1:1' | '4:5';

export type TrackType = 'text' | 'effect' | 'overlay' | 'main' | 'audio';

export type TransitionType =
  | 'none'
  | 'fade'
  | 'cross-dissolve'
  | 'slide-left'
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
  | 'typewriter'
  | 'bounce'
  | 'wave'
  | 'zoom-in'
  | 'glitch'
  | 'karaoke';

export type TextFontFamily =
  | 'Plus Jakarta Sans'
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
  | 'shake';

export interface MediaAsset {
  id: string;
  name: string;
  mediaType: 'video' | 'image' | 'audio';
  source: 'local' | 'pixabay' | 'procedural' | 'synth-audio';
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
  align: 'left' | 'center' | 'right';
  animation: TextAnimation;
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
  textStyle?: TextStyle;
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

export interface ProjectDocument {
  id: string;
  name: string;
  aspectRatio: AspectRatio;
  fps: number;
  backgroundColor: string;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  beatMarkers: number[];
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
