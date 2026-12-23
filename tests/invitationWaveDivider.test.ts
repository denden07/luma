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

test('preview and published invitations render selected attire, reception and heading styles', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { createWebsiteDraft } = await server.ssrLoadModule('/src/services/websiteService.ts');
    const { default: InvitationDocument } = await server.ssrLoadModule('/src/screens/websiteBuilder/InvitationDocument.tsx');
    const draft = createWebsiteDraft('A & B', '2030-01-03T02:03:00.000Z', 'modern');
    draft.theme = { ...draft.theme, font_pair_id: 'cursive', section_font_id: 'classic' };
    draft.sections = draft.sections.map((section: WebsiteSection) => section.type === 'attire'
      ? { ...section, content: { ...section.content, motif: 'Garden formal', attire_mode: 'separate', male_attire: 'Suit and tie', female_attire: 'Formal dress' } }
      : section.type === 'details' ? { ...section, content: { ...section.content, venue: 'The Hall', venue_time: '6 PM' } } : section);
    for (const preview of [true, false]) {
      const render = () => renderToStaticMarkup(createElement(InvitationDocument, { document: draft, eventName: 'A & B', preview }));
      const html = render();
      assert.match(html, /font-cursive section-font-classic/);
      assert.match(html, /Male attire<\/h3><p>Suit and tie/);
      assert.match(html, /Female attire<\/h3><p>Formal dress/);
      assert.doesNotMatch(html, /Garden formal|public-attire-illustration/);
      assert.match(html, /public-location-label">Reception<\/p>/);
      assert.match(html, /The Hall/);
      const attire = draft.sections.find((section: WebsiteSection) => section.type === 'attire');
      attire.content.attire_mode = 'together';
      const together = render();
      assert.match(together, /Garden formal/);
      assert.doesNotMatch(together, /Suit and tie|Formal dress/);
      attire.content.attire_mode = 'separate';
    }
  } finally {
    await server.close();
  }
});
