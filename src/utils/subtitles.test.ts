import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSubtitleCuesFromScript,
  cuesToSingleSubtitleClip,
  cuesToSubtitleClips,
  distributeWordTimingsForText,
  exportClipsToSrt,
  parseSrtOrVtt,
  resolveSubtitleCueAtTime,
} from './subtitles';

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
  const timings = distributeWordTimingsForText('Touch Cut AI captions', 2.4);
  assert.equal(timings.length, 4);
  assert.equal(timings[0].start, 0);
  assert.equal(timings[3].end, 2.4);
  for (let i = 0; i < timings.length; i++) {
    assert.ok(timings[i].end > timings[i].start);
  }
});
