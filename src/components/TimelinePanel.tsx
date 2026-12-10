import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  Film,
  FlipHorizontal2,
  Layers,
  Link2,
  Link2Off,
  Lock,
  Magnet,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Music,
  Plus,
  Scissors,
  Sparkles,
  Square,
  Trash2,
  Type,
  Unlock,
  Volume2,
  VolumeX,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  EffectPresetId,
  MediaAsset,
  ProjectDocument,
  StickerConfig,
  StockVideoHit,
  TextStyle,
  TimelineClip,
  TimelineMarker,
  TimelineTrack,
  TrackType,
} from '../types/editor';
import { getAllClipKeyframeTimes } from '../utils/keyframes';
import { formatTimecode, generateRulerTicks } from '../utils/timecode';
import { canClipMoveToTrack, collectSnapTargets, snapTime } from '../utils/timeline';
import { Tooltip } from './ui/Tooltip';

interface TimelinePanelProps {
  project: ProjectDocument;
  playheadTime: number;
  totalDuration: number;
  canUndo?: boolean;
  canRedo?: boolean;
  pixelsPerSecond: number;
  snapEnabled: boolean;
  rippleMode: boolean;
  selectedClipIds: string[];
  mediaMap: Map<string, MediaAsset>;
  heightPx?: number;
  onUndo?: () => void;
  onRedo?: () => void;
  onChangeZoom: (pxPerSec: number) => void;
  onToggleSnap: () => void;
  onToggleRippleMode: () => void;
  onSeek: (time: number) => void;
  onSelectClip: (clipId: string | null, additive?: boolean) => void;
  onSelectClipIds?: (clipIds: string[]) => void;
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
  onBeginClipGesture?: () => void;
  onCommitClipGesture?: () => void;
  onMoveClip: (
    clipId: string,
    newStartTime: number,
    targetTrackId?: string,
    targetTrackType?: TrackType
  ) => void;
  onTrimClip: (clipId: string, edge: 'left' | 'right', deltaSeconds: number) => void;
  onOpenContextMenu: (e: React.MouseEvent, clip: TimelineClip) => void;
  onImportFiles?: (files: FileList) => Promise<void>;
  onDropStockHit?: (hit: StockVideoHit, trackType: 'main' | 'overlay', time: number) => void;
  onDropAssetId?: (assetId: string, trackType: TrackType, time: number) => void;
  onDropTextPreset?: (style: Partial<TextStyle>, label: string, time: number) => void;
  onDropSticker?: (sticker: StickerConfig, time: number) => void;
  onDropEffect?: (effectId: EffectPresetId, label: string, time: number) => void;
  onQuickAddText?: () => void;
  onQuickAddAudio?: () => void;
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
  pixelsPerSecond,
  snapEnabled,
  rippleMode,
  selectedClipIds,
  mediaMap,
  heightPx,
  onChangeZoom,
  onToggleSnap,
  onToggleRippleMode,
  onSeek,
  onSelectClip,
  onSelectClipIds,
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
  onBeginClipGesture,
  onCommitClipGesture,
  onMoveClip,
  onTrimClip,
  onOpenContextMenu,
  onImportFiles,
  onDropStockHit,
  onDropAssetId,
  onDropTextPreset,
  onDropSticker,
  onDropEffect,
  onQuickAddText,
  onQuickAddAudio,
  isRecordingVo = false,
  onQuickToggleRecordVo,
  onAddMarkerAtPlayhead,
  onSelectMarker,
}) => {
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const tracksSurfaceRef = useRef<HTMLDivElement | null>(null);
  const playheadDomRef = useRef<HTMLDivElement | null>(null);
  const scrubbingRef = useRef(false);
  const scrubRafRef = useRef<number>(0);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const addTrackMenuRef = useRef<HTMLDivElement | null>(null);

  const [viewportWidth, setViewportWidth] = useState(960);
  const [dragHoverTrackId, setDragHoverTrackId] = useState<string | null>(null);
  const [filesDragOver, setFilesDragOver] = useState(false);
  const [revealExtraTracks, setRevealExtraTracks] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [addTrackOpen, setAddTrackOpen] = useState(false);
  const [scrubTooltipTime, setScrubTooltipTime] = useState<number | null>(null);
  const [snapGuideTime, setSnapGuideTime] = useState<number | null>(null);
  const [marqueeBox, setMarqueeBox] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  const selectedSet = useMemo(() => new Set(selectedClipIds), [selectedClipIds]);
  const hasSelection = selectedClipIds.length > 0;
  const canGroup = selectedClipIds.length >= 2;
  const canUngroup = useMemo(
    () => project.clips.some((c) => selectedSet.has(c.id) && Boolean(c.groupId)),
    [project.clips, selectedSet]
  );

  useEffect(() => {
    const el = scrollAreaRef.current;
    if (!el) return;
    const measure = () => setViewportWidth(Math.max(320, el.clientWidth));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!moreMenuOpen && !addTrackOpen) return;
    const onDown = (e: PointerEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
      if (addTrackMenuRef.current && !addTrackMenuRef.current.contains(e.target as Node)) {
        setAddTrackOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [moreMenuOpen, addTrackOpen]);

  // Smooth rAF-driven playhead translateX positioning
  useEffect(() => {
    let raf = 0;
    raf = requestAnimationFrame(() => {
      if (playheadDomRef.current) {
        playheadDomRef.current.style.transform = `translateX(${playheadTime * pixelsPerSecond}px)`;
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [playheadTime, pixelsPerSecond]);

  const sortedTracks = useMemo(
    () => [...project.tracks].sort((a, b) => a.order - b.order),
    [project.tracks]
  );

  // Show intuitive 3-tier Clipchamp tracks by default (Text prompt above Main + Main + Audio prompt below);
  // Effect & Overlay expand automatically when occupied, dragged over, or revealed.
  const visibleTracks = useMemo(() => {
    const occupiedIds = new Set(project.clips.map((c) => c.trackId));
    return sortedTracks.filter((t) => {
      if (t.type === 'text' || t.type === 'main' || t.type === 'audio') return true;
      if (!DEFAULT_TRACK_IDS.has(t.id)) return true;
      if (occupiedIds.has(t.id)) return true;
      return revealExtraTracks || filesDragOver;
    });
  }, [sortedTracks, project.clips, revealExtraTracks, filesDragOver]);

  const hiddenExtraCount = sortedTracks.length - visibleTracks.length;

  const usableTrackViewportW = Math.max(260, viewportWidth - 64);
  const minTimeForViewport = Math.ceil(usableTrackViewportW / Math.max(12, pixelsPerSecond));
  const surfaceSeconds = Math.max(
    minTimeForViewport,
    Math.ceil(totalDuration + usableTrackViewportW / Math.max(12, pixelsPerSecond))
  );

  const ticks = useMemo(
    () => generateRulerTicks(surfaceSeconds, pixelsPerSecond),
    [surfaceSeconds, pixelsPerSecond]
  );

  const timelineWidthPx = useMemo(() => {
    const lastClipPx = Math.ceil(totalDuration * pixelsPerSecond);
    return Math.max(usableTrackViewportW, lastClipPx + usableTrackViewportW);
  }, [usableTrackViewportW, totalDuration, pixelsPerSecond]);

  const hasAudioClip = project.clips.some((c) => c.trackType === 'audio');

  const computeTimeAtClientX = useCallback(
    (clientX: number) => {
      const el = rulerRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      const x = Math.max(0, clientX - rect.left);
      return Number((x / pixelsPerSecond).toFixed(3));
    },
    [pixelsPerSecond]
  );

  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubbingRef.current = true;
    const t = computeTimeAtClientX(e.clientX);
    if (t !== null) {
      setScrubTooltipTime(t);
      onSeek(t);
    }
  };

  const handleRulerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    const cx = e.clientX;
    if (scrubRafRef.current) cancelAnimationFrame(scrubRafRef.current);
    scrubRafRef.current = requestAnimationFrame(() => {
      const t = computeTimeAtClientX(cx);
      if (t !== null) {
        setScrubTooltipTime(t);
        onSeek(t);
      }
    });
  };

  const handleRulerPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (scrubRafRef.current) {
      cancelAnimationFrame(scrubRafRef.current);
      scrubRafRef.current = 0;
    }
    if (scrubbingRef.current) {
      const t = computeTimeAtClientX(e.clientX);
      if (t !== null) onSeek(t);
    }
    scrubbingRef.current = false;
    setScrubTooltipTime(null);
  };

  const handleTimelineWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 10 : -10;
      const next = Math.max(18, Math.min(160, pixelsPerSecond + delta));
      onChangeZoom(next);
    }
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

    onBeginClipGesture?.();

    const startX = e.clientX;
    const initialStart = clip.startTime;
    let prevDeltaSec = 0;
    let rafId = 0;
    let didMove = false;

    const snapTargets = collectSnapTargets(
      project.clips,
      clip.id,
      playheadTime,
      project.beatMarkers,
      project.markers
    );

    const applyMove = (evClientX: number, evClientY: number) => {
      const dx = evClientX - startX;
      if (Math.abs(dx) > 1) didMove = true;
      const deltaSec = dx / pixelsPerSecond;
      if (mode === 'move') {
        const candidateStart = Math.max(0, initialStart + deltaSec);
        const snapped = snapTime(candidateStart, snapTargets, 12 / pixelsPerSecond, snapEnabled);
        const didSnap = snapEnabled && Math.abs(snapped - candidateStart) > 0.001;
        setSnapGuideTime(didSnap ? snapped : null);

        let targetTrackId = clip.trackId;
        let targetTrackType = clip.trackType;

        const els = document.elementsFromPoint(evClientX, evClientY);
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
        onMoveClip(clip.id, candidateStart, targetTrackId, targetTrackType);
      } else if (mode === 'trim-left') {
        const step = deltaSec - prevDeltaSec;
        prevDeltaSec = deltaSec;
        if (Math.abs(step) > 0.0001) {
          didMove = true;
          onTrimClip(clip.id, 'left', step);
        }
      } else {
        const step = deltaSec - prevDeltaSec;
        prevDeltaSec = deltaSec;
        if (Math.abs(step) > 0.0001) {
          didMove = true;
          onTrimClip(clip.id, 'right', step);
        }
      }
    };

    const onMove = (ev: PointerEvent) => {
      const cx = ev.clientX;
      const cy = ev.clientY;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => applyMove(cx, cy));
    };

    const onUp = (ev: PointerEvent) => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        applyMove(ev.clientX, ev.clientY);
      }
      setDragHoverTrackId(null);
      setSnapGuideTime(null);
      if (didMove) {
        onCommitClipGesture?.();
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Marquee selection on empty lane space
  const handleLaneBackgroundPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !tracksSurfaceRef.current) return;
    const rect = tracksSurfaceRef.current.getBoundingClientRect();
    const startX = e.clientX - rect.left;
    const startY = e.clientY - rect.top;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      const curX = ev.clientX - rect.left;
      const curY = ev.clientY - rect.top;
      if (Math.abs(curX - startX) > 6 || Math.abs(curY - startY) > 6) {
        moved = true;
        const left = Math.min(startX, curX);
        const top = Math.min(startY, curY);
        const width = Math.abs(curX - startX);
        const height = Math.abs(curY - startY);
        setMarqueeBox({ left, top, width, height });

        const boxScreenLeft = rect.left + left;
        const boxScreenRight = boxScreenLeft + width;
        const boxScreenTop = rect.top + top;
        const boxScreenBottom = boxScreenTop + height;
        const hits: string[] = [];
        const clipNodes = tracksSurfaceRef.current?.querySelectorAll<HTMLElement>('[data-clip-id]');
        clipNodes?.forEach((node) => {
          const cr = node.getBoundingClientRect();
          const intersects =
            cr.left < boxScreenRight &&
            cr.right > boxScreenLeft &&
            cr.top < boxScreenBottom &&
            cr.bottom > boxScreenTop;
          if (intersects && node.dataset.clipId) {
            hits.push(node.dataset.clipId);
          }
        });
        if (onSelectClipIds) onSelectClipIds(hits);
        else onSelectClip(hits[hits.length - 1] ?? null, false);
      }
    };

    const onUp = () => {
      if (!moved) {
        onSelectClip(null);
      }
      setMarqueeBox(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleFitZoom = () => {
    const dur = Math.max(6, totalDuration);
    const targetPx = Math.max(20, Math.min(140, Math.floor((usableTrackViewportW - 40) / dur)));
    onChangeZoom(targetPx);
  };

  const handleDropOnTimeline = (e: React.DragEvent<HTMLDivElement>, fallbackTrackType?: TrackType) => {
    setFilesDragOver(false);
    setDragHoverTrackId(null);

    if (onImportFiles && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      e.preventDefault();
      void onImportFiles(e.dataTransfer.files);
      return;
    }

    const rulerRect = rulerRef.current?.getBoundingClientRect();
    const dropTime = rulerRect
      ? Math.max(0, Number(((e.clientX - rulerRect.left) / pixelsPerSecond).toFixed(2)))
      : playheadTime;

    const stockJson = e.dataTransfer.getData('application/x-touchcut-stock');
    if (stockJson && onDropStockHit) {
      e.preventDefault();
      try {
        const hit = JSON.parse(stockJson) as StockVideoHit;
        onDropStockHit(hit, fallbackTrackType === 'overlay' ? 'overlay' : 'main', dropTime);
      } catch {
        // ignore invalid payload
      }
      return;
    }

    const mediaId = e.dataTransfer.getData('application/x-touchcut-media');
    if (mediaId && onDropAssetId) {
      e.preventDefault();
      onDropAssetId(mediaId, fallbackTrackType || 'main', dropTime);
      return;
    }

    const textJson = e.dataTransfer.getData('application/x-touchcut-text');
    if (textJson && onDropTextPreset) {
      e.preventDefault();
      try {
        const parsed = JSON.parse(textJson) as { style: Partial<TextStyle>; label: string };
        onDropTextPreset(parsed.style, parsed.label, dropTime);
      } catch {
        // ignore
      }
      return;
    }

    const stickerJson = e.dataTransfer.getData('application/x-touchcut-sticker');
    if (stickerJson && onDropSticker) {
      e.preventDefault();
      try {
        const sticker = JSON.parse(stickerJson) as StickerConfig;
        onDropSticker(sticker, dropTime);
      } catch {
        // ignore
      }
      return;
    }

    const fxJson = e.dataTransfer.getData('application/x-touchcut-effect');
    if (fxJson && onDropEffect) {
      e.preventDefault();
      try {
        const parsed = JSON.parse(fxJson) as { id: EffectPresetId; label: string };
        onDropEffect(parsed.id, parsed.label, dropTime);
      } catch {
        // ignore
      }
    }
  };

  const trackMeta = (track: TimelineTrack) => {
    switch (track.type) {
      case 'text':
        return {
          bg: 'bg-[#2B2118]',
          text: 'text-[#FDE68A]',
          icon: <Type className="w-3.5 h-3.5 text-[#F59E0B]" />,
          short: 'Text',
        };
      case 'effect':
        return {
          bg: 'bg-[#241C33]',
          text: 'text-[#DDD6FE]',
          icon: <Sparkles className="w-3.5 h-3.5 text-[#A78BFA]" />,
          short: 'Effects',
        };
      case 'overlay':
        return {
          bg: 'bg-[#172636]',
          text: 'text-[#BAE6FD]',
          icon: <Layers className="w-3.5 h-3.5 text-[#38BDF8]" />,
          short: track.label || 'Overlay',
        };
      case 'audio':
        return {
          bg: 'bg-[#122628]',
          text: 'text-[#99F6E4]',
          icon: <Music className="w-3.5 h-3.5 text-[#19D3E0]" />,
          short: track.label || 'Audio',
        };
      default:
        return {
          bg: 'bg-[#202026]',
          text: 'text-[#F2F2F3]',
          icon: <Film className="w-3.5 h-3.5 text-[#A0A0A8]" />,
          short: 'Main',
        };
    }
  };

  const trackHeightClass = (type: TimelineTrack['type']) => {
    if (type === 'main') return 'h-[62px]';
    if (type === 'audio') return 'h-[40px]';
    return 'h-[34px]';
  };

  return (
    <section
      aria-label="Multi-track timeline"
      style={heightPx ? { height: `${heightPx}px` } : undefined}
      className={`${
        heightPx ? '' : 'h-[208px] sm:h-[220px] lg:h-[236px]'
      } shrink-0 bg-[#101013] border-t border-[#25252B] flex flex-col min-h-0 select-none overflow-hidden`}
    >
      {/* Simplified Clipchamp-Style Timeline Toolbar */}
      <div className="h-9 shrink-0 px-2.5 lg:px-4 border-b border-[#25252B] bg-[#141417] flex items-center justify-between gap-2">
        {/* Left: Core Cut Actions (Split, Delete, Duplicate, Auto Sync, More ⋯) */}
        <div className="flex items-center gap-1 shrink-0 min-w-0">
          <Tooltip label="Split at Playhead" shortcut="S">
            <button
              type="button"
              onClick={onSplitAtPlayhead}
              aria-label="Split at playhead"
              className="h-7 px-2.5 rounded-[6px] hover:bg-[#222228] text-[12px] font-medium text-[#F2F2F3] flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              <Scissors className="w-3.5 h-3.5 text-[#19D3E0]" />
              <span>Split</span>
            </button>
          </Tooltip>

          <Tooltip label={rippleMode ? 'Ripple Delete' : 'Delete'} shortcut="Del">
            <button
              type="button"
              onClick={onDeleteSelected}
              disabled={!hasSelection}
              aria-label="Delete clip"
              className="h-7 w-7 rounded-[6px] text-[#A0A0A8] hover:text-[#FF4D4F] hover:bg-[#222228] disabled:opacity-35 flex items-center justify-center transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </Tooltip>

          <Tooltip label="Duplicate" shortcut="Ctrl+D">
            <button
              type="button"
              onClick={onDuplicateSelected}
              disabled={!hasSelection}
              aria-label="Duplicate clip"
              className="h-7 w-7 rounded-[6px] text-[#A0A0A8] hover:text-[#F2F2F3] hover:bg-[#222228] disabled:opacity-35 flex items-center justify-center transition-colors cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
          </Tooltip>

          {/* Auto Sync when audio clips exist */}
          {hasAudioClip && (
            <Tooltip label="Auto-Sync Video Cuts to Audio Beats">
              <button
                type="button"
                onClick={onAutoSync}
                aria-label="Auto Sync Audio Beats"
                data-testid="auto-sync-btn"
                className={`h-7 px-2.5 rounded-[6px] text-[12px] font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                  project.beatMarkers.length > 0
                    ? 'bg-[#19D3E0]/15 text-[#19D3E0] border border-[#19D3E0]/40'
                    : 'bg-[#222228] text-[#F2F2F3] hover:bg-[#2A2A32]'
                }`}
              >
                <Wand2 className="w-3.5 h-3.5 text-[#19D3E0]" />
                <span className="hidden sm:inline">Auto Sync</span>
              </button>
            </Tooltip>
          )}

          {/* Clean Overflow Menu (⋯) for secondary actions */}
          <div className="relative" ref={moreMenuRef}>
            <Tooltip label="More Timeline Actions">
              <button
                type="button"
                onClick={() => setMoreMenuOpen((o) => !o)}
                aria-label="More timeline tools"
                aria-expanded={moreMenuOpen}
                className={`h-7 w-7 rounded-[6px] flex items-center justify-center transition-colors cursor-pointer ${
                  isRecordingVo
                    ? 'bg-[#FF4D4F] text-white'
                    : 'text-[#A0A0A8] hover:text-[#F2F2F3] hover:bg-[#222228]'
                }`}
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>
            </Tooltip>

            {moreMenuOpen && (
              <div
                role="menu"
                className="absolute left-0 bottom-9 w-56 rounded-[9px] bg-[#1E1E24] border border-[#2C2C34] p-1.5 shadow-2xl z-50"
              >
                {hasSelection && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onFlipSelected();
                    }}
                    className="w-full px-2.5 py-1.5 rounded-[6px] text-left text-[12px] text-[#F2F2F3] hover:bg-[#2A2A32] flex items-center gap-2 cursor-pointer"
                  >
                    <FlipHorizontal2 className="w-3.5 h-3.5 text-[#19D3E0]" />
                    <span>Flip Horizontal</span>
                  </button>
                )}
                {(canGroup || canUngroup) && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      if (canUngroup) onUngroupSelected();
                      else onGroupSelected();
                    }}
                    className="w-full px-2.5 py-1.5 rounded-[6px] text-left text-[12px] text-[#F2F2F3] hover:bg-[#2A2A32] flex items-center gap-2 cursor-pointer"
                  >
                    {canUngroup ? (
                      <Link2Off className="w-3.5 h-3.5 text-[#19D3E0]" />
                    ) : (
                      <Link2 className="w-3.5 h-3.5 text-[#19D3E0]" />
                    )}
                    <span>{canUngroup ? 'Unlink Grouped Clips' : 'Link Selected Clips'}</span>
                  </button>
                )}
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={rippleMode}
                  onClick={() => {
                    onToggleRippleMode();
                    setMoreMenuOpen(false);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-[6px] text-left text-[12px] text-[#F2F2F3] hover:bg-[#2A2A32] flex items-center justify-between cursor-pointer"
                >
                  <span>Ripple Delete Mode</span>
                  <span className={`w-2 h-2 rounded-full ${rippleMode ? 'bg-[#19D3E0]' : 'bg-[#3F3F46]'}`} />
                </button>
                {onAddMarkerAtPlayhead && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onAddMarkerAtPlayhead();
                    }}
                    className="w-full px-2.5 py-1.5 rounded-[6px] text-left text-[12px] text-[#F2F2F3] hover:bg-[#2A2A32] flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Bookmark className="w-3.5 h-3.5 text-[#F59E0B]" />
                      <span>Add Marker</span>
                    </span>
                    <span className="text-[11px] text-[#A0A0A8]">M</span>
                  </button>
                )}
                {onQuickToggleRecordVo && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onQuickToggleRecordVo();
                    }}
                    className="w-full px-2.5 py-1.5 rounded-[6px] text-left text-[12px] text-[#F2F2F3] hover:bg-[#2A2A32] flex items-center gap-2 cursor-pointer"
                  >
                    {isRecordingVo ? (
                      <Square className="w-3.5 h-3.5 text-[#FF4D4F] fill-current" />
                    ) : (
                      <span className="w-2.5 h-2.5 rounded-full bg-[#FF4D4F] mx-0.5" />
                    )}
                    <span>{isRecordingVo ? 'Stop Voiceover' : 'Record Voiceover'}</span>
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onCompactMain();
                  }}
                  className="w-full px-2.5 py-1.5 rounded-[6px] text-left text-[12px] text-[#F2F2F3] hover:bg-[#2A2A32] flex items-center gap-2 cursor-pointer"
                >
                  <Minimize2 className="w-3.5 h-3.5 text-[#19D3E0]" />
                  <span>Close Gaps on Main</span>
                </button>
                <div className="my-1 border-t border-[#2C2C34]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onAddTrack('overlay');
                  }}
                  className="w-full px-2.5 py-1.5 rounded-[6px] text-left text-[12px] text-[#F2F2F3] hover:bg-[#2A2A32] flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[#19D3E0]" />
                  <span>Add Video Track</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onAddTrack('audio');
                  }}
                  className="w-full px-2.5 py-1.5 rounded-[6px] text-left text-[12px] text-[#F2F2F3] hover:bg-[#2A2A32] flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[#19D3E0]" />
                  <span>Add Audio Track</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right: Snap | Zoom Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <Tooltip label="Magnetic Snap">
            <button
              type="button"
              onClick={onToggleSnap}
              aria-label="Toggle magnetic snap"
              aria-pressed={snapEnabled}
              className={`h-7 w-7 rounded-[6px] flex items-center justify-center transition-colors cursor-pointer ${
                snapEnabled
                  ? 'bg-[#19D3E0]/15 text-[#19D3E0] border border-[#19D3E0]/40'
                  : 'text-[#A0A0A8] hover:text-[#F2F2F3] hover:bg-[#222228]'
              }`}
            >
              <Magnet className="w-3.5 h-3.5" />
            </button>
          </Tooltip>

          <span className="hidden sm:block h-4 w-px bg-[#25252B] mx-0.5" aria-hidden="true" />

          <div className="hidden sm:flex items-center gap-1">
            <Tooltip label="Zoom Out Timeline" shortcut="-">
              <button
                type="button"
                onClick={() => onChangeZoom(Math.max(18, pixelsPerSecond - 12))}
                aria-label="Zoom out timeline"
                className="w-6 h-6 flex items-center justify-center rounded-[5px] text-[#A0A0A8] hover:text-[#F2F2F3] hover:bg-[#222228] cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
            </Tooltip>
            <input
              type="range"
              aria-label="Timeline zoom"
              min={18}
              max={160}
              value={pixelsPerSecond}
              onChange={(e) => onChangeZoom(Number(e.target.value))}
              className="w-20 tc-range"
            />
            <Tooltip label="Zoom In Timeline" shortcut="+">
              <button
                type="button"
                onClick={() => onChangeZoom(Math.min(160, pixelsPerSecond + 12))}
                aria-label="Zoom in timeline"
                className="w-6 h-6 flex items-center justify-center rounded-[5px] text-[#A0A0A8] hover:text-[#F2F2F3] hover:bg-[#222228] cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </Tooltip>
            <Tooltip label="Fit Timeline to Width">
              <button
                type="button"
                onClick={handleFitZoom}
                aria-label="Fit timeline to width"
                className="w-6 h-6 flex items-center justify-center rounded-[5px] text-[#A0A0A8] hover:text-[#F2F2F3] hover:bg-[#222228] cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </Tooltip>
          </div>
        </div>
      </div>

      {/* Scrollable Multi-Track Canvas */}
      <div
        ref={scrollAreaRef}
        onWheel={handleTimelineWheel}
        onDragOver={(e) => {
          const types = Array.from(e.dataTransfer.types);
          const hasSupportedDrag = types.some(
            (t) => t === 'Files' || t.startsWith('application/x-touchcut-')
          );
          if (hasSupportedDrag) {
            e.preventDefault();
            setFilesDragOver(true);
          }
        }}
        onDragLeave={() => setFilesDragOver(false)}
        onDrop={(e) => handleDropOnTimeline(e)}
        className={`flex-1 min-h-0 overflow-auto tc-scroll relative bg-[#101013] ${
          filesDragOver ? 'ring-1 ring-inset ring-[#19D3E0]' : ''
        }`}
      >
        <div className="flex min-h-full" style={{ width: `${timelineWidthPx + 64}px` }}>
          {/* Sticky 64px Track Gutter */}
          <div className="w-16 shrink-0 sticky left-0 z-20 bg-[#141417] border-r border-[#25252B]">
            {/* Top Ruler Corner with + Add Track Menu */}
            <div className="h-6 border-b border-[#25252B] px-1.5 flex items-center justify-between relative" ref={addTrackMenuRef}>
              <span className="text-[10px] font-medium text-[#A0A0A8] uppercase tracking-wider">Tracks</span>
              <Tooltip label="Add or Reveal Track">
                <button
                  type="button"
                  onClick={() => setAddTrackOpen((o) => !o)}
                  aria-label="Add track"
                  className="w-4 h-4 rounded-[4px] bg-[#222228] hover:bg-[#2C2C34] text-[#A0A0A8] hover:text-[#19D3E0] flex items-center justify-center cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </Tooltip>

              {addTrackOpen && (
                <div
                  role="menu"
                  className="absolute left-1 top-6 w-44 rounded-[8px] bg-[#1E1E24] border border-[#2C2C34] p-1 shadow-2xl z-50"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setAddTrackOpen(false);
                      onAddTrack('overlay');
                    }}
                    className="w-full px-2 py-1.5 rounded-[6px] text-left text-[11px] text-[#F2F2F3] hover:bg-[#2A2A32] flex items-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-3 h-3 text-[#19D3E0]" />
                    <span>Add Video Track</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddTrackOpen(false);
                      onAddTrack('audio');
                    }}
                    className="w-full px-2 py-1.5 rounded-[6px] text-left text-[11px] text-[#F2F2F3] hover:bg-[#2A2A32] flex items-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-3 h-3 text-[#19D3E0]" />
                    <span>Add Audio Track</span>
                  </button>
                  {hiddenExtraCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setAddTrackOpen(false);
                        setRevealExtraTracks(true);
                      }}
                      className="w-full px-2 py-1.5 rounded-[6px] text-left text-[11px] text-[#19D3E0] hover:bg-[#2A2A32] flex items-center gap-2 cursor-pointer"
                    >
                      <ChevronDown className="w-3 h-3" />
                      <span>Show FX & Overlay</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {visibleTracks.map((track) => {
              const meta = trackMeta(track);
              const isCustomTrack = !DEFAULT_TRACK_IDS.has(track.id);
              const hasActiveFlag = track.hidden || track.muted || track.locked;
              return (
                <div
                  key={track.id}
                  title={track.label}
                  className={`${trackHeightClass(track.type)} group/gutter border-b border-[#25252B]/60 px-1.5 flex flex-col items-center justify-center relative`}
                >
                  <div
                    className={`flex flex-col items-center justify-center gap-0.5 ${
                      hasActiveFlag ? 'hidden' : 'group-hover/gutter:hidden'
                    }`}
                  >
                    {meta.icon}
                    <span className="text-[10px] text-[#A0A0A8] leading-none truncate max-w-[52px]">
                      {meta.short}
                    </span>
                  </div>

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
                      className={`p-0.5 rounded-[4px] cursor-pointer ${
                        track.hidden ? 'text-[#FF4D4F]' : 'text-[#A0A0A8] hover:text-[#F2F2F3]'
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
                      className={`p-0.5 rounded-[4px] cursor-pointer ${
                        track.muted ? 'text-amber-400' : 'text-[#A0A0A8] hover:text-[#F2F2F3]'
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
                      className={`p-0.5 rounded-[4px] cursor-pointer ${
                        track.locked ? 'text-[#19D3E0]' : 'text-[#A0A0A8] hover:text-[#F2F2F3]'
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
                      className="opacity-0 group-hover/gutter:opacity-100 focus:opacity-100 absolute right-0.5 top-0.5 p-0.5 text-[#A0A0A8] hover:text-[#FF4D4F] cursor-pointer"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Tracks & Ruler Surface */}
          <div
            ref={tracksSurfaceRef}
            onPointerDown={handleLaneBackgroundPointerDown}
            className="relative flex-1"
            style={{ width: `${timelineWidthPx}px` }}
          >
            {/* Sticky Time Ruler */}
            <div
              ref={rulerRef}
              data-testid="timeline-ruler"
              onPointerDown={(e) => {
                e.stopPropagation();
                handleRulerPointerDown(e);
              }}
              onPointerMove={handleRulerPointerMove}
              onPointerUp={handleRulerPointerUp}
              onPointerCancel={handleRulerPointerUp}
              className="h-6 sticky top-0 z-10 bg-[#141417] border-b border-[#25252B] cursor-ew-resize relative"
            >
              {ticks.map((tick) => (
                <div
                  key={tick.time}
                  style={{ left: `${tick.time * pixelsPerSecond}px` }}
                  className="absolute bottom-0 flex flex-col items-start pointer-events-none"
                >
                  {tick.label && (
                    <span
                      className={`tabular-nums text-[10px] text-[#A0A0A8] leading-none mb-0.5 ${
                        tick.time === 0 ? 'pl-1' : '-translate-x-1/2'
                      }`}
                    >
                      {tick.label}
                    </span>
                  )}
                  <div
                    className={`w-px ${
                      tick.major ? 'h-2 bg-[#A0A0A8]/45' : 'h-1 bg-[#2C2C34]'
                    }`}
                  />
                </div>
              ))}

              {/* Subtle End-of-Edit Duration Pill on Ruler */}
              {totalDuration > 0.1 && (
                <div
                  style={{ left: `${totalDuration * pixelsPerSecond}px` }}
                  className="pointer-events-none absolute top-0.5 -translate-x-1/2 px-1.5 py-0.5 rounded-[4px] bg-[#222228] border border-[#2C2C34] tabular-nums text-[10px] font-medium text-[#F2F2F3] leading-none"
                >
                  {totalDuration.toFixed(2)}s
                </div>
              )}

              {/* Detected Beat Markers */}
              {project.beatMarkers.map((beat, idx) => (
                <div
                  key={`${beat}-${idx}`}
                  style={{ left: `${beat * pixelsPerSecond}px` }}
                  title={`Beat at ${formatTimecode(beat)}`}
                  className="absolute bottom-0.5 -translate-x-1/2 w-1.5 h-1.5 rotate-45 bg-[#19D3E0] pointer-events-none"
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
                    className="w-2.5 h-2.5 rounded-t-[2px] border border-black/80"
                    style={{
                      backgroundColor: marker.color,
                      clipPath: 'polygon(0 0, 100% 0, 100% 65%, 50% 100%, 0 65%)',
                    }}
                  />
                </button>
              ))}
            </div>

            {/* Track Lanes */}
            {visibleTracks.map((track) => {
              const trackClips = project.clips
                .filter((c) => c.trackId === track.id)
                .sort((a, b) => a.startTime - b.startTime);
              const meta = trackMeta(track);
              const isEmptyLane = trackClips.length === 0;

              return (
                <div
                  key={track.id}
                  data-track-id={track.id}
                  data-track-type={track.type}
                  data-testid={`track-lane-${track.type}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragHoverTrackId(track.id);
                  }}
                  onDrop={(e) => {
                    e.stopPropagation();
                    handleDropOnTimeline(e, track.type);
                  }}
                  className={`${trackHeightClass(track.type)} border-b border-[#25252B]/60 relative transition-colors ${
                    dragHoverTrackId === track.id
                      ? 'bg-[#19D3E0]/10'
                      : track.type === 'main'
                        ? 'bg-[#101013]'
                        : 'bg-[#141417]/40'
                  } ${track.hidden ? 'opacity-40' : ''}`}
                >
                  {/* Friendly Clipchamp-Style Inline Prompts for Empty Primary Lanes */}
                  {isEmptyLane && track.type === 'text' && (
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => onQuickAddText?.()}
                      className="absolute left-2 top-1 bottom-1 right-6 rounded-[6px] border border-dashed border-[#2C2C34]/75 hover:border-[#19D3E0]/60 hover:bg-[#19D3E0]/5 px-3 flex items-center gap-2 text-[11px] text-[#A0A0A8] hover:text-[#F2F2F3] transition-colors cursor-pointer text-left"
                    >
                      <Type className="w-3.5 h-3.5 text-[#A0A0A8]" />
                      <span>+ Add text</span>
                    </button>
                  )}

                  {isEmptyLane && track.type === 'main' && (
                    <div className="pointer-events-none absolute left-2 top-1.5 bottom-1.5 right-6 rounded-[8px] border border-dashed border-[#2C2C34] bg-[#16161B]/60 px-4 flex items-center gap-2 text-[12px] text-[#A0A0A8]">
                      <Film className="w-4 h-4 text-[#19D3E0]" />
                      <span>Drag and drop video or images here to start editing</span>
                    </div>
                  )}

                  {isEmptyLane && track.type === 'audio' && (
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => onQuickAddAudio?.()}
                      className="absolute left-2 top-1 bottom-1 right-6 rounded-[6px] border border-dashed border-[#2C2C34]/75 hover:border-[#19D3E0]/60 hover:bg-[#19D3E0]/5 px-3 flex items-center gap-2 text-[11px] text-[#A0A0A8] hover:text-[#F2F2F3] transition-colors cursor-pointer text-left"
                    >
                      <Music className="w-3.5 h-3.5 text-[#A0A0A8]" />
                      <span>+ Add audio</span>
                    </button>
                  )}

                  {trackClips.map((clip, clipIndex) => {
                    const leftPx = clip.startTime * pixelsPerSecond;
                    const widthPx = Math.max(22, clip.duration * pixelsPerSecond);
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
                          data-clip-id={clip.id}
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
                          className={`group/clip absolute top-1 bottom-1 rounded-[8px] overflow-hidden cursor-grab active:cursor-grabbing border will-change-[left,width] ${meta.bg} ${
                            isSelected
                              ? 'ring-2 ring-[#19D3E0] border-[#19D3E0] z-10'
                              : clip.groupId
                                ? 'border-[#19D3E0]/55'
                                : 'border-[#2C2C34]'
                          }`}
                        >
                          {/* Continuous Filmstrip Thumbnails */}
                          {asset?.filmstrip && asset.filmstrip.length > 0 && (
                            <div className="absolute inset-0 flex opacity-95 pointer-events-none">
                              {asset.filmstrip.map((frame, i) => (
                                <img
                                  key={i}
                                  src={frame}
                                  alt=""
                                  draggable={false}
                                  referrerPolicy="no-referrer"
                                  className="h-full flex-1 object-cover min-w-0"
                                />
                              ))}
                            </div>
                          )}

                          {/* Waveform bars for audio clips */}
                          {clip.trackType === 'audio' && asset?.waveform && (
                            <div className="absolute inset-x-1.5 bottom-0.5 top-3 flex items-end gap-[1px] opacity-85 pointer-events-none">
                              {asset.waveform.slice(0, 64).map((amp, i) => (
                                <div
                                  key={i}
                                  className="flex-1 bg-[#19D3E0] rounded-t-[1px]"
                                  style={{ height: `${Math.max(12, Math.round(amp * 100))}%` }}
                                />
                              ))}
                            </div>
                          )}

                          {/* Subtle Top Label Overlay */}
                          <div className="relative z-[1] px-2.5 py-0.5 flex items-center justify-between gap-1 pointer-events-none bg-gradient-to-b from-black/65 to-transparent">
                            <span className={`text-[11px] font-medium truncate flex items-center gap-1 ${meta.text}`}>
                              {clip.groupId && (
                                <Link2 className="w-2.5 h-2.5 text-[#19D3E0] shrink-0" />
                              )}
                              {clip.reverse && (
                                <span className="px-1 rounded-[3px] bg-amber-500/85 text-[9px] font-bold text-[#0F0F11] shrink-0">
                                  REV
                                </span>
                              )}
                              {Math.abs((clip.speed || 1) - 1) > 0.05 && (
                                <span className="px-1 rounded-[3px] bg-[#19D3E0]/85 text-[9px] font-bold text-[#0F0F11] tabular-nums shrink-0">
                                  {(clip.speed || 1).toFixed(1)}x
                                </span>
                              )}
                              {clip.audioRole === 'voiceover' && (
                                <span className="px-1 rounded-[3px] bg-[#FF4D4F] text-[9px] font-bold text-white shrink-0">
                                  VO
                                </span>
                              )}
                              {clip.kenBurns && clip.kenBurns !== 'none' && (
                                <span className="px-1 rounded-[3px] bg-[#19D3E0] text-[9px] font-bold text-[#0F0F11] shrink-0">
                                  KB
                                </span>
                              )}
                              <span className="truncate drop-shadow">
                                {clip.docCard?.primaryText || clip.textStyle?.text || clip.sticker?.label || clip.name}
                              </span>
                            </span>
                            <span className="tabular-nums text-[10px] text-[#F2F2F3]/90 shrink-0 drop-shadow">
                              {clip.duration.toFixed(1)}s
                            </span>
                          </div>

                          {/* Keyframe Diamonds */}
                          {keyframeTimes.length > 0 && (
                            <div className="absolute inset-x-2 bottom-0.5 h-2 pointer-events-none z-[3]">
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

                          {/* Crisp Pill Left Trim Handle */}
                          <button
                            type="button"
                            aria-label={`Trim start of ${clip.name}`}
                            onPointerDown={(e) => startClipDrag(e, clip, 'trim-left', track.locked)}
                            className={`tc-trim-handle absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize z-[2] flex items-center justify-center transition-colors ${
                              isSelected
                                ? 'bg-[#19D3E0] text-[#0F0F11]'
                                : 'bg-black/25 hover:bg-white/35 text-white/80 opacity-0 group-hover/clip:opacity-100'
                            }`}
                          >
                            <span className="w-[2px] h-4 rounded-full bg-current opacity-90" />
                          </button>

                          {/* Crisp Pill Right Trim Handle */}
                          <button
                            type="button"
                            aria-label={`Trim end of ${clip.name}`}
                            onPointerDown={(e) => startClipDrag(e, clip, 'trim-right', track.locked)}
                            className={`tc-trim-handle absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize z-[2] flex items-center justify-center transition-colors ${
                              isSelected
                                ? 'bg-[#19D3E0] text-[#0F0F11]'
                                : 'bg-black/25 hover:bg-white/35 text-white/80 opacity-0 group-hover/clip:opacity-100'
                            }`}
                          >
                            <span className="w-[2px] h-4 rounded-full bg-current opacity-90" />
                          </button>
                        </div>

                        {/* Adjacent-Clip Transition Connector */}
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
                            className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 z-[12] w-4 h-4 rounded-[4px] border flex items-center justify-center text-[9px] font-bold cursor-pointer transition-opacity ${
                              clip.transitionIn !== 'none'
                                ? 'bg-[#19D3E0] border-[#0F0F11] text-[#0F0F11] opacity-100'
                                : 'bg-[#1E1E24] border-[#2C2C34] text-[#A0A0A8] opacity-60 hover:opacity-100 hover:border-[#19D3E0]'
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

            {/* Marquee Selection Box */}
            {marqueeBox && (
              <div
                aria-hidden="true"
                style={{
                  left: `${marqueeBox.left}px`,
                  top: `${marqueeBox.top}px`,
                  width: `${marqueeBox.width}px`,
                  height: `${marqueeBox.height}px`,
                }}
                className="pointer-events-none absolute z-30 border border-[#19D3E0] bg-[#19D3E0]/12 rounded-[2px]"
              />
            )}

            {/* Vertical Snap Alignment Guide Line */}
            {snapGuideTime !== null && (
              <div
                aria-hidden="true"
                style={{ left: `${snapGuideTime * pixelsPerSecond}px` }}
                className="pointer-events-none absolute top-0 bottom-0 w-px bg-[#19D3E0] z-25"
              />
            )}

            {/* Smooth rAF-Synced Playhead with Crisp White Circular Handle */}
            <div
              ref={playheadDomRef}
              data-testid="playhead-line"
              style={{ transform: `translateX(${playheadTime * pixelsPerSecond}px)` }}
              className="absolute left-0 top-0 bottom-0 w-[2px] bg-white/95 shadow-[0_0_8px_rgba(25,211,224,0.45)] pointer-events-none z-30 will-change-transform"
            >
              <div className="w-3.5 h-3.5 -translate-x-[6px] -translate-y-0.5 bg-white rounded-full shadow-md border-2 border-[#19D3E0]" />
              {scrubTooltipTime !== null && (
                <div className="absolute -top-6 -translate-x-1/2 px-1.5 py-0.5 rounded-[4px] bg-[#1E1E24] border border-[#19D3E0] text-[#F2F2F3] tabular-nums text-[11px] font-medium whitespace-nowrap shadow-xl">
                  {formatTimecode(scrubTooltipTime)}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
