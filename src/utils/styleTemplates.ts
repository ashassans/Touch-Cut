import type {
  ProjectDocument,
  ProjectExportSettings,
  StyleTemplate,
  TemplateCaptionStyle,
  TextStyle,
  TimelineClip,
} from '../types/editor';
import { createDefaultAudioDsp, createDefaultTracks } from './timeline';

export const DEFAULT_EXPORT_SETTINGS: ProjectExportSettings = {
  resolution: '1080p',
  fps: 30,
  format: 'webm-vp8',
  quality: 'high',
};

export const DEFAULT_TEMPLATE_CAPTION_STYLE: TemplateCaptionStyle = {
  fontFamily: 'Plus Jakarta Sans',
  fontSize: 38,
  color: '#FFFFFF',
  backgroundColor: 'rgba(0,0,0,0.72)',
  strokeColor: '#000000',
  strokeWidth: 2,
  shadowEnabled: true,
  shadowColor: 'rgba(0,0,0,0.8)',
  shadowBlur: 8,
  shadowOffsetX: 0,
  shadowOffsetY: 2,
  gradientEnabled: false,
  gradientStart: '#38BDF8',
  gradientEnd: '#3B82F6',
  gradientAngle: 90,
  wordHighlightEnabled: false,
  wordHighlightColor: '#FACC15',
  wordActiveTextColor: '#09090B',
  align: 'center',
  animation: 'word-pop',
  positionY: 0.34,
};

function pickTemplateCaptionSource(
  project: ProjectDocument,
  selectedClipId?: string | null
): { style: TextStyle; y: number } | null {
  const selected = selectedClipId
    ? project.clips.find((c) => c.id === selectedClipId && c.trackType === 'text' && c.textStyle)
    : undefined;
  const sub = project.clips.find((c) => c.trackType === 'text' && c.textStyle?.isSubtitle);
  const anyText = project.clips.find((c) => c.trackType === 'text' && c.textStyle);
  const source = selected || sub || anyText;
  if (!source?.textStyle) return null;
  return {
    style: source.textStyle,
    y: source.transform.y,
  };
}

function pickTemplateDuckingSource(
  project: ProjectDocument,
  selectedClipId?: string | null
): { enabled: boolean; amount: number } {
  const selectedMusic = selectedClipId
    ? project.clips.find((c) => c.id === selectedClipId && c.audioDsp)
    : undefined;
  const musicClip = project.clips.find(
    (c) =>
      (c.audioRole === 'music' || c.audioRole === 'ambient') &&
      Boolean(c.audioDsp)
  );
  const anyDucked = project.clips.find((c) => Boolean(c.audioDsp?.ducking));
  const source = selectedMusic || musicClip || anyDucked;
  if (source?.audioDsp) {
    return {
      enabled: source.audioDsp.ducking,
      amount: source.audioDsp.duckingAmount,
    };
  }
  if (project.defaultDucking) {
    return { ...project.defaultDucking };
  }
  return { enabled: true, amount: 0.55 };
}

export function extractStyleTemplateFromProject(
  project: ProjectDocument,
  name: string,
  opts?: {
    id?: string;
    selectedClipId?: string | null;
    exportSettings?: ProjectExportSettings;
    isDefault?: boolean;
  }
): StyleTemplate {
  const now = Date.now();
  const capSource = pickTemplateCaptionSource(project, opts?.selectedClipId);
  const baseCap = capSource?.style || project.defaultCaptionStyle || DEFAULT_TEMPLATE_CAPTION_STYLE;

  const captionStyle: TemplateCaptionStyle = {
    fontFamily: baseCap.fontFamily,
    fontSize: baseCap.fontSize,
    color: baseCap.color,
    backgroundColor: baseCap.backgroundColor,
    strokeColor: baseCap.strokeColor,
    strokeWidth: baseCap.strokeWidth,
    shadowEnabled: baseCap.shadowEnabled,
    shadowColor: baseCap.shadowColor,
    shadowBlur: baseCap.shadowBlur,
    shadowOffsetX: baseCap.shadowOffsetX,
    shadowOffsetY: baseCap.shadowOffsetY,
    gradientEnabled: baseCap.gradientEnabled,
    gradientStart: baseCap.gradientStart,
    gradientEnd: baseCap.gradientEnd,
    gradientAngle: baseCap.gradientAngle,
    wordHighlightEnabled: baseCap.wordHighlightEnabled,
    wordHighlightColor: baseCap.wordHighlightColor,
    wordActiveTextColor: baseCap.wordActiveTextColor,
    align: baseCap.align,
    animation: baseCap.animation,
    positionY: capSource ? capSource.y : (project.defaultCaptionStyle?.positionY ?? 0.34),
  };

  const ducking = pickTemplateDuckingSource(project, opts?.selectedClipId);
  const exp = opts?.exportSettings || project.exportSettings || {
    ...DEFAULT_EXPORT_SETTINGS,
    resolution: project.canvasResolution || '1080p',
    fps: project.fps === 24 || project.fps === 60 ? project.fps : 30,
  };

  return {
    id: opts?.id || `tpl-${now}-${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim() || 'Custom Style',
    isDefault: Boolean(opts?.isDefault),
    captionStyle,
    canvas: {
      aspectRatio: project.aspectRatio,
      backgroundColor: project.backgroundColor,
      canvasBlur: project.canvasBlur ?? 0,
      canvasResolution: project.canvasResolution || exp.resolution || '1080p',
      fps: project.fps || exp.fps || 30,
    },
    ducking,
    exportSettings: { ...exp },
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Applies a StyleTemplate to `project` while strictly preserving ALL user media clips,
 * timeline timings, text strings/cues, audio files, and markers.
 */
export function applyStyleTemplateToProject(
  project: ProjectDocument,
  template: StyleTemplate
): ProjectDocument {
  const { captionStyle, canvas, ducking, exportSettings } = template;

  const updatedClips: TimelineClip[] = project.clips.map((clip) => {
    if (clip.trackType === 'text' && clip.textStyle) {
      return {
        ...clip,
        transform: {
          ...clip.transform,
          y:
            clip.textStyle.isSubtitle && captionStyle.positionY !== undefined
              ? captionStyle.positionY
              : clip.transform.y,
        },
        textStyle: {
          ...clip.textStyle,
          fontFamily: captionStyle.fontFamily,
          fontSize: captionStyle.fontSize,
          color: captionStyle.color,
          backgroundColor: captionStyle.backgroundColor,
          strokeColor: captionStyle.strokeColor,
          strokeWidth: captionStyle.strokeWidth,
          shadowEnabled: captionStyle.shadowEnabled,
          shadowColor: captionStyle.shadowColor,
          shadowBlur: captionStyle.shadowBlur,
          shadowOffsetX: captionStyle.shadowOffsetX,
          shadowOffsetY: captionStyle.shadowOffsetY,
          gradientEnabled: captionStyle.gradientEnabled,
          gradientStart: captionStyle.gradientStart,
          gradientEnd: captionStyle.gradientEnd,
          gradientAngle: captionStyle.gradientAngle,
          wordHighlightEnabled: captionStyle.wordHighlightEnabled,
          wordHighlightColor: captionStyle.wordHighlightColor,
          wordActiveTextColor: captionStyle.wordActiveTextColor,
          align: captionStyle.align,
          animation: captionStyle.animation,
        },
      };
    }

    const isMusicOrAmbient =
      clip.audioRole === 'music' ||
      clip.audioRole === 'ambient' ||
      (clip.trackType === 'audio' &&
        clip.audioRole !== 'voiceover' &&
        clip.audioRole !== 'dialogue');

    if (isMusicOrAmbient) {
      return {
        ...clip,
        audioDsp: {
          ...(clip.audioDsp || createDefaultAudioDsp()),
          ducking: ducking.enabled,
          duckingAmount: ducking.amount,
        },
      };
    }

    return clip;
  });

  return {
    ...project,
    aspectRatio: canvas.aspectRatio,
    backgroundColor: canvas.backgroundColor,
    canvasBlur: canvas.canvasBlur,
    canvasResolution: canvas.canvasResolution,
    fps: canvas.fps,
    defaultCaptionStyle: { ...captionStyle },
    defaultDucking: { ...ducking },
    exportSettings: { ...exportSettings },
    appliedTemplateId: template.id,
    clips: updatedClips,
    updatedAt: Date.now(),
  };
}

export function createProjectFromStyleTemplate(
  name: string,
  template: StyleTemplate | null | undefined,
  id = `proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
): ProjectDocument {
  const now = Date.now();
  if (!template) {
    return {
      id,
      name,
      aspectRatio: '9:16',
      fps: 30,
      backgroundColor: '#0F0F11',
      canvasBlur: 0,
      canvasResolution: '1080p',
      tracks: createDefaultTracks(),
      clips: [],
      beatMarkers: [],
      markers: [],
      projectNotes: '',
      createdAt: now,
      updatedAt: now,
    };
  }

  return {
    id,
    name,
    aspectRatio: template.canvas.aspectRatio,
    fps: template.canvas.fps,
    backgroundColor: template.canvas.backgroundColor,
    canvasBlur: template.canvas.canvasBlur,
    canvasResolution: template.canvas.canvasResolution,
    defaultCaptionStyle: { ...template.captionStyle },
    defaultDucking: { ...template.ducking },
    exportSettings: { ...template.exportSettings },
    appliedTemplateId: template.id,
    tracks: createDefaultTracks(),
    clips: [],
    beatMarkers: [],
    markers: [],
    projectNotes: '',
    createdAt: now,
    updatedAt: now,
  };
}
