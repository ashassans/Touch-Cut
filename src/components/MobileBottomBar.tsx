import React from 'react';
import {
  ChevronLeft,
  Clapperboard,
  Film,
  Music,
  Palette,
  Scissors,
  Sliders,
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
        className="lg:hidden h-14 shrink-0 bg-[#121213] border-t border-white/10 px-2 flex items-center justify-around gap-1 z-30"
      >
        <button
          type="button"
          onClick={onDeselectClip}
          aria-label="Back to main tools"
          className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-neutral-300"
        >
          <ChevronLeft className="w-4 h-4" />
          <span className="text-[10px] mt-0.5">Back</span>
        </button>

        <button
          type="button"
          onClick={onSplitAtPlayhead}
          className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-white"
        >
          <Scissors className="w-4 h-4 text-[#00E5F5]" />
          <span className="text-[10px] mt-0.5">Split</span>
        </button>

        <button
          type="button"
          onClick={onOpenInspector}
          className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-white"
        >
          <Sliders className="w-4 h-4 text-[#00E5F5]" />
          <span className="text-[10px] mt-0.5">Adjust</span>
        </button>

        {selectedClip.trackType === 'audio' ? (
          <button
            type="button"
            onClick={onAutoSync}
            className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-[#00E5F5]"
          >
            <Wand2 className="w-4 h-4" />
            <span className="text-[10px] mt-0.5">Beat Sync</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onOpenResourceTab('filters')}
            className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-neutral-200"
          >
            <Palette className="w-4 h-4" />
            <span className="text-[10px] mt-0.5">Filters</span>
          </button>
        )}

        <button
          type="button"
          onClick={onDeleteSelected}
          className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-rose-400"
        >
          <Trash2 className="w-4 h-4" />
          <span className="text-[10px] mt-0.5">Delete</span>
        </button>
      </nav>
    );
  }

  return (
    <nav
      aria-label="Mobile studio tools"
      className="lg:hidden h-14 shrink-0 bg-[#121213] border-t border-white/10 px-2 flex items-center justify-around gap-1 z-30"
    >
      <button
        type="button"
        onClick={() => onOpenResourceTab('media')}
        className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-neutral-200"
      >
        <Film className="w-4 h-4 text-[#00E5F5]" />
        <span className="text-[10px] mt-0.5">Stock</span>
      </button>

      <button
        type="button"
        onClick={() => onOpenResourceTab('audio')}
        className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-neutral-200"
      >
        <Music className="w-4 h-4" />
        <span className="text-[10px] mt-0.5">Audio</span>
      </button>

      <button
        type="button"
        onClick={() => onOpenResourceTab('text')}
        className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-neutral-200"
      >
        <Type className="w-4 h-4" />
        <span className="text-[10px] mt-0.5">Text</span>
      </button>

      <button
        type="button"
        onClick={() => onOpenResourceTab('transitions')}
        className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-neutral-200"
      >
        <Sparkles className="w-4 h-4 text-[#00E5F5]" />
        <span className="text-[10px] mt-0.5">Transitions</span>
      </button>

      <button
        type="button"
        onClick={() => onOpenResourceTab('doc')}
        className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-neutral-200"
      >
        <Clapperboard className="w-4 h-4" />
        <span className="text-[10px] mt-0.5">Doc</span>
      </button>

      {hasAudioClip ? (
        <button
          type="button"
          onClick={onAutoSync}
          className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-[#00E5F5]"
        >
          <Wand2 className="w-4 h-4" />
          <span className="text-[10px] mt-0.5">Sync</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={onOpenInspector}
          className="min-h-[44px] min-w-[44px] px-2 flex flex-col items-center justify-center text-neutral-200"
        >
          <Sliders className="w-4 h-4" />
          <span className="text-[10px] mt-0.5">Canvas</span>
        </button>
      )}
    </nav>
  );
};
