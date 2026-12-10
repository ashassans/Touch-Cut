import React, { useEffect, useState } from 'react';
import { Copy, FolderPlus, Plus, Trash2, X } from 'lucide-react';
import type { ProjectDocument } from '../types/editor';
import { formatTimecode } from '../utils/timecode';
import { getTimelineDuration } from '../utils/timeline';

interface ProjectsModalProps {
  isOpen: boolean;
  projects: ProjectDocument[];
  activeProjectId: string;
  onClose: () => void;
  onSelectProject: (id: string) => void;
  onCreateProject: (name: string) => void;
  onDuplicateProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
}

export const ProjectsModal: React.FC<ProjectsModalProps> = ({
  isOpen,
  projects,
  activeProjectId,
  onClose,
  onSelectProject,
  onCreateProject,
  onDuplicateProject,
  onDeleteProject,
}) => {
  const [newName, setNewName] = useState('');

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
        className="w-full max-w-lg rounded-lg bg-zinc-900 border border-zinc-800 shadow-2xl overflow-hidden flex flex-col max-h-[85dvh]"
      >
        <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
          <div>
            <h2 id="projects-modal-title" className="text-sm font-semibold text-zinc-200">
              Local Projects (IndexedDB)
            </h2>
            <p className="text-xs text-zinc-400">
              All edits and media stay stored privately in your browser.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close projects dialog"
            className="w-8 h-8 flex items-center justify-center rounded-md text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleCreate} className="p-4 border-b border-zinc-800 flex items-center gap-2">
          <label htmlFor="new-project-title" className="sr-only">
            New project title
          </label>
          <input
            id="new-project-title"
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New project name..."
            className="flex-1 h-9 px-3 rounded-md bg-zinc-950 border border-zinc-800 focus:border-blue-500 text-xs text-zinc-100 outline-none"
          />
          <button
            type="submit"
            className="h-9 px-3.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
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
                      ? 'bg-blue-500/10 border-blue-500/50'
                      : 'bg-zinc-800/70 border-zinc-800'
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
                    <p className="text-xs font-semibold text-zinc-200 truncate">
                      {proj.name} {isCurrent ? '· Active' : ''}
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
                      className="w-8 h-8 flex items-center justify-center rounded-md text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {projects.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteProject(proj.id)}
                        aria-label={`Delete ${proj.name}`}
                        className="w-8 h-8 flex items-center justify-center rounded-md text-zinc-400 hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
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
      </div>
    </div>
  );
};
