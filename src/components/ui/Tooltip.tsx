import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface TooltipProps {
  label: string;
  shortcut?: string;
  children: React.ReactElement;
  placement?: 'top' | 'bottom' | 'left' | 'right';
  delayMs?: number;
}

export const Tooltip: React.FC<TooltipProps> = ({
  label,
  shortcut,
  children,
  placement = 'top',
  delayMs = 400,
}) => {
  const [visible, setVisible] = useState(false);
  const [coords, setCoords] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const timerRef = useRef<number | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => clearTimer, []);

  const show = () => {
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      const el = triggerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      let left = rect.left + rect.width / 2;
      let top = rect.top - 8;
      if (placement === 'bottom') {
        top = rect.bottom + 8;
      } else if (placement === 'right') {
        left = rect.right + 8;
        top = rect.top + rect.height / 2;
      } else if (placement === 'left') {
        left = rect.left - 8;
        top = rect.top + rect.height / 2;
      }
      setCoords({
        left: Math.max(12, Math.min(window.innerWidth - 12, left)),
        top: Math.max(12, Math.min(window.innerHeight - 12, top)),
      });
      setVisible(true);
    }, delayMs);
  };

  const hide = () => {
    clearTimer();
    setVisible(false);
  };

  const transformClass =
    placement === 'top'
      ? '-translate-x-1/2 -translate-y-full'
      : placement === 'bottom'
        ? '-translate-x-1/2'
        : placement === 'right'
          ? '-translate-y-1/2'
          : '-translate-x-full -translate-y-1/2';

  return (
    <span
      ref={triggerRef}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      onPointerDown={hide}
      className="inline-flex items-center"
    >
      {children}
      {visible &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="tooltip"
            style={{ left: `${coords.left}px`, top: `${coords.top}px` }}
            className={`fixed z-[100] pointer-events-none ${transformClass} px-2 py-1 rounded-[6px] bg-[#222226] border border-[#2C2C31] shadow-xl flex items-center gap-1.5 whitespace-nowrap`}
          >
            <span className="text-[11px] font-medium text-[#F2F2F3]">{label}</span>
            {shortcut && (
              <kbd className="px-1.5 py-0.5 rounded bg-[#0F0F11] border border-[#2C2C31] font-mono-num text-[11px] text-[#A0A0A8]">
                {shortcut}
              </kbd>
            )}
          </div>,
          document.body
        )}
    </span>
  );
};
