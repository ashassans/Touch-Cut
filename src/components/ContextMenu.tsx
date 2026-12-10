import React, { useEffect, useRef } from 'react';
import {
  ArrowLeftRight,
  Check,
  Clipboard,
  Copy,
  Download,
  FlipHorizontal2,
  Gauge,
  Layers,
  Music,
  Scissors,
  Trash2,
} from 'lucide-react';
import type { TimelineClip } from '../types/editor';

export interface ContextMenuState {
  x: number;
  y: number;
  clip: TimelineClip;
}

interface ContextMenuProps {
  menu: ContextMenuState | null;
  hasClipboard: boolean;
  canGroup?: boolean;
  canUngroup?: boolean;
  onClose: () => void;
  onSplit: () => void;
  onCopy: () => void;
  onCut: () => void;
  onPaste: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onRippleDelete?: () => void;
  onGroup?: () => void;
  onUngroup?: () => void;
  onFlip: () => void;
  onDownloadFrame: () => void;
  onSeparateAudio?: () => void;
  onSetSpeed?: (clipId: string, speed: number) => void;
  onToggleReverse?: (clipId: string) => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  menu,
  hasClipboard,
  canGroup = false,
  canUngroup = false,
  onClose,
  onSplit,
  onCopy,
  onCut,
  onPaste,
  onDuplicate,
  onDelete,
  onRippleDelete,
  onGroup,
  onUngroup,
  onFlip,
  onDownloadFrame,
  onSeparateAudio,
  onSetSpeed,
  onToggleReverse,
}) => {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onEsc);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  // Keep menu inside viewport
  const left = Math.min(window.innerWidth - 252, Math.max(8, menu.x));
  const top = Math.min(window.innerHeight - 440, Math.max(8, menu.y));

  const isVisual = menu.clip.trackType === 'main' || menu.clip.trackType === 'overlay';
  const hasAudioMedia = (isVisual || menu.clip.trackType === 'audio') && Boolean(menu.clip.mediaId);
  const canSeparateAudio = isVisual && Boolean(menu.clip.mediaId) && Boolean(onSeparateAudio);

  const Item: React.FC<{
    icon: React.ReactNode;
    label: string;
    shortcut?: string;
    disabled?: boolean;
    danger?: boolean;
    active?: boolean;
    onClick: () => void;
  }> = ({ icon, label, shortcut, disabled, danger, active, onClick }) => (
    <button
      type="button"
      disabled={disabled}
      onClick={() => {
        if (!disabled) {
          onClick();
          onClose();
        }
      }}
      className={`w-full px-2.5 py-1.5 rounded-[6px] flex items-center justify-between gap-3 text-[12px] transition-colors ${
        disabled
          ? 'opacity-35 cursor-not-allowed text-[#A0A0A8]'
          : danger
            ? 'text-[#F2F2F3] hover:bg-[#FF4D4F]/15 hover:text-[#FF4D4F] cursor-pointer'
            : active
              ? 'text-[#19D3E0] bg-[#19D3E0]/10 cursor-pointer'
              : 'text-[#F2F2F3] hover:bg-[#2C2C31] cursor-pointer'
      }`}
    >
      <span className="flex items-center gap-2">
        <span className={active ? 'text-[#19D3E0]' : 'text-[#A0A0A8]'}>{icon}</span>
        <span>{label}</span>
      </span>
      {shortcut ? (
        <span className="tabular-nums text-[11px] text-[#A0A0A8]">{shortcut}</span>
      ) : active ? (
        <Check className="w-3.5 h-3.5 text-[#19D3E0]" />
      ) : null}
    </button>
  );

  return (
    <div
      ref={ref}
      role="menu"
      aria-label="Clip context actions"
      style={{ left: `${left}px`, top: `${top}px` }}
      className="fixed z-50 w-[240px] rounded-[8px] bg-[#222226] border border-[#2C2C31] p-1.5 shadow-2xl"
    >
      <Item icon={<Scissors className="w-3.5 h-3.5" />} label="Split" shortcut="Ctrl B" onClick={onSplit} />
      <Item icon={<Copy className="w-3.5 h-3.5" />} label="Copy" shortcut="Ctrl C" onClick={onCopy} />
      <Item icon={<Scissors className="w-3.5 h-3.5" />} label="Cut" shortcut="Ctrl X" onClick={onCut} />
      <Item
        icon={<Clipboard className="w-3.5 h-3.5" />}
        label="Paste"
        shortcut="Ctrl V"
        disabled={!hasClipboard}
        onClick={onPaste}
      />
      <div className="my-1 border-t border-[#2C2C31]" />
      <Item icon={<Copy className="w-3.5 h-3.5" />} label="Duplicate" shortcut="Ctrl D" onClick={onDuplicate} />
      {canGroup && onGroup && (
        <Item icon={<Layers className="w-3.5 h-3.5" />} label="Group Clips" onClick={onGroup} />
      )}
      {canUngroup && onUngroup && (
        <Item icon={<Layers className="w-3.5 h-3.5" />} label="Ungroup Clips" onClick={onUngroup} />
      )}
      <Item
        icon={<Trash2 className="w-3.5 h-3.5" />}
        label="Delete"
        shortcut="Del"
        danger
        onClick={onDelete}
      />
      {onRippleDelete && (
        <Item
          icon={<Trash2 className="w-3.5 h-3.5" />}
          label="Ripple Delete"
          danger
          onClick={onRippleDelete}
        />
      )}

      {hasAudioMedia && (
        <>
          <div className="my-1 border-t border-[#2C2C31]" />
          {onSetSpeed && (
            <div className="px-2.5 py-1.5 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-[12px] text-[#F2F2F3]">
                <Gauge className="w-3.5 h-3.5 text-[#A0A0A8]" />
                <span>Speed</span>
              </span>
              <div className="flex items-center gap-1">
                {[0.5, 1, 1.5, 2].map((spd) => {
                  const isCur = Math.abs((menu.clip.speed || 1) - spd) < 0.05;
                  return (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => {
                        onSetSpeed(menu.clip.id, spd);
                        onClose();
                      }}
                      className={`px-1.5 py-0.5 rounded-[4px] tabular-nums text-[11px] cursor-pointer ${
                        isCur
                          ? 'bg-[#19D3E0] text-[#0F0F11] font-semibold'
                          : 'bg-[#18181B] text-[#A0A0A8] hover:text-[#F2F2F3]'
                      }`}
                    >
                      {spd}x
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {onToggleReverse && (
            <Item
              icon={<ArrowLeftRight className="w-3.5 h-3.5" />}
              label="Reverse Playback"
              active={Boolean(menu.clip.reverse)}
              onClick={() => onToggleReverse(menu.clip.id)}
            />
          )}
        </>
      )}

      {isVisual && (
        <>
          <div className="my-1 border-t border-[#2C2C31]" />
          <Item icon={<FlipHorizontal2 className="w-3.5 h-3.5" />} label="Mirror / Flip" onClick={onFlip} />
          <Item icon={<Download className="w-3.5 h-3.5" />} label="Save frame PNG" onClick={onDownloadFrame} />
          {canSeparateAudio && onSeparateAudio && (
            <Item
              icon={<Music className="w-3.5 h-3.5" />}
              label="Detach audio"
              shortcut="Ctrl Shift S"
              onClick={onSeparateAudio}
            />
          )}
        </>
      )}
    </div>
  );
};
