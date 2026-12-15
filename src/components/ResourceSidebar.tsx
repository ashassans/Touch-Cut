import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Captions,
  ChevronLeft,
  Film,
  FolderPlus,
  Loader2,
  Music,
  Plus,
  Scissors,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Video,
  Wand2,
  X,
} from 'lucide-react';
import type {
  AnnotationKind,
  ClipAdjustments,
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
  StickerConfig,
  StockVideoHit,
  TextStyle,
  TimelineClip,
  TimelineMarker,
  TrackType,
  TransitionType,
  TtsVoiceName,
} from '../types/editor';
import { SYNTH_AUDIO_PRESETS, type SynthAudioPreset } from '../services/mediaEngine';
import { stripKeywordMarkers } from '../utils/banglaText';
import { FILTER_PRESETS } from '../utils/compositor';
import {
  DEFAULT_SILENCE_OPTIONS,
  type SilenceCutSummary,
  type SilenceRemovalOptions,
} from '../utils/silenceRemoval';
import { safeParseJsonResponse } from '../utils/stockCatalog';
import {
  DEFAULT_SRT_IMPORT_OPTIONS,
  filterCuesToTimeline,
  parseSrtOrVtt,
  shiftSubtitleCues,
  type SrtImportOptions,
} from '../utils/subtitles';
import { formatTimecode } from '../utils/timecode';
import { DocStudioPanel, VoiceNarrationSection } from './DocStudioPanel';
import { SliderNumberInput } from './ui/SliderNumberInput';
import { Tooltip } from './ui/Tooltip';

export type SidebarTab =
  | 'media'
  | 'audio'
  | 'text'
  | 'stickers'
  | 'effects'
  | 'transitions'
  | 'captions'
  | 'filters'
  | 'adjustment'
  | 'doc';

interface UploadProgressItem {
  id: string;
  name: string;
  progress: number;
}

const PIXABAY_CATEGORIES: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'Trending' },
  { id: 'nature', label: 'Nature' },
  { id: 'places', label: 'Urban' },
  { id: 'people', label: 'People' },
  { id: 'science', label: 'Cosmos' },
  { id: 'backgrounds', label: 'Abstract' },
  { id: 'buildings', label: 'City' },
  { id: 'travel', label: 'Travel' },
  { id: 'music', label: 'Music' },
];

interface ResourceSidebarProps {
  activeTab: SidebarTab;
  onChangeTab: (tab: SidebarTab) => void;
  drawerWidth?: number;
  drawerCollapsed?: boolean;
  onToggleDrawerCollapsed?: () => void;
  localAssets: MediaAsset[];
  timelineMediaIds: Set<string>;
  onImportFiles: (files: FileList) => Promise<void>;
  onAddStockHit?: (hit: StockVideoHit, targetTrack: 'main' | 'overlay') => Promise<void>;
  onAddAssetToTimeline: (asset: MediaAsset, targetTrack: TrackType) => void;
  onDeleteLocalAsset: (assetId: string) => Promise<void>;
  onAddSynthAudio?: (preset: SynthAudioPreset, autoSync: boolean) => Promise<void>;
  onAddTextPreset: (preset: Partial<TextStyle>, label: string) => void;
  onAddSticker?: (sticker: StickerConfig) => void;
  onImportSubtitles: (rawText: string, options?: SrtImportOptions) => void;
  onGenerateSubtitles: (scriptText: string, secPerCue: number, wordHighlight?: boolean) => void;
  onAutoTranscribeCaptions: (opts: {
    clipId: string;
    languageHint: 'auto' | 'en' | 'bn';
    wordHighlight: boolean;
  }) => Promise<void>;
  onExportSrt: () => void;
  hasTextClips: boolean;
  onApplyFilter: (filterId: FilterPresetId) => void;
  onPreviewFilter?: (filterId: FilterPresetId | null) => void;
  onUpdateAdjustments?: (patch: Partial<ClipAdjustments>, label?: string) => void;
  onResetAdjustments?: () => void;
  onAddEffect: (effectId: EffectPresetId, label: string) => void;
  onPreviewEffect?: (effectId: EffectPresetId | null) => void;
  onApplyTransition: (transitionId: TransitionType, duration: number, applyAll?: boolean) => void;
  onPreviewTransition?: (transitionId: TransitionType | null, duration?: number) => void;
  activeFilter: FilterPresetId;
  // Documentary Studio props
  project: ProjectDocument;
  playheadTime: number;
  selectedClip: TimelineClip | null;
  isRecordingVo: boolean;
  voElapsedSec: number;
  voLevel: number;
  playWhileRecording: boolean;
  autoDuckOnVo: boolean;
  onTogglePlayWhileRecording: () => void;
  onToggleAutoDuckOnVo: () => void;
  onStartVoiceoverRecording: () => void;
  onStopVoiceoverRecording: () => void;
  onGenerateTtsVoiceover: (params: {
    text: string;
    voiceName: TtsVoiceName;
    style: string;
    audioBlob: Blob;
  }) => Promise<void>;
  onApplyKenBurns: (preset: KenBurnsPreset) => void;
  onAddDocCard: (card: DocCardConfig, label: string) => void;
  onAddDocChart: (cfg: DocChartConfig, label: string) => void;
  onAddDocNewspaper: (cfg: DocNewspaperConfig, label: string) => void;
  onAddDocSplitCompare: (cfg: DocSplitCompareConfig, label: string) => void;
  onAddAnnotation: (kind: AnnotationKind) => void;
  onAddDocMap: (cfg: DocMapConfig, label: string) => void;
  onAddDocTimelineBar: (cfg: DocTimelineBarConfig, label: string) => void;
  onAddMarker: (label?: string, color?: MarkerColor) => void;
  onUpdateMarker: (markerId: string, patch: Partial<TimelineMarker>) => void;
  onDeleteMarker: (markerId: string) => void;
  onSeek: (time: number) => void;
  onUpdateProjectNotes: (notes: string) => void;
  onLoudnessMatchAll: () => void;
  onPreviewSilences?: (
    clipId: string,
    opts: SilenceRemovalOptions
  ) => Promise<SilenceCutSummary | null> | SilenceCutSummary | null;
  onRemoveSilences?: (clipId: string, opts: SilenceRemovalOptions) => Promise<void> | void;
  compactMobile?: boolean;
}

const TEXT_PRESETS: Array<{ label: string; subtitle: string; style: Partial<TextStyle> }> = [
  {
    label: 'Default Title',
    subtitle: 'Plus Jakarta · Pop',
    style: {
      text: 'TOUCH CUT',
      fontFamily: 'Plus Jakarta Sans',
      fontSize: 64,
      color: '#FFFFFF',
      backgroundColor: 'transparent',
      strokeColor: '#000000',
      strokeWidth: 4,
      animation: 'pop',
    },
  },
  {
    label: 'Blue Highlight',
    subtitle: 'Caption Box · Slide',
    style: {
      text: 'Creator Studio',
      fontFamily: 'DM Sans',
      fontSize: 42,
      color: '#FFFFFF',
      backgroundColor: '#2563EB',
      strokeColor: '#000000',
      strokeWidth: 0,
      animation: 'slide-up',
    },
  },
  {
    label: 'Condensed Title',
    subtitle: 'Oswald · Cinema',
    style: {
      text: 'CINEMATIC REEL',
      fontFamily: 'Oswald',
      fontSize: 68,
      color: '#FDE68A',
      backgroundColor: 'rgba(0,0,0,0.65)',
      strokeColor: '#000000',
      strokeWidth: 2,
      animation: 'fade',
    },
  },
  {
    label: 'Editorial Quote',
    subtitle: 'Playfair · Fade',
    style: {
      text: 'Golden hour stillness',
      fontFamily: 'Playfair Display',
      fontSize: 48,
      color: '#F8FAFC',
      backgroundColor: 'transparent',
      strokeColor: '#0F172A',
      strokeWidth: 2,
      animation: 'fade',
    },
  },
  {
    label: 'Timecode Label',
    subtitle: 'Mono · Typewriter',
    style: {
      text: 'REC 00:01:24',
      fontFamily: 'JetBrains Mono',
      fontSize: 34,
      color: '#60A5FA',
      backgroundColor: 'rgba(9,9,11,0.85)',
      strokeColor: '#000000',
      strokeWidth: 0,
      animation: 'typewriter',
    },
  },
  {
    label: 'Neon Gradient',
    subtitle: 'Bebas · Bounce',
    style: {
      text: 'NEXT LEVEL',
      fontFamily: 'Bebas Neue',
      fontSize: 74,
      color: '#FFFFFF',
      gradientEnabled: true,
      gradientStart: '#3B82F6',
      gradientEnd: '#EC4899',
      gradientAngle: 90,
      shadowEnabled: true,
      shadowColor: 'rgba(0,0,0,0.85)',
      shadowBlur: 14,
      strokeColor: '#09090B',
      strokeWidth: 3,
      animation: 'bounce',
    },
  },
  {
    label: 'Karaoke Sub',
    subtitle: 'Montserrat · Karaoke',
    style: {
      text: 'Feel the golden ocean light',
      fontFamily: 'Montserrat',
      fontSize: 38,
      color: '#60A5FA',
      backgroundColor: 'rgba(0,0,0,0.72)',
      strokeColor: '#000000',
      strokeWidth: 2,
      shadowEnabled: true,
      isSubtitle: true,
      animation: 'karaoke',
    },
  },
  {
    label: 'Breaking Banner',
    subtitle: 'Bebas · Wipe Reveal',
    style: {
      text: 'BREAKING REPORT',
      fontFamily: 'Bebas Neue',
      fontSize: 54,
      color: '#FFFFFF',
      backgroundColor: '#DC2626',
      strokeColor: '#000000',
      strokeWidth: 0,
      animation: 'reveal-bar',
    },
  },
  {
    label: 'Cinema Chapter',
    subtitle: 'Cinzel · Zoom In',
    style: {
      text: 'ACT I · THE ORIGIN',
      fontFamily: 'Cinzel',
      fontSize: 52,
      color: '#FDE68A',
      backgroundColor: 'transparent',
      strokeColor: '#09090B',
      strokeWidth: 3,
      shadowEnabled: true,
      animation: 'zoom-in',
    },
  },
  {
    label: 'Viral Yellow Hook',
    subtitle: 'Anton · Elastic Pop',
    style: {
      text: 'WAIT FOR IT!',
      fontFamily: 'Anton',
      fontSize: 72,
      color: '#FACC15',
      backgroundColor: 'transparent',
      strokeColor: '#09090B',
      strokeWidth: 6,
      shadowEnabled: true,
      shadowBlur: 12,
      animation: 'scale-bounce',
    },
  },
  {
    label: 'Neon Flicker',
    subtitle: 'Montserrat · Neon',
    style: {
      text: 'ELECTRIC NIGHTS',
      fontFamily: 'Montserrat',
      fontSize: 56,
      color: '#60A5FA',
      backgroundColor: 'transparent',
      strokeColor: '#0F172A',
      strokeWidth: 2,
      animation: 'neon-flicker',
    },
  },
  {
    label: 'Minimal Tag',
    subtitle: 'Space Grotesk · Slide',
    style: {
      text: 'Archive 1998 · Dhaka',
      fontFamily: 'Space Grotesk',
      fontSize: 36,
      color: '#F4F4F5',
      backgroundColor: 'rgba(24,24,27,0.88)',
      strokeColor: '#000000',
      strokeWidth: 0,
      animation: 'slide-down',
    },
  },
  {
    label: 'Cyber Glitch',
    subtitle: 'Space Grotesk · Glitch',
    style: {
      text: 'SYSTEM OVERRIDE',
      fontFamily: 'Space Grotesk',
      fontSize: 54,
      color: '#38BDF8',
      backgroundColor: 'transparent',
      strokeColor: '#09090B',
      strokeWidth: 3,
      animation: 'glitch',
    },
  },
  {
    label: 'Handwritten Script',
    subtitle: 'Pacifico · Wave',
    style: {
      text: 'Untold Stories',
      fontFamily: 'Pacifico',
      fontSize: 58,
      color: '#FEF3C7',
      backgroundColor: 'transparent',
      strokeColor: '#1E1B18',
      strokeWidth: 3,
      shadowEnabled: true,
      animation: 'wave',
    },
  },
  {
    label: 'Bangla Word Pop',
    subtitle: 'Noto Sans Bengali',
    style: {
      text: 'গল্পের প্রতিটি শব্দ',
      fontFamily: 'Noto Sans Bengali',
      fontSize: 48,
      color: '#FFFFFF',
      backgroundColor: 'rgba(9,9,11,0.72)',
      strokeColor: '#000000',
      strokeWidth: 3,
      shadowEnabled: true,
      animation: 'word-pop',
    },
  },
  {
    label: 'Bangla Slam Shake',
    subtitle: 'Baloo Da 2 · Impact',
    style: {
      text: 'চমৎকার সূচনা',
      fontFamily: 'Baloo Da 2',
      fontSize: 60,
      color: '#FDE68A',
      backgroundColor: 'transparent',
      strokeColor: '#09090B',
      strokeWidth: 5,
      shadowEnabled: true,
      animation: 'slam-shake',
    },
  },
  {
    label: 'Bangla Keyword Punch',
    subtitle: 'Noto Bengali · *Accent*',
    style: {
      text: 'বাংলাদেশের *অসাধারণ* গল্প',
      fontFamily: 'Noto Sans Bengali',
      fontSize: 46,
      color: '#FFFFFF',
      wordHighlightColor: '#FACC15',
      backgroundColor: 'rgba(0,0,0,0.68)',
      strokeColor: '#000000',
      strokeWidth: 3,
      shadowEnabled: true,
      animation: 'keyword-punch',
    },
  },
  {
    label: 'Bangla Line Reveal',
    subtitle: 'Baloo Da 2 · Reveal',
    style: {
      text: 'সত্যিকারের কাহিনি',
      fontFamily: 'Baloo Da 2',
      fontSize: 52,
      color: '#38BDF8',
      backgroundColor: 'rgba(9,9,11,0.78)',
      strokeColor: '#09090B',
      strokeWidth: 2,
      shadowEnabled: true,
      animation: 'line-reveal',
    },
  },
];

const STICKER_PRESETS: Array<{ kind: StickerConfig['kind']; label: string }> = [
  { kind: 'arrow-right', label: 'Pointer Arrow' },
  { kind: 'arrow-curved', label: 'Curved Callout' },
  { kind: 'sparkle', label: 'Sparkle Star' },
  { kind: 'star-burst', label: 'Star Burst' },
  { kind: 'heart', label: 'Like Heart' },
  { kind: 'flame', label: 'Trending Flame' },
  { kind: 'subscribe', label: 'Subscribe Tag' },
  { kind: 'live-dot', label: 'LIVE Badge' },
  { kind: 'rec-tag', label: 'REC Indicator' },
  { kind: 'badge-new', label: 'NEW Pill' },
  { kind: 'check-circle', label: 'Verified Check' },
  { kind: 'location-badge', label: 'Map Pin' },
  { kind: 'speech-callout', label: 'Speech Bubble' },
  { kind: 'thumbs-up', label: 'Thumbs Up' },
  { kind: 'bolt', label: 'Lightning Bolt' },
  { kind: 'crown', label: 'Gold Crown' },
  { kind: 'play-btn', label: 'Play Button' },
  { kind: 'warning-tri', label: 'Alert Triangle' },
  { kind: 'quote-marks', label: 'Quote Marks' },
  { kind: 'target-reticle', label: 'Focus Target' },
];

const ADJUSTMENT_GRADE_PRESETS: Array<{
  label: string;
  desc: string;
  swatch: string;
  patch: Partial<ClipAdjustments>;
}> = [
  {
    label: 'Cinematic Punch',
    desc: 'Contrast +22 · Sat +14',
    swatch: 'linear-gradient(135deg, #1E293B 0%, #3B82F6 100%)',
    patch: { contrast: 22, saturation: 14, brightness: -4, vignette: 24, temperature: 6 },
  },
  {
    label: 'Cobalt & Amber',
    desc: 'Warm skin · Cool shadows',
    swatch: 'linear-gradient(135deg, #1E3A8A 0%, #F59E0B 100%)',
    patch: { temperature: 24, tint: -8, contrast: 16, saturation: 18 },
  },
  {
    label: 'Soft Matte',
    desc: 'Lifted shadow · Muted sat',
    swatch: 'linear-gradient(135deg, #27272A 0%, #71717A 100%)',
    patch: { contrast: -14, brightness: 8, saturation: -18, vignette: 12 },
  },
  {
    label: 'Crisp Daylight',
    desc: 'Clean neutral balance',
    swatch: 'linear-gradient(135deg, #38BDF8 0%, #F8FAFC 100%)',
    patch: { brightness: 10, contrast: 12, saturation: 10, temperature: -8, vignette: 0 },
  },
  {
    label: 'Moody Noir',
    desc: 'Monochrome silver',
    swatch: 'linear-gradient(135deg, #09090B 0%, #A1A1AA 100%)',
    patch: { saturation: -100, contrast: 32, brightness: -6, vignette: 40 },
  },
  {
    label: 'Golden Film',
    desc: 'Sunset warmth',
    swatch: 'linear-gradient(135deg, #7C2D12 0%, #FBBF24 100%)',
    patch: { temperature: 34, tint: 10, brightness: 4, saturation: 16, vignette: 20 },
  },
];

const EFFECT_PRESETS: Array<{
  id: EffectPresetId;
  label: string;
  desc: string;
  previewBg: string;
}> = [
  {
    id: 'cinematic-bars',
    label: 'Cinema 2.39:1',
    desc: 'Letterbox mattes',
    previewBg: 'linear-gradient(180deg, #000 0%, #000 18%, #283344 19%, #3d4f66 81%, #000 82%, #000 100%)',
  },
  {
    id: 'film-grain',
    label: '35mm Film Grain',
    desc: 'Analog texture',
    previewBg: 'linear-gradient(135deg, #2b241d 0%, #5c4b37 55%, #1e1914 100%)',
  },
  {
    id: 'rgb-split',
    label: 'Chromatic Pulse',
    desc: 'Prism RGB shimmer',
    previewBg: 'linear-gradient(120deg, #3B82F6 0%, #18181B 48%, #FB7185 100%)',
  },
  {
    id: 'vignette-pulse',
    label: 'Beat Vignette',
    desc: 'Edge pulse',
    previewBg: 'radial-gradient(circle, #384152 15%, #0e1015 88%)',
  },
  {
    id: 'blur',
    label: 'Dreamy Blur',
    desc: 'Soft optical glow',
    previewBg: 'linear-gradient(135deg, #1d3557 0%, #457b9d 50%, #a8dadc 100%)',
  },
  {
    id: 'glitch',
    label: 'VHS Glitch',
    desc: 'Scanline tear',
    previewBg: 'linear-gradient(90deg, #0f172a 0%, #312e81 45%, #ec4899 100%)',
  },
  {
    id: 'shake',
    label: 'Camera Shake',
    desc: 'Handheld motion',
    previewBg: 'linear-gradient(135deg, #1f2937 0%, #4b5563 50%, #111827 100%)',
  },
  {
    id: 'light-leak',
    label: 'Warm Light Leak',
    desc: 'Golden flare wash',
    previewBg: 'radial-gradient(circle at 25% 30%, #FB923C 0%, #E11D48 45%, #18181B 95%)',
  },
  {
    id: 'sepia-archive',
    label: 'Archive Reel',
    desc: 'Vintage film dust',
    previewBg: 'linear-gradient(135deg, #452719 0%, #926239 55%, #1C140D 100%)',
  },
  {
    id: 'crt-scanlines',
    label: 'CRT Scanlines',
    desc: 'Retro broadcast',
    previewBg: 'repeating-linear-gradient(180deg, #0F172A 0px, #0F172A 3px, #1E3A8A 3px, #1E3A8A 5px)',
  },
  {
    id: 'zoom-pulse',
    label: 'Beat Zoom Pulse',
    desc: 'Rhythmic bump',
    previewBg: 'radial-gradient(circle, #3B82F6 0%, #1E293B 60%, #09090B 100%)',
  },
  {
    id: 'prism-blur',
    label: 'Radial Halo',
    desc: 'Dream prism glow',
    previewBg: 'linear-gradient(135deg, #1E1B4B 0%, #38BDF8 50%, #A855F7 100%)',
  },
  {
    id: 'duotone-cine',
    label: 'Duotone Cobalt',
    desc: 'Deep blue tint',
    previewBg: 'linear-gradient(135deg, #1D4ED8 0%, #06B6D4 100%)',
  },
];

const RailCloudMediaIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="w-[13px] h-[13px]">
    <path d="M7 18.2h10a3.8 3.8 0 0 0 .7-7.53A5.3 5.3 0 0 0 7.4 9.1 4.2 4.2 0 0 0 7 18.2Z" />
    <path d="M12 15.2V9.8" />
    <path d="m9.6 12.1 2.4-2.4 2.4 2.4" />
  </svg>
);

const RailTextIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="w-[13px] h-[13px]">
    <path d="M6 7V5.5h12V7" />
    <path d="M12 5.5v13" />
    <path d="M9.5 18.5h5" />
  </svg>
);

const RailElementsIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="w-[13px] h-[13px]">
    <rect x="4.5" y="4.5" width="5.5" height="5.5" rx="1.2" />
    <path d="M16.75 4.5v5.5M14 7.25h5.5" />
    <circle cx="16.75" cy="16.5" r="2.75" />
    <path d="M7.25 19.2s-2.9-1.75-2.9-3.55a1.65 1.65 0 0 1 2.9-1.05 1.65 1.65 0 0 1 2.9 1.05c0 1.8-2.9 3.55-2.9 3.55Z" />
  </svg>
);

const RailEffectsIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="w-[13px] h-[13px]">
    <path d="m10.5 4.2 1.6 3.5 3.8.5-2.8 2.6.7 3.7-3.3-1.8-3.3 1.8.7-3.7-2.8-2.6 3.8-.5 1.6-3.5Z" />
    <path d="m14.2 14.2 5.1 5.1" />
  </svg>
);

const RailTransitionsIcon = ({ className = 'w-[13px] h-[13px]' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M4.5 6.8v10.4L11.4 12 4.5 6.8Z" />
    <path d="M19.5 6.8v10.4L12.6 12l6.9-5.2Z" />
  </svg>
);

const RailCaptionsIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="w-[13px] h-[13px]">
    <rect x="3.8" y="5.5" width="16.4" height="13" rx="2.4" />
    <path d="M7.5 10.5h4.5M14.5 10.5h2M7.5 14h2.5M12.5 14h4" />
  </svg>
);

const RailFiltersIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="w-[13px] h-[13px]">
    <circle cx="12" cy="8.5" r="4" />
    <circle cx="9.2" cy="14.5" r="4" />
    <circle cx="14.8" cy="14.5" r="4" />
  </svg>
);

const RailTranscriptIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="w-[13px] h-[13px]">
    <path d="M5 7h11M5 11.5h6M5 16h5" />
    <circle cx="16.8" cy="14.2" r="1.6" />
    <circle cx="16.8" cy="18.2" r="1.6" />
    <path d="m14.8 14.9-2.8 1.3M14.8 17.5l-2.8-1.3" />
  </svg>
);

const TRANSITION_CARDS: Array<{
  id: TransitionType;
  label: string;
  desc: string;
  gradient: string;
}> = [
  { id: 'fade', label: 'Fade', desc: 'Clean fade in', gradient: 'linear-gradient(125deg, #09090B 20%, #1E3A8A 85%)' },
  { id: 'cross-dissolve', label: 'Dissolve', desc: 'Smooth blend', gradient: 'linear-gradient(125deg, #1E293B 0%, #2563EB 100%)' },
  { id: 'fade-gold', label: 'Warm Gold', desc: 'Amber glow fade', gradient: 'linear-gradient(125deg, #1C1917 0%, #D97706 100%)' },
  { id: 'slide-left', label: 'Slide Left', desc: 'Push from right', gradient: 'linear-gradient(90deg, #18181B 48%, #3B82F6 52%, #1E293B 100%)' },
  { id: 'slide-right', label: 'Slide Right', desc: 'Push from left', gradient: 'linear-gradient(270deg, #18181B 48%, #3B82F6 52%, #1E293B 100%)' },
  { id: 'slide-up', label: 'Slide Up', desc: 'Rise from bottom', gradient: 'linear-gradient(0deg, #3B82F6 45%, #18181B 55%)' },
  { id: 'wipe-right', label: 'Wipe Right', desc: 'Linear edge wipe', gradient: 'linear-gradient(90deg, #2563EB 48%, #09090B 52%)' },
  { id: 'iris-in', label: 'Iris Reveal', desc: 'Circle focus open', gradient: 'radial-gradient(circle, #3B82F6 35%, #09090B 75%)' },
  { id: 'zoom-in', label: 'Zoom In', desc: 'Punch in', gradient: 'radial-gradient(circle, #3B82F6 0%, #1E293B 60%, #09090B 100%)' },
  { id: 'zoom-out', label: 'Zoom Out', desc: 'Pull back', gradient: 'radial-gradient(circle, #18181B 25%, #1D4ED8 72%, #09090B 100%)' },
  { id: 'spin-zoom', label: 'Spin Zoom', desc: 'Twist & punch in', gradient: 'conic-gradient(from 45deg, #1E3A8A, #3B82F6, #09090B)' },
  { id: 'blur', label: 'Mix Blur', desc: 'Lens dissolve', gradient: 'linear-gradient(135deg, #27272A 0%, #3B82F6 50%, #18181B 100%)' },
  { id: 'glitch', label: 'Glitch', desc: 'RGB tear', gradient: 'linear-gradient(90deg, #121826 0%, #3B82F6 42%, #F43F5E 65%, #09090B 100%)' },
  { id: 'shake', label: 'Whip Shake', desc: 'Impact jolt', gradient: 'linear-gradient(135deg, #18181B 0%, #3F3F46 50%, #09090B 100%)' },
  { id: 'flash', label: 'White Flash', desc: 'Bright cut', gradient: 'linear-gradient(90deg, #18181B 0%, #EFF6FF 50%, #18181B 100%)' },
  { id: 'custom', label: 'Custom', desc: 'Slide & spin', gradient: 'linear-gradient(135deg, #18181B 0%, #2563EB 100%)' },
  { id: 'none', label: 'None', desc: 'Hard cut', gradient: 'linear-gradient(90deg, #18181B 49%, #27272A 51%)' },
];

const SceneAVisual: React.FC = () => (
  <div className="absolute inset-0 bg-gradient-to-br from-[#161C2C] via-[#212D45] to-[#111520] flex items-end justify-between overflow-hidden">
    <div className="w-6 h-6 rounded-full bg-blue-400/25 blur-[2px] absolute top-1.5 left-2.5" />
    <svg viewBox="0 0 120 48" preserveAspectRatio="none" className="w-full h-full opacity-90">
      <path d="M0 48 L0 32 L26 20 L48 31 L78 15 L120 34 L120 48 Z" fill="#0F172A" />
      <path d="M0 48 L22 36 L44 41 L74 28 L104 39 L120 36 L120 48 Z" fill="#1E293B" />
    </svg>
    <span className="absolute top-1 left-1.5 text-[8px] font-semibold uppercase tracking-wider text-white/45">
      A
    </span>
  </div>
);

const SceneBVisual: React.FC = () => (
  <div className="absolute inset-0 bg-gradient-to-br from-[#172554] via-[#1D4ED8] to-[#0F172A] flex items-end justify-between overflow-hidden">
    <div className="w-7 h-7 rounded-full bg-[#F59E0B]/45 blur-[1px] absolute top-1.5 right-3" />
    <svg viewBox="0 0 120 48" preserveAspectRatio="none" className="w-full h-full opacity-95">
      <path d="M0 48 L0 35 Q32 21 62 32 T120 27 L120 48 Z" fill="#0F172A" />
      <path d="M0 48 Q40 34 75 40 T120 36 L120 48 Z" fill="#3B82F6" fillOpacity="0.32" />
    </svg>
    <span className="absolute top-1 right-1.5 text-[8px] font-semibold uppercase tracking-wider text-blue-200/80">
      B
    </span>
  </div>
);

const TransitionCardVisual: React.FC<{ id: TransitionType; selected: boolean }> = ({
  id,
  selected,
}) => {
  const pausedStyle: React.CSSProperties = { animationDelay: '-0.68s' };

  return (
    <div
      className={`h-14 w-full relative overflow-hidden bg-[#0F1117] ${
        selected ? 'tc-tr-active' : ''
      }`}
    >
      {id === 'none' ? (
        <div className="absolute inset-0 flex">
          <div className="relative w-1/2 h-full overflow-hidden border-r border-white/25">
            <SceneAVisual />
          </div>
          <div className="relative w-1/2 h-full overflow-hidden">
            <SceneBVisual />
          </div>
        </div>
      ) : id === 'slide-left' ? (
        <>
          <div className="absolute inset-0 tc-tr-layer-slide-a tc-tr-paused" style={pausedStyle}>
            <SceneAVisual />
          </div>
          <div className="absolute inset-0 tc-tr-layer-slide-b tc-tr-paused" style={pausedStyle}>
            <SceneBVisual />
          </div>
        </>
      ) : id === 'slide-right' ? (
        <>
          <div className="absolute inset-0 tc-tr-layer-slide-right-a tc-tr-paused" style={pausedStyle}>
            <SceneAVisual />
          </div>
          <div className="absolute inset-0 tc-tr-layer-slide-right-b tc-tr-paused" style={pausedStyle}>
            <SceneBVisual />
          </div>
        </>
      ) : id === 'slide-up' ? (
        <>
          <div className="absolute inset-0 tc-tr-layer-slide-up-a tc-tr-paused" style={pausedStyle}>
            <SceneAVisual />
          </div>
          <div className="absolute inset-0 tc-tr-layer-slide-up-b tc-tr-paused" style={pausedStyle}>
            <SceneBVisual />
          </div>
        </>
      ) : id === 'fade' ? (
        <>
          <div className="absolute inset-0 bg-[#08090C]" />
          <div className="absolute inset-0 tc-tr-layer-fade tc-tr-paused" style={pausedStyle}>
            <SceneBVisual />
          </div>
        </>
      ) : (
        <>
          <SceneAVisual />
          <div
            style={pausedStyle}
            className={`absolute inset-0 tc-tr-paused ${
              id === 'cross-dissolve'
                ? 'tc-tr-layer-dissolve'
                : id === 'wipe-right'
                  ? 'tc-tr-layer-wipe-right'
                  : id === 'iris-in'
                    ? 'tc-tr-layer-iris-in'
                    : id === 'spin-zoom'
                      ? 'tc-tr-layer-spin-zoom'
                      : id === 'zoom-in'
                        ? 'tc-tr-layer-zoom-in'
                        : id === 'zoom-out'
                          ? 'tc-tr-layer-zoom-out'
                          : id === 'blur'
                            ? 'tc-tr-layer-blur'
                            : id === 'glitch'
                              ? 'tc-tr-layer-glitch'
                              : id === 'shake'
                                ? 'tc-tr-layer-shake'
                                : id === 'custom'
                                  ? 'tc-tr-layer-custom'
                                  : 'tc-tr-layer-dissolve'
            }`}
          >
            <SceneBVisual />
          </div>
          {id === 'flash' && (
            <div
              style={pausedStyle}
              className="absolute inset-0 bg-white tc-tr-layer-flash tc-tr-paused pointer-events-none"
            />
          )}
          {id === 'fade-gold' && (
            <div
              style={pausedStyle}
              className="absolute inset-0 bg-amber-400 tc-tr-layer-gold tc-tr-paused pointer-events-none"
            />
          )}
        </>
      )}

      {/* Subtle center bowtie badge */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <span
          className={`w-6 h-6 rounded-full flex items-center justify-center backdrop-blur-[2px] border transition-all duration-200 group-hover:scale-110 ${
            selected
              ? 'bg-[#00E5D1]/20 border-[#00E5D1]/80 text-[#00E5D1]'
              : 'bg-black/45 border-white/15 text-white/85 group-hover:border-[#00E5D1]/60 group-hover:text-[#00E5D1]'
          }`}
        >
          <RailTransitionsIcon className="w-3.5 h-3.5" />
        </span>
      </div>
    </div>
  );
};

const StickerSvgPreview: React.FC<{ kind: StickerConfig['kind']; color: string }> = ({ kind, color }) => {
  switch (kind) {
    case 'arrow-right':
      return (
        <svg viewBox="0 0 48 48" className="w-8 h-8">
          <path d="M8 19h18v-8l14 13-14 13v-8H8z" fill={color} />
        </svg>
      );
    case 'arrow-curved':
      return (
        <svg viewBox="0 0 48 48" className="w-8 h-8" fill="none">
          <path d="M10 34Q20 12 37 22" stroke={color} strokeWidth="4" strokeLinecap="round" />
          <path d="M30 15l8 7-7 6" stroke={color} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'heart':
      return (
        <svg viewBox="0 0 48 48" className="w-8 h-8">
          <path d="M24 39S9 29 9 18c0-5 4-9 9-9 3 0 5 2 6 4 1-2 3-4 6-4 5 0 9 4 9 9 0 11-15 21-15 21z" fill={color} />
        </svg>
      );
    case 'sparkle':
      return (
        <svg viewBox="0 0 48 48" className="w-8 h-8">
          <path d="M24 6l4.5 13.5L42 24l-13.5 4.5L24 42l-4.5-13.5L6 24l13.5-4.5z" fill={color} />
        </svg>
      );
    case 'star-burst':
      return (
        <svg viewBox="0 0 48 48" className="w-8 h-8">
          <polygon
            points="24,5 28,16 40,12 32,22 43,29 31,32 34,43 24,35 14,43 17,32 5,29 16,22 8,12 20,16"
            fill={color}
          />
        </svg>
      );
    case 'flame':
      return (
        <svg viewBox="0 0 48 48" className="w-8 h-8">
          <path d="M24 6c9 10 13 18 9 27-2 5-6 8-9 8s-7-3-9-8c-4-9 0-17 9-27z" fill={color} />
          <path d="M24 20c4 5 5 10 3 15-1 2-2 4-3 4s-2-2-3-4c-2-5-1-10 3-15z" fill="#F59E0B" />
        </svg>
      );
    case 'check-circle':
      return (
        <svg viewBox="0 0 48 48" className="w-8 h-8">
          <circle cx="24" cy="24" r="16" fill={color} />
          <path d="M16 24l5 5 11-11" fill="none" stroke="#09090B" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'location-badge':
      return (
        <svg viewBox="0 0 48 48" className="w-8 h-8">
          <path d="M24 8a12 12 0 0 0-12 12c0 9 12 20 12 20s12-11 12-20a12 12 0 0 0-12-12z" fill={color} />
          <circle cx="24" cy="20" r="4.5" fill="#09090B" />
        </svg>
      );
    case 'speech-callout':
      return (
        <svg viewBox="0 0 48 48" className="w-8 h-8">
          <rect x="8" y="11" width="32" height="20" rx="6" fill={color} />
          <polygon points="16,31 12,39 22,31" fill={color} />
        </svg>
      );
    case 'thumbs-up':
      return (
        <svg viewBox="0 0 48 48" className="w-8 h-8">
          <rect x="8" y="21" width="8" height="17" rx="2.5" fill={color} />
          <path d="M18 20h16a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H18V20z" fill={color} />
          <rect x="20" y="9" width="7" height="14" rx="3" fill={color} />
        </svg>
      );
    case 'bolt':
      return (
        <svg viewBox="0 0 48 48" className="w-8 h-8">
          <polygon points="27,5 12,26 23,26 20,43 36,22 25,22" fill={color} />
        </svg>
      );
    case 'crown':
      return (
        <svg viewBox="0 0 48 48" className="w-8 h-8">
          <polygon points="8,34 6,16 16,24 24,10 32,24 42,16 40,34" fill={color} />
          <rect x="8" y="36" width="32" height="4" rx="1.5" fill="#F59E0B" />
        </svg>
      );
    case 'play-btn':
      return (
        <svg viewBox="0 0 48 48" className="w-8 h-8">
          <rect x="6" y="11" width="36" height="26" rx="8" fill={color} />
          <polygon points="20,17 20,31 32,24" fill="#09090B" />
        </svg>
      );
    case 'warning-tri':
      return (
        <svg viewBox="0 0 48 48" className="w-8 h-8">
          <polygon points="24,7 42,38 6,38" fill={color} />
          <rect x="22.2" y="18" width="3.6" height="11" rx="1.5" fill="#09090B" />
          <circle cx="24" cy="33.5" r="2" fill="#09090B" />
        </svg>
      );
    case 'quote-marks':
      return (
        <span className="text-2xl font-serif font-black leading-none" style={{ color }}>
          “ ”
        </span>
      );
    case 'target-reticle':
      return (
        <svg viewBox="0 0 48 48" className="w-8 h-8" fill="none">
          <circle cx="24" cy="24" r="14" stroke={color} strokeWidth="2.8" />
          <circle cx="24" cy="24" r="5" stroke={color} strokeWidth="2.5" />
          <path d="M5 24h9M34 24h9M24 5v9M24 34v9" stroke={color} strokeWidth="2.8" strokeLinecap="round" />
        </svg>
      );
    case 'rec-tag':
      return (
        <span className="px-2 py-0.5 rounded bg-zinc-950 border border-white/25 text-[10px] font-mono-num font-bold text-zinc-100 inline-flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
          REC
        </span>
      );
    case 'live-dot':
      return (
        <span className="px-2 py-0.5 rounded bg-zinc-950 border border-red-500 text-[10px] font-bold text-zinc-100 inline-flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
          LIVE
        </span>
      );
    case 'subscribe':
      return (
        <span
          className="px-2 py-0.5 rounded text-[9px] font-extrabold text-zinc-950"
          style={{ backgroundColor: color }}
        >
          SUBSCRIBE
        </span>
      );
    default:
      return (
        <span
          className="px-2.5 py-0.5 rounded text-[10px] font-extrabold text-zinc-950"
          style={{ backgroundColor: color }}
        >
          NEW
        </span>
      );
  }
};

export const ResourceSidebar: React.FC<ResourceSidebarProps> = React.memo(({
  activeTab,
  onChangeTab,
  drawerWidth = 324,
  drawerCollapsed: controlledCollapsed,
  onToggleDrawerCollapsed,
  localAssets,
  timelineMediaIds,
  onImportFiles,
  onAddStockHit,
  onAddAssetToTimeline,
  onDeleteLocalAsset,
  onAddSynthAudio,
  onAddTextPreset,
  onAddSticker,
  onImportSubtitles,
  onGenerateSubtitles,
  onAutoTranscribeCaptions,
  onExportSrt,
  hasTextClips,
  onApplyFilter,
  onPreviewFilter,
  onUpdateAdjustments,
  onResetAdjustments,
  onAddEffect,
  onPreviewEffect,
  onApplyTransition,
  onPreviewTransition,
  activeFilter,
  project,
  playheadTime,
  selectedClip,
  isRecordingVo,
  voElapsedSec,
  voLevel,
  playWhileRecording,
  autoDuckOnVo,
  onTogglePlayWhileRecording,
  onToggleAutoDuckOnVo,
  onStartVoiceoverRecording,
  onStopVoiceoverRecording,
  onGenerateTtsVoiceover,
  onApplyKenBurns,
  onAddDocCard,
  onAddDocChart,
  onAddDocNewspaper,
  onAddDocSplitCompare,
  onAddAnnotation,
  onAddDocMap,
  onAddDocTimelineBar,
  onAddMarker,
  onUpdateMarker,
  onDeleteMarker,
  onSeek,
  onUpdateProjectNotes,
  onLoudnessMatchAll,
  onPreviewSilences,
  onRemoveSilences,
  compactMobile = false,
}) => {
  const [internalCollapsed, setInternalCollapsed] = useState(false);
  const drawerCollapsed = controlledCollapsed ?? internalCollapsed;

  const [transitionDur, setTransitionDur] = useState(0.5);
  const [textSubTab, setTextSubTab] = useState<'templates' | 'subtitles'>('templates');
  const [audioSubTab, setAudioSubTab] = useState<'sound' | 'tts'>('sound');
  const [stickerColor, setStickerColor] = useState('#00E5D1');
  const [subScript, setSubScript] = useState('');
  const [subCueSec, setSubCueSec] = useState(2);
  const [wordHighlightSubs, setWordHighlightSubs] = useState(true);
  const [captionLang, setCaptionLang] = useState<'auto' | 'en' | 'bn'>('auto');
  const [captionClipId, setCaptionClipId] = useState('');
  const [captionBusy, setCaptionBusy] = useState(false);
  const [captionError, setCaptionError] = useState<string | null>(null);
  const [pendingSrt, setPendingSrt] = useState<{
    fileName: string;
    rawText: string;
    cueCount: number;
  } | null>(null);
  const [srtOptions, setSrtOptions] = useState<SrtImportOptions>(DEFAULT_SRT_IMPORT_OPTIONS);
  const [audioSilClipId, setAudioSilClipId] = useState('');
  const [audioSilThreshDb, setAudioSilThreshDb] = useState(DEFAULT_SILENCE_OPTIONS.thresholdDb);
  const [audioSilMinSec, setAudioSilMinSec] = useState(DEFAULT_SILENCE_OPTIONS.minSilenceSec);
  const [audioSilPadSec, setAudioSilPadSec] = useState(DEFAULT_SILENCE_OPTIONS.paddingSec);
  const [audioSilHasPreviewed, setAudioSilHasPreviewed] = useState(false);
  const [audioSilPreview, setAudioSilPreview] = useState<SilenceCutSummary | null>(null);
  const [audioSilPreviewBusy, setAudioSilPreviewBusy] = useState(false);
  const [audioSilApplyBusy, setAudioSilApplyBusy] = useState(false);
  const [hoverScrub, setHoverScrub] = useState<{ id: string; ratio: number } | null>(null);
  const [uploadItems, setUploadItems] = useState<UploadProgressItem[]>([]);
  const [dropActive, setDropActive] = useState(false);

  // Media sub-tab & Pixabay stock browser state
  const [mediaSubTab, setMediaSubTab] = useState<'local' | 'pixabay'>('local');
  const [stockQuery, setStockQuery] = useState('');
  const [stockCategory, setStockCategory] = useState('all');
  const [stockHits, setStockHits] = useState<StockVideoHit[]>([]);
  const [stockSource, setStockSource] = useState<'pixabay' | 'wikimedia-stock'>('pixabay');
  const [stockLoading, setStockLoading] = useState(false);
  const [stockError, setStockError] = useState<string | null>(null);
  const [addingStockId, setAddingStockId] = useState<string | null>(null);
  const [stockLoadedOnce, setStockLoadedOnce] = useState(false);
  const stockAbortRef = useRef<AbortController | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const srtInputRef = useRef<HTMLInputElement | null>(null);

  const fetchPixabayVideos = useCallback(async (queryText: string, catId: string) => {
    stockAbortRef.current?.abort();
    const controller = new AbortController();
    stockAbortRef.current = controller;

    setStockLoading(true);
    setStockError(null);
    try {
      const params = new URLSearchParams({
        q: queryText.trim(),
        category: catId,
        per_page: '16',
      });
      const res = await fetch(`/api/pixabay/videos?${params.toString()}`, {
        signal: controller.signal,
      });
      const data = await safeParseJsonResponse<{
        source?: 'pixabay' | 'wikimedia-stock';
        hits?: StockVideoHit[];
        error?: string;
      }>(res);

      if (controller.signal.aborted) return;

      if (res.ok && data && Array.isArray(data.hits)) {
        setStockHits(data.hits);
        setStockSource(data.source || 'pixabay');
      } else {
        setStockHits([]);
        setStockError(data?.error || 'Unable to load stock videos right now.');
      }
      setStockLoadedOnce(true);
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setStockHits([]);
      setStockError('Unable to reach stock video service. Please try again.');
      setStockLoadedOnce(true);
    } finally {
      if (!controller.signal.aborted) {
        setStockLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'media' && mediaSubTab === 'pixabay' && !stockLoadedOnce && !stockLoading) {
      void fetchPixabayVideos(stockQuery, stockCategory);
    }
  }, [activeTab, mediaSubTab, stockLoadedOnce, stockLoading, fetchPixabayVideos, stockQuery, stockCategory]);

  useEffect(() => {
    return () => {
      stockAbortRef.current?.abort();
    };
  }, []);

  const handleImportStock = async (hit: StockVideoHit, targetTrack: 'main' | 'overlay') => {
    if (!onAddStockHit || addingStockId) return;
    setAddingStockId(hit.id);
    setStockError(null);
    try {
      await onAddStockHit(hit, targetTrack);
    } catch (err) {
      setStockError(err instanceof Error ? err.message : 'Unable to import stock clip');
    } finally {
      setAddingStockId(null);
    }
  };

  const speechCandidateClips = project.clips.filter(
    (c) =>
      Boolean(c.mediaId) &&
      (c.trackType === 'audio' || c.trackType === 'main' || c.trackType === 'overlay')
  );
  const effectiveCaptionClipId =
    speechCandidateClips.some((c) => c.id === captionClipId)
      ? captionClipId
      : (selectedClip && speechCandidateClips.some((c) => c.id === selectedClip.id)
          ? selectedClip.id
          : speechCandidateClips[0]?.id || '');

  const orderedSilenceCandidates = useMemo(() => {
    const score = (c: TimelineClip) =>
      c.audioRole === 'voiceover'
        ? 0
        : c.audioRole === 'dialogue'
          ? 1
          : c.trackType === 'audio'
            ? 2
            : 3;
    return [...speechCandidateClips].sort((a, b) => score(a) - score(b));
  }, [speechCandidateClips]);

  const effectiveAudioSilClipId =
    orderedSilenceCandidates.some((c) => c.id === audioSilClipId)
      ? audioSilClipId
      : (selectedClip && orderedSilenceCandidates.some((c) => c.id === selectedClip.id)
          ? selectedClip.id
          : orderedSilenceCandidates[0]?.id || '');

  const targetAudioSilClip = useMemo(
    () => orderedSilenceCandidates.find((c) => c.id === effectiveAudioSilClipId) || null,
    [orderedSilenceCandidates, effectiveAudioSilClipId]
  );

  const targetAudioSilAsset = useMemo(
    () =>
      targetAudioSilClip?.mediaId
        ? localAssets.find((a) => a.id === targetAudioSilClip.mediaId) || null
        : null,
    [localAssets, targetAudioSilClip]
  );

  useEffect(() => {
    setAudioSilHasPreviewed(false);
    setAudioSilPreview(null);
  }, [effectiveAudioSilClipId]);

  useEffect(() => {
    if (!audioSilHasPreviewed || !onPreviewSilences || !targetAudioSilClip) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await onPreviewSilences(targetAudioSilClip.id, {
          thresholdDb: audioSilThreshDb,
          minSilenceSec: audioSilMinSec,
          paddingSec: audioSilPadSec,
          rippleClose: true,
        });
        if (!cancelled) setAudioSilPreview(res);
      } catch {
        if (!cancelled) setAudioSilPreview(null);
      }
    }, 90);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    audioSilHasPreviewed,
    targetAudioSilClip,
    audioSilThreshDb,
    audioSilMinSec,
    audioSilPadSec,
    onPreviewSilences,
  ]);

  const pendingSrtAnalysis = useMemo(() => {
    if (!pendingSrt) return null;
    const parsed = parseSrtOrVtt(pendingSrt.rawText);
    const shifted = shiftSubtitleCues(parsed, srtOptions.offsetSec || 0);
    const droppedNegative = parsed.length - shifted.length;
    const bounded = filterCuesToTimeline(shifted, project.clips);
    return {
      parsedCount: parsed.length,
      validCount: bounded.validCues.length,
      skippedCount: droppedNegative + bounded.skippedOutOfBoundsCount,
      timelineMaxEnd: bounded.timelineMaxEnd,
    };
  }, [pendingSrt, srtOptions.offsetSec, project.clips]);

  useEffect(() => {
    if (!pendingSrt) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPendingSrt(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingSrt]);

  const handleFilesSelected = async (files: FileList) => {
    const fileArray = Array.from(files);
    if (fileArray.length === 0) return;
    const queue = fileArray.map((f, idx) => ({
      id: `up-${Date.now()}-${idx}`,
      name: f.name,
      progress: 12,
    }));
    setUploadItems(queue);

    for (let i = 0; i < fileArray.length; i++) {
      const itemId = queue[i].id;
      setUploadItems((prev) =>
        prev.map((it) => (it.id === itemId ? { ...it, progress: 55 } : it))
      );
      const dt = new DataTransfer();
      dt.items.add(fileArray[i]);
      await onImportFiles(dt.files);
      setUploadItems((prev) =>
        prev.map((it) => (it.id === itemId ? { ...it, progress: 100 } : it))
      );
    }
    setTimeout(() => setUploadItems([]), 800);
  };

  const navItems: Array<{ id: SidebarTab; label: string; icon: React.ReactNode }> = [
    { id: 'media', label: 'Media', icon: <RailCloudMediaIcon /> },
    { id: 'audio', label: 'Audio', icon: <Music className="w-[13px] h-[13px] stroke-[1.75]" /> },
    { id: 'text', label: 'Text', icon: <RailTextIcon /> },
    { id: 'stickers', label: 'Stickers', icon: <RailElementsIcon /> },
    { id: 'effects', label: 'Effects', icon: <RailEffectsIcon /> },
    { id: 'transitions', label: 'Transitions', icon: <RailTransitionsIcon /> },
    { id: 'captions', label: 'Captions', icon: <RailCaptionsIcon /> },
    { id: 'filters', label: 'Filters', icon: <RailFiltersIcon /> },
    { id: 'adjustment', label: 'Adjustment', icon: <SlidersHorizontal className="w-[13px] h-[13px] stroke-[1.75]" /> },
    { id: 'doc', label: 'Doc', icon: <RailTranscriptIcon /> },
  ];

  const visualLocalAssets = localAssets.filter(
    (a) => a.mediaType !== 'audio' && (a.source === 'local' || a.source === 'pixabay')
  );
  const audioLocalAssets = localAssets.filter(
    (a) => a.mediaType === 'audio' && (a.source === 'local' || a.source === 'voiceover')
  );
  const effectiveTextView = activeTab === 'captions' ? 'subtitles' : textSubTab;
  const activeVisualTransition =
    selectedClip && (selectedClip.trackType === 'main' || selectedClip.trackType === 'overlay')
      ? selectedClip.transitionIn
      : null;

  const targetVisualClip = useMemo(() => {
    if (selectedClip && (selectedClip.trackType === 'main' || selectedClip.trackType === 'overlay')) {
      return selectedClip;
    }
    return (
      project.clips.find(
        (c) =>
          c.trackType === 'main' &&
          playheadTime >= c.startTime &&
          playheadTime < c.startTime + c.duration
      ) ||
      project.clips.find((c) => c.trackType === 'main') ||
      null
    );
  }, [selectedClip, project.clips, playheadTime]);

  const handleToggleCollapse = () => {
    if (onToggleDrawerCollapsed) onToggleDrawerCollapsed();
    else setInternalCollapsed((c) => !c);
  };

  const handleTabClick = (tab: SidebarTab) => {
    if (compactMobile) {
      onChangeTab(tab);
      return;
    }
    if (activeTab === tab) {
      handleToggleCollapse();
    } else {
      onChangeTab(tab);
      if (drawerCollapsed && onToggleDrawerCollapsed) onToggleDrawerCollapsed();
      else if (drawerCollapsed) setInternalCollapsed(false);
    }
  };

  return (
    <aside
      aria-label="Media and creative tools"
      className={`flex h-full min-h-0 overflow-visible relative ${
        compactMobile
          ? 'w-full flex-col bg-[#0F1114]'
          : 'flex-row bg-[#0F1114] border-r border-[#2E3138]'
      }`}
    >
      {/* Left Tool Rail (CapCut Desktop compact icon rail showing all 10 categories without scrolling) */}
      <div className={compactMobile ? 'shrink-0 relative' : 'w-[76px] h-full shrink-0 relative bg-[#0F1114] border-r border-[#2E3138]'}>
        <nav
          aria-label="Tool categories"
          className={
            compactMobile
              ? 'h-12 border-b border-[#2E3138] bg-[#0F1114] px-2 flex items-center gap-1 overflow-x-auto no-scrollbar'
              : 'h-full w-[76px] py-1 px-1 flex flex-col items-stretch gap-px overflow-y-auto no-scrollbar'
          }
        >
          {navItems.map((item) => {
            const active = activeTab === item.id && !drawerCollapsed;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTabClick(item.id)}
                aria-pressed={active}
                aria-label={item.label}
                className={
                  compactMobile
                    ? `tc-touch-target tc-rail-btn h-9 px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                        activeTab === item.id
                          ? 'bg-[#22252B] text-white ring-1 ring-inset ring-[#00E5D1]/50'
                          : 'text-zinc-400 hover:text-white hover:bg-[#17191D]'
                      }`
                    : `tc-rail-btn w-full flex-1 min-h-[25px] max-h-[40px] py-[1px] px-0.5 rounded-md relative flex flex-col items-center justify-center gap-[1px] text-[9.5px] tracking-tight font-medium whitespace-nowrap cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#22252B] text-white ring-1 ring-inset ring-[#00E5D1]/50'
                          : 'text-zinc-400 hover:text-white hover:bg-[#17191D]'
                      }`
                }
              >
                <span className={`transition-transform duration-150 ${active ? 'text-[#00E5D1] scale-105' : ''}`}>
                  {item.icon}
                </span>
                <span className="leading-none">
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Main Tool Content Drawer */}
      {(!drawerCollapsed || compactMobile) && (
        <div
          style={compactMobile ? undefined : { width: `${drawerWidth}px` }}
          className={`min-w-0 min-h-0 flex flex-col overflow-hidden bg-[#17191D] ${
            compactMobile ? 'flex-1' : 'shrink-0'
          }`}
        >
          {/* Clean Drawer Header with Collapse Toggle */}
          {!compactMobile && (
            <div className="h-10 shrink-0 px-3.5 flex items-center justify-between border-b border-[#2E3138]">
              <h2 className="text-[13px] font-semibold text-white">
                {activeTab === 'media'
                  ? 'Media'
                  : activeTab === 'audio'
                    ? 'Audio'
                    : activeTab === 'text'
                      ? 'Text'
                      : activeTab === 'captions'
                        ? 'Captions'
                        : activeTab === 'effects'
                          ? 'Effects'
                          : activeTab === 'filters'
                            ? 'Filters'
                            : activeTab === 'stickers'
                              ? 'Stickers'
                              : activeTab === 'transitions'
                                ? 'Transitions'
                                : activeTab === 'adjustment'
                                  ? 'Adjustment'
                                  : 'Doc Studio'}
              </h2>
              <Tooltip label="Collapse panel">
                <button
                  type="button"
                  onClick={handleToggleCollapse}
                  aria-label="Collapse library drawer"
                  className="w-7 h-7 rounded-lg text-zinc-400 hover:text-white hover:bg-[#22252B] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </Tooltip>
            </div>
          )}

          {activeTab === 'media' && (
            <div key="media-panel" className="tc-panel-enter flex-1 min-h-0 flex flex-col overflow-hidden">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="video/*,image/*,audio/*"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    void handleFilesSelected(e.target.files);
                    e.target.value = '';
                  }
                }}
                className="hidden"
              />

              {/* Sub-tab Switcher: Local Media vs Pixabay Stock */}
              <div className="px-3 pt-2.5 pb-2 shrink-0 border-b border-[#2E3138] space-y-2">
                <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0F1114] border border-[#2E3138]">
                  <button
                    type="button"
                    onClick={() => setMediaSubTab('local')}
                    className={`tc-smooth-btn flex-1 h-7 px-1.5 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer flex items-center justify-center gap-1 ${
                      mediaSubTab === 'local'
                        ? 'bg-[#22252B] text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <span>Your Media</span>
                    {visualLocalAssets.length > 0 && (
                      <span className="text-[10px] font-mono-num tabular-nums text-zinc-400">
                        ({visualLocalAssets.length})
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMediaSubTab('pixabay')}
                    className={`tc-smooth-btn flex-1 h-7 px-1.5 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer flex items-center justify-center gap-1 ${
                      mediaSubTab === 'pixabay'
                        ? 'bg-[#22252B] text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Video className="w-3 h-3 text-[#00E5D1] shrink-0" />
                    <span>Pixabay Stock</span>
                  </button>
                </div>

                {mediaSubTab === 'local' && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="tc-smooth-btn w-full h-9 rounded-lg bg-[#00E5D1] hover:bg-[#00CBB9] text-[#090B0E] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                  >
                    <Upload className="w-3.5 h-3.5 stroke-[2.2]" />
                    <span>Import</span>
                  </button>
                )}

                {mediaSubTab === 'pixabay' && (
                  <div className="space-y-2">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void fetchPixabayVideos(stockQuery, stockCategory);
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <div className="relative flex-1 min-w-0">
                        <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={stockQuery}
                          onChange={(e) => setStockQuery(e.target.value)}
                          placeholder="Search Pixabay videos..."
                          aria-label="Search Pixabay stock videos"
                          className="w-full h-8 pl-8 pr-7 rounded-lg bg-[#22252B] border border-[#2E3138] focus:border-[#00E5D1] text-xs text-white placeholder:text-zinc-500 outline-none"
                        />
                        {stockQuery && (
                          <button
                            type="button"
                            aria-label="Clear search query"
                            onClick={() => {
                              setStockQuery('');
                              void fetchPixabayVideos('', stockCategory);
                            }}
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 text-zinc-400 hover:text-white cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      <button
                        type="submit"
                        disabled={stockLoading}
                        className="tc-smooth-btn h-8 px-2.5 rounded-lg bg-[#00E5D1] hover:bg-[#00CBB9] disabled:opacity-50 text-xs font-semibold text-[#090B0E] cursor-pointer shrink-0"
                      >
                        {stockLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Search'}
                      </button>
                    </form>

                    <div className="flex flex-wrap items-center gap-1">
                      {PIXABAY_CATEGORIES.map((cat) => {
                        const active = stockCategory === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => {
                              setStockCategory(cat.id);
                              void fetchPixabayVideos(stockQuery, cat.id);
                            }}
                            className={`h-6 px-2 rounded-lg text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                              active
                                ? 'bg-[#00E5D1]/15 border border-[#00E5D1] text-[#00E5D1]'
                                : 'bg-[#22252B] border border-[#2E3138] text-zinc-400 hover:text-white'
                            }`}
                          >
                            {cat.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {mediaSubTab === 'local' ? (
                <>
                  {/* Upload progress bar feedback */}
                  {uploadItems.length > 0 && (
                    <div className="px-3 py-2 border-b border-[#2E3138] bg-[#0F1114] space-y-1.5 shrink-0">
                      {uploadItems.map((it) => (
                        <div key={it.id} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-zinc-200 truncate pr-2">{it.name}</span>
                            <span className="text-[#00E5D1] font-mono-num tabular-nums">{it.progress}%</span>
                          </div>
                          <div className="h-1 rounded-full bg-[#22252B] overflow-hidden">
                            <div
                              className="h-full bg-[#00E5D1] transition-all duration-150"
                              style={{ width: `${it.progress}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* User Media Files & Dropzone */}
                  <div
                    onDragOver={(e) => {
                      if (e.dataTransfer.types.includes('Files')) {
                        e.preventDefault();
                        setDropActive(true);
                      }
                    }}
                    onDragLeave={() => setDropActive(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDropActive(false);
                      if (e.dataTransfer.files?.length) {
                        void handleFilesSelected(e.dataTransfer.files);
                      }
                    }}
                    className="flex-1 overflow-y-auto p-3 space-y-3 tc-scroll"
                  >
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className={`w-full py-5 px-3 rounded-lg border border-dashed transition-colors flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer ${
                        dropActive
                          ? 'border-[#00E5D1] bg-[#00E5D1]/10'
                          : 'border-[#2E3138] hover:border-[#00E5D1]/60 bg-[#0F1114]'
                      }`}
                    >
                      <FolderPlus className="w-5 h-5 text-[#00E5D1]" />
                      <span className="text-xs font-medium text-white">
                        Drop video or photo files here
                      </span>
                      <span className="text-xs text-zinc-400">
                        or click to browse local media
                      </span>
                    </button>

                    {visualLocalAssets.length > 0 && (
                      <div className="grid grid-cols-2 gap-2.5">
                        {visualLocalAssets.map((asset) => {
                          const isHovering = hoverScrub?.id === asset.id;
                          const stripCount = asset.filmstrip?.length || 0;
                          const stripFrame =
                            isHovering && stripCount > 0
                              ? asset.filmstrip![Math.min(stripCount - 1, Math.floor(hoverScrub.ratio * stripCount))]
                              : asset.thumbnailDataUrl;
                          const isAdded = timelineMediaIds.has(asset.id);

                          return (
                            <div
                              key={asset.id}
                              draggable
                              onDragStart={(e) => {
                                e.dataTransfer.setData('application/x-touchcut-media', asset.id);
                                e.dataTransfer.effectAllowed = 'copy';
                              }}
                              className="group flex flex-col cursor-grab active:cursor-grabbing"
                            >
                              <div
                                onMouseMove={(e) => {
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                                  setHoverScrub({ id: asset.id, ratio });
                                }}
                                onMouseLeave={() => setHoverScrub(null)}
                                className="relative aspect-video rounded-lg overflow-hidden bg-[#0F1114] border border-[#2E3138] group-hover:border-[#00E5D1]"
                              >
                                {stripFrame ? (
                                  <img
                                    src={stripFrame}
                                    alt={asset.name}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center bg-[#22252B]">
                                    <Film className="w-5 h-5 text-zinc-400" />
                                  </div>
                                )}
                                {isHovering && (
                                  <div
                                    className="absolute top-0 bottom-0 w-[1.5px] bg-[#00E5D1] pointer-events-none"
                                    style={{ left: `${hoverScrub.ratio * 100}%` }}
                                  />
                                )}
                                {isAdded && (
                                  <span className="absolute top-1.5 left-1.5 text-[10px] font-semibold text-[#090B0E] bg-[#00E5D1] px-1.5 py-0.5 rounded leading-none">
                                    In Edit
                                  </span>
                                )}
                                <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 font-mono-num tabular-nums text-[10px] font-medium text-white">
                                  {formatTimecode(asset.duration, false)}
                                </span>
                                <div className="absolute bottom-1.5 right-1.5 flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => onAddAssetToTimeline(asset, 'overlay')}
                                    aria-label={`Add ${asset.name} as overlay`}
                                    className="opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 focus:opacity-100 h-6 px-1.5 rounded bg-[#0F1114]/90 hover:bg-[#22252B] border border-[#2E3138] text-[10px] font-medium text-white transition-opacity cursor-pointer"
                                  >
                                    PiP
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onAddAssetToTimeline(asset, 'main')}
                                    aria-label={`Add ${asset.name} to timeline`}
                                    className="w-6 h-6 rounded-lg bg-[#00E5D1] hover:bg-[#00CBB9] text-[#090B0E] flex items-center justify-center transition-colors cursor-pointer shadow-md"
                                  >
                                    <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                                  </button>
                                </div>
                              </div>
                              <div className="pt-1.5 px-0.5 flex items-center justify-between gap-1">
                                <p className="text-xs text-zinc-400 group-hover:text-white truncate">
                                  {asset.name}
                                </p>
                                <button
                                  type="button"
                                  onClick={() => onDeleteLocalAsset(asset.id)}
                                  aria-label={`Delete ${asset.name}`}
                                  className="p-0.5 text-zinc-400 hover:text-red-400 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex-1 overflow-y-auto p-3 space-y-2.5 tc-scroll">
                  <div className="flex items-center justify-between text-[11px] text-zinc-400 px-0.5">
                    <span>
                      {stockSource === 'pixabay'
                        ? 'Pixabay HD Stock'
                        : 'Free Stock Footage'}
                    </span>
                    <span className="font-mono-num tabular-nums">{stockHits.length} clips</span>
                  </div>

                  {stockError && (
                    <div className="p-2 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                      {stockError}
                    </div>
                  )}

                  {stockLoading && stockHits.length === 0 ? (
                    <div className="grid grid-cols-2 gap-2.5">
                      {Array.from({ length: 6 }).map((_, idx) => (
                        <div key={idx} className="space-y-1.5">
                          <div className="aspect-video rounded-lg tc-skeleton border border-[#2E3138]" />
                          <div className="h-3 w-4/5 rounded tc-skeleton" />
                        </div>
                      ))}
                    </div>
                  ) : stockHits.length === 0 ? (
                    <div className="py-8 px-3 rounded-lg border border-dashed border-[#2E3138] bg-[#0F1114] text-center space-y-2">
                      <p className="text-xs font-medium text-zinc-300">No matching stock clips found</p>
                      <button
                        type="button"
                        onClick={() => {
                          setStockQuery('');
                          setStockCategory('all');
                          void fetchPixabayVideos('', 'all');
                        }}
                        className="h-7 px-3 rounded-lg bg-[#22252B] hover:bg-[#2A2E36] border border-[#2E3138] text-xs font-medium text-white cursor-pointer"
                      >
                        Reset Filter
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5">
                      {stockHits.map((hit) => {
                        const thumbSrc = hit.thumbnailUrl || '';
                        const isAdding = addingStockId === hit.id;
                        const isAdded = timelineMediaIds.has(`media-${hit.id}`);

                        return (
                          <div
                            key={hit.id}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData('application/x-touchcut-stock', JSON.stringify(hit));
                              e.dataTransfer.effectAllowed = 'copy';
                            }}
                            className="group flex flex-col cursor-grab active:cursor-grabbing"
                          >
                            <div className="relative aspect-video rounded-lg overflow-hidden bg-[#0F1114] border border-[#2E3138] group-hover:border-[#00E5D1]">
                              {thumbSrc ? (
                                <img
                                  src={thumbSrc}
                                  alt={hit.title}
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center bg-[#22252B]">
                                  <Film className="w-5 h-5 text-zinc-400" />
                                </div>
                              )}
                              {isAdded && (
                                <span className="absolute top-1.5 left-1.5 text-[10px] font-semibold text-[#090B0E] bg-[#00E5D1] px-1.5 py-0.5 rounded leading-none">
                                  In Edit
                                </span>
                              )}
                              <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 font-mono-num tabular-nums text-[10px] font-medium text-white">
                                {formatTimecode(hit.duration, false)}
                              </span>
                              <div className="absolute bottom-1.5 right-1.5 flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={Boolean(addingStockId)}
                                  onClick={() => void handleImportStock(hit, 'overlay')}
                                  aria-label={`Add ${hit.title} as PiP overlay`}
                                  className="opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 focus:opacity-100 disabled:pointer-events-none h-6 px-1.5 rounded bg-[#0F1114]/90 hover:bg-[#22252B] border border-[#2E3138] text-[10px] font-medium text-white transition-opacity cursor-pointer"
                                >
                                  PiP
                                </button>
                                <button
                                  type="button"
                                  disabled={Boolean(addingStockId)}
                                  onClick={() => void handleImportStock(hit, 'main')}
                                  aria-label={`Add ${hit.title} to timeline`}
                                  className="w-6 h-6 rounded-lg bg-[#00E5D1] hover:bg-[#00CBB9] disabled:opacity-60 text-[#090B0E] flex items-center justify-center transition-colors cursor-pointer shadow-md"
                                >
                                  {isAdding ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                                  )}
                                </button>
                              </div>
                            </div>
                            <div className="pt-1.5 px-0.5">
                              <p className="text-xs text-zinc-300 group-hover:text-white truncate font-medium">
                                {hit.title}
                              </p>
                              <p className="text-[11px] text-zinc-500 truncate">
                                {hit.user}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'audio' && (
            <div key="audio-panel" className="tc-panel-enter flex-1 min-h-0 flex flex-col overflow-hidden">
              {/* CapCut-style Audio sub-tabs: Sound & Beats vs Text to speech */}
              <div className="px-3 pt-2.5 pb-2 shrink-0 border-b border-[#2E3138]">
                <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0F1114] border border-[#2E3138]">
                  <button
                    type="button"
                    onClick={() => setAudioSubTab('sound')}
                    className={`tc-smooth-btn flex-1 h-7 px-1.5 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                      audioSubTab === 'sound'
                        ? 'bg-[#22252B] text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Sound & Beats
                  </button>
                  <button
                    type="button"
                    onClick={() => setAudioSubTab('tts')}
                    className={`tc-smooth-btn flex-1 h-7 px-1.5 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                      audioSubTab === 'tts'
                        ? 'bg-[#22252B] text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Text to speech
                  </button>
                </div>
              </div>

              {audioSubTab === 'tts' ? (
                <div className="flex-1 overflow-y-auto p-3.5 space-y-4 tc-scroll">
                  <VoiceNarrationSection
                    playheadTime={playheadTime}
                    isRecordingVo={isRecordingVo}
                    voElapsedSec={voElapsedSec}
                    voLevel={voLevel}
                    playWhileRecording={playWhileRecording}
                    autoDuckOnVo={autoDuckOnVo}
                    onTogglePlayWhileRecording={onTogglePlayWhileRecording}
                    onToggleAutoDuckOnVo={onToggleAutoDuckOnVo}
                    onStartVoiceoverRecording={onStartVoiceoverRecording}
                    onStopVoiceoverRecording={onStopVoiceoverRecording}
                    onGenerateTtsVoiceover={onGenerateTtsVoiceover}
                    onLoudnessMatchAll={onLoudnessMatchAll}
                  />
                </div>
              ) : (
                <div className="flex-1 overflow-y-auto p-3.5 space-y-3 tc-scroll">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-semibold text-white">Your Audio</h2>
                    <input
                      ref={audioInputRef}
                      type="file"
                      accept="audio/*"
                      multiple
                      onChange={(e) => {
                        if (e.target.files && e.target.files.length > 0) {
                          void handleFilesSelected(e.target.files);
                          e.target.value = '';
                        }
                      }}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => audioInputRef.current?.click()}
                      className="tc-smooth-btn px-2.5 py-1 rounded-lg bg-[#00E5D1] hover:bg-[#00CBB9] text-xs font-semibold text-[#090B0E] flex items-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3 h-3" />
                      <span>Import Audio</span>
                    </button>
                  </div>

              {audioLocalAssets.length === 0 ? (
                <button
                  type="button"
                  onClick={() => audioInputRef.current?.click()}
                  className="w-full py-6 px-3 rounded-lg border border-dashed border-[#2E3138] hover:border-[#00E5D1]/60 bg-[#0F1114] flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer transition-colors"
                >
                  <Music className="w-5 h-5 text-[#00E5D1]" />
                  <span className="text-xs font-medium text-white">
                    Import music, sound effects, or audio
                  </span>
                  <span className="text-xs text-zinc-400">
                    MP3, WAV, AAC or record under Text to speech
                  </span>
                </button>
              ) : (
                <div className="space-y-2">
                  {audioLocalAssets.map((asset) => (
                    <div
                      key={asset.id}
                      className="tc-card-smooth p-2.5 rounded-lg bg-[#22252B]/80 border border-[#2E3138] hover:border-[#00E5D1]/50 flex items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0 flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-[#0F1114] flex items-center justify-center shrink-0">
                          <Music className="w-3.5 h-3.5 text-[#00E5D1]" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-white truncate">{asset.name}</p>
                          <p className="text-xs text-zinc-400 font-mono-num tabular-nums">
                            {formatTimecode(asset.duration, false)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onAddAssetToTimeline(asset, 'audio')}
                          className="tc-smooth-btn h-7 px-2.5 rounded-lg bg-[#00E5D1] hover:bg-[#00CBB9] text-xs font-semibold text-[#090B0E] cursor-pointer"
                        >
                          Add
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteLocalAsset(asset.id)}
                          aria-label={`Delete ${asset.name}`}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-[#0F1114] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Voiceover & Audio Silence Remover */}
              {(onRemoveSilences || onPreviewSilences) && (
                <div
                  data-testid="audio-panel-silence-remover"
                  className="p-3 rounded-lg bg-[#22252B]/80 border border-[#2E3138] space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <Scissors className="w-3.5 h-3.5 text-[#00E5D1]" />
                      <span>Voiceover Silence Remover</span>
                    </span>
                    <span className="text-[10px] font-mono-num text-zinc-400 tabular-nums">
                      {audioSilThreshDb} dB · {audioSilMinSec.toFixed(2)}s
                    </span>
                  </div>

                  {orderedSilenceCandidates.length > 0 && targetAudioSilClip ? (
                    <>
                      <select
                        aria-label="Voiceover or audio clip for silence removal"
                        value={effectiveAudioSilClipId}
                        onChange={(e) => setAudioSilClipId(e.target.value)}
                        className="w-full h-8 rounded-lg bg-[#0F1114] border border-[#2E3138] px-2 text-xs text-white outline-none cursor-pointer"
                      >
                        {orderedSilenceCandidates.map((c) => (
                          <option key={c.id} value={c.id} className="bg-[#17191D]">
                            {c.name} ({c.duration.toFixed(1)}s)
                          </option>
                        ))}
                      </select>

                      {/* Waveform Strip with Silent Region Highlights */}
                      <div
                        data-testid="audio-panel-waveform"
                        className="relative h-10 rounded-lg bg-[#0F1114] border border-[#2E3138] px-2 py-1.5 flex items-center gap-[1.5px] overflow-hidden"
                      >
                        {audioSilPreview?.removedClipNormSegments.map((seg, idx) => (
                          <div
                            key={idx}
                            data-testid="audio-panel-waveform-highlight"
                            aria-hidden="true"
                            style={{
                              left: `${seg.startNorm * 100}%`,
                              width: `${Math.max(1, (seg.endNorm - seg.startNorm) * 100)}%`,
                            }}
                            className="pointer-events-none absolute top-0 bottom-0 bg-red-500/25 border-x border-red-400/55"
                          />
                        ))}
                        {(
                          targetAudioSilAsset?.waveform?.slice(0, 48) || [
                            0.25, 0.45, 0.72, 0.55, 0.85, 0.4, 0.62, 0.9, 0.5, 0.35, 0.75, 0.68,
                            0.42, 0.82, 0.58, 0.3, 0.66, 0.88, 0.52, 0.44, 0.78, 0.6, 0.38, 0.7,
                          ]
                        ).map((amp, i, arr) => {
                          const barStart = i / Math.max(1, arr.length);
                          const barEnd = (i + 1) / Math.max(1, arr.length);
                          const isInSilence =
                            audioSilPreview?.removedClipNormSegments.some(
                              (seg) => barEnd > seg.startNorm && barStart < seg.endNorm
                            ) ?? false;
                          return (
                            <div
                              key={i}
                              className={`relative z-[1] flex-1 rounded-[1px] ${
                                isInSilence ? 'bg-red-400' : 'bg-[#00E5D1]/85'
                              }`}
                              style={{ height: `${Math.max(12, Math.min(100, Math.round(amp * 100)))}%` }}
                            />
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <div className="space-y-0.5">
                          <span className="text-[10px] text-zinc-400 block">Threshold</span>
                          <input
                            type="range"
                            aria-label="Audio panel silence threshold dB"
                            min={-60}
                            max={-12}
                            step={1}
                            value={audioSilThreshDb}
                            onChange={(e) => setAudioSilThreshDb(Number(e.target.value))}
                            className="w-full tc-range"
                          />
                        </div>
                        <div className="space-y-0.5">
                          <span className="text-[10px] text-zinc-400 block">Min Length</span>
                          <input
                            type="range"
                            aria-label="Audio panel minimum silence length"
                            min={0.15}
                            max={2.0}
                            step={0.05}
                            value={audioSilMinSec}
                            onChange={(e) => setAudioSilMinSec(Number(e.target.value))}
                            className="w-full tc-range"
                          />
                        </div>
                        <div className="space-y-0.5">
                          <div className="flex justify-between text-[10px] text-zinc-400">
                            <span>Padding</span>
                            <span className="font-mono-num">{audioSilPadSec.toFixed(2)}s</span>
                          </div>
                          <input
                            type="range"
                            aria-label="Audio panel speech padding seconds"
                            min={0.0}
                            max={0.35}
                            step={0.01}
                            value={audioSilPadSec}
                            onChange={(e) => setAudioSilPadSec(Number(e.target.value))}
                            className="w-full tc-range"
                          />
                        </div>
                      </div>

                      {audioSilPreview && (
                        <div
                          data-testid="audio-panel-silence-summary"
                          className="px-2 py-1.5 rounded bg-[#0F1114] border border-[#2E3138] text-[10px] font-mono-num text-zinc-300 flex items-center justify-between gap-2"
                        >
                          <span>
                            {audioSilPreview.pauseCount > 0
                              ? `${audioSilPreview.pauseCount} silent part${audioSilPreview.pauseCount === 1 ? '' : 's'} · ${audioSilPreview.cutSec.toFixed(2)}s to remove`
                              : 'No silent parts found'}
                          </span>
                          {audioSilPreview.cutPct > 0 && (
                            <span className="text-red-400 font-semibold shrink-0">
                              -{audioSilPreview.cutPct}%
                            </span>
                          )}
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          data-testid="audio-panel-silence-preview-btn"
                          disabled={audioSilPreviewBusy || !onPreviewSilences}
                          onClick={async () => {
                            if (!onPreviewSilences || !targetAudioSilClip) return;
                            setAudioSilPreviewBusy(true);
                            try {
                              const res = await onPreviewSilences(targetAudioSilClip.id, {
                                thresholdDb: audioSilThreshDb,
                                minSilenceSec: audioSilMinSec,
                                paddingSec: audioSilPadSec,
                                rippleClose: true,
                              });
                              setAudioSilPreview(res);
                              setAudioSilHasPreviewed(true);
                            } finally {
                              setAudioSilPreviewBusy(false);
                            }
                          }}
                          className="h-7 rounded-lg bg-[#0F1114] hover:bg-[#2A2E36] border border-[#2E3138] disabled:opacity-40 text-xs font-medium text-white cursor-pointer"
                        >
                          {audioSilPreviewBusy ? 'Analyzing...' : 'Preview'}
                        </button>
                        <button
                          type="button"
                          data-testid="audio-panel-silence-apply-btn"
                          disabled={audioSilApplyBusy || !onRemoveSilences}
                          onClick={async () => {
                            if (!onRemoveSilences || !targetAudioSilClip) return;
                            setAudioSilApplyBusy(true);
                            try {
                              await onRemoveSilences(targetAudioSilClip.id, {
                                thresholdDb: audioSilThreshDb,
                                minSilenceSec: audioSilMinSec,
                                paddingSec: audioSilPadSec,
                                rippleClose: true,
                              });
                              setAudioSilHasPreviewed(false);
                              setAudioSilPreview(null);
                            } finally {
                              setAudioSilApplyBusy(false);
                            }
                          }}
                          className="h-7 rounded-lg bg-[#00E5D1] hover:bg-[#00CBB9] disabled:opacity-40 text-xs font-semibold text-[#090B0E] cursor-pointer"
                        >
                          {audioSilApplyBusy ? 'Applying...' : 'Apply'}
                        </button>
                      </div>
                    </>
                  ) : (
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      Add a voiceover or audio clip to the timeline to preview & remove silences across all tracks.
                    </p>
                  )}
                </div>
              )}

              {onAddSynthAudio && (
                <div className="space-y-2 pt-3 border-t border-[#2E3138]">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-zinc-300">Studio Beat Presets</h3>
                    <span className="text-[11px] text-zinc-400">Beat-tagged</span>
                  </div>
                  <div className="space-y-1.5">
                    {SYNTH_AUDIO_PRESETS.map((preset) => (
                      <div
                        key={preset.id}
                        className="tc-card-smooth p-2.5 rounded-lg bg-[#22252B]/80 border border-[#2E3138] hover:border-[#00E5D1]/50 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0 flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-[#0F1114] border border-[#2E3138] flex items-center justify-center shrink-0">
                            <Music className="w-3.5 h-3.5 text-[#00E5D1]" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-white truncate">{preset.name}</p>
                            <p className="text-[11px] text-zinc-400 font-mono-num tabular-nums">
                              {preset.bpm} BPM · {formatTimecode(preset.duration, false)}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => void onAddSynthAudio(preset, true)}
                            title="Add audio and sync cuts to beats"
                            className="tc-smooth-btn h-7 px-2 rounded-lg bg-[#0F1114] hover:bg-[#2A2E36] border border-[#2E3138] text-[11px] font-medium text-[#00E5D1] cursor-pointer"
                          >
                            Sync
                          </button>
                          <button
                            type="button"
                            onClick={() => void onAddSynthAudio(preset, false)}
                            aria-label={`Add ${preset.name} to timeline`}
                            className="tc-smooth-btn h-7 px-2.5 rounded-lg bg-[#00E5D1] hover:bg-[#00CBB9] text-xs font-semibold text-[#090B0E] cursor-pointer"
                          >
                            Add
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
                </div>
              )}
            </div>
          )}

          {(activeTab === 'text' || activeTab === 'captions') && (
            <div key={activeTab} className="tc-panel-enter flex-1 overflow-y-auto p-3.5 space-y-3 tc-scroll">
              {activeTab === 'text' && (
                <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0F1114] border border-[#2E3138]">
                  <button
                    type="button"
                    onClick={() => setTextSubTab('templates')}
                    className={`tc-smooth-btn flex-1 h-7 px-1.5 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                      effectiveTextView === 'templates'
                        ? 'bg-[#22252B] text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Titles & Captions
                  </button>
                  <button
                    type="button"
                    onClick={() => setTextSubTab('subtitles')}
                    className={`tc-smooth-btn flex-1 h-7 px-1.5 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                      effectiveTextView === 'subtitles'
                        ? 'bg-[#22252B] text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Subtitles (.srt)
                  </button>
                </div>
              )}

              {effectiveTextView === 'templates' ? (
                <div className="grid grid-cols-2 gap-2">
                  {TEXT_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData(
                          'application/x-touchcut-text',
                          JSON.stringify({ style: preset.style, label: preset.label })
                        );
                      }}
                      onClick={() => onAddTextPreset(preset.style, preset.label)}
                      className="tc-card-smooth group flex flex-col text-left rounded-lg bg-[#22252B]/80 border border-[#2E3138] hover:border-[#00E5D1] overflow-hidden cursor-pointer"
                    >
                      <div className="min-h-14 w-full bg-[#0F1114] flex items-center justify-center px-1.5 py-2 relative">
                        <span
                          className="text-[11px] font-bold leading-tight text-center break-words max-w-full"
                          style={{
                            fontFamily: `"${preset.style.fontFamily}", "Noto Sans Bengali", "Baloo Da 2", sans-serif`,
                            color: preset.style.color || '#FFFFFF',
                            backgroundColor:
                              preset.style.backgroundColor && preset.style.backgroundColor !== 'transparent'
                                ? preset.style.backgroundColor
                                : undefined,
                            padding:
                              preset.style.backgroundColor && preset.style.backgroundColor !== 'transparent'
                                ? '2px 5px'
                                : undefined,
                            borderRadius: '4px',
                          }}
                        >
                          {stripKeywordMarkers(preset.style.text || '')}
                        </span>
                        <span className="opacity-0 group-hover:opacity-100 absolute right-1.5 bottom-1.5 w-5 h-5 rounded-lg bg-[#00E5D1] text-[#090B0E] flex items-center justify-center transition-opacity">
                          <Plus className="w-3 h-3 stroke-[2.5]" />
                        </span>
                      </div>
                      <div className="p-2 w-full">
                        <p className="text-[11.5px] font-medium text-white leading-tight break-words">
                          {preset.label}
                        </p>
                        <p className="text-[10.5px] text-zinc-400 leading-tight break-words mt-0.5">
                          {preset.subtitle}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="space-y-3.5">
                  <div className="p-3 rounded-lg bg-[#22252B]/80 border border-[#2E3138] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                        <Captions className="w-3.5 h-3.5 text-[#00E5D1]" />
                        <span>AI Auto Captions</span>
                      </span>
                      <select
                        aria-label="Caption spoken language"
                        value={captionLang}
                        onChange={(e) => setCaptionLang(e.target.value as 'auto' | 'en' | 'bn')}
                        className="h-6 rounded-lg bg-[#0F1114] border border-[#2E3138] px-2 text-xs text-white outline-none cursor-pointer"
                      >
                        <option value="auto">Auto Lang</option>
                        <option value="en">English</option>
                        <option value="bn">বাংলা</option>
                      </select>
                    </div>

                    {speechCandidateClips.length > 0 ? (
                      <select
                        aria-label="Source clip for AI captions"
                        value={effectiveCaptionClipId}
                        onChange={(e) => setCaptionClipId(e.target.value)}
                        className="w-full h-8 rounded-lg bg-[#0F1114] border border-[#2E3138] px-2 text-xs text-white outline-none cursor-pointer"
                      >
                        {speechCandidateClips.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.duration.toFixed(1)}s)
                          </option>
                        ))}
                      </select>
                    ) : (
                      <p className="text-xs text-zinc-400">
                        Add a video, audio, or voiceover clip first.
                      </p>
                    )}

                    <div className="flex items-center justify-between">
                      <span className="text-xs text-zinc-400">Word-by-Word Highlight</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={wordHighlightSubs}
                        aria-label="Toggle word highlight captions"
                        onClick={() => setWordHighlightSubs((v) => !v)}
                        className={`w-9 h-5 rounded-full p-0.5 transition-colors cursor-pointer flex items-center ${
                          wordHighlightSubs ? 'bg-[#00E5D1] justify-end' : 'bg-[#0F1114] border border-[#2E3138] justify-start'
                        }`}
                      >
                        <span className="w-3.5 h-3.5 rounded-full bg-white block" />
                      </button>
                    </div>

                    {captionError && (
                      <p className="text-xs text-red-400 leading-snug">{captionError}</p>
                    )}

                    <button
                      type="button"
                      disabled={captionBusy || !effectiveCaptionClipId}
                      onClick={async () => {
                        if (!effectiveCaptionClipId) return;
                        setCaptionBusy(true);
                        setCaptionError(null);
                        try {
                          await onAutoTranscribeCaptions({
                            clipId: effectiveCaptionClipId,
                            languageHint: captionLang,
                            wordHighlight: wordHighlightSubs,
                          });
                        } catch (err) {
                          setCaptionError(
                            err instanceof Error ? err.message : 'Auto caption generation failed'
                          );
                        } finally {
                          setCaptionBusy(false);
                        }
                      }}
                      className="w-full h-8 rounded-lg bg-[#00E5D1] hover:bg-[#00CBB9] disabled:opacity-40 text-[#090B0E] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {captionBusy ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Transcribing...</span>
                        </>
                      ) : (
                        <>
                          <Wand2 className="w-3.5 h-3.5" />
                          <span>Generate Auto Captions</span>
                        </>
                      )}
                    </button>
                  </div>

                  <input
                    ref={srtInputRef}
                    type="file"
                    accept=".srt,.vtt,.txt"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        const raw = await file.text();
                        const parsed = parseSrtOrVtt(raw);
                        setPendingSrt({
                          fileName: file.name,
                          rawText: raw,
                          cueCount: parsed.length,
                        });
                        setSrtOptions({ ...DEFAULT_SRT_IMPORT_OPTIONS });
                        e.target.value = '';
                      }
                    }}
                    className="hidden"
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => srtInputRef.current?.click()}
                      className="h-8 px-2.5 rounded-lg bg-[#22252B] hover:bg-[#2A2E36] border border-[#2E3138] text-xs font-medium text-white flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#00E5D1]" />
                      <span>Import SRT</span>
                    </button>
                    <button
                      type="button"
                      disabled={!hasTextClips}
                      onClick={onExportSrt}
                      className="h-8 px-2.5 rounded-lg bg-[#22252B] hover:bg-[#2A2E36] border border-[#2E3138] disabled:opacity-40 text-xs font-medium text-white cursor-pointer"
                    >
                      Export .SRT
                    </button>
                  </div>

                  <div className="space-y-2 pt-3 border-t border-[#2E3138]">
                    <div className="flex items-center justify-between">
                      <label htmlFor="subtitle-script-input" className="text-xs font-medium text-zinc-400">
                        Script to Timed Captions
                      </label>
                      <select
                        aria-label="Seconds per subtitle cue"
                        value={subCueSec}
                        onChange={(e) => setSubCueSec(Number(e.target.value))}
                        className="h-6 rounded-lg bg-[#22252B] border border-[#2E3138] px-2 text-xs font-mono-num tabular-nums text-white outline-none"
                      >
                        <option value={1.5}>1.5s / line</option>
                        <option value={2}>2.0s / line</option>
                        <option value={3}>3.0s / line</option>
                      </select>
                    </div>
                    <textarea
                      id="subtitle-script-input"
                      rows={4}
                      value={subScript}
                      onChange={(e) => setSubScript(e.target.value)}
                      placeholder="Enter subtitle lines (one cue per line)..."
                      className="w-full rounded-lg bg-[#22252B] border border-[#2E3138] focus:border-[#00E5D1] p-2.5 text-xs text-white outline-none resize-none"
                    />
                    <button
                      type="button"
                      disabled={!subScript.trim()}
                      onClick={() => onGenerateSubtitles(subScript, subCueSec, wordHighlightSubs)}
                      className="w-full h-8 rounded-lg bg-[#22252B] hover:bg-[#2A2E36] disabled:opacity-40 border border-[#2E3138] text-white font-medium text-xs cursor-pointer"
                    >
                      Generate Timed Subtitles
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'stickers' && (
            <div key="stickers-panel" className="tc-panel-enter flex-1 overflow-y-auto p-3.5 space-y-3 tc-scroll">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-white">Stickers & Callouts</h2>
                <div className="flex items-center gap-1">
                  {['#00E5D1', '#F59E0B', '#EF4444', '#10B981', '#FFFFFF'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Sticker color ${c}`}
                      onClick={() => setStickerColor(c)}
                      className={`w-4 h-4 rounded-full cursor-pointer border transition-transform duration-150 hover:scale-110 ${
                        stickerColor === c ? 'border-white scale-110' : 'border-transparent opacity-80'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {STICKER_PRESETS.map((st) => {
                  const cfg: StickerConfig = {
                    id: `st-${st.kind}`,
                    label: st.label,
                    kind: st.kind,
                    primaryColor: stickerColor,
                  };
                  return (
                    <button
                      key={st.kind}
                      type="button"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('application/x-touchcut-sticker', JSON.stringify(cfg));
                      }}
                      onClick={() => onAddSticker?.(cfg)}
                      className="tc-card-smooth group text-left rounded-lg bg-[#22252B]/80 border border-[#2E3138] hover:border-[#00E5D1] overflow-hidden cursor-pointer"
                    >
                      <div className="h-14 bg-[#0F1114] flex items-center justify-center relative">
                        <StickerSvgPreview kind={st.kind} color={stickerColor} />
                        <span className="opacity-0 group-hover:opacity-100 absolute right-1.5 bottom-1.5 w-5 h-5 rounded-lg bg-[#00E5D1] text-[#090B0E] flex items-center justify-center transition-opacity">
                          <Plus className="w-3 h-3 stroke-[2.5]" />
                        </span>
                      </div>
                      <div className="px-2 py-1.5">
                        <p className="text-xs font-medium text-white truncate">{st.label}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'filters' && (
            <div
              key="filters-panel"
              onMouseLeave={() => onPreviewFilter?.(null)}
              className="tc-panel-enter flex-1 overflow-y-auto p-3.5 space-y-3 tc-scroll"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-white">Color Filters</h2>
                <span className="text-xs text-zinc-400">Hover to preview</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {FILTER_PRESETS.map((f) => {
                  const selected = activeFilter === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onMouseEnter={() => onPreviewFilter?.(f.id)}
                      onMouseLeave={() => onPreviewFilter?.(null)}
                      onFocus={() => onPreviewFilter?.(f.id)}
                      onBlur={() => onPreviewFilter?.(null)}
                      onClick={() => {
                        onPreviewFilter?.(null);
                        onApplyFilter(f.id);
                      }}
                      className={`tc-card-smooth group rounded-lg overflow-hidden text-left cursor-pointer border ${
                        selected
                          ? 'bg-[#22252B] border-[#00E5D1] text-white'
                          : 'bg-[#22252B]/80 border-[#2E3138] hover:border-[#00E5D1]/70 text-zinc-400'
                      }`}
                    >
                      <div
                        className="h-12 w-full transition-transform duration-200 group-hover:scale-[1.03]"
                        style={{
                          background: `linear-gradient(135deg, #161B22 0%, ${f.accent} 100%)`,
                          filter: f.css === 'none' ? undefined : f.css,
                        }}
                      />
                      <p className="px-2 py-1.5 text-xs font-medium truncate text-white">{f.label}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'adjustment' && (
            <div key="adjustment-panel" className="tc-panel-enter flex-1 overflow-y-auto p-3.5 space-y-4 tc-scroll">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-xs font-semibold text-white">Color Adjustment</h2>
                  <p className="text-xs text-zinc-400 leading-snug break-words">
                    {targetVisualClip ? targetVisualClip.name : 'Add a video clip first'}
                  </p>
                </div>
                {targetVisualClip && onResetAdjustments && (
                  <button
                    type="button"
                    onClick={onResetAdjustments}
                    className="h-7 px-2.5 rounded-lg bg-[#22252B] hover:bg-[#2A2E36] border border-[#2E3138] text-xs text-zinc-200 hover:text-white cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-zinc-400">One-Click Look Presets</p>
                <div className="grid grid-cols-2 gap-2">
                  {ADJUSTMENT_GRADE_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      disabled={!targetVisualClip}
                      onClick={() => onUpdateAdjustments?.(preset.patch, preset.label)}
                      className="group rounded-lg overflow-hidden bg-[#22252B]/80 border border-[#2E3138] hover:border-[#00E5D1] disabled:opacity-40 text-left cursor-pointer"
                    >
                      <div className="h-9 w-full" style={{ background: preset.swatch }} />
                      <div className="p-2">
                        <p className="text-xs font-medium text-white truncate">{preset.label}</p>
                        <p className="text-xs text-zinc-400 truncate">{preset.desc}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {targetVisualClip && (
                <div className="space-y-3 pt-3 border-t border-[#2E3138]">
                  <SliderNumberInput
                    label="Brightness"
                    value={targetVisualClip.adjustments.brightness}
                    min={-100}
                    max={100}
                    step={1}
                    defaultValue={0}
                    onChange={(v) => onUpdateAdjustments?.({ brightness: v })}
                  />
                  <SliderNumberInput
                    label="Contrast"
                    value={targetVisualClip.adjustments.contrast}
                    min={-100}
                    max={100}
                    step={1}
                    defaultValue={0}
                    onChange={(v) => onUpdateAdjustments?.({ contrast: v })}
                  />
                  <SliderNumberInput
                    label="Saturation"
                    value={targetVisualClip.adjustments.saturation}
                    min={-100}
                    max={100}
                    step={1}
                    defaultValue={0}
                    onChange={(v) => onUpdateAdjustments?.({ saturation: v })}
                  />
                  <SliderNumberInput
                    label="Temperature"
                    value={targetVisualClip.adjustments.temperature}
                    min={-100}
                    max={100}
                    step={1}
                    defaultValue={0}
                    onChange={(v) => onUpdateAdjustments?.({ temperature: v })}
                  />
                  <SliderNumberInput
                    label="Tint"
                    value={targetVisualClip.adjustments.tint ?? 0}
                    min={-100}
                    max={100}
                    step={1}
                    defaultValue={0}
                    onChange={(v) => onUpdateAdjustments?.({ tint: v })}
                  />
                  <SliderNumberInput
                    label="Vignette"
                    value={targetVisualClip.adjustments.vignette}
                    min={0}
                    max={100}
                    step={1}
                    unit="%"
                    defaultValue={0}
                    onChange={(v) => onUpdateAdjustments?.({ vignette: v })}
                  />
                </div>
              )}
            </div>
          )}

          {activeTab === 'effects' && (
            <div
              key="effects-panel"
              onMouseLeave={() => onPreviewEffect?.(null)}
              className="tc-panel-enter flex-1 overflow-y-auto p-3.5 space-y-3 tc-scroll"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-white">Video Effects</h2>
                <span className="text-xs text-zinc-400">Hover to preview</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {EFFECT_PRESETS.map((fx) => (
                  <button
                    key={fx.id}
                    type="button"
                    draggable
                    onMouseEnter={() => onPreviewEffect?.(fx.id)}
                    onMouseLeave={() => onPreviewEffect?.(null)}
                    onFocus={() => onPreviewEffect?.(fx.id)}
                    onBlur={() => onPreviewEffect?.(null)}
                    onDragStart={(e) => {
                      e.dataTransfer.setData(
                        'application/x-touchcut-effect',
                        JSON.stringify({ id: fx.id, label: fx.label })
                      );
                    }}
                    onClick={() => {
                      onPreviewEffect?.(null);
                      onAddEffect(fx.id, fx.label);
                    }}
                    className="tc-card-smooth group text-left rounded-lg bg-[#22252B]/80 border border-[#2E3138] hover:border-[#00E5D1] overflow-hidden cursor-pointer"
                  >
                    <div
                      className="h-12 w-full relative flex items-center justify-center overflow-hidden"
                      style={{ background: fx.previewBg }}
                    >
                      <Sparkles className="w-4 h-4 text-white/80 group-hover:scale-110 transition-transform duration-200" />
                      <span className="opacity-0 group-hover:opacity-100 absolute right-1.5 bottom-1.5 w-5 h-5 rounded-lg bg-[#00E5D1] text-[#090B0E] flex items-center justify-center transition-opacity">
                        <Plus className="w-3 h-3 stroke-[2.5]" />
                      </span>
                    </div>
                    <div className="p-2">
                      <p className="text-xs font-medium text-white truncate">{fx.label}</p>
                      <p className="text-xs text-zinc-400 truncate">{fx.desc}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'transitions' && (
            <div
              key="transitions-panel"
              onMouseLeave={() => onPreviewTransition?.(null, 0)}
              className="tc-panel-enter flex-1 overflow-y-auto p-3.5 space-y-3.5 tc-scroll"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-semibold text-white">Transitions</h2>
                  <p className="text-xs text-zinc-400">Hover card to preview on stage</p>
                </div>
                <button
                  type="button"
                  onClick={() => onApplyTransition(activeVisualTransition || 'cross-dissolve', transitionDur, true)}
                  className="tc-smooth-btn h-7 px-2.5 rounded-lg bg-[#22252B] hover:bg-[#2A2E36] border border-[#2E3138] hover:border-[#00E5D1] text-xs font-medium text-[#00E5D1] cursor-pointer whitespace-nowrap"
                >
                  Apply to All
                </button>
              </div>

              <div className="pb-2.5 border-b border-[#2E3138]">
                <SliderNumberInput
                  label="Duration"
                  value={transitionDur}
                  min={0.2}
                  max={1.5}
                  step={0.1}
                  unit="s"
                  defaultValue={0.5}
                  onChange={setTransitionDur}
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {TRANSITION_CARDS.map((tr) => {
                  const selected = activeVisualTransition === tr.id;
                  return (
                    <button
                      key={tr.id}
                      type="button"
                      onMouseEnter={() => onPreviewTransition?.(tr.id, transitionDur)}
                      onMouseLeave={() => onPreviewTransition?.(null, 0)}
                      onFocus={() => onPreviewTransition?.(tr.id, transitionDur)}
                      onBlur={() => onPreviewTransition?.(null, 0)}
                      onClick={() => {
                        onPreviewTransition?.(null, 0);
                        onApplyTransition(tr.id, transitionDur, false);
                      }}
                      className={`tc-card-smooth group text-left rounded-lg overflow-hidden cursor-pointer border ${
                        selected
                          ? 'bg-[#22252B] border-[#00E5D1] ring-1 ring-[#00E5D1]/40'
                          : 'bg-[#22252B]/80 border-[#2E3138] hover:border-[#00E5D1]/70'
                      }`}
                    >
                      <TransitionCardVisual id={tr.id} selected={selected} />
                      <div className="p-2 flex items-center justify-between gap-1">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-white truncate">{tr.label}</p>
                          <p className="text-xs text-zinc-400 truncate">{tr.desc}</p>
                        </div>
                        {selected && (
                          <span className="w-1.5 h-1.5 rounded-full bg-[#00E5D1] shrink-0" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'doc' && (
            <DocStudioPanel
              project={project}
              playheadTime={playheadTime}
              selectedClip={selectedClip}
              isRecordingVo={isRecordingVo}
              voElapsedSec={voElapsedSec}
              voLevel={voLevel}
              playWhileRecording={playWhileRecording}
              autoDuckOnVo={autoDuckOnVo}
              onTogglePlayWhileRecording={onTogglePlayWhileRecording}
              onToggleAutoDuckOnVo={onToggleAutoDuckOnVo}
              onStartVoiceoverRecording={onStartVoiceoverRecording}
              onStopVoiceoverRecording={onStopVoiceoverRecording}
              onGenerateTtsVoiceover={onGenerateTtsVoiceover}
              onApplyKenBurns={onApplyKenBurns}
              onAddDocCard={onAddDocCard}
              onAddDocChart={onAddDocChart}
              onAddDocNewspaper={onAddDocNewspaper}
              onAddDocSplitCompare={onAddDocSplitCompare}
              onAddAnnotation={onAddAnnotation}
              onAddDocMap={onAddDocMap}
              onAddDocTimelineBar={onAddDocTimelineBar}
              onAddMarker={onAddMarker}
              onUpdateMarker={onUpdateMarker}
              onDeleteMarker={onDeleteMarker}
              onSeek={onSeek}
              onUpdateProjectNotes={onUpdateProjectNotes}
              onLoudnessMatchAll={onLoudnessMatchAll}
            />
          )}
        </div>
      )}

      {/* Centered Portaled SRT Import Options Dialog */}
      {pendingSrt &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="srt-import-dialog-title"
            data-testid="srt-import-dialog"
            onClick={() => setPendingSrt(null)}
            className="fixed inset-0 z-[150] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="tc-pop-enter w-full max-w-md rounded-lg bg-[#17191D] border border-[#2E3138] shadow-2xl overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-[#2E3138] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 id="srt-import-dialog-title" className="text-sm font-semibold text-white">
                    Import Subtitles (.SRT)
                  </h2>
                  <p className="text-xs text-zinc-400 truncate">{pendingSrt.fileName}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingSrt(null)}
                  aria-label="Close SRT import dialog"
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-[#22252B] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 space-y-4">
                {/* Dynamic Cue Count & Bounds Summary */}
                <div className="px-3 py-2 rounded-lg bg-[#0F1114] border border-[#2E3138] flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono-num text-[#00E5D1]">
                    {pendingSrtAnalysis?.validCount ?? 0} cue
                    {(pendingSrtAnalysis?.validCount ?? 0) === 1 ? '' : 's'} ready
                  </span>
                  {(pendingSrtAnalysis?.skippedCount ?? 0) > 0 && (
                    <span className="text-[11px] font-mono-num text-amber-300">
                      {pendingSrtAnalysis?.skippedCount} skipped (out of bounds)
                    </span>
                  )}
                </div>

                {/* Time Offset Control (supports negative & positive shifts) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="srt-offset-input" className="font-medium text-white">
                      Time Offset (seconds)
                    </label>
                    <span className="font-mono-num text-[#00E5D1]">
                      {srtOptions.offsetSec >= 0
                        ? `+${srtOptions.offsetSec.toFixed(2)}s`
                        : `${srtOptions.offsetSec.toFixed(2)}s`}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setSrtOptions((o) => ({
                          ...o,
                          offsetSec: Number((o.offsetSec - 0.5).toFixed(2)),
                        }))
                      }
                      className="h-8 px-2.5 rounded-lg bg-[#22252B] border border-[#2E3138] text-xs font-mono-num text-zinc-200 hover:bg-[#2A2E36] cursor-pointer"
                    >
                      -0.5s
                    </button>
                    <input
                      id="srt-offset-input"
                      type="number"
                      step={0.1}
                      aria-label="SRT cue time offset seconds"
                      value={srtOptions.offsetSec}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setSrtOptions((o) => ({
                          ...o,
                          offsetSec: Number.isFinite(val) ? val : 0,
                        }));
                      }}
                      className="flex-1 h-8 rounded-lg bg-[#22252B] border border-[#2E3138] px-2.5 text-xs font-mono-num text-white outline-none focus:border-[#00E5D1]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setSrtOptions((o) => ({
                          ...o,
                          offsetSec: Number((o.offsetSec + 0.5).toFixed(2)),
                        }))
                      }
                      className="h-8 px-2.5 rounded-lg bg-[#22252B] border border-[#2E3138] text-xs font-mono-num text-zinc-200 hover:bg-[#2A2E36] cursor-pointer"
                    >
                      +0.5s
                    </button>
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    Use negative values (e.g. -1.5) to shift cues earlier, or positive to shift later.
                  </p>
                </div>

                {/* Import Options */}
                <div className="space-y-2.5 pt-2 border-t border-[#2E3138]">
                  <label className="flex items-center gap-2.5 text-xs text-zinc-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={srtOptions.createCaptions}
                      onChange={(e) =>
                        setSrtOptions((o) => ({ ...o, createCaptions: e.target.checked }))
                      }
                      className="rounded border-[#2E3138] bg-[#0F1114] accent-[#00E5D1]"
                    />
                    <span>Create caption clips on captions track</span>
                  </label>

                  <label className="flex items-center gap-2.5 text-xs text-zinc-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={srtOptions.addMarkers}
                      onChange={(e) =>
                        setSrtOptions((o) => ({ ...o, addMarkers: e.target.checked }))
                      }
                      className="rounded border-[#2E3138] bg-[#0F1114] accent-[#00E5D1]"
                    />
                    <span>Add a timeline marker at every cue start time</span>
                  </label>

                  <label className="flex items-start gap-2.5 text-xs text-zinc-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={srtOptions.splitMainVideoClips}
                      onChange={(e) =>
                        setSrtOptions((o) => ({
                          ...o,
                          splitMainVideoClips: e.target.checked,
                        }))
                      }
                      className="mt-0.5 rounded border-[#2E3138] bg-[#0F1114] accent-[#00E5D1]"
                    />
                    <span>
                      <span className="block">Split main-track video/image clips at cue boundaries</span>
                      <span className="block text-[11px] text-zinc-400">
                        Main track only · Never splits voiceover or audio clips
                      </span>
                    </span>
                  </label>
                </div>
              </div>

              <div className="px-4 py-3 bg-[#0F1114] border-t border-[#2E3138] flex items-center justify-between gap-3">
                <span className="text-[11px] text-zinc-400">Single Ctrl+Z undoes everything</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingSrt(null)}
                    className="h-8 px-3 rounded-lg bg-[#22252B] hover:bg-[#2A2E36] text-xs font-medium text-zinc-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    data-testid="srt-confirm-import-btn"
                    disabled={
                      (pendingSrtAnalysis?.validCount ?? 0) === 0 ||
                      (!srtOptions.createCaptions &&
                        !srtOptions.addMarkers &&
                        !srtOptions.splitMainVideoClips)
                    }
                    onClick={() => {
                      onImportSubtitles(pendingSrt.rawText, srtOptions);
                      setPendingSrt(null);
                    }}
                    className="h-8 px-4 rounded-lg bg-[#00E5D1] hover:bg-[#00CBB9] disabled:opacity-40 text-xs font-semibold text-[#090B0E] cursor-pointer"
                  >
                    Import Subtitles
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </aside>
  );
});
