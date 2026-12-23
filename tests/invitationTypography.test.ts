import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { invitationFontSize, sectionTypography } from '../src/utils/invitationTypography';
import type { WebsiteDocument, WebsiteSection } from '../src/services/websiteService';

test('section typography starts with global choices and retains custom settings', () => {
  const theme: WebsiteDocument['theme'] = { palette_id: 'garden', font_pair_id: 'modern', section_font_id: 'cursive', detail_font_id: 'classic', heading_size: 130, detail_size: 90 };
  const section: WebsiteSection = { id: 'story', type: 'story', visible: true, content: {} };
  assert.deepEqual(sectionTypography(section, theme), { custom: false, heading_font: 'cursive', detail_font: 'classic', heading_size: 130, detail_size: 90 });
  const custom = { custom: false, heading_font: 'editorial', detail_font: 'default', heading_size: 80, detail_size: 150 };
  assert.deepEqual(sectionTypography({ ...section, content: { typography: custom } }, { ...theme, heading_size: 160 }), custom);
  const elegantTheme = { ...theme, section_font_id: 'elegant-script', detail_font_id: 'elegant-script' };
  assert.equal(sectionTypography(section, elegantTheme).heading_font, 'elegant-script');
  assert.equal(sectionTypography(section, elegantTheme).detail_font, 'elegant-script');
  const override = sectionTypography({ ...section, content: { typography: { custom: true, heading_font: 'elegant-script', detail_font: 'elegant-script' } } }, theme);
  assert.equal(override.heading_font, 'elegant-script');
  assert.equal(override.detail_font, 'elegant-script');
  assert.equal(invitationFontSize(-1), 100);
  assert.equal(invitationFontSize(161), 100);
  assert.equal(invitationFontSize(1.5), 100);
});

test('preview and published sections independently inherit or override global typography', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { createWebsiteDraft } = await server.ssrLoadModule('/src/services/websiteService.ts');
    const { default: InvitationDocument } = await server.ssrLoadModule('/src/screens/websiteBuilder/InvitationDocument.tsx');
    const draft: WebsiteDocument = createWebsiteDraft('A & B', '2030-01-03T02:03:00.000Z', 'garden');
    draft.theme = { ...draft.theme, heading_size: 120, detail_size: 90 };
    draft.sections = draft.sections.map(section => ['story', 'countdown', 'rsvp', 'hero'].includes(section.type)
      ? { ...section, content: { ...section.content, typography: { custom: true, heading_font: 'cursive', detail_font: 'classic', heading_size: 150, detail_size: 80 } } }
      : section);
    for (const preview of [true, false]) {
      const html = renderToStaticMarkup(createElement(InvitationDocument, { document: draft, eventName: 'A & B', preview }));
      assert.match(html, /--invitation-heading-scale:1.2;--invitation-detail-scale:0.9/);
      for (const id of ['hero', 'story', 'countdown']) {
        assert.match(html, new RegExp(`id="invitation-${id}"[^>]*data-typography-custom="true"[^>]*--invitation-heading-scale:1.5;--invitation-detail-scale:0.8`));
      }
      assert.match(html, /id="rsvp"[^>]*data-heading-font="cursive"[^>]*data-detail-font="classic"/);
      assert.match(html, /id="invitation-gallery" tabindex="-1"><p/);
      assert.doesNotMatch(html, /id="invitation-countdown"[^>]*data-countdown-large/);
      const large = { ...draft, theme: { ...draft.theme, detail_size: 140 }, sections: draft.sections.map(section => section.type === 'countdown'
        ? { ...section, content: { ...section.content, typography: { custom: false } } }
        : section) };
      const largeHtml = renderToStaticMarkup(createElement(InvitationDocument, { document: large, eventName: 'A & B', preview }));
      assert.match(largeHtml, /id="invitation-countdown"[^>]*data-countdown-large="true"/);
      const elegant = { ...draft, theme: { ...draft.theme, font_pair_id: 'elegant-script', section_font_id: 'elegant-script', detail_font_id: 'elegant-script' }, sections: draft.sections.map(section => section.type === 'story'
        ? { ...section, content: { ...section.content, typography: { custom: true, heading_font: 'elegant-script', detail_font: 'elegant-script' } } }
        : section) };
      const elegantHtml = renderToStaticMarkup(createElement(InvitationDocument, { document: elegant, eventName: 'A & B', preview }));
      assert.match(elegantHtml, /font-elegant-script section-font-elegant-script detail-font-elegant-script/);
      assert.match(elegantHtml, /id="invitation-story"[^>]*data-heading-font="elegant-script"[^>]*data-detail-font="elegant-script"/);
    }
  } finally {
    await server.close();
  }
});
