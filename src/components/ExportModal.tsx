import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, Film, Sparkles, X } from 'lucide-react';
import type {
  AspectRatio,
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
import type { UiLocale } from '../utils/uiLocale';

interface ExportModalProps {
  isOpen: boolean;
  project: ProjectDocument;
  mediaMap: Map<string, MediaAsset>;
  elementCache: MediaElementCache;
  blobUrlMap: Map<string, string>;
  uiLocale?: UiLocale;
  onChangeAspectRatio?: (ratio: AspectRatio) => void;
  onSaveExportSettings?: (settings: ProjectExportSettings) => void;
  onClose: () => void;
}

const EXPORT_PRESETS: Array<{
  id: string;
  label: string;
  sub: string;
  aspectRatio?: AspectRatio;
  settings: ProjectExportSettings;
}> = [
  {
    id: 'reels-shorts',
    label: 'Reels / Shorts',
    sub: '9:16 · 1080p',
    aspectRatio: '9:16',
    settings: { resolution: '1080p', fps: 30, format: 'mp4-auto', quality: 'high' },
  },
  {
    id: 'youtube-doc',
    label: 'YouTube / Doc',
    sub: '16:9 · 1080p',
    aspectRatio: '16:9',
    settings: { resolution: '1080p', fps: 30, format: 'mp4-auto', quality: 'high' },
  },
  {
    id: '4k-master',
    label: '4K Master',
    sub: '60fps · Ultra',
    settings: { resolution: '4k', fps: 60, format: 'webm-vp9', quality: 'ultra' },
  },
  {
    id: 'fast-draft',
    label: 'Fast Draft',
    sub: '720p · 24fps',
    settings: { resolution: '720p', fps: 24, format: 'webm-vp8', quality: 'standard' },
  },
];

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  project,
  mediaMap,
  elementCache,
  blobUrlMap,
  uiLocale = 'en',
  onChangeAspectRatio,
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
        className="w-full max-w-[480px] max-h-[90dvh] flex flex-col rounded-lg bg-[#17191D] border border-[#2E3138] shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[#2E3138] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Film className="w-4 h-4 text-[#00E5D1]" />
            <h2 id="export-modal-title" className="text-sm font-semibold text-white">
              Export Video
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close export dialog"
            className="w-8 h-8 flex items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-[#22252B] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto tc-scroll">
          <div className="flex items-center justify-between text-xs text-zinc-200 bg-[#0F1114] px-3 py-2.5 rounded-lg border border-[#2E3138]">
            <span className="truncate font-medium">{project.name}</span>
            <span data-testid="export-resolution-summary" className="font-mono-num tabular-nums text-zinc-400 shrink-0">
              {outW}×{outH} · {fps}fps · {formatTimecode(totalDur)}
            </span>
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-zinc-400 flex items-center gap-1.5">
              <Sparkles className="w-3 h-3 text-[#00E5D1]" />
              <span>{uiLocale === 'bn' ? 'দ্রুত প্রিসেট' : 'Quick Presets'}</span>
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {EXPORT_PRESETS.map((preset) => {
                const isSelected =
                  resolution === preset.settings.resolution &&
                  fps === preset.settings.fps &&
                  quality === preset.settings.quality &&
                  format === preset.settings.format &&
                  (!preset.aspectRatio || project.aspectRatio === preset.aspectRatio);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`export-preset-${preset.id}`}
                    disabled={rendering}
                    onClick={() => {
                      if (preset.aspectRatio && preset.aspectRatio !== project.aspectRatio) {
                        onChangeAspectRatio?.(preset.aspectRatio);
                      }
                      updateSettings(preset.settings);
                    }}
                    className={`p-2 rounded-lg text-left border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#00E5D1]/15 border-[#00E5D1] text-[#00E5D1]'
                        : 'bg-[#22252B] border-[#2E3138] text-zinc-300 hover:text-white hover:border-zinc-600'
                    }`}
                  >
                    <p className="text-[11px] font-semibold truncate">{preset.label}</p>
                    <p className="text-[10px] text-zinc-400 truncate font-mono-num">{preset.sub}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-zinc-400 block">Resolution</span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: '720p', label: '720p HD' },
                  { id: '1080p', label: '1080p Full HD' },
                  { id: '4k', label: '4K UHD' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={rendering}
                  onClick={() => updateSettings({ resolution: opt.id })}
                  className={`h-8 px-2 rounded-lg text-xs font-medium whitespace-nowrap border transition-colors cursor-pointer ${
                    resolution === opt.id
                      ? 'bg-[#00E5D1]/15 border-[#00E5D1] text-[#00E5D1]'
                      : 'bg-[#22252B] border-[#2E3138] text-zinc-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_1.45fr] gap-3">
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-zinc-400 block">Frame Rate</span>
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#0F1114] border border-[#2E3138]">
                {([24, 30, 60] as const).map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    disabled={rendering}
                    onClick={() => updateSettings({ fps: rate })}
                    className={`h-7 rounded-md text-[11px] font-mono-num tabular-nums transition-colors cursor-pointer ${
                      fps === rate
                        ? 'bg-[#22252B] text-[#00E5D1] font-semibold'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {rate}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-zinc-400 block">Quality</span>
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#0F1114] border border-[#2E3138]">
                {(
                  [
                    { id: 'standard', label: 'Standard' },
                    { id: 'high', label: 'High' },
                    { id: 'ultra', label: 'Ultra' },
                  ] as const
                ).map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    disabled={rendering}
                    onClick={() => updateSettings({ quality: q.id })}
                    className={`h-7 px-2 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      quality === q.id
                        ? 'bg-[#22252B] text-[#00E5D1] font-semibold'
                        : 'text-zinc-400 hover:text-white'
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
                  className={`h-8 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                    format === fmt.id
                      ? 'bg-[#00E5D1]/15 border-[#00E5D1] text-[#00E5D1]'
                      : 'bg-[#22252B] border-[#2E3138] text-zinc-400 hover:text-white'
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
                <span className="font-mono-num tabular-nums text-[#00E5D1] font-semibold">
                  {progress}%
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-[#0F1114] border border-[#2E3138] overflow-hidden">
                <div
                  className="h-full bg-[#00E5D1] transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {errorText && (
            <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg p-2.5">
              {errorText}
            </p>
          )}

          {downloadUrl ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs text-[#00E5D1] font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Rendered in browser and ready to download</span>
              </div>
              <video
                src={downloadUrl}
                controls
                className="w-full max-h-44 rounded-lg bg-black border border-[#2E3138]"
              />
              <a
                href={downloadUrl}
                download={`${project.name.replace(/[^a-z0-9-_]+/gi, '_')}.${downloadExt}`}
                className="w-full h-10 rounded-lg bg-[#00E5D1] hover:bg-[#00CBB9] text-[#090B0E] font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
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
              className="w-full h-10 rounded-lg bg-[#00E5D1] hover:bg-[#00CBB9] disabled:opacity-50 text-[#090B0E] font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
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
