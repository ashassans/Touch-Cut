import type {
  AspectRatioPreset,
  BlendMode,
  ClipChromaKey,
  ClipColorAdjustments,
  ClipMask,
  ClipTextData,
  ClipTransform,
  EffectPresetId,
  FilterPresetId,
  FrameRateOption,
  KeyboardShortcutMap,
  StickerShape,
  TransitionType,
} from '../types/editor';

export interface ResolutionPreset {
  id: AspectRatioPreset;
  label: string;
  subtitle: string;
  width: number;
  height: number;
}

export const RESOLUTION_PRESETS: ResolutionPreset[] = [
  {id: '16:9', label: '1920 × 1080 Landscape', subtitle: '16:9 Widescreen HD', width: 1920, height: 1080},
  {id: '9:16', label: '1080 × 1920 Portrait', subtitle: '9:16 Vertical Reels', width: 1080, height: 1920},
  {id: '1:1', label: '1080 × 1080 Square', subtitle: '1:1 Social Feed', width: 1080, height: 1080},
  {id: 'custom', label: 'Custom Resolution', subtitle: 'Manual dimensions', width: 1280, height: 720},
];

export const FPS_OPTIONS: FrameRateOption[] = [24, 25, 30, 50, 60];

export const SPEED_PRESETS = [0.25, 0.5, 0.75, 1, 1.5, 2, 4];

export const DEFAULT_SHORTCUTS: KeyboardShortcutMap = {
  playPause: 'Space',
  splitAtPlayhead: 'S',
  deleteSelected: 'Delete',
  undo: 'Ctrl+Z',
  redo: 'Ctrl+Shift+Z',
  copy: 'Ctrl+C',
  paste: 'Ctrl+V',
  duplicate: 'Ctrl+D',
  zoomIn: '=',
  zoomOut: '-',
  goToStart: 'Home',
  prevFrame: 'ArrowLeft',
  nextFrame: 'ArrowRight',
  toggleSnap: 'N',
};

export function createDefaultTransform(): ClipTransform {
  return {
    x: 0,
    y: 0,
    scale: 1,
    rotation: 0,
    opacity: 1,
    cropTop: 0,
    cropRight: 0,
    cropBottom: 0,
    cropLeft: 0,
  };
}

export function createDefaultColor(): ClipColorAdjustments {
  return {
    brightness: 0,
    contrast: 0,
    saturation: 0,
    exposure: 0,
    temperature: 0,
    tint: 0,
    highlights: 0,
    shadows: 0,
    sharpness: 0,
    vignette: 0,
    filterPreset: 'none',
    effectPreset: 'none',
  };
}

export function createDefaultMask(): ClipMask {
  return {
    shape: 'none',
    x: 0,
    y: 0,
    width: 60,
    height: 60,
    rotation: 0,
    feather: 4,
    invert: false,
  };
}

export function createDefaultChromaKey(): ClipChromaKey {
  return {
    enabled: false,
    color: '#00D936',
    similarity: 35,
    smoothness: 18,
    spill: 45,
  };
}

export const BLEND_MODES: Array<{id: BlendMode; name: string}> = [
  {id: 'source-over', name: 'Normal'},
  {id: 'multiply', name: 'Multiply'},
  {id: 'screen', name: 'Screen'},
  {id: 'overlay', name: 'Overlay'},
  {id: 'darken', name: 'Darken'},
  {id: 'lighten', name: 'Lighten'},
  {id: 'color-dodge', name: 'Color Dodge'},
  {id: 'soft-light', name: 'Soft Light'},
];

export const FILTER_PRESETS: Array<{
  id: FilterPresetId;
  name: string;
  swatch: string;
  previewCss: string;
}> = [
  {id: 'none', name: 'Original', swatch: 'linear-gradient(135deg,#334155,#1e293b)', previewCss: 'none'},
  {id: 'cinematic', name: 'Cinematic', swatch: 'linear-gradient(135deg,#0f766e,#c2410c)', previewCss: 'contrast(1.12) saturate(1.15) hue-rotate(-6deg)'},
  {id: 'warm-film', name: 'Warm Film', swatch: 'linear-gradient(135deg,#f59e0b,#78350f)', previewCss: 'sepia(0.25) saturate(1.2) brightness(1.04)'},
  {id: 'cool-noir', name: 'Cool Noir', swatch: 'linear-gradient(135deg,#1d4ed8,#0f172a)', previewCss: 'contrast(1.2) saturate(0.7) hue-rotate(12deg)'},
  {id: 'vivid', name: 'Vivid Pop', swatch: 'linear-gradient(135deg,#ec4899,#6366f1)', previewCss: 'saturate(1.42) contrast(1.08)'},
  {id: 'vintage', name: 'Vintage 70s', swatch: 'linear-gradient(135deg,#d97706,#57534e)', previewCss: 'sepia(0.42) contrast(0.92) brightness(1.05)'},
  {id: 'matte', name: 'Matte Fade', swatch: 'linear-gradient(135deg,#64748b,#334155)', previewCss: 'contrast(0.86) brightness(1.07) saturate(0.85)'},
  {id: 'monochrome', name: 'Monochrome', swatch: 'linear-gradient(135deg,#e2e8f0,#18181b)', previewCss: 'grayscale(1) contrast(1.18)'},
];

export const EFFECT_PRESETS: Array<{
  id: EffectPresetId;
  name: string;
  description: string;
}> = [
  {id: 'none', name: 'None', description: 'Clean unmodified frame'},
  {id: 'film-grain', name: 'Film Grain', description: 'Organic 35mm cinema texture'},
  {id: 'soft-glow', name: 'Soft Glow', description: 'Dreamy highlight halation'},
  {id: 'chromatic', name: 'Chromatic Shift', description: 'Subtle RGB channel split'},
  {id: 'blur-soft', name: 'Gaussian Blur', description: 'Soft out-of-focus diffusion'},
  {id: 'vignette-heavy', name: 'Dark Vignette', description: 'Deep studio edge falloff'},
  {id: 'crisp-sharpen', name: 'Crisp Detail', description: 'Enhanced midtone micro-contrast'},
];

export const TRANSITION_LIBRARY: Array<{
  id: TransitionType;
  name: string;
  category: 'Basic' | 'Directional' | 'Dynamic';
  defaultDuration: number;
}> = [
  {id: 'fade', name: 'Fade', category: 'Basic', defaultDuration: 0.6},
  {id: 'dissolve', name: 'Dissolve', category: 'Basic', defaultDuration: 0.7},
  {id: 'crossfade', name: 'Crossfade', category: 'Basic', defaultDuration: 0.8},
  {id: 'wipe-left', name: 'Wipe Left', category: 'Directional', defaultDuration: 0.6},
  {id: 'wipe-right', name: 'Wipe Right', category: 'Directional', defaultDuration: 0.6},
  {id: 'wipe-up', name: 'Wipe Up', category: 'Directional', defaultDuration: 0.6},
  {id: 'wipe-down', name: 'Wipe Down', category: 'Directional', defaultDuration: 0.6},
  {id: 'slide-left', name: 'Slide Left', category: 'Directional', defaultDuration: 0.6},
  {id: 'slide-right', name: 'Slide Right', category: 'Directional', defaultDuration: 0.6},
  {id: 'push-left', name: 'Push Left', category: 'Dynamic', defaultDuration: 0.7},
  {id: 'push-right', name: 'Push Right', category: 'Dynamic', defaultDuration: 0.7},
  {id: 'zoom-in', name: 'Zoom In', category: 'Dynamic', defaultDuration: 0.6},
  {id: 'zoom-out', name: 'Zoom Out', category: 'Dynamic', defaultDuration: 0.6},
  {id: 'blur', name: 'Blur Transition', category: 'Dynamic', defaultDuration: 0.7},
];

export const FONT_FAMILIES = [
  'Plus Jakarta Sans',
  'DM Sans',
  'Noto Sans Bengali',
  'Hind Siliguri',
  'JetBrains Mono',
  'Georgia',
  'Impact',
  'Courier New',
];

export const TEXT_PRESETS: Array<{
  id: string;
  name: string;
  previewText: string;
  data: ClipTextData;
  defaultY: number;
}> = [
  {
    id: 'clean-title',
    name: 'Clean Title',
    previewText: 'Title Headline',
    defaultY: 0,
    data: {
      content: 'Your Title Here',
      fontFamily: 'Plus Jakarta Sans',
      fontSize: 72,
      fontWeight: '700',
      color: '#FFFFFF',
      align: 'center',
      letterSpacing: 0,
      lineHeight: 1.15,
      strokeColor: '#000000',
      strokeWidth: 0,
      shadowColor: 'rgba(0,0,0,0.65)',
      shadowBlur: 14,
      backgroundColor: '#000000',
      backgroundOpacity: 0,
      animationIn: 'fade',
      animationOut: 'fade',
      animationDuration: 0.4,
    },
  },
  {
    id: 'lower-third',
    name: 'Lower Third',
    previewText: 'Speaker Name',
    defaultY: 320,
    data: {
      content: 'ALEX RIVERA · CREATIVE DIRECTOR',
      fontFamily: 'Plus Jakarta Sans',
      fontSize: 34,
      fontWeight: '600',
      color: '#F3F4F8',
      align: 'center',
      letterSpacing: 2,
      lineHeight: 1.2,
      strokeColor: '#000000',
      strokeWidth: 0,
      shadowColor: 'rgba(0,0,0,0.4)',
      shadowBlur: 8,
      backgroundColor: '#6D5DFB',
      backgroundOpacity: 0.92,
      animationIn: 'slide-up',
      animationOut: 'fade',
      animationDuration: 0.4,
    },
  },
  {
    id: 'subtitle-bar',
    name: 'Subtitle Bar',
    previewText: 'Caption text',
    defaultY: 380,
    data: {
      content: 'Add your subtitle caption here',
      fontFamily: 'DM Sans',
      fontSize: 38,
      fontWeight: '500',
      color: '#FFFFFF',
      align: 'center',
      letterSpacing: 0,
      lineHeight: 1.3,
      strokeColor: '#000000',
      strokeWidth: 3,
      shadowColor: 'rgba(0,0,0,0.8)',
      shadowBlur: 6,
      backgroundColor: '#0B0C10',
      backgroundOpacity: 0.72,
      animationIn: 'fade',
      animationOut: 'fade',
      animationDuration: 0.25,
    },
  },
  {
    id: 'bold-opener',
    name: 'Bold Opener',
    previewText: 'CHAPTER 01',
    defaultY: 0,
    data: {
      content: 'CHAPTER ONE',
      fontFamily: 'Impact',
      fontSize: 96,
      fontWeight: '800',
      color: '#F8FAFC',
      align: 'center',
      letterSpacing: 4,
      lineHeight: 1.05,
      strokeColor: '#6D5DFB',
      strokeWidth: 4,
      shadowColor: 'rgba(109,93,251,0.45)',
      shadowBlur: 22,
      backgroundColor: '#000000',
      backgroundOpacity: 0,
      animationIn: 'scale',
      animationOut: 'fade',
      animationDuration: 0.5,
    },
  },
  {
    id: 'mono-tag',
    name: 'Timecode Stamp',
    previewText: 'SCENE 04 · 24FPS',
    defaultY: -360,
    data: {
      content: 'SCENE 01 · STUDIO CUT',
      fontFamily: 'JetBrains Mono',
      fontSize: 28,
      fontWeight: '600',
      color: '#E2E8F0',
      align: 'center',
      letterSpacing: 2,
      lineHeight: 1.2,
      strokeColor: '#000000',
      strokeWidth: 0,
      shadowColor: 'rgba(0,0,0,0.5)',
      shadowBlur: 6,
      backgroundColor: '#181922',
      backgroundOpacity: 0.85,
      animationIn: 'slide-down',
      animationOut: 'fade',
      animationDuration: 0.35,
    },
  },
];

export const STICKER_ITEMS: Array<{
  shape: StickerShape;
  name: string;
  primaryColor: string;
  secondaryColor: string;
  defaultLabel?: string;
}> = [
  {shape: 'arrow-right', name: 'Pointer Arrow', primaryColor: '#6D5DFB', secondaryColor: '#FFFFFF'},
  {shape: 'callout-box', name: 'Callout Tag', primaryColor: '#6D5DFB', secondaryColor: '#FFFFFF', defaultLabel: 'KEY MOMENT'},
  {shape: 'circle-badge', name: 'Accent Ring', primaryColor: '#22C55E', secondaryColor: '#FFFFFF'},
  {shape: 'progress-bar', name: 'Progress Bar', primaryColor: '#6D5DFB', secondaryColor: '#262836'},
  {shape: 'starburst', name: 'Highlight Star', primaryColor: '#F59E0B', secondaryColor: '#FFFFFF'},
  {shape: 'play-ring', name: 'Play Marker', primaryColor: '#EF4444', secondaryColor: '#FFFFFF'},
  {shape: 'frame-corner', name: 'Viewfinder Frame', primaryColor: '#F3F4F8', secondaryColor: '#6D5DFB'},
  {shape: 'divider-line', name: 'Rule Divider', primaryColor: '#6D5DFB', secondaryColor: '#F3F4F8'},
];
