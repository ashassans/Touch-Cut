import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  CloudCheck,
  Download,
  FolderOpen,
  Keyboard,
  Plus,
  Scissors,
} from 'lucide-react';

interface TopBarProps {
  projectName: string;
  lastSavedAt: number;
  onRenameProject: (name: string) => void;
  onOpenProjects: () => void;
  onCreateNewProject: () => void;
  onOpenShortcuts: () => void;
  onOpenExport: () => void;
}

export const TopBar: React.FC<TopBarProps> = React.memo(({
  projectName,
  lastSavedAt,
  onRenameProject,
  onOpenProjects,
  onCreateNewProject,
  onOpenShortcuts,
  onOpenExport,
}) => {
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(projectName);
  const [menuOpen, setMenuOpen] = useState(false);

  const commitName = () => {
    const clean = draftName.trim() || 'Untitled Cut';
    onRenameProject(clean);
    setDraftName(clean);
    setEditing(false);
  };

  const savedClock = new Date(lastSavedAt).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <header className="h-11 shrink-0 bg-[#121213] border-b border-white/[0.06] px-3.5 flex items-center justify-between gap-6 z-30 relative select-none">
      {/* Left: Brand Mark + File Menu */}
      <div className="flex items-center gap-3 min-w-0 shrink-0">
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-7 h-7 rounded-lg bg-[#222225] text-[#00E5F5] flex items-center justify-center shrink-0">
            <Scissors className="w-3.5 h-3.5 stroke-[2.3]" />
          </div>
          <span className="font-display font-semibold text-[13px] tracking-tight text-white whitespace-nowrap">
            Touch Cut
          </span>
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="Menu"
            className="h-7 px-2.5 rounded-md hover:bg-white/[0.06] text-xs font-medium text-neutral-300 hover:text-white flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>File</span>
            <ChevronDown className="w-3 h-3 text-neutral-400" />
          </button>

          {menuOpen && (
            <div
              onMouseLeave={() => setMenuOpen(false)}
              className="absolute left-0 top-8 w-44 rounded-xl bg-[#222225] border border-white/[0.09] p-1.5 shadow-2xl z-50"
            >
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onCreateNewProject();
                }}
                className="w-full px-2.5 py-2 rounded-lg text-left text-xs text-neutral-100 hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#00E5F5]" />
                <span>New Project</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenProjects();
                }}
                className="w-full px-2.5 py-2 rounded-lg text-left text-xs text-neutral-100 hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5 text-[#00E5F5]" />
                <span>Open Projects...</span>
              </button>
            </div>
          )}
        </div>

        <span
          title={`Auto-saved locally at ${savedClock}`}
          className="hidden md:inline-flex items-center gap-1.5 text-[11px] text-[#8E8E93] font-mono-num whitespace-nowrap"
        >
          <CloudCheck className="w-3.5 h-3.5 text-[#8E8E93]" />
          <span>{savedClock}</span>
        </span>
      </div>

      {/* Center: Clean Editable Project Title */}
      <div className="flex items-center justify-center min-w-0">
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
              autoFocus
              className="bg-[#222225] border border-[#00E5F5]/60 rounded-md px-2.5 py-1 text-xs text-white w-40 sm:w-56 text-center outline-none"
            />
            <button
              type="submit"
              aria-label="Save project name"
              className="p-1 text-[#00E5F5] hover:bg-white/10 rounded-md cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => {
              setDraftName(projectName);
              setEditing(true);
            }}
            title="Click to rename project"
            className="text-xs font-medium text-neutral-200 hover:text-white truncate max-w-[140px] sm:max-w-[260px] px-3 py-1 rounded-md hover:bg-white/[0.05] transition-colors cursor-pointer"
          >
            {projectName}
          </button>
        )}
      </div>

      {/* Right: Clean Shortcuts + Crisp White Export CTA (CapCut Web style) */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenShortcuts}
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts"
          className="hidden sm:flex h-7 px-2.5 rounded-md hover:bg-white/[0.06] text-xs font-medium text-[#8E8E93] hover:text-white items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Keyboard className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Shortcuts</span>
        </button>

        <button
          type="button"
          onClick={onOpenExport}
          className="h-7 px-3.5 rounded-lg bg-white hover:bg-neutral-100 active:scale-[0.98] text-[#121213] font-display font-semibold text-xs flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
        >
          <Download className="w-3.5 h-3.5 stroke-[2.2]" />
          <span>Export</span>
        </button>
      </div>
    </header>
  );
});
