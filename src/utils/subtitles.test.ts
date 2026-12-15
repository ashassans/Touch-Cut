import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSrtImportBatch,
  buildSubtitleCuesFromScript,
  cuesToSingleSubtitleClip,
  cuesToSubtitleClips,
  DEFAULT_SRT_IMPORT_OPTIONS,
  distributeWordTimingsForText,
  exportClipsToSrt,
  parseSrtOrVtt,
  resolveSubtitleCueAtTime,
  shiftSubtitleCues,
} from './subtitles';
import { createDefaultAdjustments, createDefaultTracks, createDefaultTransform } from './timeline';
import type { ProjectDocument } from '../types/editor';

test('parseSrtOrVtt parses both SRT and WEBVTT cues accurately', () => {
  const srt = `1
00:00:01,250 --> 00:00:03,500
Golden hour over the coast

2
00:00:04,000 --> 00:00:06,200
City lights turn on
`;
  const srtCues = parseSrtOrVtt(srt);
  assert.equal(srtCues.length, 2);
  assert.equal(srtCues[0].startTime, 1.25);
  assert.equal(srtCues[0].endTime, 3.5);
  assert.equal(srtCues[0].text, 'Golden hour over the coast');
  assert.equal(srtCues[1].startTime, 4);

  const vtt = `WEBVTT

00:01.500 --> 00:03.250 align:middle
<b>Night drive</b> in Tokyo
`;
  const vttCues = parseSrtOrVtt(vtt);
  assert.equal(vttCues.length, 1);
  assert.equal(vttCues[0].startTime, 1.5);
  assert.equal(vttCues[0].endTime, 3.25);
  assert.equal(vttCues[0].text, 'Night drive in Tokyo');
});

test('buildSubtitleCuesFromScript and exportClipsToSrt round-trip timed subtitle clips', () => {
  const cues = buildSubtitleCuesFromScript('First line\nSecond line', 0.5, 2.0);
  assert.equal(cues.length, 2);
  assert.equal(cues[0].startTime, 0.5);
  assert.equal(cues[1].startTime, 2.5);

  const clips = cuesToSubtitleClips(cues, 'track-text-1', undefined, {
    wordHighlight: true,
    highlightColor: '#FDE047',
  });
  assert.equal(clips.length, 2);
  assert.equal(clips[0].textStyle?.isSubtitle, true);
  assert.equal(clips[0].textStyle?.wordHighlightEnabled, true);
  assert.equal(clips[0].textStyle?.wordHighlightColor, '#FDE047');
  assert.equal(clips[0].textStyle?.words?.length, 2);
  assert.equal(clips[0].transform.y, 0.34);

  const exported = exportClipsToSrt(clips);
  assert.ok(exported.includes('00:00:00,500 --> 00:00:02,400'));
  assert.ok(exported.includes('Second line'));
});

test('cuesToSingleSubtitleClip packs multiple timed cues into one continuous timeline clip', () => {
  const cues = buildSubtitleCuesFromScript('Welcome to Touch Cut\nSmooth multi-track editing\nWith crisp animated subtitles', 1.0, 2.0);
  const single = cuesToSingleSubtitleClip(cues, 'track-text-1', 'sub-unified', {
    wordHighlight: true,
    highlightColor: '#3B82F6',
  });
  assert.ok(single);
  assert.equal(single.startTime, 1.0);
  assert.equal(single.duration, 5.9);
  assert.equal(single.textStyle?.subtitleCues?.length, 3);
  assert.equal(resolveSubtitleCueAtTime(single.textStyle, 0.5)?.text, 'Welcome to Touch Cut');
  assert.equal(resolveSubtitleCueAtTime(single.textStyle, 2.5)?.text, 'Smooth multi-track editing');
  assert.equal(resolveSubtitleCueAtTime(single.textStyle, 4.5)?.text, 'With crisp animated subtitles');

  const srt = exportClipsToSrt([single]);
  assert.ok(srt.includes('1\n00:00:01,000 --> 00:00:02,900\nWelcome to Touch Cut'));
  assert.ok(srt.includes('2\n00:00:03,000 --> 00:00:04,900\nSmooth multi-track editing'));
  assert.ok(srt.includes('3\n00:00:05,000 --> 00:00:06,900\nWith crisp animated subtitles'));
});

test('distributeWordTimingsForText spans full duration monotonically', () => {
  const timings = distributeWordTimingsForText('Touch Cut timed captions', 2.4);
  assert.equal(timings.length, 4);
  assert.equal(timings[0].start, 0);
  assert.equal(timings[3].end, 2.4);
  for (let i = 0; i < timings.length; i++) {
    assert.ok(timings[i].end > timings[i].start);
  }
});

test('buildSrtImportBatch shifts offset, adds markers, splits ONLY main video clips, and preserves voiceover', () => {
  assert.equal(DEFAULT_SRT_IMPORT_OPTIONS.createCaptions, true);
  assert.equal(DEFAULT_SRT_IMPORT_OPTIONS.addMarkers, true);
  assert.equal(DEFAULT_SRT_IMPORT_OPTIONS.splitMainVideoClips, false);
  assert.equal(DEFAULT_SRT_IMPORT_OPTIONS.offsetSec, 0);

  const tracks = createDefaultTracks();
  const mainTrack = tracks.find((t) => t.type === 'main')!;
  const audioTrack = tracks.find((t) => t.type === 'audio')!;

  const project: ProjectDocument = {
    id: 'p-srt',
    name: 'SRT Test',
    aspectRatio: '9:16',
    fps: 30,
    backgroundColor: '#000',
    tracks,
    clips: [
      {
        id: 'main-video-1',
        trackId: mainTrack.id,
        trackType: 'main',
        mediaId: 'm-vid',
        name: 'A-Roll',
        startTime: 0,
        duration: 10,
        trimStart: 0,
        sourceDuration: 15,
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
      },
      {
        id: 'vo-1',
        trackId: audioTrack.id,
        trackType: 'audio',
        mediaId: 'm-vo',
        name: 'Voiceover',
        startTime: 0,
        duration: 10,
        trimStart: 0,
        sourceDuration: 10,
        speed: 1,
        volume: 1,
        muted: false,
        fadeIn: 0,
        fadeOut: 0,
        transitionIn: 'none',
        transitionDuration: 0,
        filter: 'none',
        adjustments: createDefaultAdjustments(),
        transform: createDefaultTransform(),
        audioRole: 'voiceover',
      },
    ],
    beatMarkers: [],
    markers: [],
    createdAt: 1,
    updatedAt: 1,
  };

  const srt = `1
00:00:01,500 --> 00:00:03,500
প্রথম লাইন

2
00:00:04,500 --> 00:00:07,000
দ্বিতীয় লাইন

3
00:00:12,000 --> 00:00:14,000
Outside timeline cue`;

  const shifted = shiftSubtitleCues(parseSrtOrVtt(srt), 0.5);
  assert.equal(shifted[0].startTime, 2.0);
  assert.equal(shifted[1].endTime, 7.5);

  const batch = buildSrtImportBatch(project, srt, {
    createCaptions: true,
    addMarkers: true,
    splitMainVideoClips: true,
    offsetSec: 0.5,
  });

  // Cue 3 starts at 12.5s > timeline 10s so it must be skipped automatically
  assert.equal(batch.cueCount, 2);
  assert.equal(batch.skippedCount, 1);
  assert.equal(batch.addedMarkersCount, 2);
  assert.equal(batch.splitClipsCount, 4);
  assert.ok(batch.createdSubClipId);

  const nextMainClips = batch.nextProject.clips.filter((c) => c.trackType === 'main');
  assert.equal(nextMainClips.length, 5);

  const nextVoClips = batch.nextProject.clips.filter((c) => c.trackType === 'audio');
  assert.equal(nextVoClips.length, 1);
  assert.equal(nextVoClips[0].id, 'vo-1');
  assert.equal(nextVoClips[0].duration, 10);

  assert.equal(batch.nextProject.markers?.length, 2);
  assert.equal(batch.nextProject.markers?.[0].time, 2.0);
  assert.equal(batch.nextProject.markers?.[1].time, 5.0);
});

