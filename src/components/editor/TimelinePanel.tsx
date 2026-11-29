import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Copy,
  CopyPlus,
  Eye,
  EyeOff,
  Lock,
  Magnet,
  Maximize2,
  Pause,
  Play,
  Plus,
  Redo2,
  Scissors,
  Snowflake,
  StepBack,
  StepForward,
  Trash2,
  Undo2,
  Unlink,
  Unlock,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {useEditorStore} from '../../store/editorStore';
import type {ClipKeyframe, TimelineClip, TimelineTrack, TrackType, TransitionType} from '../../types/editor';
import {TRANSITION_LIBRARY} from '../../utils/presets';
import {formatDuration, formatTimecode} from '../../utils/timecode';

const TRACK_HEADER_WIDTH = 122;

export const TimelinePanel: React.FC = () => {
  const project = useEditorStore((s) => s.project);
  const tracks = useEditorStore((s) => s.tracks);
  const clips = useEditorStore((s) => s.clips);
  const markers = useEditorStore((s) => s.markers);
  const mediaAssets = useEditorStore((s) => s.mediaAssets);
  const thumbnails = useEditorStore((s) => s.thumbnails);
  const selectedClipIds = useEditorStore((s) => s.selectedClipIds);
  const zoomPxPerSec = useEditorStore((s) => s.zoomPxPerSec);
  const magneticSnap = useEditorStore((s) => s.magneticSnap);
  const currentTime = useEditorStore((s) => s.currentTime);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const undoStack = useEditorStore((s) => s.undoStack);
  const redoStack = useEditorStore((s) => s.redoStack);

  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const splitClipAtPlayhead = useEditorStore((s) => s.splitClipAtPlayhead);
  const deleteSelectedClips = useEditorStore((s) => s.deleteSelectedClips);
  const duplicateSelectedClips = useEditorStore((s) => s.duplicateSelectedClips);
  const copySelectedClips = useEditorStore((s) => s.copySelectedClips);
  const freezeFrameSelectedClip = useEditorStore((s) => s.freezeFrameSelectedClip);
  const detachAudioFromClip = useEditorStore((s) => s.detachAudioFromClip);
  const deleteClipKeyframe = useEditorStore((s) => s.deleteClipKeyframe);
  const applyJunctionTransition = useEditorStore((s) => s.applyJunctionTransition);
  const updateClip = useEditorStore((s) => s.updateClip);
  const setZoomPxPerSec = useEditorStore((s) => s.setZoomPxPerSec);
  const setMagneticSnap = useEditorStore((s) => s.setMagneticSnap);
  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const setIsPlaying = useEditorStore((s) => s.setIsPlaying);
  const selectClips = useEditorStore((s) => s.selectClips);
  const addMediaClipToTimeline = useEditorStore((s) => s.addMediaClipToTimeline);
  const moveClip = useEditorStore((s) => s.moveClip);
  const trimClipEdge = useEditorStore((s) => s.trimClipEdge);
  const captureSnapshot = useEditorStore((s) => s.captureSnapshot);
  const commitHistoryCheckpoint = useEditorStore((s) => s.commitHistoryCheckpoint);
  const addTrack = useEditorStore((s) => s.addTrack);
  const updateTrack = useEditorStore((s) => s.updateTrack);
  const reorderTrack = useEditorStore((s) => s.reorderTrack);
  const deleteTrack = useEditorStore((s) => s.deleteTrack);
  const addMarkerAtPlayhead = useEditorStore((s) => s.addMarkerAtPlayhead);
  const deleteMarker = useEditorStore((s) => s.deleteMarker);
  const masterVolume = useEditorStore((s) => s.masterVolume);
  const isMuted = useEditorStore((s) => s.isMuted);
  const setIsMuted = useEditorStore((s) => s.setIsMuted);

  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const trackHeadersRef = useRef<HTMLDivElement | null>(null);
  const syncingScrollRef = useRef<'headers' | 'tracks' | null>(null);

  const [panelHeight, setPanelHeight] = useState(208);
  const [snapGuideTime, setSnapGuideTime] = useState<number | null>(null);
  const [showAddTrackMenu, setShowAddTrackMenu] = useState(false);
  const [renamingTrackId, setRenamingTrackId] = useState<string | null>(null);
  const [trackNameDraft, setTrackNameDraft] = useState('');
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    clip: TimelineClip;
  } | null>(null);
  const [junctionPopover, setJunctionPopover] = useState<{
    x: number;
    y: number;
    leftClip: TimelineClip;
    rightClip: TimelineClip;
  } | null>(null);
  const [junctionDuration, setJunctionDuration] = useState(0.6);

  useEffect(() => {
    if (!contextMenu && !junctionPopover) return;
    const close = () => {
      setContextMenu(null);
      setJunctionPopover(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu, junctionPopover]);

  const dragOpRef = useRef<{
    mode: 'move' | 'trim-left' | 'trim-right';
    clipId: string;
    startClientX: number;
    origStartTime: number;
    origDuration: number;
    origTrackId: string;
    beforeSnap: ReturnType<typeof captureSnapshot>;
    snapTargets: number[];
  } | null>(null);

  const sortedTracks = useMemo(
    () => [...tracks].sort((a, b) => a.order - b.order),
    [tracks]
  );

  const assetsById = useMemo(
    () => new Map(mediaAssets.map((a) => [a.id, a])),
    [mediaAssets]
  );

  const maxClipEnd = useMemo(
    () => clips.reduce((acc, c) => Math.max(acc, c.startTime + c.duration), 0),
    [clips]
  );

  const timelineSeconds = Math.max(90, maxClipEnd + 30);
  const timelineWidthPx = Math.round(timelineSeconds * zoomPxPerSec);

  if (!project) return null;

  const findSnapTime = (candidate: number, snapTargets: number[]): {time: number; snapped: boolean} => {
    if (!magneticSnap) return {time: Math.max(0, candidate), snapped: false};
    const thresholdSec = 10 / zoomPxPerSec;
    let best = candidate;
    let bestDist = thresholdSec;
    let snapped = false;
    for (const target of snapTargets) {
      const dist = Math.abs(candidate - target);
      if (dist < bestDist) {
        bestDist = dist;
        best = target;
        snapped = true;
      }
    }
    return {time: Math.max(0, best), snapped};
  };

  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isPlaying) setIsPlaying(false);
    const updateFromClientX = (clientX: number) => {
      if (!scrollAreaRef.current) return;
      const rect = scrollAreaRef.current.getBoundingClientRect();
      const x = clientX - rect.left + scrollAreaRef.current.scrollLeft;
      const t = Math.max(0, x / zoomPxPerSec);
      setCurrentTime(t);
    };
    updateFromClientX(e.clientX);
    e.currentTarget.setPointerCapture(e.pointerId);

    const onMove = (ev: PointerEvent) => updateFromClientX(ev.clientX);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startClipDrag = (
    e: React.PointerEvent,
    clip: TimelineClip,
    mode: 'move' | 'trim-left' | 'trim-right'
  ) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const track = tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) return;

    selectClips([clip.id], e.shiftKey);

    const targets: number[] = [0, currentTime, ...markers.map((m) => m.time)];
    for (const other of clips) {
      if (other.id === clip.id) continue;
      targets.push(other.startTime, other.startTime + other.duration);
    }

    dragOpRef.current = {
      mode,
      clipId: clip.id,
      startClientX: e.clientX,
      origStartTime: clip.startTime,
      origDuration: clip.duration,
      origTrackId: clip.trackId,
      beforeSnap: captureSnapshot(mode === 'move' ? 'Move clip' : 'Trim clip'),
      snapTargets: targets,
    };

    const capturedEl = scrollAreaRef.current;
    const pointerId = e.pointerId;
    if (capturedEl) {
      try {
        capturedEl.setPointerCapture(pointerId);
      } catch {
        // Ignore if pointer capture is unsupported for synthetic events
      }
    }

    const onPointerMove = (ev: PointerEvent) => {
      const op = dragOpRef.current;
      if (!op) return;
      const deltaSec = (ev.clientX - op.startClientX) / zoomPxPerSec;

      if (op.mode === 'move') {
        const rawStart = Math.max(0, op.origStartTime + deltaSec);
        const startSnap = findSnapTime(rawStart, op.snapTargets);
        const endSnap = findSnapTime(rawStart + op.origDuration, op.snapTargets);

        let finalStart = rawStart;
        if (startSnap.snapped) {
          finalStart = startSnap.time;
          setSnapGuideTime(startSnap.time);
        } else if (endSnap.snapped) {
          finalStart = Math.max(0, endSnap.time - op.origDuration);
          setSnapGuideTime(endSnap.time);
        } else {
          setSnapGuideTime(null);
        }

        let targetTrackId = op.origTrackId;
        const elem = document.elementFromPoint(ev.clientX, ev.clientY);
        const trackEl = elem?.closest?.('[data-track-id]') as HTMLElement | null;
        if (trackEl?.dataset.trackId) {
          targetTrackId = trackEl.dataset.trackId;
        }
        moveClip(op.clipId, finalStart, targetTrackId, false);
      } else if (op.mode === 'trim-left') {
        const rawEdge = Math.max(0, op.origStartTime + deltaSec);
        const snap = findSnapTime(rawEdge, op.snapTargets);
        setSnapGuideTime(snap.snapped ? snap.time : null);
        trimClipEdge(op.clipId, 'left', snap.time, false);
      } else {
        const rawEdge = Math.max(0.2, op.origStartTime + op.origDuration + deltaSec);
        const snap = findSnapTime(rawEdge, op.snapTargets);
        setSnapGuideTime(snap.snapped ? snap.time : null);
        trimClipEdge(op.clipId, 'right', snap.time, false);
      }
    };

    const onPointerUp = () => {
      if (capturedEl) {
        try {
          if (capturedEl.hasPointerCapture(pointerId)) {
            capturedEl.releasePointerCapture(pointerId);
          }
        } catch {
          // Ignore release errors
        }
      }
      if (dragOpRef.current) {
        commitHistoryCheckpoint(
          dragOpRef.current.mode === 'move' ? 'Move clip' : 'Trim clip',
          dragOpRef.current.beforeSnap
        );
        dragOpRef.current = null;
      }
      setSnapGuideTime(null);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  };

  const handleTrackDrop = (e: React.DragEvent, track: TimelineTrack) => {
    e.preventDefault();
    const assetId = e.dataTransfer.getData('application/touchcut-media');
    if (!assetId) return;
    const asset = assetsById.get(assetId);
    if (!asset) return;

    if (!scrollAreaRef.current) {
      addMediaClipToTimeline(asset, track.id);
      return;
    }
    const rect = scrollAreaRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left + scrollAreaRef.current.scrollLeft;
    const dropTime = Math.max(0, x / zoomPxPerSec);
    addMediaClipToTimeline(asset, track.id, dropTime);
  };

  const handlePanelResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = panelHeight;
    const onMove = (ev: PointerEvent) => {
      const next = Math.max(150, Math.min(400, Math.round(startH - (ev.clientY - startY))));
      setPanelHeight(next);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleZoomToFit = () => {
    const viewW = scrollAreaRef.current?.clientWidth || 800;
    const spanSec = Math.max(4, maxClipEnd * 1.12);
    const nextZoom = Math.max(8, Math.min(200, Math.round((viewW - 40) / spanSec)));
    setZoomPxPerSec(nextZoom);
    if (scrollAreaRef.current) scrollAreaRef.current.scrollLeft = 0;
  };

  const syncVerticalScroll = (source: 'headers' | 'tracks') => {
    if (syncingScrollRef.current && syncingScrollRef.current !== source) return;
    syncingScrollRef.current = source;
    if (source === 'headers' && trackHeadersRef.current && scrollAreaRef.current) {
      scrollAreaRef.current.scrollTop = trackHeadersRef.current.scrollTop;
    } else if (source === 'tracks' && trackHeadersRef.current && scrollAreaRef.current) {
      trackHeadersRef.current.scrollTop = scrollAreaRef.current.scrollTop;
    }
    requestAnimationFrame(() => {
      syncingScrollRef.current = null;
    });
  };

  const majorStepSec = zoomPxPerSec >= 80 ? 1 : zoomPxPerSec >= 35 ? 5 : 10;
  const ticks: number[] = [];
  for (let t = 0; t <= timelineSeconds; t += majorStepSec) {
    ticks.push(t);
  }

  return (
    <section
      style={{height: panelHeight}}
      className="relative shrink-0 border-t border-gray-800 bg-[#13151C] flex flex-col select-none"
    >
      {/* Top Resize Splitter */}
      <div
        onPointerDown={handlePanelResize}
        title="Drag to resize timeline"
        className="absolute -top-1 left-0 right-0 h-2 cursor-ns-resize z-40 hover:bg-[#7C6EE6]/40 transition-colors"
      />

      {/* Unified CapCut-Style Action + Playback Bar */}
      <div className="h-10 shrink-0 border-b border-gray-800 bg-[#13151C] px-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        {/* Left: Edit Tools */}
        <div className="flex items-center gap-0.5 min-w-0">
          <button
            type="button"
            disabled={undoStack.length === 0}
            onClick={undo}
            title="Undo (Ctrl+Z)"
            className="p-1.5 rounded-md text-gray-400 hover:bg-[#1B1E29] hover:text-gray-200 disabled:opacity-30 transition-colors cursor-pointer"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={redoStack.length === 0}
            onClick={redo}
            title="Redo (Ctrl+Shift+Z)"
            className="p-1.5 rounded-md text-gray-400 hover:bg-[#1B1E29] hover:text-gray-200 disabled:opacity-30 transition-colors cursor-pointer"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          <div className="h-4 w-px bg-gray-800 mx-1" />

          <button
            type="button"
            onClick={splitClipAtPlayhead}
            title="Split (S)"
            className="p-1.5 rounded-md text-gray-400 hover:bg-[#1B1E29] hover:text-gray-200 transition-colors cursor-pointer"
          >
            <Scissors className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={selectedClipIds.length === 0}
            onClick={() => deleteSelectedClips(false)}
            title="Delete (Del)"
            className="p-1.5 rounded-md text-gray-400 hover:bg-[#1B1E29] hover:text-rose-400 disabled:opacity-30 transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={selectedClipIds.length === 0}
            onClick={duplicateSelectedClips}
            title="Duplicate (Ctrl+D)"
            className="p-1.5 rounded-md text-gray-400 hover:bg-[#1B1E29] hover:text-gray-200 disabled:opacity-30 transition-colors cursor-pointer"
          >
            <CopyPlus className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={selectedClipIds.length === 0}
            onClick={freezeFrameSelectedClip}
            title="Freeze Frame"
            className="p-1.5 rounded-md text-gray-400 hover:bg-[#1B1E29] hover:text-gray-200 disabled:opacity-30 transition-colors cursor-pointer hidden xl:inline-flex"
          >
            <Snowflake className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => addMarkerAtPlayhead()}
            title="Add Marker"
            className="p-1.5 rounded-md text-gray-400 hover:bg-[#1B1E29] hover:text-amber-400 transition-colors cursor-pointer hidden xl:inline-flex"
          >
            <Bookmark className="w-4 h-4" />
          </button>

          <div className="relative ml-1">
            <button
              type="button"
              onClick={() => setShowAddTrackMenu(!showAddTrackMenu)}
              title="Add Track"
              className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-gray-300 bg-[#1B1E29] border border-gray-800 hover:border-[#7C6EE6] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-[#8C7FF0]" />
              <span>Track</span>
            </button>
            {showAddTrackMenu && (
              <div
                onMouseLeave={() => setShowAddTrackMenu(false)}
                className="absolute left-0 top-8 z-40 w-36 rounded-md border border-gray-700/80 bg-[#222634] py-1 shadow-xl text-xs text-gray-200"
              >
                {(['video', 'overlay', 'text', 'audio'] as TrackType[]).map((tt) => (
                  <button
                    key={tt}
                    type="button"
                    onClick={() => {
                      addTrack(tt);
                      setShowAddTrackMenu(false);
                    }}
                    className="w-full px-3 py-1.5 text-left capitalize hover:bg-[#2C3142] cursor-pointer"
                  >
                    + {tt}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Center: CapCut Playback Transport + Timecode */}
        <div className="flex items-center justify-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (isPlaying) setIsPlaying(false);
              setCurrentTime(Math.max(0, currentTime - 1 / project.fps));
            }}
            title="Previous frame"
            className="p-1 rounded-md text-gray-400 hover:bg-[#1B1E29] hover:text-gray-200 transition-colors cursor-pointer"
          >
            <StepBack className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setIsPlaying(!isPlaying)}
            title="Play / Pause (Space)"
            className="w-7 h-7 rounded-full bg-[#7C6EE6] text-white hover:bg-[#8C7FF0] flex items-center justify-center transition-colors cursor-pointer shadow-sm shadow-[#7C6EE6]/30"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current ml-0.5" />}
          </button>

          <button
            type="button"
            onClick={() => {
              if (isPlaying) setIsPlaying(false);
              setCurrentTime(currentTime + 1 / project.fps);
            }}
            title="Next frame"
            className="p-1 rounded-md text-gray-400 hover:bg-[#1B1E29] hover:text-gray-200 transition-colors cursor-pointer"
          >
            <StepForward className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-1.5 text-xs font-mono-tabular ml-1">
            <span className="text-gray-200 font-medium">{formatTimecode(currentTime, project.fps)}</span>
            <span className="text-gray-600">|</span>
            <span className="text-gray-400">{formatTimecode(Math.max(0.5, maxClipEnd), project.fps)}</span>
          </div>
        </div>

        {/* Right: Audio Mute, Snap & Zoom */}
        <div className="flex items-center justify-end gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsMuted(!isMuted)}
            title={isMuted ? 'Unmute preview' : 'Mute preview'}
            className="p-1.5 rounded-md text-gray-400 hover:bg-[#1B1E29] hover:text-gray-200 transition-colors cursor-pointer"
          >
            {isMuted || masterVolume === 0 ? (
              <VolumeX className="w-4 h-4 text-rose-400" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setMagneticSnap(!magneticSnap)}
            title="Magnetic Snapping (N)"
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              magneticSnap
                ? 'bg-[#7C6EE6]/20 text-[#A297F2]'
                : 'text-gray-400 hover:bg-[#1B1E29] hover:text-gray-200'
            }`}
          >
            <Magnet className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setZoomPxPerSec(zoomPxPerSec - 10)}
              title="Zoom Out"
              className="p-1 rounded-md text-gray-400 hover:text-gray-200 cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <input
              type="range"
              min={8}
              max={200}
              value={zoomPxPerSec}
              onChange={(e) => setZoomPxPerSec(Number(e.target.value))}
              className="tc-slider w-20"
              aria-label="Timeline zoom"
            />
            <button
              type="button"
              onClick={() => setZoomPxPerSec(zoomPxPerSec + 10)}
              title="Zoom In"
              className="p-1 rounded-md text-gray-400 hover:text-gray-200 cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleZoomToFit}
              title="Fit timeline"
              className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-gray-300 bg-[#1B1E29] border border-gray-800 hover:border-[#7C6EE6] hover:text-white transition-colors cursor-pointer"
            >
              <Maximize2 className="w-3 h-3" />
              <span>Fit</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Split: Distinct Darker Track Headers + Scrollable Ruler & Tracks */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Track Headers */}
        <div
          style={{width: TRACK_HEADER_WIDTH}}
          className="shrink-0 border-r border-gray-800 bg-[#0C0E13] flex flex-col overflow-hidden"
        >
          <div className="h-6 shrink-0 border-b border-gray-800 bg-[#0E1016]" />

          <div
            ref={trackHeadersRef}
            onScroll={() => syncVerticalScroll('headers')}
            className="flex-1 overflow-y-auto divide-y divide-gray-800/70"
          >
            {sortedTracks.map((track, idx) => (
              <div
                key={track.id}
                style={{height: track.height}}
                className="relative px-2.5 flex items-center justify-between gap-1 group bg-[#0C0E13] hover:bg-[#151822] transition-colors"
              >
                <div className="min-w-0 flex-1">
                  {renamingTrackId === track.id ? (
                    <input
                      autoFocus
                      value={trackNameDraft}
                      onChange={(e) => setTrackNameDraft(e.target.value)}
                      onBlur={() => {
                        if (trackNameDraft.trim()) updateTrack(track.id, {name: trackNameDraft.trim()});
                        setRenamingTrackId(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          if (trackNameDraft.trim()) updateTrack(track.id, {name: trackNameDraft.trim()});
                          setRenamingTrackId(null);
                        }
                      }}
                      className="w-full rounded-md bg-[#1B1E29] border border-[#7C6EE6] px-1.5 text-xs text-gray-200 focus:outline-none"
                    />
                  ) : (
                    <span
                      onDoubleClick={() => {
                        setRenamingTrackId(track.id);
                        setTrackNameDraft(track.name);
                      }}
                      title="Double-click to rename"
                      className="block text-xs font-medium text-gray-200 truncate cursor-text"
                    >
                      {track.name}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  {track.type !== 'audio' && (
                    <button
                      type="button"
                      onClick={() => updateTrack(track.id, {hidden: !track.hidden})}
                      title={track.hidden ? 'Show' : 'Hide'}
                      className={`p-0.5 rounded cursor-pointer ${
                        track.hidden ? 'text-amber-400' : 'text-[#787C91] hover:text-white'
                      }`}
                    >
                      {track.hidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    </button>
                  )}
                  {(track.type === 'audio' || track.type === 'video') && (
                    <button
                      type="button"
                      onClick={() => updateTrack(track.id, {muted: !track.muted})}
                      title={track.muted ? 'Unmute' : 'Mute'}
                      className={`p-0.5 rounded cursor-pointer ${
                        track.muted ? 'text-rose-400' : 'text-[#787C91] hover:text-white'
                      }`}
                    >
                      {track.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => updateTrack(track.id, {locked: !track.locked})}
                    title={track.locked ? 'Unlock' : 'Lock'}
                    className={`p-0.5 rounded cursor-pointer ${
                      track.locked ? 'text-[#9B8FFF]' : 'text-[#787C91] hover:text-white'
                    }`}
                  >
                    {track.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  </button>

                  <div className="hidden group-hover:flex items-center">
                    {idx > 0 && (
                      <button
                        type="button"
                        onClick={() => reorderTrack(track.id, 'up')}
                        title="Move up"
                        className="p-0.5 text-[#787C91] hover:text-white cursor-pointer"
                      >
                        <ArrowUp className="w-2.5 h-2.5" />
                      </button>
                    )}
                    {idx < sortedTracks.length - 1 && (
                      <button
                        type="button"
                        onClick={() => reorderTrack(track.id, 'down')}
                        title="Move down"
                        className="p-0.5 text-[#787C91] hover:text-white cursor-pointer"
                      >
                        <ArrowDown className="w-2.5 h-2.5" />
                      </button>
                    )}
                    {tracks.length > 1 && (
                      <button
                        type="button"
                        onClick={() => deleteTrack(track.id)}
                        title="Delete track"
                        className="p-0.5 text-[#787C91] hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Track height resize handle */}
                <div
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    const startY = e.clientY;
                    const startH = track.height;
                    const onMove = (ev: PointerEvent) => {
                      const nextH = Math.max(32, Math.min(120, Math.round(startH + (ev.clientY - startY))));
                      updateTrack(track.id, {height: nextH});
                    };
                    const onUp = () => {
                      window.removeEventListener('pointermove', onMove);
                      window.removeEventListener('pointerup', onUp);
                    };
                    window.addEventListener('pointermove', onMove);
                    window.addEventListener('pointerup', onUp);
                  }}
                  title="Resize track height"
                  className="absolute bottom-0 left-0 right-0 h-1 cursor-ns-resize hover:bg-[#6D5DFB]/60"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Ruler & Tracks Canvas */}
        <div
          ref={scrollAreaRef}
          onScroll={() => syncVerticalScroll('tracks')}
          onPointerDown={(e) => {
            const target = e.target as HTMLElement;
            if (!target.closest('[data-clip-id]') && !target.closest('[data-timeline-ruler]')) {
              selectClips([]);
            }
          }}
          className="flex-1 overflow-x-auto overflow-y-auto relative bg-[#090A0F]"
        >
          <div style={{width: timelineWidthPx}} className="relative min-h-full">
            {/* Time Ruler */}
            <div
              data-timeline-ruler="true"
              onPointerDown={handleRulerPointerDown}
              className="sticky top-0 z-20 h-6 bg-[#13151C] border-b border-gray-800 cursor-ew-resize"
            >
              {ticks.map((t) => (
                <div
                  key={t}
                  style={{left: t * zoomPxPerSec}}
                  className="absolute top-0 bottom-0 border-l border-gray-800 pl-1 flex items-center"
                >
                  <span className="text-[10px] font-mono-tabular text-gray-400">
                    {formatDuration(t)}
                  </span>
                </div>
              ))}

              {markers.map((m) => (
                <div
                  key={m.id}
                  style={{left: m.time * zoomPxPerSec}}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    setCurrentTime(m.time);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    deleteMarker(m.id);
                  }}
                  title={`${m.label} — Right-click to remove`}
                  className="absolute top-0.5 -translate-x-1/2 z-30 cursor-pointer"
                >
                  <div className="w-2 h-2.5 bg-amber-400 rounded-b-sm" />
                </div>
              ))}
            </div>

            {/* Track Rows */}
            <div className="divide-y divide-gray-800/70 relative">
              {sortedTracks.map((track) => {
                const trackClips = clips
                  .filter((c) => c.trackId === track.id)
                  .sort((a, b) => a.startTime - b.startTime);
                const junctions: Array<{left: TimelineClip; right: TimelineClip}> = [];
                if (track.type !== 'audio') {
                  for (let i = 0; i < trackClips.length - 1; i++) {
                    const left = trackClips[i];
                    const right = trackClips[i + 1];
                    const seamGap = Math.abs(left.startTime + left.duration - right.startTime);
                    if (
                      seamGap < 0.08 &&
                      left.duration * zoomPxPerSec >= 22 &&
                      right.duration * zoomPxPerSec >= 22
                    ) {
                      junctions.push({left, right});
                    }
                  }
                }
                return (
                  <div
                    key={track.id}
                    data-track-id={track.id}
                    style={{height: track.height}}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => handleTrackDrop(e, track)}
                    className={`relative ${
                      track.locked ? 'bg-[#0C0E13]/75 opacity-75' : 'bg-[#090A0F]'
                    }`}
                  >
                    {trackClips.map((clip) => {
                      const isSelected = selectedClipIds.includes(clip.id);
                      const leftPx = clip.startTime * zoomPxPerSec;
                      const widthPx = Math.max(18, clip.duration * zoomPxPerSec);
                      const asset = clip.mediaAssetId ? assetsById.get(clip.mediaAssetId) : undefined;
                      const thumb = clip.mediaAssetId ? thumbnails[clip.mediaAssetId] : undefined;

                      let clipStyle = 'bg-[#1D2030] border-gray-700/80 text-gray-200 hover:border-[#8C7FF0]/80';
                      if (clip.kind === 'text') {
                        clipStyle = 'bg-[#33295C] border-[#7C6EE6] text-white hover:border-[#A297F2]';
                      } else if (clip.kind === 'sticker') {
                        clipStyle = 'bg-[#3B2B56] border-[#9E93ED] text-white hover:border-[#C2BAFA]';
                      } else if (clip.kind === 'adjustment') {
                        clipStyle = 'bg-[#133845] border-[#22B8CF] text-cyan-100 hover:border-cyan-300';
                      } else if (clip.kind === 'audio') {
                        clipStyle =
                          track.order % 2 === 1
                            ? 'bg-[#123B2F] border-[#1F7A5C] text-emerald-100 hover:border-emerald-400'
                            : 'bg-[#153154] border-[#2963A8] text-blue-100 hover:border-blue-400';
                      }

                      return (
                        <div
                          key={clip.id}
                          data-clip-id={clip.id}
                          style={{left: leftPx, width: widthPx}}
                          onPointerDown={(e) => startClipDrag(e, clip, 'move')}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            selectClips([clip.id]);
                            setContextMenu({
                              x: Math.min(window.innerWidth - 190, e.clientX),
                              y: Math.min(window.innerHeight - 240, e.clientY),
                              clip,
                            });
                          }}
                          onClick={(e) => e.stopPropagation()}
                          className={`group touch-none absolute top-1 bottom-1 rounded-md border overflow-hidden cursor-grab active:cursor-grabbing transition-all duration-150 hover:brightness-110 hover:shadow-md hover:shadow-black/40 ${clipStyle} ${
                            isSelected ? 'ring-2 ring-[#8C7FF0] border-white z-10 brightness-110' : ''
                          }`}
                        >
                          {(clip.kind === 'video' || clip.kind === 'image') && thumb && (
                            <div className="absolute inset-0 flex opacity-75 pointer-events-none select-none">
                              {(thumb.filmstripDataUrls.length > 0
                                ? thumb.filmstripDataUrls
                                : [thumb.coverDataUrl]
                              ).map((src, i) => (
                                <img
                                  key={i}
                                  src={src}
                                  alt=""
                                  draggable={false}
                                  className="h-full flex-1 object-cover min-w-0 select-none"
                                />
                              ))}
                              <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/60" />
                            </div>
                          )}

                          {clip.kind === 'video' && asset?.waveformPeaks && !clip.audio.muted && !track.muted && (
                            <svg
                              viewBox={`0 0 ${asset.waveformPeaks.length} 20`}
                              preserveAspectRatio="none"
                              className="absolute left-0 right-0 bottom-0 h-[28%] w-full opacity-75 pointer-events-none"
                            >
                              {asset.waveformPeaks.map((peak, idx) => {
                                const h = Math.max(1.5, peak * 18);
                                return (
                                  <rect
                                    key={idx}
                                    x={idx}
                                    y={20 - h}
                                    width={0.68}
                                    height={h}
                                    fill="#A59BFF"
                                  />
                                );
                              })}
                            </svg>
                          )}

                          {clip.kind === 'audio' && asset?.waveformPeaks && (
                            <svg
                              viewBox={`0 0 ${asset.waveformPeaks.length} 40`}
                              preserveAspectRatio="none"
                              className="absolute inset-0 w-full h-full opacity-70 pointer-events-none"
                            >
                              {asset.waveformPeaks.map((peak, idx) => {
                                const h = Math.max(2, peak * 34);
                                return (
                                  <rect
                                    key={idx}
                                    x={idx}
                                    y={20 - h / 2}
                                    width={0.7}
                                    height={h}
                                    fill={track.order % 2 === 1 ? '#34D399' : '#60A5FA'}
                                  />
                                );
                              })}
                            </svg>
                          )}

                          <div className="relative z-10 px-2 py-0.5 bg-black/40 flex items-center justify-between gap-1 text-[10px] font-medium truncate">
                            <span className="truncate drop-shadow">
                              {clip.kind === 'text'
                                ? `T | ${clip.textData?.content || clip.name}`
                                : clip.kind === 'adjustment'
                                ? `ADJ | ${clip.color.filterPreset !== 'none' ? clip.color.filterPreset : clip.name}`
                                : clip.name}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              {clip.audio.muted && (clip.kind === 'video' || clip.kind === 'audio') && (
                                <VolumeX className="w-2.5 h-2.5 text-rose-400" />
                              )}
                              {clip.speed !== 1 && (
                                <span className="text-[9px] font-mono-tabular bg-black/60 px-1 rounded">
                                  {clip.speed}x
                                </span>
                              )}
                            </div>
                          </div>

                          {clip.transition.inType !== 'none' && (
                            <span
                              title={`In: ${clip.transition.inType}`}
                              className="absolute left-1 bottom-0.5 z-10 rounded bg-[#0B0C10]/85 border border-[#6D5DFB] px-1 text-[8px] text-[#A59BFF]"
                            >
                              ⋈
                            </span>
                          )}
                          {clip.transition.outType !== 'none' && (
                            <span
                              title={`Out: ${clip.transition.outType}`}
                              className="absolute right-1 bottom-0.5 z-10 rounded bg-[#0B0C10]/85 border border-[#6D5DFB] px-1 text-[8px] text-[#A59BFF]"
                            >
                              ⋈
                            </span>
                          )}

                          {(() => {
                            if (!clip.keyframes || clip.keyframes.length === 0) return null;
                            const groups = new Map<number, {time: number; items: ClipKeyframe[]}>();
                            for (const kf of clip.keyframes) {
                              const bucket = Math.round(kf.time * 20);
                              const existing = groups.get(bucket);
                              if (existing) {
                                existing.items.push(kf);
                              } else {
                                groups.set(bucket, {time: kf.time, items: [kf]});
                              }
                            }
                            return Array.from(groups.values()).map((grp) => (
                              <button
                                key={grp.items.map((i) => i.id).join('-')}
                                type="button"
                                style={{left: grp.time * zoomPxPerSec}}
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  selectClips([clip.id]);
                                  setCurrentTime(clip.startTime + grp.time);
                                }}
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  for (const item of grp.items) {
                                    deleteClipKeyframe(clip.id, item.id);
                                  }
                                }}
                                title={`${grp.items.map((i) => i.property).join(', ')} (${grp.time.toFixed(
                                  2
                                )}s) — Click to jump, Right-click to remove`}
                                className="absolute bottom-1 -translate-x-1/2 z-20 w-2.5 h-2.5 rotate-45 bg-[#A59BFF] border border-white shadow hover:scale-125 hover:bg-amber-300 transition-transform cursor-pointer"
                              />
                            ));
                          })()}

                          <div
                            onPointerDown={(e) => startClipDrag(e, clip, 'trim-left')}
                            title="Trim start"
                            className={`touch-none absolute left-0 top-0 bottom-0 w-2.5 cursor-ew-resize z-20 flex items-center justify-center transition-opacity ${
                              isSelected
                                ? 'bg-[#8C7FF0] opacity-100'
                                : 'bg-[#8C7FF0]/80 opacity-0 group-hover:opacity-100'
                            }`}
                          >
                            <div className="w-0.5 h-3 rounded-full bg-white/90" />
                          </div>
                          <div
                            onPointerDown={(e) => startClipDrag(e, clip, 'trim-right')}
                            title="Trim end"
                            className={`touch-none absolute right-0 top-0 bottom-0 w-2.5 cursor-ew-resize z-20 flex items-center justify-center transition-opacity ${
                              isSelected
                                ? 'bg-[#8C7FF0] opacity-100'
                                : 'bg-[#8C7FF0]/80 opacity-0 group-hover:opacity-100'
                            }`}
                          >
                            <div className="w-0.5 h-3 rounded-full bg-white/90" />
                          </div>
                        </div>
                      );
                    })}

                    {junctions.map(({left, right}) => {
                      const hasTransition =
                        left.transition.outType !== 'none' || right.transition.inType !== 'none';
                      const activeLabel =
                        left.transition.outType !== 'none'
                          ? left.transition.outType
                          : right.transition.inType;
                      return (
                        <button
                          key={`junc-${left.id}-${right.id}`}
                          type="button"
                          style={{left: right.startTime * zoomPxPerSec}}
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            const rect = e.currentTarget.getBoundingClientRect();
                            const currentDur =
                              left.transition.outType !== 'none'
                                ? Number((left.transition.outDuration * 2).toFixed(2))
                                : right.transition.inType !== 'none'
                                ? Number((right.transition.inDuration * 2).toFixed(2))
                                : 0.6;
                            setJunctionDuration(Math.max(0.2, Math.min(2, currentDur)));
                            setJunctionPopover({
                              x: Math.max(12, Math.min(window.innerWidth - 260, rect.left - 120)),
                              y: Math.max(12, rect.top - 290),
                              leftClip: left,
                              rightClip: right,
                            });
                          }}
                          title={
                            hasTransition
                              ? `Transition: ${activeLabel} — Click to edit`
                              : 'Add transition between clips'
                          }
                          className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 z-25 w-5 h-5 rounded-md border flex items-center justify-center text-[10px] font-bold transition-all cursor-pointer ${
                            hasTransition
                              ? 'bg-[#7C6EE6] border-white text-white shadow-md shadow-[#7C6EE6]/40'
                              : 'bg-[#1B1E29]/95 border-gray-700 text-gray-300 hover:border-[#8C7FF0] hover:text-white'
                          }`}
                        >
                          ⋈
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            {snapGuideTime !== null && (
              <div
                style={{left: snapGuideTime * zoomPxPerSec}}
                className="pointer-events-none absolute top-0 bottom-0 w-px bg-amber-400 z-30"
              />
            )}

            <div
              style={{left: currentTime * zoomPxPerSec}}
              className="pointer-events-none absolute top-0 bottom-0 w-[2px] -ml-[1px] bg-[#E5E7EB] shadow-[0_0_8px_rgba(255,255,255,0.28)] z-30"
            >
              <div className="w-3 h-3.5 -ml-[5px] bg-[#E5E7EB] border border-[#7C6EE6] rounded-t-sm rounded-b-md shadow-md flex items-center justify-center">
                <div className="w-0.5 h-1.5 rounded-full bg-[#7C6EE6]" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right-Click Clip Context Menu */}
      {contextMenu && (
        <div
          style={{left: contextMenu.x, top: contextMenu.y}}
          onPointerDown={(e) => e.stopPropagation()}
          className="fixed z-50 w-48 rounded-md border border-gray-700/80 bg-[#222634] py-1.5 shadow-2xl text-xs text-gray-200"
        >
          <button
            type="button"
            onClick={() => {
              splitClipAtPlayhead();
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#2C3142] flex items-center justify-between cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Scissors className="w-3.5 h-3.5 text-[#A297F2]" />
              Split at Playhead
            </span>
            <span className="text-[10px] text-gray-400 font-mono-tabular">S</span>
          </button>
          <button
            type="button"
            onClick={() => {
              copySelectedClips();
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#2C3142] flex items-center justify-between cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Copy className="w-3.5 h-3.5 text-gray-400" />
              Copy
            </span>
            <span className="text-[10px] text-gray-400 font-mono-tabular">Ctrl+C</span>
          </button>
          <button
            type="button"
            onClick={() => {
              duplicateSelectedClips();
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#2C3142] flex items-center justify-between cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <CopyPlus className="w-3.5 h-3.5 text-gray-400" />
              Duplicate
            </span>
            <span className="text-[10px] text-gray-400 font-mono-tabular">Ctrl+D</span>
          </button>
          {(contextMenu.clip.kind === 'video' || contextMenu.clip.kind === 'audio') && (
            <button
              type="button"
              onClick={() => {
                updateClip(
                  contextMenu.clip.id,
                  (c) => ({...c, audio: {...c.audio, muted: !c.audio.muted}}),
                  true,
                  'Toggle clip mute'
                );
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[#2C3142] flex items-center gap-2 cursor-pointer"
            >
              {contextMenu.clip.audio.muted ? (
                <>
                  <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Unmute Audio</span>
                </>
              ) : (
                <>
                  <VolumeX className="w-3.5 h-3.5 text-amber-400" />
                  <span>Mute Audio</span>
                </>
              )}
            </button>
          )}
          {contextMenu.clip.kind === 'video' && (
            <>
              <button
                type="button"
                onClick={() => {
                  detachAudioFromClip(contextMenu.clip.id);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#2C3142] flex items-center gap-2 cursor-pointer"
              >
                <Unlink className="w-3.5 h-3.5 text-emerald-400" />
                <span>Detach Audio</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  freezeFrameSelectedClip();
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#2C3142] flex items-center gap-2 cursor-pointer"
              >
                <Snowflake className="w-3.5 h-3.5 text-[#8C7FF0]" />
                <span>Freeze Frame</span>
              </button>
            </>
          )}
          <div className="my-1 border-t border-gray-700/70" />
          <button
            type="button"
            onClick={() => {
              deleteSelectedClips(true);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#2C3142] flex items-center justify-between cursor-pointer"
          >
            <span>Ripple Delete</span>
            <span className="text-[10px] text-gray-400 font-mono-tabular">Shift+Del</span>
          </button>
          <button
            type="button"
            onClick={() => {
              deleteSelectedClips(false);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left text-rose-400 hover:bg-rose-500/10 flex items-center justify-between cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </span>
            <span className="text-[10px] text-gray-400 font-mono-tabular">Del</span>
          </button>
        </div>
      )}

      {/* Clip-to-Clip Junction Transition Picker */}
      {junctionPopover && (
        <div
          style={{left: junctionPopover.x, top: junctionPopover.y}}
          onPointerDown={(e) => e.stopPropagation()}
          className="fixed z-50 w-64 rounded-md border border-gray-700/80 bg-[#222634] p-3.5 shadow-2xl space-y-2.5 text-xs text-gray-200"
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold text-gray-200">Junction Transition</span>
            <button
              type="button"
              onClick={() => {
                applyJunctionTransition(
                  junctionPopover.leftClip.id,
                  junctionPopover.rightClip.id,
                  'none',
                  0.6
                );
                setJunctionPopover(null);
              }}
              className="text-xs text-rose-400 hover:text-rose-300 cursor-pointer"
            >
              Clear
            </button>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs text-gray-400">
              <span>Duration</span>
              <span className="font-mono-tabular text-gray-200">{junctionDuration.toFixed(1)}s</span>
            </div>
            <input
              type="range"
              min={0.2}
              max={2}
              step={0.1}
              value={junctionDuration}
              onChange={(e) => setJunctionDuration(Number(e.target.value))}
              className="tc-slider w-full"
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5 max-h-44 overflow-y-auto pr-0.5">
            {TRANSITION_LIBRARY.map((tr) => {
              const isCurrent =
                junctionPopover.leftClip.transition.outType === tr.id ||
                junctionPopover.rightClip.transition.inType === tr.id;
              return (
                <button
                  key={tr.id}
                  type="button"
                  onClick={() => {
                    applyJunctionTransition(
                      junctionPopover.leftClip.id,
                      junctionPopover.rightClip.id,
                      tr.id as TransitionType,
                      junctionDuration
                    );
                    setJunctionPopover(null);
                  }}
                  className={`rounded-md border px-2 py-1.5 text-left text-xs truncate transition-colors cursor-pointer ${
                    isCurrent
                      ? 'border-[#7C6EE6] bg-[#7C6EE6]/25 text-white font-medium'
                      : 'border-gray-800 bg-[#1B1E29] text-gray-300 hover:border-[#7C6EE6]/60 hover:text-white'
                  }`}
                >
                  {tr.name}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
