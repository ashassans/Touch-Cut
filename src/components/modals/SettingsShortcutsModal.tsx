import {RotateCcw, Settings, X} from 'lucide-react';
import React, {useState} from 'react';
import {useEditorStore} from '../../store/editorStore';
import type {KeyboardShortcutMap, PreviewQuality} from '../../types/editor';
import {DEFAULT_SHORTCUTS} from '../../utils/presets';

const SHORTCUT_LABELS: Array<{key: keyof KeyboardShortcutMap; label: string}> = [
  {key: 'playPause', label: 'Play / Pause'},
  {key: 'splitAtPlayhead', label: 'Split Clip at Playhead'},
  {key: 'deleteSelected', label: 'Delete Selected Clip'},
  {key: 'undo', label: 'Undo'},
  {key: 'redo', label: 'Redo'},
  {key: 'copy', label: 'Copy Selected'},
  {key: 'paste', label: 'Paste at Playhead'},
  {key: 'duplicate', label: 'Duplicate Selected'},
  {key: 'zoomIn', label: 'Timeline Zoom In'},
  {key: 'zoomOut', label: 'Timeline Zoom Out'},
  {key: 'goToStart', label: 'Jump to Start'},
  {key: 'prevFrame', label: 'Previous Frame'},
  {key: 'nextFrame', label: 'Next Frame'},
  {key: 'toggleSnap', label: 'Toggle Snapping'},
];

export const SettingsShortcutsModal: React.FC<{open: boolean; onClose: () => void}> = ({open, onClose}) => {
  const settings = useEditorStore((s) => s.settings);
  const updateSettings = useEditorStore((s) => s.updateSettings);

  const [capturingKey, setCapturingKey] = useState<keyof KeyboardShortcutMap | null>(null);

  if (!open) return null;

  const formatCombo = (e: React.KeyboardEvent): string | null => {
    if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return null;
    const parts: string[] = [];
    if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
    if (e.shiftKey) parts.push('Shift');
    if (e.altKey) parts.push('Alt');
    const keyName = e.code === 'Space' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
    parts.push(keyName);
    return parts.join('+');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-2xl rounded-xl border border-[#2B2E3E] bg-[#12131A] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-6 py-4 border-b border-[#222432] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-[#7E6FFF]" />
            <h2 className="font-display text-base font-bold text-[#F3F4F8]">
              Settings & Shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#989CB0] hover:bg-[#1F212D] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6">
          <section className="space-y-3">
            <h3 className="text-xs font-semibold text-[#F3F4F8]">Preferences</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-center justify-between rounded-lg border border-[#262836] bg-[#181922] px-3.5 py-2.5 text-xs text-[#F3F4F8] cursor-pointer">
                <span>Auto-save edits</span>
                <input
                  type="checkbox"
                  checked={settings.autosaveEnabled}
                  onChange={(e) => void updateSettings({autosaveEnabled: e.target.checked})}
                  className="accent-[#6D5DFB]"
                />
              </label>
              <label className="flex items-center justify-between rounded-lg border border-[#262836] bg-[#181922] px-3.5 py-2.5 text-xs text-[#F3F4F8] cursor-pointer">
                <span>Default Preview Quality</span>
                <select
                  value={settings.defaultPreviewQuality}
                  onChange={(e) => void updateSettings({defaultPreviewQuality: e.target.value as PreviewQuality})}
                  className="bg-[#0B0C10] border border-[#2B2E3E] rounded px-2 py-1 text-xs"
                >
                  <option value="full">Full</option>
                  <option value="half">Half (1/2)</option>
                  <option value="quarter">Quarter (1/4)</option>
                </select>
              </label>
            </div>
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#F3F4F8]">Keyboard Shortcuts</h3>
              <button
                type="button"
                onClick={() => void updateSettings({shortcuts: {...DEFAULT_SHORTCUTS}})}
                className="flex items-center gap-1 text-[11px] text-[#989CB0] hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Defaults
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {SHORTCUT_LABELS.map((item) => {
                const isListening = capturingKey === item.key;
                return (
                  <div
                    key={item.key}
                    className="flex items-center justify-between rounded-lg border border-[#242636] bg-[#181922] px-3 py-2"
                  >
                    <span className="text-xs text-[#D5D8E4]">{item.label}</span>
                    <button
                      type="button"
                      onClick={() => setCapturingKey(item.key)}
                      onKeyDown={(e) => {
                        if (!isListening) return;
                        e.preventDefault();
                        e.stopPropagation();
                        const combo = formatCombo(e);
                        if (combo) {
                          void updateSettings({
                            shortcuts: {...settings.shortcuts, [item.key]: combo},
                          });
                          setCapturingKey(null);
                        }
                      }}
                      onBlur={() => {
                        if (isListening) setCapturingKey(null);
                      }}
                      className={`rounded px-2 py-1 text-[11px] font-mono-tabular cursor-pointer ${
                        isListening
                          ? 'bg-[#6D5DFB] text-white'
                          : 'bg-[#0B0C10] border border-[#2C2F40] text-[#A59BFF] hover:border-[#6D5DFB]'
                      }`}
                    >
                      {isListening ? 'Press keys...' : settings.shortcuts[item.key]}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        <div className="px-6 py-3.5 border-t border-[#222432] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#6D5DFB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7E6FFF] cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
