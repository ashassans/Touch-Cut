import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  Database,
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
    <header className="h-10 shrink-0 bg-[#0E0F12] px-3 flex items-center justify-between gap-2 z-30 relative select-none">
      {/* Left: Brand Mark + Menu Dropdown + Quiet Local Save Time */}
      <div className="flex items-center gap-2.5 min-w-0 shrink-0">
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="w-5 h-5 rounded-[5px] bg-white text-[#0E0F12] flex items-center justify-center shrink-0 shadow-xs">
            <Scissors className="w-3 h-3 stroke-[2.6]" />
          </div>
          <span className="font-display font-bold text-xs sm:text-[13px] tracking-tight text-white whitespace-nowrap">
            Touch Cut
          </span>
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="Menu"
            className="min-h-[26px] px-2 rounded hover:bg-white/[0.07] text-[11px] font-medium text-slate-300 hover:text-white flex items-center gap-1 transition-colors cursor-pointer"
          >
            <span>Menu</span>
            <ChevronDown className="w-3 h-3 text-slate-400" />
          </button>

          {menuOpen && (
            <div
              onMouseLeave={() => setMenuOpen(false)}
              className="absolute left-0 top-8 w-44 rounded-lg bg-[#1E2027] border border-white/10 p-1 shadow-2xl z-50"
            >
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onCreateNewProject();
                }}
                className="w-full px-2.5 py-2 rounded-md text-left text-xs text-slate-100 hover:bg-white/[0.08] flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#00C4CC]" />
                <span>New Project</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenProjects();
                }}
                className="w-full px-2.5 py-2 rounded-md text-left text-xs text-slate-100 hover:bg-white/[0.08] flex items-center gap-2 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5 text-[#00C4CC]" />
                <span>Open Projects...</span>
              </button>
            </div>
          )}
        </div>

        <span className="hidden md:flex items-center gap-1 text-[11px] text-slate-500 pl-0.5">
          <Database className="w-3 h-3 text-slate-500" />
          <span>Saved · {savedClock}</span>
        </span>
      </div>

      {/* Center: Editable Project Name */}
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
              className="bg-[#15161A] border border-[#00C4CC]/60 rounded px-2 py-0.5 text-xs text-white w-36 sm:w-48 text-center outline-none"
            />
            <button
              type="submit"
              aria-label="Save project name"
              className="p-0.5 text-[#00C4CC] hover:bg-white/10 rounded"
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
            className="text-xs font-medium text-slate-300 hover:text-white truncate max-w-[110px] sm:max-w-[220px] px-2.5 py-1 rounded hover:bg-white/[0.05] transition-colors cursor-pointer"
          >
            {projectName}
          </button>
        )}
      </div>

      {/* Right: Shortcut button + Native CapCut Desktop Export CTA */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenShortcuts}
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts"
          className="hidden sm:flex min-h-[26px] px-2 rounded hover:bg-white/[0.07] text-[11px] font-medium text-slate-400 hover:text-slate-100 items-center gap-1.5 transition-colors cursor-pointer"
        >
          <Keyboard className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Shortcut</span>
        </button>

        <button
          type="button"
          onClick={onOpenExport}
          className="min-h-[27px] px-3 sm:px-3.5 rounded-[6px] bg-gradient-to-b from-[#1AD4DC] to-[#00B8C2] hover:from-[#2AE0E8] hover:to-[#00C7D2] active:scale-[0.98] shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] text-[#071214] font-display font-bold text-xs flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 stroke-[2.3]" />
          <span>Export</span>
        </button>
      </div>
    </header>
  );
});
