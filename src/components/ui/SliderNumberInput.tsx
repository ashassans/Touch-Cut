import React, { useEffect, useRef, useState } from 'react';

interface SliderNumberInputProps {
  label: string;
  value: number;
  defaultValue: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  precision?: number;
  onChange: (nextValue: number) => void;
  keyframeSlot?: React.ReactNode;
  ariaLabel?: string;
  id?: string;
}

export const SliderNumberInput: React.FC<SliderNumberInputProps> = ({
  label,
  value,
  defaultValue,
  min,
  max,
  step = 1,
  unit = '',
  precision = 0,
  onChange,
  keyframeSlot,
  ariaLabel,
  id,
}) => {
  const [draft, setDraft] = useState(value.toFixed(precision));
  const [editing, setEditing] = useState(false);
  const scrubRef = useRef<{ startX: number; startVal: number } | null>(null);

  useEffect(() => {
    if (!editing) {
      setDraft(value.toFixed(precision));
    }
  }, [value, precision, editing]);

  const clampAndRound = (raw: number) => {
    const clamped = Math.max(min, Math.min(max, raw));
    const factor = Math.pow(10, precision);
    return Math.round(clamped * factor) / factor;
  };

  const commitDraft = () => {
    setEditing(false);
    const parsed = Number(draft);
    if (Number.isFinite(parsed)) {
      onChange(clampAndRound(parsed));
    } else {
      setDraft(value.toFixed(precision));
    }
  };

  const handleLabelPointerDown = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    scrubRef.current = { startX: e.clientX, startVal: value };
    const span = max - min;
    const onMove = (ev: PointerEvent) => {
      const st = scrubRef.current;
      if (!st) return;
      const dx = ev.clientX - st.startX;
      const delta = (dx / 160) * span;
      const stepped = Math.round((st.startVal + delta) / step) * step;
      onChange(clampAndRound(stepped));
    };
    const onUp = () => {
      scrubRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            onPointerDown={handleLabelPointerDown}
            onDoubleClick={() => onChange(defaultValue)}
            title="Drag horizontally to scrub · Double-click to reset"
            className="text-xs text-[#9CA3AF] hover:text-white cursor-ew-resize select-none leading-tight transition-colors"
          >
            {label}
          </span>
          {keyframeSlot}
        </div>
        <div className="flex items-center h-7 rounded-lg bg-[#22252B] border border-[#2E3138] focus-within:border-[#00E5D1] px-2 shrink-0 transition-colors">
          <input
            id={id}
            type="text"
            inputMode="decimal"
            aria-label={ariaLabel || `${label} value`}
            value={editing ? draft : value.toFixed(precision)}
            onFocus={(e) => {
              setEditing(true);
              setDraft(value.toFixed(precision));
              e.currentTarget.select();
            }}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitDraft();
                e.currentTarget.blur();
              } else if (e.key === 'Escape') {
                setEditing(false);
                setDraft(value.toFixed(precision));
                e.currentTarget.blur();
              }
            }}
            className="w-11 bg-transparent text-right text-xs font-mono-num text-white outline-none"
          />
          {unit && (
            <span className="text-[11px] text-[#9CA3AF] pl-0.5 select-none">{unit}</span>
          )}
        </div>
      </div>
      <input
        type="range"
        aria-label={ariaLabel || label}
        min={min}
        max={max}
        step={step}
        value={value}
        onDoubleClick={() => onChange(defaultValue)}
        onChange={(e) => onChange(clampAndRound(Number(e.target.value)))}
        className="w-full tc-range"
      />
    </div>
  );
};
