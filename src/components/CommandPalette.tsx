import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Search, X } from 'lucide-react';
import type { UiLocale } from '../utils/uiLocale';

export interface CommandPaletteItem {
  id: string;
  title: string;
  category: string;
  keywords?: string;
  shortcut?: string;
  onRun: () => void;
}

interface CommandPaletteProps {
  isOpen: boolean;
  uiLocale?: UiLocale;
  commands: CommandPaletteItem[];
  onClose: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  uiLocale = 'en',
  commands,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setActiveIndex(0);
    const id = requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => cancelAnimationFrame(id);
  }, [isOpen]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    const tokens = q.split(/\s+/).filter(Boolean);
    return commands.filter((cmd) => {
      const hay = `${cmd.title} ${cmd.category} ${cmd.keywords || ''}`.toLowerCase();
      return tokens.every((tok) => hay.includes(tok));
    });
  }, [commands, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>(
      `[data-command-idx="${activeIndex}"]`
    );
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, isOpen]);

  if (!isOpen) return null;

  const runItem = (item: CommandPaletteItem | undefined) => {
    if (!item) return;
    onClose();
    item.onRun();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={uiLocale === 'bn' ? 'কুইক কমান্ড প্যালেট' : 'Quick command palette'}
      data-testid="command-palette-modal"
      onClick={onClose}
      className="fixed inset-0 z-[140] bg-black/70 backdrop-blur-xs flex items-start justify-center pt-[12vh] px-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="tc-pop-enter w-full max-w-[520px] rounded-xl bg-[#17191D] border border-[#2E3138] shadow-2xl overflow-hidden flex flex-col"
      >
        {/* Search Input Row */}
        <div className="px-3.5 py-2.5 border-b border-[#2E3138] flex items-center gap-2.5 bg-[#0F1114]/60">
          <Search className="w-4 h-4 text-[#00E5D1] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            data-testid="command-palette-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((idx) => (filtered.length > 0 ? (idx + 1) % filtered.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((idx) =>
                  filtered.length > 0 ? (idx - 1 + filtered.length) % filtered.length : 0
                );
              } else if (e.key === 'Enter') {
                e.preventDefault();
                runItem(filtered[activeIndex]);
              }
            }}
            placeholder={
              uiLocale === 'bn'
                ? 'টুল, ইফেক্ট, ট্রানজিশন বা অ্যাকশন খুঁজুন...'
                : 'Search tools, effects, transitions, or actions...'
            }
            className="flex-1 bg-transparent text-xs sm:text-sm text-white placeholder:text-zinc-500 outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-[#22252B] cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Filtered Commands */}
        <div
          ref={listRef}
          className="max-h-[52vh] overflow-y-auto tc-scroll p-1.5 space-y-0.5"
        >
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-500">
              {uiLocale === 'bn'
                ? 'কোনো কমান্ড পাওয়া যায়নি'
                : 'No matching tools or actions found'}
            </div>
          ) : (
            filtered.map((cmd, idx) => {
              const active = idx === activeIndex;
              return (
                <button
                  key={cmd.id}
                  type="button"
                  data-command-idx={idx}
                  data-testid={`command-item-${cmd.id}`}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => runItem(cmd)}
                  className={`w-full px-3 py-2 rounded-lg text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#00E5D1]/15 border border-[#00E5D1]/45 text-white'
                      : 'border border-transparent text-zinc-200 hover:bg-[#22252B]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-[#22252B] border border-[#2E3138] text-[10px] font-medium text-[#00E5D1] shrink-0">
                      {cmd.category}
                    </span>
                    <span className="text-xs font-medium truncate">{cmd.title}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {cmd.shortcut && (
                      <kbd className="px-1.5 py-0.5 rounded bg-[#0F1114] border border-[#2E3138] font-mono-num text-[10px] text-zinc-300">
                        {cmd.shortcut}
                      </kbd>
                    )}
                    {active && <ArrowRight className="w-3.5 h-3.5 text-[#00E5D1]" />}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer Hints */}
        <div className="px-3.5 py-2 border-t border-[#2E3138] bg-[#0F1114]/60 flex items-center justify-between text-[10px] text-zinc-500">
          <span>↑↓ Navigate · Enter Run · Esc Close</span>
          <span className="font-mono-num tabular-nums">{filtered.length} commands</span>
        </div>
      </div>
    </div>
  );
};
