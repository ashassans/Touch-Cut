import {
  Copy,
  Download,
  Film,
  FolderOpen,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';
import {
  db,
  deleteProjectInDb,
  duplicateProjectInDb,
  exportProjectBackup,
  restoreProjectBackup,
} from '../../db/database';
import {useEditorStore} from '../../store/editorStore';
import type {AspectRatioPreset, FrameRateOption, Project} from '../../types/editor';
import {FPS_OPTIONS, RESOLUTION_PRESETS} from '../../utils/presets';
import {formatRelativeDate} from '../../utils/timecode';
import {PWAInstallButton} from '../pwa/PWAInstallButton';

export const ProjectDashboard: React.FC = () => {
  const createAndOpenProject = useEditorStore((s) => s.createAndOpenProject);
  const openProject = useEditorStore((s) => s.openProject);
  const refreshStorageQuota = useEditorStore((s) => s.refreshStorageQuota);
  const pushToast = useEditorStore((s) => s.pushToast);
  const openConfirm = useEditorStore((s) => s.openConfirm);

  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'updatedAt' | 'name'>('updatedAt');

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState('Untitled Project');
  const [selectedPreset, setSelectedPreset] = useState<AspectRatioPreset>('16:9');
  const [customWidth, setCustomWidth] = useState(1920);
  const [customHeight, setCustomHeight] = useState(1080);
  const [selectedFps, setSelectedFps] = useState<FrameRateOption>(30);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);

  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const loadProjects = async () => {
    setLoading(true);
    try {
      const list = await db.projects.orderBy('updatedAt').reverse().toArray();
      setProjects(list);
      await refreshStorageQuota();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProjects();
  }, []);

  const handlePresetPick = (id: AspectRatioPreset) => {
    setSelectedPreset(id);
    const found = RESOLUTION_PRESETS.find((p) => p.id === id);
    if (found && id !== 'custom') {
      setCustomWidth(found.width);
      setCustomHeight(found.height);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const w = Math.max(320, Math.min(3840, Number(customWidth) || 1920));
    const h = Math.max(320, Math.min(3840, Number(customHeight) || 1080));
    await createAndOpenProject({
      name: newName,
      width: w % 2 === 0 ? w : w + 1,
      height: h % 2 === 0 ? h : h + 1,
      fps: selectedFps,
      aspectRatio: selectedPreset,
    });
  };

  const handleRenameSubmit = async (id: string) => {
    const trimmed = renameText.trim();
    if (trimmed) {
      await db.projects.update(id, {name: trimmed, updatedAt: Date.now()});
      await loadProjects();
    }
    setRenamingId(null);
  };

  const handleDuplicate = async (id: string) => {
    setMenuOpenId(null);
    await duplicateProjectInDb(id);
    await loadProjects();
    pushToast({type: 'success', title: 'Project duplicated'});
  };

  const handleDelete = (proj: Project) => {
    setMenuOpenId(null);
    openConfirm({
      title: `Delete "${proj.name}"?`,
      message: 'This permanently removes the project and its timeline clips.',
      confirmLabel: 'Delete Project',
      destructive: true,
      onConfirm: async () => {
        await deleteProjectInDb(proj.id);
        await loadProjects();
        pushToast({type: 'info', title: `Deleted "${proj.name}"`});
      },
    });
  };

  const handleBackup = async (proj: Project) => {
    setMenuOpenId(null);
    try {
      const blob = await exportProjectBackup(proj.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${proj.name.replace(/[^a-z0-9_-]+/gi, '_')}.touchcut.json`;
      a.click();
      URL.revokeObjectURL(url);
      pushToast({type: 'success', title: 'Project backup saved'});
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Backup failed',
        description: err instanceof Error ? err.message : 'Unable to export backup.',
      });
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const restored = await restoreProjectBackup(file);
      await loadProjects();
      pushToast({type: 'success', title: `Restored "${restored.name}"`});
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Restore failed',
        description: err instanceof Error ? err.message : 'Invalid backup file.',
      });
    }
  };

  const filtered = projects
    .filter((p) => p.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => (sortBy === 'name' ? a.name.localeCompare(b.name) : b.updatedAt - a.updatedAt));

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0B0C10] text-[#F3F4F8] overflow-hidden">
      {/* Top Bar */}
      <header className="h-14 shrink-0 border-b border-[#222432] bg-[#12131A] px-6 flex items-center justify-between gap-8">
        <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
          <img src="/icon.svg" alt="TOUCH CUT" className="w-7 h-7 rounded-lg" />
          <span className="font-display text-base font-bold tracking-tight text-[#F3F4F8]">
            TOUCH CUT
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <PWAInstallButton />
          <input
            ref={restoreInputRef}
            type="file"
            accept=".json,.touchcut.json"
            onChange={handleRestoreFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => restoreInputRef.current?.click()}
            className="flex items-center gap-2 rounded-lg border border-[#2B2E3E] bg-[#181922] px-3.5 py-2 text-xs font-medium text-[#F3F4F8] hover:border-[#6D5DFB] hover:bg-[#1F212D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-[#989CB0]" />
            Import Backup
          </button>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="flex items-center gap-2 rounded-lg bg-[#6D5DFB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7E6FFF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Project
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto px-6 py-7">
        <div className="mx-auto max-w-6xl space-y-7">
          {/* CapCut-style Create Action Banner */}
          <section className="rounded-xl border border-[#232534] bg-[#12131A] p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="flex items-center gap-4 group cursor-pointer text-left"
            >
              <div className="w-12 h-12 rounded-xl bg-[#6D5DFB] group-hover:bg-[#7E6FFF] flex items-center justify-center text-white transition-colors shrink-0">
                <Plus className="w-6 h-6" />
              </div>
              <div>
                <h1 className="font-display text-lg font-bold text-[#F3F4F8]">Create Project</h1>
                <p className="text-xs text-[#989CB0]">Create. Edit. Perfect.</p>
              </div>
            </button>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {RESOLUTION_PRESETS.slice(0, 3).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    void createAndOpenProject({
                      name: `Untitled ${preset.id}`,
                      width: preset.width,
                      height: preset.height,
                      fps: 30,
                      aspectRatio: preset.id,
                    });
                  }}
                  className="rounded-lg border border-[#2A2D3D] bg-[#181922] px-3.5 py-2 text-left hover:border-[#6D5DFB] hover:bg-[#1E202C] transition-colors cursor-pointer"
                >
                  <div className="text-xs font-semibold text-[#F3F4F8]">{preset.id}</div>
                  <div className="text-[11px] text-[#84889E] font-mono-tabular">
                    {preset.width}×{preset.height}
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* Projects Grid */}
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <h2 className="font-display text-base font-semibold text-[#F3F4F8]">Projects</h2>
                <span className="text-xs text-[#686C80] font-mono-tabular">{projects.length}</span>
              </div>

              <div className="flex items-center gap-3">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#686C80] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search projects..."
                    className="w-52 rounded-lg border border-[#262836] bg-[#12131A] pl-8 pr-3 py-1.5 text-xs text-[#F3F4F8] placeholder:text-[#686C80] focus:border-[#6D5DFB] focus:outline-none"
                  />
                </div>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'updatedAt' | 'name')}
                  className="rounded-lg border border-[#262836] bg-[#12131A] px-3 py-1.5 text-xs text-[#F3F4F8] focus:border-[#6D5DFB] focus:outline-none cursor-pointer"
                >
                  <option value="updatedAt">Last Modified</option>
                  <option value="name">Name</option>
                </select>
              </div>
            </div>

            {loading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-52 rounded-xl border border-[#222432] bg-[#12131A] animate-pulse" />
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#2B2E3E] bg-[#12131A]/60 py-14 px-6 text-center">
                <Film className="w-9 h-9 text-[#6D5DFB] mx-auto mb-2.5 opacity-85" />
                <p className="text-sm font-semibold text-[#F3F4F8]">
                  {projects.length === 0 ? 'No projects yet' : 'No matching projects'}
                </p>
                {projects.length === 0 && (
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(true)}
                    className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#6D5DFB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7E6FFF] transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    New Project
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filtered.map((proj) => (
                  <div
                    key={proj.id}
                    className="group relative rounded-xl border border-[#232534] bg-[#12131A] hover:border-[#6D5DFB]/70 transition-colors overflow-hidden flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => void openProject(proj.id)}
                      className="relative aspect-video w-full bg-[#0E0F15] overflow-hidden cursor-pointer flex items-center justify-center"
                    >
                      {proj.thumbnailDataUrl ? (
                        <img
                          src={proj.thumbnailDataUrl}
                          alt={proj.name}
                          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                        />
                      ) : (
                        <div className="flex flex-col items-center gap-1.5 text-[#686C80]">
                          <Film className="w-7 h-7 opacity-60" />
                          <span className="text-[11px] font-mono-tabular">
                            {proj.width}×{proj.height}
                          </span>
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-start p-3">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                          <FolderOpen className="w-3.5 h-3.5" />
                          Open
                        </span>
                      </div>
                    </button>

                    <div className="p-3.5 flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        {renamingId === proj.id ? (
                          <input
                            autoFocus
                            value={renameText}
                            onChange={(e) => setRenameText(e.target.value)}
                            onBlur={() => void handleRenameSubmit(proj.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleRenameSubmit(proj.id);
                              if (e.key === 'Escape') setRenamingId(null);
                            }}
                            className="w-full rounded border border-[#6D5DFB] bg-[#0B0C10] px-2 py-1 text-sm text-[#F3F4F8] focus:outline-none"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => void openProject(proj.id)}
                            className="block w-full text-left text-sm font-semibold text-[#F3F4F8] truncate hover:text-[#7E6FFF] cursor-pointer"
                          >
                            {proj.name}
                          </button>
                        )}
                        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#84889E] font-mono-tabular">
                          <span>{proj.width}×{proj.height}</span>
                          <span aria-hidden="true">·</span>
                          <span>{proj.fps} FPS</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-sans">{formatRelativeDate(proj.updatedAt)}</span>
                        </div>
                      </div>

                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setMenuOpenId(menuOpenId === proj.id ? null : proj.id)}
                          className="rounded-lg p-1.5 text-[#989CB0] hover:bg-[#1F212D] hover:text-white cursor-pointer"
                          title="Project options"
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>

                        {menuOpenId === proj.id && (
                          <div
                            onMouseLeave={() => setMenuOpenId(null)}
                            className="absolute right-0 bottom-8 z-30 w-44 rounded-lg border border-[#2C2F40] bg-[#181922] py-1 shadow-xl"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingId(proj.id);
                                setRenameText(proj.name);
                                setMenuOpenId(null);
                              }}
                              className="w-full px-3 py-1.5 text-left text-xs text-[#F3F4F8] hover:bg-[#232534] flex items-center gap-2 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5 text-[#989CB0]" />
                              Rename
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDuplicate(proj.id)}
                              className="w-full px-3 py-1.5 text-left text-xs text-[#F3F4F8] hover:bg-[#232534] flex items-center gap-2 cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5 text-[#989CB0]" />
                              Duplicate
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleBackup(proj)}
                              className="w-full px-3 py-1.5 text-left text-xs text-[#F3F4F8] hover:bg-[#232534] flex items-center gap-2 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5 text-[#989CB0]" />
                              Export Backup
                            </button>
                            <div className="my-1 border-t border-[#262836]" />
                            <button
                              type="button"
                              onClick={() => handleDelete(proj)}
                              className="w-full px-3 py-1.5 text-left text-xs text-rose-400 hover:bg-rose-500/10 flex items-center gap-2 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>

      {/* New Project Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-lg rounded-xl border border-[#2B2E3E] bg-[#12131A] p-6 shadow-2xl space-y-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#F3F4F8]">New Project</h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-xs text-[#989CB0] hover:text-white cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#989CB0]">Project Name</label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Untitled Project"
                className="w-full rounded-lg border border-[#2A2D3D] bg-[#0B0C10] px-3 py-2 text-sm text-[#F3F4F8] focus:border-[#6D5DFB] focus:outline-none"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-[#989CB0]">Aspect Ratio</label>
              <div className="grid grid-cols-2 gap-2.5">
                {RESOLUTION_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handlePresetPick(preset.id)}
                    className={`rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                      selectedPreset === preset.id
                        ? 'border-[#6D5DFB] bg-[#6D5DFB]/15'
                        : 'border-[#262836] bg-[#181922] hover:border-[#393C52]'
                    }`}
                  >
                    <div className="text-xs font-semibold text-[#F3F4F8]">{preset.label}</div>
                    <div className="mt-0.5 text-[11px] text-[#989CB0]">{preset.subtitle}</div>
                  </button>
                ))}
              </div>
            </div>

            {selectedPreset === 'custom' && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs text-[#989CB0]">Width (px)</label>
                  <input
                    type="number"
                    min={320}
                    max={3840}
                    step={2}
                    value={customWidth}
                    onChange={(e) => setCustomWidth(Number(e.target.value))}
                    className="w-full rounded-lg border border-[#2A2D3D] bg-[#0B0C10] px-3 py-1.5 text-sm font-mono-tabular text-[#F3F4F8]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs text-[#989CB0]">Height (px)</label>
                  <input
                    type="number"
                    min={320}
                    max={3840}
                    step={2}
                    value={customHeight}
                    onChange={(e) => setCustomHeight(Number(e.target.value))}
                    className="w-full rounded-lg border border-[#2A2D3D] bg-[#0B0C10] px-3 py-1.5 text-sm font-mono-tabular text-[#F3F4F8]"
                  />
                </div>
              </div>
            )}

            <div className="space-y-2">
              <label className="block text-xs font-medium text-[#989CB0]">Frame Rate</label>
              <div className="flex items-center gap-2">
                {FPS_OPTIONS.map((fps) => (
                  <button
                    key={fps}
                    type="button"
                    onClick={() => setSelectedFps(fps)}
                    className={`flex-1 rounded-lg border py-2 text-xs font-mono-tabular font-medium transition-colors cursor-pointer ${
                      selectedFps === fps
                        ? 'border-[#6D5DFB] bg-[#6D5DFB]/20 text-white'
                        : 'border-[#262836] bg-[#181922] text-[#989CB0] hover:text-white'
                    }`}
                  >
                    {fps} FPS
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-lg border border-[#2C2F40] bg-[#181922] px-4 py-2 text-xs font-medium text-[#F3F4F8] hover:bg-[#1F212D] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#6D5DFB] px-5 py-2 text-xs font-semibold text-white hover:bg-[#7E6FFF] cursor-pointer"
              >
                Create Project
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
