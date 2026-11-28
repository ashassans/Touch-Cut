import {AlertTriangle} from 'lucide-react';
import React from 'react';
import {useEditorStore} from '../../store/editorStore';

export const ConfirmModal: React.FC = () => {
  const confirmDialog = useEditorStore((s) => s.confirmDialog);
  const closeConfirm = useEditorStore((s) => s.closeConfirm);

  if (!confirmDialog) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-md rounded-xl border border-[#2A2D3D] bg-[#12131A] p-6 shadow-2xl">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-[#F3F4F8]">{confirmDialog.title}</h3>
            <p className="mt-1.5 text-sm text-[#989CB0] leading-relaxed">{confirmDialog.message}</p>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={closeConfirm}
            className="rounded-lg border border-[#2C2F40] bg-[#181922] px-4 py-2 text-xs font-medium text-[#F3F4F8] hover:bg-[#1F212D] transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={async () => {
              await confirmDialog.onConfirm();
              closeConfirm();
            }}
            className={`rounded-lg px-4 py-2 text-xs font-semibold text-white transition-colors cursor-pointer ${
              confirmDialog.destructive
                ? 'bg-rose-600 hover:bg-rose-500'
                : 'bg-[#6D5DFB] hover:bg-[#7E6FFF]'
            }`}
          >
            {confirmDialog.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
