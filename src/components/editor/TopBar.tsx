import {
  CheckCircle2,
  ChevronDown,
  Download,
  HelpCircle,
  PanelRight,
  Save,
  Settings,
} from 'lucide-react';
import React, {useState} from 'react';
import {exportProjectBackup} from '../../db/database';
import {useEditorStore} from '../../store/editorStore';
import type {PreviewQuality} from '../../types/editor';
import {PWAInstallButton} from '../pwa/PWAInstallButton';

interface TopBarProps {
  onOpenExport: () => void;
  onOpenSettings: () => void;
  onOpenHelp: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  onOpenExport,
  onOpenSettings,
  onOpenHelp,
}) => {
  const project = useEditorStore((s) => s.project);
  const saveStatus = useEditorStore((s) => s.saveStatus);
  const lastSavedAt = useEditorStore((s) => s.lastSavedAt);
  const previewQuality = useEditorStore((s) => s.previewQuality);
  const inspectorOpen = useEditorStore((s) => s.inspectorOpen);
  const showSafeAreas = useEditorStore((s) => s.showSafeAreas);
  const magneticSnap = useEditorStore((s) => s.magneticSnap);

  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const saveNow = useEditorStore((s) => s.saveNow);
  const updateProjectMeta = useEditorStore((s) => s.updateProjectMeta);
  const closeProjectToDashboard = useEditorStore((s) => s.closeProjectToDashboard);
  const setPreviewQuality = useEditorStore((s) => s.setPreviewQuality);
  const setInspectorOpen = useEditorStore((s) => s.setInspectorOpen);
  const setShowSafeAreas = useEditorStore((s) => s.setShowSafeAreas);
  const setMagneticSnap = useEditorStore((s) => s.setMagneticSnap);
  const splitClipAtPlayhead = useEditorStore((s) => s.splitClipAtPlayhead);
  const deleteSelectedClips = useEditorStore((s) => s.deleteSelectedClips);
  const copySelectedClips = useEditorStore((s) => s.copySelectedClips);
  const pasteClipsAtPlayhead = useEditorStore((s) => s.pasteClipsAtPlayhead);
  const duplicateSelectedClips = useEditorStore((s) => s.duplicateSelectedClips);
  const pushToast = useEditorStore((s) => s.pushToast);

  const [openMenu, setOpenMenu] = useState<'file' | 'edit' | 'view' | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleInput, setTitleInput] = useState('');

  if (!project) return null;

  const savedTimeLabel = lastSavedAt
    ? new Date(lastSavedAt).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})
    : '';

  const handleDownloadBackup = async () => {
    setOpenMenu(null);
    await saveNow();
    const blob = await exportProjectBackup(project.id);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.replace(/[^a-z0-9_-]+/gi, '_')}.touchcut.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast({type: 'success', title: 'Project backup saved'});
  };

  return (
    <header className="h-12 shrink-0 border-b border-gray-800 bg-[#13151C] px-4 flex items-center justify-between gap-4 select-none">
      {/* Left: Brand + Menus + Autosave */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={() => void closeProjectToDashboard()}
          title="Back to Projects"
          className="flex items-center gap-2 rounded-md px-2 py-1 hover:bg-[#1B1E29] transition-colors shrink-0 cursor-pointer"
        >
          <img src="/icon.svg" alt="TOUCH CUT" className="w-5 h-5 rounded-md" />
          <span className="font-display text-sm font-semibold tracking-tight text-gray-200 whitespace-nowrap">
            TOUCH CUT
          </span>
        </button>

        <nav className="relative hidden md:flex items-center gap-1 text-xs text-gray-400">
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'file' ? null : 'file')}
              className={`px-2.5 py-1 rounded-md hover:bg-[#1B1E29] hover:text-gray-200 transition-colors cursor-pointer ${
                openMenu === 'file' ? 'bg-[#1B1E29] text-white' : ''
              }`}
            >
              File
            </button>
            {openMenu === 'file' && (
              <div
                onMouseLeave={() => setOpenMenu(null)}
                className="absolute left-0 top-8 z-50 w-44 rounded-md border border-gray-700/80 bg-[#222634] py-1 shadow-2xl text-xs text-gray-200"
              >
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    void saveNow();
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#2C3142] cursor-pointer"
                >
                  Save Project
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadBackup()}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#2C3142] flex items-center gap-2 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-gray-400" />
                  <span>Export Backup</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenExport();
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#2C3142] cursor-pointer"
                >
                  Export Video...
                </button>
                <div className="my-1 border-t border-gray-700/70" />
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    void closeProjectToDashboard();
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#2C3142] cursor-pointer"
                >
                  Back to Home
                </button>
              </div>
            )}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'edit' ? null : 'edit')}
              className={`px-2.5 py-1 rounded-md hover:bg-[#1B1E29] hover:text-gray-200 transition-colors cursor-pointer ${
                openMenu === 'edit' ? 'bg-[#1B1E29] text-white' : ''
              }`}
            >
              Edit
            </button>
            {openMenu === 'edit' && (
              <div
                onMouseLeave={() => setOpenMenu(null)}
                className="absolute left-0 top-8 z-50 w-52 rounded-md border border-gray-700/80 bg-[#222634] py-1 shadow-2xl text-xs text-gray-200"
              >
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    undo();
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#2C3142] flex justify-between cursor-pointer"
                >
                  <span>Undo</span>
                  <span className="text-gray-400 font-mono-tabular">Ctrl+Z</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    redo();
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#2C3142] flex justify-between cursor-pointer"
                >
                  <span>Redo</span>
                  <span className="text-gray-400 font-mono-tabular">Ctrl+Shift+Z</span>
                </button>
                <div className="my-1 border-t border-gray-700/70" />
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    splitClipAtPlayhead();
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#2C3142] flex justify-between cursor-pointer"
                >
                  <span>Split</span>
                  <span className="text-gray-400 font-mono-tabular">S</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    copySelectedClips();
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#2C3142] flex justify-between cursor-pointer"
                >
                  <span>Copy</span>
                  <span className="text-gray-400 font-mono-tabular">Ctrl+C</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    pasteClipsAtPlayhead();
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#2C3142] flex justify-between cursor-pointer"
                >
                  <span>Paste</span>
                  <span className="text-gray-400 font-mono-tabular">Ctrl+V</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    duplicateSelectedClips();
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#2C3142] flex justify-between cursor-pointer"
                >
                  <span>Duplicate</span>
                  <span className="text-gray-400 font-mono-tabular">Ctrl+D</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    deleteSelectedClips(true);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#2C3142] flex justify-between cursor-pointer"
                >
                  <span>Ripple Delete</span>
                  <span className="text-gray-400 font-mono-tabular">Shift+Del</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    deleteSelectedClips(false);
                  }}
                  className="w-full px-3 py-1.5 text-left text-rose-400 hover:bg-rose-500/10 flex justify-between cursor-pointer"
                >
                  <span>Delete</span>
                  <span className="text-gray-400 font-mono-tabular">Del</span>
                </button>
              </div>
            )}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'view' ? null : 'view')}
              className={`px-2.5 py-1 rounded-md hover:bg-[#1B1E29] hover:text-gray-200 transition-colors cursor-pointer ${
                openMenu === 'view' ? 'bg-[#1B1E29] text-white' : ''
              }`}
            >
              View
            </button>
            {openMenu === 'view' && (
              <div
                onMouseLeave={() => setOpenMenu(null)}
                className="absolute left-0 top-8 z-50 w-48 rounded-md border border-gray-700/80 bg-[#222634] py-1 shadow-2xl text-xs text-gray-200"
              >
                <button
                  type="button"
                  onClick={() => {
                    setInspectorOpen(!inspectorOpen);
                    setOpenMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#2C3142] flex justify-between cursor-pointer"
                >
                  <span>Details Panel</span>
                  <span className="text-[#9E93ED]">{inspectorOpen ? 'On' : 'Off'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowSafeAreas(!showSafeAreas);
                    setOpenMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#2C3142] flex justify-between cursor-pointer"
                >
                  <span>Safe Area Guides</span>
                  <span className="text-[#9E93ED]">{showSafeAreas ? 'On' : 'Off'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMagneticSnap(!magneticSnap);
                    setOpenMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#2C3142] flex justify-between cursor-pointer"
                >
                  <span>Snapping</span>
                  <span className="text-[#9E93ED]">{magneticSnap ? 'On' : 'Off'}</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenHelp}
            className="px-2.5 py-1 rounded-md hover:bg-[#1B1E29] hover:text-gray-200 transition-colors cursor-pointer"
          >
            Help
          </button>
        </nav>

        <button
          type="button"
          onClick={() => void saveNow()}
          title="Save now"
          className="hidden lg:flex items-center gap-1.5 text-xs text-gray-400 hover:text-gray-200 transition-colors px-2 py-1 rounded-md hover:bg-[#1B1E29] cursor-pointer whitespace-nowrap"
        >
          {saveStatus === 'saving' ? (
            <Save className="w-3.5 h-3.5 text-[#9E93ED] animate-spin" />
          ) : (
            <CheckCircle2
              className={`w-3.5 h-3.5 ${
                saveStatus === 'saved'
                  ? 'text-emerald-400'
                  : saveStatus === 'error'
                  ? 'text-rose-400'
                  : 'text-amber-400'
              }`}
            />
          )}
          <span>
            {saveStatus === 'saving'
              ? 'Saving...'
              : saveStatus === 'unsaved'
              ? 'Unsaved'
              : `Autosaved ${savedTimeLabel}`}
          </span>
        </button>
      </div>

      {/* Center: Project Name */}
      <div className="flex items-center justify-center min-w-0">
        {editingTitle ? (
          <input
            autoFocus
            value={titleInput}
            onChange={(e) => setTitleInput(e.target.value)}
            onBlur={() => {
              const t = titleInput.trim();
              if (t) updateProjectMeta({name: t});
              setEditingTitle(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                const t = titleInput.trim();
                if (t) updateProjectMeta({name: t});
                setEditingTitle(false);
              }
              if (e.key === 'Escape') setEditingTitle(false);
            }}
            className="w-48 rounded-md border border-[#7C6EE6] bg-[#1B1E29] px-2.5 py-1 text-center text-xs font-medium text-gray-200 focus:outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setTitleInput(project.name);
              setEditingTitle(true);
            }}
            title="Rename project"
            className="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-gray-200 hover:bg-[#1B1E29] transition-colors truncate max-w-[220px] cursor-pointer"
          >
            <span className="truncate">{project.name}</span>
            <ChevronDown className="w-3.5 h-3.5 text-gray-400 shrink-0" />
          </button>
        )}
      </div>

      {/* Right: Quality, Inspector toggle, Settings, Export */}
      <div className="flex items-center gap-2 shrink-0">
        <select
          value={previewQuality}
          onChange={(e) => setPreviewQuality(e.target.value as PreviewQuality)}
          title="Playback Quality"
          className="h-8 rounded-md border border-gray-800 bg-[#1B1E29] px-2.5 text-xs font-medium text-gray-200 focus:border-[#7C6EE6] focus:outline-none cursor-pointer"
        >
          <option value="full">Quality: Full</option>
          <option value="half">Quality: 1/2</option>
          <option value="quarter">Quality: 1/4</option>
        </select>

        <button
          type="button"
          onClick={() => setInspectorOpen(!inspectorOpen)}
          title={inspectorOpen ? 'Hide Details Panel' : 'Show Details Panel'}
          className={`h-8 w-8 rounded-md flex items-center justify-center border transition-colors cursor-pointer ${
            inspectorOpen
              ? 'border-[#7C6EE6]/50 bg-[#7C6EE6]/18 text-[#B5ABFA]'
              : 'border-transparent text-gray-400 hover:bg-[#1B1E29] hover:text-gray-200'
          }`}
        >
          <PanelRight className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          title="Settings & Shortcuts"
          className="h-8 w-8 rounded-md flex items-center justify-center text-gray-400 hover:bg-[#1B1E29] hover:text-gray-200 transition-colors cursor-pointer"
        >
          <Settings className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onOpenHelp}
          title="Help & Shortcuts"
          className="h-8 w-8 rounded-md items-center justify-center text-gray-400 hover:bg-[#1B1E29] hover:text-gray-200 transition-colors cursor-pointer hidden xl:inline-flex"
        >
          <HelpCircle className="w-4 h-4" />
        </button>

        <div className="hidden xl:block">
          <PWAInstallButton compact />
        </div>

        <button
          type="button"
          onClick={onOpenExport}
          className="h-8 rounded-md bg-gradient-to-b from-[#8A7DF0] to-[#7163DC] px-4 text-xs font-semibold text-white border border-white/15 shadow-sm shadow-[#7C6EE6]/30 hover:from-[#9589F5] hover:to-[#7C6EE6] active:translate-y-px transition-all whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export</span>
        </button>
      </div>
    </header>
  );
};
