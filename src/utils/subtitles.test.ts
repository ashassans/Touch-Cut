import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSubtitleCuesFromScript,
  cuesToSubtitleClips,
  distributeWordTimingsForText,
  exportClipsToSrt,
  parseSrtOrVtt,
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

test('distributeWordTimingsForText spans full duration monotonically', () => {
  const timings = distributeWordTimingsForText('Touch Cut AI captions', 2.4);
  assert.equal(timings.length, 4);
  assert.equal(timings[0].start, 0);
  assert.equal(timings[3].end, 2.4);
  for (let i = 0; i < timings.length; i++) {
    assert.ok(timings[i].end > timings[i].start);
  }
});
