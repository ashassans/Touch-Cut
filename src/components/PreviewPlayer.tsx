import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ChevronDown,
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
  RotateCcw,
  RotateCw,
  Ruler,
  Scissors,
  SkipBack,
  SlidersHorizontal,
  Smartphone,
  SplitSquareHorizontal,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AspectRatio,
  MediaAsset,
  ProjectDocument,
  TimelineClip,
} from '../types/editor';
import { computeEffectiveClipAudioGain } from '../services/audioDsp';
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
import { createDefaultAdjustments, getSourceTimeForClip } from '../utils/timeline';
import { getUiCopy, type UiLocale } from '../utils/uiLocale';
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
  onUpdateClipText?: (clipId: string, text: string) => void;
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
  uiLocale?: UiLocale;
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
  selectedClip,
  selectedAnnotationId,
  mediaMap,
  elementCache,
  onTogglePlay,
  onSeek,
  onToggleMute,
  onChangeAspectRatio,
  onBeginClipGesture,
  onCommitClipGesture,
  onUpdateClipTransform,
  onUpdateClipScale,
  onUpdateClipRotation,
  onUpdateClipText,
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
  uiLocale = 'en',
}) => {
  const copy = getUiCopy(uiLocale);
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
  const [inlineEditingClipId, setInlineEditingClipId] = useState<string | null>(null);
  const [inlineTextDraft, setInlineTextDraft] = useState('');
  const [activeHudMode, setActiveHudMode] = useState<'move' | 'scale' | 'rotate' | null>(null);
  const [compareMode, setCompareMode] = useState(false);
  const [compareSplit, setCompareSplit] = useState(0.5);
  const inlineInputRef = useRef<HTMLTextAreaElement | null>(null);
  const compareContainerRef = useRef<HTMLDivElement | null>(null);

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

  useEffect(() => {
    if (!inlineEditingClipId) return;
    if (!selectedClip || selectedClip.id !== inlineEditingClipId) {
      setInlineEditingClipId(null);
    }
  }, [inlineEditingClipId, selectedClip]);

  const openInlineTextEditor = useCallback(() => {
    if (!isSelectedClipVisible || !selectedClip || selectedClip.trackType !== 'text' || !onUpdateClipText) {
      return;
    }
    onBeginClipGesture?.();
    setInlineTextDraft(selectedClip.textStyle?.text ?? selectedClip.name);
    setInlineEditingClipId(selectedClip.id);
    requestAnimationFrame(() => {
      inlineInputRef.current?.focus();
      inlineInputRef.current?.select();
    });
  }, [isSelectedClipVisible, selectedClip, onUpdateClipText, onBeginClipGesture]);

  const closeInlineTextEditor = useCallback(() => {
    if (!inlineEditingClipId) return;
    setInlineEditingClipId(null);
    onCommitClipGesture?.();
  }, [inlineEditingClipId, onCommitClipGesture]);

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

    if (compareMode && project.clips.length > 0) {
      const splitPx = Math.max(1, Math.min(dims.width - 1, Math.round(dims.width * compareSplit)));
      const rawClips = project.clips
        .filter((c) => c.trackType !== 'effect')
        .map((c) => ({
          ...c,
          filter: 'none' as const,
          adjustments: createDefaultAdjustments(),
          chromaKey: undefined,
        }));
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, splitPx, dims.height);
      ctx.clip();
      renderProjectFrame({
        ctx,
        width: dims.width,
        height: dims.height,
        backgroundColor: project.backgroundColor,
        canvasBlur: 0,
        tracks: project.tracks,
        clips: rawClips,
        mediaMap,
        elementCache,
        time: effectiveStageTime,
        selectedClipId: null,
        showSelectionGuides: false,
        previewSnap: !isPlaying && renderTimeOverride === null,
      });
      ctx.restore();
    }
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
    compareMode,
    compareSplit,
  ]);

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
    setActiveHudMode('move');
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
      setActiveHudMode(null);
      setSnapHighlight({ x: false, y: false });
      onCommitClipGesture?.();
    }
  };

  const startCornerScale = (e: React.PointerEvent, cornerSignX: number, cornerSignY: number) => {
    if (!selectedClip || !onUpdateClipScale) return;
    e.stopPropagation();
    e.preventDefault();
    onBeginClipGesture?.();
    setActiveHudMode('scale');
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
      setActiveHudMode(null);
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
    setActiveHudMode('rotate');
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
      setActiveHudMode(null);
      onCommitClipGesture?.();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startCompareDrag = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const updateFromClientX = (clientX: number) => {
      const box = compareContainerRef.current?.getBoundingClientRect();
      if (!box || box.width <= 0) return;
      const next = Math.max(0.08, Math.min(0.92, (clientX - box.left) / box.width));
      setCompareSplit(Number(next.toFixed(3)));
    };
    updateFromClientX(e.clientX);
    const onMove = (ev: PointerEvent) => updateFromClientX(ev.clientX);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const liveAudioPeak = useMemo(() => {
    if (!isPlaying || isMuted || project.clips.length === 0) {
      return { left: 0, right: 0 };
    }
    let peak = 0;
    for (const clip of project.clips) {
      if (clip.trackType !== 'audio' && clip.trackType !== 'main' && clip.trackType !== 'overlay') {
        continue;
      }
      if (effectiveStageTime < clip.startTime || effectiveStageTime > clip.startTime + clip.duration) {
        continue;
      }
      const gain = computeEffectiveClipAudioGain(
        clip,
        project.clips,
        project.tracks,
        effectiveStageTime,
        isMuted
      );
      if (gain <= 0.005) continue;
      const asset = clip.mediaId ? mediaMap.get(clip.mediaId) : undefined;
      let amp = 0.45;
      if (asset?.waveform && asset.waveform.length > 0) {
        const srcT = getSourceTimeForClip(clip, effectiveStageTime);
        const srcDur = Math.max(0.1, asset.duration || clip.sourceDuration || clip.duration);
        const idx = Math.min(
          asset.waveform.length - 1,
          Math.max(0, Math.floor((srcT / srcDur) * asset.waveform.length))
        );
        amp = asset.waveform[idx] ?? 0.35;
      } else if (clip.trackType !== 'audio') {
        continue;
      }
      peak = Math.min(1, peak + amp * gain);
    }
    if (peak <= 0.01) return { left: 0, right: 0 };
    return {
      left: Math.min(1, peak * (0.9 + 0.1 * Math.sin(effectiveStageTime * 17))),
      right: Math.min(1, peak * (0.9 + 0.1 * Math.cos(effectiveStageTime * 13))),
    };
  }, [isPlaying, isMuted, project.clips, project.tracks, effectiveStageTime, mediaMap]);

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
      className="@container flex flex-col flex-1 min-w-0 min-h-0 bg-[#0F1114] overflow-hidden"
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
        className={`flex-1 min-h-0 flex items-center justify-center p-4 bg-[#0F1114] relative transition-shadow ${
          zoomMode !== 'fit' && zoomMode > 100 ? 'overflow-auto tc-scroll' : 'overflow-hidden'
        } ${stageDragOver ? 'ring-2 ring-inset ring-[#00E5D1]' : ''}`}
      >
        {/* Top-Right Stage Badge(s): Live Preview Badge + Safe-Zone Text Overlap Warning */}
        {(previewBadge || safeZoneWarnings.length > 0) && project.clips.length > 0 && (
          <div className="pointer-events-none absolute top-3 right-3 z-20 flex flex-col items-end gap-1.5 max-w-[72%]">
            {previewBadge && (
              <div className="tc-pop-enter px-2.5 py-1 rounded-lg bg-[#17191D]/95 border border-[#00E5D1]/45 text-xs font-medium text-[#00E5D1] shadow-lg backdrop-blur-xs">
                <span>{previewBadge}</span>
              </div>
            )}
            {safeZoneWarnings.length > 0 && (
              <div
                data-testid="safezone-text-warning"
                className="tc-pop-enter px-2.5 py-1 rounded-lg bg-amber-950/95 border border-amber-400/75 text-[11px] font-medium text-amber-200 shadow-lg flex items-center gap-1.5"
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
        {isSelectedClipVisible && selectedClip && clampedToolbarStyle && !inlineEditingClipId && (
          <div
            style={clampedToolbarStyle}
            className="hidden sm:flex -translate-x-1/2 absolute z-30 items-center gap-0.5 px-1.5 py-1 rounded-lg bg-[#17191D]/95 border border-[#2E3138] shadow-2xl backdrop-blur-xs"
          >
            {onSplitSelected && (
              <Tooltip label="Split at Playhead" shortcut="S">
                <button
                  type="button"
                  onClick={onSplitSelected}
                  aria-label="Split selected clip"
                  className="h-7 px-2 rounded-lg hover:bg-[#22252B] text-xs font-medium text-zinc-100 flex items-center gap-1 cursor-pointer"
                >
                  <Scissors className="w-3.5 h-3.5 text-[#00E5D1]" />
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
                  className="h-7 w-7 rounded-lg hover:bg-[#22252B] text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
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
                  className="h-7 w-7 rounded-lg hover:bg-[#22252B] text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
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
                  className="h-7 w-7 rounded-lg hover:bg-[#22252B] text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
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
                  className="h-7 w-7 rounded-lg hover:bg-red-500/15 text-zinc-400 hover:text-red-400 flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </Tooltip>
            )}
          </div>
        )}

        {/* Floating Live Transform HUD during Drag / Scale / Rotate */}
        {activeHudMode && isSelectedClipVisible && selectedClip && (
          <div
            data-testid="preview-transform-hud"
            className="pointer-events-none tc-pop-enter absolute top-3 left-3 z-30 px-2.5 py-1.5 rounded-lg bg-[#17191D]/95 border border-[#00E5D1]/60 shadow-xl backdrop-blur-xs flex items-center gap-2 font-mono-num tabular-nums text-[11px] text-zinc-100"
          >
            <span>
              X:{Math.round(selectedClip.transform.x * 100) >= 0 ? `+${Math.round(selectedClip.transform.x * 100)}` : Math.round(selectedClip.transform.x * 100)}%
            </span>
            <span className="text-zinc-500">·</span>
            <span>
              Y:{Math.round(selectedClip.transform.y * 100) >= 0 ? `+${Math.round(selectedClip.transform.y * 100)}` : Math.round(selectedClip.transform.y * 100)}%
            </span>
            <span className="text-zinc-500">·</span>
            <span>{Math.round((selectedClip.transform.scale || 1) * 100)}%</span>
            <span className="text-zinc-500">·</span>
            <span>{Math.round(selectedClip.transform.rotation || 0)}°</span>
            {(snapHighlight.x || snapHighlight.y) && (
              <span className="px-1.5 py-0.5 rounded bg-[#00E5D1] text-[#090B0E] font-sans font-bold text-[9px] tracking-wide">
                CENTERED
              </span>
            )}
          </div>
        )}

        <div
          ref={compareContainerRef}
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
              : 'bg-black shadow-[0_20px_50px_rgba(0,0,0,0.85)] border border-[#2E3138]'
          }`}
        >
          {/* Horizontal & Vertical Stage Rulers */}
          {guides.ruler && project.clips.length > 0 && (
            <>
              <div
                data-testid="preview-ruler-x"
                aria-hidden="true"
                className="pointer-events-none absolute -top-4 left-0 right-0 h-3.5 bg-[#17191D] border-b border-[#2E3138] flex items-end justify-between px-0.5 text-[9px] tabular-nums text-zinc-400 select-none"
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
                className="pointer-events-none absolute top-0 bottom-0 -left-5 w-4 bg-[#17191D] border-r border-[#2E3138] flex flex-col items-end justify-between py-0.5 pr-0.5 text-[8px] tabular-nums text-zinc-400 select-none"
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
            onDoubleClick={openInlineTextEditor}
            className={`w-full h-full block rounded-[4px] ${
              project.clips.length === 0
                ? 'opacity-0 pointer-events-none absolute inset-0'
                : canDragOnCanvas
                  ? 'cursor-move'
                  : 'cursor-default'
            }`}
          />

          {/* Before / After Comparison Wipe Divider & Labels */}
          {compareMode && project.clips.length > 0 && (
            <div className="pointer-events-none absolute inset-0 z-25 overflow-hidden rounded-[4px]">
              <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/75 border border-white/20 text-[9px] font-bold tracking-wider text-zinc-200">
                ORIGINAL
              </span>
              <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-[#00E5D1]/20 border border-[#00E5D1]/50 text-[9px] font-bold tracking-wider text-[#00E5D1]">
                GRADED
              </span>
              <div
                data-testid="preview-compare-divider"
                onPointerDown={startCompareDrag}
                style={{ left: `${compareSplit * 100}%` }}
                className="pointer-events-auto absolute top-0 bottom-0 -translate-x-1/2 w-5 flex items-center justify-center cursor-ew-resize group"
              >
                <div className="w-[2px] h-full bg-white shadow-[0_0_8px_rgba(0,0,0,0.8)]" />
                <div className="absolute w-6 h-6 rounded-full bg-white text-[#090B0E] border-2 border-[#00E5D1] shadow-lg flex items-center justify-center text-[10px] font-bold">
                  ↔
                </div>
              </div>
            </div>
          )}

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
              onDoubleClick={(e) => {
                e.stopPropagation();
                openInlineTextEditor();
              }}
              style={{
                left: `${projectedBounds.centerXNorm * 100}%`,
                top: `${projectedBounds.centerYNorm * 100}%`,
                width: `${projectedBounds.widthNorm * 100}%`,
                height: `${projectedBounds.heightNorm * 100}%`,
                transform: `translate(-50%, -50%) rotate(${projectedBounds.rotation}deg)`,
              }}
              className="absolute border-[1.5px] border-[#00E5D1] cursor-move z-20 will-change-transform"
            >
              {/* 4 White Circular Corner Resize Handles */}
              <button
                type="button"
                aria-label="Scale top-left"
                onPointerDown={(e) => startCornerScale(e, -1, -1)}
                className="absolute -top-1.5 -left-1.5 w-3 h-3 rounded-full bg-white border-2 border-[#00E5D1] shadow cursor-nwse-resize"
              />
              <button
                type="button"
                aria-label="Scale top-right"
                onPointerDown={(e) => startCornerScale(e, 1, -1)}
                className="absolute -top-1.5 -right-1.5 w-3 h-3 rounded-full bg-white border-2 border-[#00E5D1] shadow cursor-nesw-resize"
              />
              <button
                type="button"
                aria-label="Scale bottom-left"
                onPointerDown={(e) => startCornerScale(e, -1, 1)}
                className="absolute -bottom-1.5 -left-1.5 w-3 h-3 rounded-full bg-white border-2 border-[#00E5D1] shadow cursor-nesw-resize"
              />
              <button
                type="button"
                aria-label="Scale bottom-right"
                onPointerDown={(e) => startCornerScale(e, 1, 1)}
                className="absolute -bottom-1.5 -right-1.5 w-3 h-3 rounded-full bg-white border-2 border-[#00E5D1] shadow cursor-nwse-resize"
              />

              {/* Bottom Rotation Handle */}
              {onUpdateClipRotation && (
                <button
                  type="button"
                  aria-label="Rotate clip"
                  title="Drag to rotate"
                  onPointerDown={startRotateDrag}
                  className="absolute -bottom-7 left-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-white hover:bg-[#00E5D1]/20 text-[#090B0E] border border-[#00E5D1] shadow-md flex items-center justify-center cursor-grab active:cursor-grabbing"
                >
                  <RotateCw className="w-3 h-3 stroke-[2.2]" />
                </button>
              )}
            </div>
          )}

          {/* Inline Double-Click Text Editor Overlay on Preview Canvas */}
          {inlineEditingClipId &&
            isSelectedClipVisible &&
            selectedClip?.id === inlineEditingClipId &&
            projectedBounds && (
              <div
                style={{
                  left: `${Math.max(18, Math.min(82, projectedBounds.centerXNorm * 100))}%`,
                  top: `${Math.max(15, Math.min(85, projectedBounds.centerYNorm * 100))}%`,
                }}
                className="absolute -translate-x-1/2 -translate-y-1/2 z-30 min-w-[200px] max-w-[85%]"
                onPointerDown={(e) => e.stopPropagation()}
              >
                <textarea
                  ref={inlineInputRef}
                  data-testid="preview-inline-text-editor"
                  value={inlineTextDraft}
                  rows={2}
                  onChange={(e) => {
                    const next = e.target.value;
                    setInlineTextDraft(next);
                    onUpdateClipText?.(inlineEditingClipId, next);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) {
                      e.preventDefault();
                      closeInlineTextEditor();
                    }
                  }}
                  onBlur={closeInlineTextEditor}
                  placeholder="Edit text..."
                  className="w-full min-w-[200px] px-3 py-2 rounded-lg bg-[#17191D]/95 border-2 border-[#00E5D1] text-white text-sm font-medium text-center shadow-2xl outline-none resize-none"
                />
                <span className="mt-1 block text-center text-[10px] text-zinc-300 bg-[#0F1114]/90 px-2 py-0.5 rounded">
                  Enter to apply · Shift+Enter for new line
                </span>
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
                  snapHighlight.x ? 'bg-[#00E5D1]' : 'bg-white/20'
                }`}
              />
              <div
                className={`absolute left-0 right-0 top-1/2 -translate-y-1/2 h-[1px] transition-colors ${
                  snapHighlight.y ? 'bg-[#00E5D1]' : 'bg-white/20'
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
              <div className="absolute inset-[10%] border border-dashed border-[#00E5D1]/70 rounded-[2px]">
                <span className="absolute bottom-0.5 right-1 text-[9px] tabular-nums text-[#00E5D1]/90">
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
                      ? 'border-[#00E5D1] ring-1 ring-[#00E5D1]/70 bg-[#00E5D1]/10'
                      : 'border-amber-300/75 hover:border-white bg-transparent'
                  }`}
                >
                  <span
                    className={`pointer-events-none absolute -top-4 left-0 px-1 rounded-[3px] text-[9px] font-semibold uppercase tracking-wide whitespace-nowrap ${
                      isAnnSelected
                        ? 'bg-[#00E5D1] text-[#090B0E]'
                        : 'bg-[#17191D]/90 text-amber-200'
                    }`}
                  >
                    {ann.label || ann.kind}
                  </span>
                  <button
                    type="button"
                    aria-label={`Resize ${ann.label || ann.kind}`}
                    onPointerDown={(e) => startAnnotationDrag(e, ann.id, 'resize', rect)}
                    className="absolute -right-1.5 -bottom-1.5 w-3 h-3 rounded-full bg-zinc-100 border border-[#0F1114] cursor-nwse-resize"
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
              className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-[4px] border border-[#2E3138] overflow-hidden z-10"
            >
              {renderPlatformSafeZoneLayers()}
            </div>
          )}

          {/* Empty First-Launch Upload Prompt + 3-Step Micro-Guide */}
          {project.clips.length === 0 && (
            <button
              type="button"
              onClick={() => stageFileInputRef.current?.click()}
              className="relative z-20 flex flex-col items-center justify-center p-7 sm:p-8 text-center rounded-xl border border-dashed border-[#2E3138] hover:border-[#00E5D1]/70 bg-[#17191D]/85 hover:bg-[#17191D] transition-colors cursor-pointer group max-w-[440px]"
            >
              <span className="w-12 h-12 rounded-full bg-[#00E5D1] group-hover:bg-[#00CBB9] text-[#090B0E] flex items-center justify-center transition-colors mb-3 shadow-md">
                <Plus className="w-6 h-6 stroke-[2.2]" />
              </span>
              <span className="text-sm font-semibold text-zinc-100">{copy.importToBegin}</span>
              <span className="text-xs text-zinc-400 mt-1">
                {copy.dropFilesHint}
              </span>
              <div
                data-testid="empty-stage-quick-guide"
                className="mt-4 pt-3 border-t border-[#2E3138]/80 flex flex-wrap items-center justify-center gap-1.5"
              >
                <span className="px-2 py-1 rounded-md bg-[#22252B] border border-[#2E3138] text-[10px] font-medium text-zinc-300">
                  {copy.step1Upload}
                </span>
                <span className="px-2 py-1 rounded-md bg-[#22252B] border border-[#2E3138] text-[10px] font-medium text-zinc-300">
                  {copy.step2Split}
                </span>
                <span className="px-2 py-1 rounded-md bg-[#22252B] border border-[#2E3138] text-[10px] font-medium text-zinc-300">
                  {copy.step3Export}
                </span>
              </div>
            </button>
          )}
        </div>
      </div>

      {/* CapCut-style Bottom Player Transport & Canvas Controls Bar (Single Row) */}
      <div className="h-10 @[560px]:h-11 shrink-0 px-1 @[560px]:px-4 border-t border-[#2E3138] bg-[#17191D] flex flex-nowrap items-center justify-between gap-1 @[560px]:gap-2 select-none">
        {/* Left: Frame Precision Stepper */}
        <div className="hidden @[640px]:flex items-center gap-0.5 shrink-0">
          <Tooltip label="Previous Frame" shortcut="←">
            <button
              type="button"
              onClick={() => onSeek(Math.max(0, Number((playheadTime - frameStep).toFixed(3))))}
              aria-label="Step backward 1 frame"
              className="tc-smooth-btn w-7 h-7 flex items-center justify-center rounded-lg hover:bg-[#22252B] text-zinc-400 hover:text-white cursor-pointer"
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
              className="tc-smooth-btn w-7 h-7 flex items-center justify-center rounded-lg hover:bg-[#22252B] text-zinc-400 hover:text-white cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </Tooltip>
        </div>

        {/* Center: |◀ | -5s | Prominent White Circular Play/Pause | +5s | Timecode */}
        <div className="flex items-center gap-px @[560px]:gap-2 @[560px]:mx-auto min-w-0 shrink">
          <Tooltip label="Jump to Start">
            <button
              type="button"
              onClick={() => onSeek(0)}
              aria-label="Skip to start"
              className="tc-smooth-btn w-[18px] h-6 @[560px]:w-7 @[560px]:h-7 flex items-center justify-center rounded-md @[560px]:rounded-lg hover:bg-[#22252B] text-zinc-400 hover:text-white cursor-pointer shrink-0"
            >
              <SkipBack className="w-3 @[560px]:w-3.5 h-3 @[560px]:h-3.5" />
            </button>
          </Tooltip>

          <Tooltip label="Seek Backward 5s">
            <button
              type="button"
              onClick={() => onSeek(Math.max(0, Number((playheadTime - 5).toFixed(2))))}
              aria-label="Seek backward 5 seconds"
              className="tc-smooth-btn hidden @[380px]:flex w-5 h-6 @[560px]:w-7 @[560px]:h-7 items-center justify-center rounded-md @[560px]:rounded-lg hover:bg-[#22252B] text-zinc-400 hover:text-white cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3 @[560px]:w-3.5 h-3 @[560px]:h-3.5" />
            </button>
          </Tooltip>

          <Tooltip label={isPlaying ? 'Pause' : 'Play'} shortcut="Space">
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Pause playback' : 'Play preview'}
              data-testid="play-toggle-btn"
              className="w-[26px] h-[26px] @[560px]:w-8 @[560px]:h-8 flex items-center justify-center rounded-full bg-white hover:bg-zinc-100 hover:scale-105 active:scale-95 text-[#090B0E] shadow-md transition-all duration-200 cursor-pointer shrink-0 mx-0.5 @[560px]:mx-0"
            >
              {isPlaying ? (
                <Pause className="w-3 @[560px]:w-4 h-3 @[560px]:h-4 fill-[#090B0E]" />
              ) : (
                <Play className="w-3 @[560px]:w-4 h-3 @[560px]:h-4 fill-[#090B0E] ml-0.5" />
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
              className="tc-smooth-btn w-[18px] h-6 @[560px]:w-7 @[560px]:h-7 flex items-center justify-center rounded-md @[560px]:rounded-lg hover:bg-[#22252B] text-zinc-400 hover:text-white cursor-pointer shrink-0"
            >
              <RotateCw className="w-3 @[560px]:w-3.5 h-3 @[560px]:h-3.5" />
            </button>
          </Tooltip>

          <div className="flex items-center gap-0 @[560px]:gap-1 font-mono-num text-[9.5px] @[560px]:text-xs tracking-tighter @[560px]:tracking-normal pl-0.5 @[560px]:pl-1 whitespace-nowrap shrink-0">
            <span className="text-[#00E5D1] font-semibold" data-testid="current-timecode">
              {formatTimecode(playheadTime)}
            </span>
            <span className="text-zinc-600">/</span>
            <span className="text-zinc-400" data-testid="total-timecode">
              {formatTimecode(totalDuration)}
            </span>
          </div>
        </div>

        {/* Right: Aspect Ratio | Safe Zone | Guides | Zoom | Mute | Fullscreen */}
        <div className="flex items-center gap-0.5 @[560px]:gap-1 shrink-0">
          <Tooltip label="Canvas Aspect Ratio">
            <div className="relative shrink-0">
              <select
                aria-label="Canvas aspect ratio"
                value={project.aspectRatio}
                onChange={(e) => onChangeAspectRatio(e.target.value as AspectRatio)}
                className="appearance-none h-6 @[560px]:h-7 w-[40px] @[560px]:w-auto pl-1 pr-3 @[560px]:pl-2 @[560px]:pr-6 rounded-md @[560px]:rounded-lg bg-[#22252B] hover:bg-[#2A2E36] border border-[#2E3138] text-[10px] @[560px]:text-xs font-medium text-zinc-100 outline-none transition-colors cursor-pointer"
              >
                {RATIOS.map((r) => (
                  <option key={r} value={r} className="bg-[#17191D]">
                    {r}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none w-2.5 h-2.5 @[560px]:w-3 @[560px]:h-3 text-zinc-400 absolute right-1 @[560px]:right-1.5 top-1/2 -translate-y-1/2" />
            </div>
          </Tooltip>

          {/* Direct Safe Zone Toggle in Preview Toolbar */}
          <div className="relative shrink-0" ref={safeZonePopoverRef}>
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
                className={`tc-smooth-btn h-6 @[560px]:h-7 px-1.5 @[560px]:px-2 rounded-md @[560px]:rounded-lg flex items-center gap-1 text-[10px] @[560px]:text-xs font-medium whitespace-nowrap cursor-pointer border transition-colors ${
                  guides.platformSafeZone !== 'off'
                    ? 'bg-[#00E5D1]/15 text-[#00E5D1] border-[#00E5D1]/45'
                    : 'bg-[#22252B] hover:bg-[#2A2E36] text-zinc-200 border-[#2E3138]'
                }`}
              >
                <Smartphone className="hidden @[420px]:block w-3.5 h-3.5 shrink-0" />
                <span>
                  {guides.platformSafeZone === 'off' ? copy.safeZone : safeZoneShortLabel}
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
                  className="tc-pop-enter w-48 rounded-lg bg-[#17191D] border border-[#2E3138] p-1.5 shadow-2xl z-[120] space-y-0.5 overflow-y-auto tc-scroll"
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
                        className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between cursor-pointer transition-colors ${
                          selected
                            ? 'bg-[#00E5D1]/15 text-[#00E5D1] font-medium'
                            : 'text-zinc-200 hover:bg-[#22252B]'
                        }`}
                      >
                        <span>{pz.label}</span>
                        <span
                          className={`w-2 h-2 rounded-full ${selected ? 'bg-[#00E5D1]' : 'bg-zinc-700'}`}
                        />
                      </button>
                    );
                  })}
                </div>,
                document.body
              )}
          </div>

          {/* Compact Guides & Snapping Popover */}
          <div className="hidden @[460px]:block relative shrink-0" ref={guidesPopoverRef}>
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
                className={`tc-smooth-btn h-7 px-2 rounded-lg flex items-center gap-1 text-xs font-medium cursor-pointer border transition-colors ${
                  guidesMenuOpen || activeGuidesCount > 1
                    ? 'bg-[#00E5D1]/15 text-[#00E5D1] border-[#00E5D1]/45'
                    : 'border-transparent text-zinc-400 hover:text-white hover:bg-[#22252B]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span className="hidden @[700px]:inline">{copy.guides}</span>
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
                  className="tc-pop-enter w-56 rounded-lg bg-[#17191D] border border-[#2E3138] p-1.5 shadow-2xl z-[120] space-y-0.5 overflow-y-auto tc-scroll"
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
                        className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between cursor-pointer transition-colors ${
                          active ? 'bg-[#00E5D1]/15 text-[#00E5D1]' : 'text-zinc-200 hover:bg-[#22252B]'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          {item.icon}
                          <span>{item.label}</span>
                        </span>
                        <span className={`w-2 h-2 rounded-full ${active ? 'bg-[#00E5D1]' : 'bg-zinc-700'}`} />
                      </button>
                    );
                  })}

                  <div className="my-1 border-t border-[#2E3138] pt-1.5 px-1.5 pb-1 space-y-1">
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
                            className={`px-2 py-1 rounded-lg text-[11px] font-medium text-left truncate transition-colors cursor-pointer border ${
                              selected
                                ? 'bg-[#00E5D1]/15 text-[#00E5D1] border-[#00E5D1]/45'
                                : 'bg-[#0F1114] text-zinc-300 hover:bg-[#22252B] border-[#2E3138]'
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

          {project.clips.length > 0 && (
            <Tooltip label="Before / After Color & Effects Comparison">
              <button
                type="button"
                data-testid="preview-compare-btn"
                onClick={() => setCompareMode((v) => !v)}
                aria-label="Toggle before and after comparison"
                aria-pressed={compareMode}
                className={`tc-smooth-btn hidden @[520px]:flex h-7 px-2 rounded-lg items-center gap-1 text-xs font-medium cursor-pointer border transition-colors shrink-0 ${
                  compareMode
                    ? 'bg-[#00E5D1]/15 text-[#00E5D1] border-[#00E5D1]/45'
                    : 'border-transparent text-zinc-400 hover:text-white hover:bg-[#22252B]'
                }`}
              >
                <SplitSquareHorizontal className="w-3.5 h-3.5" />
                <span className="hidden @[760px]:inline">{copy.compare}</span>
              </button>
            </Tooltip>
          )}

          <Tooltip label="Preview Zoom">
            <select
              aria-label="Preview zoom percentage"
              value={zoomMode}
              onChange={(e) => {
                const raw = e.target.value;
                setZoomMode(raw === 'fit' ? 'fit' : (Number(raw) as ZoomMode));
              }}
              className="hidden @[520px]:block h-7 px-1.5 rounded-lg bg-[#22252B] hover:bg-[#2A2E36] border border-[#2E3138] text-xs tabular-nums text-zinc-100 outline-none cursor-pointer shrink-0"
            >
              {ZOOM_OPTIONS.map((opt) => (
                <option key={String(opt.value)} value={opt.value} className="bg-[#17191D]">
                  {opt.label}
                </option>
              ))}
            </select>
          </Tooltip>

          {/* Live Stereo Audio Peak Meter + Volume Toggle */}
          <div className="flex items-center gap-1 shrink-0">
            <div
              data-testid="preview-audio-meter"
              aria-hidden="true"
              title="Live Stereo Output Level"
              className="hidden @[440px]:flex items-end gap-[2px] h-4 px-1 py-0.5 rounded bg-[#0F1114] border border-[#2E3138]"
            >
              {[liveAudioPeak.left, liveAudioPeak.right].map((lvl, idx) => (
                <div key={idx} className="w-[3px] h-full bg-[#22252B] rounded-[1px] overflow-hidden flex flex-col justify-end">
                  <div
                    className={`w-full rounded-[1px] transition-[height] duration-75 ${
                      lvl > 0.85
                        ? 'bg-rose-400'
                        : lvl > 0.65
                          ? 'bg-amber-400'
                          : 'bg-[#00E5D1]'
                    }`}
                    style={{ height: `${Math.round(lvl * 100)}%` }}
                  />
                </div>
              ))}
            </div>

            <Tooltip label={isMuted ? 'Unmute Audio' : 'Mute Audio'}>
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={isMuted ? 'Unmute preview audio' : 'Mute preview audio'}
                className="w-5 h-6 @[560px]:w-7 @[560px]:h-7 flex items-center justify-center rounded-md @[560px]:rounded-lg hover:bg-[#22252B] text-zinc-400 hover:text-white transition-colors cursor-pointer shrink-0"
              >
                {isMuted ? (
                  <VolumeX className="w-3.5 @[560px]:w-4 h-3.5 @[560px]:h-4 text-red-400" />
                ) : (
                  <Volume2 className="w-3.5 @[560px]:w-4 h-3.5 @[560px]:h-4" />
                )}
              </button>
            </Tooltip>
          </div>

          <Tooltip label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}>
            <button
              type="button"
              onClick={handleToggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen preview'}
              className="w-5 h-6 @[560px]:w-7 @[560px]:h-7 flex items-center justify-center rounded-md @[560px]:rounded-lg hover:bg-[#22252B] text-zinc-400 hover:text-white transition-colors cursor-pointer shrink-0"
            >
              {isFullscreen ? (
                <Minimize2 className="w-3.5 @[560px]:w-4 h-3.5 @[560px]:h-4 text-[#00E5D1]" />
              ) : (
                <Maximize2 className="w-3.5 @[560px]:w-4 h-3.5 @[560px]:h-4" />
              )}
            </button>
          </Tooltip>
        </div>
      </div>
    </section>
  );
};
