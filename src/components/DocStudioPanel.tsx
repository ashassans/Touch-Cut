import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Calendar,
  EyeOff,
  FileText,
  Highlighter,
  MapPin,
  Mic,
  Navigation,
  Plus,
  Square,
  Trash2,
  Volume2,
  ZoomIn,
} from 'lucide-react';
import type {
  AnnotationKind,
  DocCardConfig,
  DocMapConfig,
  DocTimelineBarConfig,
  KenBurnsPreset,
  MarkerColor,
  ProjectDocument,
  TimelineClip,
  TimelineMarker,
} from '../types/editor';
import { KEN_BURNS_PRESETS } from '../utils/docFeatures';
import { formatTimecode } from '../utils/timecode';

interface DocStudioPanelProps {
  project: ProjectDocument;
  playheadTime: number;
  selectedClip: TimelineClip | null;
  isRecordingVo: boolean;
  voElapsedSec: number;
  voLevel: number;
  playWhileRecording: boolean;
  autoDuckOnVo: boolean;
  onTogglePlayWhileRecording: () => void;
  onToggleAutoDuckOnVo: () => void;
  onStartVoiceoverRecording: () => void;
  onStopVoiceoverRecording: () => void;
  onApplyKenBurns: (preset: KenBurnsPreset) => void;
  onAddDocCard: (card: DocCardConfig, label: string) => void;
  onAddAnnotation: (kind: AnnotationKind) => void;
  onAddDocMap: (cfg: DocMapConfig, label: string) => void;
  onAddDocTimelineBar: (cfg: DocTimelineBarConfig, label: string) => void;
  onAddMarker: (label?: string, color?: MarkerColor) => void;
  onUpdateMarker: (markerId: string, patch: Partial<TimelineMarker>) => void;
  onDeleteMarker: (markerId: string) => void;
  onSeek: (time: number) => void;
  onUpdateProjectNotes: (notes: string) => void;
  onLoudnessMatchAll: () => void;
}

type DocSubSection = 'all' | 'voice' | 'cards' | 'redaction' | 'maps' | 'notes';

const DOC_CARD_TEMPLATES: Array<{ label: string; desc: string; card: DocCardConfig }> = [
  {
    label: 'Speaker Lower Third',
    desc: 'Accent bar nameplate',
    card: {
      variant: 'lower-third-accent',
      primaryText: 'Dr. Farhana Rahman',
      secondaryText: 'Lead Historian · Archive Desk',
      accentColor: '#00E5F5',
      position: 'bottom-left',
    },
  },
  {
    label: 'Minimal Glass Tag',
    desc: 'Frosted broadcast tag',
    card: {
      variant: 'lower-third-glass',
      primaryText: 'Tariqul Islam',
      secondaryText: 'Eyewitness · 1971',
      accentColor: '#38BDF8',
      position: 'bottom-left',
    },
  },
  {
    label: 'Editorial Serif Card',
    desc: 'Classic film credits',
    card: {
      variant: 'lower-third-editorial',
      primaryText: 'Prof. Mahmud Hasan',
      secondaryText: 'Department of History',
      accentColor: '#F59E0B',
      position: 'bottom-left',
    },
  },
  {
    label: 'Location Pin Card',
    desc: 'City or filming site',
    card: {
      variant: 'location-pin',
      primaryText: 'Old Dhaka, Bangladesh',
      secondaryText: '23.7104° N, 90.4074° E',
      accentColor: '#00E5F5',
      position: 'top-left',
    },
  },
  {
    label: 'Historical Date Stamp',
    desc: 'Year & archive month',
    card: {
      variant: 'date-stamp',
      primaryText: '1971',
      secondaryText: 'December 16 · Archive',
      accentColor: '#F59E0B',
      position: 'top-right',
    },
  },
  {
    label: 'Chapter Title Card',
    desc: 'Centered section opener',
    card: {
      variant: 'chapter-card',
      primaryText: 'The Turning Point',
      secondaryText: 'Chapter II',
      accentColor: '#00E5F5',
      position: 'center',
    },
  },
];

const MARKER_COLORS: MarkerColor[] = ['#00E5F5', '#F59E0B', '#FB7185', '#A78BFA', '#10B981'];

const ToggleSwitch: React.FC<{
  checked: boolean;
  onToggle: () => void;
  label: string;
}> = ({ checked, onToggle, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={onToggle}
    className="flex items-center justify-between gap-2 py-1 w-full text-left cursor-pointer group"
  >
    <span className="text-[11px] text-neutral-300 group-hover:text-white transition-colors">
      {label}
    </span>
    <span
      className={`w-7 h-4 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
        checked ? 'bg-[#00E5F5]' : 'bg-[#2A2A2D]'
      }`}
    >
      <span
        className={`w-3 h-3 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-3' : 'translate-x-0'
        }`}
      />
    </span>
  </button>
);

export const DocStudioPanel: React.FC<DocStudioPanelProps> = ({
  project,
  playheadTime,
  selectedClip,
  isRecordingVo,
  voElapsedSec,
  voLevel,
  playWhileRecording,
  autoDuckOnVo,
  onTogglePlayWhileRecording,
  onToggleAutoDuckOnVo,
  onStartVoiceoverRecording,
  onStopVoiceoverRecording,
  onApplyKenBurns,
  onAddDocCard,
  onAddAnnotation,
  onAddDocMap,
  onAddDocTimelineBar,
  onAddMarker,
  onUpdateMarker,
  onDeleteMarker,
  onSeek,
  onUpdateProjectNotes,
  onLoudnessMatchAll,
}) => {
  const [section, setSection] = useState<DocSubSection>('all');
  const [newMarkerLabel, setNewMarkerLabel] = useState('');
  const meterBarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (meterBarRef.current) {
      meterBarRef.current.style.width = `${Math.min(100, Math.round(voLevel * 100))}%`;
    }
  }, [voLevel]);

  const sortedMarkers = [...(project.markers || [])].sort((a, b) => a.time - b.time);
  const activeKb = selectedClip?.kenBurns || 'none';

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#161617]">
      {/* Clean Borderless Sub-Navigation Strip */}
      <div className="px-3 pt-2.5 pb-2 border-b border-white/[0.04] flex items-center gap-1 overflow-x-auto tc-scroll shrink-0">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'voice', label: 'Voiceover' },
            { id: 'cards', label: 'Cards' },
            { id: 'redaction', label: 'Motion & Blur' },
            { id: 'maps', label: 'Maps' },
            { id: 'notes', label: 'Markers' },
          ] as Array<{ id: DocSubSection; label: string }>
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSection(item.id)}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
              section === item.id
                ? 'bg-[#2A2A2D] text-white'
                : 'text-neutral-400 hover:text-neutral-200 hover:bg-white/[0.04]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-5 tc-scroll">
        {/* Voiceover Studio & Loudness */}
        {(section === 'all' || section === 'voice') && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-white">Voiceover</h3>
              <span className="font-mono-num text-[11px] text-neutral-400">
                {isRecordingVo ? `Recording ${formatTimecode(voElapsedSec)}` : formatTimecode(playheadTime)}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-[#222225] space-y-3">
              {/* Compact Studio Record Row */}
              <div className="flex items-center gap-2.5">
                {!isRecordingVo ? (
                  <button
                    type="button"
                    onClick={onStartVoiceoverRecording}
                    className="h-9 px-3.5 rounded-lg bg-[#2A2A2D] hover:bg-[#2A2A2D] text-white text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer shrink-0"
                  >
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
                    <span>Record</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onStopVoiceoverRecording}
                    className="h-9 px-3.5 rounded-lg bg-rose-500 hover:bg-rose-600 text-white text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer shrink-0"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    <span>Stop ({voElapsedSec.toFixed(1)}s)</span>
                  </button>
                )}

                {/* Subtle Studio Level Bar */}
                <div className="flex-1 space-y-1">
                  <div className="h-1.5 rounded-full bg-[#121213] overflow-hidden">
                    <div
                      ref={meterBarRef}
                      className={`h-full rounded-full transition-all duration-75 ${
                        isRecordingVo ? 'bg-gradient-to-r from-[#00E5F5] to-rose-400' : 'bg-neutral-600'
                      }`}
                      style={{ width: `${Math.min(100, Math.round(voLevel * 100))}%` }}
                    />
                  </div>
                  <p className="text-[10px] text-neutral-400">
                    {isRecordingVo ? 'Capturing microphone...' : 'Inserts on audio track at playhead'}
                  </p>
                </div>
              </div>

              <div className="pt-2 border-t border-white/[0.05] space-y-1">
                <ToggleSwitch
                  checked={playWhileRecording}
                  onToggle={onTogglePlayWhileRecording}
                  label="Play video while recording"
                />
                <ToggleSwitch
                  checked={autoDuckOnVo}
                  onToggle={onToggleAutoDuckOnVo}
                  label="Auto-duck background music"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={onLoudnessMatchAll}
              className="w-full h-8 px-3 rounded-lg bg-[#222225] hover:bg-[#2A2A2D] text-[11px] font-medium text-neutral-200 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5 text-[#00E5F5]" />
              <span>Match All Speech Loudness (-16 LUFS)</span>
            </button>
          </section>
        )}

        {/* Ken Burns Motion Presets */}
        {(section === 'all' || section === 'redaction') && (
          <section className="space-y-2.5 pt-4 border-t border-white/[0.05]">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-white flex items-center gap-1.5">
                <ZoomIn className="w-3.5 h-3.5 text-[#00E5F5]" />
                <span>Ken Burns Motion</span>
              </h3>
              {activeKb !== 'none' && (
                <span className="text-[11px] text-[#00E5F5]">{activeKb}</span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {KEN_BURNS_PRESETS.map((kb) => {
                const isActive = activeKb === kb.id;
                return (
                  <button
                    key={kb.id}
                    type="button"
                    onClick={() => onApplyKenBurns(kb.id)}
                    className={`text-left px-2.5 py-2 rounded-lg transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#2A2A2D] text-white ring-1 ring-[#00E5F5]/50'
                        : 'bg-[#222225] hover:bg-[#22252F] text-neutral-300'
                    }`}
                  >
                    <p className="text-[11px] font-medium truncate">{kb.label}</p>
                    <p className="text-[10px] text-neutral-400 truncate">{kb.desc}</p>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Document Highlight & Privacy Blur */}
        {(section === 'all' || section === 'redaction') && (
          <section className="space-y-2.5 pt-4 border-t border-white/[0.05]">
            <div>
              <h3 className="text-xs font-semibold text-white">Document Mark & Privacy</h3>
              <p className="text-[11px] text-neutral-400 mt-0.5">
                Drag or keyframe-track directly on the video preview.
              </p>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => onAddAnnotation('highlight')}
                className="py-2.5 px-2 rounded-lg bg-[#222225] hover:bg-[#2A2A2D] text-center space-y-1 transition-colors cursor-pointer"
              >
                <Highlighter className="w-4 h-4 text-amber-300 mx-auto" />
                <span className="block text-[11px] font-medium text-neutral-200">Highlight</span>
              </button>
              <button
                type="button"
                onClick={() => onAddAnnotation('blur')}
                className="py-2.5 px-2 rounded-lg bg-[#222225] hover:bg-[#2A2A2D] text-center space-y-1 transition-colors cursor-pointer"
              >
                <EyeOff className="w-4 h-4 text-[#00E5F5] mx-auto" />
                <span className="block text-[11px] font-medium text-neutral-200">Face Blur</span>
              </button>
              <button
                type="button"
                onClick={() => onAddAnnotation('pixelate')}
                className="py-2.5 px-2 rounded-lg bg-[#222225] hover:bg-[#2A2A2D] text-center space-y-1 transition-colors cursor-pointer"
              >
                <EyeOff className="w-4 h-4 text-neutral-300 mx-auto" />
                <span className="block text-[11px] font-medium text-neutral-200">Pixelate</span>
              </button>
            </div>
          </section>
        )}

        {/* Lower Thirds & Location / Date Cards */}
        {(section === 'all' || section === 'cards') && (
          <section className="space-y-2.5 pt-4 border-t border-white/[0.05]">
            <h3 className="text-xs font-semibold text-white">Lower Thirds & Cards</h3>
            <div className="grid grid-cols-2 gap-2">
              {DOC_CARD_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => onAddDocCard(tpl.card, tpl.label)}
                  className="group text-left rounded-lg bg-[#222225] hover:bg-[#2A2A2D] overflow-hidden transition-colors cursor-pointer"
                >
                  {/* Visual Mini Preview */}
                  <div className="h-11 bg-[#121213] px-2.5 flex items-center relative">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {tpl.card.variant === 'location-pin' ? (
                        <MapPin className="w-3 h-3 shrink-0" style={{ color: tpl.card.accentColor }} />
                      ) : tpl.card.variant === 'date-stamp' ? (
                        <Calendar className="w-3 h-3 shrink-0" style={{ color: tpl.card.accentColor }} />
                      ) : (
                        <span
                          className="w-0.5 h-5 rounded-full shrink-0"
                          style={{ backgroundColor: tpl.card.accentColor }}
                        />
                      )}
                      <div className="min-w-0">
                        <p className="text-[10px] font-semibold text-white truncate">
                          {tpl.card.primaryText}
                        </p>
                        <p className="text-[8px] text-neutral-400 truncate">
                          {tpl.card.secondaryText}
                        </p>
                      </div>
                    </div>
                    <span className="opacity-0 group-hover:opacity-100 absolute right-1.5 bottom-1.5 w-4 h-4 rounded-full bg-[#00E5F5] text-[#121213] flex items-center justify-center transition-opacity">
                      <Plus className="w-2.5 h-2.5 stroke-[2.5]" />
                    </span>
                  </div>
                  <div className="p-2">
                    <p className="text-[11px] font-medium text-white truncate">{tpl.label}</p>
                    <p className="text-[10px] text-neutral-400 truncate">{tpl.desc}</p>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Map Route & Timeline Progress Bar */}
        {(section === 'all' || section === 'maps') && (
          <section className="space-y-2.5 pt-4 border-t border-white/[0.05]">
            <h3 className="text-xs font-semibold text-white">Maps & Timeline Overlays</h3>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() =>
                  onAddDocMap(
                    {
                      title: 'Route · Dhaka to Chattogram',
                      style: 'dark-atlas',
                      points: [
                        { label: 'Dhaka', x: 0.24, y: 0.36 },
                        { label: 'Cumilla', x: 0.54, y: 0.52 },
                        { label: 'Chattogram', x: 0.8, y: 0.72 },
                      ],
                      lineColor: '#00E5F5',
                      showVehicle: true,
                    },
                    'Animated Map Route'
                  )
                }
                className="w-full text-left p-2.5 rounded-lg bg-[#222225] hover:bg-[#2A2A2D] flex items-center justify-between gap-2.5 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#121213] flex items-center justify-center shrink-0">
                    <Navigation className="w-3.5 h-3.5 text-[#00E5F5]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-white truncate">Animated City Route</p>
                    <p className="text-[10px] text-neutral-400 truncate">Waypoints with moving travel path</p>
                  </div>
                </div>
                <Plus className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() =>
                  onAddDocMap(
                    {
                      title: 'Archive Route · 1971 Corridor',
                      style: 'vintage-parchment',
                      points: [
                        { label: 'Mujibnagar', x: 0.22, y: 0.58 },
                        { label: 'Sylhet', x: 0.78, y: 0.32 },
                      ],
                      lineColor: '#F59E0B',
                      showVehicle: true,
                    },
                    'Vintage Parchment Map'
                  )
                }
                className="w-full text-left p-2.5 rounded-lg bg-[#222225] hover:bg-[#2A2A2D] flex items-center justify-between gap-2.5 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#231D15] flex items-center justify-center shrink-0">
                    <MapPin className="w-3.5 h-3.5 text-amber-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-white truncate">Vintage Archive Map</p>
                    <p className="text-[10px] text-neutral-400 truncate">Warm parchment historical atlas</p>
                  </div>
                </div>
                <Plus className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() =>
                  onAddDocTimelineBar(
                    {
                      title: 'Chronology',
                      milestones: [
                        { year: '1952', label: 'Language' },
                        { year: '1969', label: 'Uprising' },
                        { year: '1971', label: 'Liberation' },
                        { year: '2026', label: 'Present' },
                      ],
                      accentColor: '#00E5F5',
                      style: 'minimal-bar',
                    },
                    'Timeline Progress Bar'
                  )
                }
                className="w-full text-left p-2.5 rounded-lg bg-[#222225] hover:bg-[#2A2A2D] flex items-center justify-between gap-2.5 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#121213] flex items-center justify-center shrink-0">
                    <Calendar className="w-3.5 h-3.5 text-[#00E5F5]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-white truncate">Chronology Progress Bar</p>
                    <p className="text-[10px] text-neutral-400 truncate">Animated milestone year bar</p>
                  </div>
                </div>
                <Plus className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
              </button>
            </div>
          </section>
        )}

        {/* Timeline Markers & Story Notes */}
        {(section === 'all' || section === 'notes') && (
          <section className="space-y-3 pt-4 border-t border-white/[0.05]">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Bookmark className="w-3.5 h-3.5 text-amber-400" />
                <span>Markers & Story Script</span>
              </h3>
              <span className="text-[11px] font-mono-num text-neutral-400">
                {sortedMarkers.length}
              </span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                onAddMarker(newMarkerLabel.trim() || undefined);
                setNewMarkerLabel('');
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                value={newMarkerLabel}
                onChange={(e) => setNewMarkerLabel(e.target.value)}
                placeholder={`Add marker at ${formatTimecode(playheadTime, false)}...`}
                className="flex-1 h-8 px-2.5 rounded-lg bg-[#121213] border border-transparent focus:border-[#00E5F5]/50 text-xs text-white placeholder:text-neutral-500 outline-none"
              />
              <button
                type="submit"
                className="h-8 px-3 rounded-lg bg-[#2A2A2D] hover:bg-[#2C303D] text-white text-[11px] font-medium cursor-pointer shrink-0"
              >
                Mark (M)
              </button>
            </form>

            {sortedMarkers.length > 0 && (
              <div className="space-y-2">
                {sortedMarkers.map((m) => (
                  <div
                    key={m.id}
                    className="p-2.5 rounded-lg bg-[#222225] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSeek(m.time)}
                        className="font-mono-num text-[11px] font-medium hover:underline cursor-pointer shrink-0"
                        style={{ color: m.color }}
                      >
                        {formatTimecode(m.time, false)}
                      </button>
                      <input
                        type="text"
                        value={m.label}
                        aria-label="Marker label"
                        onChange={(e) => onUpdateMarker(m.id, { label: e.target.value })}
                        className="flex-1 min-w-0 bg-transparent text-xs font-medium text-white outline-none"
                      />
                      <div className="flex items-center gap-1 shrink-0">
                        {MARKER_COLORS.map((col) => (
                          <button
                            key={col}
                            type="button"
                            aria-label={`Set marker color ${col}`}
                            onClick={() => onUpdateMarker(m.id, { color: col })}
                            className={`w-2.5 h-2.5 rounded-full cursor-pointer ${
                              m.color === col ? 'ring-1 ring-white scale-110' : 'opacity-45 hover:opacity-100'
                            }`}
                            style={{ backgroundColor: col }}
                          />
                        ))}
                        <button
                          type="button"
                          onClick={() => onDeleteMarker(m.id)}
                          aria-label={`Delete marker ${m.label}`}
                          className="p-0.5 ml-0.5 text-neutral-500 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      value={m.note}
                      onChange={(e) => onUpdateMarker(m.id, { note: e.target.value })}
                      placeholder="Interview cue, B-roll note, or narration line..."
                      className="w-full rounded-md bg-[#121318] px-2.5 py-1.5 text-[11px] text-neutral-200 placeholder:text-neutral-500 outline-none resize-none"
                    />
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-1.5 pt-1">
              <label htmlFor="doc-project-notes" className="text-[11px] font-medium text-neutral-400 flex items-center gap-1.5">
                <FileText className="w-3 h-3" />
                <span>Story Outline</span>
              </label>
              <textarea
                id="doc-project-notes"
                rows={3}
                value={project.projectNotes || ''}
                onChange={(e) => onUpdateProjectNotes(e.target.value)}
                placeholder="Outline acts, interview timestamps, archival sources..."
                className="w-full rounded-lg bg-[#121213] border border-transparent focus:border-[#00E5F5]/50 p-2.5 text-xs text-neutral-200 placeholder:text-neutral-500 outline-none resize-y"
              />
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
