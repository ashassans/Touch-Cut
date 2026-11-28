import {
  Download,
  FileAudio,
  FileText,
  Film,
  Grid,
  Image as ImageIcon,
  Info,
  Layers,
  List,
  Mic,
  Plus,
  Search,
  Square,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';
import {previewAudioBlob, VoiceOverRecorder} from '../../engine/audioEngine';
import {
  generateBuiltInSoundAsset,
  importMediaFiles,
  type BuiltInSoundKind,
} from '../../engine/mediaProcessor';
import {useEditorStore} from '../../store/editorStore';
import type {MediaAsset, MediaType} from '../../types/editor';
import {
  EFFECT_PRESETS,
  FILTER_PRESETS,
  STICKER_ITEMS,
  TEXT_PRESETS,
  TRANSITION_LIBRARY,
} from '../../utils/presets';
import {buildSrtContent, parseSrtContent} from '../../utils/srt';
import {formatBytes, formatDuration} from '../../utils/timecode';
import {StockElementsPanel} from './StockElementsPanel';

export const AssetDrawer: React.FC = () => {
  const section = useEditorStore((s) => s.activeSidebarSection);
  const project = useEditorStore((s) => s.project);
  const mediaAssets = useEditorStore((s) => s.mediaAssets);
  const thumbnails = useEditorStore((s) => s.thumbnails);
  const clips = useEditorStore((s) => s.clips);
  const selectedClipIds = useEditorStore((s) => s.selectedClipIds);

  const addImportedMedia = useEditorStore((s) => s.addImportedMedia);
  const addMediaClipToTimeline = useEditorStore((s) => s.addMediaClipToTimeline);
  const addTextClipToTimeline = useEditorStore((s) => s.addTextClipToTimeline);
  const addStickerClipToTimeline = useEditorStore((s) => s.addStickerClipToTimeline);
  const addAdjustmentLayerToTimeline = useEditorStore((s) => s.addAdjustmentLayerToTimeline);
  const importSrtSubtitles = useEditorStore((s) => s.importSrtSubtitles);
  const applyTemplateLayout = useEditorStore((s) => s.applyTemplateLayout);
  const applyTransitionToSelected = useEditorStore((s) => s.applyTransitionToSelected);
  const updateClip = useEditorStore((s) => s.updateClip);
  const deleteUnusedMedia = useEditorStore((s) => s.deleteUnusedMedia);
  const deleteMediaAsset = useEditorStore((s) => s.deleteMediaAsset);
  const pushToast = useEditorStore((s) => s.pushToast);

  const [search, setSearch] = useState('');
  const [mediaFilter, setMediaFilter] = useState<'all' | MediaType>('all');
  const [sortBy, setSortBy] = useState<'date' | 'name' | 'type'>('date');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [importing, setImporting] = useState(false);
  const [infoAsset, setInfoAsset] = useState<MediaAsset | null>(null);
  const [hoverScrub, setHoverScrub] = useState<{assetId: string; ratio: number} | null>(null);
  const [transitionTarget, setTransitionTarget] = useState<'in' | 'out' | 'both'>('in');
  const [transitionDur, setTransitionDur] = useState(0.6);

  // Voice-over recording state
  const [recordingVO, setRecordingVO] = useState(false);
  const [voSeconds, setVoSeconds] = useState(0);
  const [voLevel, setVoLevel] = useState(0);
  const voRecorderRef = useRef<VoiceOverRecorder | null>(null);
  const voTimerRef = useRef<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const srtInputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      previewAudioRef.current?.pause();
      if (voTimerRef.current) window.clearInterval(voTimerRef.current);
      voRecorderRef.current?.cleanup();
    };
  }, []);

  if (!project) return null;

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setImporting(true);
    try {
      const res = await importMediaFiles(project.id, files, mediaAssets);
      if (res.imported.length > 0) {
        addImportedMedia(res.imported, res.thumbnails);
        pushToast({
          type: 'success',
          title: `Imported ${res.imported.length} file${res.imported.length > 1 ? 's' : ''}`,
        });
      }
      if (res.duplicates.length > 0) {
        pushToast({
          type: 'warning',
          title: `Skipped ${res.duplicates.length} duplicate file${res.duplicates.length > 1 ? 's' : ''}`,
          description: res.duplicates.join(', '),
        });
      }
      for (const err of res.errors) {
        pushToast({
          type: 'error',
          title: `Could not import ${err.fileName}`,
          description: err.message,
        });
      }
    } finally {
      setImporting(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(false);
    if (e.dataTransfer.files?.length) {
      void handleFiles(e.dataTransfer.files);
    }
  };

  const handleToggleVoiceOver = async () => {
    if (!recordingVO) {
      try {
        const rec = new VoiceOverRecorder();
        await rec.start();
        voRecorderRef.current = rec;
        setRecordingVO(true);
        setVoSeconds(0);
        voTimerRef.current = window.setInterval(() => {
          setVoSeconds((s) => s + 0.1);
          setVoLevel(rec.getLevel());
        }, 100);
      } catch (err) {
        pushToast({
          type: 'error',
          title: 'Microphone access failed',
          description: err instanceof Error ? err.message : 'Allow microphone permissions to record voice-over.',
        });
      }
    } else {
      if (voTimerRef.current) {
        window.clearInterval(voTimerRef.current);
        voTimerRef.current = null;
      }
      setRecordingVO(false);
      setVoLevel(0);
      try {
        const file = await voRecorderRef.current!.stop();
        const res = await importMediaFiles(project.id, [file], mediaAssets);
        if (res.imported.length > 0) {
          addImportedMedia(res.imported, res.thumbnails);
          addMediaClipToTimeline(res.imported[0]);
          pushToast({type: 'success', title: 'Voice-over saved & added to timeline'});
        }
      } catch (err) {
        pushToast({
          type: 'error',
          title: 'Voice-over save failed',
          description: err instanceof Error ? err.message : 'Recording could not be decoded.',
        });
      }
    }
  };

  const handleSynthSound = async (kind: BuiltInSoundKind) => {
    const asset = await generateBuiltInSoundAsset(project.id, kind);
    addImportedMedia([asset], []);
    addMediaClipToTimeline(asset);
    pushToast({type: 'success', title: `Added ${asset.name} to timeline`});
  };

  const selectedClip = clips.find((c) => selectedClipIds.includes(c.id));

  const filteredMedia = mediaAssets
    .filter((a) => (mediaFilter === 'all' ? true : a.type === mediaFilter))
    .filter((a) => a.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'type') return a.type.localeCompare(b.type);
      return b.createdAt - a.createdAt;
    });

  const renderMediaSection = () => (
    <div
      className={`flex-1 flex flex-col min-h-0 ${isDraggingOver ? 'ring-2 ring-inset ring-[#7C6EE6] bg-[#7C6EE6]/5' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingOver(true);
      }}
      onDragLeave={() => setIsDraggingOver(false)}
      onDrop={handleDrop}
    >
      {/* Top Search & Upload */}
      <div className="p-4 space-y-3 border-b border-gray-800">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-gray-200">Project Media</h2>
          <button
            type="button"
            onClick={async () => {
              const removed = await deleteUnusedMedia();
              pushToast({
                type: 'info',
                title: removed > 0 ? `Removed ${removed} unused asset${removed > 1 ? 's' : ''}` : 'No unused media found',
              });
            }}
            title="Delete imported media not placed on timeline"
            className="text-xs text-gray-400 hover:text-rose-400 transition-colors cursor-pointer"
          >
            Clean Unused
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search media..."
              className="w-full h-8 rounded-md border border-gray-800 bg-[#1B1E29] pl-8 pr-2.5 text-xs text-gray-200 placeholder:text-gray-500 focus:border-[#7C6EE6] focus:outline-none transition-colors"
            />
          </div>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".mp4,.webm,.mov,.m4v,.jpg,.jpeg,.png,.webp,.mp3,.wav,.aac,.m4a,.ogg,video/*,image/*,audio/*"
            onChange={(e) => {
              if (e.target.files) void handleFiles(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />
          <button
            type="button"
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
            className="h-8 flex items-center gap-1.5 rounded-md bg-[#7C6EE6] border border-white/10 px-3 text-xs font-semibold text-white hover:bg-[#8C7FF0] disabled:opacity-50 transition-colors shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{importing ? 'Importing...' : 'Upload'}</span>
          </button>
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 text-xs">
            {(['all', 'video', 'audio', 'image'] as const).map((tab) => {
              const label = tab === 'all' ? 'All' : tab === 'image' ? 'Images' : tab[0].toUpperCase() + tab.slice(1);
              const activeTab = mediaFilter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setMediaFilter(tab)}
                  className={`pb-1 border-b-2 transition-colors cursor-pointer ${
                    activeTab
                      ? 'border-[#7C6EE6] text-gray-200 font-medium'
                      : 'border-transparent text-gray-400 hover:text-gray-200'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'date' | 'name' | 'type')}
            className="rounded-md bg-[#1B1E29] border border-gray-800 px-2 py-0.5 text-xs text-gray-300 focus:border-[#7C6EE6] focus:outline-none cursor-pointer"
            title="Sort media"
          >
            <option value="date" className="bg-[#1B1E29]">Date</option>
            <option value="name" className="bg-[#1B1E29]">Name</option>
            <option value="type" className="bg-[#1B1E29]">Type</option>
          </select>
        </div>
      </div>

      {/* Media Grid / List */}
      <div className="flex-1 overflow-y-auto p-4">
        {filteredMedia.length === 0 ? (
          <div
            onClick={() => fileInputRef.current?.click()}
            className="h-full min-h-[140px] rounded-md border border-dashed border-gray-700 bg-[#1B1E29]/60 p-4 flex flex-col items-center justify-center text-center cursor-pointer hover:border-[#7C6EE6] transition-colors"
          >
            <Upload className="w-6 h-6 text-[#8C7FF0] mb-2" />
            <p className="text-xs font-semibold text-gray-200">
              {mediaAssets.length === 0 ? 'Import Media' : 'No matching media'}
            </p>
            <p className="mt-1 text-xs text-gray-400">
              Drop video, photo, or audio
            </p>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-2 gap-2.5">
            {filteredMedia.map((asset) => {
              const thumbRecord = thumbnails[asset.id];
              const filmstrip = thumbRecord?.filmstripDataUrls ?? [];
              const isScrubbing = hoverScrub?.assetId === asset.id && asset.type === 'video' && filmstrip.length > 1;
              const scrubIdx = isScrubbing
                ? Math.min(filmstrip.length - 1, Math.max(0, Math.floor(hoverScrub.ratio * filmstrip.length)))
                : 0;
              const thumb = isScrubbing ? filmstrip[scrubIdx] : thumbRecord?.coverDataUrl;
              return (
                <div
                  key={asset.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/touchcut-media', asset.id);
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  onDoubleClick={() => addMediaClipToTimeline(asset)}
                  className="group relative rounded-md border border-gray-800 bg-[#1B1E29] hover:border-[#7C6EE6] transition-colors overflow-hidden cursor-grab active:cursor-grabbing"
                >
                  <div
                    onMouseMove={(e) => {
                      if (asset.type !== 'video' || filmstrip.length <= 1) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const ratio = Math.max(0, Math.min(0.999, (e.clientX - rect.left) / Math.max(1, rect.width)));
                      setHoverScrub({assetId: asset.id, ratio});
                    }}
                    onMouseLeave={() => {
                      if (hoverScrub?.assetId === asset.id) setHoverScrub(null);
                    }}
                    className="relative aspect-video bg-[#090A0F] flex items-center justify-center overflow-hidden"
                  >
                    {asset.type === 'audio' ? (
                      <div className="w-full h-full bg-gradient-to-br from-[#282246] to-[#1A1730] flex items-center justify-center">
                        <FileAudio className="w-6 h-6 text-[#A297F2]" />
                      </div>
                    ) : thumb ? (
                      <img src={thumb} alt={asset.name} draggable={false} className="w-full h-full object-cover" />
                    ) : (
                      <Film className="w-6 h-6 text-gray-500" />
                    )}

                    {isScrubbing && (
                      <div className="pointer-events-none absolute left-0 right-0 bottom-0 h-0.5 bg-black/50">
                        <div
                          className="h-full bg-[#8C7FF0]"
                          style={{width: `${Math.round(hoverScrub.ratio * 100)}%`}}
                        />
                      </div>
                    )}

                    {/* Duration badge */}
                    <span className="absolute bottom-1 right-1 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-mono-tabular text-gray-200">
                      {asset.type === 'image' ? 'IMG' : formatDuration(asset.duration)}
                    </span>

                    {/* Hover actions */}
                    <div className="absolute top-1 right-1 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setInfoAsset(asset);
                        }}
                        title="Media info"
                        className="rounded-md bg-black/75 p-1 text-white hover:bg-[#7C6EE6] cursor-pointer"
                      >
                        <Info className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          addMediaClipToTimeline(asset);
                        }}
                        title="Add to timeline"
                        className="rounded-md bg-[#7C6EE6] p-1 text-white hover:bg-[#8C7FF0] cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <div className="px-2.5 py-1.5 flex items-center justify-between gap-1">
                    <span className="text-xs text-gray-200 truncate" title={asset.name}>
                      {asset.name}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-1.5">
            {filteredMedia.map((asset) => (
              <div
                key={asset.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('application/touchcut-media', asset.id);
                }}
                onDoubleClick={() => addMediaClipToTimeline(asset)}
                className="flex items-center justify-between gap-2 rounded-md border border-gray-800 bg-[#1B1E29] px-2.5 py-2 hover:border-[#7C6EE6] transition-colors cursor-grab"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {asset.type === 'video' ? (
                    <Film className="w-3.5 h-3.5 text-[#8C7FF0] shrink-0" />
                  ) : asset.type === 'audio' ? (
                    <FileAudio className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <ImageIcon className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  )}
                  <span className="text-xs text-gray-200 truncate">{asset.name}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-xs text-gray-400 font-mono-tabular">
                    {formatDuration(asset.duration)}
                  </span>
                  <button
                    type="button"
                    onClick={() => addMediaClipToTimeline(asset)}
                    className="rounded-md bg-[#7C6EE6] p-1 text-white hover:bg-[#8C7FF0] cursor-pointer"
                    title="Add to timeline"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Footer */}
      <div className="h-9 shrink-0 border-t border-gray-800 px-4 flex items-center justify-between text-xs text-gray-400">
        <span className="font-mono-tabular">{filteredMedia.length} items</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`p-1 rounded-md transition-colors ${viewMode === 'grid' ? 'text-white bg-[#232736]' : 'hover:text-gray-200'} cursor-pointer`}
            title="Grid view"
          >
            <Grid className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`p-1 rounded-md transition-colors ${viewMode === 'list' ? 'text-white bg-[#232736]' : 'hover:text-gray-200'} cursor-pointer`}
            title="List view"
          >
            <List className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Asset Info Modal */}
      {infoAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-md border border-gray-700 bg-[#222634] p-5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-gray-200">Media Information</h3>
              <button
                type="button"
                onClick={() => setInfoAsset(null)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-gray-400">File Name</span>
                <span className="text-gray-200 truncate max-w-[200px]">{infoAsset.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Type</span>
                <span className="text-gray-200 uppercase">{infoAsset.type}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Size</span>
                <span className="text-gray-200 font-mono-tabular">{formatBytes(infoAsset.size)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Duration</span>
                <span className="text-gray-200 font-mono-tabular">{formatDuration(infoAsset.duration)}</span>
              </div>
              {infoAsset.width && infoAsset.height && (
                <div className="flex justify-between">
                  <span className="text-gray-400">Resolution</span>
                  <span className="text-gray-200 font-mono-tabular">
                    {infoAsset.width}×{infoAsset.height}
                  </span>
                </div>
              )}
            </div>
            <div className="pt-2 flex justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  void deleteMediaAsset(infoAsset.id);
                  setInfoAsset(null);
                }}
                className="flex items-center gap-1.5 rounded-md border border-rose-500/40 px-3 py-1.5 text-xs text-rose-400 hover:bg-rose-500/10 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Asset
              </button>
              <button
                type="button"
                onClick={() => {
                  addMediaClipToTimeline(infoAsset);
                  setInfoAsset(null);
                }}
                className="rounded-md bg-[#7C6EE6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#8C7FF0] cursor-pointer"
              >
                Add to Timeline
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  const renderAudioSection = () => {
    const audioAssets = mediaAssets.filter((m) => m.type === 'audio');
    return (
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <div>
          <h2 className="font-display text-sm font-semibold text-gray-200">Audio & Voice-Over</h2>
          <p className="mt-1 text-xs text-gray-400">
            Record microphone voice-overs, import music, or generate sound effects.
          </p>
        </div>

        {/* Voice-Over Recorder */}
        <div className="rounded-md border border-gray-800 bg-[#1B1E29] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-200">Microphone Voice-Over</span>
            {recordingVO && (
              <span className="text-xs font-mono-tabular text-rose-400">
                {voSeconds.toFixed(1)}s
              </span>
            )}
          </div>
          {recordingVO && (
            <div className="h-2 w-full rounded-full bg-[#090A0F] overflow-hidden">
              <div
                className="h-full bg-rose-500 transition-all duration-75"
                style={{width: `${Math.round(voLevel * 100)}%`}}
              />
            </div>
          )}
          <button
            type="button"
            onClick={() => void handleToggleVoiceOver()}
            className={`w-full flex items-center justify-center gap-2 rounded-md py-2 text-xs font-semibold transition-colors cursor-pointer ${
              recordingVO
                ? 'bg-rose-600 text-white hover:bg-rose-500'
                : 'bg-[#7C6EE6] text-white hover:bg-[#8C7FF0]'
            }`}
          >
            {recordingVO ? <Square className="w-3.5 h-3.5 fill-current" /> : <Mic className="w-3.5 h-3.5" />}
            {recordingVO ? 'Stop & Add to Timeline' : 'Record Voice-Over'}
          </button>
        </div>

        {/* Built-in Synthesized SFX / Pads */}
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-gray-300">Built-In Studio Audio</h3>
          <div className="space-y-1.5">
            {(
              [
                {kind: 'ambient-pad', label: 'Warm Horizon Pad', dur: '00:08'},
                {kind: 'transition-whoosh', label: 'Cinematic Whoosh', dur: '00:02'},
                {kind: 'ui-chime', label: 'Studio Bell Chime', dur: '00:01'},
                {kind: 'bass-pulse', label: 'Sub Rhythm Pulse', dur: '00:04'},
              ] as const
            ).map((item) => (
              <div
                key={item.kind}
                className="flex items-center justify-between rounded-md border border-gray-800 bg-[#1B1E29] px-3 py-2 hover:border-[#7C6EE6] transition-colors"
              >
                <div>
                  <div className="text-xs font-medium text-gray-200">{item.label}</div>
                  <div className="text-[11px] text-gray-400 font-mono-tabular">WAV · {item.dur}</div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSynthSound(item.kind)}
                  className="rounded-md bg-[#7C6EE6]/20 px-2.5 py-1 text-xs font-medium text-[#A297F2] hover:bg-[#7C6EE6] hover:text-white transition-colors cursor-pointer"
                >
                  + Add
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Project Audio Files */}
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-gray-300">Imported Audio ({audioAssets.length})</h3>
          {audioAssets.length === 0 ? (
            <p className="text-xs text-gray-400">No imported audio files yet. Upload MP3, WAV, or AAC in Media.</p>
          ) : (
            <div className="space-y-1.5">
              {audioAssets.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-gray-800 bg-[#1B1E29] px-2.5 py-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs text-gray-200 truncate">{a.name}</div>
                    <div className="text-[11px] text-gray-400 font-mono-tabular">{formatDuration(a.duration)}</div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        previewAudioRef.current?.pause();
                        previewAudioRef.current = previewAudioBlob(a);
                      }}
                      title="Preview audio"
                      className="p-1.5 rounded-md bg-[#232736] text-gray-300 hover:text-white cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => addMediaClipToTimeline(a)}
                      title="Add to timeline"
                      className="p-1.5 rounded-md bg-[#7C6EE6] text-white hover:bg-[#8C7FF0] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  const handleSrtUpload = async (file: File) => {
    const text = await file.text();
    const cues = parseSrtContent(text);
    if (cues.length === 0) {
      pushToast({type: 'warning', title: 'No valid subtitle cues found in SRT file'});
      return;
    }
    importSrtSubtitles(cues);
  };

  const handleSrtDownload = () => {
    const srt = buildSrtContent(clips);
    if (!srt) {
      pushToast({type: 'info', title: 'Add text clips to the timeline before exporting SRT'});
      return;
    }
    const blob = new Blob([srt], {type: 'text/plain;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.replace(/[^a-z0-9_-]+/gi, '_') || 'subtitles'}.srt`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const renderTextSection = () => (
    <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
      <div>
        <h2 className="font-display text-sm font-semibold text-gray-200">Text & Subtitles</h2>
        <p className="mt-1 text-xs text-gray-400">
          Add editable titles or import/export timed .SRT subtitles (supports Bengali & English).
        </p>
      </div>

      <input
        ref={srtInputRef}
        type="file"
        accept=".srt,text/plain"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleSrtUpload(f);
          e.target.value = '';
        }}
        className="hidden"
      />

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => srtInputRef.current?.click()}
          className="flex items-center justify-center gap-1.5 rounded-md border border-gray-800 bg-[#1B1E29] py-2 text-xs font-medium text-gray-200 hover:border-[#7C6EE6] cursor-pointer"
        >
          <FileText className="w-3.5 h-3.5 text-[#8C7FF0]" />
          Import .SRT
        </button>
        <button
          type="button"
          onClick={handleSrtDownload}
          className="flex items-center justify-center gap-1.5 rounded-md border border-gray-800 bg-[#1B1E29] py-2 text-xs font-medium text-gray-200 hover:border-[#7C6EE6] cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-emerald-400" />
          Export .SRT
        </button>
      </div>

      <div className="space-y-2">
        {TEXT_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => addTextClipToTimeline(preset.data, preset.name, preset.defaultY)}
            className="w-full rounded-md border border-gray-800 bg-[#1B1E29] p-3 text-left hover:border-[#7C6EE6] transition-colors cursor-pointer"
          >
            <div className="h-14 rounded-md bg-[#090A0F] flex items-center justify-center px-3 overflow-hidden">
              <span
                style={{
                  fontFamily: preset.data.fontFamily,
                  fontWeight: preset.data.fontWeight,
                  color: preset.data.color,
                }}
                className="text-sm truncate"
              >
                {preset.previewText}
              </span>
            </div>
            <div className="mt-2 flex items-center justify-between">
              <span className="text-xs font-medium text-gray-200">{preset.name}</span>
              <span className="text-xs text-[#9E93ED]">+ Add</span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );

  const renderStickerPreviewSvg = (shape: (typeof STICKER_ITEMS)[number]['shape'], primary: string, secondary: string) => {
    switch (shape) {
      case 'arrow-right':
        return (
          <svg viewBox="0 0 48 32" className="w-10 h-7">
            <path d="M6 12 H28 V5 L43 16 L28 27 V20 H6 Z" fill={primary} />
          </svg>
        );
      case 'callout-box':
        return (
          <svg viewBox="0 0 48 32" className="w-11 h-7">
            <rect x="4" y="7" width="40" height="18" rx="4" fill={primary} />
            <text x="24" y="18.5" textAnchor="middle" fill={secondary} fontSize="7" fontWeight="700">KEY</text>
          </svg>
        );
      case 'circle-badge':
        return (
          <svg viewBox="0 0 36 36" className="w-8 h-8">
            <circle cx="18" cy="18" r="12" fill="none" stroke={primary} strokeWidth="3.5" />
          </svg>
        );
      case 'progress-bar':
        return (
          <svg viewBox="0 0 48 20" className="w-11 h-5">
            <rect x="3" y="7" width="42" height="6" rx="3" fill={secondary} />
            <rect x="3" y="7" width="26" height="6" rx="3" fill={primary} />
          </svg>
        );
      case 'starburst':
        return (
          <svg viewBox="0 0 36 36" className="w-8 h-8">
            <polygon
              points="18,3 21,12 31,9 24,16 33,22 23,23 25,33 18,26 11,33 13,23 3,22 12,16 5,9 15,12"
              fill={primary}
            />
          </svg>
        );
      case 'play-ring':
        return (
          <svg viewBox="0 0 36 36" className="w-8 h-8">
            <circle cx="18" cy="18" r="13" fill={primary} />
            <polygon points="15,12 25,18 15,24" fill={secondary} />
          </svg>
        );
      case 'frame-corner':
        return (
          <svg viewBox="0 0 44 32" className="w-10 h-7">
            <path d="M5 12 V5 H12 M32 5 H39 V12 M5 20 V27 H12 M32 27 H39 V20" fill="none" stroke={primary} strokeWidth="2.8" strokeLinecap="round" />
          </svg>
        );
      case 'divider-line':
        return (
          <svg viewBox="0 0 48 20" className="w-11 h-5">
            <line x1="4" y1="10" x2="44" y2="10" stroke={primary} strokeWidth="3.5" strokeLinecap="round" />
          </svg>
        );
    }
  };

  const renderStickersSection = () => (
    <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
      <div>
        <h2 className="font-display text-sm font-semibold text-gray-200">Stickers & Graphics</h2>
        <p className="mt-1 text-xs text-gray-400">Click any sticker to place it on your video.</p>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        {STICKER_ITEMS.map((st) => (
          <button
            key={st.shape}
            type="button"
            onClick={() =>
              addStickerClipToTimeline(st.shape, st.name, st.primaryColor, st.secondaryColor, st.defaultLabel)
            }
            className="rounded-md border border-gray-800 bg-[#1B1E29] p-3 text-left hover:border-[#7C6EE6] transition-colors cursor-pointer flex flex-col justify-between gap-2"
          >
            <div className="h-10 rounded-md bg-[#090A0F] flex items-center justify-center">
              {renderStickerPreviewSvg(st.shape, st.primaryColor, st.secondaryColor)}
            </div>
            <span className="text-xs font-medium text-gray-200">{st.name}</span>
          </button>
        ))}
      </div>
    </div>
  );

  const renderTransitionsSection = () => (
    <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
      <div>
        <h2 className="font-display text-sm font-semibold text-gray-200">Transitions</h2>
        <p className="mt-1 text-xs text-gray-400">
          Select a timeline clip and choose where to apply the transition.
        </p>
      </div>

      <div className="rounded-md border border-gray-800 bg-[#1B1E29] p-3 space-y-2.5">
        <div className="flex items-center gap-1">
          {(['in', 'out', 'both'] as const).map((pos) => (
            <button
              key={pos}
              type="button"
              onClick={() => setTransitionTarget(pos)}
              className={`flex-1 rounded-md py-1 text-xs font-medium capitalize cursor-pointer ${
                transitionTarget === pos ? 'bg-[#7C6EE6] text-white' : 'text-gray-400 hover:bg-[#232736] hover:text-gray-200'
              }`}
            >
              {pos === 'in' ? 'Clip In' : pos === 'out' ? 'Clip Out' : 'Both'}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between text-xs text-gray-400">
          <span>Duration</span>
          <span className="font-mono-tabular text-gray-200">{transitionDur.toFixed(1)}s</span>
        </div>
        <input
          type="range"
          min={0.2}
          max={2.5}
          step={0.1}
          value={transitionDur}
          onChange={(e) => setTransitionDur(Number(e.target.value))}
          className="tc-slider w-full"
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        {TRANSITION_LIBRARY.map((tr) => (
          <button
            key={tr.id}
            type="button"
            onClick={() => applyTransitionToSelected(tr.id, transitionTarget, transitionDur)}
            className="rounded-md border border-gray-800 bg-[#1B1E29] p-2.5 text-left hover:border-[#7C6EE6] transition-colors cursor-pointer"
          >
            <div className="text-xs font-medium text-gray-200">{tr.name}</div>
            <div className="mt-0.5 text-[11px] text-gray-400">{tr.category}</div>
          </button>
        ))}
      </div>
    </div>
  );

  const renderEffectsSection = () => (
    <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
      <div>
        <h2 className="font-display text-sm font-semibold text-gray-200">Visual Effects</h2>
        <p className="mt-1 text-xs text-gray-400">
          {selectedClip ? `Applies to "${selectedClip.name}"` : 'Select a visual clip or add an Adjustment Layer.'}
        </p>
      </div>

      <button
        type="button"
        onClick={addAdjustmentLayerToTimeline}
        className="w-full flex items-center justify-center gap-2 rounded-md border border-[#22B8CF]/40 bg-[#133845]/60 py-2 text-xs font-semibold text-cyan-200 hover:bg-[#133845] transition-colors cursor-pointer"
      >
        <Layers className="w-3.5 h-3.5 text-cyan-300" />
        + Add Adjustment Layer
      </button>

      <div className="space-y-2">
        {EFFECT_PRESETS.map((fx) => {
          const activeFx = selectedClip?.color.effectPreset === fx.id;
          return (
            <button
              key={fx.id}
              type="button"
              onClick={() => {
                if (!selectedClip) {
                  pushToast({type: 'info', title: 'Select a clip on the timeline first'});
                  return;
                }
                updateClip(
                  selectedClip.id,
                  (c) => ({...c, color: {...c.color, effectPreset: fx.id}}),
                  true,
                  `Effect: ${fx.name}`
                );
              }}
              className={`w-full rounded-md border p-3 text-left transition-colors cursor-pointer ${
                activeFx ? 'border-[#7C6EE6] bg-[#7C6EE6]/15' : 'border-gray-800 bg-[#1B1E29] hover:border-gray-700'
              }`}
            >
              <div className="text-xs font-semibold text-gray-200">{fx.name}</div>
              <div className="mt-0.5 text-xs text-gray-400">{fx.description}</div>
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderFiltersSection = () => (
    <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
      <div>
        <h2 className="font-display text-sm font-semibold text-gray-200">Color Filter Presets</h2>
        <p className="mt-1 text-xs text-gray-400">
          {selectedClip ? `Applies to "${selectedClip.name}"` : 'Select a visual clip or add an Adjustment Layer.'}
        </p>
      </div>

      <button
        type="button"
        onClick={addAdjustmentLayerToTimeline}
        className="w-full flex items-center justify-center gap-2 rounded-md border border-[#22B8CF]/40 bg-[#133845]/60 py-2 text-xs font-semibold text-cyan-200 hover:bg-[#133845] transition-colors cursor-pointer"
      >
        <Layers className="w-3.5 h-3.5 text-cyan-300" />
        + Add Adjustment Layer
      </button>

      <div className="grid grid-cols-2 gap-2">
        {FILTER_PRESETS.map((flt) => {
          const activeFlt = selectedClip?.color.filterPreset === flt.id;
          return (
            <button
              key={flt.id}
              type="button"
              onClick={() => {
                if (!selectedClip) {
                  pushToast({type: 'info', title: 'Select a clip on the timeline first'});
                  return;
                }
                updateClip(
                  selectedClip.id,
                  (c) => ({...c, color: {...c.color, filterPreset: flt.id}}),
                  true,
                  `Filter: ${flt.name}`
                );
              }}
              className={`rounded-md border p-2 text-left transition-colors cursor-pointer ${
                activeFlt ? 'border-[#7C6EE6] bg-[#7C6EE6]/15' : 'border-gray-800 bg-[#1B1E29] hover:border-gray-700'
              }`}
            >
              <div className="h-12 rounded-md mb-1.5" style={{background: flt.swatch}} />
              <div className="text-xs font-medium text-gray-200">{flt.name}</div>
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderTemplatesSection = () => (
    <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
      <div>
        <h2 className="font-display text-sm font-semibold text-gray-200">Sequence Templates</h2>
        <p className="mt-1 text-xs text-gray-400">
          Insert clean title structures ready to pair with your imported footage.
        </p>
      </div>
      <div className="space-y-2">
        {[
          {id: 'cinema-opener', title: 'Cinema Chapter Opener', desc: 'Centered bold headline with subtle backdrop & fade'},
          {id: 'reel-hook', title: 'Vertical Reel Hook', desc: 'High-impact opening hook banner at 00:00'},
          {id: 'lower-third-pack', title: 'Broadcast Lower Third', desc: 'Clean speaker badge positioned smoothly at bottom'},
        ].map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            onClick={() => applyTemplateLayout(tpl.id)}
            className="w-full rounded-md border border-gray-800 bg-[#1B1E29] p-3 text-left hover:border-[#7C6EE6] transition-colors cursor-pointer"
          >
            <div className="text-xs font-semibold text-gray-200">{tpl.title}</div>
            <div className="mt-0.5 text-xs text-gray-400">{tpl.desc}</div>
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <aside className="w-[272px] xl:w-[296px] shrink-0 border-r border-gray-800 bg-[#13151C] flex flex-col min-h-0 select-none">
      {section === 'media' && renderMediaSection()}
      {section === 'stock' && <StockElementsPanel />}
      {section === 'audio' && renderAudioSection()}
      {section === 'text' && renderTextSection()}
      {section === 'stickers' && renderStickersSection()}
      {section === 'transitions' && renderTransitionsSection()}
      {section === 'effects' && renderEffectsSection()}
      {section === 'filters' && renderFiltersSection()}
      {section === 'templates' && renderTemplatesSection()}
    </aside>
  );
};
