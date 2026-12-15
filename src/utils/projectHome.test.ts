import assert from 'node:assert/strict';
import test from 'node:test';
import type { MediaAsset, ProjectDocument } from '../types/editor';
import {
  filterAndSortProjects,
  formatBytesCompact,
  formatProjectTimestamp,
  pickFallbackThumbnailForProject,
  pickThumbnailCaptureTime,
} from './projectHome';

function makeProject(id: string, name: string, updatedAt: number): ProjectDocument {
  return {
    id,
    name,
    aspectRatio: '16:9',
    fps: 30,
    backgroundColor: '#0F0F11',
    tracks: [],
    clips: [],
    beatMarkers: [],
    createdAt: updatedAt - 1000,
    updatedAt,
  };
}

test('filterAndSortProjects filters case-insensitively and sorts cleanly', () => {
  const list = [
    makeProject('1', 'Dhaka Metro Doc', 1000),
    makeProject('2', 'Alpha Reels', 3000),
    makeProject('3', 'Bangla Explainer', 2000),
  ];

  assert.deepEqual(
    filterAndSortProjects(list, '', 'updated-desc').map((p) => p.id),
    ['2', '3', '1']
  );
  assert.deepEqual(
    filterAndSortProjects(list, '', 'name-asc').map((p) => p.name),
    ['Alpha Reels', 'Bangla Explainer', 'Dhaka Metro Doc']
  );
  assert.deepEqual(
    filterAndSortProjects(list, '', 'name-desc').map((p) => p.name),
    ['Dhaka Metro Doc', 'Bangla Explainer', 'Alpha Reels']
  );
  assert.deepEqual(
    filterAndSortProjects(list, 'bangla', 'updated-desc').map((p) => p.id),
    ['3']
  );
});

test('formatBytesCompact formats byte sizes clearly without decimals jitter', () => {
  assert.equal(formatBytesCompact(0), '0 B');
  assert.equal(formatBytesCompact(512), '512 B');
  assert.equal(formatBytesCompact(2048), '2.0 KB');
  assert.equal(formatBytesCompact(5 * 1024 * 1024), '5.0 MB');
  assert.equal(formatBytesCompact(1.5 * 1024 * 1024 * 1024), '1.50 GB');
});

test('formatProjectTimestamp renders relative recent labels', () => {
  const now = new Date('2026-12-14T15:00:00').getTime();
  assert.equal(formatProjectTimestamp(now - 20_000, now), 'Just now');
  assert.equal(formatProjectTimestamp(now - 12 * 60_000, now), '12m ago');
  assert.match(formatProjectTimestamp(now - 2 * 3600_000, now), /^Today,/);
});

test('pickFallbackThumbnailForProject prefers saved thumbnailDataUrl then media thumbnail', () => {
  const asset: MediaAsset = {
    id: 'm1',
    name: 'clip.mp4',
    mediaType: 'video',
    source: 'local',
    duration: 5,
    width: 1920,
    height: 1080,
    mimeType: 'video/mp4',
    thumbnailDataUrl: 'data:image/jpeg;base64,abc',
    createdAt: 1,
  };
  const map = new Map([[asset.id, asset]]);
  const proj = makeProject('p1', 'Doc', 5000);
  proj.clips = [
    {
      id: 'c1',
      trackId: 't1',
      trackType: 'main',
      mediaId: 'm1',
      name: 'Clip',
      startTime: 0,
      duration: 5,
      trimStart: 0,
      sourceDuration: 5,
      speed: 1,
      volume: 1,
      muted: false,
      fadeIn: 0,
      fadeOut: 0,
      transitionIn: 'none',
      transitionDuration: 0,
      filter: 'none',
      adjustments: {
        brightness: 0,
        contrast: 0,
        saturation: 0,
        temperature: 0,
        vignette: 0,
      },
      transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, flipX: false },
    },
  ];

  assert.equal(pickFallbackThumbnailForProject(proj, map), 'data:image/jpeg;base64,abc');
  proj.thumbnailDataUrl = 'data:image/jpeg;base64,rendered';
  assert.equal(pickFallbackThumbnailForProject(proj, map), 'data:image/jpeg;base64,rendered');
});

test('pickThumbnailCaptureTime targets first visual clip when preferredTime is empty', () => {
  const proj = makeProject('p1', 'Doc', 5000);
  proj.clips = [
    {
      id: 'c1',
      trackId: 't1',
      trackType: 'main',
      name: 'Clip',
      startTime: 2,
      duration: 4,
      trimStart: 0,
      sourceDuration: 4,
      speed: 1,
      volume: 1,
      muted: false,
      fadeIn: 0,
      fadeOut: 0,
      transitionIn: 'none',
      transitionDuration: 0,
      filter: 'none',
      adjustments: {
        brightness: 0,
        contrast: 0,
        saturation: 0,
        temperature: 0,
        vignette: 0,
      },
      transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, flipX: false },
    },
  ];
  assert.equal(pickThumbnailCaptureTime(proj, 0), 2.4);
  assert.equal(pickThumbnailCaptureTime(proj, 3), 3);
});
