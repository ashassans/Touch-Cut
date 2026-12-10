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
        className="lg:hidden h-14 shrink-0 bg-zinc-950 border-t border-zinc-800 px-2 flex items-center justify-around gap-1 z-30"
      >
        <button
          type="button"
          onClick={onDeselectClip}
          aria-label="Back to main tools"
          className="min-h-[44px] min-w-[44px] px-2 rounded-md flex flex-col items-center justify-center text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 active:scale-95 transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
          <span className="text-[11px] mt-0.5 whitespace-nowrap">Back</span>
        </button>

        <button
          type="button"
          onClick={onSplitAtPlayhead}
          className="min-h-[44px] min-w-[44px] px-2 rounded-md flex flex-col items-center justify-center text-zinc-200 hover:bg-zinc-900 active:scale-95 transition-colors cursor-pointer"
        >
          <Scissors className="w-4 h-4 text-blue-400" />
          <span className="text-[11px] mt-0.5 whitespace-nowrap">Split</span>
        </button>

        <button
          type="button"
          onClick={onOpenInspector}
          className="min-h-[44px] min-w-[44px] px-2 rounded-md flex flex-col items-center justify-center text-zinc-200 hover:bg-zinc-900 active:scale-95 transition-colors cursor-pointer"
        >
          <Sliders className="w-4 h-4 text-blue-400" />
          <span className="text-[11px] mt-0.5 whitespace-nowrap">Inspect</span>
        </button>

        {selectedClip.trackType === 'audio' ? (
          <button
            type="button"
            onClick={onAutoSync}
            className="min-h-[44px] min-w-[44px] px-2 rounded-md flex flex-col items-center justify-center text-blue-400 hover:bg-zinc-900 active:scale-95 transition-colors cursor-pointer"
          >
            <Wand2 className="w-4 h-4" />
            <span className="text-[11px] mt-0.5 whitespace-nowrap">Sync</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onOpenResourceTab('adjustment')}
            className="min-h-[44px] min-w-[44px] px-2 rounded-md flex flex-col items-center justify-center text-zinc-200 hover:bg-zinc-900 active:scale-95 transition-colors cursor-pointer"
          >
            <Palette className="w-4 h-4" />
            <span className="text-[11px] mt-0.5 whitespace-nowrap">Adjust</span>
          </button>
        )}

        <button
          type="button"
          onClick={onDeleteSelected}
          className="min-h-[44px] min-w-[44px] px-2 rounded-md flex flex-col items-center justify-center text-red-400 hover:bg-red-500/10 active:scale-95 transition-colors cursor-pointer"
        >
          <Trash2 className="w-4 h-4" />
          <span className="text-[11px] mt-0.5 whitespace-nowrap">Delete</span>
        </button>
      </nav>
    );
  }

  return (
    <nav
      aria-label="Mobile studio tools"
      className="lg:hidden h-14 shrink-0 bg-zinc-950 border-t border-zinc-800 px-1 flex items-center justify-around gap-0.5 overflow-x-auto no-scrollbar z-30"
    >
      <button
        type="button"
        onClick={() => onOpenResourceTab('media')}
        className="min-h-[44px] min-w-[44px] px-2 rounded-md flex flex-col items-center justify-center text-zinc-200 hover:bg-zinc-900 active:scale-95 transition-colors cursor-pointer"
      >
        <Film className="w-4 h-4 text-blue-400" />
        <span className="text-[11px] mt-0.5 whitespace-nowrap">Media</span>
      </button>

      <button
        type="button"
        onClick={() => onOpenResourceTab('audio')}
        className="min-h-[44px] min-w-[44px] px-2 rounded-md flex flex-col items-center justify-center text-zinc-200 hover:bg-zinc-900 active:scale-95 transition-colors cursor-pointer"
      >
        <Music className="w-4 h-4" />
        <span className="text-[11px] mt-0.5 whitespace-nowrap">Audio</span>
      </button>

      <button
        type="button"
        onClick={() => onOpenResourceTab('text')}
        className="min-h-[44px] min-w-[44px] px-2 rounded-md flex flex-col items-center justify-center text-zinc-200 hover:bg-zinc-900 active:scale-95 transition-colors cursor-pointer"
      >
        <Type className="w-4 h-4" />
        <span className="text-[11px] mt-0.5 whitespace-nowrap">Text</span>
      </button>

      <button
        type="button"
        onClick={() => onOpenResourceTab('stickers')}
        className="min-h-[44px] min-w-[44px] px-2 rounded-md flex flex-col items-center justify-center text-zinc-200 hover:bg-zinc-900 active:scale-95 transition-colors cursor-pointer"
      >
        <Smile className="w-4 h-4" />
        <span className="text-[11px] mt-0.5 whitespace-nowrap">Stickers</span>
      </button>

      <button
        type="button"
        onClick={() => onOpenResourceTab('transitions')}
        className="min-h-[44px] min-w-[44px] px-2 rounded-md flex flex-col items-center justify-center text-zinc-200 hover:bg-zinc-900 active:scale-95 transition-colors cursor-pointer"
      >
        <Sparkles className="w-4 h-4 text-blue-400" />
        <span className="text-[11px] mt-0.5 whitespace-nowrap">Trans</span>
      </button>

      <button
        type="button"
        onClick={() => onOpenResourceTab('doc')}
        className="min-h-[44px] min-w-[44px] px-2 rounded-md flex flex-col items-center justify-center text-zinc-200 hover:bg-zinc-900 active:scale-95 transition-colors cursor-pointer"
      >
        <Clapperboard className="w-4 h-4" />
        <span className="text-[11px] mt-0.5 whitespace-nowrap">Doc</span>
      </button>

      {hasAudioClip ? (
        <button
          type="button"
          onClick={onAutoSync}
          className="min-h-[44px] min-w-[44px] px-2 rounded-md flex flex-col items-center justify-center text-blue-400 hover:bg-zinc-900 active:scale-95 transition-colors cursor-pointer"
        >
          <Wand2 className="w-4 h-4" />
          <span className="text-[11px] mt-0.5 whitespace-nowrap">Sync</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={onOpenInspector}
          className="min-h-[44px] min-w-[44px] px-2 rounded-md flex flex-col items-center justify-center text-zinc-200 hover:bg-zinc-900 active:scale-95 transition-colors cursor-pointer"
        >
          <Sliders className="w-4 h-4" />
          <span className="text-[11px] mt-0.5 whitespace-nowrap">Canvas</span>
        </button>
      )}
    </nav>
  );
};
