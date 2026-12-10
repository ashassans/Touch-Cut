import test from 'node:test';
import assert from 'node:assert/strict';
import type { TimelineClip } from '../types/editor';
import {
  addTimelineTrack,
  canClipMoveToTrack,
  cloneClipForClipboard,
  compactMainTrackClips,
  createDefaultAdjustments,
  createDefaultTracks,
  createDefaultTransform,
  getActiveClipsAtTime,
  getSourceTimeForClip,
  getTimelineDuration,
  groupClips,
  moveClipOnTrack,
  moveClipWithGroup,
  pasteClipAtTime,
  removeTimelineTrack,
  rippleDeleteClips,
  snapTime,
  splitClipAtTime,
  trimClipEdge,
  ungroupClips,
} from './timeline';

function makeClip(overrides: Partial<TimelineClip> = {}): TimelineClip {
  return {
    id: 'c1',
    trackId: 'track-main-1',
    trackType: 'main',
    mediaId: 'm1',
    name: 'Clip 1',
    startTime: 0,
    duration: 6,
    trimStart: 0,
    sourceDuration: 10,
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
    ...overrides,
  };
}

test('splitClipAtTime splits clip cleanly and preserves speed-scaled trimStart', () => {
  const clip = makeClip({ id: 'c1', startTime: 2, duration: 4, trimStart: 1, speed: 2 });
  const result = splitClipAtTime([clip], 'c1', 3.5, () => 'c1-part2');

  assert.equal(result.length, 2);
  assert.equal(result[0].duration, 1.5);
  assert.equal(result[0].trimStart, 1);

  assert.equal(result[1].id, 'c1-part2');
  assert.equal(result[1].startTime, 3.5);
  assert.equal(result[1].duration, 2.5);
  // 1.5s timeline at 2x speed advances source trimStart by 3s -> 1 + 3 = 4
  assert.equal(result[1].trimStart, 4);
});

test('splitClipAtTime ignores splits too close to clip edges', () => {
  const clip = makeClip({ startTime: 0, duration: 2 });
  const tooClose = splitClipAtTime([clip], 'c1', 0.1);
  assert.equal(tooClose.length, 1);
});

test('trimClipEdge clamps left and right edges to valid bounds', () => {
  const clip = makeClip({ startTime: 2, duration: 4, trimStart: 1, sourceDuration: 8, speed: 1 });
  const trimmedLeft = trimClipEdge(clip, 'left', 1, true);
  assert.equal(trimmedLeft.startTime, 3);
  assert.equal(trimmedLeft.duration, 3);
  assert.equal(trimmedLeft.trimStart, 2);

  // Right edge cannot exceed sourceDuration - trimStart = 7s
  const trimmedRight = trimClipEdge(clip, 'right', 10, true);
  assert.equal(trimmedRight.duration, 7);
});

test('snapTime snaps within threshold when enabled and ignores when disabled', () => {
  assert.equal(snapTime(4.92, [0, 5, 10], 0.15, true), 5);
  assert.equal(snapTime(4.92, [0, 5, 10], 0.15, false), 4.92);
});

test('moveClipOnTrack resolves overlaps against sibling clips', () => {
  const c1 = makeClip({ id: 'c1', startTime: 0, duration: 3 });
  const c2 = makeClip({ id: 'c2', startTime: 3, duration: 3 });
  const moved = moveClipOnTrack([c1, c2], 'c1', 3.2);
  const movedC1 = moved.find((c) => c.id === 'c1')!;
  assert.ok(movedC1.startTime >= 6 || movedC1.startTime <= 0);
});

test('compactMainTrackClips removes gaps on main track only', () => {
  const main1 = makeClip({ id: 'm1', startTime: 0, duration: 2 });
  const main2 = makeClip({ id: 'm2', startTime: 5, duration: 3 });
  const text1 = makeClip({ id: 't1', trackId: 'track-text-1', trackType: 'text', startTime: 4, duration: 2 });
  const compacted = compactMainTrackClips([main1, main2, text1], 'track-main-1');

  assert.equal(compacted.find((c) => c.id === 'm2')!.startTime, 2);
  assert.equal(compacted.find((c) => c.id === 't1')!.startTime, 4);
  assert.equal(getTimelineDuration(compacted), 6);
});

test('getActiveClipsAtTime sorts main below overlay and text and respects hidden tracks', () => {
  const tracks = createDefaultTracks();
  const main = makeClip({ id: 'm1', trackId: 'track-main-1', trackType: 'main', startTime: 0, duration: 5 });
  const overlay = makeClip({ id: 'o1', trackId: 'track-overlay-1', trackType: 'overlay', startTime: 1, duration: 3 });
  const text = makeClip({ id: 't1', trackId: 'track-text-1', trackType: 'text', startTime: 1, duration: 2 });

  const active = getActiveClipsAtTime([text, main, overlay], tracks, 1.5);
  assert.deepEqual(
    active.map((c) => c.id),
    ['m1', 'o1', 't1']
  );

  const sourceT = getSourceTimeForClip(makeClip({ startTime: 1, trimStart: 2, speed: 1.5, sourceDuration: 10 }), 3);
  assert.equal(sourceT, 5);
});

test('cloneClipForClipboard and pasteClipAtTime create non-overlapping copy', () => {
  const orig = makeClip({ id: 'c1', startTime: 0, duration: 3 });
  const copied = cloneClipForClipboard(orig);
  const { clips, pastedId } = pasteClipAtTime([orig], copied, 1.0, () => 'c2');

  assert.equal(clips.length, 2);
  const pasted = clips.find((c) => c.id === pastedId)!;
  assert.equal(pasted.startTime, 3);
});

test('addTimelineTrack and removeTimelineTrack support unlimited video and audio tracks', () => {
  const base = createDefaultTracks();
  const res1 = addTimelineTrack(base, 'overlay', () => 'track-overlay-2');
  const res2 = addTimelineTrack(res1.tracks, 'audio', () => 'track-audio-2');
  assert.equal(res2.tracks.length, 7);
  assert.equal(canClipMoveToTrack('main', 'overlay'), true);
  assert.equal(canClipMoveToTrack('audio', 'overlay'), false);

  const removed = removeTimelineTrack(res2.tracks, [], 'track-overlay-2');
  assert.equal(removed.tracks.length, 6);
  // Main track cannot be removed
  const safeMain = removeTimelineTrack(removed.tracks, [], 'track-main-1');
  assert.equal(safeMain.tracks.length, 6);
});

test('rippleDeleteClips pulls subsequent clips earlier and closes gap', () => {
  const c1 = makeClip({ id: 'c1', startTime: 0, duration: 2 });
  const c2 = makeClip({ id: 'c2', startTime: 2, duration: 3 });
  const c3 = makeClip({ id: 'c3', startTime: 5, duration: 2 });
  const after = rippleDeleteClips([c1, c2, c3], ['c2']);
  assert.equal(after.length, 2);
  assert.equal(after.find((c) => c.id === 'c3')!.startTime, 2);
});

test('groupClips, moveClipWithGroup, and ungroupClips keep grouped clips synchronized', () => {
  const v1 = makeClip({ id: 'v1', trackId: 'track-main-1', trackType: 'main', startTime: 1, duration: 4 });
  const a1 = makeClip({ id: 'a1', trackId: 'track-audio-1', trackType: 'audio', startTime: 1, duration: 4 });

  const grouped = groupClips([v1, a1], ['v1', 'a1'], () => 'grp-1');
  const moved = moveClipWithGroup(grouped, 'v1', 3.5);
  assert.equal(moved.find((c) => c.id === 'v1')!.startTime, 3.5);
  assert.equal(moved.find((c) => c.id === 'a1')!.startTime, 3.5);

  const ungrouped = ungroupClips(moved, ['v1']);
  assert.equal(ungrouped[0].groupId, undefined);
  assert.equal(ungrouped[1].groupId, undefined);
});

