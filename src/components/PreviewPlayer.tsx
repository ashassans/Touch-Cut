import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crosshair,
  FlipHorizontal2,
  Frame,
  Grid3X3,
  Magnet,
  Maximize,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Ruler,
  Scissors,
  SkipBack,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AspectRatio, MediaAsset, ProjectDocument, TimelineClip } from '../types/editor';
import {
  createDefaultPreviewGuides,
  PLATFORM_SAFE_ZONES,
  type PlatformSafeZone,
  type PreviewGuideSettings,
  snapCanvasPosition,
} from '../utils/canvasGuides';
import {
  computeClipProjectedBounds,
  computeTextClipsSafeZoneWarnings,
  type MediaElementCache,
  renderProjectFrame,
} from '../utils/compositor';
import { evaluateAnnotationAtTime } from '../utils/docFeatures';
import { formatTimecode, getCanvasDimensions } from '../utils/timecode';
import { Tooltip } from './ui/Tooltip';

type ZoomMode = 'fit' | 25 | 50 | 75 | 100 | 125 | 150 | 200;

interface PreviewPlayerProps {
  project: ProjectDocument;
  playheadTime: number;
  totalDuration: number;
  isPlaying: boolean;
  isMuted: boolean;
  canUndo?: boolean;
  canRedo?: boolean;
  selectedClip: TimelineClip | null;
  selectedAnnotationId?: string | null;
  mediaMap: Map<string, MediaAsset>;
  elementCache: MediaElementCache;
  onUndo?: () => void;
  onRedo?: () => void;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onToggleMute: () => void;
  onChangeAspectRatio: (ratio: AspectRatio) => void;
  onBeginClipGesture?: () => void;
  onCommitClipGesture?: () => void;
  onUpdateClipTransform: (clipId: string, x: number, y: number) => void;
  onUpdateClipScale?: (clipId: string, scale: number) => void;
  onUpdateClipRotation?: (clipId: string, rotationDeg: number) => void;
  onFitSelectedToFrame?: () => void;
  onSelectAnnotation?: (id: string | null) => void;
  onUpdateAnnotationRect?: (
    clipId: string,
    annId: string,
    rect: { x: number; y: number; w: number; h: number }
  ) => void;
  onOpenContextMenu: (e: React.MouseEvent, clip: TimelineClip) => void;
  onImportFiles?: (files: FileList) => Promise<void>;
  onSplitSelected?: () => void;
  onFlipSelected?: () => void;
  onDuplicateSelected?: () => void;
  onDeleteSelected?: () => void;
  mediaFrameTick?: number;
  renderTimeOverride?: number | null;
  previewBadge?: string | null;
}

const RATIOS: AspectRatio[] = ['9:16', '16:9', '1:1', '4:5'];
const ZOOM_OPTIONS: Array<{ value: ZoomMode; label: string }> = [
  { value: 'fit', label: 'Fit' },
  { value: 25, label: '25%' },
  { value: 50, label: '50%' },
  { value: 75, label: '75%' },
  { value: 100, label: '100%' },
  { value: 125, label: '125%' },
  { value: 150, label: '150%' },
  { value: 200, label: '200%' },
];

export const PreviewPlayer: React.FC<PreviewPlayerProps> = ({
  project,
  playheadTime,
  totalDuration,
  isPlaying,
  isMuted,
  canUndo = false,
  canRedo = false,
  selectedClip,
  selectedAnnotationId,
  mediaMap,
  elementCache,
  onUndo,
  onRedo,
  onTogglePlay,
  onSeek,
  onToggleMute,
  onChangeAspectRatio,
  onBeginClipGesture,
  onCommitClipGesture,
  onUpdateClipTransform,
  onUpdateClipScale,
  onUpdateClipRotation,
  onFitSelectedToFrame,
  onSelectAnnotation,
  onUpdateAnnotationRect,
  onOpenContextMenu,
  onImportFiles,
  onSplitSelected,
  onFlipSelected,
  onDuplicateSelected,
  onDeleteSelected,
  mediaFrameTick = 0,
  renderTimeOverride = null,
  previewBadge = null,
}) => {
  const sectionRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const stageFileInputRef = useRef<HTMLInputElement | null>(null);
  const guidesPopoverRef = useRef<HTMLDivElement | null>(null);
  const guidesBtnRef = useRef<HTMLButtonElement | null>(null);
  const guidesDropdownRef = useRef<HTMLDivElement | null>(null);
  const safeZonePopoverRef = useRef<HTMLDivElement | null>(null);
  const safeZoneBtnRef = useRef<HTMLButtonElement | null>(null);
  const safeZoneDropdownRef = useRef<HTMLDivElement | null>(null);

  const [guides, setGuides] = useState<PreviewGuideSettings>(createDefaultPreviewGuides);
  const [guidesMenuOpen, setGuidesMenuOpen] = useState(false);
  const [guidesMenuPos, setGuidesMenuPos] = useState<{
    left: number;
    top?: number;
    bottom?: number;
    maxHeight: number;
  } | null>(null);
  const [safeZoneMenuOpen, setSafeZoneMenuOpen] = useState(false);
  const [safeZoneMenuPos, setSafeZoneMenuPos] = useState<{
    left: number;
    top?: number;
    bottom?: number;
    maxHeight: number;
  } | null>(null);
  const [snapHighlight, setSnapHighlight] = useState<{ x: boolean; y: boolean }>({
    x: false,
    y: false,
  });
  const [zoomMode, setZoomMode] = useState<ZoomMode>('fit');
  const [stageDragOver, setStageDragOver] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [stageViewport, setStageViewport] = useState<{ w: number; h: number }>({ w: 480, h: 360 });
  const [fitBox, setFitBox] = useState<{ w: number; h: number }>({ w: 280, h: 340 });

  const dragStateRef = useRef<{
    clipId: string;
    startClientX: number;
    startClientY: number;
    initX: number;
    initY: number;
  } | null>(null);
  const dragRafRef = useRef<number>(0);

  const scaleDragRef = useRef<{
    clipId: string;
    startClientX: number;
    startClientY: number;
    initScale: number;
  } | null>(null);

  const rotateDragRef = useRef<{
    clipId: string;
    centerX: number;
    centerY: number;
    startAngleDeg: number;
    initRotation: number;
  } | null>(null);

  const annDragRef = useRef<{
    clipId: string;
    annId: string;
    mode: 'move' | 'resize';
    startClientX: number;
    startClientY: number;
    initRect: { x: number; y: number; w: number; h: number };
  } | null>(null);

  const dims = getCanvasDimensions(project.aspectRatio);
  const frameStep = 1 / Math.max(1, project.fps || 30);

  const toggleGuide = (key: Exclude<keyof PreviewGuideSettings, 'platformSafeZone'>) => {
    setGuides((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const computePopoverPos = useCallback((btn: HTMLButtonElement | null, menuW: number, minPreferredAbove = 220) => {
    if (!btn) return null;
    const rect = btn.getBoundingClientRect();
    const left = Math.max(8, Math.min(window.innerWidth - menuW - 8, rect.right - menuW));
    const spaceAbove = rect.top - 8;
    const spaceBelow = window.innerHeight - rect.bottom - 8;
    if (spaceAbove >= minPreferredAbove || spaceAbove >= spaceBelow) {
      return {
        left,
        bottom: Math.max(8, window.innerHeight - rect.top + 6),
        maxHeight: Math.max(140, spaceAbove),
      };
    }
    return {
      left,
      top: Math.max(8, rect.bottom + 6),
      maxHeight: Math.max(140, spaceBelow),
    };
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (!guidesMenuOpen) {
      setGuidesMenuPos(null);
      return;
    }
    const update = () => setGuidesMenuPos(computePopoverPos(guidesBtnRef.current, 224, 260));
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [guidesMenuOpen, computePopoverPos]);

  useEffect(() => {
    if (!safeZoneMenuOpen) {
      setSafeZoneMenuPos(null);
      return;
    }
    const update = () => setSafeZoneMenuPos(computePopoverPos(safeZoneBtnRef.current, 188, 170));
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [safeZoneMenuOpen, computePopoverPos]);

  useEffect(() => {
    if (!guidesMenuOpen && !safeZoneMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        guidesMenuOpen &&
        !guidesPopoverRef.current?.contains(target) &&
        !guidesDropdownRef.current?.contains(target)
      ) {
        setGuidesMenuOpen(false);
      }
      if (
        safeZoneMenuOpen &&
        !safeZonePopoverRef.current?.contains(target) &&
        !safeZoneDropdownRef.current?.contains(target)
      ) {
        setSafeZoneMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setGuidesMenuOpen(false);
        setSafeZoneMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [guidesMenuOpen, safeZoneMenuOpen]);

  const handleToggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else if (sectionRef.current?.requestFullscreen) {
      void sectionRef.current.requestFullscreen().catch(() => {});
    }
  };

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const computeSize = () => {
      const rect = el.getBoundingClientRect();
      setStageViewport({ w: rect.width, h: rect.height });
      const rulerPad = guides.ruler ? 24 : 0;
      const availW = Math.max(100, rect.width - 52 - rulerPad);
      const availH = Math.max(100, rect.height - 48 - rulerPad);
      const ratio = dims.width / dims.height;

      let w = availW;
      let h = w / ratio;
      if (h > availH) {
        h = availH;
        w = h * ratio;
      }

      if (zoomMode === 'fit') {
        setFitBox({ w: Math.max(60, Math.round(w)), h: Math.max(60, Math.round(h)) });
      } else {
        const scale = zoomMode / 100;
        setFitBox({
          w: Math.max(60, Math.round(w * scale)),
          h: Math.max(60, Math.round(h * scale)),
        });
      }
    };

    computeSize();
    const ro = new ResizeObserver(computeSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [dims.width, dims.height, zoomMode, guides.ruler]);

  const effectiveStageTime = renderTimeOverride ?? playheadTime;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderProjectFrame({
      ctx,
      width: dims.width,
      height: dims.height,
      backgroundColor: project.backgroundColor,
      canvasBlur: project.canvasBlur ?? 0,
      tracks: project.tracks,
      clips: project.clips,
      mediaMap,
      elementCache,
      time: effectiveStageTime,
      selectedClipId: selectedClip?.id || null,
      showSelectionGuides: false,
      previewSnap: !isPlaying && renderTimeOverride === null,
    });
  }, [
    dims.width,
    dims.height,
    project.backgroundColor,
    project.canvasBlur,
    project.tracks,
    project.clips,
    mediaMap,
    elementCache,
    effectiveStageTime,
    selectedClip?.id,
    mediaFrameTick,
    isPlaying,
    renderTimeOverride,
  ]);

  const selectedTrack = useMemo(
    () => (selectedClip ? project.tracks.find((t) => t.id === selectedClip.trackId) : undefined),
    [selectedClip, project.tracks]
  );

  const isSelectedClipVisible = Boolean(
    selectedClip &&
      !selectedTrack?.hidden &&
      selectedClip.trackType !== 'audio' &&
      selectedClip.trackType !== 'effect' &&
      playheadTime >= selectedClip.startTime &&
      playheadTime <= selectedClip.startTime + selectedClip.duration
  );

  const projectedBounds = useMemo(() => {
    if (!isSelectedClipVisible || !selectedClip) return null;
    return computeClipProjectedBounds(selectedClip, dims.width, dims.height, playheadTime);
  }, [isSelectedClipVisible, selectedClip, dims.width, dims.height, playheadTime]);

  const canDragOnCanvas = Boolean(
    isSelectedClipVisible &&
      selectedClip &&
      (selectedClip.trackType === 'text' ||
        selectedClip.trackType === 'overlay' ||
        selectedClip.trackType === 'main')
  );

  const handleStageDragStart = (e: React.PointerEvent) => {
    if (!canDragOnCanvas || !selectedClip) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    onBeginClipGesture?.();
    dragStateRef.current = {
      clipId: selectedClip.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      initX: selectedClip.transform.x,
      initY: selectedClip.transform.y,
    };
  };

  const handleStageDragMove = (e: React.PointerEvent) => {
    const drag = dragStateRef.current;
    if (!drag || fitBox.w <= 0 || fitBox.h <= 0) return;
    const clientX = e.clientX;
    const clientY = e.clientY;
    if (dragRafRef.current) cancelAnimationFrame(dragRafRef.current);
    dragRafRef.current = requestAnimationFrame(() => {
      const dxNorm = (clientX - drag.startClientX) / fitBox.w;
      const dyNorm = (clientY - drag.startClientY) / fitBox.h;
      const snapped = snapCanvasPosition(
        drag.initX + dxNorm,
        drag.initY + dyNorm,
        guides.snapToCenter
      );
      setSnapHighlight({ x: snapped.snappedX, y: snapped.snappedY });
      onUpdateClipTransform(drag.clipId, snapped.x, snapped.y);
    });
  };

  const handleStageDragEnd = () => {
    if (dragRafRef.current) {
      cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = 0;
    }
    if (dragStateRef.current) {
      dragStateRef.current = null;
      setSnapHighlight({ x: false, y: false });
      onCommitClipGesture?.();
    }
  };

  const startCornerScale = (e: React.PointerEvent, cornerSignX: number, cornerSignY: number) => {
    if (!selectedClip || !onUpdateClipScale) return;
    e.stopPropagation();
    e.preventDefault();
    onBeginClipGesture?.();
    scaleDragRef.current = {
      clipId: selectedClip.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      initScale: selectedClip.transform.scale || 1,
    };

    let rafId = 0;
    const onMove = (ev: PointerEvent) => {
      const st = scaleDragRef.current;
      if (!st) return;
      const cx = ev.clientX;
      const cy = ev.clientY;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const dx = (cx - st.startClientX) * cornerSignX;
        const dy = (cy - st.startClientY) * cornerSignY;
        const delta = (dx + dy) / Math.max(120, (fitBox.w + fitBox.h) * 0.5);
        const nextScale = Number(Math.max(0.15, Math.min(3.0, st.initScale + delta)).toFixed(3));
        onUpdateClipScale(st.clipId, nextScale);
      });
    };

    const onUp = () => {
      if (rafId) cancelAnimationFrame(rafId);
      scaleDragRef.current = null;
      onCommitClipGesture?.();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startRotateDrag = (e: React.PointerEvent) => {
    if (!selectedClip || !onUpdateClipRotation || !projectedBounds || !stageRef.current) return;
    e.stopPropagation();
    e.preventDefault();
    const boxEl = (e.currentTarget as HTMLElement).parentElement;
    if (!boxEl) return;
    const rect = boxEl.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const startAngleDeg = (Math.atan2(e.clientY - centerY, e.clientX - centerX) * 180) / Math.PI;
    onBeginClipGesture?.();
    rotateDragRef.current = {
      clipId: selectedClip.id,
      centerX,
      centerY,
      startAngleDeg,
      initRotation: selectedClip.transform.rotation || 0,
    };

    let rafId = 0;
    const onMove = (ev: PointerEvent) => {
      const st = rotateDragRef.current;
      if (!st) return;
      const cx = ev.clientX;
      const cy = ev.clientY;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const curDeg = (Math.atan2(cy - st.centerY, cx - st.centerX) * 180) / Math.PI;
        let nextRot = Math.round(st.initRotation + (curDeg - st.startAngleDeg));
        while (nextRot > 180) nextRot -= 360;
        while (nextRot < -180) nextRot += 360;
        if (Math.abs(nextRot) <= 3) nextRot = 0;
        onUpdateClipRotation(st.clipId, nextRot);
      });
    };

    const onUp = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rotateDragRef.current = null;
      onCommitClipGesture?.();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const showAnnotationsOverlay = Boolean(
    isSelectedClipVisible && selectedClip?.annotations && selectedClip.annotations.length > 0
  );

  const startAnnotationDrag = (
    e: React.PointerEvent,
    annId: string,
    mode: 'move' | 'resize',
    initRect: { x: number; y: number; w: number; h: number }
  ) => {
    if (!selectedClip || !onUpdateAnnotationRect) return;
    e.stopPropagation();
    e.preventDefault();
    onSelectAnnotation?.(annId);
    onBeginClipGesture?.();

    annDragRef.current = {
      clipId: selectedClip.id,
      annId,
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      initRect,
    };

    let rafId = 0;
    const onMove = (ev: PointerEvent) => {
      const st = annDragRef.current;
      if (!st || fitBox.w <= 0 || fitBox.h <= 0) return;
      const cx = ev.clientX;
      const cy = ev.clientY;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const dx = (cx - st.startClientX) / fitBox.w;
        const dy = (cy - st.startClientY) / fitBox.h;
        if (st.mode === 'move') {
          const x = Math.max(0.05, Math.min(0.95, st.initRect.x + dx));
          const y = Math.max(0.05, Math.min(0.95, st.initRect.y + dy));
          onUpdateAnnotationRect(st.clipId, st.annId, {
            x,
            y,
            w: st.initRect.w,
            h: st.initRect.h,
          });
        } else {
          const w = Math.max(0.05, Math.min(0.95, st.initRect.w + dx * 2));
          const h = Math.max(0.03, Math.min(0.95, st.initRect.h + dy * 2));
          onUpdateAnnotationRect(st.clipId, st.annId, {
            x: st.initRect.x,
            y: st.initRect.y,
            w,
            h,
          });
        }
      });
    };

    const onUp = () => {
      if (rafId) cancelAnimationFrame(rafId);
      annDragRef.current = null;
      onCommitClipGesture?.();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const clampedToolbarStyle = useMemo(() => {
    if (!projectedBounds || stageViewport.w <= 0 || stageViewport.h <= 0) return null;
    const canvasLeft = (stageViewport.w - fitBox.w) / 2;
    const canvasTop = (stageViewport.h - fitBox.h) / 2;
    const boxTopInStage = canvasTop + (projectedBounds.centerYNorm - projectedBounds.heightNorm / 2) * fitBox.h;
    const boxCenterXInStage = canvasLeft + projectedBounds.centerXNorm * fitBox.w;
    const barHalfW = 104;
    const clampedX = Math.max(barHalfW + 12, Math.min(stageViewport.w - barHalfW - 12, boxCenterXInStage));
    const preferredY = boxTopInStage - 44;
    const clampedY = Math.max(10, Math.min(stageViewport.h - 44, preferredY));
    return {
      left: `${Math.round(clampedX)}px`,
      top: `${Math.round(clampedY)}px`,
    };
  }, [projectedBounds, stageViewport, fitBox]);

  const activeGuidesCount = [
    guides.grid,
    guides.centerGuide,
    guides.safeArea,
    guides.ruler,
    guides.snapToCenter,
    guides.platformSafeZone !== 'off',
  ].filter(Boolean).length;

  const activePlatformSpec =
    guides.platformSafeZone !== 'off' ? PLATFORM_SAFE_ZONES[guides.platformSafeZone] : null;

  const safeZoneWarnings = useMemo(() => {
    if (guides.platformSafeZone === 'off' || project.clips.length === 0) return [];
    return computeTextClipsSafeZoneWarnings(
      project.clips,
      project.tracks,
      effectiveStageTime,
      dims.width,
      dims.height,
      guides.platformSafeZone
    );
  }, [guides.platformSafeZone, project.clips, project.tracks, effectiveStageTime, dims.width, dims.height]);

  const safeZoneShortLabel =
    guides.platformSafeZone === 'facebook-reels'
      ? 'FB Reels'
      : guides.platformSafeZone === 'youtube-shorts'
        ? 'YT Shorts'
        : guides.platformSafeZone === 'tiktok'
          ? 'TikTok'
          : 'Off';

  const renderPlatformSafeZoneLayers = () => {
    if (!activePlatformSpec) return null;
    return (
      <>
        {/* Top Shaded UI Bar */}
        <div
          className="absolute top-0 left-0 right-0 bg-red-500/22 border-b border-dashed border-red-400/75 flex items-start justify-between px-2 pt-1"
          style={{ height: `${activePlatformSpec.topBlockedPct}%` }}
        >
          <span className="text-[9px] font-semibold text-red-100 bg-zinc-950/80 px-1.5 py-0.5 rounded">
            {activePlatformSpec.label} · Top Bar
          </span>
        </div>

        {/* Center Safe Rectangle Outline */}
        <div
          data-testid="preview-safezone-center-rect"
          className="absolute border-2 rounded-[3px]"
          style={{
            top: `${activePlatformSpec.topBlockedPct}%`,
            bottom: `${activePlatformSpec.bottomBlockedPct}%`,
            left: `${activePlatformSpec.leftSafePct}%`,
            right: `${activePlatformSpec.rightRailWidthPct + 2.5}%`,
            borderColor: activePlatformSpec.accentColor,
            boxShadow: `inset 0 0 0 1px ${activePlatformSpec.accentColor}40`,
          }}
        >
          <span
            className="absolute top-1 left-1.5 text-[9px] font-semibold tracking-wide px-1.5 py-0.5 rounded bg-zinc-950/85"
            style={{ color: activePlatformSpec.accentColor }}
          >
            SAFE TEXT & ACTION AREA
          </span>
        </div>

        {/* Right-Side Platform Like / Comment / Share Buttons Rail */}
        <div
          className="absolute right-[1.5%] flex flex-col items-center justify-around py-1.5 px-1 rounded-md bg-red-500/22 border border-dashed border-red-400/75"
          style={{
            top: `${activePlatformSpec.rightRailTopPct}%`,
            height: `${activePlatformSpec.rightRailBottomPct - activePlatformSpec.rightRailTopPct}%`,
            width: `${activePlatformSpec.rightRailWidthPct}%`,
          }}
        >
          {activePlatformSpec.buttons.map((btnLabel) => (
            <div key={btnLabel} className="flex flex-col items-center gap-0.5">
              <span className="w-3.5 h-3.5 rounded-full border border-white/80 bg-zinc-950/60 block" />
              <span className="text-[7px] leading-none text-white font-medium truncate max-w-full drop-shadow">
                {btnLabel}
              </span>
            </div>
          ))}
        </div>

        {/* Bottom Caption & Username Shaded Area */}
        <div
          className="absolute bottom-0 left-0 right-0 bg-red-500/22 border-t border-dashed border-red-400/75 flex flex-col justify-end p-2 gap-1"
          style={{ height: `${activePlatformSpec.bottomBlockedPct}%` }}
        >
          <div
            className="bg-zinc-950/75 border border-white/15 rounded px-1.5 py-1"
            style={{ width: `${100 - activePlatformSpec.rightRailWidthPct - 6}%` }}
          >
            <span className="block text-[9px] font-medium text-red-100 truncate">
              {activePlatformSpec.bottomCaptionHint}
            </span>
          </div>
        </div>
      </>
    );
  };

  return (
    <section
      ref={sectionRef}
      aria-label="Video preview player"
      className="flex flex-col flex-1 min-w-0 min-h-0 bg-zinc-900 overflow-hidden"
    >
      <input
        ref={stageFileInputRef}
        type="file"
        multiple
        accept="video/*,image/*,audio/*"
        onChange={(e) => {
          if (onImportFiles && e.target.files && e.target.files.length > 0) {
            void onImportFiles(e.target.files);
            e.target.value = '';
          }
        }}
        className="hidden"
      />

      {/* Preview Viewport Stage */}
      <div
        ref={stageRef}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            setStageDragOver(true);
          }
        }}
        onDragLeave={() => setStageDragOver(false)}
        onDrop={(e) => {
          setStageDragOver(false);
          if (onImportFiles && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            e.preventDefault();
            void onImportFiles(e.dataTransfer.files);
          }
        }}
        className={`flex-1 min-h-0 flex items-center justify-center p-5 bg-zinc-900 relative transition-shadow ${
          zoomMode !== 'fit' && zoomMode > 100 ? 'overflow-auto tc-scroll' : 'overflow-hidden'
        } ${stageDragOver ? 'ring-2 ring-inset ring-blue-500' : ''}`}
      >
        {/* Top-Left Stage Corner: Clean Undo / Redo */}
        {(onUndo || onRedo) && (
          <div className="hidden sm:flex items-center gap-1 absolute top-3 left-3 z-20">
            {onUndo && (
              <Tooltip label="Undo" shortcut="Ctrl+Z">
                <button
                  type="button"
                  onClick={onUndo}
                  disabled={!canUndo}
                  aria-label="Undo"
                  className="tc-smooth-btn w-8 h-8 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                >
                  <Undo2 className="w-4 h-4" />
                </button>
              </Tooltip>
            )}
            {onRedo && (
              <Tooltip label="Redo" shortcut="Ctrl+Shift+Z">
                <button
                  type="button"
                  onClick={onRedo}
                  disabled={!canRedo}
                  aria-label="Redo"
                  className="tc-smooth-btn w-8 h-8 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                >
                  <Redo2 className="w-4 h-4" />
                </button>
              </Tooltip>
            )}
          </div>
        )}

        {/* Top-Right Stage Badge(s): Live Preview Badge + Safe-Zone Text Overlap Warning */}
        {(previewBadge || safeZoneWarnings.length > 0) && project.clips.length > 0 && (
          <div className="pointer-events-none absolute top-3 right-3 z-20 flex flex-col items-end gap-1.5 max-w-[72%]">
            {previewBadge && (
              <div className="tc-pop-enter px-2.5 py-1 rounded-md bg-zinc-950/90 border border-blue-500/40 text-xs font-medium text-blue-300 shadow-lg backdrop-blur-xs">
                <span>{previewBadge}</span>
              </div>
            )}
            {safeZoneWarnings.length > 0 && (
              <div
                data-testid="safezone-text-warning"
                className="tc-pop-enter px-2.5 py-1 rounded-md bg-amber-950/95 border border-amber-400/75 text-[11px] font-medium text-amber-200 shadow-lg flex items-center gap-1.5"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="truncate">
                  &ldquo;{safeZoneWarnings[0].clipName}&rdquo; inside shaded {safeZoneWarnings[0].zones.join(' & ')}
                  {safeZoneWarnings.length > 1 ? ` (+${safeZoneWarnings.length - 1})` : ''}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Clamped Floating Quick-Bar when selected clip is visible at playhead */}
        {isSelectedClipVisible && selectedClip && clampedToolbarStyle && (
          <div
            style={clampedToolbarStyle}
            className="hidden sm:flex -translate-x-1/2 absolute z-30 items-center gap-0.5 px-1.5 py-1 rounded-lg bg-zinc-950/95 border border-zinc-800 shadow-2xl backdrop-blur-xs"
          >
            {onSplitSelected && (
              <Tooltip label="Split at Playhead" shortcut="S">
                <button
                  type="button"
                  onClick={onSplitSelected}
                  aria-label="Split selected clip"
                  className="h-7 px-2 rounded-md hover:bg-zinc-800 text-xs font-medium text-zinc-100 flex items-center gap-1 cursor-pointer"
                >
                  <Scissors className="w-3.5 h-3.5 text-blue-400" />
                  <span>Split</span>
                </button>
              </Tooltip>
            )}
            {onFlipSelected && (selectedClip.trackType === 'main' || selectedClip.trackType === 'overlay') && (
              <Tooltip label="Flip Horizontal">
                <button
                  type="button"
                  onClick={onFlipSelected}
                  aria-label="Flip horizontal"
                  className="h-7 w-7 rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 flex items-center justify-center cursor-pointer"
                >
                  <FlipHorizontal2 className="w-3.5 h-3.5" />
                </button>
              </Tooltip>
            )}
            {onFitSelectedToFrame && (
              <Tooltip label="Fit & Center in Frame">
                <button
                  type="button"
                  onClick={onFitSelectedToFrame}
                  aria-label="Fit clip to frame"
                  className="h-7 w-7 rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 flex items-center justify-center cursor-pointer"
                >
                  <Maximize className="w-3.5 h-3.5" />
                </button>
              </Tooltip>
            )}
            {onDuplicateSelected && (
              <Tooltip label="Duplicate" shortcut="Ctrl+D">
                <button
                  type="button"
                  onClick={onDuplicateSelected}
                  aria-label="Duplicate clip"
                  className="h-7 w-7 rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 flex items-center justify-center cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </Tooltip>
            )}
            {onDeleteSelected && (
              <Tooltip label="Delete" shortcut="Del">
                <button
                  type="button"
                  onClick={onDeleteSelected}
                  aria-label="Delete selected clip"
                  className="h-7 w-7 rounded-md hover:bg-red-500/15 text-zinc-400 hover:text-red-400 flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </Tooltip>
            )}
          </div>
        )}

        <div
          style={
            project.clips.length === 0
              ? { width: '100%', height: '100%' }
              : { width: `${fitBox.w}px`, height: `${fitBox.h}px` }
          }
          onContextMenu={(e) => {
            if (isSelectedClipVisible && selectedClip) {
              e.preventDefault();
              onOpenContextMenu(e, selectedClip);
            }
          }}
          className={`relative shrink-0 rounded-md ${
            project.clips.length === 0
              ? 'flex items-center justify-center'
              : 'bg-black shadow-[0_20px_50px_rgba(0,0,0,0.85)] border border-zinc-800'
          }`}
        >
          {/* Horizontal & Vertical Stage Rulers */}
          {guides.ruler && project.clips.length > 0 && (
            <>
              <div
                data-testid="preview-ruler-x"
                aria-hidden="true"
                className="pointer-events-none absolute -top-4 left-0 right-0 h-3.5 bg-zinc-950 border-b border-zinc-800 flex items-end justify-between px-0.5 text-[9px] tabular-nums text-zinc-400 select-none"
              >
                {['0', '25', '50', '75', '100%'].map((tk) => (
                  <span key={tk} className="leading-none pb-0.5">
                    {tk}
                  </span>
                ))}
              </div>
              <div
                data-testid="preview-ruler-y"
                aria-hidden="true"
                className="pointer-events-none absolute top-0 bottom-0 -left-5 w-4 bg-zinc-950 border-r border-zinc-800 flex flex-col items-end justify-between py-0.5 pr-0.5 text-[8px] tabular-nums text-zinc-400 select-none"
              >
                {['0', '25', '50', '75', '100'].map((tk) => (
                  <span key={tk} className="leading-none">
                    {tk}
                  </span>
                ))}
              </div>
            </>
          )}

          <canvas
            ref={canvasRef}
            data-testid="preview-canvas"
            width={dims.width}
            height={dims.height}
            onPointerDown={handleStageDragStart}
            onPointerMove={handleStageDragMove}
            onPointerUp={handleStageDragEnd}
            onPointerCancel={handleStageDragEnd}
            className={`w-full h-full block rounded-[4px] ${
              project.clips.length === 0
                ? 'opacity-0 pointer-events-none absolute inset-0'
                : canDragOnCanvas
                  ? 'cursor-move'
                  : 'cursor-default'
            }`}
          />

          {/* Selection Box with Crisp White Circular Corner Scale Handles & Bottom Rotation Knob */}
          {isSelectedClipVisible &&
            selectedClip &&
            projectedBounds &&
            project.clips.length > 0 &&
            !previewBadge && (
            <div
              data-testid="preview-selection-box"
              onPointerDown={handleStageDragStart}
              onPointerMove={handleStageDragMove}
              onPointerUp={handleStageDragEnd}
              onPointerCancel={handleStageDragEnd}
              style={{
                left: `${projectedBounds.centerXNorm * 100}%`,
                top: `${projectedBounds.centerYNorm * 100}%`,
                width: `${projectedBounds.widthNorm * 100}%`,
                height: `${projectedBounds.heightNorm * 100}%`,
                transform: `translate(-50%, -50%) rotate(${projectedBounds.rotation}deg)`,
              }}
              className="absolute border-[1.5px] border-blue-500 cursor-move z-20 will-change-transform"
            >
              {/* 4 White Circular Corner Resize Handles */}
              <button
                type="button"
                aria-label="Scale top-left"
                onPointerDown={(e) => startCornerScale(e, -1, -1)}
                className="absolute -top-1.5 -left-1.5 w-3 h-3 rounded-full bg-white border-2 border-blue-500 shadow cursor-nwse-resize"
              />
              <button
                type="button"
                aria-label="Scale top-right"
                onPointerDown={(e) => startCornerScale(e, 1, -1)}
                className="absolute -top-1.5 -right-1.5 w-3 h-3 rounded-full bg-white border-2 border-blue-500 shadow cursor-nesw-resize"
              />
              <button
                type="button"
                aria-label="Scale bottom-left"
                onPointerDown={(e) => startCornerScale(e, -1, 1)}
                className="absolute -bottom-1.5 -left-1.5 w-3 h-3 rounded-full bg-white border-2 border-blue-500 shadow cursor-nesw-resize"
              />
              <button
                type="button"
                aria-label="Scale bottom-right"
                onPointerDown={(e) => startCornerScale(e, 1, 1)}
                className="absolute -bottom-1.5 -right-1.5 w-3 h-3 rounded-full bg-white border-2 border-blue-500 shadow cursor-nwse-resize"
              />

              {/* Bottom Rotation Handle */}
              {onUpdateClipRotation && (
                <button
                  type="button"
                  aria-label="Rotate clip"
                  title="Drag to rotate"
                  onPointerDown={startRotateDrag}
                  className="absolute -bottom-7 left-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-white hover:bg-blue-50 text-zinc-950 border border-blue-500 shadow-md flex items-center justify-center cursor-grab active:cursor-grabbing"
                >
                  <RotateCw className="w-3 h-3 stroke-[2.2]" />
                </button>
              )}
            </div>
          )}

          {/* 3x3 Rule-of-Thirds Grid */}
          {guides.grid && project.clips.length > 0 && (
            <div
              data-testid="preview-grid-overlay"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3"
            >
              <div className="border-r border-b border-white/15" />
              <div className="border-r border-b border-white/15" />
              <div className="border-b border-white/15" />
              <div className="border-r border-b border-white/15" />
              <div className="border-r border-b border-white/15" />
              <div className="border-b border-white/15" />
              <div className="border-r border-white/15" />
              <div className="border-r border-white/15" />
              <div />
            </div>
          )}

          {/* Center Guide Crosshair */}
          {(guides.centerGuide || snapHighlight.x || snapHighlight.y) && project.clips.length > 0 && (
            <div
              data-testid="preview-center-guide"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
            >
              <div
                className={`absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[1px] transition-colors ${
                  snapHighlight.x ? 'bg-blue-500' : 'bg-white/20'
                }`}
              />
              <div
                className={`absolute left-0 right-0 top-1/2 -translate-y-1/2 h-[1px] transition-colors ${
                  snapHighlight.y ? 'bg-blue-500' : 'bg-white/20'
                }`}
              />
            </div>
          )}

          {/* Safe Area Overlay */}
          {guides.safeArea && project.clips.length > 0 && (
            <div
              data-testid="preview-safe-area"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
            >
              <div className="absolute inset-[5%] border border-amber-400/50 rounded-[2px]">
                <span className="absolute top-0.5 left-1 text-[9px] tabular-nums text-amber-300/90">
                  Action Safe
                </span>
              </div>
              <div className="absolute inset-[10%] border border-dashed border-blue-400/65 rounded-[2px]">
                <span className="absolute bottom-0.5 right-1 text-[9px] tabular-nums text-blue-400/90">
                  Title Safe
                </span>
              </div>
            </div>
          )}

          {/* Platform Social Safe-Zone Overlay (when timeline has clips) */}
          {activePlatformSpec && project.clips.length > 0 && (
            <div
              data-testid="preview-platform-safezone"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 overflow-hidden rounded-[4px] z-20"
            >
              {renderPlatformSafeZoneLayers()}
            </div>
          )}

          {/* Visual Clip Anchor Point Indicator */}
          {isSelectedClipVisible &&
            selectedClip &&
            (selectedClip.trackType === 'main' || selectedClip.trackType === 'overlay') &&
            ((selectedClip.transform.anchorX ?? 0) !== 0 || (selectedClip.transform.anchorY ?? 0) !== 0) && (
              <div
                aria-hidden="true"
                title="Anchor Point"
                className="pointer-events-none absolute w-3.5 h-3.5 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center z-20"
                style={{
                  left: `${(0.5 + selectedClip.transform.x + (selectedClip.transform.anchorX ?? 0)) * 100}%`,
                  top: `${(0.5 + selectedClip.transform.y + (selectedClip.transform.anchorY ?? 0)) * 100}%`,
                }}
              >
                <span className="w-2.5 h-2.5 rounded-full border border-amber-400 bg-zinc-950/80" />
                <span className="absolute w-3.5 h-[1px] bg-amber-400" />
                <span className="absolute h-3.5 w-[1px] bg-amber-400" />
              </div>
            )}

          {/* Interactive Documentary Highlight / Privacy Blur Handles */}
          {showAnnotationsOverlay &&
            selectedClip?.annotations?.map((ann) => {
              const localT = Math.max(0, playheadTime - selectedClip.startTime);
              const rect = evaluateAnnotationAtTime(ann, localT);
              const isAnnSelected = selectedAnnotationId === ann.id;
              return (
                <div
                  key={ann.id}
                  onPointerDown={(e) => startAnnotationDrag(e, ann.id, 'move', rect)}
                  style={{
                    left: `${(rect.x - rect.w / 2) * 100}%`,
                    top: `${(rect.y - rect.h / 2) * 100}%`,
                    width: `${rect.w * 100}%`,
                    height: `${rect.h * 100}%`,
                  }}
                  className={`absolute cursor-move rounded border transition-colors z-20 ${
                    isAnnSelected
                      ? 'border-blue-500 ring-1 ring-blue-500/70 bg-blue-500/10'
                      : 'border-amber-300/75 hover:border-white bg-transparent'
                  }`}
                >
                  <span
                    className={`pointer-events-none absolute -top-4 left-0 px-1 rounded-[3px] text-[9px] font-semibold uppercase tracking-wide whitespace-nowrap ${
                      isAnnSelected
                        ? 'bg-blue-600 text-white'
                        : 'bg-zinc-900/90 text-amber-200'
                    }`}
                  >
                    {ann.label || ann.kind}
                  </span>
                  <button
                    type="button"
                    aria-label={`Resize ${ann.label || ann.kind}`}
                    onPointerDown={(e) => startAnnotationDrag(e, ann.id, 'resize', rect)}
                    className="absolute -right-1.5 -bottom-1.5 w-3 h-3 rounded-full bg-zinc-100 border border-zinc-950 cursor-nwse-resize"
                  />
                </div>
              );
            })}

          {/* Platform Social Safe-Zone Overlay preview even on empty stage */}
          {activePlatformSpec && project.clips.length === 0 && (
            <div
              data-testid="preview-platform-safezone"
              aria-hidden="true"
              style={{ width: `${fitBox.w}px`, height: `${fitBox.h}px` }}
              className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-[4px] border border-zinc-700/70 overflow-hidden z-10"
            >
              {renderPlatformSafeZoneLayers()}
            </div>
          )}

          {/* Empty First-Launch Upload Prompt */}
          {project.clips.length === 0 && (
            <button
              type="button"
              onClick={() => stageFileInputRef.current?.click()}
              className="relative z-20 flex flex-col items-center justify-center p-8 text-center rounded-xl border border-dashed border-zinc-700 hover:border-blue-500/70 bg-zinc-950/75 hover:bg-zinc-950 transition-colors cursor-pointer group"
            >
              <span className="w-12 h-12 rounded-full bg-blue-600 group-hover:bg-blue-500 text-white flex items-center justify-center transition-colors mb-3 shadow-md">
                <Plus className="w-6 h-6 stroke-[2.2]" />
              </span>
              <span className="text-sm font-semibold text-zinc-200">Import media to begin</span>
              <span className="text-xs text-zinc-400 mt-1">
                Drop video, photo, or audio files anywhere here
              </span>
            </button>
          )}
        </div>

        {/* Bottom-Right Stage Corner: Quiet Fullscreen Toggle */}
        <div className="hidden sm:flex items-center absolute bottom-3 right-3 z-20">
          <Tooltip label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}>
            <button
              type="button"
              onClick={handleToggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen preview'}
              className="w-8 h-8 rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 flex items-center justify-center transition-colors cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
          </Tooltip>
        </div>
      </div>

      {/* Unified Transport & Canvas Controls Bar */}
      <div className="h-12 shrink-0 px-3 sm:px-4 border-t border-zinc-800 bg-zinc-950 flex items-center justify-between gap-2 select-none">
        {/* Left: Frame Precision Stepper */}
        <div className="hidden md:flex items-center gap-0.5 shrink-0">
          <Tooltip label="Previous Frame" shortcut="←">
            <button
              type="button"
              onClick={() => onSeek(Math.max(0, Number((playheadTime - frameStep).toFixed(3))))}
              aria-label="Step backward 1 frame"
              className="tc-smooth-btn w-7 h-7 flex items-center justify-center rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </Tooltip>
          <Tooltip label="Next Frame" shortcut="→">
            <button
              type="button"
              onClick={() =>
                onSeek(Math.min(Math.max(frameStep, totalDuration), Number((playheadTime + frameStep).toFixed(3))))
              }
              aria-label="Step forward 1 frame"
              className="tc-smooth-btn w-7 h-7 flex items-center justify-center rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </Tooltip>
        </div>

        {/* Center: |◀ | -5s | Prominent White Circular Play/Pause | +5s | Timecode */}
        <div className="flex items-center gap-2 sm:gap-2.5 mx-auto shrink-0">
          <Tooltip label="Jump to Start">
            <button
              type="button"
              onClick={() => onSeek(0)}
              aria-label="Skip to start"
              className="tc-smooth-btn w-7 h-7 flex items-center justify-center rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 cursor-pointer"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
          </Tooltip>

          <Tooltip label="Seek Backward 5s">
            <button
              type="button"
              onClick={() => onSeek(Math.max(0, Number((playheadTime - 5).toFixed(2))))}
              aria-label="Seek backward 5 seconds"
              className="tc-smooth-btn w-7 h-7 flex items-center justify-center rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </Tooltip>

          <Tooltip label={isPlaying ? 'Pause' : 'Play'} shortcut="Space">
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Pause playback' : 'Play preview'}
              data-testid="play-toggle-btn"
              className="w-9 h-9 flex items-center justify-center rounded-full bg-zinc-100 hover:bg-white hover:scale-105 active:scale-95 text-zinc-950 shadow-md transition-all duration-200 cursor-pointer"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-zinc-950" />
              ) : (
                <Play className="w-4 h-4 fill-zinc-950 ml-0.5" />
              )}
            </button>
          </Tooltip>

          <Tooltip label="Seek Forward 5s">
            <button
              type="button"
              onClick={() =>
                onSeek(Math.min(Math.max(0.5, totalDuration), Number((playheadTime + 5).toFixed(2))))
              }
              aria-label="Seek forward 5 seconds"
              className="tc-smooth-btn w-7 h-7 flex items-center justify-center rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>
          </Tooltip>

          <div className="flex items-center gap-1 font-mono-num text-xs pl-1.5 shrink-0">
            <span className="text-zinc-100 font-semibold" data-testid="current-timecode">
              {formatTimecode(playheadTime)}
            </span>
            <span className="text-zinc-600">/</span>
            <span className="text-zinc-400" data-testid="total-timecode">
              {formatTimecode(totalDuration)}
            </span>
          </div>
        </div>

        {/* Right: Aspect Ratio | Guides Popover | Zoom | Mute */}
        <div className="flex items-center gap-1.5 shrink-0">
          <Tooltip label="Canvas Aspect Ratio">
            <select
              aria-label="Canvas aspect ratio"
              value={project.aspectRatio}
              onChange={(e) => onChangeAspectRatio(e.target.value as AspectRatio)}
              className="h-7 px-2 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 outline-none transition-colors cursor-pointer"
            >
              {RATIOS.map((r) => (
                <option key={r} value={r} className="bg-zinc-900">
                  {r}
                </option>
              ))}
            </select>
          </Tooltip>

          {/* Direct Safe Zone Toggle in Preview Toolbar */}
          <div className="relative" ref={safeZonePopoverRef}>
            <Tooltip label="Platform Safe Zone Overlay">
              <button
                ref={safeZoneBtnRef}
                type="button"
                data-testid="preview-safezone-btn"
                onClick={() => {
                  setGuidesMenuOpen(false);
                  setSafeZoneMenuOpen((o) => !o);
                }}
                aria-label="Safe Zone"
                aria-expanded={safeZoneMenuOpen}
                className={`tc-smooth-btn h-7 px-2 rounded-md flex items-center gap-1 text-xs font-medium cursor-pointer border transition-colors ${
                  guides.platformSafeZone !== 'off'
                    ? 'bg-blue-600/20 text-blue-300 border-blue-500/50'
                    : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border-zinc-800'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {guides.platformSafeZone === 'off' ? 'Safe Zone' : `Safe Zone · ${safeZoneShortLabel}`}
                </span>
              </button>
            </Tooltip>

            {safeZoneMenuOpen &&
              safeZoneMenuPos &&
              createPortal(
                <div
                  ref={safeZoneDropdownRef}
                  data-testid="preview-safezone-menu"
                  role="menu"
                  style={{
                    position: 'fixed',
                    left: `${safeZoneMenuPos.left}px`,
                    ...(safeZoneMenuPos.bottom !== undefined
                      ? { bottom: `${safeZoneMenuPos.bottom}px` }
                      : { top: `${safeZoneMenuPos.top}px` }),
                    maxHeight: `${safeZoneMenuPos.maxHeight}px`,
                  }}
                  className="tc-pop-enter w-48 rounded-lg bg-zinc-900 border border-zinc-800 p-1.5 shadow-2xl z-[120] space-y-0.5 overflow-y-auto tc-scroll"
                >
                  {(
                    [
                      { id: 'off', label: 'Off' },
                      { id: 'facebook-reels', label: 'Facebook Reels' },
                      { id: 'youtube-shorts', label: 'YouTube Shorts' },
                      { id: 'tiktok', label: 'TikTok' },
                    ] as Array<{ id: PlatformSafeZone; label: string }>
                  ).map((pz) => {
                    const selected = guides.platformSafeZone === pz.id;
                    return (
                      <button
                        key={pz.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={selected}
                        onClick={() => {
                          setGuides((prev) => ({ ...prev, platformSafeZone: pz.id }));
                          setSafeZoneMenuOpen(false);
                        }}
                        className={`w-full px-2.5 py-1.5 rounded-md text-left text-xs flex items-center justify-between cursor-pointer transition-colors ${
                          selected
                            ? 'bg-blue-500/20 text-blue-300 font-medium'
                            : 'text-zinc-200 hover:bg-zinc-800'
                        }`}
                      >
                        <span>{pz.label}</span>
                        <span
                          className={`w-2 h-2 rounded-full ${selected ? 'bg-blue-400' : 'bg-zinc-700'}`}
                        />
                      </button>
                    );
                  })}
                </div>,
                document.body
              )}
          </div>

          {/* Compact Guides & Snapping Popover */}
          <div className="hidden sm:block relative" ref={guidesPopoverRef}>
            <Tooltip label="Stage Guides & Snap">
              <button
                ref={guidesBtnRef}
                type="button"
                onClick={() => {
                  setSafeZoneMenuOpen(false);
                  setGuidesMenuOpen((o) => !o);
                }}
                aria-label="Toggle guides menu"
                aria-expanded={guidesMenuOpen}
                className={`tc-smooth-btn h-7 px-2 rounded-md flex items-center gap-1 text-xs font-medium cursor-pointer ${
                  guidesMenuOpen || activeGuidesCount > 1
                    ? 'bg-zinc-800 text-blue-400 border border-blue-500/40'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Guides</span>
              </button>
            </Tooltip>

            {guidesMenuOpen &&
              guidesMenuPos &&
              createPortal(
                <div
                  ref={guidesDropdownRef}
                  data-testid="preview-guides-menu"
                  role="menu"
                  style={{
                    position: 'fixed',
                    left: `${guidesMenuPos.left}px`,
                    ...(guidesMenuPos.bottom !== undefined
                      ? { bottom: `${guidesMenuPos.bottom}px` }
                      : { top: `${guidesMenuPos.top}px` }),
                    maxHeight: `${guidesMenuPos.maxHeight}px`,
                  }}
                  className="tc-pop-enter w-56 rounded-lg bg-zinc-900 border border-zinc-800 p-1.5 shadow-2xl z-[120] space-y-0.5 overflow-y-auto tc-scroll"
                >
                  {[
                    { key: 'snapToCenter' as const, label: 'Center Snap', icon: <Magnet className="w-3.5 h-3.5" /> },
                    { key: 'grid' as const, label: '3×3 Grid', icon: <Grid3X3 className="w-3.5 h-3.5" /> },
                    { key: 'centerGuide' as const, label: 'Center Crosshair', icon: <Crosshair className="w-3.5 h-3.5" /> },
                    { key: 'safeArea' as const, label: 'Safe Margins', icon: <Frame className="w-3.5 h-3.5" /> },
                    { key: 'ruler' as const, label: 'Stage Rulers', icon: <Ruler className="w-3.5 h-3.5" /> },
                  ].map((item) => {
                    const active = guides[item.key];
                    return (
                      <button
                        key={item.key}
                        type="button"
                        role="menuitemcheckbox"
                        aria-checked={active}
                        onClick={() => toggleGuide(item.key)}
                        className={`w-full px-2.5 py-1.5 rounded-md text-left text-xs flex items-center justify-between cursor-pointer transition-colors ${
                          active ? 'bg-blue-500/15 text-blue-400' : 'text-zinc-200 hover:bg-zinc-800'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          {item.icon}
                          <span>{item.label}</span>
                        </span>
                        <span className={`w-2 h-2 rounded-full ${active ? 'bg-blue-500' : 'bg-zinc-700'}`} />
                      </button>
                    );
                  })}

                  <div className="my-1 border-t border-zinc-800 pt-1.5 px-1.5 pb-1 space-y-1">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                      <Smartphone className="w-3 h-3" />
                      <span>Platform Safe Zone</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          { id: 'off', label: 'Off' },
                          { id: 'facebook-reels', label: 'Facebook Reels' },
                          { id: 'youtube-shorts', label: 'YouTube Shorts' },
                          { id: 'tiktok', label: 'TikTok' },
                        ] as Array<{ id: PlatformSafeZone; label: string }>
                      ).map((pz) => {
                        const selected = guides.platformSafeZone === pz.id;
                        return (
                          <button
                            key={pz.id}
                            type="button"
                            role="menuitemradio"
                            aria-checked={selected}
                            onClick={() =>
                              setGuides((prev) => ({ ...prev, platformSafeZone: pz.id }))
                            }
                            className={`px-2 py-1 rounded text-[11px] font-medium text-left truncate transition-colors cursor-pointer ${
                              selected
                                ? 'bg-blue-500/20 text-blue-300 border border-blue-500/50'
                                : 'bg-zinc-950/70 text-zinc-300 hover:bg-zinc-800 border border-zinc-800'
                            }`}
                          >
                            {pz.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>,
                document.body
              )}
          </div>

          <Tooltip label="Preview Zoom">
            <select
              aria-label="Preview zoom percentage"
              value={zoomMode}
              onChange={(e) => {
                const raw = e.target.value;
                setZoomMode(raw === 'fit' ? 'fit' : (Number(raw) as ZoomMode));
              }}
              className="hidden sm:block h-7 px-2 rounded-md bg-zinc-900 border border-zinc-800 text-xs tabular-nums text-zinc-200 outline-none cursor-pointer"
            >
              {ZOOM_OPTIONS.map((opt) => (
                <option key={String(opt.value)} value={opt.value} className="bg-zinc-900">
                  {opt.label}
                </option>
              ))}
            </select>
          </Tooltip>

          <Tooltip label={isMuted ? 'Unmute Audio' : 'Mute Audio'}>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? 'Unmute preview audio' : 'Mute preview audio'}
              className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer"
            >
              {isMuted ? (
                <VolumeX className="w-4 h-4 text-red-400" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
          </Tooltip>
        </div>
      </div>
    </section>
  );
};
