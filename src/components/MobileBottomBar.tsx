import React from 'react';
import {
  ChevronLeft,
  Clapperboard,
  Film,
  Music,
  Palette,
  Scissors,
  Sliders,
  Smile,
  Sparkles,
  Trash2,
  Type,
  Wand2,
} from 'lucide-react';
import type { TimelineClip } from '../types/editor';
import type { SidebarTab } from './ResourceSidebar';

export type MobileSheetMode =
  | null
  | { type: 'resource'; tab: SidebarTab }
  | { type: 'inspector' };

interface MobileBottomBarProps {
  selectedClip: TimelineClip | null;
  hasAudioClip: boolean;
  onDeselectClip: () => void;
  onOpenResourceTab: (tab: SidebarTab) => void;
  onOpenInspector: () => void;
  onSplitAtPlayhead: () => void;
  onAutoSync: () => void;
  onDeleteSelected: () => void;
}

export const MobileBottomBar: React.FC<MobileBottomBarProps> = ({
  selectedClip,
  hasAudioClip,
  onDeselectClip,
  onOpenResourceTab,
  onOpenInspector,
  onSplitAtPlayhead,
  onAutoSync,
  onDeleteSelected,
}) => {
  if (selectedClip) {
    return (
      <nav
        aria-label="Clip edit tools"
        className="lg:hidden h-14 shrink-0 bg-[#18181B] border-t border-[#2C2C31] px-2 flex items-center justify-around gap-1 z-30"
      >
        <button
          type="button"
          onClick={onDeselectClip}
          aria-label="Back to main tools"
          className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-[#A0A0A8] hover:text-[#F2F2F3]"
        >
          <ChevronLeft className="w-4 h-4" />
          <span className="text-[11px] mt-0.5">Back</span>
        </button>

        <button
          type="button"
          onClick={onSplitAtPlayhead}
          className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-[#F2F2F3]"
        >
          <Scissors className="w-4 h-4 text-[#19D3E0]" />
          <span className="text-[11px] mt-0.5">Split</span>
        </button>

        <button
          type="button"
          onClick={onOpenInspector}
          className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-[#F2F2F3]"
        >
          <Sliders className="w-4 h-4 text-[#19D3E0]" />
          <span className="text-[11px] mt-0.5">Inspect</span>
        </button>

        {selectedClip.trackType === 'audio' ? (
          <button
            type="button"
            onClick={onAutoSync}
            className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-[#19D3E0]"
          >
            <Wand2 className="w-4 h-4" />
            <span className="text-[11px] mt-0.5">Sync</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onOpenResourceTab('adjustment')}
            className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-[#F2F2F3]"
          >
            <Palette className="w-4 h-4" />
            <span className="text-[11px] mt-0.5">Adjust</span>
          </button>
        )}

        <button
          type="button"
          onClick={onDeleteSelected}
          className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-[#FF4D4F]"
        >
          <Trash2 className="w-4 h-4" />
          <span className="text-[11px] mt-0.5">Delete</span>
        </button>
      </nav>
    );
  }

  return (
    <nav
      aria-label="Mobile studio tools"
      className="lg:hidden h-14 shrink-0 bg-[#18181B] border-t border-[#2C2C31] px-1 flex items-center justify-around gap-0.5 overflow-x-auto no-scrollbar z-30"
    >
      <button
        type="button"
        onClick={() => onOpenResourceTab('media')}
        className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-[#F2F2F3]"
      >
        <Film className="w-4 h-4 text-[#19D3E0]" />
        <span className="text-[11px] mt-0.5">Media</span>
      </button>

      <button
        type="button"
        onClick={() => onOpenResourceTab('audio')}
        className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-[#F2F2F3]"
      >
        <Music className="w-4 h-4" />
        <span className="text-[11px] mt-0.5">Audio</span>
      </button>

      <button
        type="button"
        onClick={() => onOpenResourceTab('text')}
        className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-[#F2F2F3]"
      >
        <Type className="w-4 h-4" />
        <span className="text-[11px] mt-0.5">Text</span>
      </button>

      <button
        type="button"
        onClick={() => onOpenResourceTab('stickers')}
        className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-[#F2F2F3]"
      >
        <Smile className="w-4 h-4" />
        <span className="text-[11px] mt-0.5">Stickers</span>
      </button>

      <button
        type="button"
        onClick={() => onOpenResourceTab('transitions')}
        className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-[#F2F2F3]"
      >
        <Sparkles className="w-4 h-4 text-[#19D3E0]" />
        <span className="text-[11px] mt-0.5">Trans</span>
      </button>

      <button
        type="button"
        onClick={() => onOpenResourceTab('doc')}
        className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-[#F2F2F3]"
      >
        <Clapperboard className="w-4 h-4" />
        <span className="text-[11px] mt-0.5">Doc</span>
      </button>

      {hasAudioClip ? (
        <button
          type="button"
          onClick={onAutoSync}
          className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-[#19D3E0]"
        >
          <Wand2 className="w-4 h-4" />
          <span className="text-[11px] mt-0.5">Sync</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={onOpenInspector}
          className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-[#F2F2F3]"
        >
          <Sliders className="w-4 h-4" />
          <span className="text-[11px] mt-0.5">Canvas</span>
        </button>
      )}
    </nav>
  );
};
