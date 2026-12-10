import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, Film, X } from 'lucide-react';
import type { MediaAsset, ProjectDocument } from '../types/editor';
import {
  exportProjectToVideo,
  type ExportFormatOption,
  type ExportQualityOption,
} from '../services/exporter';
import type { MediaElementCache } from '../utils/compositor';
import { formatTimecode, getCanvasDimensions } from '../utils/timecode';
import { getTimelineDuration } from '../utils/timeline';

interface ExportModalProps {
  isOpen: boolean;
  project: ProjectDocument;
  mediaMap: Map<string, MediaAsset>;
  elementCache: MediaElementCache;
  blobUrlMap: Map<string, string>;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  project,
  mediaMap,
  elementCache,
  blobUrlMap,
  onClose,
}) => {
  const defaultScale =
    project.canvasResolution === '720p'
      ? 0.6667
      : project.canvasResolution === '4k'
        ? 2
        : 1;
  const [resolutionScale, setResolutionScale] = useState<number>(defaultScale);
  const [fps, setFps] = useState<24 | 30 | 60>(
    project.fps === 24 || project.fps === 60 ? project.fps : 30
  );
  const [format, setFormat] = useState<ExportFormatOption>('webm-vp8');
  const [quality, setQuality] = useState<ExportQualityOption>('high');
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('Ready to render in browser');
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [downloadExt, setDownloadExt] = useState<string>('webm');
  const [errorText, setErrorText] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setResolutionScale(
      project.canvasResolution === '720p'
        ? 0.6667
        : project.canvasResolution === '4k'
          ? 2
          : 1
    );
    setFps(project.fps === 24 || project.fps === 60 ? project.fps : 30);
  }, [isOpen, project.canvasResolution, project.fps]);

  useEffect(() => {
    return () => {
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
      abortRef.current?.abort();
    };
  }, [downloadUrl]);

  if (!isOpen) return null;

  const totalDur = getTimelineDuration(project.clips);
  const baseDims = getCanvasDimensions(project.aspectRatio);
  const outW = Math.max(2, Math.round((baseDims.width * resolutionScale) / 2) * 2);
  const outH = Math.max(2, Math.round((baseDims.height * resolutionScale) / 2) * 2);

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
        resolutionScale,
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
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-lg bg-[#18181B] border border-[#2C2C31] shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#2C2C31] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Film className="w-4 h-4 text-[#19D3E0]" />
            <h2 id="export-modal-title" className="text-[13px] font-semibold text-[#F2F2F3]">
              Export Video
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close export dialog"
            className="w-8 h-8 flex items-center justify-center rounded-md text-[#A0A0A8] hover:text-[#F2F2F3] hover:bg-[#222226] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div className="flex items-center justify-between text-[12px] text-[#F2F2F3] bg-[#0F0F11] px-3 py-2.5 rounded-md border border-[#2C2C31]">
            <span className="truncate font-medium">{project.name}</span>
            <span className="font-mono-num tabular-nums text-[#A0A0A8] shrink-0">
              {outW}×{outH} · {fps}fps · {formatTimecode(totalDur)}
            </span>
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-[#A0A0A8] block">Resolution</span>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { scale: 0.6667, label: '720p HD' },
                { scale: 1, label: '1080p Full' },
                { scale: 2, label: '4K UHD' },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  disabled={rendering}
                  onClick={() => setResolutionScale(opt.scale)}
                  className={`h-8 rounded-md text-[12px] font-medium border transition-colors cursor-pointer ${
                    Math.abs(resolutionScale - opt.scale) < 0.05
                      ? 'bg-[#19D3E0]/15 border-[#19D3E0]/60 text-[#19D3E0]'
                      : 'bg-[#222226] border-[#2C2C31] text-[#A0A0A8] hover:text-[#F2F2F3]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-[#A0A0A8] block">Frame Rate</span>
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-md bg-[#0F0F11] border border-[#2C2C31]">
                {([24, 30, 60] as const).map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    disabled={rendering}
                    onClick={() => setFps(rate)}
                    className={`h-7 rounded text-[11px] font-mono-num tabular-nums transition-colors cursor-pointer ${
                      fps === rate
                        ? 'bg-[#222226] text-[#19D3E0] font-semibold'
                        : 'text-[#A0A0A8] hover:text-[#F2F2F3]'
                    }`}
                  >
                    {rate}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-[#A0A0A8] block">Quality</span>
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-md bg-[#0F0F11] border border-[#2C2C31]">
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
                    onClick={() => setQuality(q.id)}
                    className={`h-7 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                      quality === q.id
                        ? 'bg-[#222226] text-[#19D3E0] font-semibold'
                        : 'text-[#A0A0A8] hover:text-[#F2F2F3]'
                    }`}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-[#A0A0A8] block">Container / Codec</span>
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
                  onClick={() => setFormat(fmt.id)}
                  className={`h-8 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                    format === fmt.id
                      ? 'bg-[#19D3E0]/15 border-[#19D3E0]/60 text-[#19D3E0]'
                      : 'bg-[#222226] border-[#2C2C31] text-[#A0A0A8] hover:text-[#F2F2F3]'
                  }`}
                >
                  {fmt.label}
                </button>
              ))}
            </div>
          </div>

          {(rendering || progress > 0) && (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-[#F2F2F3]">{statusText}</span>
                <span className="font-mono-num tabular-nums text-[#19D3E0] font-semibold">
                  {progress}%
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-[#0F0F11] border border-[#2C2C31] overflow-hidden">
                <div
                  className="h-full bg-[#19D3E0] transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {errorText && (
            <p className="text-[12px] text-[#FF4D4F] bg-[#FF4D4F]/10 border border-[#FF4D4F]/30 rounded-md p-2.5">
              {errorText}
            </p>
          )}

          {downloadUrl ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-[12px] text-[#19D3E0] font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Rendered in browser and ready to download</span>
              </div>
              <video
                src={downloadUrl}
                controls
                className="w-full max-h-44 rounded-md bg-black border border-[#2C2C31]"
              />
              <a
                href={downloadUrl}
                download={`${project.name.replace(/[^a-z0-9-_]+/gi, '_')}.${downloadExt}`}
                className="w-full h-10 rounded-md bg-[#19D3E0] hover:bg-[#3CE1EC] text-[#0F0F11] font-semibold text-[12px] flex items-center justify-center gap-2"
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
              className="w-full h-10 rounded-md bg-[#19D3E0] hover:bg-[#3CE1EC] disabled:opacity-50 text-[#0F0F11] font-semibold text-[12px] flex items-center justify-center gap-2 cursor-pointer"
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
