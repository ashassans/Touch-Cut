import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, Film, X } from 'lucide-react';
import type { MediaAsset, ProjectDocument } from '../types/editor';
import { exportProjectToVideo } from '../services/exporter';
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
  const [resolutionScale, setResolutionScale] = useState<0.5 | 0.75 | 1>(0.75);
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('Ready to render in browser');
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
      abortRef.current?.abort();
    };
  }, [downloadUrl]);

  if (!isOpen) return null;

  const totalDur = getTimelineDuration(project.clips);
  const baseDims = getCanvasDimensions(project.aspectRatio);
  const outW = Math.round(baseDims.width * resolutionScale);
  const outH = Math.round(baseDims.height * resolutionScale);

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
      const { blob } = await exportProjectToVideo({
        project,
        mediaMap,
        elementCache,
        blobUrlMap,
        resolutionScale,
        onProgress: (pct, msg) => {
          setProgress(pct);
          setStatusText(msg);
        },
        signal: controller.signal,
      });

      const url = URL.createObjectURL(blob);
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
      <div className="w-full max-w-md rounded-2xl bg-[#161617] border border-white/12 shadow-2xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Film className="w-4 h-4 text-[#00E5F5]" />
            <h2 id="export-modal-title" className="text-sm font-display font-bold text-white">
              Export Video
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close export dialog"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-neutral-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div className="flex items-center justify-between text-xs text-neutral-300 bg-[#121213] p-3 rounded-xl border border-white/8">
            <span>{project.name}</span>
            <span className="font-mono-num text-neutral-400">
              {outW}×{outH} · {formatTimecode(totalDur)}
            </span>
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-neutral-400">Resolution Preset</span>
            <div className="grid grid-cols-3 gap-2">
              {[
                { scale: 0.5 as const, label: '480p Fast' },
                { scale: 0.75 as const, label: '720p HD' },
                { scale: 1 as const, label: '1080p Full' },
              ].map((opt) => (
                <button
                  key={opt.scale}
                  type="button"
                  disabled={rendering}
                  onClick={() => setResolutionScale(opt.scale)}
                  className={`min-h-[38px] rounded-lg text-xs font-medium transition-colors ${
                    resolutionScale === opt.scale
                      ? 'bg-[#00E5F5] text-[#121213] font-semibold'
                      : 'bg-[#222225] text-neutral-300 hover:bg-[#2A2A2D]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {(rendering || progress > 0) && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-neutral-300">{statusText}</span>
                <span className="font-mono-num text-[#00E5F5] font-semibold">{progress}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#00E5F5] transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {errorText && (
            <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg p-2.5">
              {errorText}
            </p>
          )}

          {downloadUrl ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs text-[#00E5F5] font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Rendered in browser and ready to download</span>
              </div>
              <video
                src={downloadUrl}
                controls
                className="w-full max-h-44 rounded-xl bg-black border border-white/10"
              />
              <a
                href={downloadUrl}
                download={`${project.name.replace(/[^a-z0-9-_]+/gi, '_')}.webm`}
                className="w-full min-h-[44px] rounded-xl bg-[#00E5F5] hover:bg-[#33ECFA] text-[#121213] font-display font-bold text-xs flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>Download Video (.webm)</span>
              </a>
            </div>
          ) : (
            <button
              type="button"
              disabled={rendering}
              onClick={startRender}
              className="w-full min-h-[44px] rounded-xl bg-[#00E5F5] hover:bg-[#33ECFA] disabled:opacity-50 text-[#121213] font-display font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{rendering ? 'Rendering in Browser...' : 'Render & Export Video'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
