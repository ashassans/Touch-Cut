import React, { useMemo, useRef, useState } from 'react';
import {
  Copy,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Link2,
  Link2Off,
  Lock,
  Magnet,
  Maximize2,
  Minimize2,
  Plus,
  Redo2,
  Scissors,
  Sparkles,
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
import type { MediaAsset, ProjectDocument, TimelineClip, TimelineTrack, TrackType } from '../types/editor';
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
}) => {
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const scrubbingRef = useRef(false);
  const [dragHoverTrackId, setDragHoverTrackId] = useState<string | null>(null);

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
        return { bg: 'bg-[#3C291B]', border: 'border-[#F59E0B]/45', text: 'text-[#FDE68A]', dot: 'bg-[#F59E0B]' };
      case 'effect':
        return { bg: 'bg-[#2E2242]', border: 'border-[#A78BFA]/45', text: 'text-[#DDD6FE]', dot: 'bg-[#A78BFA]' };
      case 'overlay':
        return { bg: 'bg-[#1D2E42]', border: 'border-[#38BDF8]/45', text: 'text-[#BAE6FD]', dot: 'bg-[#38BDF8]' };
      case 'audio':
        return { bg: 'bg-[#122F30]', border: 'border-[#00C4CC]/45', text: 'text-[#99F6E4]', dot: 'bg-[#00C4CC]' };
      default:
        return { bg: 'bg-[#20242E]', border: 'border-white/20', text: 'text-white', dot: 'bg-white/70' };
    }
  };

  const trackHeightClass = (type: TimelineTrack['type']) => {
    if (type === 'main') return 'h-10 sm:h-11';
    if (type === 'audio') return 'h-7 sm:h-8';
    return 'h-6';
  };

  return (
    <section
      aria-label="Multi-track timeline"
      className="h-[188px] sm:h-[196px] lg:h-[208px] shrink-0 bg-[#15161A] lg:rounded-lg lg:border lg:border-white/[0.05] flex flex-col min-h-0 select-none overflow-hidden"
    >
      {/* CapCut Desktop Sleek Timeline Toolbar */}
      <div className="h-9 shrink-0 px-2.5 lg:px-3 border-b border-white/[0.05] bg-[#18191E] flex items-center justify-between gap-2 overflow-x-auto tc-scroll">
        {/* Left Action Icons */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className="min-h-[26px] min-w-[26px] px-1.5 rounded text-slate-300 hover:text-white hover:bg-white/[0.07] disabled:opacity-30 flex items-center justify-center cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Shift+Z)"
            aria-label="Redo"
            className="min-h-[26px] min-w-[26px] px-1.5 rounded text-slate-300 hover:text-white hover:bg-white/[0.07] disabled:opacity-30 flex items-center justify-center cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <span className="h-3.5 w-px bg-white/10 mx-1" aria-hidden="true" />

          <button
            type="button"
            onClick={onSplitAtPlayhead}
            title="Split clip at playhead (Ctrl+B)"
            aria-label="Split at playhead"
            className="min-h-[26px] px-2 rounded hover:bg-white/[0.08] text-[11px] font-medium text-slate-200 hover:text-white flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            <Scissors className="w-3.5 h-3.5 text-[#00C4CC]" />
            <span className="hidden sm:inline">Split</span>
          </button>

          <button
            type="button"
            onClick={onDeleteSelected}
            disabled={!hasSelection}
            title={rippleMode ? 'Ripple Delete selected (Backspace)' : 'Delete selected clip (Backspace)'}
            aria-label="Delete clip"
            className="min-h-[26px] min-w-[26px] px-1.5 rounded text-slate-300 hover:text-rose-400 hover:bg-rose-500/10 disabled:opacity-30 flex items-center justify-center cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onDuplicateSelected}
            disabled={!hasSelection}
            title="Duplicate selected clip (Ctrl+D)"
            aria-label="Duplicate clip"
            className="min-h-[26px] min-w-[26px] px-1.5 rounded text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 flex items-center justify-center cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onFlipSelected}
            disabled={!hasSelection}
            title="Mirror / Flip horizontal"
            aria-label="Flip clip"
            className="hidden sm:flex min-h-[26px] min-w-[26px] px-1.5 rounded text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 items-center justify-center cursor-pointer"
          >
            <FlipHorizontal2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onGroupSelected}
            disabled={!canGroup}
            title="Group selected clips (Shift+Click to select multiple)"
            aria-label="Group selected clips"
            className="hidden md:flex min-h-[26px] min-w-[26px] px-1.5 rounded text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 items-center justify-center cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onUngroupSelected}
            disabled={!canUngroup}
            title="Ungroup selected clips"
            aria-label="Ungroup selected clips"
            className="hidden md:flex min-h-[26px] min-w-[26px] px-1.5 rounded text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 items-center justify-center cursor-pointer"
          >
            <Link2Off className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onCompactMain}
            title="Close gaps on Main track"
            aria-label="Compact main track"
            className="hidden md:flex min-h-[26px] px-2 rounded text-slate-300 hover:text-white hover:bg-white/[0.08] text-[11px] font-medium items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            <Minimize2 className="w-3 h-3" />
            <span>Compact</span>
          </button>

          <button
            type="button"
            onClick={onAutoSync}
            disabled={!hasAudioClip}
            title="Auto-Sync video cuts to audio beat transients"
            aria-label="Auto Sync Audio Beats"
            data-testid="auto-sync-btn"
            className={`min-h-[26px] px-2 rounded text-[11px] font-medium flex items-center gap-1 whitespace-nowrap cursor-pointer ${
              hasAudioClip
                ? project.beatMarkers.length > 0
                  ? 'bg-[#00C4CC]/20 text-[#00C4CC]'
                  : 'bg-white/[0.06] hover:bg-white/[0.12] text-slate-100'
                : 'text-slate-500 opacity-40 cursor-not-allowed'
            }`}
          >
            <Wand2 className="w-3 h-3 text-[#00C4CC]" />
            <span className="hidden sm:inline">Auto Sync</span>
          </button>
        </div>

        {/* Right: +Tracks + Ripple + Snap + Precision Zoom Slider + Fit */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="hidden lg:flex items-center gap-1 pr-1 border-r border-white/[0.07]">
            <button
              type="button"
              onClick={() => onAddTrack('overlay')}
              title="Add new Video overlay track"
              aria-label="Add video track"
              className="min-h-[24px] px-1.5 rounded bg-white/[0.04] hover:bg-white/[0.1] text-[10px] font-medium text-slate-300 hover:text-white flex items-center gap-0.5 cursor-pointer"
            >
              <Plus className="w-2.5 h-2.5 text-[#38BDF8]" />
              <span>Video</span>
            </button>
            <button
              type="button"
              onClick={() => onAddTrack('audio')}
              title="Add new Audio track"
              aria-label="Add audio track"
              className="min-h-[24px] px-1.5 rounded bg-white/[0.04] hover:bg-white/[0.1] text-[10px] font-medium text-slate-300 hover:text-white flex items-center gap-0.5 cursor-pointer"
            >
              <Plus className="w-2.5 h-2.5 text-[#00C4CC]" />
              <span>Audio</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleRippleMode}
            title="Ripple Delete mode: automatically close gaps when deleting clips"
            aria-label="Toggle ripple delete mode"
            aria-pressed={rippleMode}
            className={`min-h-[26px] px-1.5 rounded text-[10px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
              rippleMode
                ? 'bg-[#00C4CC]/15 text-[#00C4CC]'
                : 'text-slate-400 hover:text-white hover:bg-white/[0.07]'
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
            className={`min-h-[26px] px-1.5 rounded text-xs flex items-center justify-center transition-colors cursor-pointer ${
              snapEnabled
                ? 'bg-[#00C4CC]/15 text-[#00C4CC]'
                : 'text-slate-400 hover:text-white hover:bg-white/[0.07]'
            }`}
          >
            <Magnet className="w-3.5 h-3.5" />
          </button>

          <div className="hidden sm:flex items-center gap-1">
            <button
              type="button"
              onClick={() => onChangeZoom(Math.max(24, pixelsPerSecond - 12))}
              aria-label="Zoom out timeline"
              className="min-h-[24px] min-w-[24px] flex items-center justify-center rounded text-slate-400 hover:text-white cursor-pointer"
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
              className="min-h-[24px] min-w-[24px] flex items-center justify-center rounded text-slate-400 hover:text-white cursor-pointer"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={handleFitZoom}
              title="Fit timeline to view"
              aria-label="Fit timeline to view"
              className="min-h-[24px] min-w-[24px] flex items-center justify-center rounded text-slate-400 hover:text-white cursor-pointer"
            >
              <Maximize2 className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Multi-Track Canvas */}
      <div
        ref={scrollAreaRef}
        className="flex-1 min-h-0 overflow-auto tc-scroll relative bg-[#101115]"
        onClick={() => onSelectClip(null)}
      >
        <div className="flex min-h-full" style={{ width: `${timelineWidthPx + 64}px` }}>
          {/* Slim CapCut Desktop Left Track Control Gutter */}
          <div className="w-12 sm:w-14 shrink-0 sticky left-0 z-20 bg-[#15161A] border-r border-white/[0.05]">
            <div className="h-5 border-b border-white/[0.05]" />
            {sortedTracks.map((track) => {
              const palette = trackColors(track);
              const isCustomTrack = !DEFAULT_TRACK_IDS.has(track.id);
              return (
                <div
                  key={track.id}
                  title={track.label}
                  className={`${trackHeightClass(track.type)} group/gutter border-b border-white/[0.04] px-1 flex items-center justify-center gap-0.5 relative`}
                >
                  <span className={`w-1 h-2.5 rounded-full shrink-0 ${palette.dot} opacity-75`} />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleTrackFlag(track.id, 'hidden');
                    }}
                    aria-label={`${track.hidden ? 'Show' : 'Hide'} ${track.label} track`}
                    className={`p-0.5 rounded cursor-pointer ${
                      track.hidden ? 'text-rose-400' : 'text-slate-500 hover:text-slate-200'
                    }`}
                  >
                    {track.hidden ? <EyeOff className="w-2.5 h-2.5" /> : <Eye className="w-2.5 h-2.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleTrackFlag(track.id, 'muted');
                    }}
                    aria-label={`${track.muted ? 'Unmute' : 'Mute'} ${track.label} track`}
                    className={`p-0.5 rounded cursor-pointer ${
                      track.muted ? 'text-amber-400' : 'text-slate-500 hover:text-slate-200'
                    }`}
                  >
                    {track.muted ? <VolumeX className="w-2.5 h-2.5" /> : <Volume2 className="w-2.5 h-2.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleTrackFlag(track.id, 'locked');
                    }}
                    aria-label={`${track.locked ? 'Unlock' : 'Lock'} ${track.label} track`}
                    className={`hidden sm:inline-flex p-0.5 rounded cursor-pointer ${
                      track.locked ? 'text-[#00C4CC]' : 'text-slate-500 hover:text-slate-200'
                    }`}
                  >
                    {track.locked ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
                  </button>
                  {isCustomTrack && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveTrack(track.id);
                      }}
                      aria-label={`Remove ${track.label}`}
                      title={`Remove ${track.label}`}
                      className="opacity-0 group-hover/gutter:opacity-100 focus:opacity-100 absolute right-0 top-0 p-0.5 text-slate-500 hover:text-rose-400 cursor-pointer"
                    >
                      <X className="w-2 h-2" />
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
              className="h-5 sticky top-0 z-10 bg-[#131418] border-b border-white/[0.05] cursor-ew-resize relative"
            >
              {ticks.map((tick) => (
                <div
                  key={tick.time}
                  style={{ left: `${tick.time * pixelsPerSecond}px` }}
                  className="absolute bottom-0 flex flex-col items-start pointer-events-none"
                >
                  {tick.label && (
                    <span
                      className={`font-mono-num text-[9px] text-slate-500 leading-none mb-0.5 ${
                        tick.time === 0 ? 'pl-3' : '-translate-x-1/2 pl-2'
                      }`}
                    >
                      {tick.label}
                    </span>
                  )}
                  <div
                    className={`w-px ${
                      tick.major ? 'h-2 bg-white/25' : 'h-1 bg-white/10'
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
                  className="absolute bottom-0.5 -translate-x-1/2 w-1.5 h-1.5 rotate-45 bg-[#00C4CC] pointer-events-none"
                />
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
                  className={`${trackHeightClass(track.type)} border-b border-white/[0.04] relative transition-colors ${
                    dragHoverTrackId === track.id
                      ? 'bg-[#00C4CC]/10'
                      : track.type === 'main'
                        ? 'bg-[#14161B]/60'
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
                          className={`absolute top-0.5 bottom-0.5 rounded-[5px] overflow-hidden cursor-grab active:cursor-grabbing border transition-shadow ${palette.bg} ${
                            isSelected
                              ? 'ring-2 ring-white border-white z-10 shadow-md'
                              : clip.groupId
                                ? 'border-[#00C4CC]/60'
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
                                  className="flex-1 bg-[#00C4CC] rounded-t-xs"
                                  style={{ height: `${Math.max(12, Math.round(amp * 100))}%` }}
                                />
                              ))}
                            </div>
                          )}

                          {/* Clip Label */}
                          <div className="relative z-[1] px-2 py-0.5 flex items-center justify-between gap-1 pointer-events-none bg-gradient-to-b from-black/55 to-transparent">
                            <span className={`text-[10px] font-medium truncate drop-shadow flex items-center gap-1 ${palette.text}`}>
                              {clip.groupId && (
                                <Link2 className="w-2.5 h-2.5 text-[#00C4CC] shrink-0" />
                              )}
                              {clip.trackType === 'effect' && (
                                <Sparkles className="w-2.5 h-2.5 inline shrink-0" />
                              )}
                              <span className="truncate">{clip.textStyle?.text || clip.name}</span>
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
                              isSelected ? 'bg-white text-[#080B0D]' : 'bg-white/10 hover:bg-white/35'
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
                              isSelected ? 'bg-white text-[#080B0D]' : 'bg-white/10 hover:bg-white/35'
                            }`}
                          >
                            <span className="w-px h-2.5 rounded-full bg-current opacity-80" />
                          </button>
                        </div>

                        {/* CapCut Desktop Main-Track Transition Connector Badge */}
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
                            className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 z-[12] w-3.5 h-3.5 rounded-sm border flex items-center justify-center text-[8px] font-bold cursor-pointer transition-colors ${
                              clip.transitionIn !== 'none'
                                ? 'bg-[#00C4CC] border-white text-[#080B0D]'
                                : 'bg-[#252832] border-white/35 text-slate-200 hover:border-[#00C4CC]'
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

            {/* CapCut Desktop White Pentagon Playhead */}
            <div
              data-testid="playhead-line"
              style={{ left: `${playheadTime * pixelsPerSecond}px` }}
              className="absolute top-0 bottom-0 w-px bg-white pointer-events-none z-20 shadow-[0_0_6px_rgba(0,0,0,0.9)]"
            >
              <div
                className="w-2.5 h-3 -translate-x-[4.5px] bg-white shadow"
                style={{ clipPath: 'polygon(0 0, 100% 0, 100% 62%, 50% 100%, 0 62%)' }}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
