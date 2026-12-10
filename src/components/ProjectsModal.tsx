import React, { useState } from 'react';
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
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg rounded-lg bg-[#18181B] border border-[#2C2C31] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-4 py-3 border-b border-[#2C2C31] flex items-center justify-between">
          <div>
            <h2 id="projects-modal-title" className="text-[13px] font-semibold text-[#F2F2F3]">
              Local Projects (IndexedDB)
            </h2>
            <p className="text-[11px] text-[#A0A0A8]">
              All edits and media stay stored privately in your browser.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close projects dialog"
            className="w-8 h-8 flex items-center justify-center rounded-md text-[#A0A0A8] hover:text-[#F2F2F3] hover:bg-[#222226] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleCreate} className="p-4 border-b border-[#2C2C31] flex items-center gap-2">
          <label htmlFor="new-project-title" className="sr-only">
            New project title
          </label>
          <input
            id="new-project-title"
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New project name..."
            className="flex-1 h-9 px-3 rounded-md bg-[#0F0F11] border border-[#2C2C31] focus:border-[#19D3E0] text-[12px] text-[#F2F2F3] outline-none"
          />
          <button
            type="submit"
            className="h-9 px-3.5 rounded-md bg-[#19D3E0] hover:bg-[#3CE1EC] text-[#0F0F11] font-semibold text-[12px] flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Project</span>
          </button>
        </form>

        <div className="flex-1 overflow-y-auto p-3 space-y-2 tc-scroll">
          {projects.length === 0 ? (
            <div className="py-8 text-center">
              <FolderPlus className="w-8 h-8 text-[#A0A0A8] mx-auto mb-2" />
              <p className="text-[12px] text-[#A0A0A8]">No projects found</p>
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
                      ? 'bg-[#19D3E0]/10 border-[#19D3E0]/50'
                      : 'bg-[#222226] border-[#2C2C31]'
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
                    <p className="text-[12px] font-semibold text-[#F2F2F3] truncate">
                      {proj.name} {isCurrent ? '· Active' : ''}
                    </p>
                    <p className="text-[11px] text-[#A0A0A8] font-mono-num tabular-nums mt-0.5">
                      {proj.aspectRatio} · {formatTimecode(dur, false)} · {proj.clips.length} clips
                    </p>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onDuplicateProject(proj.id)}
                      aria-label={`Duplicate ${proj.name}`}
                      className="w-8 h-8 flex items-center justify-center rounded-md text-[#A0A0A8] hover:text-[#F2F2F3] hover:bg-white/10 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {projects.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteProject(proj.id)}
                        aria-label={`Delete ${proj.name}`}
                        className="w-8 h-8 flex items-center justify-center rounded-md text-[#A0A0A8] hover:text-[#FF4D4F] hover:bg-[#FF4D4F]/10 cursor-pointer"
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
