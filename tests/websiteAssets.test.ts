import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WebsiteAsset, WebsiteDocument } from '../src/services/websiteService';
import { assetsForInvitationSection, removeInvitationAssetReferences } from '../src/utils/websiteAssets';
import { invitationBackgroundPath } from '../src/utils/invitationSections';

const asset = (id: string, asset_usage: WebsiteAsset['asset_usage']): WebsiteAsset => ({
  id,
  storage_path: `/events/event/website-assets/${id}.jpg`,
  original_filename: `${id}.jpg`,
  asset_usage,
  created_at: '2030-01-01T00:00:00Z',
});

test('new invitation uploads appear only in their chosen image picker', () => {
  const assets = [asset('story', 'story'), asset('gallery', 'gallery'), asset('share', 'share'), asset('seal', 'seal'), asset('background', 'background'), asset('music', 'music')];
  for (const usage of ['story', 'gallery', 'share', 'seal', 'background', 'music'] as const) {
    assert.deepEqual(assetsForInvitationSection(assets, usage, [], [], '').map(item => item.id), [usage]);
  }
});

test('existing shared image references remain editable without exposing legacy uploads everywhere', () => {
  const assets = [asset('old-story', null), asset('old-gallery', null), asset('old-share', null), asset('old-unused', null), asset('old-shared', null)];
  const story = [assets[0].storage_path, assets[4].storage_path];
  const gallery = [assets[1].storage_path, assets[4].storage_path];
  const share = assets[2].storage_path;
  assert.deepEqual(assetsForInvitationSection(assets, 'story', story, gallery, share).map(item => item.id), ['old-story', 'old-shared']);
  assert.deepEqual(assetsForInvitationSection(assets, 'gallery', story, gallery, share).map(item => item.id), ['old-gallery', 'old-unused', 'old-shared']);
  assert.deepEqual(assetsForInvitationSection(assets, 'share', story, gallery, share).map(item => item.id), ['old-share']);
  assert.deepEqual(assetsForInvitationSection(assets, 'seal', story, gallery, share), []);
  assert.deepEqual(assetsForInvitationSection(assets, 'music', story, gallery, share), []);
});

test('deleting selected music clears only its draft selection', () => {
  const document: WebsiteDocument = {
    schema_version: 1,
    template_id: 'garden',
    theme: { palette_id: 'garden', font_pair_id: 'modern', music_path: '/track.mp3', background_photo_path: '/background.jpg' },
    sections: [{ id: 'hero', type: 'hero', visible: true, content: {} }],
  };
  const removed = removeInvitationAssetReferences(document, '/track.mp3');
  assert.equal(removed.theme.music_path, '');
  assert.equal(removed.theme.background_photo_path, '/background.jpg');
  assert.equal(document.theme.music_path, '/track.mp3');
});

test('deleting the selected background removes its reference without falling back to the cover', () => {
  const document: WebsiteDocument = {
    schema_version: 1,
    template_id: 'garden',
    theme: { palette_id: 'garden', font_pair_id: 'modern', background_photo_path: '/background.jpg' },
    sections: [
      { id: 'hero', type: 'hero', visible: true, content: { cover_photo_path: '/cover.jpg' } },
      { id: 'story', type: 'story', visible: true, content: { transparent_background: true } },
    ],
  };
  const removed = removeInvitationAssetReferences(document, '/background.jpg');
  assert.equal(removed.theme.background_photo_path, '');
  assert.equal(invitationBackgroundPath(removed), '');
  assert.equal(document.theme.background_photo_path, '/background.jpg');
  assert.equal(removeInvitationAssetReferences(document, '/other.jpg').theme.background_photo_path, '/background.jpg');
});

test('deleting a seal image clears its selection and preserves other images', () => {
  const document: WebsiteDocument = {
    schema_version: 1,
    template_id: 'garden',
    theme: { palette_id: 'garden', font_pair_id: 'modern', background_photo_path: '/background.jpg' },
    sections: [
      { id: 'hero', type: 'hero', visible: true, content: { seal_mode: 'image', seal_image_path: '/seal.jpg', share_image_path: '/share.jpg' } },
      { id: 'story', type: 'story', visible: true, content: { photo_paths: ['/story.jpg'] } },
    ],
  };
  const removed = removeInvitationAssetReferences(document, '/seal.jpg');
  assert.equal(removed.sections[0].content.seal_image_path, '');
  assert.equal(removed.sections[0].content.share_image_path, '/share.jpg');
  assert.equal(removed.theme.background_photo_path, '/background.jpg');
  assert.deepEqual(removed.sections[1].content.photo_paths, ['/story.jpg']);
});
