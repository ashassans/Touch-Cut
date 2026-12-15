import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bookmark,
  ChevronDown,
  CircleMinus,
  CirclePlus,
  Copy,
  Eye,
  EyeOff,
  Film,
  FlipHorizontal2,
  Layers,
  Link2,
  Link2Off,
  Lock,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Music,
  Plus,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  Type,
  Unlock,
  Volume2,
  VolumeX,
  Wand2,
  X,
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
  TransitionType,
} from '../types/editor';
import { getAllClipKeyframeTimes } from '../utils/keyframes';
import { formatTimecode, generateRulerTicks } from '../utils/timecode';
import { canClipMoveToTrack, collectSnapTargets, snapTime } from '../utils/timeline';
import { Tooltip } from './ui/Tooltip';

const INLINE_TRANSITION_PRESETS: Array<{ id: TransitionType; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'fade', label: 'Fade' },
  { id: 'cross-dissolve', label: 'Dissolve' },
  { id: 'fade-gold', label: 'Gold' },
  { id: 'slide-left', label: 'Slide L' },
  { id: 'slide-right', label: 'Slide R' },
  { id: 'wipe-right', label: 'Wipe' },
  { id: 'iris-in', label: 'Iris' },
  { id: 'zoom-in', label: 'Zoom In' },
  { id: 'zoom-out', label: 'Zoom Out' },
  { id: 'blur', label: 'Blur' },
  { id: 'glitch', label: 'Glitch' },
  { id: 'flash', label: 'Flash' },
];

interface TimelinePanelProps {
  project: ProjectDocument;
  playheadTime: number;
  totalDuration: number;
  pixelsPerSecond: number;
  snapEnabled: boolean;
  rippleMode: boolean;
  selectedClipIds: string[];
  mediaMap: Map<string, MediaAsset>;
  heightPx?: number;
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
  onReverseSelected?: () => void;
  selectedCanReverse?: boolean;
  selectedIsReversed?: boolean;
  onEditTextClip?: (clipId: string) => void;
  onCompactMain: () => void;
  onAutoSync: () => void;
  onCycleClipTransition: (clipId: string) => void;
  onUpdateClipTransition?: (
    clipId: string,
    transition: TransitionType,
    duration: number,
    applyAll?: boolean
  ) => void;
  onAddTrack: (type: TrackType) => void;
  onRemoveTrack: (trackId: string) => void;
  onToggleTrackFlag: (trackId: string, flag: 'muted' | 'hidden' | 'locked' | 'solo') => void;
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

const TlSplitBracketIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
    <path d="M5 7h2.5a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 7.5 17H5" />
    <path d="M19 7h-2.5A1.5 1.5 0 0 0 15 8.5v7a1.5 1.5 0 0 0 1.5 1.5H19" />
    <path d="M12 4.5v15" stroke="#00E5D1" />
  </svg>
);

const TlFlipMirrorIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
    <path d="M12 4.5v15" />
    <path d="M9.2 7.5 4.8 16.5h4.4V7.5Z" />
    <path d="M14.8 7.5 19.2 16.5h-4.4V7.5Z" />
  </svg>
);

const TlSnapPillIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
    <path d="M5 7h3a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H5" />
    <path d="M19 7h-3a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h3" />
    <path d="M12 4.5v4M12 11v2M12 15.5v4" />
  </svg>
);

const TlTranscriptSplitIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
    <path d="M5 7h11M5 11.5h6M5 16h5" />
    <circle cx="16.8" cy="14.2" r="1.5" />
    <circle cx="16.8" cy="18.2" r="1.5" />
    <path d="m14.8 14.9-2.8 1.3M14.8 17.5l-2.8-1.3" />
  </svg>
);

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
  onReverseSelected,
  selectedCanReverse = false,
  selectedIsReversed = false,
  onEditTextClip,
  onCompactMain,
  onAutoSync,
  onCycleClipTransition,
  onUpdateClipTransition,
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
  const lastClipDragMovedRef = useRef(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const moreBtnRef = useRef<HTMLButtonElement | null>(null);
  const moreDropdownRef = useRef<HTMLDivElement | null>(null);
  const addTrackMenuRef = useRef<HTMLDivElement | null>(null);
  const addTrackBtnRef = useRef<HTMLButtonElement | null>(null);
  const addTrackDropdownRef = useRef<HTMLDivElement | null>(null);
  const transitionPopoverRef = useRef<HTMLDivElement | null>(null);

  const [viewportWidth, setViewportWidth] = useState(960);
  const [dragHoverTrackId, setDragHoverTrackId] = useState<string | null>(null);
  const [filesDragOver, setFilesDragOver] = useState(false);
  const [revealExtraTracks, setRevealExtraTracks] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [moreMenuPos, setMoreMenuPos] = useState<{
    left: number;
    top?: number;
    bottom?: number;
    maxHeight: number;
  } | null>(null);
  const [addTrackOpen, setAddTrackOpen] = useState(false);
  const [addTrackMenuPos, setAddTrackMenuPos] = useState<{
    left: number;
    top?: number;
    bottom?: number;
    maxHeight: number;
  } | null>(null);
  const [transitionPopover, setTransitionPopover] = useState<{
    clipId: string;
    anchorEl: HTMLElement;
    pos: { left: number; top?: number; bottom?: number; maxHeight: number };
  } | null>(null);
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

  const computePopupPosition = useCallback((btn: HTMLElement | null, menuWidth: number) => {
    if (!btn) return null;
    const rect = btn.getBoundingClientRect();
    const left = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, rect.left));
    const spaceAbove = rect.top - 8;
    const spaceBelow = window.innerHeight - rect.bottom - 8;
    if (spaceAbove >= 210 || spaceAbove >= spaceBelow) {
      return {
        left,
        bottom: Math.max(8, window.innerHeight - rect.top + 6),
        maxHeight: Math.max(120, spaceAbove),
      };
    }
    return {
      left,
      top: Math.max(8, rect.bottom + 6),
      maxHeight: Math.max(120, spaceBelow),
    };
  }, []);

  useEffect(() => {
    if (!moreMenuOpen) {
      setMoreMenuPos(null);
      return;
    }
    const update = () => setMoreMenuPos(computePopupPosition(moreBtnRef.current, 224));
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [moreMenuOpen, computePopupPosition]);

  useEffect(() => {
    if (!addTrackOpen) {
      setAddTrackMenuPos(null);
      return;
    }
    const update = () => setAddTrackMenuPos(computePopupPosition(addTrackBtnRef.current, 176));
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [addTrackOpen, computePopupPosition]);

  useEffect(() => {
    if (!moreMenuOpen && !addTrackOpen && !transitionPopover) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        moreMenuOpen &&
        !moreMenuRef.current?.contains(target) &&
        !moreDropdownRef.current?.contains(target)
      ) {
        setMoreMenuOpen(false);
      }
      if (
        addTrackOpen &&
        !addTrackMenuRef.current?.contains(target) &&
        !addTrackDropdownRef.current?.contains(target)
      ) {
        setAddTrackOpen(false);
      }
      if (
        transitionPopover &&
        !transitionPopoverRef.current?.contains(target) &&
        !transitionPopover.anchorEl.contains(target)
      ) {
        setTransitionPopover(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMoreMenuOpen(false);
        setAddTrackOpen(false);
        setTransitionPopover(null);
      }
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [moreMenuOpen, addTrackOpen, transitionPopover]);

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

  const usableTrackViewportW = Math.max(260, viewportWidth - 152);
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
    lastClipDragMovedRef.current = false;

    const snapTargets = collectSnapTargets(
      project.clips,
      clip.id,
      playheadTime,
      project.beatMarkers,
      project.markers
    );

    const applyMove = (evClientX: number, evClientY: number) => {
      const dx = evClientX - startX;
      if (Math.abs(dx) > 2) {
        didMove = true;
        lastClipDragMovedRef.current = true;
      }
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
          bg: 'bg-[#422713]',
          text: 'text-amber-100',
          icon: <Type className="w-3.5 h-3.5 text-amber-400 shrink-0" />,
          short: 'Text',
        };
      case 'effect':
        return {
          bg: 'bg-[#311A47]',
          text: 'text-violet-100',
          icon: <Sparkles className="w-3.5 h-3.5 text-violet-400 shrink-0" />,
          short: 'Effects',
        };
      case 'overlay':
        return {
          bg: 'bg-[#173042]',
          text: 'text-sky-100',
          icon: <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />,
          short: track.label || 'Overlay',
        };
      case 'audio':
        return {
          bg: 'bg-[#0F3338]',
          text: 'text-teal-100',
          icon: <Music className="w-3.5 h-3.5 text-[#00E5D1] shrink-0" />,
          short: track.label || 'Audio 1',
        };
      default:
        return {
          bg: 'bg-[#1E222A]',
          text: 'text-zinc-100',
          icon: <Film className="w-3.5 h-3.5 text-zinc-300 shrink-0" />,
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
      } shrink-0 bg-[#0F1114] border-t border-[#2E3138] flex flex-col min-h-0 select-none overflow-hidden`}
    >
      {/* CapCut-Style Timeline Quick Toolbar */}
      <div className="h-10 shrink-0 px-2.5 lg:px-4 border-b border-[#2E3138] bg-[#17191D] flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
        {/* Left: Split, Delete, Ripple, Duplicate, Link, Mirror, Reverse, Marker, Auto Sync, More */}
        <div className="flex items-center gap-1 shrink-0 min-w-0">
          <Tooltip label="Split at Playhead" shortcut="S / Ctrl+B">
            <button
              type="button"
              onClick={onSplitAtPlayhead}
              aria-label="Split at playhead"
              className="tc-smooth-btn h-7 px-2 rounded-lg hover:bg-[#22252B] text-xs font-medium text-zinc-200 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <TlSplitBracketIcon />
              <span className="hidden md:inline">Split</span>
            </button>
          </Tooltip>

          <Tooltip label={rippleMode ? 'Ripple Delete' : 'Delete'} shortcut="Del">
            <button
              type="button"
              onClick={onDeleteSelected}
              disabled={!hasSelection}
              aria-label="Delete clip"
              className="tc-smooth-btn h-7 w-7 rounded-lg text-zinc-300 hover:text-red-400 hover:bg-[#22252B] disabled:opacity-35 flex items-center justify-center cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5 stroke-[1.7]" />
            </button>
          </Tooltip>

          <Tooltip label={rippleMode ? 'Ripple Mode On (closes gaps)' : 'Ripple Mode Off'}>
            <button
              type="button"
              onClick={onToggleRippleMode}
              aria-label="Toggle ripple delete mode"
              aria-pressed={rippleMode}
              className={`tc-smooth-btn hidden sm:flex h-7 w-7 rounded-lg items-center justify-center cursor-pointer border ${
                rippleMode
                  ? 'bg-[#00E5D1]/15 text-[#00E5D1] border-[#00E5D1]/45'
                  : 'border-transparent text-zinc-400 hover:text-zinc-100 hover:bg-[#22252B]'
              }`}
            >
              <Minimize2 className="w-3.5 h-3.5 stroke-[1.75]" />
            </button>
          </Tooltip>

          <span className="h-4 w-px bg-[#2E3138] mx-0.5" aria-hidden="true" />

          <Tooltip label="Duplicate" shortcut="Ctrl+D">
            <button
              type="button"
              onClick={onDuplicateSelected}
              disabled={!hasSelection}
              aria-label="Duplicate clip"
              className="tc-smooth-btn h-7 w-7 rounded-lg text-zinc-300 hover:text-white hover:bg-[#22252B] disabled:opacity-35 flex items-center justify-center cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5 stroke-[1.7]" />
            </button>
          </Tooltip>

          {(canGroup || canUngroup) && (
            <Tooltip label={canUngroup ? 'Unlink Clips' : 'Link Clips'}>
              <button
                type="button"
                onClick={canUngroup ? onUngroupSelected : onGroupSelected}
                aria-label={canUngroup ? 'Unlink clips' : 'Link clips'}
                className={`tc-smooth-btn h-7 w-7 rounded-lg flex items-center justify-center cursor-pointer ${
                  canUngroup
                    ? 'bg-[#00E5D1]/15 text-[#00E5D1]'
                    : 'text-zinc-300 hover:text-white hover:bg-[#22252B]'
                }`}
              >
                {canUngroup ? <Link2Off className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
              </button>
            </Tooltip>
          )}

          <Tooltip label="Mirror / Flip Horizontal">
            <button
              type="button"
              onClick={onFlipSelected}
              disabled={!hasSelection}
              aria-label="Flip clip horizontally"
              className="tc-smooth-btn hidden sm:flex h-7 w-7 rounded-lg text-zinc-300 hover:text-white hover:bg-[#22252B] disabled:opacity-35 items-center justify-center cursor-pointer"
            >
              <TlFlipMirrorIcon />
            </button>
          </Tooltip>

          {onReverseSelected && (
            <Tooltip label={selectedIsReversed ? 'Disable Reverse' : 'Reverse Playback'}>
              <button
                type="button"
                onClick={onReverseSelected}
                disabled={!selectedCanReverse}
                aria-label="Toggle reverse playback"
                aria-pressed={selectedIsReversed}
                className={`tc-smooth-btn hidden md:flex h-7 w-7 rounded-lg items-center justify-center cursor-pointer ${
                  selectedIsReversed
                    ? 'bg-[#00E5D1]/15 text-[#00E5D1]'
                    : 'text-zinc-300 hover:text-white hover:bg-[#22252B]'
                } disabled:opacity-35`}
              >
                <RotateCcw className="w-3.5 h-3.5 stroke-[1.7]" />
              </button>
            </Tooltip>
          )}

          {onAddMarkerAtPlayhead && (
            <Tooltip label="Add Marker" shortcut="M">
              <button
                type="button"
                onClick={onAddMarkerAtPlayhead}
                aria-label="Add timeline marker"
                className="tc-smooth-btn hidden md:flex h-7 w-7 rounded-lg text-zinc-300 hover:text-amber-400 hover:bg-[#22252B] items-center justify-center cursor-pointer"
              >
                <TlTranscriptSplitIcon />
              </button>
            </Tooltip>
          )}

          {/* Auto Sync when audio clips exist */}
          {hasAudioClip && (
            <Tooltip label="Auto-Sync Video Cuts to Audio Beats">
              <button
                type="button"
                onClick={onAutoSync}
                aria-label="Auto Sync Audio Beats"
                data-testid="auto-sync-btn"
                className={`tc-smooth-btn h-7 px-2.5 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  project.beatMarkers.length > 0
                    ? 'bg-[#00E5D1]/15 text-[#00E5D1] border border-[#00E5D1]/45'
                    : 'bg-[#22252B] text-zinc-200 hover:bg-[#2A2E36]'
                }`}
              >
                <Wand2 className="w-3.5 h-3.5 text-[#00E5D1]" />
                <span className="hidden sm:inline">Auto Sync</span>
              </button>
            </Tooltip>
          )}

          {/* Overflow Menu (⋯) for secondary actions */}
          <div className="relative" ref={moreMenuRef}>
            <Tooltip label="More Timeline Actions">
              <button
                ref={moreBtnRef}
                type="button"
                onClick={() => setMoreMenuOpen((o) => !o)}
                aria-label="More timeline tools"
                aria-expanded={moreMenuOpen}
                className={`tc-smooth-btn h-7 w-7 rounded-lg flex items-center justify-center cursor-pointer ${
                  isRecordingVo
                    ? 'bg-red-500 text-white'
                    : moreMenuOpen
                      ? 'bg-[#22252B] text-white'
                      : 'text-zinc-400 hover:text-white hover:bg-[#22252B]'
                }`}
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>
            </Tooltip>

            {moreMenuOpen &&
              moreMenuPos &&
              createPortal(
                <div
                  ref={moreDropdownRef}
                  data-testid="timeline-more-menu"
                  role="menu"
                  style={{
                    position: 'fixed',
                    left: `${moreMenuPos.left}px`,
                    ...(moreMenuPos.bottom !== undefined
                      ? { bottom: `${moreMenuPos.bottom}px` }
                      : { top: `${moreMenuPos.top}px` }),
                    maxHeight: `${moreMenuPos.maxHeight}px`,
                  }}
                  className="tc-pop-enter w-56 rounded-lg bg-[#17191D] border border-[#2E3138] p-1.5 shadow-2xl z-[120] overflow-y-auto tc-scroll"
                >
                  {hasSelection && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onFlipSelected();
                      }}
                      className="w-full px-2.5 py-1.5 rounded-md text-left text-xs text-zinc-200 hover:bg-[#22252B] flex items-center gap-2 cursor-pointer"
                    >
                      <FlipHorizontal2 className="w-3.5 h-3.5 text-[#00E5D1]" />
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
                      className="w-full px-2.5 py-1.5 rounded-md text-left text-xs text-zinc-200 hover:bg-[#22252B] flex items-center gap-2 cursor-pointer"
                    >
                      {canUngroup ? (
                        <Link2Off className="w-3.5 h-3.5 text-[#00E5D1]" />
                      ) : (
                        <Link2 className="w-3.5 h-3.5 text-[#00E5D1]" />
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
                    className="w-full px-2.5 py-1.5 rounded-md text-left text-xs text-zinc-200 hover:bg-[#22252B] flex items-center justify-between cursor-pointer"
                  >
                    <span>Ripple Delete Mode</span>
                    <span className={`w-2 h-2 rounded-full ${rippleMode ? 'bg-[#00E5D1]' : 'bg-[#2E3138]'}`} />
                  </button>
                  {onAddMarkerAtPlayhead && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onAddMarkerAtPlayhead();
                      }}
                      className="w-full px-2.5 py-1.5 rounded-md text-left text-xs text-zinc-200 hover:bg-[#22252B] flex items-center justify-between cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Bookmark className="w-3.5 h-3.5 text-amber-400" />
                        <span>Add Marker</span>
                      </span>
                      <span className="text-[11px] text-zinc-400 font-mono-num">M</span>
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
                      className="w-full px-2.5 py-1.5 rounded-md text-left text-xs text-zinc-200 hover:bg-[#22252B] flex items-center gap-2 cursor-pointer"
                    >
                      {isRecordingVo ? (
                        <Square className="w-3.5 h-3.5 text-red-500 fill-current" />
                      ) : (
                        <span className="w-2.5 h-2.5 rounded-full bg-red-500 mx-0.5" />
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
                    className="w-full px-2.5 py-1.5 rounded-md text-left text-xs text-zinc-200 hover:bg-[#22252B] flex items-center gap-2 cursor-pointer"
                  >
                    <Minimize2 className="w-3.5 h-3.5 text-[#00E5D1]" />
                    <span>Close Gaps on Main</span>
                  </button>
                  <div className="my-1 border-t border-[#2E3138]" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onAddTrack('overlay');
                    }}
                    className="w-full px-2.5 py-1.5 rounded-md text-left text-xs text-zinc-200 hover:bg-[#22252B] flex items-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#00E5D1]" />
                    <span>Add Video Track</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onAddTrack('audio');
                    }}
                    className="w-full px-2.5 py-1.5 rounded-md text-left text-xs text-zinc-200 hover:bg-[#22252B] flex items-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#00E5D1]" />
                    <span>Add Audio Track</span>
                  </button>
                </div>,
                document.body
              )}
          </div>
        </div>

        {/* Right: Snap | Extra Tracks | Zoom (-) Slider (+) | Fit */}
        <div className="flex items-center gap-1.5 shrink-0">
          <Tooltip label="Magnetic Snap">
            <button
              type="button"
              onClick={onToggleSnap}
              aria-label="Toggle magnetic snap"
              aria-pressed={snapEnabled}
              className={`tc-smooth-btn h-7 w-7 rounded-lg flex items-center justify-center cursor-pointer border ${
                snapEnabled
                  ? 'bg-[#00E5D1]/15 text-[#00E5D1] border-[#00E5D1]/50 shadow-[0_0_12px_rgba(0,229,209,0.2)]'
                  : 'border-transparent text-zinc-400 hover:text-white hover:bg-[#22252B]'
              }`}
            >
              <TlSnapPillIcon />
            </button>
          </Tooltip>

          <Tooltip label={revealExtraTracks ? 'Hide Extra Tracks' : 'Show Overlay & Effect Tracks'}>
            <button
              type="button"
              onClick={() => setRevealExtraTracks((v) => !v)}
              aria-label={revealExtraTracks ? 'Hide extra tracks' : 'Show extra tracks'}
              aria-pressed={revealExtraTracks}
              className={`tc-smooth-btn hidden sm:flex w-7 h-7 items-center justify-center rounded-lg cursor-pointer ${
                revealExtraTracks
                  ? 'text-[#00E5D1] bg-[#00E5D1]/15'
                  : 'text-zinc-400 hover:text-white hover:bg-[#22252B]'
              }`}
            >
              <ChevronDown
                className={`w-3.5 h-3.5 stroke-[1.8] transition-transform duration-200 ${
                  revealExtraTracks ? 'rotate-180' : ''
                }`}
              />
            </button>
          </Tooltip>

          <span className="hidden sm:block h-4 w-px bg-[#2E3138] mx-0.5" aria-hidden="true" />

          <div className="hidden sm:flex items-center gap-1">
            <Tooltip label="Zoom Out Timeline" shortcut="-">
              <button
                type="button"
                onClick={() => onChangeZoom(Math.max(18, pixelsPerSecond - 12))}
                aria-label="Zoom out timeline"
                className="tc-smooth-btn w-6 h-6 flex items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-[#22252B] cursor-pointer"
              >
                <CircleMinus className="w-3.5 h-3.5 stroke-[1.7]" />
              </button>
            </Tooltip>
            <input
              type="range"
              aria-label="Timeline zoom"
              min={18}
              max={160}
              value={pixelsPerSecond}
              onChange={(e) => onChangeZoom(Number(e.target.value))}
              className="w-24 tc-range"
            />
            <Tooltip label="Zoom In Timeline" shortcut="+">
              <button
                type="button"
                onClick={() => onChangeZoom(Math.min(160, pixelsPerSecond + 12))}
                aria-label="Zoom in timeline"
                className="tc-smooth-btn w-6 h-6 flex items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-[#22252B] cursor-pointer"
              >
                <CirclePlus className="w-3.5 h-3.5 stroke-[1.7]" />
              </button>
            </Tooltip>
            <span className="h-4 w-px bg-[#2E3138] mx-0.5" aria-hidden="true" />
            <Tooltip label="Fit Timeline to Width">
              <button
                type="button"
                onClick={handleFitZoom}
                aria-label="Fit timeline to width"
                className="tc-smooth-btn w-6 h-6 flex items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-[#22252B] cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5 stroke-[1.7]" />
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
        className={`flex-1 min-h-0 overflow-auto tc-scroll relative bg-[#0F1114] ${
          filesDragOver ? 'ring-1 ring-inset ring-[#00E5D1]' : ''
        }`}
      >
        <div className="flex min-h-full" style={{ width: `${timelineWidthPx + 152}px` }}>
          {/* Sticky 152px Track Gutter */}
          <div className="w-[152px] shrink-0 sticky left-0 z-20 bg-[#17191D] border-r border-[#2E3138]">
            {/* Top Ruler Corner with + Add Track Menu */}
            <div className="h-6 border-b border-[#2E3138] px-2.5 flex items-center justify-between relative bg-[#17191D]" ref={addTrackMenuRef}>
              <span className="text-[10px] font-semibold text-zinc-400 uppercase tracking-wider">Tracks</span>
              <Tooltip label="Add or Reveal Track">
                <button
                  ref={addTrackBtnRef}
                  type="button"
                  onClick={() => setAddTrackOpen((o) => !o)}
                  aria-label="Add track"
                  className="w-4 h-4 rounded bg-[#22252B] hover:bg-[#2A2E36] text-zinc-400 hover:text-[#00E5D1] flex items-center justify-center cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </Tooltip>

              {addTrackOpen &&
                addTrackMenuPos &&
                createPortal(
                  <div
                    ref={addTrackDropdownRef}
                    data-testid="timeline-add-track-menu"
                    role="menu"
                    style={{
                      position: 'fixed',
                      left: `${addTrackMenuPos.left}px`,
                      ...(addTrackMenuPos.bottom !== undefined
                        ? { bottom: `${addTrackMenuPos.bottom}px` }
                        : { top: `${addTrackMenuPos.top}px` }),
                      maxHeight: `${addTrackMenuPos.maxHeight}px`,
                    }}
                    className="tc-pop-enter w-44 rounded-lg bg-[#17191D] border border-[#2E3138] p-1 shadow-2xl z-[120] overflow-y-auto"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setAddTrackOpen(false);
                        onAddTrack('overlay');
                      }}
                      className="w-full px-2 py-1.5 rounded-md text-left text-xs text-zinc-200 hover:bg-[#22252B] flex items-center gap-2 cursor-pointer"
                    >
                      <Plus className="w-3 h-3 text-[#00E5D1]" />
                      <span>Add Video Track</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddTrackOpen(false);
                        onAddTrack('audio');
                      }}
                      className="w-full px-2 py-1.5 rounded-md text-left text-xs text-zinc-200 hover:bg-[#22252B] flex items-center gap-2 cursor-pointer"
                    >
                      <Plus className="w-3 h-3 text-[#00E5D1]" />
                      <span>Add Audio Track</span>
                    </button>
                    {hiddenExtraCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setAddTrackOpen(false);
                          setRevealExtraTracks(true);
                        }}
                        className="w-full px-2 py-1.5 rounded-md text-left text-xs text-[#00E5D1] hover:bg-[#22252B] flex items-center gap-2 cursor-pointer"
                      >
                        <ChevronDown className="w-3 h-3" />
                        <span>Show FX & Overlay</span>
                      </button>
                    )}
                  </div>,
                  document.body
                )}
            </div>

            {visibleTracks.map((track) => {
              const meta = trackMeta(track);
              const isCustomTrack = !DEFAULT_TRACK_IDS.has(track.id);
              return (
                <div
                  key={track.id}
                  title={track.label}
                  className={`${trackHeightClass(track.type)} group/gutter bg-[#17191D] hover:bg-[#22252B] border-b border-[#2E3138]/80 px-2 flex items-center justify-between gap-1 relative transition-colors`}
                >
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    {meta.icon}
                    <span className="text-xs font-medium text-zinc-200 leading-none truncate">
                      {meta.short}
                    </span>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <Tooltip label={track.hidden ? `Show ${track.label}` : `Hide ${track.label}`}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleTrackFlag(track.id, 'hidden');
                        }}
                        aria-label={`${track.hidden ? 'Show' : 'Hide'} ${track.label} track`}
                        aria-pressed={Boolean(track.hidden)}
                        className={`w-5 h-5 rounded flex items-center justify-center transition-colors cursor-pointer ${
                          track.hidden
                            ? 'bg-red-500/15 text-red-400'
                            : 'text-zinc-400 hover:text-white hover:bg-[#2E3138]/70'
                        }`}
                      >
                        {track.hidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      </button>
                    </Tooltip>
                    {(track.type === 'audio' || track.type === 'main' || track.type === 'overlay') && (
                      <Tooltip label={track.solo ? `Unsolo ${track.label}` : `Solo ${track.label} audio`}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleTrackFlag(track.id, 'solo');
                          }}
                          aria-label={`${track.solo ? 'Unsolo' : 'Solo'} ${track.label} track`}
                          aria-pressed={Boolean(track.solo)}
                          data-testid={`track-solo-${track.id}`}
                          className={`w-5 h-5 rounded flex items-center justify-center text-[10px] font-bold transition-colors cursor-pointer ${
                            track.solo
                              ? 'bg-[#00E5D1]/20 text-[#00E5D1] ring-1 ring-[#00E5D1]/60'
                              : 'text-zinc-400 hover:text-white hover:bg-[#2E3138]/70'
                          }`}
                        >
                          S
                        </button>
                      </Tooltip>
                    )}
                    <Tooltip label={track.muted ? `Unmute ${track.label}` : `Mute ${track.label}`}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleTrackFlag(track.id, 'muted');
                        }}
                        aria-label={`${track.muted ? 'Unmute' : 'Mute'} ${track.label} track`}
                        aria-pressed={Boolean(track.muted)}
                        className={`w-5 h-5 rounded flex items-center justify-center transition-colors cursor-pointer ${
                          track.muted
                            ? 'bg-amber-500/15 text-amber-400'
                            : 'text-zinc-400 hover:text-white hover:bg-[#2E3138]/70'
                        }`}
                      >
                        {track.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                      </button>
                    </Tooltip>
                    <Tooltip label={track.locked ? `Unlock ${track.label}` : `Lock ${track.label}`}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleTrackFlag(track.id, 'locked');
                        }}
                        aria-label={`${track.locked ? 'Unlock' : 'Lock'} ${track.label} track`}
                        aria-pressed={Boolean(track.locked)}
                        className={`w-5 h-5 rounded flex items-center justify-center transition-colors cursor-pointer ${
                          track.locked
                            ? 'bg-[#00E5D1]/15 text-[#00E5D1]'
                            : 'text-zinc-400 hover:text-white hover:bg-[#2E3138]/70'
                        }`}
                      >
                        {track.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                      </button>
                    </Tooltip>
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
                      className="opacity-0 group-hover/gutter:opacity-100 group-focus-within/gutter:opacity-100 focus:opacity-100 absolute right-0.5 top-0.5 z-10 p-0.5 text-zinc-400 hover:text-red-400 cursor-pointer"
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
              className="h-6 sticky top-0 z-10 bg-[#17191D] border-b border-[#2E3138] cursor-ew-resize relative"
            >
              {ticks.map((tick) => (
                <div
                  key={tick.time}
                  style={{ left: `${tick.time * pixelsPerSecond}px` }}
                  className="absolute bottom-0 flex flex-col items-start pointer-events-none"
                >
                  {tick.label && (
                    <span
                      className={`font-mono-num tabular-nums text-[10px] text-zinc-400 leading-none mb-0.5 ${
                        tick.time === 0 ? 'pl-2.5' : '-translate-x-1/2'
                      }`}
                    >
                      {tick.label}
                    </span>
                  )}
                  <div
                    className={`w-px ${
                      tick.major ? 'h-2 bg-zinc-500/60' : 'h-1 bg-[#2E3138]'
                    }`}
                  />
                </div>
              ))}

              {/* Subtle End-of-Edit Duration Label on Ruler */}
              {totalDuration > 0.1 && (
                <div
                  style={{ left: `${totalDuration * pixelsPerSecond}px` }}
                  className="pointer-events-none absolute top-0.5 -translate-x-1/2 px-1.5 py-0.5 rounded bg-[#22252B] border border-[#2E3138] font-mono-num tabular-nums text-[10px] font-medium text-zinc-200 leading-none"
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
                  className="absolute bottom-0.5 -translate-x-1/2 w-1.5 h-1.5 rotate-45 bg-[#00E5D1] pointer-events-none"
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
                  className={`${trackHeightClass(track.type)} border-b border-[#2E3138]/70 relative transition-colors ${
                    dragHoverTrackId === track.id
                      ? 'bg-[#00E5D1]/10'
                      : track.type === 'main'
                        ? 'bg-[#0F1114]'
                        : 'bg-[#13161B]'
                  } ${track.hidden ? 'opacity-40' : ''}`}
                >
                  {/* Friendly Inline Prompts for Empty Primary Lanes */}
                  {isEmptyLane && track.type === 'text' && (
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => onQuickAddText?.()}
                      className="absolute left-2 top-1 bottom-1 right-6 rounded-[4px] border border-dashed border-[#2E3138] hover:border-[#00E5D1]/60 hover:bg-[#00E5D1]/5 px-3 flex items-center gap-2 text-xs text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer text-left"
                    >
                      <Type className="w-3.5 h-3.5 text-zinc-400" />
                      <span>+ Add text</span>
                    </button>
                  )}

                  {isEmptyLane && track.type === 'main' && (
                    <div className="pointer-events-none absolute left-2 top-1.5 bottom-1.5 right-6 rounded-[4px] border border-dashed border-[#2E3138] bg-[#17191D]/60 px-4 flex items-center gap-2 text-xs text-zinc-400">
                      <Film className="w-4 h-4 text-[#00E5D1]" />
                      <span>Drag and drop video or images here to start editing</span>
                    </div>
                  )}

                  {isEmptyLane && track.type === 'audio' && (
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => onQuickAddAudio?.()}
                      className="absolute left-2 top-1 bottom-1 right-6 rounded-[4px] border border-dashed border-[#2E3138] hover:border-[#00E5D1]/60 hover:bg-[#00E5D1]/5 px-3 flex items-center gap-2 text-xs text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer text-left"
                    >
                      <Music className="w-3.5 h-3.5 text-zinc-400" />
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
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            if (clip.trackType === 'text') {
                              onSelectClip(clip.id, false);
                              onSeek(clip.startTime + 0.05);
                              onEditTextClip?.(clip.id);
                            }
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!e.shiftKey && !e.metaKey && !e.ctrlKey) {
                              onSelectClip(clip.id, false);
                              if (!lastClipDragMovedRef.current && clip.trackType === 'text' && clip.textStyle?.isSubtitle) {
                                onSeek(clip.startTime);
                              }
                            }
                          }}
                          style={{
                            left: `${leftPx}px`,
                            width: `${widthPx}px`,
                          }}
                          className={`group/clip absolute top-1 bottom-1 rounded-[4px] overflow-hidden cursor-grab active:cursor-grabbing will-change-[left,width] ${meta.bg} ${
                            isSelected
                              ? 'border-2 border-[#00E5D1] shadow-[0_0_0_1px_rgba(0,229,209,0.35)] z-10'
                              : clip.groupId
                                ? 'border border-[#00E5D1]/60'
                                : 'border border-[#2E3138]'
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

                          {/* Dynamic trimmed & volume-scaled waveform bars for audio clips */}
                          {clip.trackType === 'audio' && asset?.waveform && asset.waveform.length > 0 && (() => {
                            const wf = asset.waveform;
                            const srcDur = Math.max(0.1, asset.duration || clip.sourceDuration || clip.duration);
                            const startRatio = Math.max(0, Math.min(0.99, clip.trimStart / srcDur));
                            const endRatio = Math.max(
                              startRatio + 0.01,
                              Math.min(1, (clip.trimStart + clip.duration * (clip.speed || 1)) / srcDur)
                            );
                            const iStart = Math.floor(startRatio * wf.length);
                            const iEnd = Math.max(iStart + 1, Math.ceil(endRatio * wf.length));
                            const slice = wf.slice(iStart, iEnd);
                            const targetBars = Math.max(12, Math.min(110, Math.floor(widthPx / 4)));
                            const volScale = Math.max(0.2, Math.min(1.4, clip.volume ?? 1));
                            const anyTrackSolo = project.tracks.some((t) => Boolean(t.solo));
                            const trackMutedOrUnsoloed =
                              Boolean(track.muted) || (anyTrackSolo && !track.solo);
                            const dimmed = Boolean(clip.muted) || trackMutedOrUnsoloed;

                            const bars: number[] = [];
                            for (let bi = 0; bi < targetBars; bi++) {
                              const sIdx = Math.min(
                                slice.length - 1,
                                Math.floor((bi / targetBars) * slice.length)
                              );
                              bars.push(slice[sIdx] ?? 0.2);
                            }

                            return (
                              <div
                                className={`absolute inset-x-1.5 bottom-0.5 top-3 flex items-end gap-[1px] pointer-events-none transition-opacity ${
                                  dimmed ? 'opacity-30' : 'opacity-85'
                                }`}
                              >
                                {bars.map((amp, i) => (
                                  <div
                                    key={i}
                                    className="flex-1 bg-[#00E5D1] rounded-t-[1px]"
                                    style={{
                                      height: `${Math.max(10, Math.min(100, Math.round(amp * 100 * volScale)))}%`,
                                    }}
                                  />
                                ))}
                              </div>
                            );
                          })()}

                          {/* Internal Timed Cue Segments for Unified Subtitle Clip */}
                          {clip.textStyle?.subtitleCues && clip.textStyle.subtitleCues.length > 0 && (
                            <div className="absolute inset-x-0 bottom-0.5 top-4">
                              {clip.textStyle.subtitleCues.map((cue) => {
                                const dur = Math.max(0.1, clip.duration);
                                const leftPct = Math.max(0, Math.min(100, (cue.startTime / dur) * 100));
                                const widthPct = Math.max(
                                  1,
                                  Math.min(100 - leftPct, ((cue.endTime - cue.startTime) / dur) * 100)
                                );
                                const cueSeekTime = Number((clip.startTime + cue.startTime).toFixed(3));
                                return (
                                  <button
                                    key={cue.id}
                                    type="button"
                                    data-testid={`subtitle-cue-${cue.id}`}
                                    title={`Seek to cue (${cueSeekTime.toFixed(2)}s): ${cue.text}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (lastClipDragMovedRef.current) return;
                                      onSelectClip(clip.id, false);
                                      onSeek(cueSeekTime);
                                    }}
                                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                                    className="pointer-events-auto cursor-pointer absolute top-0 bottom-0 border-l border-amber-300/45 bg-amber-400/12 hover:bg-amber-400/25 px-1 flex items-center text-left overflow-hidden transition-colors"
                                  >
                                    <span className="text-[9px] text-amber-100/90 truncate leading-none">
                                      {cue.text}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {/* Subtle Top Label Overlay */}
                          <div className="relative z-[1] px-2.5 py-0.5 flex items-center justify-between gap-1 pointer-events-none bg-gradient-to-b from-black/65 to-transparent">
                            <span className={`text-[11px] font-medium truncate flex items-center gap-1 ${meta.text}`}>
                              {clip.groupId && (
                                <Link2 className="w-2.5 h-2.5 text-[#00E5D1] shrink-0" />
                              )}
                              {clip.textStyle?.isSubtitle && (
                                <span className="px-1 rounded bg-amber-400/20 border border-amber-300/40 text-[9px] font-bold text-amber-200 shrink-0">
                                  CC
                                </span>
                              )}
                              {clip.reverse && (
                                <span className="px-1 rounded bg-amber-500/90 text-[9px] font-bold text-zinc-950 shrink-0">
                                  REV
                                </span>
                              )}
                              {Math.abs((clip.speed || 1) - 1) > 0.05 && (
                                <span className="px-1 rounded bg-[#00E5D1] text-[9px] font-bold text-[#090B0E] tabular-nums shrink-0">
                                  {(clip.speed || 1).toFixed(1)}x
                                </span>
                              )}
                              {clip.audioRole === 'voiceover' && (
                                <span className="px-1 rounded bg-red-500 text-[9px] font-bold text-white shrink-0">
                                  VO
                                </span>
                              )}
                              {clip.kenBurns && clip.kenBurns !== 'none' && (
                                <span className="px-1 rounded bg-[#00E5D1] text-[9px] font-bold text-[#090B0E] shrink-0">
                                  KB
                                </span>
                              )}
                              <span className="truncate drop-shadow">
                                {clip.docCard?.primaryText ||
                                  clip.docChart?.title ||
                                  clip.docNewspaper?.headline ||
                                  (clip.textStyle?.subtitleCues &&
                                  clip.textStyle.subtitleCues.length > 1
                                    ? `Subtitles (${clip.textStyle.subtitleCues.length})`
                                    : clip.textStyle?.text) ||
                                  clip.sticker?.label ||
                                  clip.name}
                              </span>
                            </span>
                            {widthPx >= 72 && (
                              <span className="font-mono-num tabular-nums text-[10px] text-zinc-100/90 shrink-0 drop-shadow">
                                {clip.duration.toFixed(1)}s
                              </span>
                            )}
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
                                    className="pointer-events-auto absolute bottom-0 -translate-x-1/2 w-1.5 h-1.5 rotate-45 bg-[#00E5D1] border border-black/80 hover:scale-125 transition-transform cursor-pointer"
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
                            className={`tc-trim-handle absolute left-0 top-0 bottom-0 w-2.5 cursor-ew-resize z-[2] flex items-center justify-center transition-colors ${
                              isSelected
                                ? 'bg-[#00E5D1] text-[#090B0E]'
                                : 'bg-black/25 hover:bg-white/35 text-white/80 opacity-0 group-hover/clip:opacity-100'
                            }`}
                          >
                            <span className="w-[2px] h-4 rounded-full bg-current opacity-90" />
                          </button>

                          {/* Right Trim Handle */}
                          <button
                            type="button"
                            aria-label={`Trim end of ${clip.name}`}
                            onPointerDown={(e) => startClipDrag(e, clip, 'trim-right', track.locked)}
                            className={`tc-trim-handle absolute right-0 top-0 bottom-0 w-2.5 cursor-ew-resize z-[2] flex items-center justify-center transition-colors ${
                              isSelected
                                ? 'bg-[#00E5D1] text-[#090B0E]'
                                : 'bg-black/25 hover:bg-white/35 text-white/80 opacity-0 group-hover/clip:opacity-100'
                            }`}
                          >
                            <span className="w-[2px] h-4 rounded-full bg-current opacity-90" />
                          </button>
                        </div>

                        {/* Adjacent-Clip Transition Connector with Inline Popover Picker */}
                        {isAdjacentMain && (
                          <button
                            type="button"
                            data-testid={`transition-connector-${clip.id}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!onUpdateClipTransition) {
                                onCycleClipTransition(clip.id);
                                return;
                              }
                              const anchor = e.currentTarget;
                              const isSame = transitionPopover?.clipId === clip.id;
                              if (isSame) {
                                setTransitionPopover(null);
                                return;
                              }
                              const pos = computePopupPosition(anchor, 256);
                              if (pos) {
                                setTransitionPopover({
                                  clipId: clip.id,
                                  anchorEl: anchor,
                                  pos,
                                });
                              }
                            }}
                            title={`Transition: ${clip.transitionIn} (click to pick)`}
                            aria-label={`Choose transition for ${clip.name}`}
                            aria-expanded={transitionPopover?.clipId === clip.id}
                            style={{ left: `${leftPx}px` }}
                            className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 z-[12] w-4 h-4 rounded border flex items-center justify-center text-[9px] font-bold cursor-pointer transition-opacity ${
                              clip.transitionIn !== 'none'
                                ? 'bg-[#00E5D1] border-[#00E5D1] text-[#090B0E] opacity-100'
                                : 'bg-[#22252B] border-[#2E3138] text-zinc-400 opacity-60 hover:opacity-100 hover:border-[#00E5D1]'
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

            {transitionPopover &&
              onUpdateClipTransition &&
              (() => {
                const targetClip = project.clips.find((c) => c.id === transitionPopover.clipId);
                if (!targetClip) return null;
                const dur = Number((targetClip.transitionDuration || 0.6).toFixed(2));
                return createPortal(
                  <div
                    ref={transitionPopoverRef}
                    data-testid="timeline-transition-popover"
                    role="dialog"
                    aria-label="Cut transition picker"
                    onPointerDown={(e) => e.stopPropagation()}
                    style={{
                      position: 'fixed',
                      left: `${transitionPopover.pos.left}px`,
                      ...(transitionPopover.pos.bottom !== undefined
                        ? { bottom: `${transitionPopover.pos.bottom}px` }
                        : { top: `${transitionPopover.pos.top}px` }),
                      maxHeight: `${transitionPopover.pos.maxHeight}px`,
                    }}
                    className="tc-pop-enter w-64 rounded-lg bg-[#17191D] border border-[#2E3138] p-2.5 shadow-2xl z-[130] space-y-2.5 overflow-y-auto tc-scroll"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">Cut Transition</span>
                      <span className="text-[10px] font-mono-num tabular-nums text-[#00E5D1]">
                        {dur.toFixed(1)}s
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-1">
                      {INLINE_TRANSITION_PRESETS.map((tr) => {
                        const active = targetClip.transitionIn === tr.id;
                        return (
                          <button
                            key={tr.id}
                            type="button"
                            onClick={() => onUpdateClipTransition(targetClip.id, tr.id, dur, false)}
                            className={`h-7 px-1.5 rounded-md text-[11px] font-medium truncate border transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#00E5D1]/15 border-[#00E5D1] text-[#00E5D1]'
                                : 'bg-[#22252B] border-[#2E3138] text-zinc-300 hover:text-white'
                            }`}
                          >
                            {tr.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-zinc-400">
                        <span>Duration</span>
                        <span className="font-mono-num tabular-nums text-zinc-200">{dur.toFixed(1)}s</span>
                      </div>
                      <input
                        type="range"
                        aria-label="Transition duration"
                        min={0.2}
                        max={1.5}
                        step={0.1}
                        value={dur}
                        onChange={(e) =>
                          onUpdateClipTransition(
                            targetClip.id,
                            targetClip.transitionIn === 'none' ? 'cross-dissolve' : targetClip.transitionIn,
                            Number(e.target.value),
                            false
                          )
                        }
                        className="w-full tc-range"
                      />
                    </div>

                    <div className="flex items-center gap-1.5 pt-1 border-t border-[#2E3138]">
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateClipTransition(
                            targetClip.id,
                            targetClip.transitionIn === 'none' ? 'cross-dissolve' : targetClip.transitionIn,
                            dur,
                            true
                          );
                          setTransitionPopover(null);
                        }}
                        className="flex-1 h-7 rounded-md bg-[#22252B] hover:bg-[#2A2E36] border border-[#2E3138] text-[11px] font-medium text-zinc-200 cursor-pointer"
                      >
                        Apply to All Cuts
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateClipTransition(targetClip.id, 'none', dur, false);
                          setTransitionPopover(null);
                        }}
                        className="h-7 px-2.5 rounded-md bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-[11px] font-medium text-red-300 cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  </div>,
                  document.body
                );
              })()}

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
                className="pointer-events-none absolute z-30 border border-[#00E5D1] bg-[#00E5D1]/15 rounded-[2px]"
              />
            )}

            {/* Vertical Snap Alignment Guide Line */}
            {snapGuideTime !== null && (
              <div
                aria-hidden="true"
                style={{ left: `${snapGuideTime * pixelsPerSecond}px` }}
                className="pointer-events-none absolute top-0 bottom-0 w-px bg-[#00E5D1] z-25"
              />
            )}

            {/* Smooth rAF-Synced Playhead with Crisp White Top Indicator */}
            <div
              ref={playheadDomRef}
              data-testid="playhead-line"
              style={{ transform: `translateX(${playheadTime * pixelsPerSecond}px)` }}
              className="absolute left-0 top-0 bottom-0 w-[1.5px] bg-white shadow-[0_0_8px_rgba(255,255,255,0.45)] pointer-events-none z-30 will-change-transform"
            >
              <div
                className="w-3 h-3.5 -translate-x-[5.5px] -translate-y-0.5 bg-white shadow-md"
                style={{
                  clipPath: 'polygon(15% 0%, 85% 0%, 100% 65%, 50% 100%, 0% 65%)',
                }}
              />
              {scrubTooltipTime !== null && (
                <div className="absolute top-6 -translate-x-1/2 px-1.5 py-0.5 rounded bg-[#17191D] border border-[#00E5D1] text-white font-mono-num tabular-nums text-[11px] font-medium whitespace-nowrap shadow-xl">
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
