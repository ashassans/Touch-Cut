import {
  ArrowLeftRight,
  Film,
  LayoutGrid,
  LayoutTemplate,
  Music,
  Palette,
  Shapes,
  Sliders,
  Type,
} from 'lucide-react';
import React from 'react';
import {useEditorStore} from '../../store/editorStore';
import type {SidebarSection} from '../../types/editor';

const SIDEBAR_ITEMS: Array<{
  id: SidebarSection;
  label: string;
  tooltip: string;
  icon: React.ComponentType<{className?: string}>;
}> = [
  {id: 'media', label: 'Media', tooltip: 'Import & browse videos, photos, and audio', icon: Film},
  {id: 'stock', label: 'Stock', tooltip: 'Browse free stock videos, graphics & photos', icon: LayoutGrid},
  {id: 'audio', label: 'Audio', tooltip: 'Sound effects, music & voice-over', icon: Music},
  {id: 'text', label: 'Text', tooltip: 'Titles & captions', icon: Type},
  {id: 'stickers', label: 'Stickers', tooltip: 'Shapes & overlays', icon: Shapes},
  {id: 'transitions', label: 'Transitions', tooltip: 'Clip transitions', icon: ArrowLeftRight},
  {id: 'effects', label: 'Effects', tooltip: 'Visual effects', icon: Sliders},
  {id: 'filters', label: 'Filters', tooltip: 'Color filters', icon: Palette},
  {id: 'templates', label: 'Templates', tooltip: 'Title templates', icon: LayoutTemplate},
];

export const LeftSidebarRail: React.FC = () => {
  const active = useEditorStore((s) => s.activeSidebarSection);
  const setSidebarSection = useEditorStore((s) => s.setSidebarSection);

  return (
    <aside className="w-[68px] shrink-0 border-r border-gray-800 bg-[#13151C] flex flex-col items-center py-2.5 px-1.5 gap-1.5 overflow-y-auto select-none">
      {SIDEBAR_ITEMS.map((item) => {
        const Icon = item.icon;
        const isActive = active === item.id;
        return (
          <button
            key={item.id}
            type="button"
            title={item.tooltip}
            onClick={() => setSidebarSection(item.id)}
            className={`w-full py-2 rounded-md flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
              isActive
                ? 'bg-[#7C6EE6]/20 text-white border border-[#7C6EE6]/40'
                : 'text-gray-400 hover:bg-[#1B1E29] hover:text-gray-200 border border-transparent'
            }`}
          >
            <Icon className={`w-5 h-5 transition-colors ${isActive ? 'text-[#A297F2]' : ''}`} />
            <span className="text-[11px] font-medium leading-tight">{item.label}</span>
          </button>
        );
      })}
    </aside>
  );
};
