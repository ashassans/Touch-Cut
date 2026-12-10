import React, { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Crosshair,
  FlipHorizontal2,
  Frame,
  Grid3X3,
  Magnet,
  Pause,
  Play,
  Plus,
  Ruler,
  Scissors,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AspectRatio, MediaAsset, ProjectDocument, TimelineClip } from '../types/editor';
import {
  createDefaultPreviewGuides,
  type PreviewGuideSettings,
  snapCanvasPosition,
} from '../utils/canvasGuides';
import { type MediaElementCache, renderProjectFrame } from '../utils/compositor';
import { evaluateAnnotationAtTime } from '../utils/docFeatures';
import { formatTimecode, getCanvasDimensions } from '../utils/timecode';

interface PreviewPlayerProps {
  project: ProjectDocument;
  playheadTime: number;
  totalDuration: number;
  isPlaying: boolean;
  isMuted: boolean;
  selectedClip: TimelineClip | null;
  selectedAnnotationId?: string | null;
  mediaMap: Map<string, MediaAsset>;
  elementCache: MediaElementCache;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onToggleMute: () => void;
  onChangeAspectRatio: (ratio: AspectRatio) => void;
  onUpdateClipTransform: (clipId: string, x: number, y: number) => void;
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
}

const RATIOS: AspectRatio[] = ['9:16', '16:9', '1:1', '4:5'];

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
  onUpdateClipTransform,
  onSelectAnnotation,
  onUpdateAnnotationRect,
  onOpenContextMenu,
  onImportFiles,
  onSplitSelected,
  onFlipSelected,
  onDuplicateSelected,
  onDeleteSelected,
  mediaFrameTick = 0,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const stageFileInputRef = useRef<HTMLInputElement | null>(null);
  const [guides, setGuides] = useState<PreviewGuideSettings>(createDefaultPreviewGuides);
  const [snapHighlight, setSnapHighlight] = useState<{ x: boolean; y: boolean }>({
    x: false,
    y: false,
  });
  const [stageZoom, setStageZoom] = useState(100);
  const [stageDragOver, setStageDragOver] = useState(false);
  const [stageBox, setStageBox] = useState<{ w: number; h: number }>({ w: 280, h: 360 });
  const dragStateRef = useRef<{
    clipId: string;
    startClientX: number;
    startClientY: number;
    initX: number;
    initY: number;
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

  const toggleGuide = (key: keyof PreviewGuideSettings) => {
    setGuides((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const computeSize = () => {
      const rect = el.getBoundingClientRect();
      const rulerPad = guides.ruler ? 22 : 0;
      const padW = Math.max(140, rect.width - 20 - rulerPad);
      const padH = Math.max(120, rect.height - 16 - rulerPad);
      const ratio = dims.width / dims.height;

      let w = padW;
      let h = w / ratio;
      if (h > padH) {
        h = padH;
        w = h * ratio;
      }
      const zoomFactor = stageZoom / 100;
      setStageBox({
        w: Math.round(w * zoomFactor),
        h: Math.round(h * zoomFactor),
      });
    };

    computeSize();
    const ro = new ResizeObserver(computeSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [dims.width, dims.height, stageZoom, guides.ruler]);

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
      tracks: project.tracks,
      clips: project.clips,
      mediaMap,
      elementCache,
      time: playheadTime,
      selectedClipId: selectedClip?.id || null,
      showSelectionGuides: true,
    });
  }, [
    dims.width,
    dims.height,
    project.backgroundColor,
    project.tracks,
    project.clips,
    mediaMap,
    elementCache,
    playheadTime,
    selectedClip?.id,
    mediaFrameTick,
  ]);

  const canDragOnCanvas =
    selectedClip &&
    (selectedClip.trackType === 'text' ||
      selectedClip.trackType === 'overlay' ||
      selectedClip.trackType === 'main');

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canDragOnCanvas || !selectedClip) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      clipId: selectedClip.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      initX: selectedClip.transform.x,
      initY: selectedClip.transform.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragStateRef.current;
    if (!drag || stageBox.w <= 0 || stageBox.h <= 0) return;
    const dxNorm = (e.clientX - drag.startClientX) / stageBox.w;
    const dyNorm = (e.clientY - drag.startClientY) / stageBox.h;
    const snapped = snapCanvasPosition(
      drag.initX + dxNorm,
      drag.initY + dyNorm,
      guides.snapToCenter
    );
    setSnapHighlight({ x: snapped.snappedX, y: snapped.snappedY });
    onUpdateClipTransform(drag.clipId, snapped.x, snapped.y);
  };

  const handlePointerUp = () => {
    dragStateRef.current = null;
    setSnapHighlight({ x: false, y: false });
  };

  const showAnnotationsOverlay = Boolean(
    selectedClip &&
      selectedClip.annotations &&
      selectedClip.annotations.length > 0 &&
      playheadTime >= selectedClip.startTime &&
      playheadTime <= selectedClip.startTime + selectedClip.duration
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

    annDragRef.current = {
      clipId: selectedClip.id,
      annId,
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      initRect,
    };

    const onMove = (ev: PointerEvent) => {
      const st = annDragRef.current;
      if (!st || stageBox.w <= 0 || stageBox.h <= 0) return;
      const dx = (ev.clientX - st.startClientX) / stageBox.w;
      const dy = (ev.clientY - st.startClientY) / stageBox.h;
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
    };

    const onUp = () => {
      annDragRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <section
      aria-label="Video preview player"
      className="flex flex-col flex-1 min-w-0 min-h-0 bg-[#1F1F21] overflow-hidden"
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

      {/* CapCut-style Minimal Player Top Controls */}
      <div className="h-9 shrink-0 px-3 bg-[#1F1F21] border-b border-white/[0.05] flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#2A2A2D] border border-white/[0.06]">
            <span className="text-[10px] text-[#8E8E93]">Ratio</span>
            <select
              aria-label="Canvas aspect ratio"
              value={project.aspectRatio}
              onChange={(e) => onChangeAspectRatio(e.target.value as AspectRatio)}
              className="bg-transparent text-[11px] font-medium text-white outline-none cursor-pointer"
            >
              {RATIOS.map((r) => (
                <option key={r} value={r} className="bg-[#222225]">
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div className="hidden sm:flex items-center gap-0.5 pl-2 border-l border-white/[0.06]">
            {[
              { key: 'grid' as const, label: 'Grid', icon: <Grid3X3 className="w-3.5 h-3.5" /> },
              { key: 'centerGuide' as const, label: 'Center Guide', icon: <Crosshair className="w-3.5 h-3.5" /> },
              { key: 'safeArea' as const, label: 'Safe Area', icon: <Frame className="w-3.5 h-3.5" /> },
              { key: 'ruler' as const, label: 'Ruler', icon: <Ruler className="w-3.5 h-3.5" /> },
              { key: 'snapToCenter' as const, label: 'Snap to Center', icon: <Magnet className="w-3.5 h-3.5" /> },
            ].map((item) => {
              const active = guides[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => toggleGuide(item.key)}
                  aria-label={item.label}
                  aria-pressed={active}
                  title={item.label}
                  className={`h-6 w-6 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                    active
                      ? 'text-[#00E5F5] bg-white/[0.08]'
                      : 'text-[#8E8E93] hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  {item.icon}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <select
            aria-label="Preview zoom percentage"
            value={stageZoom}
            onChange={(e) => setStageZoom(Number(e.target.value))}
            className="h-6 px-1.5 rounded-md bg-[#2A2A2D] text-neutral-300 hover:text-white text-[11px] font-mono-num outline-none cursor-pointer"
          >
            <option value={75} className="bg-[#222225]">75%</option>
            <option value={100} className="bg-[#222225]">100%</option>
            <option value={115} className="bg-[#222225]">115%</option>
          </select>
        </div>
      </div>

      {/* CapCut Matte Canvas Stage Well */}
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
        className={`flex-1 min-h-0 flex flex-col items-center justify-center p-3 bg-[#1F1F21] overflow-hidden relative transition-shadow ${
          stageDragOver ? 'ring-2 ring-inset ring-[#00E5F5]' : ''
        }`}
      >
        {/* Floating Quick-Bar above selected clip */}
        {selectedClip && (
          <div className="hidden sm:flex items-center gap-0.5 mb-2 px-1.5 py-1 rounded-lg bg-[#2A2A2D]/95 border border-white/[0.09] shadow-xl z-10">
            {onSplitSelected && (
              <button
                type="button"
                onClick={onSplitSelected}
                title="Split clip at playhead (Ctrl+B)"
                className="h-6 px-2 rounded-md hover:bg-white/[0.08] text-[11px] text-neutral-200 flex items-center gap-1 cursor-pointer"
              >
                <Scissors className="w-3 h-3 text-[#00E5F5]" />
                <span>Split</span>
              </button>
            )}
            {onFlipSelected && (selectedClip.trackType === 'main' || selectedClip.trackType === 'overlay') && (
              <button
                type="button"
                onClick={onFlipSelected}
                title="Mirror horizontal"
                className="h-6 w-6 rounded-md hover:bg-white/[0.08] text-neutral-300 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" />
              </button>
            )}
            {onDuplicateSelected && (
              <button
                type="button"
                onClick={onDuplicateSelected}
                title="Duplicate clip (Ctrl+D)"
                className="h-6 w-6 rounded-md hover:bg-white/[0.08] text-neutral-300 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            )}
            {onDeleteSelected && (
              <button
                type="button"
                onClick={onDeleteSelected}
                title="Delete selected clip"
                className="h-6 w-6 rounded-md hover:bg-rose-500/20 text-neutral-300 hover:text-rose-400 flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        <div
          style={
            project.clips.length === 0
              ? { width: '100%', height: '100%' }
              : { width: `${stageBox.w}px`, height: `${stageBox.h}px` }
          }
          onContextMenu={(e) => {
            if (selectedClip) {
              e.preventDefault();
              onOpenContextMenu(e, selectedClip);
            }
          }}
          className={`relative rounded-[3px] ${
            project.clips.length === 0
              ? 'flex items-center justify-center'
              : `bg-black shadow-[0_18px_46px_rgba(0,0,0,0.85)] ${
                  selectedClip ? 'ring-1 ring-[#00E5F5]' : 'ring-1 ring-white/[0.08]'
                }`
          }`}
        >
          {/* CapCut-style corner handles when visual/text clip selected */}
          {selectedClip && project.clips.length > 0 && (
            <>
              <span className="pointer-events-none absolute -top-1 -left-1 w-2 h-2 rounded-full bg-white border border-[#00E5F5] z-20" />
              <span className="pointer-events-none absolute -top-1 -right-1 w-2 h-2 rounded-full bg-white border border-[#00E5F5] z-20" />
              <span className="pointer-events-none absolute -bottom-1 -left-1 w-2 h-2 rounded-full bg-white border border-[#00E5F5] z-20" />
              <span className="pointer-events-none absolute -bottom-1 -right-1 w-2 h-2 rounded-full bg-white border border-[#00E5F5] z-20" />
            </>
          )}
          {/* Horizontal & Vertical Stage Rulers */}
          {guides.ruler && (
            <>
              <div
                data-testid="preview-ruler-x"
                aria-hidden="true"
                className="pointer-events-none absolute -top-4 left-0 right-0 h-3.5 bg-[#121213]/95 border-b border-white/15 flex items-end justify-between px-0.5 text-[8px] font-mono-num text-neutral-400 select-none"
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
                className="pointer-events-none absolute top-0 bottom-0 -left-5 w-4 bg-[#121213]/95 border-r border-white/15 flex flex-col items-end justify-between py-0.5 pr-0.5 text-[7px] font-mono-num text-neutral-400 select-none"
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
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className={`w-full h-full block rounded-[4px] ${
              project.clips.length === 0
                ? 'opacity-0 pointer-events-none absolute inset-0'
                : canDragOnCanvas
                  ? 'cursor-move'
                  : 'cursor-default'
            }`}
          />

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

          {/* Center Guide Crosshair (highlights bright cyan when snapped) */}
          {(guides.centerGuide || snapHighlight.x || snapHighlight.y) && project.clips.length > 0 && (
            <div
              data-testid="preview-center-guide"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
            >
              <div
                className={`absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[1px] transition-colors ${
                  snapHighlight.x
                    ? 'bg-[#00E5F5] shadow-[0_0_6px_#00E5F5]'
                    : 'bg-white/15'
                }`}
              />
              <div
                className={`absolute left-0 right-0 top-1/2 -translate-y-1/2 h-[1px] transition-colors ${
                  snapHighlight.y
                    ? 'bg-[#00E5F5] shadow-[0_0_6px_#00E5F5]'
                    : 'bg-white/15'
                }`}
              />
            </div>
          )}

          {/* Safe Area Overlay (Action Safe 90% & Title Safe 80%) */}
          {guides.safeArea && project.clips.length > 0 && (
            <div
              data-testid="preview-safe-area"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
            >
              <div className="absolute inset-[5%] border border-amber-400/50 rounded-[2px]">
                <span className="absolute top-0.5 left-1 text-[8px] font-mono-num text-amber-300/85">
                  Action Safe
                </span>
              </div>
              <div className="absolute inset-[10%] border border-dashed border-[#00E5F5]/60 rounded-[2px]">
                <span className="absolute bottom-0.5 right-1 text-[8px] font-mono-num text-[#00E5F5]/85">
                  Title Safe
                </span>
              </div>
            </div>
          )}

          {/* Visual Clip Anchor Point Indicator */}
          {selectedClip &&
            (selectedClip.trackType === 'main' || selectedClip.trackType === 'overlay') && (
              <div
                aria-hidden="true"
                title="Anchor Point"
                className="pointer-events-none absolute w-3.5 h-3.5 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center"
                style={{
                  left: `${(0.5 + selectedClip.transform.x + (selectedClip.transform.anchorX ?? 0)) * 100}%`,
                  top: `${(0.5 + selectedClip.transform.y + (selectedClip.transform.anchorY ?? 0)) * 100}%`,
                }}
              >
                <span className="w-2.5 h-2.5 rounded-full border border-[#FACC15] bg-[#121213]/80 shadow" />
                <span className="absolute w-3.5 h-[1px] bg-[#FACC15]" />
                <span className="absolute h-3.5 w-[1px] bg-[#FACC15]" />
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
                  className={`absolute cursor-move rounded-sm border transition-colors ${
                    isAnnSelected
                      ? 'border-[#00E5F5] ring-1 ring-[#00E5F5]/70 bg-[#00E5F5]/5'
                      : 'border-amber-300/75 hover:border-white bg-transparent'
                  }`}
                >
                  <span
                    className={`pointer-events-none absolute -top-4 left-0 px-1 py-0.2 rounded text-[8px] font-semibold uppercase tracking-wide whitespace-nowrap ${
                      isAnnSelected
                        ? 'bg-[#00E5F5] text-[#121213]'
                        : 'bg-black/75 text-amber-200'
                    }`}
                  >
                    {ann.label || ann.kind}
                  </span>
                  <button
                    type="button"
                    aria-label={`Resize ${ann.label || ann.kind}`}
                    onPointerDown={(e) => startAnnotationDrag(e, ann.id, 'resize', rect)}
                    className="absolute -right-1.5 -bottom-1.5 w-3 h-3 rounded-sm bg-white border border-black shadow cursor-nwse-resize"
                  />
                </div>
              );
            })}

          {project.clips.length === 0 && (
            <button
              type="button"
              onClick={() => stageFileInputRef.current?.click()}
              className="flex flex-col items-center justify-center p-6 text-center rounded-2xl hover:bg-white/[0.03] transition-colors cursor-pointer group"
            >
              <span className="w-12 h-12 rounded-2xl bg-[#00E5F5] group-hover:bg-[#33ECFA] text-[#121213] flex items-center justify-center shadow-lg transition-colors mb-3">
                <Plus className="w-6 h-6 stroke-[2.5]" />
              </span>
              <span className="text-sm font-semibold text-white">Click to upload</span>
              <span className="text-xs text-[#8E8E93] mt-1">
                Or drag and drop file here
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Studio Player Transport Footer */}
      <div className="h-10 shrink-0 px-3 border-t border-white/[0.06] bg-[#161617] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 font-mono-num text-[11px] shrink-0">
          <span className="text-[#F5F5F7] font-semibold" data-testid="current-timecode">
            {formatTimecode(playheadTime)}
          </span>
          <span className="text-neutral-600">/</span>
          <span className="text-neutral-500" data-testid="total-timecode">
            {formatTimecode(totalDuration)}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onSeek(Math.max(0, playheadTime - 0.1))}
            aria-label="Step backward"
            className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-white/[0.06] text-neutral-400 hover:text-white transition-colors cursor-pointer"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause playback' : 'Play preview'}
            data-testid="play-toggle-btn"
            className="w-7 h-7 flex items-center justify-center rounded-full bg-white/[0.12] hover:bg-white/[0.2] text-white transition-colors cursor-pointer"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5 fill-white" /> : <Play className="w-3.5 h-3.5 fill-white ml-0.5" />}
          </button>

          <button
            type="button"
            onClick={() => onSeek(Math.min(Math.max(0.1, totalDuration), playheadTime + 0.1))}
            aria-label="Step forward"
            className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-white/[0.06] text-neutral-400 hover:text-white transition-colors cursor-pointer"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Unmute preview audio' : 'Mute preview audio'}
            className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-white/[0.06] text-neutral-400 hover:text-white transition-colors cursor-pointer"
          >
            {isMuted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => toggleGuide('grid')}
            aria-label="Toggle composition grid"
            aria-pressed={guides.grid}
            className={`sm:hidden w-7 h-7 flex items-center justify-center rounded-md cursor-pointer ${
              guides.grid ? 'text-[#00E5F5] bg-white/[0.06]' : 'text-neutral-400 hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <Grid3X3 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => toggleGuide('safeArea')}
            aria-label="Toggle safe area"
            aria-pressed={guides.safeArea}
            className={`sm:hidden w-7 h-7 flex items-center justify-center rounded-md cursor-pointer ${
              guides.safeArea ? 'text-[#00E5F5] bg-white/[0.06]' : 'text-neutral-400 hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <Frame className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </section>
  );
};
