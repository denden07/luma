import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { GALLERY_PHOTO_LIMIT, HEART_GALLERY_PHOTO_LIMIT, invitationGalleryLayout, invitationGalleryPhotoLimit } from '../src/utils/invitationGallery';

test('gallery layouts retain existing values and fall back to standard', () => {
  for (const layout of ['collage', 'heart', 'grid', 'carousel', 'strip']) assert.equal(invitationGalleryLayout(layout), layout);
  assert.equal(invitationGalleryLayout('unknown'), 'grid');
  assert.equal(invitationGalleryLayout(undefined), 'grid');
  assert.equal(HEART_GALLERY_PHOTO_LIMIT, 18);
  assert.equal(invitationGalleryPhotoLimit('heart'), 18);
  assert.equal(invitationGalleryPhotoLimit('grid'), 6);
});

test('collage, standard and carousel render the same selected photos in preview and published invitations', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { createWebsiteDraft } = await server.ssrLoadModule('/src/services/websiteService.ts');
    const { default: InvitationDocument } = await server.ssrLoadModule('/src/screens/websiteBuilder/InvitationDocument.tsx');
    const draft = createWebsiteDraft('A & B', '2030-01-03T02:03:00.000Z', 'garden');
    const gallery = draft.sections.find((section: { type: string }) => section.type === 'gallery');
    const paths = Array.from({ length: GALLERY_PHOTO_LIMIT }, (_, index) => `/events/event/website-assets/photo-${index}.jpg`);
    for (const preview of [true, false]) {
      for (const layout of ['collage', 'grid', 'strip', 'carousel']) {
        gallery.content = { ...gallery.content, layout, photo_paths: paths };
        const html = renderToStaticMarkup(createElement(InvitationDocument, { document: draft, eventName: 'A & B', preview }));
        assert.match(html, new RegExp(`class="public-gallery-${layout}"`));
        assert.match(html, /<img[^>]+loading="lazy"[^>]+decoding="async"/);
        if (layout === 'carousel') {
          assert.match(html, /aria-label="Pause slideshow"/);
          assert.match(html, /aria-label="Show gallery photo 6"/);
        } else {
          if (layout === 'collage') assert.match(html, /class="public-gallery-collage" data-photo-count="6"/);
          for (let index = 1; index <= paths.length; index += 1) assert.match(html, new RegExp(`aria-label="Preview gallery image ${index}"`));
        }
      }
      for (let count = 1; count < paths.length; count += 1) {
        gallery.content = { ...gallery.content, layout: 'collage', photo_paths: paths.slice(0, count) };
        const html = renderToStaticMarkup(createElement(InvitationDocument, { document: draft, eventName: 'A & B', preview }));
        assert.match(html, new RegExp(`class="public-gallery-collage" data-photo-count="${count}"`));
        assert.equal((html.match(/aria-label="Preview gallery image /g) ?? []).length, count);
      }
      const heartPaths = Array.from({ length: HEART_GALLERY_PHOTO_LIMIT }, (_, index) => `/events/event/website-assets/heart-${index}.jpg`);
      for (const count of [2, HEART_GALLERY_PHOTO_LIMIT]) {
        gallery.content = { ...gallery.content, layout: 'heart', photo_paths: heartPaths.slice(0, count) };
        const html = renderToStaticMarkup(createElement(InvitationDocument, { document: draft, eventName: 'A & B', preview }));
        assert.match(html, /class="public-gallery-heart"/);
        assert.match(html, /<img[^>]+loading="lazy"[^>]+decoding="async"/);
        assert.equal((html.match(/aria-label="Preview gallery image /g) ?? []).length, HEART_GALLERY_PHOTO_LIMIT);
        assert.equal((html.match(/ \(repeated\)/g) ?? []).length, HEART_GALLERY_PHOTO_LIMIT - count);
        assert.match(html, new RegExp(`aria-label="Preview gallery image ${count}"`));
      }
      gallery.content = { ...gallery.content, layout: 'grid', photo_paths: heartPaths };
      const standard = renderToStaticMarkup(createElement(InvitationDocument, { document: draft, eventName: 'A & B', preview }));
      assert.equal((standard.match(/aria-label="Preview gallery image /g) ?? []).length, GALLERY_PHOTO_LIMIT);
    }
  } finally {
    await server.close();
  }
});
