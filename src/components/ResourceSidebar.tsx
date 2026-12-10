import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Captions,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Film,
  FolderPlus,
  Loader2,
  Music,
  Palette,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Type,
  Upload,
  Wand2,
} from 'lucide-react';
import type {
  AnnotationKind,
  DocCardConfig,
  DocMapConfig,
  DocTimelineBarConfig,
  EffectPresetId,
  FilterPresetId,
  KenBurnsPreset,
  MarkerColor,
  MediaAsset,
  ProjectDocument,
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

const ProceduralThumb: React.FC<{
  sceneId: string;
  palette?: [string, string, string];
  duration: number;
}> = ({ sceneId, palette, duration }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    drawProceduralScene(ctx, sceneId, palette, c.width, c.height, Math.min(2.2, duration * 0.35));
  }, [sceneId, palette, duration]);
  return <canvas ref={ref} width={220} height={124} className="w-full h-full object-cover block" />;
};

export type SidebarTab =
  | 'media'
  | 'audio'
  | 'text'
  | 'captions'
  | 'effects'
  | 'transitions'
  | 'filters'
  | 'doc';

interface ResourceSidebarProps {
  activeTab: SidebarTab;
  onChangeTab: (tab: SidebarTab) => void;
  localAssets: MediaAsset[];
  timelineMediaIds: Set<string>;
  onImportFiles: (files: FileList) => Promise<void>;
  onAddStockHit: (hit: StockVideoHit, targetTrack: 'main' | 'overlay') => Promise<void>;
  onAddAssetToTimeline: (asset: MediaAsset, targetTrack: TrackType) => void;
  onDeleteLocalAsset: (assetId: string) => Promise<void>;
  onAddSynthAudio: (preset: SynthAudioPreset, autoSync: boolean) => Promise<void>;
  onAddTextPreset: (preset: Partial<TextStyle>, label: string) => void;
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
  { id: 'all', label: 'Trending' },
  { id: 'nature', label: 'Nature' },
  { id: 'places', label: 'Urban' },
  { id: 'backgrounds', label: 'Abstract' },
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
      color: '#121213',
      backgroundColor: '#00E5F5',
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
      color: '#00E5F5',
      backgroundColor: 'rgba(11,12,14,0.8)',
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
      gradientStart: '#00E5F5',
      gradientEnd: '#FF3B7F',
      gradientAngle: 90,
      shadowEnabled: true,
      shadowColor: 'rgba(0,0,0,0.85)',
      shadowBlur: 14,
      strokeColor: '#121213',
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
      color: '#00E5F5',
      backgroundColor: 'rgba(0,0,0,0.72)',
      strokeColor: '#000000',
      strokeWidth: 2,
      shadowEnabled: true,
      isSubtitle: true,
      animation: 'karaoke',
    },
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
    desc: 'Analog grain texture',
    previewBg: 'linear-gradient(135deg, #2b241d 0%, #5c4b37 55%, #1e1914 100%)',
  },
  {
    id: 'rgb-split',
    label: 'Chromatic Pulse',
    desc: 'Prism RGB shimmer',
    previewBg: 'linear-gradient(120deg, #00E5F5 0%, #1c1e26 48%, #FB7185 100%)',
  },
  {
    id: 'vignette-pulse',
    label: 'Beat Vignette',
    desc: 'Rhythmic edge pulse',
    previewBg: 'radial-gradient(circle, #384152 15%, #0e1015 88%)',
  },
  {
    id: 'blur',
    label: 'Dreamy Blur',
    desc: 'Soft optical focus',
    previewBg: 'linear-gradient(135deg, #1d3557 0%, #457b9d 50%, #a8dadc 100%)',
  },
  {
    id: 'glitch',
    label: 'VHS Glitch',
    desc: 'Scanline & tear',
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
  { id: 'cross-dissolve', label: 'Dissolve', desc: 'Smooth cross blend', gradient: 'linear-gradient(125deg, #1E293B 0%, #0D6E7A 100%)' },
  { id: 'slide-left', label: 'Slide', desc: 'Push from right', gradient: 'linear-gradient(90deg, #161617 48%, #00B8C9 52%, #1C2630 100%)' },
  { id: 'zoom-in', label: 'Zoom In', desc: 'Dynamic punch in', gradient: 'radial-gradient(circle, #00E5F5 0%, #16222B 60%, #0E1015 100%)' },
  { id: 'zoom-out', label: 'Zoom Out', desc: 'Pull back reveal', gradient: 'radial-gradient(circle, #18222C 25%, #0B6A75 72%, #0E1015 100%)' },
  { id: 'blur', label: 'Mix Blur', desc: 'Soft lens dissolve', gradient: 'linear-gradient(135deg, #243242 0%, #3E6075 50%, #19222E 100%)' },
  { id: 'glitch', label: 'Glitch', desc: 'Digital RGB tear', gradient: 'linear-gradient(90deg, #121826 0%, #00E5F5 42%, #F43F5E 65%, #111216 100%)' },
  { id: 'shake', label: 'Whip Shake', desc: 'Impact camera jolt', gradient: 'linear-gradient(135deg, #1A1E26 0%, #3F4756 50%, #14171D 100%)' },
  { id: 'flash', label: 'White Flash', desc: 'Bright cut flash', gradient: 'linear-gradient(90deg, #181B22 0%, #E2F8FA 50%, #181B22 100%)' },
  { id: 'custom', label: 'Custom', desc: 'Slide, spin & blur', gradient: 'linear-gradient(135deg, #171B22 0%, #0891B2 100%)' },
  { id: 'none', label: 'None', desc: 'Hard straight cut', gradient: 'linear-gradient(90deg, #17181C 49%, #2E323B 51%)' },
];

export const ResourceSidebar: React.FC<ResourceSidebarProps> = React.memo(({
  activeTab,
  onChangeTab,
  localAssets,
  timelineMediaIds,
  onImportFiles,
  onAddStockHit,
  onAddAssetToTimeline,
  onDeleteLocalAsset,
  onAddSynthAudio,
  onAddTextPreset,
  onImportSubtitles,
  onGenerateSubtitles,
  onAutoTranscribeCaptions,
  onExportSrt,
  hasTextClips,
  onApplyFilter,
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
  const [drawerCollapsed, setDrawerCollapsed] = useState(false);
  const [transitionDur, setTransitionDur] = useState(0.5);
  const [textSubTab, setTextSubTab] = useState<'templates' | 'subtitles'>('templates');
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
  const [busyId, setBusyId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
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

  const navItems: Array<{ id: SidebarTab; label: string; icon: React.ReactNode }> = [
    { id: 'media', label: 'Media', icon: <Film className="w-[17px] h-[17px]" /> },
    { id: 'audio', label: 'Audio', icon: <Music className="w-[17px] h-[17px]" /> },
    { id: 'text', label: 'Text', icon: <Type className="w-[17px] h-[17px]" /> },
    { id: 'captions', label: 'Captions', icon: <Captions className="w-[17px] h-[17px]" /> },
    { id: 'effects', label: 'Effects', icon: <Sparkles className="w-[17px] h-[17px]" /> },
    { id: 'transitions', label: 'Transitions', icon: <ArrowLeftRight className="w-[17px] h-[17px]" /> },
    { id: 'filters', label: 'Filters', icon: <Palette className="w-[17px] h-[17px]" /> },
    { id: 'doc', label: 'Doc', icon: <Clapperboard className="w-[17px] h-[17px]" /> },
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

  return (
    <aside
      aria-label="Media and creative tools"
      className={`flex h-full min-h-0 overflow-visible relative ${
        compactMobile
          ? 'w-full flex-col bg-[#161617]'
          : 'flex-row bg-[#161617] border-r border-white/[0.06]'
      }`}
    >
      {/* CapCut Web Left Vertical Tool Rail */}
      <nav
        aria-label="Tool categories"
        className={
          compactMobile
            ? 'h-11 shrink-0 border-b border-white/[0.06] bg-[#121213] px-2 flex items-center gap-1.5 overflow-x-auto tc-scroll'
            : 'w-[64px] shrink-0 border-r border-white/[0.06] bg-[#121213] py-2 px-1 flex flex-col items-center gap-1 overflow-y-auto tc-scroll'
        }
      >
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onChangeTab(item.id);
                if (!compactMobile) setDrawerCollapsed(false);
              }}
              aria-pressed={active}
              className={
                compactMobile
                  ? `h-8 px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#222225] text-[#00E5F5]'
                        : 'text-[#8E8E93] hover:text-white hover:bg-white/[0.04]'
                    }`
                  : `w-full py-2 px-0.5 rounded-lg relative flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#222225] text-white'
                        : 'text-[#8E8E93] hover:text-white hover:bg-white/[0.04]'
                    }`
              }
            >
              <span className={active ? 'text-[#00E5F5]' : ''}>{item.icon}</span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Collapsible Drawer Handle on Desktop */}
      {!compactMobile && (
        <button
          type="button"
          onClick={() => setDrawerCollapsed((c) => !c)}
          title={drawerCollapsed ? 'Expand library drawer' : 'Collapse library drawer'}
          aria-label={drawerCollapsed ? 'Expand library drawer' : 'Collapse library drawer'}
          className="absolute -right-3 top-1/2 -translate-y-1/2 z-20 w-3 h-10 rounded-r-md bg-[#222225] hover:bg-[#2A2A2D] border border-l-0 border-white/[0.08] text-[#8E8E93] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
        >
          {drawerCollapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronLeft className="w-3 h-3" />}
        </button>
      )}

      {/* Main Tool Content Drawer */}
      {(!drawerCollapsed || compactMobile) && (
      <div
        className={`min-w-0 min-h-0 flex flex-col overflow-hidden bg-[#161617] ${
          compactMobile ? 'flex-1' : 'w-[288px] xl:w-[308px] shrink-0'
        }`}
      >
        {activeTab === 'media' && (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="video/*,image/*,audio/*"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onImportFiles(e.target.files);
                  e.target.value = '';
                }
              }}
              className="hidden"
            />

            {/* CapCut Underline Source Tabs + Compact Upload CTA */}
            <div className="px-3 pt-2.5 pb-2 shrink-0 space-y-2.5">
              <div className="flex items-center justify-between gap-2 border-b border-white/[0.06]">
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => setMediaSource('pixabay')}
                    className={`pb-2 relative text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      mediaSource === 'pixabay'
                        ? 'text-white'
                        : 'text-[#8E8E93] hover:text-neutral-200'
                    }`}
                  >
                    Stock Video
                    {mediaSource === 'pixabay' && (
                      <span className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#00E5F5] rounded-full" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMediaSource('local')}
                    className={`pb-2 relative text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      mediaSource === 'local'
                        ? 'text-white'
                        : 'text-[#8E8E93] hover:text-neutral-200'
                    }`}
                  >
                    Uploads ({visualLocalAssets.length})
                    {mediaSource === 'local' && (
                      <span className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#00E5F5] rounded-full" />
                    )}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Import local video, photo, or audio"
                  className="mb-1.5 h-7 px-2.5 rounded-md bg-[#222225] hover:bg-[#2A2A2D] text-[11px] font-medium text-neutral-200 flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
                >
                  <Upload className="w-3 h-3 text-[#00E5F5]" />
                  <span>Upload</span>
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
                    <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <label htmlFor="pixabay-search-input" className="sr-only">
                      Search Pixabay stock videos
                    </label>
                    <input
                      id="pixabay-search-input"
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search stock footage..."
                      className="w-full h-8 pl-8 pr-12 bg-[#121213] border border-transparent focus:border-[#00E5F5]/60 rounded-lg text-xs text-white placeholder:text-neutral-500 outline-none transition-colors"
                    />
                    <button
                      type="submit"
                      aria-label="Search Pixabay"
                      className="absolute right-1.5 px-2 py-0.5 rounded-md text-[10px] font-medium text-neutral-300 hover:text-white hover:bg-white/[0.08] cursor-pointer"
                    >
                      Search
                    </button>
                  </form>

                  <div className="flex items-center gap-1 overflow-x-auto tc-scroll pb-0.5">
                    {CATEGORIES.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setCategory(cat.id);
                          fetchStock(query, cat.id);
                        }}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                          category === cat.id
                            ? 'bg-[#2A2A2D] text-white'
                            : 'text-neutral-400 hover:text-neutral-200 hover:bg-white/[0.04]'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Media Asset Grid */}
            {mediaSource === 'pixabay' ? (
              <div className="flex-1 overflow-y-auto px-3 pb-3 tc-scroll">
                {stockLoading ? (
                  <div className="grid grid-cols-2 gap-2.5">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div key={i} className="aspect-video rounded-lg bg-[#222225]" />
                    ))}
                  </div>
                ) : stockError ? (
                  <div className="p-4 text-center space-y-2">
                    <p className="text-xs text-rose-400">{stockError}</p>
                    <button
                      type="button"
                      onClick={() => fetchStock(query, category)}
                      className="px-3 py-1.5 rounded-lg bg-[#222225] text-xs text-white cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5">
                    {stockHits.map((hit) => {
                      const isBusy = busyId === hit.id;
                      const isAdded = timelineMediaIds.has(`media-${hit.id}`);
                      const [c0, c1, c2] = hit.palette || ['#101827', '#00E5F5', '#38BDF8'];
                      return (
                        <div key={hit.id} className="group flex flex-col">
                          <div
                            className="relative aspect-video w-full rounded-lg overflow-hidden bg-[#121213] transition-all"
                            style={{
                              background: `linear-gradient(135deg, ${c0} 0%, ${c1} 55%, ${c2} 100%)`,
                            }}
                          >
                            {hit.thumbnailUrl ? (
                              <img
                                src={hit.thumbnailUrl}
                                alt={hit.title}
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  e.currentTarget.style.display = 'none';
                                }}
                                className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                              />
                            ) : hit.sceneId ? (
                              <ProceduralThumb
                                sceneId={hit.sceneId}
                                palette={hit.palette}
                                duration={hit.duration}
                              />
                            ) : null}
                            <div className="absolute inset-x-0 bottom-0 h-9 bg-gradient-to-t from-black/80 via-black/30 to-transparent pointer-events-none" />
                            {isAdded && (
                              <span className="absolute top-1.5 left-1.5 text-[9px] font-medium text-white/90 bg-black/60 px-1.5 py-0.5 rounded">
                                Added
                              </span>
                            )}
                            <span className="absolute bottom-1.5 left-2 font-mono-num text-[10px] text-white/90">
                              {formatTimecode(hit.duration, false)}
                            </span>

                            <div className="absolute bottom-1.5 right-1.5 flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleStockClick(hit, 'overlay')}
                                title="Add as Overlay PiP"
                                aria-label={`Add ${hit.title} as overlay`}
                                className="opacity-0 group-hover:opacity-100 focus:opacity-100 h-5 px-1.5 rounded bg-black/75 hover:bg-black text-[9px] font-medium text-neutral-100 transition-opacity cursor-pointer"
                              >
                                PiP
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleStockClick(hit, 'main')}
                                aria-label={`Add ${hit.title} to main timeline`}
                                className="w-5 h-5 rounded-full bg-black/75 hover:bg-[#00E5F5] text-white hover:text-[#121213] flex items-center justify-center transition-colors cursor-pointer disabled:opacity-80"
                              >
                                {isBusy ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Plus className="w-3 h-3 stroke-[2.5]" />
                                )}
                              </button>
                            </div>
                          </div>
                          <p className="pt-1.5 px-0.5 text-[11px] font-medium text-neutral-300 group-hover:text-white truncate">
                            {hit.title}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto px-3 pb-3 space-y-3 tc-scroll">
                {visualLocalAssets.length === 0 ? (
                  <div className="py-10 text-center space-y-2.5">
                    <FolderPlus className="w-8 h-8 text-neutral-600 mx-auto" />
                    <p className="text-xs text-neutral-400">
                      Import videos, photos, or archive scans
                    </p>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3.5 py-1.5 rounded-lg bg-[#00E5F5] hover:bg-[#33ECFA] text-[#121213] text-xs font-semibold cursor-pointer"
                    >
                      Choose Files
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5">
                    {visualLocalAssets.map((asset) => (
                      <div key={asset.id} className="group flex flex-col">
                        <div className="relative aspect-video rounded-lg overflow-hidden bg-black">
                          {asset.thumbnailDataUrl ? (
                            <img
                              src={asset.thumbnailDataUrl}
                              alt={asset.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center bg-[#222225]">
                              <Film className="w-5 h-5 text-neutral-500" />
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => onAddAssetToTimeline(asset, 'main')}
                            aria-label={`Add ${asset.name} to timeline`}
                            className="absolute bottom-1.5 right-1.5 w-5 h-5 rounded-full bg-black/75 hover:bg-[#00E5F5] text-white hover:text-[#121213] flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <Plus className="w-3 h-3 stroke-[2.5]" />
                          </button>
                        </div>
                        <div className="pt-1.5 px-0.5 flex items-center justify-between gap-1">
                          <p className="text-[11px] text-neutral-300 truncate">{asset.name}</p>
                          <button
                            type="button"
                            onClick={() => onDeleteLocalAsset(asset.id)}
                            aria-label={`Delete ${asset.name}`}
                            className="p-0.5 text-neutral-500 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 'audio' && (
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 tc-scroll">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-white">Soundtracks & Beat Sync</h2>
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    onImportFiles(e.target.files);
                    e.target.value = '';
                  }
                }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 py-1 rounded-lg bg-[#222225] hover:bg-[#2A2A2D] text-[11px] font-medium text-neutral-200 flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3 h-3 text-[#00E5F5]" />
                <span>Import Audio</span>
              </button>
            </div>

            <div className="space-y-2">
              {SYNTH_AUDIO_PRESETS.map((preset) => (
                <div
                  key={preset.id}
                  className="p-3 rounded-lg bg-[#222225] hover:bg-[#2A2A2D] transition-colors flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-[#121213] flex items-center justify-center shrink-0">
                      <Music className="w-3.5 h-3.5 text-[#00E5F5]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-white truncate">{preset.name}</p>
                      <p className="text-[11px] text-neutral-400 font-mono-num">
                        {preset.bpm} BPM · {formatTimecode(preset.duration, false)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onAddSynthAudio(preset, false)}
                      className="h-7 px-2.5 rounded-md bg-[#2A2A2D] hover:bg-[#2A2A2D] text-[11px] font-medium text-neutral-200 cursor-pointer"
                    >
                      Add
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddSynthAudio(preset, true)}
                      title="Add audio and sync cuts to beats"
                      className="h-7 px-2.5 rounded-md bg-[#00E5F5]/15 hover:bg-[#00E5F5]/25 text-[11px] font-medium text-[#00E5F5] flex items-center gap-1 cursor-pointer"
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
              <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#121213]">
                <button
                  type="button"
                  onClick={() => setTextSubTab('templates')}
                  className={`flex-1 h-7 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                    effectiveTextView === 'templates'
                      ? 'bg-[#2A2A2D] text-white'
                      : 'text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  Titles & Captions
                </button>
                <button
                  type="button"
                  onClick={() => setTextSubTab('subtitles')}
                  className={`flex-1 h-7 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                    effectiveTextView === 'subtitles'
                      ? 'bg-[#2A2A2D] text-white'
                      : 'text-neutral-400 hover:text-neutral-200'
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
                    onClick={() => onAddTextPreset(preset.style, preset.label)}
                    className="group text-left rounded-lg bg-[#222225] hover:bg-[#2A2A2D] overflow-hidden transition-colors cursor-pointer"
                  >
                    <div className="h-14 bg-[#121213] flex items-center justify-center px-2 relative overflow-hidden">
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
                      <span className="opacity-0 group-hover:opacity-100 absolute right-1.5 bottom-1.5 w-5 h-5 rounded-full bg-[#00E5F5] text-[#121213] flex items-center justify-center transition-opacity">
                        <Plus className="w-3 h-3 stroke-[2.5]" />
                      </span>
                    </div>
                    <div className="p-2">
                      <p className="text-[11px] font-medium text-white truncate">{preset.label}</p>
                      <p className="text-[10px] text-neutral-400 truncate">{preset.subtitle}</p>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="space-y-3.5">
                {/* AI Auto Captions (Speech-to-Text) */}
                <div className="p-3 rounded-xl bg-[#222225] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <Captions className="w-3.5 h-3.5 text-[#00E5F5]" />
                      <span>AI Auto Captions</span>
                    </span>
                    <select
                      aria-label="Caption spoken language"
                      value={captionLang}
                      onChange={(e) => setCaptionLang(e.target.value as 'auto' | 'en' | 'bn')}
                      className="h-6 rounded-md bg-[#121213] px-2 text-[10px] text-neutral-200 outline-none cursor-pointer"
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
                      className="w-full h-7 rounded-md bg-[#121213] px-2 text-[11px] text-neutral-200 outline-none cursor-pointer"
                    >
                      {speechCandidateClips.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.duration.toFixed(1)}s)
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p className="text-[11px] text-neutral-400">
                      Add a video, audio, or voiceover clip first.
                    </p>
                  )}

                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-neutral-300">Word-by-Word Highlight</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={wordHighlightSubs}
                      aria-label="Toggle word highlight captions"
                      onClick={() => setWordHighlightSubs((v) => !v)}
                      className={`w-8 h-4.5 rounded-full p-0.5 transition-colors cursor-pointer flex items-center ${
                        wordHighlightSubs ? 'bg-[#00E5F5] justify-end' : 'bg-[#2A2A2D] justify-start'
                      }`}
                    >
                      <span className="w-3.5 h-3.5 rounded-full bg-white block" />
                    </button>
                  </div>

                  {captionError && (
                    <p className="text-[10px] text-rose-400 leading-snug">{captionError}</p>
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
                    className="w-full h-8 rounded-lg bg-[#00E5F5] hover:bg-[#33ECFA] disabled:opacity-50 text-[#121213] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {captionBusy ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Transcribing Audio...</span>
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
                    className="h-8 px-2.5 rounded-lg bg-[#222225] hover:bg-[#2A2A2D] text-[11px] font-medium text-neutral-200 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#00E5F5]" />
                    <span>Import SRT/VTT</span>
                  </button>
                  <button
                    type="button"
                    disabled={!hasTextClips}
                    onClick={onExportSrt}
                    className="h-8 px-2.5 rounded-lg bg-[#222225] hover:bg-[#2A2A2D] disabled:opacity-40 text-[11px] font-medium text-neutral-200 cursor-pointer"
                  >
                    Export .SRT
                  </button>
                </div>

                <div className="space-y-2 pt-3 border-t border-white/[0.05]">
                  <div className="flex items-center justify-between">
                    <label htmlFor="subtitle-script-input" className="text-[11px] font-medium text-neutral-300">
                      Script to Timed Captions
                    </label>
                    <select
                      aria-label="Seconds per subtitle cue"
                      value={subCueSec}
                      onChange={(e) => setSubCueSec(Number(e.target.value))}
                      className="h-6 rounded-md bg-[#121213] px-2 text-[10px] font-mono-num text-neutral-200 outline-none"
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
                    className="w-full rounded-lg bg-[#121213] border border-transparent focus:border-[#00E5F5]/50 p-2.5 text-xs text-white outline-none resize-none"
                  />
                  <button
                    type="button"
                    onClick={() => onGenerateSubtitles(subScript, subCueSec, wordHighlightSubs)}
                    className="w-full h-8 rounded-lg bg-[#222225] hover:bg-[#2A2A2D] text-neutral-200 font-medium text-xs cursor-pointer"
                  >
                    Generate Timed Subtitles
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'filters' && (
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 tc-scroll">
            <h2 className="text-xs font-semibold text-white">Color Filters</h2>
            <div className="grid grid-cols-3 gap-2">
              {FILTER_PRESETS.map((f) => {
                const selected = activeFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onApplyFilter(f.id)}
                    className={`group rounded-lg overflow-hidden text-left transition-all cursor-pointer ${
                      selected
                        ? 'bg-[#2A2A2D] ring-1.5 ring-[#00E5F5] text-white'
                        : 'bg-[#222225] hover:bg-[#2A2A2D] text-neutral-300'
                    }`}
                  >
                    <div
                      className="h-12 w-full"
                      style={{
                        background: `linear-gradient(135deg, #161B22 0%, ${f.accent} 100%)`,
                        filter: f.css === 'none' ? undefined : f.css,
                      }}
                    />
                    <p className="px-2 py-1.5 text-[10px] font-medium truncate">{f.label}</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'effects' && (
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 tc-scroll">
            <h2 className="text-xs font-semibold text-white">Video Effects</h2>
            <div className="grid grid-cols-2 gap-2.5">
              {EFFECT_PRESETS.map((fx) => (
                <button
                  key={fx.id}
                  type="button"
                  onClick={() => onAddEffect(fx.id, fx.label)}
                  className="group text-left rounded-lg bg-[#222225] hover:bg-[#2A2A2D] overflow-hidden transition-colors cursor-pointer"
                >
                  <div
                    className="h-12 w-full relative flex items-center justify-center"
                    style={{ background: fx.previewBg }}
                  >
                    <Sparkles className="w-4 h-4 text-white/75 group-hover:scale-110 transition-transform" />
                    <span className="opacity-0 group-hover:opacity-100 absolute right-1.5 bottom-1.5 w-5 h-5 rounded-full bg-[#00E5F5] text-[#121213] flex items-center justify-center transition-opacity">
                      <Plus className="w-3 h-3 stroke-[2.5]" />
                    </span>
                  </div>
                  <div className="p-2">
                    <p className="text-[11px] font-medium text-white truncate">{fx.label}</p>
                    <p className="text-[10px] text-[#8E8E93] truncate">{fx.desc}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'transitions' && (
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5 tc-scroll">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-white">Transitions</h2>
              <button
                type="button"
                onClick={() => onApplyTransition(activeVisualTransition || 'cross-dissolve', transitionDur, true)}
                className="h-6 px-2.5 rounded-md bg-[#222225] hover:bg-[#2A2A2D] text-[10px] font-medium text-[#00E5F5] cursor-pointer whitespace-nowrap"
              >
                Apply to All Cuts
              </button>
            </div>

            <div className="space-y-1.5 pb-2.5 border-b border-white/[0.06]">
              <div className="flex justify-between text-[11px]">
                <span className="text-[#8E8E93]">Duration</span>
                <span className="font-mono-num text-neutral-200">{transitionDur.toFixed(1)}s</span>
              </div>
              <input
                type="range"
                aria-label="Transition preset duration"
                min={0.2}
                max={1.5}
                step={0.1}
                value={transitionDur}
                onChange={(e) => setTransitionDur(Number(e.target.value))}
                className="w-full tc-range"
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
                    className={`group text-left rounded-lg overflow-hidden transition-all cursor-pointer ${
                      selected
                        ? 'bg-[#2A2A2D] ring-1.5 ring-[#00E5F5]'
                        : 'bg-[#222225] hover:bg-[#2A2A2D]'
                    }`}
                  >
                    <div
                      className="h-12 w-full relative flex items-center justify-center"
                      style={{ background: tr.gradient }}
                    >
                      <ArrowLeftRight
                        className={`w-4 h-4 transition-transform group-hover:scale-110 ${
                          selected ? 'text-[#00E5F5]' : 'text-white/80'
                        }`}
                      />
                    </div>
                    <div className="p-2">
                      <p className="text-[11px] font-medium text-white truncate">{tr.label}</p>
                      <p className="text-[10px] text-[#8E8E93] truncate">{tr.desc}</p>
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
