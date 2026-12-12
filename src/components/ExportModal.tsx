import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, Film, X } from 'lucide-react';
import type {
  MediaAsset,
  ProjectDocument,
  ProjectExportSettings,
  ResolutionPreset,
} from '../types/editor';
import {
  exportProjectToVideo,
  type ExportFormatOption,
  type ExportQualityOption,
} from '../services/exporter';
import type { MediaElementCache } from '../utils/compositor';
import { formatTimecode, getExportDimensions } from '../utils/timecode';
import { getTimelineDuration } from '../utils/timeline';

interface ExportModalProps {
  isOpen: boolean;
  project: ProjectDocument;
  mediaMap: Map<string, MediaAsset>;
  elementCache: MediaElementCache;
  blobUrlMap: Map<string, string>;
  onSaveExportSettings?: (settings: ProjectExportSettings) => void;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  project,
  mediaMap,
  elementCache,
  blobUrlMap,
  onSaveExportSettings,
  onClose,
}) => {
  const initialRes: ResolutionPreset =
    project.exportSettings?.resolution ?? project.canvasResolution ?? '1080p';
  const initialFps: 24 | 30 | 60 =
    project.exportSettings?.fps ??
    (project.fps === 24 || project.fps === 60 ? project.fps : 30);

  const [resolution, setResolution] = useState<ResolutionPreset>(initialRes);
  const [fps, setFps] = useState<24 | 30 | 60>(initialFps);
  const [format, setFormat] = useState<ExportFormatOption>(
    project.exportSettings?.format ?? 'webm-vp8'
  );
  const [quality, setQuality] = useState<ExportQualityOption>(
    project.exportSettings?.quality ?? 'high'
  );
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('Ready to render in browser');
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [downloadExt, setDownloadExt] = useState<string>('webm');
  const [errorText, setErrorText] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setResolution(project.exportSettings?.resolution ?? project.canvasResolution ?? '1080p');
    setFps(
      project.exportSettings?.fps ??
        (project.fps === 24 || project.fps === 60 ? project.fps : 30)
    );
    setFormat(project.exportSettings?.format ?? 'webm-vp8');
    setQuality(project.exportSettings?.quality ?? 'high');
  }, [isOpen, project.canvasResolution, project.exportSettings, project.fps]);

  useEffect(() => {
    return () => {
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
      abortRef.current?.abort();
    };
  }, [downloadUrl]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (rendering) {
          abortRef.current?.abort();
          setRendering(false);
        }
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, rendering, onClose]);

  if (!isOpen) return null;

  const totalDur = getTimelineDuration(project.clips);
  const { width: outW, height: outH } = getExportDimensions(project.aspectRatio, resolution);

  const updateSettings = (patch: Partial<ProjectExportSettings>) => {
    const next: ProjectExportSettings = {
      resolution,
      fps,
      format,
      quality,
      ...patch,
    };
    if (patch.resolution !== undefined) setResolution(patch.resolution);
    if (patch.fps !== undefined) setFps(patch.fps);
    if (patch.format !== undefined) setFormat(patch.format);
    if (patch.quality !== undefined) setQuality(patch.quality);
    onSaveExportSettings?.(next);
  };

  const startRender = async () => {
    if (project.clips.length === 0) {
      setErrorText('Add at least one clip or text overlay before exporting.');
      return;
    }

    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
      setDownloadUrl(null);
    }

    setErrorText(null);
    setRendering(true);
    setProgress(0);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const { blob, ext } = await exportProjectToVideo({
        project,
        mediaMap,
        elementCache,
        blobUrlMap,
        resolution,
        fpsOverride: fps,
        format,
        quality,
        onProgress: (pct, msg) => {
          setProgress(pct);
          setStatusText(msg);
        },
        signal: controller.signal,
      });

      const url = URL.createObjectURL(blob);
      setDownloadExt(ext);
      setDownloadUrl(url);
    } catch (err) {
      if ((err as Error).message !== 'Export cancelled') {
        setErrorText(err instanceof Error ? err.message : 'Export failed');
      }
    } finally {
      setRendering(false);
    }
  };

  const handleClose = () => {
    if (rendering) {
      abortRef.current?.abort();
      setRendering(false);
    }
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      onClick={handleClose}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[90dvh] flex flex-col rounded-lg bg-zinc-900 border border-zinc-800 shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Film className="w-4 h-4 text-blue-400" />
            <h2 id="export-modal-title" className="text-sm font-semibold text-zinc-200">
              Export Video
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close export dialog"
            className="w-8 h-8 flex items-center justify-center rounded-md text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto tc-scroll">
          <div className="flex items-center justify-between text-xs text-zinc-200 bg-zinc-950 px-3 py-2.5 rounded-md border border-zinc-800">
            <span className="truncate font-medium">{project.name}</span>
            <span data-testid="export-resolution-summary" className="font-mono-num tabular-nums text-zinc-400 shrink-0">
              {outW}×{outH} · {fps}fps · {formatTimecode(totalDur)}
            </span>
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-zinc-400 block">Resolution</span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: '720p', label: '720p HD' },
                  { id: '1080p', label: '1080p Full' },
                  { id: '4k', label: '4K UHD' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={rendering}
                  onClick={() => updateSettings({ resolution: opt.id })}
                  className={`h-8 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                    resolution === opt.id
                      ? 'bg-blue-500/15 border-blue-500/60 text-blue-400'
                      : 'bg-zinc-800 border-zinc-700 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-zinc-400 block">Frame Rate</span>
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-md bg-zinc-950 border border-zinc-800">
                {([24, 30, 60] as const).map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    disabled={rendering}
                    onClick={() => updateSettings({ fps: rate })}
                    className={`h-7 rounded text-[11px] font-mono-num tabular-nums transition-colors cursor-pointer ${
                      fps === rate
                        ? 'bg-zinc-800 text-blue-400 font-semibold'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {rate}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-zinc-400 block">Quality</span>
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-md bg-zinc-950 border border-zinc-800">
                {(
                  [
                    { id: 'standard', label: 'Std' },
                    { id: 'high', label: 'High' },
                    { id: 'ultra', label: 'Max' },
                  ] as const
                ).map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    disabled={rendering}
                    onClick={() => updateSettings({ quality: q.id })}
                    className={`h-7 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                      quality === q.id
                        ? 'bg-zinc-800 text-blue-400 font-semibold'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-zinc-400 block">Container / Codec</span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'webm-vp8', label: 'WebM VP8' },
                  { id: 'webm-vp9', label: 'WebM VP9' },
                  { id: 'mp4-auto', label: 'MP4 / Auto' },
                ] as const
              ).map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  disabled={rendering}
                  onClick={() => updateSettings({ format: fmt.id })}
                  className={`h-8 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                    format === fmt.id
                      ? 'bg-blue-500/15 border-blue-500/60 text-blue-400'
                      : 'bg-zinc-800 border-zinc-700 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {fmt.label}
                </button>
              ))}
            </div>
          </div>

          {(rendering || progress > 0) && (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-200">{statusText}</span>
                <span className="font-mono-num tabular-nums text-blue-400 font-semibold">
                  {progress}%
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-zinc-950 border border-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-blue-500 transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {errorText && (
            <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-md p-2.5">
              {errorText}
            </p>
          )}

          {downloadUrl ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs text-blue-400 font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Rendered in browser and ready to download</span>
              </div>
              <video
                src={downloadUrl}
                controls
                className="w-full max-h-44 rounded-md bg-black border border-zinc-800"
              />
              <a
                href={downloadUrl}
                download={`${project.name.replace(/[^a-z0-9-_]+/gi, '_')}.${downloadExt}`}
                className="w-full h-10 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Download Video (.{downloadExt})</span>
              </a>
            </div>
          ) : (
            <button
              type="button"
              disabled={rendering}
              onClick={startRender}
              className="w-full h-10 rounded-md bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>{rendering ? 'Rendering in Browser...' : 'Export Video'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
