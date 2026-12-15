import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  FolderPlus,
  Layers,
  Pencil,
  Plus,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { ProjectDocument, StyleTemplate } from '../types/editor';
import { isShowcaseProject } from '../utils/showcaseProject';
import { formatTimecode } from '../utils/timecode';
import { getTimelineDuration } from '../utils/timeline';

interface ProjectsModalProps {
  isOpen: boolean;
  initialTab?: 'projects' | 'templates';
  projects: ProjectDocument[];
  activeProjectId: string;
  activeProject?: ProjectDocument;
  templates?: StyleTemplate[];
  onClose: () => void;
  onSelectProject: (id: string) => void;
  onCreateProject: (name: string) => void;
  onDuplicateProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onSaveTemplate?: (name: string) => void;
  onApplyTemplate?: (templateId: string) => void;
  onRenameTemplate?: (templateId: string, name: string) => void;
  onDeleteTemplate?: (templateId: string) => void;
  onSetDefaultTemplate?: (templateId: string | null) => void;
  onCreateProjectFromTemplate?: (templateId: string, projectName: string) => void;
}

export const ProjectsModal: React.FC<ProjectsModalProps> = ({
  isOpen,
  initialTab = 'projects',
  projects,
  activeProjectId,
  activeProject,
  templates = [],
  onClose,
  onSelectProject,
  onCreateProject,
  onDuplicateProject,
  onDeleteProject,
  onSaveTemplate,
  onApplyTemplate,
  onRenameTemplate,
  onDeleteTemplate,
  onSetDefaultTemplate,
  onCreateProjectFromTemplate,
}) => {
  const [tab, setTab] = useState<'projects' | 'templates'>(initialTab);
  const [newName, setNewName] = useState('');
  const [tplName, setTplName] = useState('');
  const [editingTplId, setEditingTplId] = useState<string | null>(null);
  const [editingTplName, setEditingTplName] = useState('');
  const [tplFeedback, setTplFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      setTplFeedback(null);
      setEditingTplId(null);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newName.trim() || `Cut ${projects.length + 1}`;
    onCreateProject(title);
    setNewName('');
    onClose();
  };

  const handleSaveTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveTemplate) return;
    const clean = tplName.trim() || `Style ${templates.length + 1}`;
    onSaveTemplate(clean);
    setTplName('');
    setTplFeedback(`Saved "${clean}" template.`);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="projects-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-lg bg-[#17191D] border border-[#2E3138] shadow-2xl overflow-hidden flex flex-col max-h-[85dvh]"
      >
        <div className="px-4 py-3 border-b border-[#2E3138] flex items-center justify-between gap-3">
          <div>
            <h2 id="projects-modal-title" className="text-sm font-semibold text-white">
              {tab === 'projects' ? 'Projects & Style Templates' : 'Reusable Style Templates'}
            </h2>
            <p className="text-xs text-zinc-400">
              {tab === 'projects'
                ? 'All edits and media stay stored privately in your browser.'
                : 'Caption font, colors, animation, canvas, ducking & export presets.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close projects dialog"
            className="w-8 h-8 flex items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-[#22252B] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Clean Segmented Tabs */}
        <div className="px-4 pt-3 pb-2 border-b border-[#2E3138] flex items-center gap-1 bg-[#0F1114]/60">
          <button
            type="button"
            onClick={() => setTab('projects')}
            className={`h-8 px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'projects'
                ? 'bg-[#22252B] text-white'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <FolderPlus className="w-3.5 h-3.5 text-[#00E5D1]" />
            <span>Projects ({projects.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('templates')}
            data-testid="tab-style-templates"
            className={`h-8 px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'templates'
                ? 'bg-[#22252B] text-white'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#00E5D1]" />
            <span>Style Templates ({templates.length})</span>
          </button>
        </div>

        {tab === 'projects' ? (
          <>
            <form onSubmit={handleCreate} className="p-4 border-b border-[#2E3138] flex items-center gap-2">
              <label htmlFor="new-project-title" className="sr-only">
                New project title
              </label>
              <input
                id="new-project-title"
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="New project name..."
                className="flex-1 h-9 px-3 rounded-lg bg-[#22252B] border border-[#2E3138] focus:border-[#00E5D1] text-xs text-white outline-none"
              />
              <button
                type="submit"
                className="h-9 px-3.5 rounded-lg bg-[#00E5D1] hover:bg-[#00CBB9] text-[#090B0E] font-semibold text-xs flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>New Project</span>
              </button>
            </form>

            <div className="flex-1 overflow-y-auto p-3 space-y-2 tc-scroll">
              {projects.length === 0 ? (
                <div className="py-8 text-center">
                  <FolderPlus className="w-8 h-8 text-zinc-400 mx-auto mb-2" />
                  <p className="text-xs text-zinc-400">No projects found</p>
                </div>
              ) : (
                projects.map((proj) => {
                  const isCurrent = proj.id === activeProjectId;
                  const dur = getTimelineDuration(proj.clips);
                  return (
                    <div
                      key={proj.id}
                      className={`p-3 rounded-lg border flex items-center justify-between gap-3 ${
                        isCurrent
                          ? 'bg-[#00E5D1]/10 border-[#00E5D1]/60'
                          : 'bg-[#22252B]/80 border-[#2E3138]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectProject(proj.id);
                          onClose();
                        }}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <p className="text-xs font-semibold text-white truncate flex items-center gap-1.5">
                          <span className="truncate">{proj.name}</span>
                          {isShowcaseProject(proj) && (
                            <span className="px-1.5 py-0.5 rounded bg-[#00E5D1]/15 border border-[#00E5D1]/40 text-[10px] font-medium text-[#00E5D1] shrink-0">
                              Demo
                            </span>
                          )}
                          {isCurrent && <span className="text-[#00E5D1] shrink-0">· Active</span>}
                        </p>
                        <p className="text-[11px] text-zinc-400 font-mono-num tabular-nums mt-0.5">
                          {proj.aspectRatio} · {formatTimecode(dur, false)} · {proj.clips.length} clips
                        </p>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onDuplicateProject(proj.id)}
                          aria-label={`Duplicate ${proj.name}`}
                          className="w-8 h-8 flex items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-[#2A2E36] cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        {projects.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onDeleteProject(proj.id)}
                            aria-label={`Delete ${proj.name}`}
                            className="w-8 h-8 flex items-center justify-center rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        ) : (
          <>
            <form
              onSubmit={handleSaveTemplate}
              className="p-4 border-b border-[#2E3138] space-y-2"
            >
              <div className="flex items-center gap-2">
                <label htmlFor="new-template-title" className="sr-only">
                  Style template name
                </label>
                <input
                  id="new-template-title"
                  type="text"
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                  placeholder="Template name (e.g. Bangla Reels Dark)..."
                  className="flex-1 h-9 px-3 rounded-lg bg-[#22252B] border border-[#2E3138] focus:border-[#00E5D1] text-xs text-white outline-none"
                />
                <button
                  type="submit"
                  className="h-9 px-3.5 rounded-lg bg-[#00E5D1] hover:bg-[#00CBB9] text-[#090B0E] font-semibold text-xs flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Save Current Style</span>
                </button>
              </div>
              {activeProject && (
                <p className="text-[11px] text-zinc-400 truncate">
                  Captures from <span className="text-zinc-200 font-medium">{activeProject.name}</span>: caption font & animation, colors, {activeProject.aspectRatio} canvas, ducking & export preset.
                </p>
              )}
              {tplFeedback && (
                <p className="text-[11px] text-[#00E5D1] font-medium">{tplFeedback}</p>
              )}
            </form>

            <div className="flex-1 overflow-y-auto p-3 space-y-2 tc-scroll">
              {templates.length === 0 ? (
                <div className="py-8 text-center space-y-1.5">
                  <Layers className="w-8 h-8 text-zinc-500 mx-auto" />
                  <p className="text-xs text-zinc-300 font-medium">No saved style templates yet</p>
                  <p className="text-[11px] text-zinc-400">
                    Style captions, canvas, ducking & export settings, then click Save Current Style above.
                  </p>
                </div>
              ) : (
                templates.map((tpl) => {
                  const isEditing = editingTplId === tpl.id;
                  return (
                    <div
                      key={tpl.id}
                      data-testid={`style-template-card-${tpl.id}`}
                      className={`p-3 rounded-lg border space-y-2 ${
                        tpl.isDefault
                          ? 'bg-[#00E5D1]/10 border-[#00E5D1]/50'
                          : 'bg-[#22252B]/80 border-[#2E3138]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          {isEditing ? (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                const next = editingTplName.trim();
                                if (next && onRenameTemplate) {
                                  onRenameTemplate(tpl.id, next);
                                }
                                setEditingTplId(null);
                              }}
                              className="flex items-center gap-1.5"
                            >
                              <input
                                type="text"
                                aria-label="Rename template"
                                value={editingTplName}
                                onChange={(e) => setEditingTplName(e.target.value)}
                                autoFocus
                                className="h-7 px-2 rounded-lg bg-[#0F1114] border border-[#00E5D1] text-xs text-white outline-none flex-1 min-w-0"
                              />
                              <button
                                type="submit"
                                aria-label="Save template name"
                                className="h-7 w-7 rounded-lg bg-[#00E5D1] text-[#090B0E] flex items-center justify-center cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            </form>
                          ) : (
                            <p className="text-xs font-semibold text-white truncate">
                              {tpl.name}
                              {tpl.isDefault ? ' · Default for new projects' : ''}
                            </p>
                          )}
                          <p className="text-[11px] text-zinc-400 font-mono-num mt-0.5 truncate">
                            {tpl.captionStyle.fontFamily} · {tpl.captionStyle.animation} · {tpl.canvas.aspectRatio} · {tpl.exportSettings.resolution} {tpl.exportSettings.fps}fps · Duck {tpl.ducking.enabled ? `-${Math.round(tpl.ducking.amount * 100)}%` : 'Off'}
                          </p>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {onSetDefaultTemplate && (
                            <button
                              type="button"
                              onClick={() => onSetDefaultTemplate(tpl.isDefault ? null : tpl.id)}
                              title={
                                tpl.isDefault
                                  ? 'Clear default for new projects'
                                  : 'Use as default for new projects'
                              }
                              aria-label={
                                tpl.isDefault
                                  ? `Unset ${tpl.name} as default`
                                  : `Set ${tpl.name} as default`
                              }
                              className={`h-7 px-2 rounded-lg text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors ${
                                tpl.isDefault
                                  ? 'bg-[#00E5D1]/20 text-[#00E5D1] border border-[#00E5D1]/50'
                                  : 'bg-[#17191D] text-zinc-400 hover:text-white border border-[#2E3138]'
                              }`}
                            >
                              <Star className={`w-3 h-3 ${tpl.isDefault ? 'fill-current' : ''}`} />
                              <span>Default</span>
                            </button>
                          )}
                          {onRenameTemplate && !isEditing && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTplId(tpl.id);
                                setEditingTplName(tpl.name);
                              }}
                              aria-label={`Rename ${tpl.name}`}
                              className="w-7 h-7 flex items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-[#2A2E36] cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {onDeleteTemplate && (
                            <button
                              type="button"
                              onClick={() => onDeleteTemplate(tpl.id)}
                              aria-label={`Delete ${tpl.name}`}
                              className="w-7 h-7 flex items-center justify-center rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#2E3138]">
                        <span className="text-[10px] text-zinc-400">
                          Applying preserves all media & clips
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {onApplyTemplate && (
                            <button
                              type="button"
                              onClick={() => {
                                onApplyTemplate(tpl.id);
                                setTplFeedback(`Applied "${tpl.name}" (all media preserved).`);
                              }}
                              className="h-7 px-2.5 rounded-lg bg-[#17191D] hover:bg-[#2A2E36] border border-[#2E3138] text-[11px] font-medium text-white cursor-pointer"
                            >
                              Apply Style
                            </button>
                          )}
                          {onCreateProjectFromTemplate && (
                            <button
                              type="button"
                              onClick={() => {
                                onCreateProjectFromTemplate(
                                  tpl.id,
                                  `${tpl.name} · Cut ${projects.length + 1}`
                                );
                                onClose();
                              }}
                              className="h-7 px-2.5 rounded-lg bg-[#00E5D1] hover:bg-[#00CBB9] text-[11px] font-semibold text-[#090B0E] cursor-pointer"
                            >
                              New Project from Template
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

