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
  {id: 'media', label: 'Media', tooltip: 'Project Media', icon: Film},
  {id: 'stock', label: 'Stock', tooltip: 'Stock Elements', icon: LayoutGrid},
  {id: 'audio', label: 'Audio', tooltip: 'Audio', icon: Music},
  {id: 'text', label: 'Text', tooltip: 'Text & Captions', icon: Type},
  {id: 'stickers', label: 'Stickers', tooltip: 'Stickers', icon: Shapes},
  {id: 'transitions', label: 'Trans', tooltip: 'Transitions', icon: ArrowLeftRight},
  {id: 'effects', label: 'Effects', tooltip: 'Effects', icon: Sliders},
  {id: 'filters', label: 'Filters', tooltip: 'Filters', icon: Palette},
  {id: 'templates', label: 'Template', tooltip: 'Templates', icon: LayoutTemplate},
];

export const LeftSidebarRail: React.FC = () => {
  const active = useEditorStore((s) => s.activeSidebarSection);
  const drawerOpen = useEditorStore((s) => s.drawerOpen);
  const setSidebarSection = useEditorStore((s) => s.setSidebarSection);
  const setDrawerOpen = useEditorStore((s) => s.setDrawerOpen);
  const closeProjectToDashboard = useEditorStore((s) => s.closeProjectToDashboard);

  return (
    <aside className="w-[68px] shrink-0 h-full border-r border-gray-800 bg-[#13151C] flex flex-col items-center select-none">
      {/* Top Brand Logo (CapCut style) */}
      <button
        type="button"
        onClick={() => void closeProjectToDashboard()}
        title="Back to Projects"
        className="w-full h-11 shrink-0 border-b border-gray-800 flex items-center justify-center hover:bg-[#1B1E29] transition-colors cursor-pointer"
      >
        <img src="/icon.svg" alt="TOUCH CUT" className="w-6 h-6 rounded-md" />
      </button>

      {/* Navigation Items */}
      <div className="flex-1 w-full py-2 px-1.5 flex flex-col items-center gap-1 overflow-y-auto scrollbar-none">
        {SIDEBAR_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = drawerOpen && active === item.id;
          return (
            <button
              key={item.id}
              type="button"
              title={item.tooltip}
              onClick={() => {
                if (drawerOpen && active === item.id) {
                  setDrawerOpen(false);
                } else {
                  setSidebarSection(item.id);
                }
              }}
              className={`w-full py-1.5 rounded-md flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer shrink-0 ${
                isActive
                  ? 'bg-[#7C6EE6]/20 text-white'
                  : 'text-gray-400 hover:bg-[#1B1E29] hover:text-gray-200'
              }`}
            >
              <Icon className={`w-5 h-5 transition-colors ${isActive ? 'text-[#A297F2]' : ''}`} />
              <span className="text-[10px] font-medium leading-tight">{item.label}</span>
            </button>
          );
        })}
      </div>
    </aside>
  );
};
