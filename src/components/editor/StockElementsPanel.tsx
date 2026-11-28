import {
  ChevronRight,
  Film,
  Image as ImageIcon,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Shapes,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {importMediaFiles} from '../../engine/mediaProcessor';
import {useEditorStore} from '../../store/editorStore';
import type {
  StockCategory,
  StockImageItem,
  StockItem,
  StockOrientation,
  StockSearchResponse,
  StockVideoItem,
} from '../../types/editor';

const QUICK_TOPICS = ['Space', 'Nature', 'City', 'Abstract', 'Ocean', 'Tech'];

function formatStockDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '5.0s';
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function getExtensionFromUrlOrMime(url: string, mime: string, isVideo: boolean): string {
  if (mime.includes('png')) return 'png';
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg';
  if (mime.includes('webm')) return 'webm';
  if (mime.includes('mp4')) return 'mp4';
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    const match = pathname.match(/\.([a-z0-9]{2,5})$/);
    if (match) return match[1];
  } catch {
    // ignore URL parse failure
  }
  return isVideo ? 'mp4' : 'jpg';
}

interface HorizontalShelfProps {
  title: string;
  count: number;
  onSeeAll: () => void;
  children: React.ReactNode;
}

const HorizontalShelf: React.FC<HorizontalShelfProps> = ({title, count, onSeeAll, children}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const handleScrollRight = () => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollBy({left: 200, behavior: 'smooth'});
  };

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-baseline gap-1.5">
          <h3 className="text-xs font-semibold text-gray-200">{title}</h3>
          {count > 0 && (
            <span className="text-[11px] font-mono-tabular text-gray-500">{count.toLocaleString()}</span>
          )}
        </div>
        <button
          type="button"
          onClick={onSeeAll}
          className="text-xs font-medium text-gray-400 hover:text-gray-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          See all
        </button>
      </div>

      <div className="relative group/shelf">
        <div
          ref={scrollRef}
          className="flex items-stretch gap-2 overflow-x-auto pb-1 scrollbar-thin"
        >
          {children}
        </div>
        <button
          type="button"
          onClick={handleScrollRight}
          title={`Scroll ${title.toLowerCase()}`}
          className="absolute right-0 top-1/2 -translate-y-1/2 z-10 w-6 h-6 rounded-full border border-gray-700 bg-[#222634]/95 text-gray-200 flex items-center justify-center shadow-lg opacity-0 group-hover/shelf:opacity-100 hover:bg-[#2C3144] transition-opacity cursor-pointer"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </section>
  );
};

interface VideoCardProps {
  item: StockVideoItem;
  compact?: boolean;
  importingKey: string | null;
  onAdd: (item: StockItem) => void;
}

const StockVideoCard: React.FC<VideoCardProps> = ({item, compact = false, importingKey, onAdd}) => {
  const [hovered, setHovered] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);
  const itemKey = `${item.kind}-${item.id}`;
  const isBusy = importingKey === itemKey;

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={() => !isBusy && onAdd(item)}
      title={`${item.title} · Click to add to timeline`}
      className={`group relative rounded-md border border-gray-800 bg-[#1B1E29] hover:border-[#7C6EE6] overflow-hidden cursor-pointer transition-colors ${
        compact ? 'w-[144px] shrink-0' : 'w-full'
      }`}
    >
      <div className="relative aspect-video bg-[#090A0F] overflow-hidden flex items-center justify-center">
        {!thumbFailed && item.thumbnailUrl ? (
          <img
            src={item.thumbnailUrl}
            alt={item.title}
            referrerPolicy="no-referrer"
            onError={() => setThumbFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-[#1B1E29] to-[#090A0F] flex items-center justify-center">
            <Film className="w-5 h-5 text-gray-500" />
          </div>
        )}

        {hovered && item.previewUrl && (
          <video
            src={item.previewUrl}
            autoPlay
            muted
            loop
            playsInline
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />

        <span className="absolute bottom-1 left-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-medium font-mono-tabular text-gray-100">
          {formatStockDuration(item.duration)}
        </span>

        <button
          type="button"
          disabled={isBusy}
          onClick={(e) => {
            e.stopPropagation();
            if (!isBusy) onAdd(item);
          }}
          title="Import & add to timeline"
          className={`absolute top-1.5 right-1.5 rounded-md p-1 text-white transition-opacity cursor-pointer ${
            isBusy
              ? 'bg-[#7C6EE6] opacity-100'
              : 'bg-[#7C6EE6] opacity-0 group-hover:opacity-100 hover:bg-[#8C7FF0]'
          }`}
        >
          {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );
};

interface ImageCardProps {
  item: StockImageItem;
  compact?: boolean;
  importingKey: string | null;
  onAdd: (item: StockItem) => void;
}

const StockImageCard: React.FC<ImageCardProps> = ({item, compact = false, importingKey, onAdd}) => {
  const [thumbFailed, setThumbFailed] = useState(false);
  const itemKey = `${item.kind}-${item.id}`;
  const isBusy = importingKey === itemKey;
  const isGraphic = item.kind === 'graphics';

  return (
    <div
      onClick={() => !isBusy && onAdd(item)}
      title={`${item.title} · Click to add to timeline`}
      className={`group relative rounded-md border border-gray-800 bg-[#1B1E29] hover:border-[#7C6EE6] overflow-hidden cursor-pointer transition-colors ${
        compact ? (isGraphic ? 'w-[94px] shrink-0' : 'w-[126px] shrink-0') : 'w-full'
      }`}
    >
      <div
        className={`relative overflow-hidden flex items-center justify-center ${
          isGraphic ? 'aspect-square bg-[#222634]' : 'aspect-video bg-[#090A0F]'
        }`}
      >
        {!thumbFailed && item.thumbnailUrl ? (
          <img
            src={item.thumbnailUrl}
            alt={item.title}
            referrerPolicy="no-referrer"
            onError={() => setThumbFailed(true)}
            className={`w-full h-full ${isGraphic ? 'object-contain p-1.5' : 'object-cover'}`}
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-[#1B1E29] to-[#090A0F] flex items-center justify-center">
            {isGraphic ? (
              <Shapes className="w-5 h-5 text-gray-500" />
            ) : (
              <ImageIcon className="w-5 h-5 text-gray-500" />
            )}
          </div>
        )}

        <button
          type="button"
          disabled={isBusy}
          onClick={(e) => {
            e.stopPropagation();
            if (!isBusy) onAdd(item);
          }}
          title="Import & add to timeline"
          className={`absolute top-1.5 right-1.5 rounded-md p-1 text-white transition-opacity cursor-pointer ${
            isBusy
              ? 'bg-[#7C6EE6] opacity-100'
              : 'bg-[#7C6EE6] opacity-0 group-hover:opacity-100 hover:bg-[#8C7FF0]'
          }`}
        >
          {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );
};

export const StockElementsPanel: React.FC = () => {
  const project = useEditorStore((s) => s.project);
  const mediaAssets = useEditorStore((s) => s.mediaAssets);
  const tracks = useEditorStore((s) => s.tracks);
  const currentTime = useEditorStore((s) => s.currentTime);
  const addImportedMedia = useEditorStore((s) => s.addImportedMedia);
  const addMediaClipToTimeline = useEditorStore((s) => s.addMediaClipToTimeline);
  const pushToast = useEditorStore((s) => s.pushToast);

  const [queryInput, setQueryInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('cinematic');
  const [category, setCategory] = useState<StockCategory>('all');
  const [orientation, setOrientation] = useState<StockOrientation>('all');
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);

  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [errorCode, setErrorCode] = useState<'NONE' | 'NOT_CONFIGURED' | 'FAILED'>('NONE');
  const [errorMsg, setErrorMsg] = useState('');
  const [results, setResults] = useState<StockSearchResponse | null>(null);
  const [importingKey, setImportingKey] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const fetchStock = useCallback(
    async (
      searchQuery: string,
      searchCategory: StockCategory,
      searchOrientation: StockOrientation,
      targetPage: number,
      append: boolean
    ) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setErrorCode('NONE');
      setErrorMsg('');

      try {
        const params = new URLSearchParams({
          q: searchQuery || 'cinematic',
          type: searchCategory,
          orientation: searchOrientation,
          page: String(targetPage),
          per_page: searchCategory === 'all' ? '8' : '14',
        });

        const res = await fetch(`/api/stock/search?${params.toString()}`, {
          signal: controller.signal,
        });
        const data = (await res.json()) as StockSearchResponse & {error?: string; message?: string};

        if (!res.ok) {
          if (data.error === 'PIXABAY_NOT_CONFIGURED') {
            setErrorCode('NOT_CONFIGURED');
            setErrorMsg(data.message || 'Pixabay API key is not configured on the server.');
          } else {
            setErrorCode('FAILED');
            setErrorMsg(data.message || 'Could not load stock media.');
          }
          if (!append) setResults(null);
          return;
        }

        setResults((prev) => {
          if (!append || !prev) return data;
          return {
            ...data,
            videos: searchCategory === 'videos' ? [...prev.videos, ...data.videos] : data.videos,
            graphics: searchCategory === 'graphics' ? [...prev.graphics, ...data.graphics] : data.graphics,
            photos: searchCategory === 'photos' ? [...prev.photos, ...data.photos] : data.photos,
          };
        });
      } catch (err) {
        if ((err as {name?: string})?.name === 'AbortError') return;
        setErrorCode('FAILED');
        setErrorMsg(err instanceof Error ? err.message : 'Network error loading stock media.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    []
  );

  // Trigger fetch when activeQuery, category, or orientation changes
  useEffect(() => {
    setPage(1);
    void fetchStock(activeQuery, category, orientation, 1, false);
  }, [activeQuery, category, orientation, fetchStock]);

  // Debounce typed search input
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const cleaned = queryInput.trim() || 'cinematic';
      if (cleaned !== activeQuery) {
        setActiveQuery(cleaned);
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [queryInput, activeQuery]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  if (!project) return null;

  const handleImportAndAdd = async (item: StockItem) => {
    const itemKey = `${item.kind}-${item.id}`;
    setImportingKey(itemKey);

    try {
      const targetOverlayTrack =
        item.kind === 'graphics'
          ? tracks.find((t) => t.type === 'overlay' && !t.locked)?.id
          : undefined;

      // Check if this stock item was already imported into the current project
      const prefix = `pixabay-${item.kind}-${item.id}`;
      const existingByName = mediaAssets.find((a) => a.name.startsWith(prefix));
      if (existingByName) {
        addMediaClipToTimeline(
          existingByName,
          targetOverlayTrack,
          targetOverlayTrack ? currentTime : undefined
        );
        pushToast({
          type: 'success',
          title: 'Added to timeline',
          description: item.title,
        });
        return;
      }

      const proxyUrl = `/api/stock/download?url=${encodeURIComponent(item.downloadUrl)}`;
      const response = await fetch(proxyUrl);
      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as {message?: string};
        throw new Error(errBody.message || 'Could not download stock media.');
      }

      const blob = await response.blob();
      const isVideo = item.kind === 'video';
      const fallbackMime = isVideo ? 'video/mp4' : 'image/jpeg';
      const mimeType = blob.type && blob.type !== 'application/octet-stream' ? blob.type : fallbackMime;
      const ext = getExtensionFromUrlOrMime(item.downloadUrl, mimeType, isVideo);
      const fileName = `${prefix}.${ext}`;
      const file = new File([blob], fileName, {type: mimeType});

      const importedRes = await importMediaFiles(project.id, [file], mediaAssets);
      if (importedRes.imported.length > 0) {
        const asset = importedRes.imported[0];
        addImportedMedia(importedRes.imported, importedRes.thumbnails);
        addMediaClipToTimeline(
          asset,
          targetOverlayTrack,
          targetOverlayTrack ? currentTime : undefined
        );
        pushToast({
          type: 'success',
          title: 'Stock media added to timeline',
          description: item.title,
        });
      } else if (importedRes.duplicates.length > 0) {
        const fallbackAsset = mediaAssets.find((a) => a.size === file.size);
        if (fallbackAsset) {
          addMediaClipToTimeline(
            fallbackAsset,
            targetOverlayTrack,
            targetOverlayTrack ? currentTime : undefined
          );
          pushToast({type: 'success', title: 'Added to timeline', description: item.title});
        }
      } else if (importedRes.errors.length > 0) {
        throw new Error(importedRes.errors[0].message);
      }
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Stock import failed',
        description: err instanceof Error ? err.message : 'Unable to import selected stock item.',
      });
    } finally {
      setImportingKey(null);
    }
  };

  const handleLoadMore = () => {
    const nextPage = page + 1;
    setPage(nextPage);
    void fetchStock(activeQuery, category, orientation, nextPage, true);
  };

  const videos = results?.videos ?? [];
  const graphics = results?.graphics ?? [];
  const photos = results?.photos ?? [];
  const hasAnyResults = videos.length > 0 || graphics.length > 0 || photos.length > 0;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Header + Search + Category Tabs */}
      <div className="p-4 space-y-3 border-b border-gray-800">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-gray-200">Stock Elements</h2>
          <span className="text-[11px] text-gray-500">Pixabay</span>
        </div>

        {/* Search Bar + Orientation Filter */}
        <div className="relative">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setActiveQuery(queryInput.trim() || 'cinematic');
            }}
            className="flex items-center rounded-md border border-gray-800 bg-[#1B1E29] focus-within:border-[#7C6EE6] transition-colors h-8 px-2.5 gap-2"
          >
            <Search className="w-3.5 h-3.5 text-gray-400 shrink-0" />
            <input
              type="text"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="Search videos, graphics, photos..."
              className="w-full bg-transparent text-xs text-gray-200 placeholder:text-gray-500 focus:outline-none"
            />
            {queryInput && (
              <button
                type="button"
                onClick={() => {
                  setQueryInput('');
                  setActiveQuery('cinematic');
                }}
                title="Clear search"
                className="text-gray-400 hover:text-gray-200 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setFilterMenuOpen((o) => !o)}
              title="Filter orientation"
              className={`p-1 rounded-md transition-colors cursor-pointer shrink-0 ${
                orientation !== 'all' || filterMenuOpen
                  ? 'text-[#A297F2] bg-[#7C6EE6]/20'
                  : 'text-gray-400 hover:text-gray-200'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
          </form>

          {filterMenuOpen && (
            <div className="mt-2 rounded-md border border-gray-800 bg-[#222634] p-2 flex items-center gap-1 shadow-xl">
              {(['all', 'horizontal', 'vertical'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    setOrientation(opt);
                    setFilterMenuOpen(false);
                  }}
                  className={`flex-1 rounded-md py-1 text-[11px] font-medium capitalize transition-colors whitespace-nowrap cursor-pointer ${
                    orientation === opt
                      ? 'bg-[#7C6EE6] text-white'
                      : 'text-gray-300 hover:bg-[#1B1E29]'
                  }`}
                >
                  {opt === 'all' ? 'Any Ratio' : opt}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Category Filter Tabs (No Audio per user request) */}
        <div className="flex items-center gap-1 rounded-md bg-[#090A0F] p-1 border border-gray-800">
          {(
            [
              {id: 'all', label: 'All'},
              {id: 'videos', label: 'Videos'},
              {id: 'graphics', label: 'Graphics'},
              {id: 'photos', label: 'Photos'},
            ] as const
          ).map((tab) => {
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={`flex-1 rounded-md py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#222634] text-white shadow-sm'
                    : 'text-gray-400 hover:text-gray-200'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Quick Topic Shortcuts */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
          {QUICK_TOPICS.map((topic) => {
            const lower = topic.toLowerCase();
            const isSelected = activeQuery.toLowerCase() === lower;
            return (
              <button
                key={topic}
                type="button"
                onClick={() => {
                  setQueryInput(topic);
                  setActiveQuery(lower);
                }}
                className={`rounded-md border px-2 py-0.5 text-[11px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isSelected
                    ? 'border-[#7C6EE6] bg-[#7C6EE6]/20 text-white'
                    : 'border-gray-800 bg-[#1B1E29] text-gray-400 hover:border-gray-700 hover:text-gray-200'
                }`}
              >
                {topic}
              </button>
            );
          })}
        </div>
      </div>

      {/* Results Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {loading && !results ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5">
              {Array.from({length: 6}).map((_, idx) => (
                <div
                  key={idx}
                  className="aspect-video rounded-md border border-gray-800 bg-[#1B1E29] animate-pulse"
                />
              ))}
            </div>
          </div>
        ) : errorCode === 'NOT_CONFIGURED' ? (
          <div className="rounded-md border border-gray-800 bg-[#1B1E29] p-4 space-y-2.5 text-center">
            <p className="text-xs font-semibold text-gray-200">Pixabay API Key Needed</p>
            <p className="text-xs text-gray-400 leading-relaxed">
              Add <span className="font-mono text-gray-200">PIXABAY_API_KEY</span> in project Secrets, then refresh to browse stock videos, graphics, and photos.
            </p>
            <button
              type="button"
              onClick={() => void fetchStock(activeQuery, category, orientation, 1, false)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#7C6EE6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#8C7FF0] transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
          </div>
        ) : errorCode === 'FAILED' ? (
          <div className="rounded-md border border-rose-500/30 bg-[#1B1E29] p-4 space-y-2.5 text-center">
            <p className="text-xs font-semibold text-rose-300">Could not load stock media</p>
            <p className="text-xs text-gray-400">{errorMsg}</p>
            <button
              type="button"
              onClick={() => void fetchStock(activeQuery, category, orientation, 1, false)}
              className="inline-flex items-center gap-1.5 rounded-md border border-gray-700 bg-[#222634] px-3 py-1.5 text-xs font-medium text-gray-200 hover:border-[#7C6EE6] transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Try Again
            </button>
          </div>
        ) : !hasAnyResults ? (
          <div className="rounded-md border border-gray-800 bg-[#1B1E29] p-5 text-center space-y-1.5">
            <p className="text-xs font-semibold text-gray-200">No results for "{activeQuery}"</p>
            <p className="text-xs text-gray-400">Try a broader keyword or switch categories.</p>
          </div>
        ) : category === 'all' ? (
          <div className="space-y-5">
            {videos.length > 0 && (
              <HorizontalShelf
                title="Videos"
                count={results?.totalVideos ?? videos.length}
                onSeeAll={() => setCategory('videos')}
              >
                {videos.map((v) => (
                  <StockVideoCard
                    key={v.id}
                    item={v}
                    compact
                    importingKey={importingKey}
                    onAdd={handleImportAndAdd}
                  />
                ))}
              </HorizontalShelf>
            )}

            {graphics.length > 0 && (
              <HorizontalShelf
                title="Graphics"
                count={results?.totalGraphics ?? graphics.length}
                onSeeAll={() => setCategory('graphics')}
              >
                {graphics.map((g) => (
                  <StockImageCard
                    key={g.id}
                    item={g}
                    compact
                    importingKey={importingKey}
                    onAdd={handleImportAndAdd}
                  />
                ))}
              </HorizontalShelf>
            )}

            {photos.length > 0 && (
              <HorizontalShelf
                title="Photos"
                count={results?.totalPhotos ?? photos.length}
                onSeeAll={() => setCategory('photos')}
              >
                {photos.map((p) => (
                  <StockImageCard
                    key={p.id}
                    item={p}
                    compact
                    importingKey={importingKey}
                    onAdd={handleImportAndAdd}
                  />
                ))}
              </HorizontalShelf>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-gray-400">
              <span className="capitalize font-medium text-gray-200">{category}</span>
              <span className="font-mono-tabular">
                {(category === 'videos'
                  ? results?.totalVideos
                  : category === 'graphics'
                    ? results?.totalGraphics
                    : results?.totalPhotos)?.toLocaleString() ?? 0}{' '}
                results
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {category === 'videos' &&
                videos.map((v) => (
                  <StockVideoCard
                    key={v.id}
                    item={v}
                    importingKey={importingKey}
                    onAdd={handleImportAndAdd}
                  />
                ))}
              {category === 'graphics' &&
                graphics.map((g) => (
                  <StockImageCard
                    key={g.id}
                    item={g}
                    importingKey={importingKey}
                    onAdd={handleImportAndAdd}
                  />
                ))}
              {category === 'photos' &&
                photos.map((p) => (
                  <StockImageCard
                    key={p.id}
                    item={p}
                    importingKey={importingKey}
                    onAdd={handleImportAndAdd}
                  />
                ))}
            </div>

            <button
              type="button"
              disabled={loadingMore}
              onClick={handleLoadMore}
              className="w-full rounded-md border border-gray-800 bg-[#1B1E29] py-2 text-xs font-medium text-gray-200 hover:border-[#7C6EE6] disabled:opacity-50 transition-colors cursor-pointer flex items-center justify-center gap-1.5"
            >
              {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{loadingMore ? 'Loading more...' : 'Load more'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
