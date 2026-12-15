import React from 'react';
import {
  Captions,
  ChevronLeft,
  Clapperboard,
  Film,
  Music,
  Palette,
  Scissors,
  Sliders,
  SlidersHorizontal,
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
        className="min-[700px]:hidden h-14 shrink-0 bg-[#17191D] border-t border-[#2E3138] px-2 flex items-center justify-start gap-1 overflow-x-auto no-scrollbar z-30"
      >
        <button
          type="button"
          onClick={onDeselectClip}
          aria-label="Back to main tools"
          className="min-h-[44px] min-w-[52px] shrink-0 px-2.5 rounded-lg flex flex-col items-center justify-center text-zinc-400 hover:text-zinc-200 hover:bg-[#22252B] active:scale-95 transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
          <span className="text-[11px] mt-0.5 whitespace-nowrap">Back</span>
        </button>

        <button
          type="button"
          onClick={onSplitAtPlayhead}
          className="min-h-[44px] min-w-[52px] shrink-0 px-2.5 rounded-lg flex flex-col items-center justify-center text-zinc-200 hover:bg-[#22252B] active:scale-95 transition-colors cursor-pointer"
        >
          <Scissors className="w-4 h-4 text-[#00E5D1]" />
          <span className="text-[11px] mt-0.5 whitespace-nowrap">Split</span>
        </button>

        <button
          type="button"
          onClick={onOpenInspector}
          className="min-h-[44px] min-w-[56px] shrink-0 px-2.5 rounded-lg flex flex-col items-center justify-center text-zinc-200 hover:bg-[#22252B] active:scale-95 transition-colors cursor-pointer"
        >
          <Sliders className="w-4 h-4 text-[#00E5D1]" />
          <span className="text-[11px] mt-0.5 whitespace-nowrap">Details</span>
        </button>

        {selectedClip.trackType === 'audio' ? (
          <button
            type="button"
            onClick={onAutoSync}
            className="min-h-[44px] min-w-[52px] shrink-0 px-2.5 rounded-lg flex flex-col items-center justify-center text-[#00E5D1] hover:bg-[#22252B] active:scale-95 transition-colors cursor-pointer"
          >
            <Wand2 className="w-4 h-4" />
            <span className="text-[11px] mt-0.5 whitespace-nowrap">Sync</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onOpenResourceTab('adjustment')}
            className="min-h-[44px] min-w-[68px] shrink-0 px-2.5 rounded-lg flex flex-col items-center justify-center text-zinc-200 hover:bg-[#22252B] active:scale-95 transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span className="text-[11px] mt-0.5 whitespace-nowrap">Adjustment</span>
          </button>
        )}

        <button
          type="button"
          onClick={onDeleteSelected}
          className="min-h-[44px] min-w-[52px] shrink-0 px-2.5 rounded-lg flex flex-col items-center justify-center text-red-400 hover:bg-red-500/10 active:scale-95 transition-colors cursor-pointer"
        >
          <Trash2 className="w-4 h-4" />
          <span className="text-[11px] mt-0.5 whitespace-nowrap">Delete</span>
        </button>
      </nav>
    );
  }

  const tools: Array<{ id: SidebarTab; label: string; icon: React.ReactNode }> = [
    { id: 'media', label: 'Media', icon: <Film className="w-4 h-4 text-[#00E5D1]" /> },
    { id: 'audio', label: 'Audio', icon: <Music className="w-4 h-4" /> },
    { id: 'text', label: 'Text', icon: <Type className="w-4 h-4" /> },
    { id: 'stickers', label: 'Stickers', icon: <Smile className="w-4 h-4" /> },
    { id: 'effects', label: 'Effects', icon: <Sparkles className="w-4 h-4" /> },
    { id: 'transitions', label: 'Transitions', icon: <Wand2 className="w-4 h-4 text-[#00E5D1]" /> },
    { id: 'captions', label: 'Captions', icon: <Captions className="w-4 h-4" /> },
    { id: 'filters', label: 'Filters', icon: <Palette className="w-4 h-4" /> },
    { id: 'adjustment', label: 'Adjustment', icon: <SlidersHorizontal className="w-4 h-4" /> },
    { id: 'doc', label: 'Doc', icon: <Clapperboard className="w-4 h-4" /> },
  ];

  return (
    <nav
      aria-label="Mobile studio tools"
      className="min-[700px]:hidden h-14 shrink-0 bg-[#17191D] border-t border-[#2E3138] px-1.5 flex items-center justify-start gap-1 overflow-x-auto no-scrollbar z-30"
    >
      {tools.map((tool) => (
        <button
          key={tool.id}
          type="button"
          onClick={() => onOpenResourceTab(tool.id)}
          className="min-h-[44px] shrink-0 px-2.5 rounded-lg flex flex-col items-center justify-center text-zinc-200 hover:bg-[#22252B] active:scale-95 transition-colors cursor-pointer"
        >
          {tool.icon}
          <span className="text-[11px] mt-0.5 whitespace-nowrap">{tool.label}</span>
        </button>
      ))}

      {hasAudioClip && (
        <button
          type="button"
          onClick={onAutoSync}
          className="min-h-[44px] shrink-0 px-2.5 rounded-lg flex flex-col items-center justify-center text-[#00E5D1] hover:bg-[#22252B] active:scale-95 transition-colors cursor-pointer"
        >
          <Wand2 className="w-4 h-4" />
          <span className="text-[11px] mt-0.5 whitespace-nowrap">Sync</span>
        </button>
      )}

      <button
        type="button"
        onClick={onOpenInspector}
        className="min-h-[44px] shrink-0 px-2.5 rounded-lg flex flex-col items-center justify-center text-zinc-200 hover:bg-[#22252B] active:scale-95 transition-colors cursor-pointer"
      >
        <Sliders className="w-4 h-4" />
        <span className="text-[11px] mt-0.5 whitespace-nowrap">Details</span>
      </button>
    </nav>
  );
};
