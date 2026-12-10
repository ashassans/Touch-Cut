import React, { useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Frame,
  Grid3X3,
  Magnet,
  Pause,
  Play,
  Ruler,
  SkipBack,
  SkipForward,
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
import { formatTimecode, getCanvasDimensions } from '../utils/timecode';

interface PreviewPlayerProps {
  project: ProjectDocument;
  playheadTime: number;
  totalDuration: number;
  isPlaying: boolean;
  isMuted: boolean;
  selectedClip: TimelineClip | null;
  mediaMap: Map<string, MediaAsset>;
  elementCache: MediaElementCache;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onToggleMute: () => void;
  onChangeAspectRatio: (ratio: AspectRatio) => void;
  onUpdateClipTransform: (clipId: string, x: number, y: number) => void;
  onOpenContextMenu: (e: React.MouseEvent, clip: TimelineClip) => void;
}

const RATIOS: AspectRatio[] = ['9:16', '16:9', '1:1', '4:5'];

export const PreviewPlayer: React.FC<PreviewPlayerProps> = ({
  project,
  playheadTime,
  totalDuration,
  isPlaying,
  isMuted,
  selectedClip,
  mediaMap,
  elementCache,
  onTogglePlay,
  onSeek,
  onToggleMute,
  onChangeAspectRatio,
  onUpdateClipTransform,
  onOpenContextMenu,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [guides, setGuides] = useState<PreviewGuideSettings>(createDefaultPreviewGuides);
  const [snapHighlight, setSnapHighlight] = useState<{ x: boolean; y: boolean }>({
    x: false,
    y: false,
  });
  const [stageZoom, setStageZoom] = useState(100);
  const [stageBox, setStageBox] = useState<{ w: number; h: number }>({ w: 280, h: 360 });
  const dragStateRef = useRef<{
    clipId: string;
    startClientX: number;
    startClientY: number;
    initX: number;
    initY: number;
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

  return (
    <section
      aria-label="Video preview player"
      className="flex flex-col flex-1 min-w-0 min-h-0 bg-[#15161A] lg:rounded-lg lg:border lg:border-white/[0.05] overflow-hidden"
    >
      {/* CapCut Desktop Player Pane Header with Guide Tools */}
      <div className="h-8 shrink-0 px-2.5 border-b border-white/[0.05] bg-[#18191E] flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-medium text-slate-300 shrink-0">Player</span>
          <div className="hidden sm:flex items-center gap-0.5 ml-1.5 pl-1.5 border-l border-white/[0.07]">
            {[
              { key: 'grid' as const, label: 'Grid', icon: <Grid3X3 className="w-3 h-3" /> },
              { key: 'centerGuide' as const, label: 'Center Guide', icon: <Crosshair className="w-3 h-3" /> },
              { key: 'safeArea' as const, label: 'Safe Area', icon: <Frame className="w-3 h-3" /> },
              { key: 'ruler' as const, label: 'Ruler', icon: <Ruler className="w-3 h-3" /> },
              { key: 'snapToCenter' as const, label: 'Snap to Center', icon: <Magnet className="w-3 h-3" /> },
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
                  className={`h-5 px-1.5 rounded text-[10px] flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#00C4CC]/15 text-[#00C4CC]'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.05]'
                  }`}
                >
                  {item.icon}
                  <span className="hidden xl:inline">{item.label.split(' ')[0]}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <select
            aria-label="Preview zoom percentage"
            value={stageZoom}
            onChange={(e) => setStageZoom(Number(e.target.value))}
            className="bg-transparent text-slate-400 hover:text-white text-[11px] outline-none cursor-pointer"
          >
            <option value={75} className="bg-[#18191E]">75%</option>
            <option value={100} className="bg-[#18191E]">100%</option>
            <option value={115} className="bg-[#18191E]">115%</option>
          </select>
        </div>
      </div>

      {/* Deep Studio Video Well with Optional Rulers */}
      <div
        ref={stageRef}
        className="flex-1 min-h-0 flex items-center justify-center p-2.5 bg-[#090A0D] overflow-hidden relative"
      >
        <div
          style={{ width: `${stageBox.w}px`, height: `${stageBox.h}px` }}
          onContextMenu={(e) => {
            if (selectedClip) {
              e.preventDefault();
              onOpenContextMenu(e, selectedClip);
            }
          }}
          className="relative bg-black rounded-[3px] shadow-[0_12px_32px_rgba(0,0,0,0.75)] ring-1 ring-white/[0.07]"
        >
          {/* Horizontal & Vertical Stage Rulers */}
          {guides.ruler && (
            <>
              <div
                data-testid="preview-ruler-x"
                aria-hidden="true"
                className="pointer-events-none absolute -top-4 left-0 right-0 h-3.5 bg-[#12141A]/95 border-b border-white/15 flex items-end justify-between px-0.5 text-[8px] font-mono-num text-slate-400 select-none"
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
                className="pointer-events-none absolute top-0 bottom-0 -left-5 w-4 bg-[#12141A]/95 border-r border-white/15 flex flex-col items-end justify-between py-0.5 pr-0.5 text-[7px] font-mono-num text-slate-400 select-none"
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
            className={`w-full h-full block rounded-[3px] ${
              canDragOnCanvas ? 'cursor-move' : 'cursor-default'
            }`}
          />

          {/* 3x3 Rule-of-Thirds Grid */}
          {guides.grid && (
            <div
              data-testid="preview-grid-overlay"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3"
            >
              <div className="border-r border-b border-white/20" />
              <div className="border-r border-b border-white/20" />
              <div className="border-b border-white/20" />
              <div className="border-r border-b border-white/20" />
              <div className="border-r border-b border-white/20" />
              <div className="border-b border-white/20" />
              <div className="border-r border-white/20" />
              <div className="border-r border-white/20" />
              <div />
            </div>
          )}

          {/* Center Guide Crosshair (highlights bright cyan when snapped) */}
          {(guides.centerGuide || snapHighlight.x || snapHighlight.y) && (
            <div
              data-testid="preview-center-guide"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
            >
              <div
                className={`absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[1px] transition-colors ${
                  snapHighlight.x
                    ? 'bg-[#00E5D1] shadow-[0_0_6px_#00E5D1]'
                    : 'bg-white/20'
                }`}
              />
              <div
                className={`absolute left-0 right-0 top-1/2 -translate-y-1/2 h-[1px] transition-colors ${
                  snapHighlight.y
                    ? 'bg-[#00E5D1] shadow-[0_0_6px_#00E5D1]'
                    : 'bg-white/20'
                }`}
              />
            </div>
          )}

          {/* Safe Area Overlay (Action Safe 90% & Title Safe 80%) */}
          {guides.safeArea && (
            <div
              data-testid="preview-safe-area"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
            >
              <div className="absolute inset-[5%] border border-amber-400/55 rounded-[2px]">
                <span className="absolute top-0.5 left-1 text-[8px] font-mono-num text-amber-300/90">
                  Action Safe
                </span>
              </div>
              <div className="absolute inset-[10%] border border-dashed border-[#00E5D1]/70 rounded-[2px]">
                <span className="absolute bottom-0.5 right-1 text-[8px] font-mono-num text-[#00E5D1]/90">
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
                <span className="w-2.5 h-2.5 rounded-full border border-[#FACC15] bg-[#0B0C0E]/80 shadow" />
                <span className="absolute w-3.5 h-[1px] bg-[#FACC15]" />
                <span className="absolute h-3.5 w-[1px] bg-[#FACC15]" />
              </div>
            )}

          {project.clips.length === 0 && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-4 text-center">
              <p className="text-xs font-medium text-slate-300">
                Add stock video, local media, or text
              </p>
              <p className="text-[11px] text-slate-500 mt-1 font-mono-num">
                {dims.width} × {dims.height} · {project.aspectRatio}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* CapCut Desktop Player Footer Strip (Timecode | Play Controls | Ratio & Grid) */}
      <div className="h-9 shrink-0 px-2 sm:px-3 border-t border-white/[0.05] bg-[#17181D] flex items-center justify-between gap-1 sm:gap-2">
        <div className="flex items-center gap-0.5 sm:gap-1 font-mono-num text-[10px] sm:text-[11px] shrink-0">
          <span className="text-[#00C4CC] font-semibold" data-testid="current-timecode">
            {formatTimecode(playheadTime)}
          </span>
          <span className="text-slate-600">/</span>
          <span className="text-slate-400" data-testid="total-timecode">
            {formatTimecode(totalDuration)}
          </span>
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onSeek(Math.max(0, playheadTime - 0.1))}
            aria-label="Step backward"
            className="min-h-[28px] min-w-[24px] sm:min-w-[28px] flex items-center justify-center rounded hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause playback' : 'Play preview'}
            data-testid="play-toggle-btn"
            className="min-h-[28px] min-w-[28px] sm:min-w-[32px] flex items-center justify-center rounded hover:bg-white/10 text-white cursor-pointer"
          >
            {isPlaying ? <Pause className="w-4 h-4 fill-white" /> : <Play className="w-4 h-4 fill-white" />}
          </button>

          <button
            type="button"
            onClick={() => onSeek(Math.min(Math.max(0.1, totalDuration), playheadTime + 0.1))}
            aria-label="Step forward"
            className="min-h-[28px] min-w-[24px] sm:min-w-[28px] flex items-center justify-center rounded hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <select
            aria-label="Canvas aspect ratio"
            value={project.aspectRatio}
            onChange={(e) => onChangeAspectRatio(e.target.value as AspectRatio)}
            className="bg-[#1E2027] border border-white/10 text-[10px] sm:text-[11px] font-medium text-slate-200 rounded px-1 sm:px-1.5 py-0.5 outline-none cursor-pointer"
          >
            {RATIOS.map((r) => (
              <option key={r} value={r} className="bg-[#18191E]">
                {r}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Unmute preview audio' : 'Mute preview audio'}
            className="min-h-[28px] min-w-[26px] sm:min-w-[28px] flex items-center justify-center rounded hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
          >
            {isMuted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => toggleGuide('grid')}
            aria-label="Toggle composition grid"
            aria-pressed={guides.grid}
            className={`min-h-[28px] min-w-[26px] sm:min-w-[28px] flex items-center justify-center rounded cursor-pointer ${
              guides.grid ? 'bg-[#00C4CC]/20 text-[#00C4CC]' : 'text-slate-300 hover:text-white hover:bg-white/10'
            }`}
          >
            <Grid3X3 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => toggleGuide('safeArea')}
            aria-label="Toggle safe area"
            aria-pressed={guides.safeArea}
            className={`sm:hidden min-h-[28px] min-w-[26px] flex items-center justify-center rounded cursor-pointer ${
              guides.safeArea ? 'bg-[#00C4CC]/20 text-[#00C4CC]' : 'text-slate-300 hover:text-white hover:bg-white/10'
            }`}
          >
            <Frame className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </section>
  );
};
