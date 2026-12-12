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
  Sparkles,
} from 'lucide-react';
import { Tooltip } from './ui/Tooltip';

interface TopBarProps {
  projectName: string;
  lastSavedAt: number;
  onRenameProject: (name: string) => void;
  onOpenProjects: () => void;
  onOpenTemplates?: () => void;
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
  onOpenTemplates,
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
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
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
    <header className="h-12 shrink-0 bg-zinc-950 border-b border-zinc-800 px-3 sm:px-4 flex items-center justify-between gap-3 z-30 relative select-none">
      {/* Left: Brand Mark + Project Switcher Dropdown + Quiet Cloud Saved Indicator */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex items-center gap-2.5 shrink-0 pr-1">
          <div className="w-8 h-8 rounded-lg overflow-hidden bg-[#0B0D12] ring-1 ring-white/15 shadow-sm shrink-0 flex items-center justify-center">
            <img
              src="/src/assets/images/touch_cut_logo_1796908904299.jpg"
              alt="Touch Cut"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover scale-[1.06]"
            />
          </div>
          <span className="hidden sm:inline font-semibold text-sm tracking-tight text-zinc-100 whitespace-nowrap">
            Touch Cut
          </span>
        </div>

        {/* Clean Project Title / Menu Dropdown */}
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
                className="bg-zinc-900 border border-blue-500 rounded-md px-2.5 py-1 text-xs font-medium text-zinc-100 w-40 sm:w-52 outline-none"
              />
              <button
                type="submit"
                aria-label="Save project name"
                className="p-1 text-blue-400 hover:bg-zinc-800 rounded-md cursor-pointer"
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
              className="tc-smooth-btn h-8 px-3 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 flex items-center gap-2 cursor-pointer min-w-0 max-w-[220px] sm:max-w-[280px]"
            >
              <span className="truncate">{projectName}</span>
              <ChevronDown className={`w-3.5 h-3.5 text-zinc-400 shrink-0 transition-transform duration-200 ${menuOpen ? 'rotate-180' : ''}`} />
            </button>
          )}

          {menuOpen && !editing && (
            <div
              role="menu"
              className="tc-pop-enter absolute left-0 top-10 w-52 rounded-lg bg-zinc-900 border border-zinc-800 p-1.5 shadow-2xl z-50"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  setDraftName(projectName);
                  setEditing(true);
                }}
                className="w-full px-2.5 py-2 rounded-md text-left text-xs text-zinc-200 hover:bg-zinc-800 flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Pencil className="w-3.5 h-3.5 text-blue-400" />
                <span>Rename Project</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onCreateNewProject();
                }}
                className="w-full px-2.5 py-2 rounded-md text-left text-xs text-zinc-200 hover:bg-zinc-800 flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Plus className="w-3.5 h-3.5 text-blue-400" />
                <span>New Project</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenProjects();
                }}
                className="w-full px-2.5 py-2 rounded-md text-left text-xs text-zinc-200 hover:bg-zinc-800 flex items-center gap-2 cursor-pointer transition-colors"
              >
                <FolderOpen className="w-3.5 h-3.5 text-blue-400" />
                <span>Open Projects...</span>
              </button>
              {onOpenTemplates && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenTemplates();
                  }}
                  className="w-full px-2.5 py-2 rounded-md text-left text-xs text-zinc-200 hover:bg-zinc-800 flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                  <span>Style Templates...</span>
                </button>
              )}
              {onImportMedia && (
                <>
                  <div className="my-1 border-t border-zinc-800" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onImportMedia();
                    }}
                    className="w-full px-2.5 py-2 rounded-md text-left text-xs text-zinc-200 hover:bg-zinc-800 flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <FileUp className="w-3.5 h-3.5 text-blue-400" />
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
            className="hidden sm:inline-flex items-center justify-center w-7 h-7 rounded-md text-zinc-400"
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
            className="tc-smooth-btn hidden sm:flex w-8 h-8 rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 items-center justify-center cursor-pointer"
          >
            <Keyboard className="w-4 h-4 stroke-[1.7]" />
          </button>
        </Tooltip>

        <Tooltip label="Export Video" shortcut="Ctrl+E">
          <button
            type="button"
            onClick={onOpenExport}
            aria-label="Export video"
            className="tc-smooth-btn h-8 px-3.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
          >
            <Download className="w-3.5 h-3.5 stroke-[2.2]" />
            <span>Export</span>
          </button>
        </Tooltip>
      </div>
    </header>
  );
});
