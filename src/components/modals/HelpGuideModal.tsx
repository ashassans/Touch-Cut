import {HelpCircle, Keyboard, Layers, Scissors, Upload, X} from 'lucide-react';
import React from 'react';
import {useEditorStore} from '../../store/editorStore';

export const HelpGuideModal: React.FC<{open: boolean; onClose: () => void}> = ({open, onClose}) => {
  const shortcuts = useEditorStore((s) => s.settings.shortcuts);
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-2xl rounded-xl border border-[#2B2E3E] bg-[#12131A] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-6 py-4 border-b border-[#222432] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-[#7E6FFF]" />
            <h2 className="font-display text-base font-bold text-[#F3F4F8]">
              TOUCH CUT Quick Start & Guide
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#989CB0] hover:bg-[#1F212D] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 text-xs text-[#989CB0]">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border border-[#242636] bg-[#181922] p-3.5 space-y-1.5">
              <Upload className="w-4 h-4 text-[#7E6FFF]" />
              <div className="font-semibold text-[#F3F4F8]">1. Import Media</div>
              <p className="leading-relaxed">
                Drag MP4, WebM, MOV, JPG, PNG, MP3, or WAV files into the Media drawer or click Upload.
              </p>
            </div>
            <div className="rounded-xl border border-[#242636] bg-[#181922] p-3.5 space-y-1.5">
              <Scissors className="w-4 h-4 text-[#7E6FFF]" />
              <div className="font-semibold text-[#F3F4F8]">2. Cut & Arrange</div>
              <p className="leading-relaxed">
                Drag clips onto tracks, trim edges, press S to split at playhead, and add text or transitions.
              </p>
            </div>
            <div className="rounded-xl border border-[#242636] bg-[#181922] p-3.5 space-y-1.5">
              <Layers className="w-4 h-4 text-[#7E6FFF]" />
              <div className="font-semibold text-[#F3F4F8]">3. Grade & Export</div>
              <p className="leading-relaxed">
                Adjust color, crop, and audio in the right Inspector, then click Export to render MP4 or WebM.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2 font-semibold text-[#F3F4F8]">
              <Keyboard className="w-4 h-4 text-[#7E6FFF]" />
              Active Keyboard Shortcuts
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono-tabular text-[11px]">
              <div className="rounded bg-[#181922] px-2.5 py-1.5 flex justify-between">
                <span className="font-sans text-[#989CB0]">Play/Pause</span>
                <span className="text-white">{shortcuts.playPause}</span>
              </div>
              <div className="rounded bg-[#181922] px-2.5 py-1.5 flex justify-between">
                <span className="font-sans text-[#989CB0]">Split</span>
                <span className="text-white">{shortcuts.splitAtPlayhead}</span>
              </div>
              <div className="rounded bg-[#181922] px-2.5 py-1.5 flex justify-between">
                <span className="font-sans text-[#989CB0]">Delete</span>
                <span className="text-white">{shortcuts.deleteSelected}</span>
              </div>
              <div className="rounded bg-[#181922] px-2.5 py-1.5 flex justify-between">
                <span className="font-sans text-[#989CB0]">Undo</span>
                <span className="text-white">{shortcuts.undo}</span>
              </div>
              <div className="rounded bg-[#181922] px-2.5 py-1.5 flex justify-between">
                <span className="font-sans text-[#989CB0]">Redo</span>
                <span className="text-white">{shortcuts.redo}</span>
              </div>
              <div className="rounded bg-[#181922] px-2.5 py-1.5 flex justify-between">
                <span className="font-sans text-[#989CB0]">Copy / Paste</span>
                <span className="text-white">{shortcuts.copy}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-[#222432] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#6D5DFB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7E6FFF] cursor-pointer"
          >
            Close Guide
          </button>
        </div>
      </div>
    </div>
  );
};
