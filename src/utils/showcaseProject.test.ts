import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createShowcaseSeedBundle,
  isShowcaseProject,
  mergeShowcaseIntoProjects,
  SHOWCASE_PROJECT_ID,
  SHOWCASE_PROJECT_NAME,
  SHOWCASE_SLIDE_SPECS,
} from './showcaseProject';
import { renderShowcaseSlideScreenshots } from './showcaseScreenshots';
import { getTimelineDuration } from './timeline';

test('createShowcaseSeedBundle builds complete Space Documentary demo with captions, Doc toolkit, and audio', () => {
  const bundle = createShowcaseSeedBundle();
  const { project, mediaAssets, blobs } = bundle;

  assert.equal(project.id, SHOWCASE_PROJECT_ID);
  assert.equal(project.name, SHOWCASE_PROJECT_NAME);
  assert.equal(project.aspectRatio, '16:9');
  assert.equal(isShowcaseProject(project), true);

  const duration = getTimelineDuration(project.clips);
  assert.ok(duration >= 16, `expected showcase duration >= 16s, got ${duration}`);

  // Visuals, title, Bangla word-highlighted captions, Doc tools, and audio tracks
  assert.ok(project.clips.some((c) => c.trackType === 'main'));
  assert.ok(project.clips.some((c) => c.trackType === 'text' && !c.textStyle?.isSubtitle));
  const captionClip = project.clips.find((c) => c.textStyle?.isSubtitle);
  assert.ok(captionClip, 'expected Bangla subtitle clip');
  assert.equal(captionClip.textStyle?.wordHighlightEnabled, true);
  assert.ok((captionClip.textStyle?.subtitleCues?.length ?? 0) >= 2);

  assert.ok(project.clips.some((c) => Boolean(c.docCard)), 'expected Doc Card overlay');
  assert.ok(project.clips.some((c) => Boolean(c.docMap)), 'expected Doc Route Map');
  assert.ok(project.clips.some((c) => Boolean(c.docChart)), 'expected Doc Telemetry Chart');

  assert.ok(project.clips.some((c) => c.audioRole === 'music'));
  assert.ok(project.clips.some((c) => c.audioRole === 'voiceover'));
  assert.ok((project.markers?.length ?? 0) >= 4);

  // Real playable WAV audio blobs + visual assets
  assert.equal(mediaAssets.length, 5);
  assert.equal(blobs.length, 2);
  for (const b of blobs) {
    assert.ok(b.blob.size > 1000, `expected non-empty WAV blob for ${b.assetId}`);
  }
});

test('mergeShowcaseIntoProjects preserves existing user projects untouched and avoids duplicates', () => {
  const { project: showcase } = createShowcaseSeedBundle();
  const existingUserProj = {
    ...showcase,
    id: 'user-proj-123',
    name: 'My Dhaka Vlog',
    updatedAt: Date.now() + 1000,
  };

  const merged = mergeShowcaseIntoProjects([existingUserProj], showcase);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'user-proj-123');
  assert.equal(merged[0].name, 'My Dhaka Vlog');
  assert.equal(merged[1].id, SHOWCASE_PROJECT_ID);

  // Calling again does not duplicate
  const mergedAgain = mergeShowcaseIntoProjects(merged, showcase);
  assert.equal(mergedAgain.length, 2);
});

test('SHOWCASE_SLIDE_SPECS and SSR screenshot fallback contain 5 valid slides with local assets only', () => {
  const { project, mediaAssets } = createShowcaseSeedBundle();
  const duration = getTimelineDuration(project.clips);

  assert.equal(SHOWCASE_SLIDE_SPECS.length, 5);
  for (const slide of SHOWCASE_SLIDE_SPECS) {
    assert.ok(slide.seekTime >= 0 && slide.seekTime <= duration);
  }

  const slides = renderShowcaseSlideScreenshots(project, mediaAssets);
  assert.equal(slides.length, 5);
  for (const s of slides) {
    assert.ok(s.imageUrl.length > 0);
    assert.equal(s.imageUrl.startsWith('http'), false, 'must use embedded/local images only');
  }
});
