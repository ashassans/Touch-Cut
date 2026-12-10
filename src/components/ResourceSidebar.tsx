import React, { useEffect, useRef, useState } from 'react';
import {
  Film,
  FolderPlus,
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
  EffectPresetId,
  FilterPresetId,
  MediaAsset,
  StockVideoHit,
  TextStyle,
  TrackType,
} from '../types/editor';
import { SYNTH_AUDIO_PRESETS, type SynthAudioPreset } from '../services/mediaEngine';
import { drawProceduralScene, FILTER_PRESETS } from '../utils/compositor';
import { formatTimecode } from '../utils/timecode';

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

export type SidebarTab = 'media' | 'audio' | 'text' | 'filters' | 'effects';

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
  onGenerateSubtitles: (scriptText: string, secPerCue: number) => void;
  onExportSrt: () => void;
  hasTextClips: boolean;
  onApplyFilter: (filterId: FilterPresetId) => void;
  onAddEffect: (effectId: EffectPresetId, label: string) => void;
  activeFilter: FilterPresetId;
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
    label: 'Default text',
    subtitle: 'Clean title · Pop',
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
    subtitle: 'Caption Box · Slide Up',
    style: {
      text: 'Creator Studio',
      fontFamily: 'DM Sans',
      fontSize: 42,
      color: '#080B0D',
      backgroundColor: '#00C4CC',
      strokeColor: '#000000',
      strokeWidth: 0,
      animation: 'slide-up',
    },
  },
  {
    label: 'Condensed Title',
    subtitle: 'Oswald · Cinematic',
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
    subtitle: 'Playfair · Soft Fade',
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
      color: '#00C4CC',
      backgroundColor: 'rgba(11,12,14,0.8)',
      strokeColor: '#000000',
      strokeWidth: 0,
      animation: 'typewriter',
    },
  },
  {
    label: 'Neon Gradient',
    subtitle: 'Bebas Neue · Bounce',
    style: {
      text: 'NEXT LEVEL',
      fontFamily: 'Bebas Neue',
      fontSize: 74,
      color: '#FFFFFF',
      gradientEnabled: true,
      gradientStart: '#00E5D1',
      gradientEnd: '#FF3B7F',
      gradientAngle: 90,
      shadowEnabled: true,
      shadowColor: 'rgba(0,0,0,0.85)',
      shadowBlur: 14,
      strokeColor: '#080B0D',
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
      color: '#00E5D1',
      backgroundColor: 'rgba(0,0,0,0.72)',
      strokeColor: '#000000',
      strokeWidth: 2,
      shadowEnabled: true,
      isSubtitle: true,
      animation: 'karaoke',
    },
  },
];

const EFFECT_PRESETS: Array<{ id: EffectPresetId; label: string; desc: string }> = [
  { id: 'cinematic-bars', label: 'Cinema 2.39:1 Bars', desc: 'Letterbox widescreen mattes' },
  { id: 'film-grain', label: '35mm Film Grain', desc: 'Organic analog grain texture' },
  { id: 'rgb-split', label: 'Chromatic Pulse', desc: 'Dynamic RGB prism shimmer' },
  { id: 'vignette-pulse', label: 'Beat Vignette', desc: 'Rhythmic dark edge pulse' },
  { id: 'blur', label: 'Dreamy Blur', desc: 'Soft gaussian optical blur' },
  { id: 'glitch', label: 'VHS Glitch', desc: 'Digital scanline & RGB tear' },
  { id: 'shake', label: 'Camera Shake', desc: 'Handheld impact motion' },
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
  onExportSrt,
  hasTextClips,
  onApplyFilter,
  onAddEffect,
  activeFilter,
  compactMobile = false,
}) => {
  const [mediaSource, setMediaSource] = useState<'pixabay' | 'local'>('pixabay');
  const [textSubTab, setTextSubTab] = useState<'templates' | 'subtitles'>('templates');
  const [subScript, setSubScript] = useState(
    'Welcome to Touch Cut\nSmooth multi-track editing\nWith crisp animated subtitles'
  );
  const [subCueSec, setSubCueSec] = useState(2);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [stockHits, setStockHits] = useState<StockVideoHit[]>([]);
  const [stockLoading, setStockLoading] = useState(false);
  const [stockError, setStockError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const srtInputRef = useRef<HTMLInputElement | null>(null);

  const fetchStock = async (q: string, cat: string) => {
    setStockLoading(true);
    setStockError(null);
    try {
      const params = new URLSearchParams({ q, category: cat, per_page: '12' });
      const res = await fetch(`/api/pixabay/videos?${params.toString()}`);
      if (!res.ok) throw new Error('Unable to load Pixabay stock library');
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

  const topTabs: Array<{ id: SidebarTab; label: string; icon: React.ReactNode }> = [
    { id: 'media', label: 'Media', icon: <Film className="w-3.5 h-3.5" /> },
    { id: 'audio', label: 'Audio', icon: <Music className="w-3.5 h-3.5" /> },
    { id: 'text', label: 'Text', icon: <Type className="w-3.5 h-3.5" /> },
    { id: 'effects', label: 'Effects', icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: 'filters', label: 'Filters', icon: <Palette className="w-3.5 h-3.5" /> },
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

  return (
    <aside
      aria-label="Media and creative tools"
      className={`flex flex-col h-full min-h-0 bg-[#15161A] overflow-hidden ${
        compactMobile ? 'w-full' : 'w-full lg:rounded-lg lg:border lg:border-white/[0.05]'
      }`}
    >
      {/* CapCut Desktop Top Horizontal Tab Strip inside Left Pane */}
      <nav
        aria-label="Tool categories"
        className="h-11 shrink-0 border-b border-white/[0.05] bg-[#18191E] px-2.5 flex items-center gap-3 overflow-x-auto tc-scroll"
      >
        {topTabs.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeTab(item.id)}
              aria-pressed={active}
              className={`h-full relative px-1 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active ? 'text-[#00C4CC]' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
              {active && (
                <span className="absolute left-0.5 right-0.5 bottom-0 h-[2px] rounded-full bg-[#00C4CC]" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Left Pane Body: Category Tree + Asset Grid */}
      <div className="flex-1 min-h-0 flex flex-row overflow-hidden">
        {activeTab === 'media' && (
          <>
            {/* CapCut Desktop Left Category Tree */}
            <div className="w-[96px] sm:w-[106px] shrink-0 border-r border-white/[0.05] bg-[#131418] p-2 space-y-0.5 overflow-y-auto tc-scroll">
              <p className="px-2 py-1 text-[10px] font-medium text-slate-500">Project</p>
              <button
                type="button"
                onClick={() => setMediaSource('local')}
                className={`w-full px-2 py-1.5 rounded-md text-left text-[11px] font-medium transition-colors cursor-pointer ${
                  mediaSource === 'local'
                    ? 'bg-[#23252D] text-white'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
                }`}
              >
                Local ({visualLocalAssets.length})
              </button>

              <p className="px-2 pt-3 pb-1 text-[10px] font-medium text-slate-500">
                Pixabay Library
              </p>
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setMediaSource('pixabay');
                    setCategory(cat.id);
                    fetchStock(query, cat.id);
                  }}
                  className={`w-full px-2 py-1.5 rounded-md text-left text-[11px] font-medium transition-colors cursor-pointer ${
                    mediaSource === 'pixabay' && category === cat.id
                      ? 'bg-[#23252D] text-white'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* Right Asset Grid */}
            <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden bg-[#15161A]">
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

              {mediaSource === 'pixabay' ? (
                <>
                  <div className="px-2.5 pt-2.5 pb-2 shrink-0">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        fetchStock(query, category);
                      }}
                      className="relative flex items-center"
                    >
                      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <label htmlFor="pixabay-search-input" className="sr-only">
                        Search Pixabay stock videos
                      </label>
                      <input
                        id="pixabay-search-input"
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Search Pixabay"
                        className="w-full h-7 pl-8 pr-12 bg-[#0F1014] border border-white/[0.07] focus:border-[#00C4CC]/70 rounded-md text-[11px] text-white placeholder:text-slate-500 outline-none transition-colors"
                      />
                      <button
                        type="submit"
                        aria-label="Search Pixabay"
                        className="absolute right-1 px-2 py-0.5 rounded text-[10px] font-medium text-slate-300 hover:text-white hover:bg-white/[0.08] cursor-pointer"
                      >
                        Go
                      </button>
                    </form>
                  </div>

                  <div className="flex-1 overflow-y-auto px-2.5 pb-2.5 tc-scroll">
                    {stockLoading ? (
                      <div className="grid grid-cols-2 gap-2">
                        {Array.from({ length: 6 }).map((_, i) => (
                          <div key={i} className="h-[88px] rounded-md bg-[#1C1E24]" />
                        ))}
                      </div>
                    ) : stockError ? (
                      <div className="p-4 text-center space-y-2">
                        <p className="text-xs text-rose-400">{stockError}</p>
                        <button
                          type="button"
                          onClick={() => fetchStock(query, category)}
                          className="px-3 py-1 rounded bg-white/10 text-xs text-white cursor-pointer"
                        >
                          Retry
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        {stockHits.map((hit) => {
                          const isBusy = busyId === hit.id;
                          const isAdded = timelineMediaIds.has(`media-${hit.id}`);
                          const [c0, c1, c2] = hit.palette || ['#101827', '#00C4CC', '#38BDF8'];
                          return (
                            <div
                              key={hit.id}
                              className="group rounded-md overflow-hidden flex flex-col bg-transparent"
                            >
                              <div className="relative aspect-video w-full rounded-md overflow-hidden bg-[#0E0F12] ring-1 ring-white/[0.05] group-hover:ring-white/25 transition-all">
                                {hit.thumbnailUrl ? (
                                  <img
                                    src={hit.thumbnailUrl}
                                    alt={hit.title}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                                  />
                                ) : hit.sceneId ? (
                                  <ProceduralThumb
                                    sceneId={hit.sceneId}
                                    palette={hit.palette}
                                    duration={hit.duration}
                                  />
                                ) : (
                                  <div
                                    className="w-full h-full"
                                    style={{
                                      background: `linear-gradient(135deg, ${c0} 0%, ${c1} 55%, ${c2} 100%)`,
                                    }}
                                  />
                                )}
                                <div className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-black/75 via-black/25 to-transparent pointer-events-none" />
                                {isAdded && (
                                  <span className="absolute top-1.5 left-1.5 text-[9px] font-medium text-white/90 bg-black/55 backdrop-blur-xs px-1.5 py-0.5 rounded">
                                    In timeline
                                  </span>
                                )}
                                <span className="absolute bottom-1 left-1.5 font-mono-num text-[10px] text-white/90 drop-shadow">
                                  {formatTimecode(hit.duration, false)}
                                </span>

                                <div className="absolute bottom-1 right-1 flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleStockClick(hit, 'overlay')}
                                    title="Add as Overlay PiP"
                                    aria-label={`Add ${hit.title} as overlay`}
                                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 h-5 px-1.5 rounded bg-black/70 hover:bg-black/90 text-[9px] font-medium text-slate-200 backdrop-blur-xs transition-opacity cursor-pointer"
                                  >
                                    PiP
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleStockClick(hit, 'main')}
                                    aria-label={`Add ${hit.title} to main timeline`}
                                    className="w-5 h-5 rounded-full bg-black/70 hover:bg-[#00C4CC] text-white hover:text-[#080B0D] backdrop-blur-xs flex items-center justify-center transition-colors cursor-pointer"
                                  >
                                    <Plus className="w-3 h-3 stroke-[2.5]" />
                                  </button>
                                </div>
                              </div>
                              <p className="pt-1 px-0.5 text-[11px] font-medium text-slate-300 group-hover:text-white truncate">
                                {hit.title}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 tc-scroll">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full min-h-[38px] px-3 py-2 rounded-md border border-dashed border-white/15 hover:border-[#00C4CC]/60 bg-[#1B1C22] hover:bg-[#202229] text-xs font-medium text-slate-200 flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#00C4CC]" />
                    <span>Import Media</span>
                  </button>

                  {visualLocalAssets.length === 0 ? (
                    <div className="py-8 text-center space-y-1.5">
                      <FolderPlus className="w-7 h-7 text-slate-600 mx-auto" />
                      <p className="text-xs text-slate-400">Import local videos or photos</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      {visualLocalAssets.map((asset) => (
                        <div key={asset.id} className="group flex flex-col">
                          <div className="relative aspect-video rounded-md overflow-hidden bg-black ring-1 ring-white/[0.06] group-hover:ring-white/25">
                            {asset.thumbnailDataUrl ? (
                              <img
                                src={asset.thumbnailDataUrl}
                                alt={asset.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center">
                                <Film className="w-5 h-5 text-slate-500" />
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => onAddAssetToTimeline(asset, 'main')}
                              aria-label={`Add ${asset.name} to timeline`}
                              className="absolute bottom-1 right-1 w-5 h-5 rounded-full bg-black/70 hover:bg-[#00C4CC] text-white hover:text-[#080B0D] flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <Plus className="w-3 h-3 stroke-[2.5]" />
                            </button>
                          </div>
                          <div className="pt-1 px-0.5 flex items-center justify-between gap-1">
                            <p className="text-[11px] text-slate-300 truncate">{asset.name}</p>
                            <button
                              type="button"
                              onClick={() => onDeleteLocalAsset(asset.id)}
                              aria-label={`Delete ${asset.name}`}
                              className="p-0.5 text-slate-500 hover:text-rose-400 cursor-pointer"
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
          </>
        )}

        {activeTab === 'audio' && (
          <div className="flex-1 overflow-y-auto p-3 space-y-2.5 tc-scroll">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-slate-200">Soundtracks & Beat Sync</h2>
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
                className="px-2.5 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-medium text-slate-200 flex items-center gap-1 cursor-pointer"
              >
                <Upload className="w-3 h-3 text-[#00C4CC]" />
                <span>Import</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {SYNTH_AUDIO_PRESETS.map((preset) => (
                <div
                  key={preset.id}
                  className="p-2.5 rounded-md bg-[#1C1E24] border border-white/[0.05] space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-white truncate">{preset.name}</p>
                      <p className="text-[10px] text-slate-400 font-mono-num">
                        {preset.bpm} BPM · {formatTimecode(preset.duration, false)}
                      </p>
                    </div>
                    <Music className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onAddSynthAudio(preset, false)}
                      className="flex-1 min-h-[28px] px-2 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-medium text-slate-200 cursor-pointer"
                    >
                      Add Audio
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddSynthAudio(preset, true)}
                      className="flex-1 min-h-[28px] px-2 rounded bg-[#222830] hover:bg-[#00C4CC]/20 text-[11px] font-medium text-[#00C4CC] flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Wand2 className="w-3 h-3" />
                      <span>Add & Sync</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'text' && (
          <div className="flex-1 overflow-y-auto p-3 space-y-3 tc-scroll">
            <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#0F1014] border border-white/[0.05]">
              <button
                type="button"
                onClick={() => setTextSubTab('templates')}
                className={`flex-1 min-h-[26px] rounded text-[11px] font-medium cursor-pointer ${
                  textSubTab === 'templates'
                    ? 'bg-[#262933] text-[#00C4CC]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Text Templates
              </button>
              <button
                type="button"
                onClick={() => setTextSubTab('subtitles')}
                className={`flex-1 min-h-[26px] rounded text-[11px] font-medium cursor-pointer ${
                  textSubTab === 'subtitles'
                    ? 'bg-[#262933] text-[#00C4CC]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Subtitles (.srt/.vtt)
              </button>
            </div>

            {textSubTab === 'templates' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {TEXT_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => onAddTextPreset(preset.style, preset.label)}
                    className="text-left p-2.5 rounded-md bg-[#1C1E24] hover:bg-[#242730] border border-white/[0.05] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-white truncate">{preset.label}</p>
                      <p className="text-[10px] text-slate-400 truncate mt-0.5">{preset.subtitle}</p>
                    </div>
                    <Plus className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                  </button>
                ))}
              </div>
            ) : (
              <div className="space-y-3">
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

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => srtInputRef.current?.click()}
                    className="min-h-[32px] px-2 rounded bg-[#1C1E24] hover:bg-[#242730] border border-white/[0.08] text-[11px] font-medium text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#00C4CC]" />
                    <span>Import SRT/VTT</span>
                  </button>
                  <button
                    type="button"
                    disabled={!hasTextClips}
                    onClick={onExportSrt}
                    className="min-h-[32px] px-2 rounded bg-[#1C1E24] hover:bg-[#242730] disabled:opacity-40 border border-white/[0.08] text-[11px] font-medium text-slate-200 cursor-pointer"
                  >
                    Export .SRT
                  </button>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                  <div className="flex items-center justify-between">
                    <label htmlFor="subtitle-script-input" className="text-[11px] font-medium text-slate-300">
                      Auto-Timed Captions (1 line = 1 cue)
                    </label>
                    <select
                      aria-label="Seconds per subtitle cue"
                      value={subCueSec}
                      onChange={(e) => setSubCueSec(Number(e.target.value))}
                      className="h-6 rounded bg-[#0F1014] border border-white/10 px-1.5 text-[10px] font-mono-num text-slate-200 outline-none"
                    >
                      <option value={1.5}>1.5s/cue</option>
                      <option value={2}>2.0s/cue</option>
                      <option value={3}>3.0s/cue</option>
                    </select>
                  </div>
                  <textarea
                    id="subtitle-script-input"
                    rows={4}
                    value={subScript}
                    onChange={(e) => setSubScript(e.target.value)}
                    placeholder="Enter subtitle lines..."
                    className="w-full rounded bg-[#0F1014] border border-white/10 focus:border-[#00C4CC] p-2 text-xs text-white outline-none resize-none"
                  />
                  <button
                    type="button"
                    onClick={() => onGenerateSubtitles(subScript, subCueSec)}
                    className="w-full min-h-[32px] rounded bg-[#00C4CC] hover:bg-[#00B0B8] text-[#080B0D] font-semibold text-xs cursor-pointer"
                  >
                    Generate Timed Subtitles
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'filters' && (
          <div className="flex-1 overflow-y-auto p-3 space-y-2.5 tc-scroll">
            <h2 className="text-xs font-semibold text-slate-200">Filters</h2>
            <div className="grid grid-cols-3 gap-2">
              {FILTER_PRESETS.map((f) => {
                const selected = activeFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onApplyFilter(f.id)}
                    className={`p-1.5 rounded-md border text-left transition-all cursor-pointer ${
                      selected
                        ? 'bg-[#22262E] border-[#00C4CC] text-white'
                        : 'bg-[#1C1E24] border-white/[0.05] hover:border-white/20 text-slate-300'
                    }`}
                  >
                    <div
                      className="h-10 w-full rounded mb-1"
                      style={{
                        background: `linear-gradient(135deg, #161B22 0%, ${f.accent} 100%)`,
                        filter: f.css === 'none' ? undefined : f.css,
                      }}
                    />
                    <p className="text-[10px] font-medium truncate">{f.label}</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'effects' && (
          <div className="flex-1 overflow-y-auto p-3 space-y-2 tc-scroll">
            <h2 className="text-xs font-semibold text-slate-200">Video Effects</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {EFFECT_PRESETS.map((fx) => (
                <button
                  key={fx.id}
                  type="button"
                  onClick={() => onAddEffect(fx.id, fx.label)}
                  className="text-left p-2.5 rounded-md bg-[#1C1E24] hover:bg-[#242730] border border-white/[0.05] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-white truncate">{fx.label}</p>
                    <p className="text-[10px] text-slate-400 truncate mt-0.5">{fx.desc}</p>
                  </div>
                  <Plus className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
});
