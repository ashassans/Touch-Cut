import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  CloudCheck,
  Download,
  FileUp,
  FolderOpen,
  Home,
  Keyboard,
  Pencil,
  Plus,
  Redo2,
  Search,
  SlidersHorizontal,
  Sparkles,
  Undo2,
} from 'lucide-react';
import { getUiCopy, type UiLocale } from '../utils/uiLocale';
import { Tooltip } from './ui/Tooltip';

interface TopBarProps {
  projectName: string;
  lastSavedAt: number;
  aspectRatio?: string;
  canvasResolution?: string;
  fps?: number;
  canUndo?: boolean;
  canRedo?: boolean;
  uiLocale?: UiLocale;
  onChangeUiLocale?: (locale: UiLocale) => void;
  onOpenCommandPalette?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onOpenProjectDetails?: () => void;
  onRenameProject: (name: string) => void;
  onOpenProjects: () => void;
  onOpenTemplates?: () => void;
  onCreateNewProject: () => void;
  onImportMedia?: () => void;
  onOpenShortcuts: () => void;
  onOpenExport: () => void;
  onGoHome?: () => void;
}

export const TopBar: React.FC<TopBarProps> = React.memo(({
  projectName,
  lastSavedAt,
  aspectRatio = '16:9',
  canvasResolution = '1080p',
  fps = 30,
  canUndo = false,
  canRedo = false,
  uiLocale = 'en',
  onChangeUiLocale,
  onOpenCommandPalette,
  onUndo,
  onRedo,
  onOpenProjectDetails,
  onRenameProject,
  onOpenProjects,
  onOpenTemplates,
  onCreateNewProject,
  onImportMedia,
  onOpenShortcuts,
  onOpenExport,
  onGoHome,
}) => {
  const copy = getUiCopy(uiLocale);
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
    <header className="h-11 shrink-0 bg-[#17191D] border-b border-[#2E3138] px-3 sm:px-3.5 flex items-center justify-between gap-3 z-30 relative select-none">
      {/* Left: Touch Cut Brand / Home + Project Menu + Undo/Redo + Saved State */}
      <div className="flex items-center gap-2 min-w-0">
        {onGoHome ? (
          <Tooltip label={copy.home.backToHome}>
            <button
              type="button"
              onClick={onGoHome}
              aria-label={copy.home.backToHome}
              data-testid="topbar-home-btn"
              className="tc-smooth-btn h-8 px-1.5 rounded-lg hover:bg-[#22252B] flex items-center gap-2 shrink-0 cursor-pointer transition-colors"
            >
              <div className="w-6 h-6 rounded-md overflow-hidden bg-[#0F1114] ring-1 ring-white/15 shrink-0 flex items-center justify-center">
                <img
                  src="/src/assets/images/touch_cut_logo_1796908904299.jpg"
                  alt="Touch Cut"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover scale-[1.06]"
                />
              </div>
              <span className="hidden sm:inline font-semibold text-[13px] tracking-tight text-white whitespace-nowrap">
                Touch Cut
              </span>
              <span className="h-5 w-5 rounded bg-[#22252B] border border-[#2E3138] flex items-center justify-center text-zinc-300">
                <Home className="w-3 h-3 text-[#00E5D1]" />
              </span>
            </button>
          </Tooltip>
        ) : (
          <div className="flex items-center gap-2 shrink-0 pr-0.5">
            <div className="w-7 h-7 rounded-lg overflow-hidden bg-[#0F1114] ring-1 ring-white/15 shrink-0 flex items-center justify-center">
              <img
                src="/src/assets/images/touch_cut_logo_1796908904299.jpg"
                alt="Touch Cut"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover scale-[1.06]"
              />
            </div>
            <span className="hidden sm:inline font-semibold text-[13px] tracking-tight text-white whitespace-nowrap">
              Touch Cut
            </span>
          </div>
        )}

        {/* Project Switcher Dropdown */}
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
                className="bg-[#22252B] border border-[#00E5D1] rounded-lg px-2.5 py-1 text-xs font-medium text-white w-40 sm:w-52 outline-none"
              />
              <button
                type="submit"
                aria-label="Save project name"
                className="p-1 text-[#00E5D1] hover:bg-[#22252B] rounded-lg cursor-pointer"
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
              className="tc-smooth-btn h-7 px-2.5 rounded-lg bg-[#22252B] hover:bg-[#2A2E36] border border-[#2E3138] text-xs font-medium text-zinc-100 flex items-center gap-1.5 cursor-pointer min-w-0 max-w-[200px] sm:max-w-[260px]"
            >
              <span className="truncate">{projectName}</span>
              <ChevronDown className={`w-3.5 h-3.5 text-zinc-400 shrink-0 transition-transform duration-200 ${menuOpen ? 'rotate-180' : ''}`} />
            </button>
          )}

          {menuOpen && !editing && (
            <div
              role="menu"
              className="tc-pop-enter absolute left-0 top-9 w-52 rounded-lg bg-[#17191D] border border-[#2E3138] p-1.5 shadow-2xl z-50"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  setDraftName(projectName);
                  setEditing(true);
                }}
                className="w-full px-2.5 py-2 rounded-lg text-left text-xs text-zinc-200 hover:bg-[#22252B] flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Pencil className="w-3.5 h-3.5 text-[#00E5D1]" />
                <span>{copy.renameProject}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onCreateNewProject();
                }}
                className="w-full px-2.5 py-2 rounded-lg text-left text-xs text-zinc-200 hover:bg-[#22252B] flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Plus className="w-3.5 h-3.5 text-[#00E5D1]" />
                <span>{copy.newProject}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenProjects();
                }}
                className="w-full px-2.5 py-2 rounded-lg text-left text-xs text-zinc-200 hover:bg-[#22252B] flex items-center gap-2 cursor-pointer transition-colors"
              >
                <FolderOpen className="w-3.5 h-3.5 text-[#00E5D1]" />
                <span>{copy.openProjects}</span>
              </button>
              {onOpenTemplates && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenTemplates();
                  }}
                  className="w-full px-2.5 py-2 rounded-lg text-left text-xs text-zinc-200 hover:bg-[#22252B] flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#00E5D1]" />
                  <span>{copy.styleTemplates}</span>
                </button>
              )}
              {onImportMedia && (
                <>
                  <div className="my-1 border-t border-[#2E3138]" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onImportMedia();
                    }}
                    className="w-full px-2.5 py-2 rounded-lg text-left text-xs text-zinc-200 hover:bg-[#22252B] flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <FileUp className="w-3.5 h-3.5 text-[#00E5D1]" />
                    <span>{copy.importMedia}</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* CapCut-style Top-Left Undo / Redo */}
        {(onUndo || onRedo) && (
          <>
            <div className="hidden sm:block h-4 w-px bg-[#2E3138] mx-0.5" />
            <div className="flex items-center gap-0.5">
              <Tooltip label={copy.undo} shortcut="Ctrl+Z">
                <button
                  type="button"
                  onClick={onUndo}
                  disabled={!canUndo}
                  aria-label="Undo"
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-300 hover:text-white hover:bg-[#22252B] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
              </Tooltip>
              <Tooltip label={copy.redo} shortcut="Ctrl+Y">
                <button
                  type="button"
                  onClick={onRedo}
                  disabled={!canRedo}
                  aria-label="Redo"
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-300 hover:text-white hover:bg-[#22252B] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
              </Tooltip>
            </div>
          </>
        )}

        <Tooltip label={`${copy.savedLocallyAt} ${savedClock}`}>
          <span
            aria-label={`Saved locally at ${savedClock}`}
            className="hidden md:inline-flex items-center gap-1 px-1.5 h-7 rounded-lg text-[11px] text-zinc-400"
          >
            <CloudCheck className="w-3.5 h-3.5 text-[#00E5D1]/80" />
          </span>
        </Tooltip>
      </div>

      {/* Right: Quick Search + Project Settings + EN|BN Switch + Shortcuts + Export CTA */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {onOpenCommandPalette && (
          <Tooltip label={copy.quickSearch} shortcut="Ctrl+K">
            <button
              type="button"
              onClick={onOpenCommandPalette}
              aria-label="Quick command search"
              data-testid="topbar-command-search-btn"
              className="tc-smooth-btn hidden sm:flex h-7 px-2 rounded-lg bg-[#22252B] hover:bg-[#2A2E36] border border-[#2E3138] text-[11px] text-zinc-300 hover:text-white items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Search className="w-3 h-3 text-[#00E5D1]" />
              <span className="hidden lg:inline">{copy.quickSearch}</span>
              <kbd className="hidden xl:inline px-1 py-0.2 rounded bg-[#0F1114] border border-[#2E3138] font-mono-num text-[10px] text-zinc-400">
                ⌘K
              </kbd>
            </button>
          </Tooltip>
        )}

        {onOpenProjectDetails && (
          <Tooltip label="Project & Canvas Settings (Ratio, FPS, Resolution)">
            <button
              type="button"
              onClick={onOpenProjectDetails}
              aria-label="Project and canvas settings"
              className="hidden md:flex h-7 px-2.5 rounded-lg bg-[#22252B] hover:bg-[#2A2E36] border border-[#2E3138] text-[11px] font-mono-num tabular-nums text-zinc-200 items-center gap-1.5 cursor-pointer transition-colors"
            >
              <SlidersHorizontal className="w-3 h-3 text-[#00E5D1]" />
              <span>{aspectRatio}</span>
              <span className="text-zinc-500">·</span>
              <span>{canvasResolution}</span>
              <span className="text-zinc-500">·</span>
              <span>{fps}fps</span>
            </button>
          </Tooltip>
        )}

        {onChangeUiLocale && (
          <div
            role="group"
            aria-label="Interface language"
            className="flex items-center p-0.5 rounded-lg bg-[#0F1114] border border-[#2E3138]"
          >
            <button
              type="button"
              onClick={() => onChangeUiLocale('en')}
              aria-pressed={uiLocale === 'en'}
              data-testid="lang-en-btn"
              className={`h-6 px-1.5 rounded-md text-[10px] font-semibold cursor-pointer transition-colors ${
                uiLocale === 'en'
                  ? 'bg-[#22252B] text-[#00E5D1]'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => onChangeUiLocale('bn')}
              aria-pressed={uiLocale === 'bn'}
              data-testid="lang-bn-btn"
              className={`h-6 px-1.5 rounded-md text-[10px] font-semibold cursor-pointer transition-colors ${
                uiLocale === 'bn'
                  ? 'bg-[#22252B] text-[#00E5D1]'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              বাং
            </button>
          </div>
        )}

        <Tooltip label={copy.shortcuts} shortcut="?">
          <button
            type="button"
            onClick={onOpenShortcuts}
            aria-label="Keyboard shortcuts"
            className="tc-smooth-btn hidden sm:flex w-7 h-7 rounded-lg hover:bg-[#22252B] text-zinc-400 hover:text-white items-center justify-center cursor-pointer"
          >
            <Keyboard className="w-4 h-4 stroke-[1.7]" />
          </button>
        </Tooltip>

        <Tooltip label={copy.exportCta} shortcut="Ctrl+E">
          <button
            type="button"
            onClick={onOpenExport}
            aria-label="Export video"
            className="tc-smooth-btn h-7 px-3.5 rounded-lg bg-[#00E5D1] hover:bg-[#00CBB9] text-[#090B0E] font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
          >
            <Download className="w-3.5 h-3.5 stroke-[2.2]" />
            <span>{copy.exportCta}</span>
          </button>
        </Tooltip>
      </div>
    </header>
  );
});
