import React, { useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Copy,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Link2,
  Link2Off,
  Lock,
  Magnet,
  Maximize2,
  Mic,
  Minimize2,
  Plus,
  Redo2,
  Scissors,
  Sparkles,
  Square,
  Trash2,
  Undo2,
  Unlock,
  Volume2,
  VolumeX,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  MediaAsset,
  ProjectDocument,
  TimelineClip,
  TimelineMarker,
  TimelineTrack,
  TrackType,
} from '../types/editor';
import { getAllClipKeyframeTimes } from '../utils/keyframes';
import { formatTimecode, generateRulerTicks } from '../utils/timecode';
import { canClipMoveToTrack } from '../utils/timeline';

interface TimelinePanelProps {
  project: ProjectDocument;
  playheadTime: number;
  totalDuration: number;
  canUndo: boolean;
  canRedo: boolean;
  pixelsPerSecond: number;
  snapEnabled: boolean;
  rippleMode: boolean;
  selectedClipIds: string[];
  mediaMap: Map<string, MediaAsset>;
  onUndo: () => void;
  onRedo: () => void;
  onChangeZoom: (pxPerSec: number) => void;
  onToggleSnap: () => void;
  onToggleRippleMode: () => void;
  onSeek: (time: number) => void;
  onSelectClip: (clipId: string | null, additive?: boolean) => void;
  onSplitAtPlayhead: () => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onGroupSelected: () => void;
  onUngroupSelected: () => void;
  onFlipSelected: () => void;
  onCompactMain: () => void;
  onAutoSync: () => void;
  onCycleClipTransition: (clipId: string) => void;
  onAddTrack: (type: TrackType) => void;
  onRemoveTrack: (trackId: string) => void;
  onToggleTrackFlag: (trackId: string, flag: 'muted' | 'hidden' | 'locked') => void;
  onMoveClip: (
    clipId: string,
    newStartTime: number,
    targetTrackId?: string,
    targetTrackType?: TrackType
  ) => void;
  onTrimClip: (clipId: string, edge: 'left' | 'right', deltaSeconds: number) => void;
  onOpenContextMenu: (e: React.MouseEvent, clip: TimelineClip) => void;
  onImportFiles?: (files: FileList) => Promise<void>;
  isRecordingVo?: boolean;
  onQuickToggleRecordVo?: () => void;
  onAddMarkerAtPlayhead?: () => void;
  onSelectMarker?: (marker: TimelineMarker) => void;
}

const DEFAULT_TRACK_IDS = new Set([
  'track-text-1',
  'track-effect-1',
  'track-overlay-1',
  'track-main-1',
  'track-audio-1',
]);

export const TimelinePanel: React.FC<TimelinePanelProps> = ({
  project,
  playheadTime,
  totalDuration,
  canUndo,
  canRedo,
  pixelsPerSecond,
  snapEnabled,
  rippleMode,
  selectedClipIds,
  mediaMap,
  onUndo,
  onRedo,
  onChangeZoom,
  onToggleSnap,
  onToggleRippleMode,
  onSeek,
  onSelectClip,
  onSplitAtPlayhead,
  onDuplicateSelected,
  onDeleteSelected,
  onGroupSelected,
  onUngroupSelected,
  onFlipSelected,
  onCompactMain,
  onAutoSync,
  onCycleClipTransition,
  onAddTrack,
  onRemoveTrack,
  onToggleTrackFlag,
  onMoveClip,
  onTrimClip,
  onOpenContextMenu,
  onImportFiles,
  isRecordingVo = false,
  onQuickToggleRecordVo,
  onAddMarkerAtPlayhead,
  onSelectMarker,
}) => {
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const scrubbingRef = useRef(false);
  const [dragHoverTrackId, setDragHoverTrackId] = useState<string | null>(null);
  const [filesDragOver, setFilesDragOver] = useState(false);

  const selectedSet = useMemo(() => new Set(selectedClipIds), [selectedClipIds]);
  const hasSelection = selectedClipIds.length > 0;
  const canGroup = selectedClipIds.length >= 2;
  const canUngroup = useMemo(
    () => project.clips.some((c) => selectedSet.has(c.id) && Boolean(c.groupId)),
    [project.clips, selectedSet]
  );

  const ticks = useMemo(
    () => generateRulerTicks(totalDuration, pixelsPerSecond),
    [totalDuration, pixelsPerSecond]
  );

  const timelineWidthPx = useMemo(() => {
    const lastTick = ticks[ticks.length - 1]?.time ?? 16;
    return Math.max(760, Math.ceil(lastTick * pixelsPerSecond) + 80);
  }, [ticks, pixelsPerSecond]);

  const sortedTracks = useMemo(
    () => [...project.tracks].sort((a, b) => a.order - b.order),
    [project.tracks]
  );

  const hasAudioClip = project.clips.some((c) => c.trackType === 'audio');

  const seekFromClientX = (clientX: number) => {
    const el = rulerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, clientX - rect.left);
    onSeek(Number((x / pixelsPerSecond).toFixed(3)));
  };

  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubbingRef.current = true;
    seekFromClientX(e.clientX);
  };

  const handleRulerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    seekFromClientX(e.clientX);
  };

  const handleRulerPointerUp = () => {
    scrubbingRef.current = false;
  };

  const startClipDrag = (
    e: React.PointerEvent,
    clip: TimelineClip,
    mode: 'move' | 'trim-left' | 'trim-right',
    trackLocked: boolean
  ) => {
    if (e.button === 2) return;
    e.stopPropagation();
    const additive = e.shiftKey || e.metaKey || e.ctrlKey;
    if (!selectedSet.has(clip.id) || additive) {
      onSelectClip(clip.id, additive);
    }
    if (trackLocked) return;

    const startX = e.clientX;
    const initialStart = clip.startTime;
    let prevDeltaSec = 0;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const deltaSec = dx / pixelsPerSecond;
      if (mode === 'move') {
        let targetTrackId = clip.trackId;
        let targetTrackType = clip.trackType;

        const els = document.elementsFromPoint(ev.clientX, ev.clientY);
        const laneEl = els.find((el) => el instanceof HTMLElement && el.dataset.trackId) as
          | HTMLElement
          | undefined;
        if (laneEl?.dataset.trackId && laneEl.dataset.trackType) {
          const candType = laneEl.dataset.trackType as TrackType;
          const candTrack = sortedTracks.find((t) => t.id === laneEl.dataset.trackId);
          if (candTrack && !candTrack.locked && canClipMoveToTrack(clip.trackType, candType)) {
            targetTrackId = candTrack.id;
            targetTrackType = candTrack.type;
            setDragHoverTrackId(candTrack.id);
          } else {
            setDragHoverTrackId(null);
          }
        }
        onMoveClip(clip.id, Math.max(0, initialStart + deltaSec), targetTrackId, targetTrackType);
      } else if (mode === 'trim-left') {
        const step = deltaSec - prevDeltaSec;
        prevDeltaSec = deltaSec;
        onTrimClip(clip.id, 'left', step);
      } else {
        const step = deltaSec - prevDeltaSec;
        prevDeltaSec = deltaSec;
        onTrimClip(clip.id, 'right', step);
      }
    };

    const onUp = () => {
      setDragHoverTrackId(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleFitZoom = () => {
    const dur = Math.max(6, totalDuration);
    const areaW = scrollAreaRef.current?.clientWidth || 720;
    const targetPx = Math.max(24, Math.min(120, Math.floor((areaW - 140) / dur)));
    onChangeZoom(targetPx);
  };

  const trackColors = (track: TimelineTrack) => {
    switch (track.type) {
      case 'text':
        return { bg: 'bg-[#36261C]', border: 'border-white/10', text: 'text-[#FDE68A]', dot: 'bg-[#F59E0B]', badge: 'T' };
      case 'effect':
        return { bg: 'bg-[#292038]', border: 'border-white/10', text: 'text-[#DDD6FE]', dot: 'bg-[#A78BFA]', badge: 'FX' };
      case 'overlay':
        return { bg: 'bg-[#1A293B]', border: 'border-white/10', text: 'text-[#BAE6FD]', dot: 'bg-[#38BDF8]', badge: 'PiP' };
      case 'audio':
        return { bg: 'bg-[#13292B]', border: 'border-white/10', text: 'text-[#99F6E4]', dot: 'bg-[#00E5F5]', badge: 'A' };
      default:
        return { bg: 'bg-[#222225]', border: 'border-white/10', text: 'text-white', dot: 'bg-white/60', badge: 'V1' };
    }
  };

  const trackHeightClass = (type: TimelineTrack['type']) => {
    if (type === 'main') return 'h-11';
    if (type === 'audio') return 'h-8';
    return 'h-6';
  };

  return (
    <section
      aria-label="Multi-track timeline"
      className="h-[192px] sm:h-[200px] lg:h-[218px] shrink-0 bg-[#121213] border-t border-white/[0.06] flex flex-col min-h-0 select-none overflow-hidden"
    >
      {/* Calm Studio Timeline Toolbar */}
      <div className="h-10 shrink-0 px-2.5 lg:px-3.5 border-b border-white/[0.06] bg-[#161617] flex items-center justify-between gap-2 overflow-x-auto tc-scroll">
        {/* Left Action Icons */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className="h-7 w-7 rounded-md text-neutral-400 hover:text-white hover:bg-white/[0.06] disabled:opacity-25 flex items-center justify-center transition-colors cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Shift+Z)"
            aria-label="Redo"
            className="h-7 w-7 rounded-md text-neutral-400 hover:text-white hover:bg-white/[0.06] disabled:opacity-25 flex items-center justify-center transition-colors cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <span className="h-3.5 w-px bg-white/[0.07] mx-1.5" aria-hidden="true" />

          <button
            type="button"
            onClick={onSplitAtPlayhead}
            title="Split clip at playhead (Ctrl+B)"
            aria-label="Split at playhead"
            className="h-7 px-2 rounded-md hover:bg-white/[0.06] text-[11px] font-medium text-neutral-200 hover:text-white flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
          >
            <Scissors className="w-3.5 h-3.5 text-neutral-300" />
            <span className="hidden sm:inline">Split</span>
          </button>

          <button
            type="button"
            onClick={onDeleteSelected}
            disabled={!hasSelection}
            title={rippleMode ? 'Ripple Delete selected (Backspace)' : 'Delete selected clip (Backspace)'}
            aria-label="Delete clip"
            className="h-7 w-7 rounded-md text-neutral-400 hover:text-rose-400 hover:bg-white/[0.06] disabled:opacity-25 flex items-center justify-center transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onDuplicateSelected}
            disabled={!hasSelection}
            title="Duplicate selected clip (Ctrl+D)"
            aria-label="Duplicate clip"
            className="h-7 w-7 rounded-md text-neutral-400 hover:text-white hover:bg-white/[0.06] disabled:opacity-25 flex items-center justify-center transition-colors cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onFlipSelected}
            disabled={!hasSelection}
            title="Mirror / Flip horizontal"
            aria-label="Flip clip"
            className="hidden sm:flex h-7 w-7 rounded-md text-neutral-400 hover:text-white hover:bg-white/[0.06] disabled:opacity-25 items-center justify-center transition-colors cursor-pointer"
          >
            <FlipHorizontal2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onGroupSelected}
            disabled={!canGroup}
            title="Group selected clips (Shift+Click to select multiple)"
            aria-label="Group selected clips"
            className="hidden md:flex h-7 w-7 rounded-md text-neutral-400 hover:text-white hover:bg-white/[0.06] disabled:opacity-25 items-center justify-center transition-colors cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onUngroupSelected}
            disabled={!canUngroup}
            title="Ungroup selected clips"
            aria-label="Ungroup selected clips"
            className="hidden md:flex h-7 w-7 rounded-md text-neutral-400 hover:text-white hover:bg-white/[0.06] disabled:opacity-25 items-center justify-center transition-colors cursor-pointer"
          >
            <Link2Off className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onCompactMain}
            title="Close gaps on Main track"
            aria-label="Compact main track"
            className="hidden md:flex h-7 px-2 rounded-md text-neutral-300 hover:text-white hover:bg-white/[0.06] text-[11px] font-medium items-center gap-1 whitespace-nowrap transition-colors cursor-pointer"
          >
            <Minimize2 className="w-3 h-3 text-neutral-400" />
            <span>Compact</span>
          </button>

          <button
            type="button"
            onClick={onAutoSync}
            disabled={!hasAudioClip}
            title="Auto-Sync video cuts to audio beat transients"
            aria-label="Auto Sync Audio Beats"
            data-testid="auto-sync-btn"
            className={`h-7 px-2 rounded-md text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
              hasAudioClip
                ? project.beatMarkers.length > 0
                  ? 'bg-[#112F33] text-[#00E5F5]'
                  : 'text-neutral-300 hover:text-white hover:bg-white/[0.06]'
                : 'text-neutral-500 opacity-30 cursor-not-allowed'
            }`}
          >
            <Wand2 className="w-3 h-3 text-[#00E5F5]" />
            <span className="hidden sm:inline">Auto Sync</span>
          </button>

          {onAddMarkerAtPlayhead && (
            <button
              type="button"
              onClick={onAddMarkerAtPlayhead}
              title="Add Timeline Marker at Playhead (M)"
              aria-label="Add timeline marker"
              className="h-7 px-2 rounded-md hover:bg-white/[0.06] text-[11px] font-medium text-neutral-300 hover:text-white flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              <Bookmark className="w-3 h-3 text-neutral-400" />
              <span className="hidden md:inline">Mark</span>
            </button>
          )}

          {onQuickToggleRecordVo && (
            <button
              type="button"
              onClick={onQuickToggleRecordVo}
              title={isRecordingVo ? 'Stop Voiceover Recording' : 'Record Voiceover at Playhead'}
              aria-label={isRecordingVo ? 'Stop voiceover recording' : 'Record voiceover'}
              className={`h-7 px-2 rounded-md text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                isRecordingVo
                  ? 'bg-rose-600 text-white'
                  : 'text-neutral-300 hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              {isRecordingVo ? (
                <Square className="w-2.5 h-2.5 fill-current" />
              ) : (
                <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
              )}
              <span className="hidden sm:inline">{isRecordingVo ? 'Stop VO' : 'Record'}</span>
            </button>
          )}
        </div>

        {/* Right: +Tracks + Ripple + Snap + Precision Zoom Slider + Fit */}
        <div className="flex items-center gap-1 shrink-0">
          <div className="hidden lg:flex items-center gap-0.5 pr-1.5 border-r border-white/[0.06]">
            <button
              type="button"
              onClick={() => onAddTrack('overlay')}
              title="Add new Video overlay track"
              aria-label="Add video track"
              className="h-7 px-2 rounded-md hover:bg-white/[0.06] text-[11px] font-medium text-neutral-400 hover:text-white flex items-center gap-1 transition-colors cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Video</span>
            </button>
            <button
              type="button"
              onClick={() => onAddTrack('audio')}
              title="Add new Audio track"
              aria-label="Add audio track"
              className="h-7 px-2 rounded-md hover:bg-white/[0.06] text-[11px] font-medium text-neutral-400 hover:text-white flex items-center gap-1 transition-colors cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Audio</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleRippleMode}
            title="Ripple Delete mode: automatically close gaps when deleting clips"
            aria-label="Toggle ripple delete mode"
            aria-pressed={rippleMode}
            className={`h-7 px-2 rounded-md text-[11px] font-medium flex items-center transition-colors cursor-pointer ${
              rippleMode
                ? 'bg-[#112F33] text-[#00E5F5]'
                : 'text-[#8E8E93] hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <span className="hidden md:inline">Ripple</span>
            <span className="md:hidden">Rpl</span>
          </button>

          <button
            type="button"
            onClick={onToggleSnap}
            title="Main track magnet / snap"
            aria-label="Toggle magnetic snap"
            aria-pressed={snapEnabled}
            className={`h-7 w-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
              snapEnabled
                ? 'bg-[#112F33] text-[#00E5F5]'
                : 'text-[#8E8E93] hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <Magnet className="w-3.5 h-3.5" />
          </button>

          <div className="hidden sm:flex items-center gap-1 pl-1">
            <button
              type="button"
              onClick={() => onChangeZoom(Math.max(24, pixelsPerSecond - 12))}
              aria-label="Zoom out timeline"
              className="w-6 h-6 flex items-center justify-center rounded text-neutral-400 hover:text-white cursor-pointer"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <input
              type="range"
              aria-label="Timeline zoom"
              min={24}
              max={140}
              value={pixelsPerSecond}
              onChange={(e) => onChangeZoom(Number(e.target.value))}
              className="w-20 tc-range"
            />
            <button
              type="button"
              onClick={() => onChangeZoom(Math.min(140, pixelsPerSecond + 12))}
              aria-label="Zoom in timeline"
              className="w-6 h-6 flex items-center justify-center rounded text-neutral-400 hover:text-white cursor-pointer"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={handleFitZoom}
              title="Fit timeline to view"
              aria-label="Fit timeline to view"
              className="w-6 h-6 flex items-center justify-center rounded text-neutral-400 hover:text-white cursor-pointer"
            >
              <Maximize2 className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Multi-Track Canvas */}
      <div
        ref={scrollAreaRef}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            setFilesDragOver(true);
          }
        }}
        onDragLeave={() => setFilesDragOver(false)}
        onDrop={(e) => {
          setFilesDragOver(false);
          if (onImportFiles && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            e.preventDefault();
            void onImportFiles(e.dataTransfer.files);
          }
        }}
        className={`flex-1 min-h-0 overflow-auto tc-scroll relative bg-[#121213] ${
          filesDragOver ? 'ring-1 ring-inset ring-[#00E5F5]' : ''
        }`}
        onClick={() => onSelectClip(null)}
      >
        {project.clips.length === 0 && (
          <div className="pointer-events-none absolute inset-0 z-[5] flex items-center justify-center px-6 pt-5">
            <div className="w-full max-w-2xl h-11 rounded-lg border border-dashed border-white/[0.08] bg-[#161617]/85 flex items-center justify-center gap-2 text-xs text-[#8E8E93]">
              <span>Drag and drop media here</span>
            </div>
          </div>
        )}
        <div className="flex min-h-full" style={{ width: `${timelineWidthPx + 64}px` }}>
          {/* Clean Studio Track Gutter (badge by default, controls on hover or active flags) */}
          <div className="w-14 sm:w-16 shrink-0 sticky left-0 z-20 bg-[#161617] border-r border-white/[0.06]">
            <div className="h-5 border-b border-white/[0.06]" />
            {sortedTracks.map((track) => {
              const palette = trackColors(track);
              const isCustomTrack = !DEFAULT_TRACK_IDS.has(track.id);
              const hasActiveFlag = track.hidden || track.muted || track.locked;
              return (
                <div
                  key={track.id}
                  title={track.label}
                  className={`${trackHeightClass(track.type)} group/gutter border-b border-white/[0.03] px-1.5 flex items-center justify-center relative`}
                >
                  {/* Default calm badge (hides cleanly when hovering or when flags are toggled) */}
                  <div
                    className={`flex items-center gap-1.5 text-[10px] font-medium text-neutral-500 transition-opacity ${
                      hasActiveFlag ? 'hidden' : 'group-hover/gutter:hidden'
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${palette.dot} opacity-75`} />
                    <span>{palette.badge}</span>
                  </div>

                  {/* Interactive track flags (visible on hover or when hidden/muted/locked) */}
                  <div
                    className={`items-center justify-center gap-0.5 ${
                      hasActiveFlag ? 'flex' : 'hidden group-hover/gutter:flex'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleTrackFlag(track.id, 'hidden');
                      }}
                      aria-label={`${track.hidden ? 'Show' : 'Hide'} ${track.label} track`}
                      className={`p-0.5 rounded cursor-pointer ${
                        track.hidden ? 'text-rose-400' : 'text-neutral-500 hover:text-neutral-200'
                      }`}
                    >
                      {track.hidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleTrackFlag(track.id, 'muted');
                      }}
                      aria-label={`${track.muted ? 'Unmute' : 'Mute'} ${track.label} track`}
                      className={`p-0.5 rounded cursor-pointer ${
                        track.muted ? 'text-amber-400' : 'text-neutral-500 hover:text-neutral-200'
                      }`}
                    >
                      {track.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleTrackFlag(track.id, 'locked');
                      }}
                      aria-label={`${track.locked ? 'Unlock' : 'Lock'} ${track.label} track`}
                      className={`hidden sm:inline-flex p-0.5 rounded cursor-pointer ${
                        track.locked ? 'text-[#00E5F5]' : 'text-neutral-500 hover:text-neutral-200'
                      }`}
                    >
                      {track.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                    </button>
                  </div>

                  {isCustomTrack && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveTrack(track.id);
                      }}
                      aria-label={`Remove ${track.label}`}
                      title={`Remove ${track.label}`}
                      className="opacity-0 group-hover/gutter:opacity-100 focus:opacity-100 absolute right-0.5 top-0.5 p-0.5 text-neutral-500 hover:text-rose-400 cursor-pointer"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Tracks & Ruler Surface */}
          <div className="relative flex-1" style={{ width: `${timelineWidthPx}px` }}>
            {/* Slim Time Ruler */}
            <div
              ref={rulerRef}
              data-testid="timeline-ruler"
              onPointerDown={handleRulerPointerDown}
              onPointerMove={handleRulerPointerMove}
              onPointerUp={handleRulerPointerUp}
              onClick={(e) => e.stopPropagation()}
              className="h-5 sticky top-0 z-10 bg-[#161617] border-b border-white/[0.06] cursor-ew-resize relative"
            >
              {ticks.map((tick) => (
                <div
                  key={tick.time}
                  style={{ left: `${tick.time * pixelsPerSecond}px` }}
                  className="absolute bottom-0 flex flex-col items-start pointer-events-none"
                >
                  {tick.label && (
                    <span
                      className={`font-mono-num text-[9px] text-neutral-500 leading-none mb-0.5 ${
                        tick.time === 0 ? 'pl-3' : '-translate-x-1/2 pl-2'
                      }`}
                    >
                      {tick.label}
                    </span>
                  )}
                  <div
                    className={`w-px ${
                      tick.major ? 'h-2 bg-white/20' : 'h-1 bg-white/10'
                    }`}
                  />
                </div>
              ))}

              {/* Detected Beat Markers */}
              {project.beatMarkers.map((beat, idx) => (
                <div
                  key={`${beat}-${idx}`}
                  style={{ left: `${beat * pixelsPerSecond}px` }}
                  title={`Beat at ${formatTimecode(beat)}`}
                  className="absolute bottom-0.5 -translate-x-1/2 w-1.5 h-1.5 rotate-45 bg-[#00E5F5] pointer-events-none"
                />
              ))}

              {/* Documentary Timeline Markers */}
              {(project.markers || []).map((marker) => (
                <button
                  key={marker.id}
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSeek(marker.time);
                    onSelectMarker?.(marker);
                  }}
                  style={{ left: `${marker.time * pixelsPerSecond}px`, color: marker.color }}
                  title={`${marker.label}${marker.note ? ` — ${marker.note}` : ''}`}
                  aria-label={`Jump to marker ${marker.label}`}
                  className="absolute top-0 -translate-x-1/2 z-[15] flex flex-col items-center cursor-pointer hover:scale-110 transition-transform"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-t-xs border border-black/80 shadow"
                    style={{
                      backgroundColor: marker.color,
                      clipPath: 'polygon(0 0, 100% 0, 100% 65%, 50% 100%, 0 65%)',
                    }}
                  />
                </button>
              ))}
            </div>

            {/* Track Lanes */}
            {sortedTracks.map((track) => {
              const trackClips = project.clips
                .filter((c) => c.trackId === track.id)
                .sort((a, b) => a.startTime - b.startTime);
              const palette = trackColors(track);

              return (
                <div
                  key={track.id}
                  data-track-id={track.id}
                  data-track-type={track.type}
                  data-testid={`track-lane-${track.type}`}
                  className={`${trackHeightClass(track.type)} border-b border-white/[0.03] relative transition-colors ${
                    dragHoverTrackId === track.id
                      ? 'bg-[#00E5F5]/10'
                      : track.type === 'main'
                        ? 'bg-[#121213]'
                        : ''
                  } ${track.hidden ? 'opacity-40' : ''}`}
                >
                  {trackClips.map((clip, clipIndex) => {
                    const leftPx = clip.startTime * pixelsPerSecond;
                    const widthPx = Math.max(20, clip.duration * pixelsPerSecond);
                    const isSelected = selectedSet.has(clip.id);
                    const asset = clip.mediaId ? mediaMap.get(clip.mediaId) : undefined;
                    const keyframeTimes = getAllClipKeyframeTimes(clip.keyframes);
                    const prevClip = clipIndex > 0 ? trackClips[clipIndex - 1] : null;
                    const isAdjacentMain =
                      track.type === 'main' &&
                      prevClip &&
                      Math.abs(clip.startTime - (prevClip.startTime + prevClip.duration)) < 0.15;

                    return (
                      <React.Fragment key={clip.id}>
                        <div
                          data-testid={`timeline-clip-${clip.id}`}
                          onPointerDown={(e) => startClipDrag(e, clip, 'move', track.locked)}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (!selectedSet.has(clip.id)) onSelectClip(clip.id, false);
                            onOpenContextMenu(e, clip);
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!e.shiftKey && !e.metaKey && !e.ctrlKey) {
                              onSelectClip(clip.id, false);
                            }
                          }}
                          style={{
                            left: `${leftPx}px`,
                            width: `${widthPx}px`,
                          }}
                          className={`absolute top-0.5 bottom-0.5 rounded-md overflow-hidden cursor-grab active:cursor-grabbing border transition-shadow ${palette.bg} ${
                            isSelected
                              ? 'ring-2 ring-[#00E5F5] border-[#00E5F5] z-10 shadow-md'
                              : clip.groupId
                                ? 'border-[#00E5F5]/55'
                                : `${palette.border}`
                          }`}
                        >
                          {/* Filmstrip background */}
                          {asset?.filmstrip && asset.filmstrip.length > 0 && (
                            <div className="absolute inset-0 flex opacity-90 pointer-events-none">
                              {asset.filmstrip.map((frame, i) => (
                                <img
                                  key={i}
                                  src={frame}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  className="h-full flex-1 object-cover min-w-0"
                                />
                              ))}
                            </div>
                          )}

                          {/* Waveform bars for audio clips */}
                          {clip.trackType === 'audio' && asset?.waveform && (
                            <div className="absolute inset-x-1 bottom-0.5 top-2.5 flex items-end gap-[1px] opacity-85 pointer-events-none">
                              {asset.waveform.slice(0, 64).map((amp, i) => (
                                <div
                                  key={i}
                                  className="flex-1 bg-[#00E5F5] rounded-t-xs"
                                  style={{ height: `${Math.max(12, Math.round(amp * 100))}%` }}
                                />
                              ))}
                            </div>
                          )}

                          {/* Clip Label */}
                          <div className="relative z-[1] px-2 py-0.5 flex items-center justify-between gap-1 pointer-events-none bg-gradient-to-b from-black/55 to-transparent">
                            <span className={`text-[10px] font-medium truncate drop-shadow flex items-center gap-1 ${palette.text}`}>
                              {clip.groupId && (
                                <Link2 className="w-2.5 h-2.5 text-[#00E5F5] shrink-0" />
                              )}
                              {clip.trackType === 'effect' && (
                                <Sparkles className="w-2.5 h-2.5 inline shrink-0" />
                              )}
                              {clip.audioRole === 'voiceover' && (
                                <span className="px-1 rounded bg-rose-500/80 text-[8px] font-bold text-white shrink-0">
                                  VO
                                </span>
                              )}
                              {clip.kenBurns && clip.kenBurns !== 'none' && (
                                <span className="px-1 rounded bg-[#00E5F5]/80 text-[8px] font-bold text-[#121213] shrink-0">
                                  KB
                                </span>
                              )}
                              {clip.annotations && clip.annotations.length > 0 && (
                                <span
                                  title={`${clip.annotations.length} highlight/blur annotation(s)`}
                                  className="w-1.5 h-1.5 rounded-full bg-amber-300 shrink-0"
                                />
                              )}
                              {clip.storyNote && (
                                <span
                                  title={clip.storyNote}
                                  className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0"
                                />
                              )}
                              <span className="truncate">
                                {clip.docCard?.primaryText || clip.textStyle?.text || clip.name}
                              </span>
                            </span>
                            <span className="font-mono-num text-[9px] text-white/85 shrink-0 drop-shadow">
                              {clip.duration.toFixed(1)}s
                            </span>
                          </div>

                          {/* Keyframe Diamonds along clip bottom */}
                          {keyframeTimes.length > 0 && (
                            <div className="absolute inset-x-1.5 bottom-0.5 h-2 pointer-events-none z-[3]">
                              {keyframeTimes.map((localSec) => {
                                const leftPct = Math.max(2, Math.min(98, (localSec / Math.max(0.1, clip.duration)) * 100));
                                return (
                                  <button
                                    key={localSec}
                                    type="button"
                                    title={`Keyframe at ${localSec.toFixed(2)}s`}
                                    aria-label={`Seek to keyframe at ${localSec.toFixed(2)}s`}
                                    onPointerDown={(e) => e.stopPropagation()}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onSeek(clip.startTime + localSec);
                                    }}
                                    style={{ left: `${leftPct}%` }}
                                    className="pointer-events-auto absolute bottom-0 -translate-x-1/2 w-1.5 h-1.5 rotate-45 bg-[#FDE047] border border-black/80 hover:scale-125 transition-transform cursor-pointer"
                                  />
                                );
                              })}
                            </div>
                          )}

                          {/* Left Trim Handle */}
                          <button
                            type="button"
                            aria-label={`Trim start of ${clip.name}`}
                            onPointerDown={(e) => startClipDrag(e, clip, 'trim-left', track.locked)}
                            className={`absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize z-[2] flex items-center justify-center ${
                              isSelected ? 'bg-[#00E5F5] text-[#121213]' : 'bg-white/10 hover:bg-white/35'
                            }`}
                          >
                            <span className="w-px h-2.5 rounded-full bg-current opacity-80" />
                          </button>

                          {/* Right Trim Handle */}
                          <button
                            type="button"
                            aria-label={`Trim end of ${clip.name}`}
                            onPointerDown={(e) => startClipDrag(e, clip, 'trim-right', track.locked)}
                            className={`absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize z-[2] flex items-center justify-center ${
                              isSelected ? 'bg-[#00E5F5] text-[#121213]' : 'bg-white/10 hover:bg-white/35'
                            }`}
                          >
                            <span className="w-px h-2.5 rounded-full bg-current opacity-80" />
                          </button>
                        </div>

                        {/* Clean Main-Track Transition Connector */}
                        {isAdjacentMain && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onCycleClipTransition(clip.id);
                            }}
                            title={`Transition: ${clip.transitionIn} (click to cycle)`}
                            aria-label={`Cycle transition for ${clip.name}`}
                            style={{ left: `${leftPx}px` }}
                            className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 z-[12] w-4 h-4 rounded-full border flex items-center justify-center text-[8px] font-bold cursor-pointer transition-colors ${
                              clip.transitionIn !== 'none'
                                ? 'bg-[#00E5F5] border-[#161617] text-[#121213]'
                                : 'bg-[#2A2A2D] border-[#161617] text-neutral-300 hover:bg-[#2A2A2D]'
                            }`}
                          >
                            {clip.transitionIn === 'none' ? '·' : '⚡'}
                          </button>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              );
            })}

            {/* Sleek White Playhead with Soft Rounded Cap */}
            <div
              data-testid="playhead-line"
              style={{ left: `${playheadTime * pixelsPerSecond}px` }}
              className="absolute top-0 bottom-0 w-[1.5px] bg-white pointer-events-none z-20 shadow-[0_0_6px_rgba(0,0,0,0.85)]"
            >
              <div className="w-2.5 h-3 -translate-x-[4.25px] bg-white rounded-t-xs rounded-b-sm shadow" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
