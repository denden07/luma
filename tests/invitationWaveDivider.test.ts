import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { invitationWaveDivider } from '../src/utils/invitationSections';
import type { WebsiteSection } from '../src/services/websiteService';

test('wave settings default on and can be disabled independently for each section', () => {
  const section: WebsiteSection = { id: 'story', type: 'story', visible: true, content: { title: 'Our Story' } };
  assert.equal(invitationWaveDivider(section), true);
  assert.equal(invitationWaveDivider({ ...section, content: { ...section.content, wave_divider: false } }), false);
  assert.equal(invitationWaveDivider({ ...section, content: { ...section.content, wave_divider: true } }), true);
});

test('texture selection is shared by preview and published invitations, including legacy drafts', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { createWebsiteDraft } = await server.ssrLoadModule('/src/services/websiteService.ts');
    const { default: InvitationDocument } = await server.ssrLoadModule('/src/screens/websiteBuilder/InvitationDocument.tsx');
    const draft = createWebsiteDraft('A & B', '2035-01-03T02:03:00.000Z', 'classic');
    for (const texture of [undefined, 'paper', 'sandy', 'gritty', 'cloth', 'none']) {
      for (const preview of [true, false]) {
        const document = { ...draft, theme: { ...draft.theme, texture_id: texture } };
        const html = renderToStaticMarkup(createElement(InvitationDocument, { document, eventName: 'A & B', preview }));
        assert.match(html, new RegExp(`texture-${texture ?? 'paper'}\\b`));
      }
    }
  } finally {
    await server.close();
  }
});

test('sections independently retain their texture and strength in previews and published invitations', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { createWebsiteDraft } = await server.ssrLoadModule('/src/services/websiteService.ts');
    const { default: InvitationDocument } = await server.ssrLoadModule('/src/screens/websiteBuilder/InvitationDocument.tsx');
    const draft = createWebsiteDraft('A & B', '2035-01-03T02:03:00.000Z', 'classic');
    const section = (type: string) => draft.sections.find((item: WebsiteSection) => item.type === type) as WebsiteSection;
    section('hero').content = { ...section('hero').content, texture_id: 'cloth', texture_strength: 25 };
    section('story').content = { ...section('story').content, texture_id: 'sandy', texture_strength: 0, typography: { custom: true, heading_size: 120 } };
    section('details').content = { ...section('details').content, texture_id: 'none', texture_strength: 80 };
    section('countdown').content.texture_strength = 150;
    for (const preview of [true, false]) {
      const html = renderToStaticMarkup(createElement(InvitationDocument, { document: draft, eventName: 'A & B', preview }));
      const openingTag = (id: string) => html.match(new RegExp(`<section\\b[^>]*id="${id}"[^>]*>`))?.[0] ?? '';
      assert.match(openingTag('invitation-hero'), /data-texture="cloth"/);
      assert.match(openingTag('invitation-hero'), /--invitation-texture-opacity:0\.25/);
      assert.match(openingTag('invitation-story'), /data-texture="sandy"/);
      assert.match(openingTag('invitation-story'), /--invitation-texture-cover:100%/);
      assert.match(openingTag('invitation-story'), /--invitation-heading-scale:1\.2/);
      assert.match(openingTag('invitation-details'), /data-texture="none"/);
      assert.match(openingTag('invitation-details'), /--invitation-texture-cover:20%/);
      assert.doesNotMatch(openingTag('invitation-countdown'), /data-texture=/);
      assert.match(openingTag('invitation-countdown'), /--invitation-texture-cover:0%/);
      assert.match(openingTag('rsvp'), /--invitation-texture-cover:0%/);
    }
  } finally {
    await server.close();
  }
});

test('background transparency is independent for each section in preview and published invitations', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { createWebsiteDraft } = await server.ssrLoadModule('/src/services/websiteService.ts');
    const { default: InvitationDocument } = await server.ssrLoadModule('/src/screens/websiteBuilder/InvitationDocument.tsx');
    const draft = createWebsiteDraft('A & B', '2030-01-03T02:03:00.000Z', 'garden');
    draft.theme.background_photo_path = '/background.jpg';
    const story = draft.sections.find((section: WebsiteSection) => section.type === 'story');
    story.content.transparent_background = true;
    for (const preview of [true, false]) {
      const render = () => renderToStaticMarkup(createElement(InvitationDocument, { document: draft, eventName: 'A & B', preview }));
      const html = render();
      assert.match(html, /class="public-invitation-background".*?\/background\.jpg/);
      assert.match(html, /id="invitation-story"[^>]*data-transparent-background="true"/);
      assert.doesNotMatch(html, /id="invitation-gallery"[^>]*data-transparent-background/);
      draft.theme.background_photo_path = '';
      assert.doesNotMatch(render(), /data-transparent-background|public-invitation-background/);
      draft.theme.background_photo_path = '/background.jpg';
    }
    delete draft.theme.background_photo_path;
    draft.sections.find((section: WebsiteSection) => section.type === 'hero').content.cover_photo_path = '/cover.jpg';
    for (const preview of [true, false]) {
      delete draft.theme.background_photo_path;
      const render = () => renderToStaticMarkup(createElement(InvitationDocument, { document: draft, eventName: 'A & B', preview }));
      assert.match(render(), /class="public-invitation-background".*?\/cover\.jpg/);
      assert.match(render(), /id="invitation-story"[^>]*data-transparent-background="true"/);
      draft.theme.background_photo_path = '';
      assert.doesNotMatch(render(), /data-transparent-background|public-invitation-background/);
    }
  } finally {
    await server.close();
  }
});

test('published and preview invitations carry wave settings when sections move', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { createWebsiteDraft } = await server.ssrLoadModule('/src/services/websiteService.ts');
    const { default: InvitationDocument } = await server.ssrLoadModule('/src/screens/websiteBuilder/InvitationDocument.tsx');
    const draft = createWebsiteDraft('A & B', '2030-01-03T02:03:00.000Z', 'garden');
    const section = (type: string) => draft.sections.find((item: WebsiteSection) => item.type === type) as WebsiteSection;
    const story = { ...section('story'), content: { ...section('story').content, wave_divider: false } };
    const timeline = { ...section('timeline'), content: { ...section('timeline').content, timeline: [{ id: 'one', time: '3 PM', title: 'Ceremony' }] } };
    const sections = [section('hero'), story, section('countdown'), timeline, section('rsvp'), section('closing')];
    for (const preview of [true, false]) {
      const html = renderToStaticMarkup(createElement(InvitationDocument, { document: { ...draft, sections }, eventName: 'A & B', preview }));
      assert.match(html, /class="public-invitation-section public-invitation-story" id="invitation-story"/);
      assert.match(html, /class="public-invitation-section public-invitation-countdown has-wave-divider" id="invitation-countdown"/);
      assert.match(html, /class="public-invitation-section public-invitation-timeline-section has-wave-divider" id="invitation-timeline"/);
      assert.match(html, /class="public-invitation-rsvp is-visible has-wave-divider" id="rsvp"/);
      assert.match(html, /class="public-invitation-section public-invitation-closing has-wave-divider" id="invitation-closing"/);
      assert.ok(html.indexOf('id="invitation-story"') < html.indexOf('id="invitation-countdown"'));
    }
  } finally {
    await server.close();
  }
});

test('every rendered section supports its wave and transparent settings after reordering', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { createWebsiteDraft } = await server.ssrLoadModule('/src/services/websiteService.ts');
    const { default: InvitationDocument } = await server.ssrLoadModule('/src/screens/websiteBuilder/InvitationDocument.tsx');
    const draft = createWebsiteDraft('A & B', '2035-01-03T02:03:00.000Z', 'garden');
    draft.theme.background_photo_path = '/background.jpg';
    for (const section of draft.sections as WebsiteSection[]) {
      section.content.transparent_background = true;
      if (section.type === 'details') section.content.venue = 'The Hall';
      if (section.type === 'timeline') section.content.timeline = [{ id: 'one', time: '3 PM', title: 'Ceremony' }];
      if (section.type === 'attire') section.content.motif = 'Formal';
      if (section.type === 'gifts') section.content.instructions = 'Your presence is enough';
      if (section.type === 'gallery') section.content.photo_paths = ['/photo.jpg'];
      if (section.type === 'entourage') section.content.groups = [{ id: 'party', title: 'Friends', members: ['Taylor'] }];
    }
    draft.sections = [draft.sections[0], ...draft.sections.slice(1).reverse()];
    for (const preview of [true, false]) {
      const render = () => renderToStaticMarkup(createElement(InvitationDocument, { document: draft, eventName: 'A & B', preview }));
      const html = render();
      const sections = [...html.matchAll(/<section\b[^>]*>/g)].map(match => match[0]);
      assert.equal(sections.length, 11);
      for (const section of sections) {
        assert.match(section, /data-transparent-background="true"/);
        if (!section.includes('public-invitation-hero')) assert.match(section, /has-wave-divider/);
      }
      const gallery = draft.sections.find((section: WebsiteSection) => section.type === 'gallery');
      gallery.content.wave_divider = false;
      const withoutGalleryWave = render().match(/<section\b[^>]*id="invitation-gallery"[^>]*>/)?.[0];
      assert.ok(withoutGalleryWave);
      assert.doesNotMatch(withoutGalleryWave, /has-wave-divider/);
      gallery.visible = false;
      assert.doesNotMatch(render(), /id="invitation-gallery"/);
      gallery.visible = true;
      delete gallery.content.wave_divider;
    }
  } finally {
    await server.close();
  }
});

test('preview and published invitations render selected attire, reception and heading styles', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { createWebsiteDraft } = await server.ssrLoadModule('/src/services/websiteService.ts');
    const { default: InvitationDocument } = await server.ssrLoadModule('/src/screens/websiteBuilder/InvitationDocument.tsx');
    const draft = createWebsiteDraft('A & B', '2030-01-03T02:03:00.000Z', 'modern');
    draft.theme = { ...draft.theme, font_pair_id: 'cursive', section_font_id: 'classic', detail_font_id: 'modern' };
    draft.sections = draft.sections.map((section: WebsiteSection) => section.type === 'attire'
      ? { ...section, content: { ...section.content, motif: 'Garden formal', attire_mode: 'separate', male_attire: 'Suit and tie', female_attire: 'Formal dress', colors: [{ hex: '#ffffff', name: 'Shared' }], male_colors: [{ hex: '#123456', name: 'Navy' }], female_colors: [{ hex: '#abcdef', name: 'Sage' }] } }
      : section.type === 'details' ? { ...section, content: { ...section.content, venue: 'The Hall', venue_time: '6 PM' } } : section);
    for (const preview of [true, false]) {
      const render = () => renderToStaticMarkup(createElement(InvitationDocument, { document: draft, eventName: 'A & B', preview }));
      const html = render();
      assert.match(html, /font-cursive section-font-classic/);
      assert.match(html, /detail-font-modern/);
      assert.match(html, /Male attire<\/h3><p>Suit and tie/);
      assert.match(html, /Female attire<\/h3><p>Formal dress/);
      assert.match(html, /aria-label="Male attire palette".*?aria-label="Navy"/);
      assert.match(html, /aria-label="Female attire palette".*?aria-label="Sage"/);
      assert.match(html, /aria-label="Clothing color palette".*?aria-label="Shared"/);
      assert.doesNotMatch(html, /Garden formal|public-attire-illustration/);
      assert.match(html, /public-location-label">Reception<\/p>/);
      assert.match(html, /The Hall/);
      const attire = draft.sections.find((section: WebsiteSection) => section.type === 'attire');
      attire.content.attire_mode = 'together';
      const together = render();
      assert.match(together, /Garden formal/);
      assert.doesNotMatch(together, /Suit and tie|Formal dress/);
      assert.doesNotMatch(together, /aria-label="Male attire palette"|aria-label="Female attire palette"/);
      assert.match(together, /aria-label="Clothing color palette".*?aria-label="Shared"/);
      attire.content.attire_mode = 'separate';
    }
  } finally {
    await server.close();
  }
});
