import React, {useEffect, useState} from 'react';
import {useEditorStore} from '../../store/editorStore';
import {ExportModal} from '../modals/ExportModal';
import {HelpGuideModal} from '../modals/HelpGuideModal';
import {SettingsShortcutsModal} from '../modals/SettingsShortcutsModal';
import {AssetDrawer} from './AssetDrawer';
import {LeftSidebarRail} from './LeftSidebarRail';
import {PreviewStage} from './PreviewStage';
import {PropertiesInspector} from './PropertiesInspector';
import {TimelinePanel} from './TimelinePanel';
import {TopBar} from './TopBar';

function matchesShortcut(e: KeyboardEvent, binding: string): boolean {
  if (!binding) return false;
  const parts = binding.split('+');
  const keyPart = parts[parts.length - 1];
  const needsCtrl = parts.includes('Ctrl');
  const needsShift = parts.includes('Shift');
  const needsAlt = parts.includes('Alt');

  if (needsCtrl !== (e.ctrlKey || e.metaKey)) return false;
  if (needsShift !== e.shiftKey) return false;
  if (needsAlt !== e.altKey) return false;

  if (keyPart === 'Space') return e.code === 'Space';
  return e.key.toLowerCase() === keyPart.toLowerCase();
}

export const EditorWorkspace: React.FC = () => {
  const [exportOpen, setExportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const project = useEditorStore((s) => s.project);

  // Global keyboard shortcuts handler
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const state = useEditorStore.getState();
      const sc = state.settings.shortcuts;
      const fps = state.project?.fps ?? 30;

      if (matchesShortcut(e, sc.playPause)) {
        e.preventDefault();
        state.setIsPlaying(!state.isPlaying);
      } else if (matchesShortcut(e, sc.undo)) {
        e.preventDefault();
        state.undo();
      } else if (matchesShortcut(e, sc.redo)) {
        e.preventDefault();
        state.redo();
      } else if (matchesShortcut(e, sc.splitAtPlayhead)) {
        e.preventDefault();
        state.splitClipAtPlayhead();
      } else if (matchesShortcut(e, sc.deleteSelected) || e.key === 'Backspace') {
        if (state.selectedClipIds.length > 0) {
          e.preventDefault();
          state.deleteSelectedClips(e.shiftKey);
        }
      } else if (matchesShortcut(e, sc.copy)) {
        e.preventDefault();
        state.copySelectedClips();
      } else if (matchesShortcut(e, sc.paste)) {
        e.preventDefault();
        state.pasteClipsAtPlayhead();
      } else if (matchesShortcut(e, sc.duplicate)) {
        e.preventDefault();
        state.duplicateSelectedClips();
      } else if (matchesShortcut(e, sc.zoomIn) || e.key === '+') {
        e.preventDefault();
        state.setZoomPxPerSec(state.zoomPxPerSec + 12);
      } else if (matchesShortcut(e, sc.zoomOut)) {
        e.preventDefault();
        state.setZoomPxPerSec(state.zoomPxPerSec - 12);
      } else if (matchesShortcut(e, sc.goToStart)) {
        e.preventDefault();
        state.setIsPlaying(false);
        state.setCurrentTime(0);
      } else if (matchesShortcut(e, sc.prevFrame)) {
        e.preventDefault();
        state.setIsPlaying(false);
        state.setCurrentTime(Math.max(0, state.currentTime - 1 / fps));
      } else if (matchesShortcut(e, sc.nextFrame)) {
        e.preventDefault();
        state.setIsPlaying(false);
        state.setCurrentTime(state.currentTime + 1 / fps);
      } else if (matchesShortcut(e, sc.toggleSnap)) {
        e.preventDefault();
        state.setMagneticSnap(!state.magneticSnap);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!project) return null;

  return (
    <div className="h-screen w-screen flex bg-[#090A0F] text-gray-200 overflow-hidden">
      {/* Full-Height CapCut-Style Left Navigation Rail */}
      <LeftSidebarRail />

      {/* Right Workspace Column: TopBar + Upper Canvas/Drawers + Timeline */}
      <div className="flex-1 min-w-0 flex flex-col min-h-0 overflow-hidden">
        <TopBar
          onOpenExport={() => setExportOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenHelp={() => setHelpOpen(true)}
        />

        <div className="flex-1 min-h-0 flex overflow-hidden">
          <AssetDrawer />
          <PreviewStage />
          <PropertiesInspector />
        </div>

        <TimelinePanel />
      </div>

      <ExportModal open={exportOpen} onClose={() => setExportOpen(false)} />
      <SettingsShortcutsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <HelpGuideModal open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
};
