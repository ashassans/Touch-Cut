import {AlertTriangle, CheckCircle2, Download, Film, Loader2, X} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  computeExportDimensions,
  exportTimelineVideo,
  probeExportCapabilities,
  type CodecCapabilityReport,
  type ExportResult,
} from '../../engine/exportEngine';
import {useEditorStore} from '../../store/editorStore';
import type {
  ExportFormat,
  ExportProgress,
  ExportQualityPreset,
  ExportResolution,
  ExportSettings,
  FrameRateOption,
} from '../../types/editor';
import {FPS_OPTIONS} from '../../utils/presets';
import {formatBytes, formatDuration} from '../../utils/timecode';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({open, onClose}) => {
  const project = useEditorStore((s) => s.project);
  const tracks = useEditorStore((s) => s.tracks);
  const clips = useEditorStore((s) => s.clips);
  const mediaAssets = useEditorStore((s) => s.mediaAssets);
  const setIsPlaying = useEditorStore((s) => s.setIsPlaying);

  const [resolution, setResolution] = useState<ExportResolution>('1080p');
  const [fps, setFps] = useState<FrameRateOption>(project?.fps ?? 30);
  const [format, setFormat] = useState<ExportFormat>('mp4');
  const [qualityPreset, setQualityPreset] = useState<ExportQualityPreset>('high');
  const [videoBitrateMbps, setVideoBitrateMbps] = useState(12);
  const [audioBitrateKbps, setAudioBitrateKbps] = useState(192);
  const [filename, setFilename] = useState(project?.name || 'TOUCH_CUT_Export');

  const [caps, setCaps] = useState<CodecCapabilityReport | null>(null);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const timelineDuration = useMemo(
    () => clips.reduce((acc, c) => Math.max(acc, c.startTime + c.duration), 0),
    [clips]
  );

  useEffect(() => {
    if (!open || !project) return;
    setIsPlaying(false);
    setFps(project.fps);
    setFilename(project.name.replace(/[^a-z0-9_-]+/gi, '_') || 'TOUCH_CUT_Export');
    setResult(null);
    setProgress(null);
    setErrorMsg(null);
    void probeExportCapabilities(project.width, project.height, project.fps).then((rep) => {
      setCaps(rep);
      if (!rep.webCodecsVideoMp4 && rep.webCodecsVideoWebm) {
        setFormat('webm');
      }
    });
  }, [open, project?.id]);

  if (!open || !project) return null;

  const targetDims = computeExportDimensions(project, resolution);
  const assetsById = new Map(mediaAssets.map((a) => [a.id, a]));

  const applyQualityPreset = (preset: ExportQualityPreset) => {
    setQualityPreset(preset);
    if (preset === 'standard') {
      setVideoBitrateMbps(6);
      setAudioBitrateKbps(128);
    } else if (preset === 'high') {
      setVideoBitrateMbps(12);
      setAudioBitrateKbps(192);
    } else {
      setVideoBitrateMbps(24);
      setAudioBitrateKbps(256);
    }
  };

  const handleStartExport = async () => {
    if (clips.length === 0 || timelineDuration <= 0.05) {
      setErrorMsg('Your timeline is empty. Add at least one clip before exporting.');
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setExporting(true);
    setResult(null);
    setErrorMsg(null);

    const settings: ExportSettings = {
      resolution,
      fps,
      format,
      qualityPreset,
      videoBitrateMbps,
      audioBitrateKbps,
      filename,
    };

    try {
      const res = await exportTimelineVideo({
        project,
        tracks,
        clips,
        assetsById,
        settings,
        timelineDuration,
        signal: controller.signal,
        onProgress: (p) => setProgress(p),
      });
      setResult(res);
    } catch (err) {
      if (controller.signal.aborted) {
        setErrorMsg('Export was cancelled.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Export failed.');
      }
    } finally {
      setExporting(false);
      abortRef.current = null;
    }
  };

  const handleDownload = () => {
    if (!result) return;
    const url = URL.createObjectURL(result.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename}.${result.extension}`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  const estimatedSizeBytes = Math.round(
    ((videoBitrateMbps * 1_000_000 + audioBitrateKbps * 1000) / 8) * Math.max(1, timelineDuration)
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-lg rounded-xl border border-[#2B2E3E] bg-[#12131A] shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#222432] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Film className="w-5 h-5 text-[#7E6FFF]" />
            <div>
              <h2 className="font-display text-base font-bold text-[#F3F4F8]">Export</h2>
              <p className="text-[11px] text-[#84889E] font-mono-tabular">
                {targetDims.width}×{targetDims.height} · {formatDuration(timelineDuration)}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={exporting}
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#989CB0] hover:bg-[#1F212D] hover:text-white disabled:opacity-40 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
          {!exporting && !result && (
            <>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#989CB0]">Title</label>
                <input
                  type="text"
                  value={filename}
                  onChange={(e) => setFilename(e.target.value)}
                  className="w-full rounded-lg border border-[#282B3B] bg-[#0B0C10] px-3 py-2 text-xs text-[#F3F4F8] focus:border-[#6D5DFB] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#989CB0]">Format</label>
                  <select
                    value={format}
                    onChange={(e) => setFormat(e.target.value as ExportFormat)}
                    className="w-full rounded-lg border border-[#282B3B] bg-[#181922] px-3 py-2 text-xs text-[#F3F4F8]"
                  >
                    <option value="mp4">MP4 Video</option>
                    <option value="webm">WebM Video</option>
                    <option value="gif">Animated GIF</option>
                    <option value="wav">WAV Audio Only</option>
                  </select>
                </div>

                {format !== 'wav' && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#989CB0]">
                      {format === 'gif' ? 'GIF Size' : 'Resolution'}
                    </label>
                    <select
                      value={resolution}
                      onChange={(e) => setResolution(e.target.value as ExportResolution)}
                      className="w-full rounded-lg border border-[#282B3B] bg-[#181922] px-3 py-2 text-xs text-[#F3F4F8]"
                    >
                      <option value="720p">{format === 'gif' ? 'Small (360p)' : '720p'}</option>
                      <option value="1080p">{format === 'gif' ? 'Medium (480p)' : '1080p'}</option>
                      <option value="1440p">{format === 'gif' ? 'Large (600p)' : '1440p'}</option>
                      {format !== 'gif' && (
                        <option value="4k" disabled={caps ? !caps.support4k : false}>
                          4K {caps && !caps.support4k ? '(Unsupported)' : ''}
                        </option>
                      )}
                    </select>
                  </div>
                )}
              </div>

              {format !== 'wav' && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#989CB0]">
                      {format === 'gif' ? 'GIF Frame Rate (capped 15 FPS)' : 'Frame Rate'}
                    </label>
                    <select
                      value={fps}
                      onChange={(e) => setFps(Number(e.target.value) as FrameRateOption)}
                      className="w-full rounded-lg border border-[#282B3B] bg-[#181922] px-3 py-2 text-xs font-mono-tabular text-[#F3F4F8]"
                    >
                      {FPS_OPTIONS.map((f) => (
                        <option key={f} value={f}>
                          {format === 'gif' ? `${Math.min(15, Math.max(8, f))} FPS` : `${f} FPS`}
                        </option>
                      ))}
                    </select>
                  </div>

                  {format !== 'gif' && (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-[#989CB0]">Bitrate Quality</label>
                      <select
                        value={qualityPreset}
                        onChange={(e) => applyQualityPreset(e.target.value as ExportQualityPreset)}
                        className="w-full rounded-lg border border-[#282B3B] bg-[#181922] px-3 py-2 text-xs text-[#F3F4F8]"
                      >
                        <option value="standard">Standard</option>
                        <option value="high">Recommended</option>
                        <option value="master">High</option>
                      </select>
                    </div>
                  )}
                </div>
              )}

              {(format === 'mp4' || format === 'webm') && (
                <>
                  <div className="grid grid-cols-2 gap-4 pt-1">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-[#989CB0]">Video Bitrate</span>
                        <span className="font-mono-tabular text-[#F3F4F8]">{videoBitrateMbps} Mbps</span>
                      </div>
                      <input
                        type="range"
                        min={2}
                        max={40}
                        step={1}
                        value={videoBitrateMbps}
                        onChange={(e) => setVideoBitrateMbps(Number(e.target.value))}
                        className="tc-slider w-full"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-[#989CB0]">Audio Bitrate</span>
                        <span className="font-mono-tabular text-[#F3F4F8]">{audioBitrateKbps} kbps</span>
                      </div>
                      <input
                        type="range"
                        min={96}
                        max={320}
                        step={32}
                        value={audioBitrateKbps}
                        onChange={(e) => setAudioBitrateKbps(Number(e.target.value))}
                        className="tc-slider w-full"
                      />
                    </div>
                  </div>

                  <div className="text-xs text-[#84889E] font-mono-tabular">
                    Estimated size: ~{formatBytes(estimatedSizeBytes)}
                  </div>
                </>
              )}
            </>
          )}

          {exporting && progress && (
            <div className="rounded-xl border border-[#282B3B] bg-[#181922] p-5 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#F3F4F8] flex items-center gap-2">
                  <Loader2 className="w-4 h-4 text-[#7E6FFF] animate-spin" />
                  Exporting video...
                </span>
                <span className="font-mono-tabular text-[#9B8FFF] font-semibold">{progress.percent}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-[#0B0C10] overflow-hidden">
                <div
                  className="h-full bg-[#6D5DFB] transition-all duration-150"
                  style={{width: `${progress.percent}%`}}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#84889E] font-mono-tabular">
                <span>
                  Frame {progress.currentFrame} / {progress.totalFrames}
                </span>
                <span>{(progress.elapsedMs / 1000).toFixed(1)}s</span>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 flex items-start gap-2.5 text-xs text-rose-200">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {result && (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-5 space-y-3">
              <div className="flex items-center gap-2.5 text-sm font-semibold text-emerald-300">
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                Export complete
              </div>
              <p className="text-xs text-[#C7CCD9] font-mono-tabular">
                {filename}.{result.extension} · {formatBytes(result.blob.size)}
              </p>
              <button
                type="button"
                onClick={handleDownload}
                className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#6D5DFB] py-2.5 text-xs font-semibold text-white hover:bg-[#7E6FFF] cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Download {result.extension.toUpperCase()}
              </button>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-[#222432] flex items-center justify-end gap-3">
          {exporting ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="rounded-lg border border-rose-500/50 bg-rose-500/15 px-4 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/25 cursor-pointer"
            >
              Cancel
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[#2B2E3E] bg-[#181922] px-4 py-2 text-xs font-medium text-[#F3F4F8] hover:bg-[#212330] cursor-pointer"
              >
                Close
              </button>
              {!result && (
                <button
                  type="button"
                  onClick={() => void handleStartExport()}
                  className="rounded-lg bg-[#6D5DFB] px-5 py-2 text-xs font-semibold text-white hover:bg-[#7E6FFF] cursor-pointer"
                >
                  Export
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
