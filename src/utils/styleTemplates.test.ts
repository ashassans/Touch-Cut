import assert from 'node:assert/strict';
import test from 'node:test';
import type { ProjectDocument, TimelineClip } from '../types/editor';
import {
  applyStyleTemplateToProject,
  createProjectFromStyleTemplate,
  extractStyleTemplateFromProject,
} from './styleTemplates';
import { createDefaultAdjustments, createDefaultAudioDsp, createDefaultTracks, createDefaultTransform } from './timeline';

function makeSampleProject(): ProjectDocument {
  const tracks = createDefaultTracks();
  const mainTrack = tracks.find((t) => t.type === 'main')!;
  const audioTrack = tracks.find((t) => t.type === 'audio')!;
  const textTrack = tracks.find((t) => t.type === 'text')!;

  const mainClip: TimelineClip = {
    id: 'vid-1',
    trackId: mainTrack.id,
    trackType: 'main',
    mediaId: 'media-video-99',
    name: 'Footage.mp4',
    startTime: 0,
    duration: 8,
    trimStart: 1.5,
    sourceDuration: 20,
    speed: 1,
    volume: 1,
    muted: false,
    fadeIn: 0,
    fadeOut: 0,
    transitionIn: 'none',
    transitionDuration: 0.4,
    filter: 'none',
    adjustments: createDefaultAdjustments(),
    transform: createDefaultTransform(),
  };

  const musicClip: TimelineClip = {
    id: 'bgm-1',
    trackId: audioTrack.id,
    trackType: 'audio',
    mediaId: 'media-bgm-1',
    name: 'Lo-Fi Bed',
    startTime: 0,
    duration: 8,
    trimStart: 0,
    sourceDuration: 12,
    speed: 1,
    volume: 0.8,
    muted: false,
    fadeIn: 0,
    fadeOut: 0,
    transitionIn: 'none',
    transitionDuration: 0,
    filter: 'none',
    adjustments: createDefaultAdjustments(),
    transform: createDefaultTransform(),
    audioRole: 'music',
    audioDsp: {
      ...createDefaultAudioDsp(),
      ducking: true,
      duckingAmount: 0.65,
    },
  };

  const textClip: TimelineClip = {
    id: 'sub-1',
    trackId: textTrack.id,
    trackType: 'text',
    name: 'Subtitles (2)',
    startTime: 0.5,
    duration: 4,
    trimStart: 0,
    sourceDuration: 0,
    speed: 1,
    volume: 1,
    muted: false,
    fadeIn: 0,
    fadeOut: 0,
    transitionIn: 'none',
    transitionDuration: 0,
    filter: 'none',
    adjustments: createDefaultAdjustments(),
    transform: { x: 0, y: 0.3, scale: 1, rotation: 0, opacity: 1 },
    textStyle: {
      text: 'স্বাধীনতা ও *অসাধারণ* গল্প',
      fontFamily: 'Baloo Da 2',
      fontSize: 44,
      color: '#FFFFFF',
      backgroundColor: 'rgba(9,9,11,0.75)',
      strokeColor: '#000000',
      strokeWidth: 3,
      shadowEnabled: true,
      shadowColor: 'rgba(0,0,0,0.85)',
      shadowBlur: 10,
      shadowOffsetX: 0,
      shadowOffsetY: 3,
      gradientEnabled: false,
      gradientStart: '#3B82F6',
      gradientEnd: '#06B6D4',
      gradientAngle: 90,
      wordHighlightEnabled: true,
      wordHighlightColor: '#FACC15',
      wordActiveTextColor: '#09090B',
      isSubtitle: true,
      align: 'center',
      animation: 'keyword-punch',
    },
  };

  return {
    id: 'proj-src',
    name: 'Source Project',
    aspectRatio: '9:16',
    fps: 60,
    backgroundColor: '#121216',
    canvasBlur: 4,
    canvasResolution: '1080p',
    exportSettings: {
      resolution: '1080p',
      fps: 60,
      format: 'mp4-auto',
      quality: 'high',
    },
    tracks,
    clips: [mainClip, musicClip, textClip],
    beatMarkers: [1, 2],
    markers: [{ id: 'm1', time: 1, label: 'Hook', note: '', color: '#38BDF8' }],
    projectNotes: 'Notes',
    createdAt: 1000,
    updatedAt: 2000,
  };
}

test('extractStyleTemplateFromProject captures caption style, canvas, ducking, and export settings', () => {
  const src = makeSampleProject();
  const tpl = extractStyleTemplateFromProject(src, 'Bangla Doc Dark', {
    id: 'tpl-1',
    isDefault: true,
  });

  assert.equal(tpl.name, 'Bangla Doc Dark');
  assert.equal(tpl.isDefault, true);
  assert.equal(tpl.captionStyle.fontFamily, 'Baloo Da 2');
  assert.equal(tpl.captionStyle.animation, 'keyword-punch');
  assert.equal(tpl.captionStyle.wordHighlightColor, '#FACC15');
  assert.equal(tpl.canvas.aspectRatio, '9:16');
  assert.equal(tpl.canvas.fps, 60);
  assert.equal(tpl.ducking.enabled, true);
  assert.equal(tpl.ducking.amount, 0.65);
  assert.equal(tpl.exportSettings.format, 'mp4-auto');
});

test('applyStyleTemplateToProject restyles captions & canvas while NEVER deleting user media or text content', () => {
  const src = makeSampleProject();
  const tpl = extractStyleTemplateFromProject(src, 'Bangla Doc Dark', { id: 'tpl-1' });

  const targetTracks = createDefaultTracks();
  const target: ProjectDocument = {
    id: 'proj-target',
    name: 'Target Cut',
    aspectRatio: '16:9',
    fps: 30,
    backgroundColor: '#000000',
    tracks: targetTracks,
    clips: [
      {
        ...src.clips[0],
        id: 'target-vid',
        mediaId: 'user-media-42',
        trackId: targetTracks[0].id,
      },
      {
        ...src.clips[1],
        id: 'target-bgm',
        mediaId: 'user-bgm-7',
        trackId: targetTracks[4].id,
        audioDsp: { ...createDefaultAudioDsp(), ducking: false, duckingAmount: 0.2 },
      },
      {
        ...src.clips[2],
        id: 'target-sub',
        trackId: targetTracks[2].id,
        textStyle: {
          ...src.clips[2].textStyle!,
          text: 'Keep my exact Bengali text',
          fontFamily: 'Plus Jakarta Sans',
          animation: 'fade',
        },
      },
    ],
    beatMarkers: [],
    markers: [{ id: 'tm1', time: 2, label: 'Keep Marker', note: '', color: '#F59E0B' }],
    createdAt: 1000,
    updatedAt: 1000,
  };

  const applied = applyStyleTemplateToProject(target, tpl);
  assert.equal(applied.clips.length, 3);
  assert.equal(applied.clips[0].mediaId, 'user-media-42');
  assert.equal(applied.clips[0].trimStart, 1.5);
  assert.equal(applied.clips[1].mediaId, 'user-bgm-7');
  assert.equal(applied.clips[1].audioDsp?.ducking, true);
  assert.equal(applied.clips[1].audioDsp?.duckingAmount, 0.65);
  assert.equal(applied.clips[2].textStyle?.text, 'Keep my exact Bengali text');
  assert.equal(applied.clips[2].textStyle?.fontFamily, 'Baloo Da 2');
  assert.equal(applied.clips[2].textStyle?.animation, 'keyword-punch');
  assert.equal(applied.aspectRatio, '9:16');
  assert.equal(applied.fps, 60);
  assert.equal(applied.markers?.length, 1);
});

test('createProjectFromStyleTemplate seeds a new project with template defaults', () => {
  const src = makeSampleProject();
  const tpl = extractStyleTemplateFromProject(src, 'Bangla Doc Dark', { id: 'tpl-1' });
  const fresh = createProjectFromStyleTemplate('Episode 2', tpl, 'proj-ep2');

  assert.equal(fresh.id, 'proj-ep2');
  assert.equal(fresh.name, 'Episode 2');
  assert.equal(fresh.clips.length, 0);
  assert.equal(fresh.defaultCaptionStyle?.fontFamily, 'Baloo Da 2');
  assert.equal(fresh.defaultDucking?.amount, 0.65);
  assert.equal(fresh.exportSettings?.fps, 60);
  assert.equal(fresh.appliedTemplateId, 'tpl-1');
});
