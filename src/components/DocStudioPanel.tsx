import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Bookmark,
  Calendar,
  Columns2,
  EyeOff,
  FileText,
  Highlighter,
  Loader2,
  MapPin,
  Navigation,
  Newspaper,
  Pause,
  Play,
  Plus,
  Sparkles,
  Square,
  Trash2,
  TrendingUp,
  Volume2,
  ZoomIn,
} from 'lucide-react';
import type {
  AnnotationKind,
  DocCardConfig,
  DocChartConfig,
  DocMapConfig,
  DocNewspaperConfig,
  DocSplitCompareConfig,
  DocTimelineBarConfig,
  KenBurnsPreset,
  MarkerColor,
  ProjectDocument,
  TimelineClip,
  TimelineMarker,
  TtsVoiceName,
} from '../types/editor';
import { base64ToAudioBlob, requestTtsNarration } from '../services/ttsClient';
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
  onGenerateTtsVoiceover: (params: {
    text: string;
    voiceName: TtsVoiceName;
    style: string;
    audioBlob: Blob;
  }) => Promise<void>;
  onApplyKenBurns: (preset: KenBurnsPreset) => void;
  onAddDocCard: (card: DocCardConfig, label: string) => void;
  onAddDocChart: (cfg: DocChartConfig, label: string) => void;
  onAddDocNewspaper: (cfg: DocNewspaperConfig, label: string) => void;
  onAddDocSplitCompare: (cfg: DocSplitCompareConfig, label: string) => void;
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

type DocSubSection = 'all' | 'voice' | 'cards' | 'data' | 'redaction' | 'maps' | 'notes';

const TTS_VOICES: Array<{ id: TtsVoiceName; label: string; desc: string }> = [
  { id: 'Charon', label: 'Charon', desc: 'Deep Documentary' },
  { id: 'Kore', label: 'Kore', desc: 'Warm Studio' },
  { id: 'Fenrir', label: 'Fenrir', desc: 'Bold Investigative' },
  { id: 'Puck', label: 'Puck', desc: 'Clear Narrative' },
  { id: 'Zephyr', label: 'Zephyr', desc: 'Calm Storyteller' },
];

const TTS_STYLES: Array<{ id: string; label: string }> = [
  { id: 'Calm, authoritative documentary narrator', label: 'Documentary' },
  { id: 'Investigative journalist, serious and measured', label: 'Investigative' },
  { id: 'Warm, reflective historian', label: 'Historian' },
  { id: 'Clear, crisp broadcast news anchor', label: 'News Anchor' },
  { id: 'Dramatic, cinematic storyteller', label: 'Dramatic' },
];

const DOC_CARD_TEMPLATES: Array<{ label: string; desc: string; card: DocCardConfig }> = [
  {
    label: 'Speaker Lower Third',
    desc: 'Accent bar nameplate',
    card: {
      variant: 'lower-third-accent',
      primaryText: 'Dr. Farhana Rahman',
      secondaryText: 'Lead Historian · Archive Desk',
      accentColor: '#3B82F6',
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
      accentColor: '#3B82F6',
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
      accentColor: '#3B82F6',
      position: 'center',
    },
  },
];

const NEWSPAPER_TEMPLATES: Array<{ label: string; desc: string; cfg: DocNewspaperConfig }> = [
  {
    label: 'Aged Newsprint Zoom',
    desc: 'Headline + yellow marker sweep',
    cfg: {
      publication: 'THE DAILY CHRONICLE',
      date: 'DECEMBER 16, 1971',
      headline: 'Historic Turning Point Reshapes the Region',
      highlightQuote: 'Witnesses described an unforgettable dawn as crowds gathered across the city square.',
      bodySnippet: 'Official dispatches confirmed major developments throughout the afternoon.',
      sourceTag: 'National Archive · Folio 14B',
      paperStyle: 'aged-newsprint',
      highlightColor: '#FACC15',
      zoomIntensity: 1.2,
      tiltDeg: -1.5,
    },
  },
  {
    label: 'Editorial Print Cutout',
    desc: 'Crisp modern investigative print',
    cfg: {
      publication: 'INVESTIGATIVE REPORT',
      date: 'SPECIAL EDITION',
      headline: 'Audit Reveals Hidden Pattern in Public Records',
      highlightQuote: 'More than 74% of urban corridors transformed rapidly within two decades.',
      bodySnippet: 'Cross-referenced satellite imagery and census filings support the timeline.',
      sourceTag: 'Public Records · Verified',
      paperStyle: 'clean-editorial',
      highlightColor: '#38BDF8',
      zoomIntensity: 1.16,
      tiltDeg: 0,
    },
  },
  {
    label: 'Classified Dossier Memo',
    desc: 'Declassified cable & redaction feel',
    cfg: {
      publication: 'DECLASSIFIED CABLE // SEC-09',
      date: 'RELEASED ARCHIVE',
      headline: 'Field Assessment Summary: Northern Sector',
      highlightQuote: 'Immediate reallocation of supply lines recorded at 04:30 local time.',
      bodySnippet: 'Cleared for documentary citation under historical access act.',
      sourceTag: 'Declassified · Box 22',
      paperStyle: 'classified-memo',
      highlightColor: '#FACC15',
      zoomIntensity: 1.24,
      tiltDeg: 1.5,
    },
  },
];

const CHART_TEMPLATES: Array<{
  label: string;
  desc: string;
  icon: 'counter' | 'bar' | 'line';
  cfg: DocChartConfig;
}> = [
  {
    label: 'Animated Stat Counter',
    desc: 'Smooth number roll-up card',
    icon: 'counter',
    cfg: {
      mode: 'counter',
      theme: 'dark-glass',
      title: 'URBAN POPULATION GROWTH',
      subtitle: 'Recorded increase over 25 years',
      value: 74.8,
      startValue: 0,
      prefix: '+',
      suffix: '%',
      decimals: 1,
      accentColor: '#3B82F6',
      items: [
        { label: '2000', value: 28 },
        { label: '2012', value: 52 },
        { label: '2026', value: 75 },
      ],
    },
  },
  {
    label: 'Animated Bar Comparison',
    desc: 'Staggered horizontal bars',
    icon: 'bar',
    cfg: {
      mode: 'bar-chart',
      theme: 'dark-glass',
      title: 'REGIONAL SHIFT BY DECADE',
      subtitle: 'Index Score',
      value: 92,
      startValue: 0,
      prefix: '',
      suffix: '%',
      decimals: 0,
      accentColor: '#3B82F6',
      items: [
        { label: '1990', value: 24, color: '#60A5FA' },
        { label: '2005', value: 49, color: '#3B82F6' },
        { label: '2015', value: 71, color: '#2563EB' },
        { label: '2026', value: 92, color: '#F59E0B' },
      ],
    },
  },
  {
    label: 'Trend Line Chart',
    desc: 'Animated curve & data nodes',
    icon: 'line',
    cfg: {
      mode: 'line-trend',
      theme: 'blueprint',
      title: 'HISTORICAL GROWTH TRAJECTORY',
      subtitle: 'Millions',
      value: 172,
      startValue: 40,
      prefix: '',
      suffix: 'M',
      decimals: 0,
      accentColor: '#38BDF8',
      items: [
        { label: '1971', value: 67 },
        { label: '1991', value: 111 },
        { label: '2011', value: 149 },
        { label: '2026', value: 175 },
      ],
    },
  },
];

const SPLIT_TEMPLATES: Array<{ label: string; desc: string; cfg: DocSplitCompareConfig }> = [
  {
    label: 'Before / After Wipe',
    desc: 'Animated raw vs graded reveal',
    cfg: {
      layout: 'vertical-wipe',
      compareMode: 'grade-vs-raw',
      splitPosition: 0.52,
      animateWipe: true,
      leftLabel: 'BEFORE',
      rightLabel: 'AFTER',
      dividerColor: '#FFFFFF',
      dividerWidth: 3,
    },
  },
  {
    label: 'Side-by-Side Dual Frame',
    desc: 'Compare two eras or clips',
    cfg: {
      layout: 'horizontal-split',
      compareMode: 'two-clips',
      splitPosition: 0.5,
      animateWipe: false,
      leftLabel: '1971',
      rightLabel: '2026',
      dividerColor: '#3B82F6',
      dividerWidth: 3,
    },
  },
  {
    label: 'Top / Bottom Split',
    desc: 'Stacked visual comparison',
    cfg: {
      layout: 'top-bottom',
      compareMode: 'two-clips',
      splitPosition: 0.5,
      animateWipe: false,
      leftLabel: 'ARCHIVE',
      rightLabel: 'PRESENT',
      dividerColor: '#FFFFFF',
      dividerWidth: 3,
    },
  },
];

const MARKER_COLORS: MarkerColor[] = ['#38BDF8', '#F59E0B', '#FB7185', '#A78BFA', '#10B981'];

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
    <span className="text-xs text-zinc-300 group-hover:text-white transition-colors">
      {label}
    </span>
    <span
      className={`w-7 h-4 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
        checked ? 'bg-[#00E5D1]' : 'bg-[#2E3138]'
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

export interface VoiceNarrationSectionProps {
  playheadTime: number;
  isRecordingVo: boolean;
  voElapsedSec: number;
  voLevel: number;
  playWhileRecording: boolean;
  autoDuckOnVo: boolean;
  onTogglePlayWhileRecording: () => void;
  onToggleAutoDuckOnVo: () => void;
  onStartVoiceoverRecording: () => void;
  onStopVoiceoverRecording: () => void;
  onGenerateTtsVoiceover: (params: {
    text: string;
    voiceName: TtsVoiceName;
    style: string;
    audioBlob: Blob;
  }) => Promise<void>;
  onLoudnessMatchAll: () => void;
}

export const VoiceNarrationSection: React.FC<VoiceNarrationSectionProps> = ({
  playheadTime,
  isRecordingVo,
  voElapsedSec,
  voLevel,
  playWhileRecording,
  autoDuckOnVo,
  onTogglePlayWhileRecording,
  onToggleAutoDuckOnVo,
  onStartVoiceoverRecording,
  onStopVoiceoverRecording,
  onGenerateTtsVoiceover,
  onLoudnessMatchAll,
}) => {
  const meterBarRef = useRef<HTMLDivElement | null>(null);
  const [ttsText, setTtsText] = useState('');
  const [ttsVoice, setTtsVoice] = useState<TtsVoiceName>('Charon');
  const [ttsStyle, setTtsStyle] = useState(TTS_STYLES[0].id);
  const [ttsBusy, setTtsBusy] = useState(false);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const [ttsPreviewPlaying, setTtsPreviewPlaying] = useState(false);
  const cachedTtsRef = useRef<{
    key: string;
    blob: Blob;
    objectUrl: string;
  } | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (meterBarRef.current) {
      meterBarRef.current.style.width = `${Math.min(100, Math.round(voLevel * 100))}%`;
    }
  }, [voLevel]);

  useEffect(() => {
    return () => {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current = null;
      }
      if (cachedTtsRef.current) {
        URL.revokeObjectURL(cachedTtsRef.current.objectUrl);
      }
    };
  }, []);

  const getOrGenerateTtsBlob = async (): Promise<{ blob: Blob; objectUrl: string }> => {
    const trimmed = ttsText.trim();
    if (!trimmed) {
      throw new Error('Enter narration script text first.');
    }
    const cacheKey = `${ttsVoice}::${ttsStyle}::${trimmed}`;
    if (cachedTtsRef.current && cachedTtsRef.current.key === cacheKey) {
      return {
        blob: cachedTtsRef.current.blob,
        objectUrl: cachedTtsRef.current.objectUrl,
      };
    }

    const resp = await requestTtsNarration({
      text: trimmed,
      voiceName: ttsVoice,
      style: ttsStyle,
    });
    const blob = base64ToAudioBlob(resp.audioBase64, resp.mimeType);
    if (cachedTtsRef.current) {
      URL.revokeObjectURL(cachedTtsRef.current.objectUrl);
    }
    const objectUrl = URL.createObjectURL(blob);
    cachedTtsRef.current = { key: cacheKey, blob, objectUrl };
    return { blob, objectUrl };
  };

  const handlePreviewTts = async () => {
    if (ttsPreviewPlaying && previewAudioRef.current) {
      previewAudioRef.current.pause();
      setTtsPreviewPlaying(false);
      return;
    }
    setTtsError(null);
    setTtsBusy(true);
    try {
      const { objectUrl } = await getOrGenerateTtsBlob();
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      const audio = new Audio(objectUrl);
      previewAudioRef.current = audio;
      audio.onended = () => setTtsPreviewPlaying(false);
      audio.onerror = () => setTtsPreviewPlaying(false);
      await audio.play();
      setTtsPreviewPlaying(true);
    } catch (err) {
      setTtsError(err instanceof Error ? err.message : 'Unable to preview AI narration');
    } finally {
      setTtsBusy(false);
    }
  };

  const handleInsertTtsToTimeline = async () => {
    setTtsError(null);
    setTtsBusy(true);
    try {
      const { blob } = await getOrGenerateTtsBlob();
      await onGenerateTtsVoiceover({
        text: ttsText.trim(),
        voiceName: ttsVoice,
        style: ttsStyle,
        audioBlob: blob,
      });
    } catch (err) {
      setTtsError(err instanceof Error ? err.message : 'Failed to generate AI voiceover');
    } finally {
      setTtsBusy(false);
    }
  };

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-white">Text to speech & Voiceover</h3>
        <span className="font-mono-num tabular-nums text-[11px] text-zinc-400">
          {isRecordingVo ? `Rec ${formatTimecode(voElapsedSec)}` : formatTimecode(playheadTime)}
        </span>
      </div>

      {/* AI Text-to-Speech Narrator */}
      <div className="p-3 rounded-lg bg-[#0F1114] border border-[#2E3138] space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#00E5D1]" />
            <span>AI Narrator (Text-to-Speech)</span>
          </span>
          <span className="text-[10px] text-zinc-400 font-mono-num tabular-nums">
            {ttsText.length}/2500
          </span>
        </div>

        <textarea
          rows={3}
          value={ttsText}
          onChange={(e) => {
            setTtsText(e.target.value);
            if (ttsError) setTtsError(null);
          }}
          aria-label="AI Narrator script"
          placeholder="Write narration script (English or Bangla)..."
          className="w-full rounded-lg bg-[#22252B] border border-[#2E3138] focus:border-[#00E5D1] p-2 text-xs text-white placeholder:text-zinc-500 outline-none resize-y"
        />

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <label htmlFor="tts-voice-select" className="text-[11px] text-zinc-400 block">
              Narrator Voice
            </label>
            <select
              id="tts-voice-select"
              value={ttsVoice}
              onChange={(e) => setTtsVoice(e.target.value as TtsVoiceName)}
              className="w-full h-7 rounded-lg bg-[#22252B] border border-[#2E3138] px-2 text-xs text-zinc-100 outline-none cursor-pointer"
            >
              {TTS_VOICES.map((v) => (
                <option key={v.id} value={v.id} className="bg-[#17191D]">
                  {v.label} · {v.desc}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="tts-style-select" className="text-[11px] text-zinc-400 block">
              Tone / Style
            </label>
            <select
              id="tts-style-select"
              value={ttsStyle}
              onChange={(e) => setTtsStyle(e.target.value)}
              className="w-full h-7 rounded-lg bg-[#22252B] border border-[#2E3138] px-2 text-xs text-zinc-100 outline-none cursor-pointer"
            >
              {TTS_STYLES.map((st) => (
                <option key={st.id} value={st.id} className="bg-[#17191D]">
                  {st.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {ttsError && (
          <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-300">
            {ttsError}
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={ttsBusy || !ttsText.trim()}
            onClick={() => void handlePreviewTts()}
            className="h-8 px-2.5 rounded-lg bg-[#22252B] hover:bg-[#2A2E36] disabled:opacity-50 border border-[#2E3138] text-xs font-medium text-zinc-100 flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            {ttsPreviewPlaying ? (
              <Pause className="w-3.5 h-3.5 text-[#00E5D1]" />
            ) : (
              <Play className="w-3.5 h-3.5 text-[#00E5D1]" />
            )}
            <span>{ttsPreviewPlaying ? 'Stop' : 'Preview'}</span>
          </button>
          <button
            type="button"
            disabled={ttsBusy || !ttsText.trim()}
            onClick={() => void handleInsertTtsToTimeline()}
            className="flex-1 h-8 px-3 rounded-lg bg-[#00E5D1] hover:bg-[#00CBB9] disabled:opacity-50 text-xs font-semibold text-[#090B0E] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            {ttsBusy ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Generating...</span>
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5" />
                <span>Generate & Add to Timeline</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Microphone Recorder Card */}
      <div className="p-3 rounded-lg bg-[#0F1114] border border-[#2E3138] space-y-3">
        <div className="flex items-center gap-2.5">
          {!isRecordingVo ? (
            <button
              type="button"
              onClick={onStartVoiceoverRecording}
              className="h-8 px-3 rounded-lg bg-[#22252B] hover:bg-[#2A2E36] border border-[#2E3138] text-white text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer shrink-0"
            >
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
              <span>Record Mic</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onStopVoiceoverRecording}
              className="h-8 px-3 rounded-lg bg-rose-500 hover:bg-rose-600 text-white text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer shrink-0"
            >
              <Square className="w-3 h-3 fill-current" />
              <span>Stop ({voElapsedSec.toFixed(1)}s)</span>
            </button>
          )}

          <div className="flex-1 space-y-1">
            <div className="h-1.5 rounded-full bg-[#22252B] overflow-hidden">
              <div
                ref={meterBarRef}
                className={`h-full rounded-full transition-all duration-75 ${
                  isRecordingVo ? 'bg-gradient-to-r from-[#00E5D1] to-rose-400' : 'bg-zinc-600'
                }`}
                style={{ width: `${Math.min(100, Math.round(voLevel * 100))}%` }}
              />
            </div>
            <p className="text-[10px] text-zinc-400">
              {isRecordingVo ? 'Capturing microphone...' : 'Inserts on audio track at playhead'}
            </p>
          </div>
        </div>

        <div className="pt-2 border-t border-[#2E3138] space-y-1">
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
        className="w-full h-8 px-3 rounded-lg bg-[#22252B] hover:bg-[#2A2E36] border border-[#2E3138] text-xs font-medium text-zinc-100 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
      >
        <Volume2 className="w-3.5 h-3.5 text-[#00E5D1]" />
        <span>Match All Speech Loudness (-14 LUFS)</span>
      </button>
    </section>
  );
};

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
  onGenerateTtsVoiceover,
  onApplyKenBurns,
  onAddDocCard,
  onAddDocChart,
  onAddDocNewspaper,
  onAddDocSplitCompare,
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

  const sortedMarkers = [...(project.markers || [])].sort((a, b) => a.time - b.time);
  const activeKb = selectedClip?.kenBurns || 'none';

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#17191D]">
      {/* Sub-Navigation Strip */}
      <div className="px-3 py-2 border-b border-[#2E3138] flex flex-wrap items-center gap-1 shrink-0">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'voice', label: 'Voice & AI' },
            { id: 'data', label: 'Charts & Split' },
            { id: 'cards', label: 'Cards & News' },
            { id: 'redaction', label: 'Motion & Blur' },
            { id: 'maps', label: 'Maps' },
            { id: 'notes', label: 'Markers' },
          ] as Array<{ id: DocSubSection; label: string }>
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSection(item.id)}
            className={`px-2 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              section === item.id
                ? 'bg-[#22252B] text-[#00E5D1] border border-[#00E5D1]/50'
                : 'text-zinc-400 hover:text-white hover:bg-[#22252B]/70'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-5 tc-scroll">
        {/* Voiceover Studio & AI Narrator TTS */}
        {(section === 'all' || section === 'voice') && (
          <VoiceNarrationSection
            playheadTime={playheadTime}
            isRecordingVo={isRecordingVo}
            voElapsedSec={voElapsedSec}
            voLevel={voLevel}
            playWhileRecording={playWhileRecording}
            autoDuckOnVo={autoDuckOnVo}
            onTogglePlayWhileRecording={onTogglePlayWhileRecording}
            onToggleAutoDuckOnVo={onToggleAutoDuckOnVo}
            onStartVoiceoverRecording={onStartVoiceoverRecording}
            onStopVoiceoverRecording={onStopVoiceoverRecording}
            onGenerateTtsVoiceover={onGenerateTtsVoiceover}
            onLoudnessMatchAll={onLoudnessMatchAll}
          />
        )}

        {/* Animated Charts & Split-Screen Comparison */}
        {(section === 'all' || section === 'data') && (
          <section className="space-y-4 pt-4 border-t border-[#2E3138]">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <BarChart3 className="w-3.5 h-3.5 text-[#00E5D1]" />
                  <span>Animated Charts & Counters</span>
                </h3>
              </div>
              <div className="space-y-1.5">
                {CHART_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => onAddDocChart(tpl.cfg, tpl.label)}
                    className="w-full text-left p-2.5 rounded-lg bg-[#22252B]/80 hover:bg-[#22252B] border border-[#2E3138] hover:border-[#00E5D1]/60 flex items-center justify-between gap-2.5 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[#0F1114] border border-[#2E3138] flex items-center justify-center shrink-0">
                        {tpl.icon === 'line' ? (
                          <TrendingUp className="w-4 h-4 text-[#00E5D1]" />
                        ) : (
                          <BarChart3 className="w-4 h-4 text-[#00E5D1]" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-white truncate">{tpl.label}</p>
                        <p className="text-[11px] text-zinc-400 truncate">{tpl.desc}</p>
                      </div>
                    </div>
                    <Plus className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Columns2 className="w-3.5 h-3.5 text-[#00E5D1]" />
                <span>Split-Screen Comparison</span>
              </h3>
              <div className="space-y-1.5">
                {SPLIT_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => onAddDocSplitCompare(tpl.cfg, tpl.label)}
                    className="w-full text-left p-2.5 rounded-lg bg-[#22252B]/80 hover:bg-[#22252B] border border-[#2E3138] hover:border-[#00E5D1]/60 flex items-center justify-between gap-2.5 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[#0F1114] border border-[#2E3138] flex items-center justify-center shrink-0">
                        <Columns2 className="w-4 h-4 text-[#00E5D1]" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-white truncate">{tpl.label}</p>
                        <p className="text-[11px] text-zinc-400 truncate">{tpl.desc}</p>
                      </div>
                    </div>
                    <Plus className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Newspaper / Document Zoom-in Cards & Lower Thirds */}
        {(section === 'all' || section === 'cards') && (
          <section className="space-y-4 pt-4 border-t border-[#2E3138]">
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Newspaper className="w-3.5 h-3.5 text-amber-400" />
                <span>Newspaper & Document Zoom Cards</span>
              </h3>
              <div className="space-y-1.5">
                {NEWSPAPER_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => onAddDocNewspaper(tpl.cfg, tpl.label)}
                    className="w-full text-left p-2.5 rounded-lg bg-[#22252B]/80 hover:bg-[#22252B] border border-[#2E3138] hover:border-[#00E5D1]/60 flex items-center justify-between gap-2.5 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[#EFE5CE] text-zinc-900 flex items-center justify-center shrink-0">
                        <Newspaper className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-white truncate">{tpl.label}</p>
                        <p className="text-[11px] text-zinc-400 truncate">{tpl.desc}</p>
                      </div>
                    </div>
                    <Plus className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-white">Lower Thirds & Cards</h3>
              <div className="grid grid-cols-2 gap-2">
                {DOC_CARD_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => onAddDocCard(tpl.card, tpl.label)}
                    className="group text-left rounded-lg bg-[#22252B]/80 hover:bg-[#22252B] border border-[#2E3138] hover:border-[#00E5D1]/60 overflow-hidden transition-colors cursor-pointer"
                  >
                    <div className="h-11 bg-[#0F1114] px-2.5 flex items-center relative">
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
                          <p className="text-[8px] text-zinc-400 truncate">
                            {tpl.card.secondaryText}
                          </p>
                        </div>
                      </div>
                      <span className="opacity-0 group-hover:opacity-100 absolute right-1.5 bottom-1.5 w-4 h-4 rounded-full bg-[#00E5D1] text-[#090B0E] flex items-center justify-center transition-opacity">
                        <Plus className="w-2.5 h-2.5 stroke-[2.5]" />
                      </span>
                    </div>
                    <div className="p-2">
                      <p className="text-xs font-medium text-white truncate">{tpl.label}</p>
                      <p className="text-[11px] text-zinc-400 truncate">{tpl.desc}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Ken Burns Motion Presets */}
        {(section === 'all' || section === 'redaction') && (
          <section className="space-y-2.5 pt-4 border-t border-[#2E3138]">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-white flex items-center gap-1.5">
                <ZoomIn className="w-3.5 h-3.5 text-[#00E5D1]" />
                <span>Ken Burns Motion</span>
              </h3>
              {activeKb !== 'none' && (
                <span className="text-xs text-[#00E5D1]">{activeKb}</span>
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
                    className={`text-left px-2.5 py-2 rounded-lg border transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#00E5D1]/15 text-white border-[#00E5D1]'
                        : 'bg-[#22252B]/80 hover:bg-[#22252B] text-zinc-300 border-[#2E3138]'
                    }`}
                  >
                    <p className="text-xs font-medium truncate">{kb.label}</p>
                    <p className="text-[10px] text-zinc-400 truncate">{kb.desc}</p>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Document Highlight & Privacy Blur */}
        {(section === 'all' || section === 'redaction') && (
          <section className="space-y-2.5 pt-4 border-t border-[#2E3138]">
            <div>
              <h3 className="text-xs font-semibold text-white">Document Mark & Privacy</h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Drag or keyframe-track directly on the video preview.
              </p>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => onAddAnnotation('highlight')}
                className="py-2.5 px-2 rounded-lg bg-[#22252B] hover:bg-[#2A2E36] border border-[#2E3138] text-center space-y-1 transition-colors cursor-pointer"
              >
                <Highlighter className="w-4 h-4 text-amber-300 mx-auto" />
                <span className="block text-xs font-medium text-zinc-100">Highlight</span>
              </button>
              <button
                type="button"
                onClick={() => onAddAnnotation('blur')}
                className="py-2.5 px-2 rounded-lg bg-[#22252B] hover:bg-[#2A2E36] border border-[#2E3138] text-center space-y-1 transition-colors cursor-pointer"
              >
                <EyeOff className="w-4 h-4 text-[#00E5D1] mx-auto" />
                <span className="block text-xs font-medium text-zinc-100">Face Blur</span>
              </button>
              <button
                type="button"
                onClick={() => onAddAnnotation('pixelate')}
                className="py-2.5 px-2 rounded-lg bg-[#22252B] hover:bg-[#2A2E36] border border-[#2E3138] text-center space-y-1 transition-colors cursor-pointer"
              >
                <EyeOff className="w-4 h-4 text-zinc-300 mx-auto" />
                <span className="block text-xs font-medium text-zinc-100">Pixelate</span>
              </button>
            </div>
          </section>
        )}

        {/* Map Route & Timeline Progress Bar */}
        {(section === 'all' || section === 'maps') && (
          <section className="space-y-2.5 pt-4 border-t border-[#2E3138]">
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
                      lineColor: '#00E5D1',
                      showVehicle: true,
                    },
                    'Animated Map Route'
                  )
                }
                className="w-full text-left p-2.5 rounded-lg bg-[#22252B]/80 hover:bg-[#22252B] border border-[#2E3138] hover:border-[#00E5D1]/60 flex items-center justify-between gap-2.5 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#0F1114] border border-[#2E3138] flex items-center justify-center shrink-0">
                    <Navigation className="w-3.5 h-3.5 text-[#00E5D1]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-white truncate">Animated City Route</p>
                    <p className="text-[11px] text-zinc-400 truncate">Waypoints with moving travel path</p>
                  </div>
                </div>
                <Plus className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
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
                className="w-full text-left p-2.5 rounded-lg bg-[#22252B]/80 hover:bg-[#22252B] border border-[#2E3138] hover:border-[#00E5D1]/60 flex items-center justify-between gap-2.5 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#231D15] border border-[#2E3138] flex items-center justify-center shrink-0">
                    <MapPin className="w-3.5 h-3.5 text-amber-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-white truncate">Vintage Archive Map</p>
                    <p className="text-[11px] text-zinc-400 truncate">Warm parchment historical atlas</p>
                  </div>
                </div>
                <Plus className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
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
                      accentColor: '#00E5D1',
                      style: 'minimal-bar',
                    },
                    'Timeline Progress Bar'
                  )
                }
                className="w-full text-left p-2.5 rounded-lg bg-[#22252B]/80 hover:bg-[#22252B] border border-[#2E3138] hover:border-[#00E5D1]/60 flex items-center justify-between gap-2.5 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#0F1114] border border-[#2E3138] flex items-center justify-center shrink-0">
                    <Calendar className="w-3.5 h-3.5 text-[#00E5D1]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-white truncate">Chronology Progress Bar</p>
                    <p className="text-[11px] text-zinc-400 truncate">Animated milestone year bar</p>
                  </div>
                </div>
                <Plus className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              </button>
            </div>
          </section>
        )}

        {/* Timeline Markers & Story Notes */}
        {(section === 'all' || section === 'notes') && (
          <section className="space-y-3 pt-4 border-t border-[#2E3138]">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Bookmark className="w-3.5 h-3.5 text-amber-400" />
                <span>Markers & Story Script</span>
              </h3>
              <span className="text-xs font-mono-num tabular-nums text-zinc-400">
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
                className="flex-1 h-8 px-2.5 rounded-lg bg-[#22252B] border border-[#2E3138] focus:border-[#00E5D1] text-xs text-white placeholder:text-zinc-500 outline-none"
              />
              <button
                type="submit"
                className="h-8 px-3 rounded-lg bg-[#22252B] hover:bg-[#2A2E36] border border-[#2E3138] text-white text-xs font-medium cursor-pointer shrink-0"
              >
                Mark (M)
              </button>
            </form>

            {sortedMarkers.length > 0 && (
              <div className="space-y-2">
                {sortedMarkers.map((m) => (
                  <div
                    key={m.id}
                    className="p-2.5 rounded-lg bg-[#0F1114] border border-[#2E3138] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSeek(m.time)}
                        className="font-mono-num tabular-nums text-xs font-medium hover:underline cursor-pointer shrink-0"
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
                          className="p-0.5 ml-0.5 text-zinc-500 hover:text-rose-400 cursor-pointer"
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
                      className="w-full rounded-lg bg-[#22252B] border border-[#2E3138] px-2.5 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-500 outline-none resize-none"
                    />
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-1.5 pt-1">
              <label htmlFor="doc-project-notes" className="text-xs font-medium text-zinc-400 flex items-center gap-1.5">
                <FileText className="w-3 h-3" />
                <span>Story Outline</span>
              </label>
              <textarea
                id="doc-project-notes"
                rows={3}
                value={project.projectNotes || ''}
                onChange={(e) => onUpdateProjectNotes(e.target.value)}
                placeholder="Outline acts, interview timestamps, archival sources..."
                className="w-full rounded-lg bg-[#22252B] border border-[#2E3138] focus:border-[#00E5D1] p-2.5 text-xs text-zinc-200 placeholder:text-zinc-500 outline-none resize-y"
              />
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
