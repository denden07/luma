import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { isWebsiteDocument } from '../server/routes/websites';

test('camera section is optional, editable, and targets the event camera', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { createWebsiteDraft, ensureWebsiteSections } = await server.ssrLoadModule('/src/services/websiteService.ts');
    const { visibleInvitationSections } = await server.ssrLoadModule('/src/utils/invitationSections.ts');
    const { default: InvitationDocument } = await server.ssrLoadModule('/src/screens/websiteBuilder/InvitationDocument.tsx');
    const draft = createWebsiteDraft('A & B', '2030-01-03T02:03:00.000Z', 'garden');
    const cameraIndex = draft.sections.findIndex((section: { type: string }) => section.type === 'camera');
    assert.equal(draft.sections[cameraIndex - 1].type, 'rsvp');
    assert.equal(draft.sections[cameraIndex].visible, false);
    assert.equal(isWebsiteDocument(draft), true);
    assert.doesNotMatch(renderToStaticMarkup(createElement(InvitationDocument, { document: draft, eventName: 'A & B', eventId: 'event-1' })), /invitation-camera/);

    const legacy = { ...draft, sections: draft.sections.filter((section: { type: string }) => section.type !== 'camera') };
    const migrated = ensureWebsiteSections(legacy);
    assert.equal(migrated.sections[cameraIndex].type, 'camera');
    assert.equal(migrated.sections[cameraIndex].visible, false);
    assert.equal(ensureWebsiteSections(migrated), migrated);
    const conflicting = { ...legacy, sections: legacy.sections.map((section: { type: string }) => section.type === 'story' ? { ...section, id: 'camera' } : section) };
    assert.equal(ensureWebsiteSections(conflicting).sections.find((section: { type: string }) => section.type === 'camera').id, 'camera-2');

    const camera = { ...migrated.sections[cameraIndex], visible: true, content: { title: 'Share a memory', message: 'Capture your favorite moment.' } };
    const enabled = { ...migrated, sections: migrated.sections.map((section: { type: string }) => section.type === 'camera' ? camera : section) };
    const html = renderToStaticMarkup(createElement(InvitationDocument, { document: enabled, eventName: 'A & B', eventId: 'event-1' }));
    assert.match(html, /id="invitation-camera"/);
    assert.match(html, /Share a memory/);
    assert.match(html, /Capture your favorite moment\./);
    assert.match(html, /aria-label="QR code for the event camera"/);
    assert.match(html, /href="\/e\/event-1"/);
    assert.ok(html.indexOf('id="rsvp"') < html.indexOf('id="invitation-camera"'));
    assert.ok(visibleInvitationSections(enabled).some((section: { type: string }) => section.type === 'camera'));
    assert.match(renderToStaticMarkup(createElement(InvitationDocument, { document: enabled, eventName: 'A & B' })), /camera link is unavailable/);

    const reordered = { ...enabled, sections: [camera, ...enabled.sections.filter((section: { type: string }) => section.type !== 'camera')] };
    assert.equal(ensureWebsiteSections(reordered), reordered);
    assert.equal(reordered.sections[0].content.message, 'Capture your favorite moment.');
    assert.equal(isWebsiteDocument(reordered), true);
    const fullLegacy = { ...legacy, sections: [...legacy.sections, ...Array.from({ length: 20 - legacy.sections.length }, (_, index) => ({ id: `extra-${index}`, type: 'story', visible: false, content: {} }))] };
    assert.equal(isWebsiteDocument(ensureWebsiteSections(fullLegacy)), true);
  } finally {
    await server.close();
  }
});
