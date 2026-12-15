import type { MediaAsset, ProjectDocument, TimelineClip, TimelineTrack } from '../types/editor';
import type { SidebarTab } from '../components/ResourceSidebar';
import { analyzeAudioSamples } from './audioSync';
import { distributeWordTimingsForText } from './subtitles';
import {
  createDefaultAdjustments,
  createDefaultAudioDsp,
  createDefaultTransform,
} from './timeline';

export const SHOWCASE_PROJECT_ID = 'showcase-space-documentary-v1';
export const SHOWCASE_PROJECT_NAME = 'Touch Cut Showcase — Space Documentary';
export const SHOWCASE_DISMISSED_KEY = 'touch_cut_showcase_deleted_v1';

export const SHOWCASE_MEDIA_IDS = {
  cosmos: 'showcase-media-cosmos-v1',
  orbit: 'showcase-media-orbit-v1',
  observatory: 'showcase-media-observatory-v1',
  music: 'showcase-media-music-v1',
  voiceover: 'showcase-media-vo-v1',
} as const;

export const SHOWCASE_SCENE_URLS = {
  cosmos: '/src/assets/images/space_cosmos_nebula_1797319040798.jpg',
  orbit: '/src/assets/images/earth_orbit_dawn_1797319041121.jpg',
  observatory: '/src/assets/images/observatory_milkyway_1797319039403.jpg',
} as const;

export interface ShowcaseSlideSpec {
  id: 'hero' | 'captions' | 'timeline' | 'doc-map' | 'shorts';
  num: string;
  shortLabel: string;
  title: string;
  caption: string;
  seekTime: number;
  toolTab: SidebarTab;
}

export const SHOWCASE_SLIDE_SPECS: ShowcaseSlideSpec[] = [
  {
    id: 'hero',
    num: '01',
    shortLabel: 'Documentary Hero',
    title: 'Documentary Hero & Bangla Title Reveal',
    caption:
      'Space Documentary opener combining 16:9 cosmic Ken Burns motion with crisp Bangla & English title typography.',
    seekTime: 1.6,
    toolTab: 'text',
  },
  {
    id: 'captions',
    num: '02',
    shortLabel: 'Bangla Captions',
    title: 'Bangla Captions Over Orbital Footage',
    caption:
      'Word-by-word cyan highlight subtitles and location pin lower-third synced over Earth orbital sunrise.',
    seekTime: 5.6,
    toolTab: 'captions',
  },
  {
    id: 'timeline',
    num: '03',
    shortLabel: 'Multi-Track Timeline',
    title: 'Multi-Track Timeline & Studio Editing',
    caption:
      'Layered video, Doc graphics, Bangla captions, voiceover ducking, and interactive stage handles in one workspace.',
    seekTime: 8.4,
    toolTab: 'media',
  },
  {
    id: 'doc-map',
    num: '04',
    shortLabel: 'Doc Toolkit & Map',
    title: 'Doc Toolkit · Orbital Trajectory Map',
    caption:
      'Animated Dhaka Station to Lunar Gate trajectory route rendered directly over Milky Way observatory footage.',
    seekTime: 13.6,
    toolTab: 'doc',
  },
  {
    id: 'shorts',
    num: '05',
    shortLabel: '9:16 Shorts Mode',
    title: 'Vertical 9:16 Reels & Shorts Reframe',
    caption:
      'Instant vertical social reframe of the Space Documentary with blurred backdrop fill and punchy Bangla captions.',
    seekTime: 5.6,
    toolTab: 'captions',
  },
];

export function isShowcaseProject(project: Pick<ProjectDocument, 'id'> | null | undefined): boolean {
  return Boolean(project && project.id === SHOWCASE_PROJECT_ID);
}

export function hasShowcaseBeenDismissed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(SHOWCASE_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function markShowcaseDismissed(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SHOWCASE_DISMISSED_KEY, '1');
  } catch {
    // ignore storage errors
  }
}

export function clearShowcaseDismissed(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SHOWCASE_DISMISSED_KEY);
  } catch {
    // ignore storage errors
  }
}

function encodeMonoWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([view], { type: 'audio/wav' });
}

function buildShowcaseSynthScore(durationSec = 16): { asset: MediaAsset; blob: Blob } {
  const sampleRate = 22050;
  const totalSamples = Math.floor(durationSec * sampleRate);
  const samples = new Float32Array(totalSamples);
  const bpm = 100;
  const beatInterval = 60 / bpm;
  const chordRoots = [146.83, 174.61, 220, 196];

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const beatPos = t / beatInterval;
    const beatFrac = beatPos - Math.floor(beatPos);
    const beatIndex = Math.floor(beatPos);
    const root = chordRoots[Math.floor(beatIndex / 4) % chordRoots.length];

    const pad =
      0.15 * Math.sin(2 * Math.PI * root * t) +
      0.09 * Math.sin(2 * Math.PI * root * 1.5 * t) +
      0.05 * Math.sin(2 * Math.PI * root * 2 * t);
    const pulse = Math.exp(-beatFrac * 14) * 0.36 * Math.sin(2 * Math.PI * (62 + 48 * Math.exp(-beatFrac * 18)) * (beatFrac * beatInterval));
    samples[i] = Math.max(-0.88, Math.min(0.88, pad + pulse));
  }

  const analysis = analyzeAudioSamples(samples, sampleRate, 96);
  const blob = encodeMonoWav(samples, sampleRate);
  return {
    asset: {
      id: SHOWCASE_MEDIA_IDS.music,
      name: 'Cinematic Space Score',
      mediaType: 'audio',
      source: 'synth-audio',
      duration: durationSec,
      width: 0,
      height: 0,
      mimeType: 'audio/wav',
      waveform: analysis.waveform,
      beats: analysis.beats,
      bpm,
      synthPreset: 'synth-cine',
      createdAt: 1_760_000_000_100,
    },
    blob,
  };
}

function buildShowcaseNarrationTrack(durationSec = 14.5): { asset: MediaAsset; blob: Blob } {
  const sampleRate = 22050;
  const totalSamples = Math.floor(durationSec * sampleRate);
  const samples = new Float32Array(totalSamples);

  // Subtle warm documentary voice-cadence envelope (spoken phrase bursts with breath pauses)
  const phrases: Array<[number, number, number]> = [
    [0.4, 3.3, 152],
    [3.8, 7.1, 164],
    [7.6, 10.9, 158],
    [11.4, 14.1, 148],
  ];

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    let val = 0;
    for (const [start, end, f0] of phrases) {
      if (t >= start && t <= end) {
        const local = t - start;
        const span = end - start;
        const syll = 0.45 + 0.55 * Math.abs(Math.sin(local * 7.4));
        const edge = Math.min(1, local / 0.14) * Math.min(1, (span - local) / 0.18);
        const harm =
          0.11 * Math.sin(2 * Math.PI * f0 * t) +
          0.07 * Math.sin(2 * Math.PI * (f0 * 2) * t) +
          0.04 * Math.sin(2 * Math.PI * (f0 * 3) * t);
        val = harm * syll * edge;
        break;
      }
    }
    samples[i] = val;
  }

  const analysis = analyzeAudioSamples(samples, sampleRate, 96);
  const blob = encodeMonoWav(samples, sampleRate);
  return {
    asset: {
      id: SHOWCASE_MEDIA_IDS.voiceover,
      name: 'Bangla Doc Narration (Voiceover)',
      mediaType: 'audio',
      source: 'voiceover',
      duration: durationSec,
      width: 0,
      height: 0,
      mimeType: 'audio/wav',
      waveform: analysis.waveform,
      beats: analysis.beats,
      createdAt: 1_760_000_000_200,
    },
    blob,
  };
}

export interface ShowcaseSeedBundle {
  project: ProjectDocument;
  mediaAssets: MediaAsset[];
  blobs: Array<{ assetId: string; blob: Blob }>;
}

export function createShowcaseSeedBundle(): ShowcaseSeedBundle {
  const now = Date.now();
  const tracks: TimelineTrack[] = [
    { id: 'track-text-1', type: 'text', label: 'Text', muted: false, hidden: false, locked: false, order: 0 },
    { id: 'track-effect-1', type: 'effect', label: 'Effects', muted: false, hidden: false, locked: false, order: 1 },
    { id: 'track-overlay-1', type: 'overlay', label: 'Video 2 · Doc', muted: false, hidden: false, locked: false, order: 2 },
    { id: 'track-main-1', type: 'main', label: 'Main', muted: false, hidden: false, locked: false, order: 3 },
    { id: 'track-audio-1', type: 'audio', label: 'Audio 1 · Music', muted: false, hidden: false, locked: false, order: 4 },
    { id: 'track-audio-2', type: 'audio', label: 'Audio 2 · Narration', muted: false, hidden: false, locked: false, order: 5 },
  ];

  const music = buildShowcaseSynthScore(16);
  const voiceover = buildShowcaseNarrationTrack(14.5);

  const visualAssets: MediaAsset[] = [
    {
      id: SHOWCASE_MEDIA_IDS.cosmos,
      name: 'Cosmos Nebula — Deep Space',
      mediaType: 'image',
      source: 'local',
      duration: 6,
      width: 1280,
      height: 720,
      mimeType: 'image/jpeg',
      streamUrl: SHOWCASE_SCENE_URLS.cosmos,
      thumbnailDataUrl: SHOWCASE_SCENE_URLS.cosmos,
      filmstrip: [SHOWCASE_SCENE_URLS.cosmos],
      createdAt: now - 3000,
    },
    {
      id: SHOWCASE_MEDIA_IDS.orbit,
      name: 'Earth Orbital Sunrise',
      mediaType: 'image',
      source: 'local',
      duration: 6,
      width: 1280,
      height: 720,
      mimeType: 'image/jpeg',
      streamUrl: SHOWCASE_SCENE_URLS.orbit,
      thumbnailDataUrl: SHOWCASE_SCENE_URLS.orbit,
      filmstrip: [SHOWCASE_SCENE_URLS.orbit],
      createdAt: now - 2000,
    },
    {
      id: SHOWCASE_MEDIA_IDS.observatory,
      name: 'Milky Way Observatory',
      mediaType: 'image',
      source: 'local',
      duration: 6,
      width: 1280,
      height: 720,
      mimeType: 'image/jpeg',
      streamUrl: SHOWCASE_SCENE_URLS.observatory,
      thumbnailDataUrl: SHOWCASE_SCENE_URLS.observatory,
      filmstrip: [SHOWCASE_SCENE_URLS.observatory],
      createdAt: now - 1000,
    },
  ];

  const cue1Text = 'মহাকাশের গভীর থেকে পৃথিবীর প্রথম ভোরের আলো';
  const cue2Text = 'নতুন কক্ষপথে যাত্রা শুরু করল বাংলা ডকুমেন্টারি মিশন';

  const clips: TimelineClip[] = [
    // Main visual sequence (18s total)
    {
      id: 'sc-main-1',
      trackId: 'track-main-1',
      trackType: 'main',
      mediaId: SHOWCASE_MEDIA_IDS.cosmos,
      name: 'Cosmos Nebula — Deep Space',
      startTime: 0,
      duration: 6,
      trimStart: 0,
      sourceDuration: 6,
      speed: 1,
      volume: 1,
      muted: false,
      fadeIn: 0,
      fadeOut: 0,
      transitionIn: 'none',
      transitionDuration: 0.4,
      filter: 'vivid',
      adjustments: { ...createDefaultAdjustments(), contrast: 8, saturation: 10, vignette: 18 },
      transform: createDefaultTransform(),
      kenBurns: 'zoom-in',
      kenBurnsIntensity: 1.15,
    },
    {
      id: 'sc-main-2',
      trackId: 'track-main-1',
      trackType: 'main',
      mediaId: SHOWCASE_MEDIA_IDS.orbit,
      name: 'Earth Orbital Sunrise',
      startTime: 6,
      duration: 6,
      trimStart: 0,
      sourceDuration: 6,
      speed: 1,
      volume: 1,
      muted: false,
      fadeIn: 0,
      fadeOut: 0,
      transitionIn: 'cross-dissolve',
      transitionDuration: 0.7,
      filter: 'teal-orange',
      adjustments: { ...createDefaultAdjustments(), contrast: 6, vignette: 14 },
      transform: createDefaultTransform(),
      kenBurns: 'pan-right',
      kenBurnsIntensity: 1.12,
    },
    {
      id: 'sc-main-3',
      trackId: 'track-main-1',
      trackType: 'main',
      mediaId: SHOWCASE_MEDIA_IDS.observatory,
      name: 'Milky Way Observatory',
      startTime: 12,
      duration: 6,
      trimStart: 0,
      sourceDuration: 6,
      speed: 1,
      volume: 1,
      muted: false,
      fadeIn: 0,
      fadeOut: 0,
      transitionIn: 'fade',
      transitionDuration: 0.6,
      filter: 'cool-cine',
      adjustments: { ...createDefaultAdjustments(), contrast: 10, vignette: 20 },
      transform: createDefaultTransform(),
      kenBurns: 'diagonal-zoom',
      kenBurnsIntensity: 1.16,
    },

    // Hero Documentary Title + Bangla Subhead
    {
      id: 'sc-title-hero',
      trackId: 'track-text-1',
      trackType: 'text',
      name: 'Title · মহাকাশ অভিযান',
      startTime: 0.2,
      duration: 3.8,
      trimStart: 0,
      sourceDuration: 3.8,
      speed: 1,
      volume: 1,
      muted: false,
      fadeIn: 0,
      fadeOut: 0,
      transitionIn: 'fade',
      transitionDuration: 0.35,
      filter: 'none',
      adjustments: createDefaultAdjustments(),
      transform: { ...createDefaultTransform(), x: 0, y: -0.04, scale: 1 },
      textStyle: {
        text: 'মহাকাশ অভিযান · SPACE ODYSSEY',
        fontFamily: 'Noto Sans Bengali',
        fontSize: 54,
        color: '#F8FAFC',
        backgroundColor: 'rgba(10, 14, 22, 0.72)',
        strokeColor: '#04060A',
        strokeWidth: 3,
        shadowEnabled: true,
        shadowColor: 'rgba(0, 229, 209, 0.35)',
        shadowBlur: 18,
        shadowOffsetX: 0,
        shadowOffsetY: 6,
        align: 'center',
        animation: 'pop',
      },
    },

    // Bangla Word-Highlighted Captions
    {
      id: 'sc-captions-bn',
      trackId: 'track-text-1',
      trackType: 'text',
      name: 'Bangla Captions (Synced)',
      startTime: 4.3,
      duration: 7.1,
      trimStart: 0,
      sourceDuration: 7.1,
      speed: 1,
      volume: 1,
      muted: false,
      fadeIn: 0,
      fadeOut: 0,
      transitionIn: 'none',
      transitionDuration: 0.2,
      filter: 'none',
      adjustments: createDefaultAdjustments(),
      transform: { ...createDefaultTransform(), x: 0, y: 0.34, scale: 1 },
      textStyle: {
        text: cue1Text,
        fontFamily: 'Noto Sans Bengali',
        fontSize: 38,
        color: '#F8FAFC',
        backgroundColor: 'rgba(10, 13, 20, 0.86)',
        strokeColor: '#000000',
        strokeWidth: 2,
        isSubtitle: true,
        wordHighlightEnabled: true,
        wordHighlightColor: '#00E5D1',
        wordActiveTextColor: '#090B0E',
        align: 'center',
        animation: 'fade',
        subtitleCues: [
          {
            id: 'sc-cue-1',
            startTime: 0,
            endTime: 3.5,
            text: cue1Text,
            words: distributeWordTimingsForText(cue1Text, 3.5),
          },
          {
            id: 'sc-cue-2',
            startTime: 3.5,
            endTime: 7.1,
            text: cue2Text,
            words: distributeWordTimingsForText(cue2Text, 3.6),
          },
        ],
      },
    },

    // Location Pin Doc Card during Orbital Sunrise
    {
      id: 'sc-doc-card',
      trackId: 'track-overlay-1',
      trackType: 'overlay',
      name: 'Doc Card · Low Earth Orbit',
      startTime: 4.6,
      duration: 6.2,
      trimStart: 0,
      sourceDuration: 6.2,
      speed: 1,
      volume: 1,
      muted: false,
      fadeIn: 0,
      fadeOut: 0,
      transitionIn: 'fade',
      transitionDuration: 0.3,
      filter: 'none',
      adjustments: createDefaultAdjustments(),
      transform: createDefaultTransform(),
      docCard: {
        variant: 'location-pin',
        primaryText: 'Low Earth Orbit · 408 km',
        secondaryText: 'পৃথিবীর কক্ষপথ · Sunrise Corridor',
        accentColor: '#00E5D1',
        position: 'top-left',
      },
    },

    // Doc Trajectory Map over Milky Way Observatory
    {
      id: 'sc-doc-map',
      trackId: 'track-overlay-1',
      trackType: 'overlay',
      name: 'Doc Map · Mission Orbit',
      startTime: 11.8,
      duration: 3.6,
      trimStart: 0,
      sourceDuration: 3.6,
      speed: 1,
      volume: 1,
      muted: false,
      fadeIn: 0,
      fadeOut: 0,
      transitionIn: 'fade',
      transitionDuration: 0.35,
      filter: 'none',
      adjustments: createDefaultAdjustments(),
      transform: { ...createDefaultTransform(), x: 0, y: -0.02, scale: 0.96 },
      docMap: {
        title: 'Mission Orbit Path · Dhaka to Lunar Gate',
        style: 'dark-atlas',
        points: [
          { label: 'Dhaka Station', x: 0.2, y: 0.68 },
          { label: 'LEO 408 km', x: 0.52, y: 0.42 },
          { label: 'Lunar Gate', x: 0.82, y: 0.26 },
        ],
        lineColor: '#00E5D1',
        showVehicle: true,
      },
    },

    // Doc Telemetry Bar Chart
    {
      id: 'sc-doc-chart',
      trackId: 'track-overlay-1',
      trackType: 'overlay',
      name: 'Doc Chart · Orbital Speed',
      startTime: 15.6,
      duration: 2.4,
      trimStart: 0,
      sourceDuration: 2.4,
      speed: 1,
      volume: 1,
      muted: false,
      fadeIn: 0,
      fadeOut: 0,
      transitionIn: 'fade',
      transitionDuration: 0.25,
      filter: 'none',
      adjustments: createDefaultAdjustments(),
      transform: createDefaultTransform(),
      docChart: {
        mode: 'bar-chart',
        theme: 'dark-glass',
        title: 'Orbital Velocity Telemetry',
        subtitle: 'Mission stages (km/h)',
        value: 27600,
        startValue: 0,
        prefix: '',
        suffix: ' km/h',
        decimals: 0,
        accentColor: '#00E5D1',
        items: [
          { label: 'Launch', value: 7800, color: '#38BDF8' },
          { label: 'LEO Orbit', value: 27600, color: '#00E5D1' },
          { label: 'Escape', value: 40200, color: '#F59E0B' },
        ],
      },
    },

    // Background Music Track (Auto-Ducking Enabled)
    {
      id: 'sc-audio-music',
      trackId: 'track-audio-1',
      trackType: 'audio',
      mediaId: SHOWCASE_MEDIA_IDS.music,
      name: 'Cinematic Space Score',
      startTime: 0,
      duration: 16,
      trimStart: 0,
      sourceDuration: 16,
      speed: 1,
      volume: 0.72,
      muted: false,
      fadeIn: 0.6,
      fadeOut: 1.0,
      transitionIn: 'none',
      transitionDuration: 0,
      filter: 'none',
      adjustments: createDefaultAdjustments(),
      transform: createDefaultTransform(),
      audioRole: 'music',
      audioDsp: {
        ...createDefaultAudioDsp(),
        ducking: true,
        duckingAmount: 0.55,
      },
    },

    // Documentary Narration Track
    {
      id: 'sc-audio-vo',
      trackId: 'track-audio-2',
      trackType: 'audio',
      mediaId: SHOWCASE_MEDIA_IDS.voiceover,
      name: 'Bangla Doc Narration (Voiceover)',
      startTime: 0.8,
      duration: 14.5,
      trimStart: 0,
      sourceDuration: 14.5,
      speed: 1,
      volume: 0.92,
      muted: false,
      fadeIn: 0.15,
      fadeOut: 0.25,
      transitionIn: 'none',
      transitionDuration: 0,
      filter: 'none',
      adjustments: createDefaultAdjustments(),
      transform: createDefaultTransform(),
      audioRole: 'voiceover',
    },
  ];

  const project: ProjectDocument = {
    id: SHOWCASE_PROJECT_ID,
    name: SHOWCASE_PROJECT_NAME,
    aspectRatio: '16:9',
    fps: 30,
    backgroundColor: '#0A0D14',
    canvasBlur: 0,
    canvasResolution: '1080p',
    defaultDucking: { enabled: true, amount: 0.55 },
    exportSettings: {
      resolution: '1080p',
      fps: 30,
      format: 'mp4-auto',
      quality: 'high',
    },
    tracks,
    clips,
    beatMarkers: music.asset.beats || [0.6, 1.2, 1.8, 2.4, 3.0, 3.6, 4.2, 4.8],
    markers: [
      { id: 'sc-mk-1', time: 1.6, label: 'Hero Title', note: 'Bangla + English title card', color: '#00E5F5' },
      { id: 'sc-mk-2', time: 5.6, label: 'Bangla Captions', note: 'Word-highlighted subtitles', color: '#00C4CC' },
      { id: 'sc-mk-3', time: 8.4, label: 'Orbital Dawn', note: 'Earth sunrise sequence', color: '#F59E0B' },
      { id: 'sc-mk-4', time: 13.6, label: 'Doc Route Map', note: 'Dhaka to Lunar trajectory', color: '#38BDF8' },
      { id: 'sc-mk-5', time: 16.5, label: 'Telemetry Chart', note: 'Orbital velocity bars', color: '#10B981' },
    ],
    projectNotes:
      'Built-in Demo Showcase: Bangla Space Documentary combining Ken Burns cosmos footage, word-highlighted Bangla captions, synthesized voiceover ducking, animated Doc route map & orbital chart.',
    thumbnailDataUrl: SHOWCASE_SCENE_URLS.cosmos,
    createdAt: now - 86_400_000,
    updatedAt: now - 300_000,
  };

  return {
    project,
    mediaAssets: [...visualAssets, music.asset, voiceover.asset],
    blobs: [
      { assetId: music.asset.id, blob: music.blob },
      { assetId: voiceover.asset.id, blob: voiceover.blob },
    ],
  };
}

/**
 * Safely blends the Showcase demo project into an existing Saved Projects list
 * without ever modifying, renaming, or deleting any existing user projects.
 */
export function mergeShowcaseIntoProjects(
  existingProjects: ProjectDocument[],
  showcaseProject: ProjectDocument
): ProjectDocument[] {
  if (existingProjects.some((p) => p.id === showcaseProject.id)) {
    return existingProjects;
  }
  return [...existingProjects, showcaseProject].sort((a, b) => b.updatedAt - a.updatedAt);
}
