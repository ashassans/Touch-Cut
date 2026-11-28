import {
  Camera,
  Grid2x2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  StepBack,
  StepForward,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {audioEngine} from '../../engine/audioEngine';
import {previewCompositor} from '../../engine/compositor';
import {useEditorStore} from '../../store/editorStore';
import type {AspectRatioPreset} from '../../types/editor';
import {
  evaluateClipTransformAtTime,
  getPropertyKeyframes,
  upsertKeyframeInList,
} from '../../utils/keyframes';
import {RESOLUTION_PRESETS} from '../../utils/presets';
import {formatTimecode} from '../../utils/timecode';

export const PreviewStage: React.FC = () => {
  const project = useEditorStore((s) => s.project);
  const tracks = useEditorStore((s) => s.tracks);
  const clips = useEditorStore((s) => s.clips);
  const mediaAssets = useEditorStore((s) => s.mediaAssets);
  const selectedClipIds = useEditorStore((s) => s.selectedClipIds);
  const previewQuality = useEditorStore((s) => s.previewQuality);
  const showSafeAreas = useEditorStore((s) => s.showSafeAreas);
  const currentTime = useEditorStore((s) => s.currentTime);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const masterVolume = useEditorStore((s) => s.masterVolume);
  const isMuted = useEditorStore((s) => s.isMuted);

  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const setIsPlaying = useEditorStore((s) => s.setIsPlaying);
  const setShowSafeAreas = useEditorStore((s) => s.setShowSafeAreas);
  const setMasterVolume = useEditorStore((s) => s.setMasterVolume);
  const setIsMuted = useEditorStore((s) => s.setIsMuted);
  const updateProjectMeta = useEditorStore((s) => s.updateProjectMeta);
  const updateClip = useEditorStore((s) => s.updateClip);
  const captureSnapshot = useEditorStore((s) => s.captureSnapshot);
  const commitHistoryCheckpoint = useEditorStore((s) => s.commitHistoryCheckpoint);
  const pushToast = useEditorStore((s) => s.pushToast);

  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [canvasCursor, setCanvasCursor] = useState<'default' | 'move' | 'grab' | 'grabbing' | 'nwse-resize' | 'nesw-resize'>('default');
  const snapGuideRef = useRef<{x: boolean; y: boolean}>({x: false, y: false});

  const dragRef = useRef<{
    mode: 'move' | 'scale' | 'rotate';
    clipId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origScale: number;
    origRotation: number;
    centerClientX: number;
    centerClientY: number;
    startDist: number;
    startAngleDeg: number;
    beforeSnap: ReturnType<typeof captureSnapshot>;
  } | null>(null);

  const assetsById = useMemo(
    () => new Map(mediaAssets.map((a) => [a.id, a])),
    [mediaAssets]
  );

  const totalTimelineDuration = useMemo(() => {
    const maxEnd = clips.reduce((acc, c) => Math.max(acc, c.startTime + c.duration), 0);
    return clips.length > 0 ? Math.max(0.5, maxEnd) : 10;
  }, [clips]);

  const qualityScale = previewQuality === 'quarter' ? 0.25 : previewQuality === 'half' ? 0.5 : 1;

  const renderCurrentFrame = () => {
    const state = useEditorStore.getState();
    const proj = state.project;
    if (!proj || !canvasRef.current) return;
    const scale = state.previewQuality === 'quarter' ? 0.25 : state.previewQuality === 'half' ? 0.5 : 1;
    const canvas = canvasRef.current;
    const targetW = Math.max(160, Math.round(proj.width * scale));
    const targetH = Math.max(90, Math.round(proj.height * scale));
    if (canvas.width !== targetW) canvas.width = targetW;
    if (canvas.height !== targetH) canvas.height = targetH;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const map = new Map(state.mediaAssets.map((a) => [a.id, a]));
    previewCompositor.syncPreviewVideos(state.currentTime, state.isPlaying, state.clips, state.tracks, map);
    previewCompositor.renderFrame(ctx, {
      width: targetW,
      height: targetH,
      time: state.currentTime,
      clips: state.clips,
      tracks: state.tracks,
      assetsById: map,
      showSafeAreas: state.showSafeAreas,
      selectedClipId: state.selectedClipIds[0] ?? null,
      snapGuideX: snapGuideRef.current.x,
      snapGuideY: snapGuideRef.current.y,
      isExport: false,
    });
  };

  useEffect(() => {
    renderCurrentFrame();
  }, [project, tracks, clips, assetsById, currentTime, isPlaying, qualityScale, showSafeAreas, selectedClipIds]);

  useEffect(() => {
    let raf = 0;
    const unsub = previewCompositor.subscribeFrameReady(() => {
      if (useEditorStore.getState().isPlaying) return;
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        renderCurrentFrame();
      });
    });
    return () => {
      if (raf) cancelAnimationFrame(raf);
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!isPlaying || !project) return;

    const state = useEditorStore.getState();
    const startTimelineTime = state.currentTime;
    const maxPlayEnd = Math.max(
      0.5,
      state.clips.reduce((acc, c) => Math.max(acc, c.startTime + c.duration), 0)
    );

    if (startTimelineTime >= maxPlayEnd) {
      setCurrentTime(0);
    }

    void audioEngine.startPlayback(
      startTimelineTime >= maxPlayEnd ? 0 : startTimelineTime,
      state.clips,
      state.tracks,
      assetsById
    );

    let rafId = 0;
    const startPerf = performance.now();
    const baseTime = startTimelineTime >= maxPlayEnd ? 0 : startTimelineTime;

    const tick = () => {
      const elapsed = (performance.now() - startPerf) / 1000;
      const nextTime = baseTime + elapsed;
      const latest = useEditorStore.getState();

      if (nextTime >= maxPlayEnd) {
        setCurrentTime(maxPlayEnd);
        setIsPlaying(false);
        return;
      }

      setCurrentTime(nextTime);

      if (canvasRef.current && latest.project) {
        const ctx = canvasRef.current.getContext('2d');
        if (ctx) {
          previewCompositor.syncPreviewVideos(nextTime, true, latest.clips, latest.tracks, assetsById);
          previewCompositor.renderFrame(ctx, {
            width: canvasRef.current.width,
            height: canvasRef.current.height,
            time: nextTime,
            clips: latest.clips,
            tracks: latest.tracks,
            assetsById,
            showSafeAreas: latest.showSafeAreas,
            selectedClipId: null,
            isExport: false,
          });
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      audioEngine.stopAll();
      previewCompositor.pauseAllVideos();
    };
  }, [isPlaying, project?.id, assetsById]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  if (!project) return null;

  const handleToggleFullscreen = async () => {
    if (!stageContainerRef.current) return;
    if (!document.fullscreenElement) {
      await stageContainerRef.current.requestFullscreen?.();
    } else {
      await document.exitFullscreen?.();
    }
  };

  const handleSnapshot = () => {
    if (!canvasRef.current) return;
    const dataUrl = canvasRef.current.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${project.name.replace(/\s+/g, '_')}_frame.png`;
    a.click();
    pushToast({type: 'success', title: 'Frame saved'});
  };

  const handleAspectChange = (ratio: AspectRatioPreset) => {
    const preset = RESOLUTION_PRESETS.find((p) => p.id === ratio);
    if (!preset) return;
    updateProjectMeta({
      aspectRatio: ratio,
      width: preset.width,
      height: preset.height,
    });
  };

  const hitTestSelectedClip = (clientX: number, clientY: number) => {
    if (isPlaying || selectedClipIds.length === 0 || !canvasRef.current) return null;
    const sel = clips.find((c) => c.id === selectedClipIds[0]);
    if (!sel || sel.kind === 'audio' || sel.kind === 'adjustment') return null;
    if (currentTime < sel.startTime || currentTime > sel.startTime + sel.duration) return null;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    const px = (clientX - rect.left) * scaleX;
    const py = (clientY - rect.top) * scaleY;

    const bounds = previewCompositor.getClipBounds(ctx, sel, canvas.width, canvas.height, assetsById, currentTime);
    const inset = Math.max(3, canvas.width / 320);
    const boxW = Math.min(canvas.width - inset * 2, bounds.halfW * 2);
    const boxH = Math.min(canvas.height - inset * 2, bounds.halfH * 2);
    const rotHandleDist = Math.max(18, Math.round(canvas.width / 55));

    // Transform pointer into clip-local coordinates
    const dx = px - bounds.cx;
    const dy = py - bounds.cy;
    const rad = (-bounds.rotationDeg * Math.PI) / 180;
    const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ly = dx * Math.sin(rad) + dy * Math.cos(rad);

    const hitRadius = Math.max(12, canvas.width / 80);
    const knobY = Math.max(-bounds.cy + hitRadius, -boxH / 2 - rotHandleDist);
    if (knobY < -boxH / 2 - 6 && Math.hypot(lx, ly - knobY) <= hitRadius) {
      return {mode: 'rotate' as const, clip: sel, bounds, rect};
    }

    const corners: Array<[number, number, 'nwse-resize' | 'nesw-resize']> = [
      [-boxW / 2, -boxH / 2, 'nwse-resize'],
      [boxW / 2, -boxH / 2, 'nesw-resize'],
      [-boxW / 2, boxH / 2, 'nesw-resize'],
      [boxW / 2, boxH / 2, 'nwse-resize'],
    ];
    for (const [hx, hy, cursor] of corners) {
      if (Math.hypot(lx - hx, ly - hy) <= hitRadius) {
        return {mode: 'scale' as const, clip: sel, bounds, rect, cursor};
      }
    }

    if (Math.abs(lx) <= boxW / 2 + 6 && Math.abs(ly) <= boxH / 2 + 6) {
      return {mode: 'move' as const, clip: sel, bounds, rect};
    }
    return null;
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const hit = hitTestSelectedClip(e.clientX, e.clientY);
    if (!hit) return;
    const {mode, clip: sel, bounds, rect} = hit;

    const centerClientX = rect.left + (bounds.cx / Math.max(1, canvasRef.current!.width)) * rect.width;
    const centerClientY = rect.top + (bounds.cy / Math.max(1, canvasRef.current!.height)) * rect.height;
    const startDist = Math.max(12, Math.hypot(e.clientX - centerClientX, e.clientY - centerClientY));
    const startAngleDeg = (Math.atan2(e.clientY - centerClientY, e.clientX - centerClientX) * 180) / Math.PI;

    const tf = evaluateClipTransformAtTime(sel, currentTime);
    e.currentTarget.setPointerCapture(e.pointerId);
    if (mode === 'rotate') setCanvasCursor('grabbing');
    dragRef.current = {
      mode,
      clipId: sel.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: tf.x,
      origY: tf.y,
      origScale: tf.scale,
      origRotation: tf.rotation,
      centerClientX,
      centerClientY,
      startDist,
      startAngleDeg,
      beforeSnap: captureSnapshot(
        mode === 'move' ? 'Move overlay' : mode === 'scale' ? 'Resize clip' : 'Rotate clip'
      ),
    };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current) {
      const hit = hitTestSelectedClip(e.clientX, e.clientY);
      if (!hit) {
        setCanvasCursor('default');
      } else if (hit.mode === 'rotate') {
        setCanvasCursor('grab');
      } else if (hit.mode === 'scale') {
        setCanvasCursor(hit.cursor);
      } else {
        setCanvasCursor('move');
      }
      return;
    }
    if (!canvasRef.current) return;
    const op = dragRef.current;
    const playTime = useEditorStore.getState().currentTime;

    if (op.mode === 'move') {
      const rect = canvasRef.current.getBoundingClientRect();
      const scaleX = 1920 / Math.max(1, rect.width);
      const dx = (e.clientX - op.startClientX) * scaleX;
      const dy = (e.clientY - op.startClientY) * scaleX;
      let nextX = Math.round(op.origX + dx);
      let nextY = Math.round(op.origY + dy);

      const snapThreshold = 18;
      const snappedX = Math.abs(nextX) <= snapThreshold;
      const snappedY = Math.abs(nextY) <= snapThreshold;
      if (snappedX) nextX = 0;
      if (snappedY) nextY = 0;
      snapGuideRef.current = {x: snappedX, y: snappedY};

      updateClip(
        op.clipId,
        (c) => {
          const localT = Math.max(0, Math.min(c.duration, playTime - c.startTime));
          let nextKfs = c.keyframes;
          if (getPropertyKeyframes(c, 'x').length > 0) {
            nextKfs = upsertKeyframeInList(nextKfs, 'x', localT, nextX);
          }
          if (getPropertyKeyframes(c, 'y').length > 0) {
            nextKfs = upsertKeyframeInList(nextKfs, 'y', localT, nextY);
          }
          return {
            ...c,
            transform: {...c.transform, x: nextX, y: nextY},
            keyframes: nextKfs,
          };
        },
        false
      );
    } else if (op.mode === 'scale') {
      const dist = Math.max(8, Math.hypot(e.clientX - op.centerClientX, e.clientY - op.centerClientY));
      const ratio = dist / op.startDist;
      const nextScale = Math.max(0.1, Math.min(4, Number((op.origScale * ratio).toFixed(2))));
      updateClip(
        op.clipId,
        (c) => {
          const localT = Math.max(0, Math.min(c.duration, playTime - c.startTime));
          const nextKfs =
            getPropertyKeyframes(c, 'scale').length > 0
              ? upsertKeyframeInList(c.keyframes, 'scale', localT, nextScale)
              : c.keyframes;
          return {
            ...c,
            transform: {...c.transform, scale: nextScale},
            keyframes: nextKfs,
          };
        },
        false
      );
    } else if (op.mode === 'rotate') {
      const angleDeg = (Math.atan2(e.clientY - op.centerClientY, e.clientX - op.centerClientX) * 180) / Math.PI;
      let nextRot = op.origRotation + (angleDeg - op.startAngleDeg);
      while (nextRot > 180) nextRot -= 360;
      while (nextRot < -180) nextRot += 360;
      for (const cardinal of [-180, -90, 0, 90, 180]) {
        if (Math.abs(nextRot - cardinal) <= 3) {
          nextRot = cardinal === -180 ? 180 : cardinal;
          break;
        }
      }
      const roundedRot = Math.round(nextRot);
      updateClip(
        op.clipId,
        (c) => {
          const localT = Math.max(0, Math.min(c.duration, playTime - c.startTime));
          const nextKfs =
            getPropertyKeyframes(c, 'rotation').length > 0
              ? upsertKeyframeInList(c.keyframes, 'rotation', localT, roundedRot)
              : c.keyframes;
          return {
            ...c,
            transform: {...c.transform, rotation: roundedRot},
            keyframes: nextKfs,
          };
        },
        false
      );
    }
  };

  const handleCanvasPointerUp = () => {
    if (dragRef.current) {
      snapGuideRef.current = {x: false, y: false};
      setCanvasCursor('default');
      commitHistoryCheckpoint(
        dragRef.current.mode === 'move'
          ? 'Move clip on canvas'
          : dragRef.current.mode === 'scale'
          ? 'Resize clip on canvas'
          : 'Rotate clip on canvas',
        dragRef.current.beforeSnap
      );
      dragRef.current = null;
      renderCurrentFrame();
    }
  };

  const frameStep = 1 / project.fps;

  return (
    <section
      ref={stageContainerRef}
      className="flex-1 min-w-0 bg-[#090A0F] flex flex-col justify-between select-none"
    >
      {/* Top Preview Strip */}
      <div className="h-10 shrink-0 px-4 bg-[#13151C] flex items-center justify-between gap-4 border-b border-gray-800">
        <div className="flex items-center gap-2 text-xs text-gray-400 font-mono-tabular">
          <span className="text-gray-200 font-medium">{project.width}×{project.height}</span>
          <span aria-hidden="true">·</span>
          <span>{project.fps} FPS</span>
        </div>

        <div className="flex items-center gap-1.5">
          <select
            value={project.aspectRatio}
            onChange={(e) => handleAspectChange(e.target.value as AspectRatioPreset)}
            title="Ratio"
            className="h-7 rounded-md border border-gray-800 bg-[#1B1E29] px-2.5 text-xs text-gray-200 focus:border-[#7C6EE6] focus:outline-none cursor-pointer"
          >
            <option value="16:9">16:9</option>
            <option value="9:16">9:16</option>
            <option value="1:1">1:1</option>
            <option value="custom">Custom</option>
          </select>

          <button
            type="button"
            onClick={() => setShowSafeAreas(!showSafeAreas)}
            title="Safe Area Guides"
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              showSafeAreas
                ? 'bg-[#7C6EE6]/20 text-[#A297F2]'
                : 'text-white/80 hover:bg-[#1B1E29] hover:text-gray-300'
            }`}
          >
            <Grid2x2 className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={handleSnapshot}
            title="Capture Frame"
            className="p-1.5 rounded-md text-white/80 hover:bg-[#1B1E29] hover:text-gray-300 transition-colors cursor-pointer"
          >
            <Camera className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => void handleToggleFullscreen()}
            title="Fullscreen"
            className="p-1.5 rounded-md text-white/80 hover:bg-[#1B1E29] hover:text-gray-300 transition-colors cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Main Canvas Stage */}
      <div className="flex-1 min-h-0 p-4 flex items-center justify-center relative overflow-hidden">
        <div
          className="relative max-w-full max-h-full rounded-md overflow-hidden border border-gray-800 bg-black shadow-2xl flex items-center justify-center"
          style={{aspectRatio: `${project.width} / ${project.height}`}}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerCancel={handleCanvasPointerUp}
            onPointerLeave={() => {
              if (!dragRef.current) setCanvasCursor('default');
            }}
            style={{cursor: canvasCursor}}
            className="w-full h-full object-contain block"
          />

          {clips.length === 0 && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center gap-2 opacity-70">
              <Upload className="w-6 h-6 text-[#8C7FF0]" />
              <span className="text-xs text-gray-400">Drag media to timeline</span>
            </div>
          )}
        </div>
      </div>

      {/* Scrub Slider & Transport Controls */}
      <div className="shrink-0 border-t border-gray-800 bg-[#13151C] px-4 py-2.5 space-y-2">
        <input
          type="range"
          min={0}
          max={totalTimelineDuration}
          step={frameStep}
          value={Math.min(currentTime, totalTimelineDuration)}
          onChange={(e) => {
            if (isPlaying) setIsPlaying(false);
            setCurrentTime(Number(e.target.value));
          }}
          className="tc-slider w-full"
          aria-label="Timeline scrub bar"
        />

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 text-xs font-mono-tabular">
            <span className="text-[#A297F2] font-semibold">
              {formatTimecode(currentTime, project.fps)}
            </span>
            <span className="text-gray-600">/</span>
            <span className="text-gray-400">{formatTimecode(totalTimelineDuration, project.fps)}</span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (isPlaying) setIsPlaying(false);
                setCurrentTime(0);
              }}
              title="Jump to start (Home)"
              className="p-1.5 rounded-md text-white/85 hover:bg-[#1B1E29] hover:text-gray-300 transition-colors cursor-pointer"
            >
              <SkipBack className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (isPlaying) setIsPlaying(false);
                setCurrentTime(Math.max(0, currentTime - frameStep));
              }}
              title="Previous frame"
              className="p-1.5 rounded-md text-white/85 hover:bg-[#1B1E29] hover:text-gray-300 transition-colors cursor-pointer"
            >
              <StepBack className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setIsPlaying(!isPlaying)}
              title="Play / Pause (Space)"
              className="w-9 h-9 rounded-full bg-[#7C6EE6] text-white hover:bg-[#8C7FF0] hover:text-gray-100 shadow-sm shadow-[#7C6EE6]/25 flex items-center justify-center transition-colors cursor-pointer"
            >
              {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={() => {
                if (isPlaying) setIsPlaying(false);
                setCurrentTime(currentTime + frameStep);
              }}
              title="Next frame"
              className="p-1.5 rounded-md text-white/85 hover:bg-[#1B1E29] hover:text-gray-300 transition-colors cursor-pointer"
            >
              <StepForward className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (isPlaying) setIsPlaying(false);
                const end = clips.reduce((acc, c) => Math.max(acc, c.startTime + c.duration), 0);
                setCurrentTime(end);
              }}
              title="Jump to end"
              className="p-1.5 rounded-md text-white/85 hover:bg-[#1B1E29] hover:text-gray-300 transition-colors cursor-pointer"
            >
              <SkipForward className="w-5 h-5" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsMuted(!isMuted)}
              title={isMuted ? 'Unmute' : 'Mute'}
              className="p-1.5 rounded-md text-white/85 hover:bg-[#1B1E29] hover:text-gray-300 transition-colors cursor-pointer"
            >
              {isMuted || masterVolume === 0 ? <VolumeX className="w-5 h-5 text-rose-400" /> : <Volume2 className="w-5 h-5" />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={isMuted ? 0 : masterVolume}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (isMuted && v > 0) setIsMuted(false);
                setMasterVolume(v);
              }}
              className="tc-slider w-20"
              aria-label="Preview volume"
            />
          </div>
        </div>
      </div>
    </section>
  );
};
