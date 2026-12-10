import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  CloudCheck,
  Download,
  FileUp,
  FolderOpen,
  Keyboard,
  Pencil,
  Plus,
  Scissors,
} from 'lucide-react';
import { Tooltip } from './ui/Tooltip';

interface TopBarProps {
  projectName: string;
  lastSavedAt: number;
  onRenameProject: (name: string) => void;
  onOpenProjects: () => void;
  onCreateNewProject: () => void;
  onImportMedia?: () => void;
  onOpenShortcuts: () => void;
  onOpenExport: () => void;
}

export const TopBar: React.FC<TopBarProps> = React.memo(({
  projectName,
  lastSavedAt,
  onRenameProject,
  onOpenProjects,
  onCreateNewProject,
  onImportMedia,
  onOpenShortcuts,
  onOpenExport,
}) => {
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(projectName);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDraftName(projectName);
  }, [projectName]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [menuOpen]);

  const commitName = () => {
    const clean = draftName.trim() || 'Untitled Cut';
    onRenameProject(clean);
    setDraftName(clean);
    setEditing(false);
  };

  const savedClock = new Date(lastSavedAt).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });

  return (
    <header className="h-12 shrink-0 bg-[#141417] border-b border-[#25252B] px-3 sm:px-4 flex items-center justify-between gap-3 z-30 relative select-none">
      {/* Left: Brand Mark + Project Switcher Dropdown + Quiet Cloud Saved Indicator */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex items-center gap-2 shrink-0 pr-1">
          <div className="w-7 h-7 rounded-[7px] bg-[#19D3E0] text-[#0F0F11] flex items-center justify-center shrink-0 shadow-sm">
            <Scissors className="w-4 h-4 stroke-[2.1]" />
          </div>
          <span className="hidden sm:inline font-semibold text-[13px] tracking-tight text-[#F2F2F3] whitespace-nowrap">
            Touch Cut
          </span>
        </div>

        {/* Clean Project Title / Menu Dropdown (Clipchamp-style) */}
        <div className="relative min-w-0" ref={menuRef}>
          {editing ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                commitName();
              }}
              className="flex items-center gap-1"
            >
              <label htmlFor="project-name-input" className="sr-only">
                Project Name
              </label>
              <input
                id="project-name-input"
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onBlur={commitName}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setDraftName(projectName);
                    setEditing(false);
                  }
                }}
                autoFocus
                className="bg-[#222226] border border-[#19D3E0] rounded-[7px] px-2.5 py-1 text-[13px] font-medium text-[#F2F2F3] w-40 sm:w-52 outline-none"
              />
              <button
                type="submit"
                aria-label="Save project name"
                className="p-1 text-[#19D3E0] hover:bg-[#222226] rounded-[6px] cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              onDoubleClick={() => {
                setMenuOpen(false);
                setDraftName(projectName);
                setEditing(true);
              }}
              aria-label="Project menu"
              aria-expanded={menuOpen}
              title="Click for project actions or double-click to rename"
              className="h-8 px-3 rounded-[7px] bg-[#1E1E24] hover:bg-[#26262E] border border-[#2C2C34] text-[13px] font-medium text-[#F2F2F3] flex items-center gap-2 transition-colors cursor-pointer min-w-0 max-w-[220px] sm:max-w-[280px]"
            >
              <span className="truncate">{projectName}</span>
              <ChevronDown className="w-3.5 h-3.5 text-[#A0A0A8] shrink-0" />
            </button>
          )}

          {menuOpen && !editing && (
            <div
              role="menu"
              className="absolute left-0 top-10 w-52 rounded-[9px] bg-[#1E1E24] border border-[#2C2C34] p-1.5 shadow-2xl z-50"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  setDraftName(projectName);
                  setEditing(true);
                }}
                className="w-full px-2.5 py-2 rounded-[6px] text-left text-[12px] text-[#F2F2F3] hover:bg-[#2A2A32] flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Pencil className="w-3.5 h-3.5 text-[#19D3E0]" />
                <span>Rename Project</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onCreateNewProject();
                }}
                className="w-full px-2.5 py-2 rounded-[6px] text-left text-[12px] text-[#F2F2F3] hover:bg-[#2A2A32] flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Plus className="w-3.5 h-3.5 text-[#19D3E0]" />
                <span>New Project</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenProjects();
                }}
                className="w-full px-2.5 py-2 rounded-[6px] text-left text-[12px] text-[#F2F2F3] hover:bg-[#2A2A32] flex items-center gap-2 cursor-pointer transition-colors"
              >
                <FolderOpen className="w-3.5 h-3.5 text-[#19D3E0]" />
                <span>Open Projects...</span>
              </button>
              {onImportMedia && (
                <>
                  <div className="my-1 border-t border-[#2C2C34]" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onImportMedia();
                    }}
                    className="w-full px-2.5 py-2 rounded-[6px] text-left text-[12px] text-[#F2F2F3] hover:bg-[#2A2A32] flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <FileUp className="w-3.5 h-3.5 text-[#19D3E0]" />
                    <span>Import Media...</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <Tooltip label={`Auto-saved locally at ${savedClock}`}>
          <span
            aria-label={`Saved locally at ${savedClock}`}
            className="hidden sm:inline-flex items-center justify-center w-7 h-7 rounded-[6px] text-[#A0A0A8]"
          >
            <CloudCheck className="w-4 h-4" />
          </span>
        </Tooltip>
      </div>

      {/* Right: Quiet Shortcuts Trigger + High-Contrast Primary Export CTA */}
      <div className="flex items-center gap-2 shrink-0">
        <Tooltip label="Keyboard Shortcuts" shortcut="?">
          <button
            type="button"
            onClick={onOpenShortcuts}
            aria-label="Keyboard shortcuts"
            className="hidden sm:flex w-8 h-8 rounded-[7px] hover:bg-[#222228] text-[#A0A0A8] hover:text-[#F2F2F3] items-center justify-center transition-colors cursor-pointer"
          >
            <Keyboard className="w-4 h-4 stroke-[1.7]" />
          </button>
        </Tooltip>

        <Tooltip label="Export Video" shortcut="Ctrl+E">
          <button
            type="button"
            onClick={onOpenExport}
            aria-label="Export video"
            className="h-8 px-3.5 rounded-[7px] bg-[#19D3E0] hover:bg-[#3CE1EC] active:scale-[0.98] text-[#0F0F11] font-semibold text-[12px] flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
          >
            <Download className="w-3.5 h-3.5 stroke-[2.3]" />
            <span>Export</span>
          </button>
        </Tooltip>
      </div>
    </header>
  );
});
