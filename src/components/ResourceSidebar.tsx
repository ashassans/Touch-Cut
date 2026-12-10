import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Captions,
  ChevronLeft,
  Clapperboard,
  Film,
  FolderPlus,
  Loader2,
  Music,
  Palette,
  Plus,
  Search,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Trash2,
  Type,
  Upload,
  Wand2,
} from 'lucide-react';
import type {
  AnnotationKind,
  ClipAdjustments,
  DocCardConfig,
  DocMapConfig,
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
} from '../types/editor';
import { SYNTH_AUDIO_PRESETS, type SynthAudioPreset } from '../services/mediaEngine';
import { drawProceduralScene, FILTER_PRESETS } from '../utils/compositor';
import { formatTimecode } from '../utils/timecode';
import { DocStudioPanel } from './DocStudioPanel';
import { SliderNumberInput } from './ui/SliderNumberInput';
import { Tooltip } from './ui/Tooltip';

const ProceduralThumb: React.FC<{
  sceneId: string;
  palette?: [string, string, string];
  timeSec: number;
}> = ({ sceneId, palette, timeSec }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    drawProceduralScene(ctx, sceneId, palette, c.width, c.height, timeSec);
  }, [sceneId, palette, timeSec]);
  return <canvas ref={ref} width={240} height={135} className="w-full h-full object-cover block" />;
};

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

interface ResourceSidebarProps {
  activeTab: SidebarTab;
  onChangeTab: (tab: SidebarTab) => void;
  drawerWidth?: number;
  drawerCollapsed?: boolean;
  onToggleDrawerCollapsed?: () => void;
  localAssets: MediaAsset[];
  timelineMediaIds: Set<string>;
  onImportFiles: (files: FileList) => Promise<void>;
  onAddStockHit: (hit: StockVideoHit, targetTrack: 'main' | 'overlay') => Promise<void>;
  onAddAssetToTimeline: (asset: MediaAsset, targetTrack: TrackType) => void;
  onDeleteLocalAsset: (assetId: string) => Promise<void>;
  onAddSynthAudio: (preset: SynthAudioPreset, autoSync: boolean) => Promise<void>;
  onAddTextPreset: (preset: Partial<TextStyle>, label: string) => void;
  onAddSticker?: (sticker: StickerConfig) => void;
  onImportSubtitles: (rawText: string) => void;
  onGenerateSubtitles: (scriptText: string, secPerCue: number, wordHighlight?: boolean) => void;
  onAutoTranscribeCaptions: (opts: {
    clipId: string;
    languageHint: 'auto' | 'en' | 'bn';
    wordHighlight: boolean;
  }) => Promise<void>;
  onExportSrt: () => void;
  hasTextClips: boolean;
  onApplyFilter: (filterId: FilterPresetId) => void;
  onUpdateAdjustments?: (patch: Partial<ClipAdjustments>, label?: string) => void;
  onResetAdjustments?: () => void;
  onAddEffect: (effectId: EffectPresetId, label: string) => void;
  onApplyTransition: (transitionId: TransitionType, duration: number, applyAll?: boolean) => void;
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
  onApplyKenBurns: (preset: KenBurnsPreset) => void;
  onAddDocCard: (card: DocCardConfig, label: string) => void;
  onAddAnnotation: (kind: AnnotationKind) => void;
  onAddDocMap: (cfg: DocMapConfig, label: string) => void;
  onAddDocTimelineBar: (cfg: DocTimelineBarConfig, label: string) => void;
  onAddMarker: (label?: string, color?: MarkerColor) => void;
  onUpdateMarker: (markerId: string, patch: Partial<TimelineMarker>) => void;
  onDeleteMarker: (markerId: string) => void;
  onSeek: (time: number) => void;
  onUpdateProjectNotes: (notes: string) => void;
  onLoudnessMatchAll: () => void;
  compactMobile?: boolean;
}

const CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'nature', label: 'Nature' },
  { id: 'places', label: 'City' },
  { id: 'backgrounds', label: 'Motion' },
  { id: 'people', label: 'People' },
  { id: 'science', label: 'Cosmos' },
  { id: 'music', label: 'Beat' },
];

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
    label: 'Teal Highlight',
    subtitle: 'Caption Box · Slide',
    style: {
      text: 'Creator Studio',
      fontFamily: 'DM Sans',
      fontSize: 42,
      color: '#0F0F11',
      backgroundColor: '#19D3E0',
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
      color: '#19D3E0',
      backgroundColor: 'rgba(15,15,17,0.85)',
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
      gradientStart: '#19D3E0',
      gradientEnd: '#FF3B7F',
      gradientAngle: 90,
      shadowEnabled: true,
      shadowColor: 'rgba(0,0,0,0.85)',
      shadowBlur: 14,
      strokeColor: '#0F0F11',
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
      color: '#19D3E0',
      backgroundColor: 'rgba(0,0,0,0.72)',
      strokeColor: '#000000',
      strokeWidth: 2,
      shadowEnabled: true,
      isSubtitle: true,
      animation: 'karaoke',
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
  { kind: 'badge-new', label: 'NEW Pill' },
  { kind: 'check-circle', label: 'Verified Check' },
  { kind: 'location-badge', label: 'Map Pin' },
  { kind: 'speech-callout', label: 'Speech Bubble' },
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
    swatch: 'linear-gradient(135deg, #1E293B 0%, #19D3E0 100%)',
    patch: { contrast: 22, saturation: 14, brightness: -4, vignette: 24, temperature: 6 },
  },
  {
    label: 'Teal & Amber',
    desc: 'Warm skin · Cool shadows',
    swatch: 'linear-gradient(135deg, #0D4B5A 0%, #F59E0B 100%)',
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
    previewBg: 'linear-gradient(120deg, #19D3E0 0%, #1c1e26 48%, #FB7185 100%)',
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
];

const TRANSITION_CARDS: Array<{
  id: TransitionType;
  label: string;
  desc: string;
  gradient: string;
}> = [
  { id: 'fade', label: 'Fade', desc: 'Clean fade in', gradient: 'linear-gradient(125deg, #0D0E12 20%, #1F3942 85%)' },
  { id: 'cross-dissolve', label: 'Dissolve', desc: 'Smooth blend', gradient: 'linear-gradient(125deg, #1E293B 0%, #0D6E7A 100%)' },
  { id: 'slide-left', label: 'Slide', desc: 'Push from right', gradient: 'linear-gradient(90deg, #161617 48%, #19D3E0 52%, #1C2630 100%)' },
  { id: 'zoom-in', label: 'Zoom In', desc: 'Punch in', gradient: 'radial-gradient(circle, #19D3E0 0%, #16222B 60%, #0E1015 100%)' },
  { id: 'zoom-out', label: 'Zoom Out', desc: 'Pull back', gradient: 'radial-gradient(circle, #18222C 25%, #0B6A75 72%, #0E1015 100%)' },
  { id: 'blur', label: 'Mix Blur', desc: 'Lens dissolve', gradient: 'linear-gradient(135deg, #243242 0%, #3E6075 50%, #19222E 100%)' },
  { id: 'glitch', label: 'Glitch', desc: 'RGB tear', gradient: 'linear-gradient(90deg, #121826 0%, #19D3E0 42%, #F43F5E 65%, #111216 100%)' },
  { id: 'shake', label: 'Whip Shake', desc: 'Impact jolt', gradient: 'linear-gradient(135deg, #1A1E26 0%, #3F4756 50%, #14171D 100%)' },
  { id: 'flash', label: 'White Flash', desc: 'Bright cut', gradient: 'linear-gradient(90deg, #181B22 0%, #E2F8FA 50%, #181B22 100%)' },
  { id: 'custom', label: 'Custom', desc: 'Slide & spin', gradient: 'linear-gradient(135deg, #171B22 0%, #0891B2 100%)' },
  { id: 'none', label: 'None', desc: 'Hard cut', gradient: 'linear-gradient(90deg, #17181C 49%, #2E323B 51%)' },
];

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
          <path d="M16 24l5 5 11-11" fill="none" stroke="#0F0F11" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'location-badge':
      return (
        <svg viewBox="0 0 48 48" className="w-8 h-8">
          <path d="M24 8a12 12 0 0 0-12 12c0 9 12 20 12 20s12-11 12-20a12 12 0 0 0-12-12z" fill={color} />
          <circle cx="24" cy="20" r="4.5" fill="#0F0F11" />
        </svg>
      );
    case 'speech-callout':
      return (
        <svg viewBox="0 0 48 48" className="w-8 h-8">
          <rect x="8" y="11" width="32" height="20" rx="6" fill={color} />
          <polygon points="16,31 12,39 22,31" fill={color} />
        </svg>
      );
    case 'live-dot':
      return (
        <span className="px-2 py-0.5 rounded bg-[#0F0F11] border border-[#FF4D4F] text-[10px] font-bold text-[#F2F2F3] inline-flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-[#FF4D4F]" />
          LIVE
        </span>
      );
    case 'subscribe':
      return (
        <span
          className="px-2 py-0.5 rounded text-[9px] font-extrabold text-[#0F0F11]"
          style={{ backgroundColor: color }}
        >
          SUBSCRIBE
        </span>
      );
    default:
      return (
        <span
          className="px-2.5 py-0.5 rounded text-[10px] font-extrabold text-[#0F0F11]"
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
  onUpdateAdjustments,
  onResetAdjustments,
  onAddEffect,
  onApplyTransition,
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
  onApplyKenBurns,
  onAddDocCard,
  onAddAnnotation,
  onAddDocMap,
  onAddDocTimelineBar,
  onAddMarker,
  onUpdateMarker,
  onDeleteMarker,
  onSeek,
  onUpdateProjectNotes,
  onLoudnessMatchAll,
  compactMobile = false,
}) => {
  const [mediaSource, setMediaSource] = useState<'pixabay' | 'local'>('pixabay');
  const [internalCollapsed, setInternalCollapsed] = useState(false);
  const drawerCollapsed = controlledCollapsed ?? internalCollapsed;

  const [transitionDur, setTransitionDur] = useState(0.5);
  const [textSubTab, setTextSubTab] = useState<'templates' | 'subtitles'>('templates');
  const [stickerColor, setStickerColor] = useState('#19D3E0');
  const [subScript, setSubScript] = useState(
    'Welcome to Touch Cut\nSmooth multi-track editing\nWith crisp animated subtitles'
  );
  const [subCueSec, setSubCueSec] = useState(2);
  const [wordHighlightSubs, setWordHighlightSubs] = useState(true);
  const [captionLang, setCaptionLang] = useState<'auto' | 'en' | 'bn'>('auto');
  const [captionClipId, setCaptionClipId] = useState('');
  const [captionBusy, setCaptionBusy] = useState(false);
  const [captionError, setCaptionError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [stockHits, setStockHits] = useState<StockVideoHit[]>([]);
  const [stockLoading, setStockLoading] = useState(false);
  const [stockError, setStockError] = useState<string | null>(null);
  const [loadedImgIds, setLoadedImgIds] = useState<Record<string, boolean>>({});
  const [hoverScrub, setHoverScrub] = useState<{ id: string; ratio: number } | null>(null);
  const [uploadItems, setUploadItems] = useState<UploadProgressItem[]>([]);
  const [dropActive, setDropActive] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const srtInputRef = useRef<HTMLInputElement | null>(null);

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

  const fetchStock = async (q: string, cat: string) => {
    setStockLoading(true);
    setStockError(null);
    try {
      const params = new URLSearchParams({ q, category: cat, per_page: '12' });
      const res = await fetch(`/api/pixabay/videos?${params.toString()}`);
      if (!res.ok) throw new Error('Unable to load stock video library');
      const data = (await res.json()) as { hits?: StockVideoHit[] };
      setStockHits(data.hits || []);
    } catch (err) {
      setStockError(err instanceof Error ? err.message : 'Stock search failed');
    } finally {
      setStockLoading(false);
    }
  };

  useEffect(() => {
    fetchStock('', 'all');
  }, []);

  const handleFilesSelected = async (files: FileList) => {
    const fileArray = Array.from(files);
    if (fileArray.length === 0) return;
    const queue = fileArray.map((f, idx) => ({
      id: `up-${Date.now()}-${idx}`,
      name: f.name,
      progress: 12,
    }));
    setUploadItems(queue);
    setMediaSource('local');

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
    { id: 'media', label: 'Media', icon: <Film className="w-[18px] h-[18px] stroke-[1.6]" /> },
    { id: 'audio', label: 'Audio', icon: <Music className="w-[18px] h-[18px] stroke-[1.6]" /> },
    { id: 'text', label: 'Text', icon: <Type className="w-[18px] h-[18px] stroke-[1.6]" /> },
    { id: 'stickers', label: 'Stickers', icon: <Smile className="w-[18px] h-[18px] stroke-[1.6]" /> },
    { id: 'effects', label: 'Effects', icon: <Sparkles className="w-[18px] h-[18px] stroke-[1.6]" /> },
    { id: 'transitions', label: 'Transitions', icon: <ArrowLeftRight className="w-[18px] h-[18px] stroke-[1.6]" /> },
    { id: 'captions', label: 'Captions', icon: <Captions className="w-[18px] h-[18px] stroke-[1.6]" /> },
    { id: 'filters', label: 'Filters', icon: <Palette className="w-[18px] h-[18px] stroke-[1.6]" /> },
    { id: 'adjustment', label: 'Adjustment', icon: <SlidersHorizontal className="w-[18px] h-[18px] stroke-[1.6]" /> },
    { id: 'doc', label: 'Doc', icon: <Clapperboard className="w-[18px] h-[18px] stroke-[1.6]" /> },
  ];

  const handleStockClick = async (hit: StockVideoHit, track: 'main' | 'overlay') => {
    setBusyId(hit.id);
    try {
      await onAddStockHit(hit, track);
    } finally {
      setBusyId(null);
    }
  };

  const visualLocalAssets = localAssets.filter((a) => a.mediaType !== 'audio');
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
          ? 'w-full flex-col bg-[#141417]'
          : 'flex-row bg-[#141417] border-r border-[#25252B]'
      }`}
    >
      {/* Left Tool Rail (64px vertical scrollable) */}
      <div className={compactMobile ? 'shrink-0 relative' : 'w-[64px] shrink-0 relative bg-[#141417] border-r border-[#25252B]'}>
        <nav
          aria-label="Tool categories"
          className={
            compactMobile
              ? 'h-12 border-b border-[#25252B] bg-[#141417] px-2 flex items-center gap-1 overflow-x-auto no-scrollbar'
              : 'h-full w-[64px] py-2 px-1 flex flex-col items-center gap-1 overflow-y-auto no-scrollbar pb-8'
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
                    ? `tc-touch-target h-9 px-2.5 rounded-[7px] flex items-center gap-1.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        activeTab === item.id
                          ? 'bg-[#222228] text-[#19D3E0]'
                          : 'text-[#A0A0A8] hover:text-[#F2F2F3] hover:bg-[#222228]/60'
                      }`
                    : `w-full py-2 px-1 rounded-[7px] relative flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[#222228] text-[#F2F2F3]'
                          : 'text-[#A0A0A8] hover:text-[#F2F2F3] hover:bg-[#222228]/60'
                      }`
                }
              >
                {active && !compactMobile && (
                  <span className="absolute left-0 top-2 bottom-2 w-[2px] rounded-r bg-[#19D3E0]" />
                )}
                <span className={active ? 'text-[#19D3E0]' : ''}>{item.icon}</span>
                <span className="leading-none truncate max-w-full">
                  {item.id === 'adjustment' ? 'Adjust' : item.label}
                </span>
              </button>
            );
          })}
        </nav>
        {!compactMobile && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[#141417] via-[#141417]/75 to-transparent" />
        )}
      </div>

      {/* Main Tool Content Drawer */}
      {(!drawerCollapsed || compactMobile) && (
        <div
          style={compactMobile ? undefined : { width: `${drawerWidth}px` }}
          className={`min-w-0 min-h-0 flex flex-col overflow-hidden bg-[#18181D] ${
            compactMobile ? 'flex-1' : 'shrink-0'
          }`}
        >
          {/* Clean Drawer Header with Collapse Toggle */}
          {!compactMobile && (
            <div className="h-10 shrink-0 px-3.5 flex items-center justify-between border-b border-[#25252B]">
              <h2 className="text-[13px] font-semibold text-[#F2F2F3] capitalize">
                {activeTab === 'media'
                  ? 'My media'
                  : activeTab === 'adjustment'
                    ? 'Adjust colors'
                    : activeTab === 'doc'
                      ? 'Doc studio'
                      : activeTab}
              </h2>
              <Tooltip label="Collapse panel">
                <button
                  type="button"
                  onClick={handleToggleCollapse}
                  aria-label="Collapse library drawer"
                  className="w-7 h-7 rounded-[6px] text-[#A0A0A8] hover:text-[#F2F2F3] hover:bg-[#222228] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </Tooltip>
            </div>
          )}

          {activeTab === 'media' && (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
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

              {/* Prominent Import Media CTA + Compact Stock / Uploads Switch */}
              <div className="px-3.5 pt-3 pb-2.5 shrink-0 space-y-2.5 border-b border-[#25252B]">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full h-9 rounded-[8px] bg-[#19D3E0] hover:bg-[#3CE1EC] active:scale-[0.99] text-[#0F0F11] text-[12px] font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm"
                >
                  <Upload className="w-3.5 h-3.5 stroke-[2.2]" />
                  <span>Import media</span>
                </button>

                <div className="flex items-center p-0.5 rounded-[7px] bg-[#111114] border border-[#25252B]">
                  <button
                    type="button"
                    onClick={() => setMediaSource('pixabay')}
                    className={`flex-1 h-7 rounded-[5px] text-[11px] font-medium transition-colors cursor-pointer ${
                      mediaSource === 'pixabay'
                        ? 'bg-[#222228] text-[#F2F2F3]'
                        : 'text-[#A0A0A8] hover:text-[#F2F2F3]'
                    }`}
                  >
                    Stock library
                  </button>
                  <button
                    type="button"
                    onClick={() => setMediaSource('local')}
                    className={`flex-1 h-7 rounded-[5px] text-[11px] font-medium transition-colors cursor-pointer ${
                      mediaSource === 'local'
                        ? 'bg-[#222228] text-[#F2F2F3]'
                        : 'text-[#A0A0A8] hover:text-[#F2F2F3]'
                    }`}
                  >
                    Your files ({visualLocalAssets.length})
                  </button>
                </div>

                {mediaSource === 'pixabay' && (
                  <>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        fetchStock(query, category);
                      }}
                      className="relative flex items-center"
                    >
                      <Search className="w-3.5 h-3.5 text-[#A0A0A8] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <label htmlFor="pixabay-search-input" className="sr-only">
                        Search stock footage
                      </label>
                      <input
                        id="pixabay-search-input"
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Search stock videos..."
                        className="w-full h-8 pl-8 pr-14 bg-[#0F0F11] border border-[#2C2C31] focus:border-[#19D3E0] rounded-[6px] text-[12px] text-[#F2F2F3] placeholder:text-[#A0A0A8] outline-none transition-colors"
                      />
                      <button
                        type="submit"
                        aria-label="Search stock"
                        className="absolute right-1.5 px-2 py-0.5 rounded-[4px] text-[11px] font-medium text-[#A0A0A8] hover:text-[#F2F2F3] hover:bg-[#222226] cursor-pointer"
                      >
                        Go
                      </button>
                    </form>

                    {/* No-scrollbar horizontal category chips with subtle edge fade */}
                    <div className="relative">
                      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pr-4">
                        {CATEGORIES.map((cat) => (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => {
                              setCategory(cat.id);
                              fetchStock(query, cat.id);
                            }}
                            className={`px-2.5 py-1 rounded-[6px] text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                              category === cat.id
                                ? 'bg-[#19D3E0]/15 text-[#19D3E0] border border-[#19D3E0]/40'
                                : 'bg-[#222226] text-[#A0A0A8] hover:text-[#F2F2F3] border border-transparent'
                            }`}
                          >
                            {cat.label}
                          </button>
                        ))}
                      </div>
                      <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-5 bg-gradient-to-l from-[#18181B] to-transparent" />
                    </div>
                  </>
                )}
              </div>

              {/* Upload progress bar feedback */}
              {uploadItems.length > 0 && (
                <div className="px-3 py-2 border-b border-[#2C2C31] bg-[#0F0F11] space-y-1.5 shrink-0">
                  {uploadItems.map((it) => (
                    <div key={it.id} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#F2F2F3] truncate pr-2">{it.name}</span>
                        <span className="text-[#19D3E0] tabular-nums">{it.progress}%</span>
                      </div>
                      <div className="h-1 rounded-full bg-[#222226] overflow-hidden">
                        <div
                          className="h-full bg-[#19D3E0] transition-all duration-150"
                          style={{ width: `${it.progress}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Media Grid */}
              {mediaSource === 'pixabay' ? (
                <div className="flex-1 overflow-y-auto p-3 tc-scroll">
                  {stockLoading ? (
                    <div className="grid grid-cols-2 gap-2.5">
                      {Array.from({ length: 8 }).map((_, i) => (
                        <div key={i} className="space-y-1.5">
                          <div className="aspect-video rounded-[6px] tc-skeleton border border-[#2C2C31]" />
                          <div className="h-3 w-3/4 rounded tc-skeleton" />
                        </div>
                      ))}
                    </div>
                  ) : stockError ? (
                    <div className="p-4 text-center space-y-2">
                      <p className="text-[12px] text-[#FF4D4F]">{stockError}</p>
                      <button
                        type="button"
                        onClick={() => fetchStock(query, category)}
                        className="px-3 py-1.5 rounded-[6px] bg-[#222226] border border-[#2C2C31] text-[12px] text-[#F2F2F3] cursor-pointer"
                      >
                        Retry
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5">
                      {stockHits.map((hit) => {
                        const isBusy = busyId === hit.id;
                        const isAdded = timelineMediaIds.has(`media-${hit.id}`);
                        const isHovering = hoverScrub?.id === hit.id;
                        const scrubTime = isHovering
                          ? Number((hoverScrub.ratio * hit.duration).toFixed(2))
                          : Math.min(2.2, hit.duration * 0.35);
                        const [c0, c1, c2] = hit.palette || ['#101827', '#19D3E0', '#38BDF8'];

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
                            <div
                              onMouseMove={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                                setHoverScrub({ id: hit.id, ratio });
                              }}
                              onMouseLeave={() => setHoverScrub(null)}
                              className="relative aspect-video w-full rounded-[6px] overflow-hidden bg-[#0F0F11] border border-[#2C2C31] group-hover:border-[#19D3E0]/60 transition-colors"
                              style={{
                                background: `linear-gradient(135deg, ${c0} 0%, ${c1} 55%, ${c2} 100%)`,
                              }}
                            >
                              {hit.thumbnailUrl && !isHovering ? (
                                <>
                                  {!loadedImgIds[hit.id] && (
                                    <div className="absolute inset-0 tc-skeleton" />
                                  )}
                                  <img
                                    src={hit.thumbnailUrl}
                                    alt={hit.title}
                                    loading="lazy"
                                    referrerPolicy="no-referrer"
                                    onLoad={() => setLoadedImgIds((prev) => ({ ...prev, [hit.id]: true }))}
                                    onError={(e) => {
                                      e.currentTarget.style.display = 'none';
                                      setLoadedImgIds((prev) => ({ ...prev, [hit.id]: true }));
                                    }}
                                    className="w-full h-full object-cover transition-transform duration-150 group-hover:scale-[1.03]"
                                  />
                                </>
                              ) : hit.sceneId ? (
                                <ProceduralThumb
                                  sceneId={hit.sceneId}
                                  palette={hit.palette}
                                  timeSec={scrubTime}
                                />
                              ) : hit.thumbnailUrl ? (
                                <img
                                  src={hit.thumbnailUrl}
                                  alt={hit.title}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : null}

                              <div className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-black/85 via-black/35 to-transparent pointer-events-none" />

                              {/* Hover scrub cursor line */}
                              {isHovering && (
                                <div
                                  className="absolute top-0 bottom-0 w-[1.5px] bg-[#19D3E0] pointer-events-none"
                                  style={{ left: `${hoverScrub.ratio * 100}%` }}
                                />
                              )}

                              {isAdded && (
                                <span className="absolute top-1.5 left-1.5 text-[10px] font-medium text-[#0F0F11] bg-[#19D3E0] px-1.5 py-0.5 rounded-[4px] leading-none">
                                  In Edit
                                </span>
                              )}

                              <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded-[4px] bg-black/70 tabular-nums text-[10px] font-medium text-[#F2F2F3]">
                                {formatTimecode(isHovering ? scrubTime : hit.duration, false)}
                              </span>

                              <div className="absolute bottom-1.5 right-1.5 flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleStockClick(hit, 'overlay')}
                                  aria-label={`Add ${hit.title} as overlay`}
                                  className="opacity-0 group-hover:opacity-100 focus:opacity-100 h-6 px-1.5 rounded-[5px] bg-[#0F0F11]/90 hover:bg-[#0F0F11] border border-[#2C2C31] text-[10px] font-medium text-[#F2F2F3] transition-opacity cursor-pointer"
                                >
                                  PiP
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleStockClick(hit, 'main')}
                                  aria-label={`Add ${hit.title} to main timeline`}
                                  className="opacity-0 group-hover:opacity-100 focus:opacity-100 w-6 h-6 rounded-[6px] bg-[#19D3E0] hover:bg-[#3CE1EC] text-[#0F0F11] flex items-center justify-center transition-all cursor-pointer disabled:opacity-70 shadow-md"
                                >
                                  {isBusy ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                                  )}
                                </button>
                              </div>
                            </div>
                            <p className="pt-1.5 px-0.5 text-[11px] font-medium text-[#A0A0A8] group-hover:text-[#F2F2F3] truncate">
                              {hit.title}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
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
                  {/* Dropzone */}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className={`w-full py-5 px-3 rounded-[8px] border border-dashed transition-colors flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer ${
                      dropActive
                        ? 'border-[#19D3E0] bg-[#19D3E0]/10'
                        : 'border-[#2C2C31] hover:border-[#19D3E0]/60 bg-[#0F0F11]'
                    }`}
                  >
                    <FolderPlus className="w-5 h-5 text-[#19D3E0]" />
                    <span className="text-[12px] font-medium text-[#F2F2F3]">
                      Drop video or photo files here
                    </span>
                    <span className="text-[11px] text-[#A0A0A8]">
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
                              className="relative aspect-video rounded-[6px] overflow-hidden bg-[#0F0F11] border border-[#2C2C31] group-hover:border-[#19D3E0]/60"
                            >
                              {stripFrame ? (
                                <img
                                  src={stripFrame}
                                  alt={asset.name}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center bg-[#222226]">
                                  <Film className="w-5 h-5 text-[#A0A0A8]" />
                                </div>
                              )}
                              {isHovering && (
                                <div
                                  className="absolute top-0 bottom-0 w-[1.5px] bg-[#19D3E0] pointer-events-none"
                                  style={{ left: `${hoverScrub.ratio * 100}%` }}
                                />
                              )}
                              <span className="absolute bottom-1.5 left-1.5 tabular-nums text-[11px] font-medium text-[#F2F2F3] drop-shadow">
                                {formatTimecode(asset.duration, false)}
                              </span>
                              <button
                                type="button"
                                onClick={() => onAddAssetToTimeline(asset, 'main')}
                                aria-label={`Add ${asset.name} to timeline`}
                                className="absolute bottom-1.5 right-1.5 w-6 h-6 rounded-[6px] bg-[#19D3E0] hover:bg-[#3CE1EC] text-[#0F0F11] flex items-center justify-center transition-colors cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                              </button>
                            </div>
                            <div className="pt-1.5 px-0.5 flex items-center justify-between gap-1">
                              <p className="text-[11px] text-[#A0A0A8] group-hover:text-[#F2F2F3] truncate">
                                {asset.name}
                              </p>
                              <button
                                type="button"
                                onClick={() => onDeleteLocalAsset(asset.id)}
                                aria-label={`Delete ${asset.name}`}
                                className="p-0.5 text-[#A0A0A8] hover:text-[#FF4D4F] cursor-pointer"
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
              )}
            </div>
          )}

          {activeTab === 'audio' && (
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3 tc-scroll">
              <div className="flex items-center justify-between">
                <h2 className="text-[12px] font-semibold text-[#F2F2F3]">Soundtracks & Beats</h2>
                <input
                  ref={audioInputRef}
                  type="file"
                  accept="audio/*"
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
                  className="px-2.5 py-1 rounded-[6px] bg-[#222226] hover:bg-[#2C2C31] border border-[#2C2C31] text-[11px] font-medium text-[#F2F2F3] flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3 h-3 text-[#19D3E0]" />
                  <span>Import Audio</span>
                </button>
              </div>

              <div className="space-y-2">
                {SYNTH_AUDIO_PRESETS.map((preset) => (
                  <div
                    key={preset.id}
                    className="p-3 rounded-[8px] bg-[#222226] border border-[#2C2C31] hover:border-[#19D3E0]/40 transition-colors flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-[6px] bg-[#0F0F11] flex items-center justify-center shrink-0">
                        <Music className="w-3.5 h-3.5 text-[#19D3E0]" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[12px] font-medium text-[#F2F2F3] truncate">{preset.name}</p>
                        <p className="text-[11px] text-[#A0A0A8] tabular-nums">
                          {preset.bpm} BPM · {formatTimecode(preset.duration, false)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onAddSynthAudio(preset, false)}
                        className="h-7 px-2.5 rounded-[6px] bg-[#0F0F11] hover:bg-[#2C2C31] text-[11px] font-medium text-[#F2F2F3] cursor-pointer"
                      >
                        Add
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddSynthAudio(preset, true)}
                        title="Add audio and sync cuts to beats"
                        className="h-7 px-2.5 rounded-[6px] bg-[#19D3E0]/15 hover:bg-[#19D3E0]/25 text-[11px] font-medium text-[#19D3E0] flex items-center gap-1 cursor-pointer"
                      >
                        <Wand2 className="w-3 h-3" />
                        <span>Sync</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(activeTab === 'text' || activeTab === 'captions') && (
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3 tc-scroll">
              {activeTab === 'text' && (
                <div className="flex items-center gap-0.5 p-0.5 rounded-[6px] bg-[#0F0F11] border border-[#2C2C31]">
                  <button
                    type="button"
                    onClick={() => setTextSubTab('templates')}
                    className={`flex-1 h-7 rounded-[4px] text-[11px] font-medium cursor-pointer transition-colors ${
                      effectiveTextView === 'templates'
                        ? 'bg-[#222226] text-[#F2F2F3]'
                        : 'text-[#A0A0A8] hover:text-[#F2F2F3]'
                    }`}
                  >
                    Titles & Captions
                  </button>
                  <button
                    type="button"
                    onClick={() => setTextSubTab('subtitles')}
                    className={`flex-1 h-7 rounded-[4px] text-[11px] font-medium cursor-pointer transition-colors ${
                      effectiveTextView === 'subtitles'
                        ? 'bg-[#222226] text-[#F2F2F3]'
                        : 'text-[#A0A0A8] hover:text-[#F2F2F3]'
                    }`}
                  >
                    Subtitles (.srt)
                  </button>
                </div>
              )}

              {effectiveTextView === 'templates' ? (
                <div className="grid grid-cols-2 gap-2.5">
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
                      className="group text-left rounded-[8px] bg-[#222226] border border-[#2C2C31] hover:border-[#19D3E0]/50 overflow-hidden transition-colors cursor-pointer"
                    >
                      <div className="h-14 bg-[#0F0F11] flex items-center justify-center px-2 relative overflow-hidden">
                        <span
                          className="text-xs font-bold truncate"
                          style={{
                            fontFamily: `"${preset.style.fontFamily}", sans-serif`,
                            color: preset.style.color || '#FFFFFF',
                            backgroundColor:
                              preset.style.backgroundColor && preset.style.backgroundColor !== 'transparent'
                                ? preset.style.backgroundColor
                                : undefined,
                            padding:
                              preset.style.backgroundColor && preset.style.backgroundColor !== 'transparent'
                                ? '2px 6px'
                                : undefined,
                            borderRadius: '4px',
                          }}
                        >
                          {preset.style.text}
                        </span>
                        <span className="opacity-0 group-hover:opacity-100 absolute right-1.5 bottom-1.5 w-5 h-5 rounded-[6px] bg-[#19D3E0] text-[#0F0F11] flex items-center justify-center transition-opacity">
                          <Plus className="w-3 h-3 stroke-[2.5]" />
                        </span>
                      </div>
                      <div className="p-2">
                        <p className="text-[11px] font-medium text-[#F2F2F3] truncate">{preset.label}</p>
                        <p className="text-[11px] text-[#A0A0A8] truncate">{preset.subtitle}</p>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="space-y-3.5">
                  <div className="p-3 rounded-[8px] bg-[#222226] border border-[#2C2C31] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-semibold text-[#F2F2F3] flex items-center gap-1.5">
                        <Captions className="w-3.5 h-3.5 text-[#19D3E0]" />
                        <span>AI Auto Captions</span>
                      </span>
                      <select
                        aria-label="Caption spoken language"
                        value={captionLang}
                        onChange={(e) => setCaptionLang(e.target.value as 'auto' | 'en' | 'bn')}
                        className="h-6 rounded-[4px] bg-[#0F0F11] border border-[#2C2C31] px-2 text-[11px] text-[#F2F2F3] outline-none cursor-pointer"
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
                        className="w-full h-8 rounded-[6px] bg-[#0F0F11] border border-[#2C2C31] px-2 text-[11px] text-[#F2F2F3] outline-none cursor-pointer"
                      >
                        {speechCandidateClips.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.duration.toFixed(1)}s)
                          </option>
                        ))}
                      </select>
                    ) : (
                      <p className="text-[11px] text-[#A0A0A8]">
                        Add a video, audio, or voiceover clip first.
                      </p>
                    )}

                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-[#A0A0A8]">Word-by-Word Highlight</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={wordHighlightSubs}
                        aria-label="Toggle word highlight captions"
                        onClick={() => setWordHighlightSubs((v) => !v)}
                        className={`w-9 h-5 rounded-full p-0.5 transition-colors cursor-pointer flex items-center ${
                          wordHighlightSubs ? 'bg-[#19D3E0] justify-end' : 'bg-[#0F0F11] border border-[#2C2C31] justify-start'
                        }`}
                      >
                        <span className="w-3.5 h-3.5 rounded-full bg-white block" />
                      </button>
                    </div>

                    {captionError && (
                      <p className="text-[11px] text-[#FF4D4F] leading-snug">{captionError}</p>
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
                      className="w-full h-8 rounded-[6px] bg-[#19D3E0] hover:bg-[#3CE1EC] disabled:opacity-40 text-[#0F0F11] font-semibold text-[12px] flex items-center justify-center gap-1.5 cursor-pointer"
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
                        onImportSubtitles(raw);
                        e.target.value = '';
                      }
                    }}
                    className="hidden"
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => srtInputRef.current?.click()}
                      className="h-8 px-2.5 rounded-[6px] bg-[#222226] hover:bg-[#2C2C31] border border-[#2C2C31] text-[11px] font-medium text-[#F2F2F3] flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#19D3E0]" />
                      <span>Import SRT</span>
                    </button>
                    <button
                      type="button"
                      disabled={!hasTextClips}
                      onClick={onExportSrt}
                      className="h-8 px-2.5 rounded-[6px] bg-[#222226] hover:bg-[#2C2C31] border border-[#2C2C31] disabled:opacity-40 text-[11px] font-medium text-[#F2F2F3] cursor-pointer"
                    >
                      Export .SRT
                    </button>
                  </div>

                  <div className="space-y-2 pt-3 border-t border-[#2C2C31]">
                    <div className="flex items-center justify-between">
                      <label htmlFor="subtitle-script-input" className="text-[11px] font-medium text-[#A0A0A8]">
                        Script to Timed Captions
                      </label>
                      <select
                        aria-label="Seconds per subtitle cue"
                        value={subCueSec}
                        onChange={(e) => setSubCueSec(Number(e.target.value))}
                        className="h-6 rounded-[4px] bg-[#0F0F11] border border-[#2C2C31] px-2 text-[11px] tabular-nums text-[#F2F2F3] outline-none"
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
                      placeholder="Enter subtitle lines..."
                      className="w-full rounded-[6px] bg-[#0F0F11] border border-[#2C2C31] focus:border-[#19D3E0] p-2.5 text-[12px] text-[#F2F2F3] outline-none resize-none"
                    />
                    <button
                      type="button"
                      onClick={() => onGenerateSubtitles(subScript, subCueSec, wordHighlightSubs)}
                      className="w-full h-8 rounded-[6px] bg-[#222226] hover:bg-[#2C2C31] border border-[#2C2C31] text-[#F2F2F3] font-medium text-[12px] cursor-pointer"
                    >
                      Generate Timed Subtitles
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'stickers' && (
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3 tc-scroll">
              <div className="flex items-center justify-between">
                <h2 className="text-[12px] font-semibold text-[#F2F2F3]">Stickers & Callouts</h2>
                <div className="flex items-center gap-1">
                  {['#19D3E0', '#F59E0B', '#FF4D4F', '#10B981', '#FFFFFF'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Sticker color ${c}`}
                      onClick={() => setStickerColor(c)}
                      className={`w-4 h-4 rounded-full cursor-pointer border ${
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
                      className="group text-left rounded-[8px] bg-[#222226] border border-[#2C2C31] hover:border-[#19D3E0]/50 overflow-hidden transition-colors cursor-pointer"
                    >
                      <div className="h-14 bg-[#0F0F11] flex items-center justify-center relative">
                        <StickerSvgPreview kind={st.kind} color={stickerColor} />
                        <span className="opacity-0 group-hover:opacity-100 absolute right-1.5 bottom-1.5 w-5 h-5 rounded-[6px] bg-[#19D3E0] text-[#0F0F11] flex items-center justify-center transition-opacity">
                          <Plus className="w-3 h-3 stroke-[2.5]" />
                        </span>
                      </div>
                      <div className="px-2 py-1.5">
                        <p className="text-[11px] font-medium text-[#F2F2F3] truncate">{st.label}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'filters' && (
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3 tc-scroll">
              <h2 className="text-[12px] font-semibold text-[#F2F2F3]">Color Filters</h2>
              <div className="grid grid-cols-2 gap-2.5">
                {FILTER_PRESETS.map((f) => {
                  const selected = activeFilter === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => onApplyFilter(f.id)}
                      className={`group rounded-[8px] overflow-hidden text-left transition-all cursor-pointer border ${
                        selected
                          ? 'bg-[#222226] border-[#19D3E0] text-[#F2F2F3]'
                          : 'bg-[#222226] border-[#2C2C31] hover:border-[#19D3E0]/40 text-[#A0A0A8]'
                      }`}
                    >
                      <div
                        className="h-12 w-full"
                        style={{
                          background: `linear-gradient(135deg, #161B22 0%, ${f.accent} 100%)`,
                          filter: f.css === 'none' ? undefined : f.css,
                        }}
                      />
                      <p className="px-2 py-1.5 text-[11px] font-medium truncate text-[#F2F2F3]">{f.label}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'adjustment' && (
            <div className="flex-1 overflow-y-auto p-3.5 space-y-4 tc-scroll">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-[12px] font-semibold text-[#F2F2F3]">Color Adjustment</h2>
                  <p className="text-[11px] text-[#A0A0A8] truncate max-w-[190px]">
                    {targetVisualClip ? targetVisualClip.name : 'Add a video clip first'}
                  </p>
                </div>
                {targetVisualClip && onResetAdjustments && (
                  <button
                    type="button"
                    onClick={onResetAdjustments}
                    className="h-7 px-2.5 rounded-[6px] bg-[#222226] hover:bg-[#2C2C31] border border-[#2C2C31] text-[11px] text-[#A0A0A8] hover:text-[#F2F2F3] cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-medium text-[#A0A0A8]">One-Click Look Presets</p>
                <div className="grid grid-cols-2 gap-2">
                  {ADJUSTMENT_GRADE_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      disabled={!targetVisualClip}
                      onClick={() => onUpdateAdjustments?.(preset.patch, preset.label)}
                      className="group rounded-[8px] overflow-hidden bg-[#222226] border border-[#2C2C31] hover:border-[#19D3E0]/50 disabled:opacity-40 text-left cursor-pointer"
                    >
                      <div className="h-9 w-full" style={{ background: preset.swatch }} />
                      <div className="p-2">
                        <p className="text-[11px] font-medium text-[#F2F2F3] truncate">{preset.label}</p>
                        <p className="text-[10px] text-[#A0A0A8] truncate">{preset.desc}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {targetVisualClip && (
                <div className="space-y-3 pt-3 border-t border-[#2C2C31]">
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
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3 tc-scroll">
              <h2 className="text-[12px] font-semibold text-[#F2F2F3]">Video Effects</h2>
              <div className="grid grid-cols-2 gap-2.5">
                {EFFECT_PRESETS.map((fx) => (
                  <button
                    key={fx.id}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(
                        'application/x-touchcut-effect',
                        JSON.stringify({ id: fx.id, label: fx.label })
                      );
                    }}
                    onClick={() => onAddEffect(fx.id, fx.label)}
                    className="group text-left rounded-[8px] bg-[#222226] border border-[#2C2C31] hover:border-[#19D3E0]/50 overflow-hidden transition-colors cursor-pointer"
                  >
                    <div
                      className="h-12 w-full relative flex items-center justify-center"
                      style={{ background: fx.previewBg }}
                    >
                      <Sparkles className="w-4 h-4 text-white/80 group-hover:scale-110 transition-transform" />
                      <span className="opacity-0 group-hover:opacity-100 absolute right-1.5 bottom-1.5 w-5 h-5 rounded-[6px] bg-[#19D3E0] text-[#0F0F11] flex items-center justify-center transition-opacity">
                        <Plus className="w-3 h-3 stroke-[2.5]" />
                      </span>
                    </div>
                    <div className="p-2">
                      <p className="text-[11px] font-medium text-[#F2F2F3] truncate">{fx.label}</p>
                      <p className="text-[11px] text-[#A0A0A8] truncate">{fx.desc}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'transitions' && (
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5 tc-scroll">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[12px] font-semibold text-[#F2F2F3]">Transitions</h2>
                <button
                  type="button"
                  onClick={() => onApplyTransition(activeVisualTransition || 'cross-dissolve', transitionDur, true)}
                  className="h-7 px-2.5 rounded-[6px] bg-[#222226] hover:bg-[#2C2C31] border border-[#2C2C31] text-[11px] font-medium text-[#19D3E0] cursor-pointer whitespace-nowrap"
                >
                  Apply to All
                </button>
              </div>

              <div className="pb-2.5 border-b border-[#2C2C31]">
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
                      onClick={() => onApplyTransition(tr.id, transitionDur, false)}
                      className={`group text-left rounded-[8px] overflow-hidden transition-all cursor-pointer border ${
                        selected
                          ? 'bg-[#222226] border-[#19D3E0]'
                          : 'bg-[#222226] border-[#2C2C31] hover:border-[#19D3E0]/50'
                      }`}
                    >
                      <div
                        className="h-12 w-full relative flex items-center justify-center"
                        style={{ background: tr.gradient }}
                      >
                        <ArrowLeftRight
                          className={`w-4 h-4 transition-transform group-hover:scale-110 ${
                            selected ? 'text-[#19D3E0]' : 'text-white/80'
                          }`}
                        />
                      </div>
                      <div className="p-2">
                        <p className="text-[11px] font-medium text-[#F2F2F3] truncate">{tr.label}</p>
                        <p className="text-[11px] text-[#A0A0A8] truncate">{tr.desc}</p>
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
              onApplyKenBurns={onApplyKenBurns}
              onAddDocCard={onAddDocCard}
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
    </aside>
  );
});
