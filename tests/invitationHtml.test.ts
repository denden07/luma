import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { invitationHtml } from '../server/invitationHtml';
import { invitationSlug, invitationSlugTitle } from '../src/utils/invitationSlug';
import type { WebsiteDocument } from '../server/types';

const eventId = 'c737d8b8-8cb5-4636-8c69-a28ef4d5dab4';
const template = '<html><head><meta name="description" content="generic" /><meta property="og:title" content="generic" /><meta property="og:description" content="generic" /><meta property="og:image" content="/invitation-share-default.jpg" /><meta property="og:type" content="website" /><title>generic</title></head><body><div id="root"></div><script src="/assets/app.js"></script></body></html>';

test('invitation URL prefixes the event identity and keeps title editable', () => {
  const slug = invitationSlug(eventId, 'Alex & Sam');
  assert.equal(slug, `${eventId}-alex-and-sam`);
  assert.equal(invitationSlugTitle(eventId, slug), 'alex-and-sam');
  assert.notEqual(slug, invitationSlug('a737d8b8-8cb5-4636-8c69-a28ef4d5dab4', 'Alex & Sam'));
  assert.equal(invitationSlugTitle(eventId, 'legacy-url'), 'legacy-url');
});

test('published share card uses the cover and invitation text, ignoring old custom fields', () => {
  const document = draft();
  document.sections[0].content = {
    ...document.sections[0].content,
    couple_names: 'Alex "and" <Sam>',
    message: 'Come & celebrate',
    cover_photo_path: `/events/${eventId}/cover/card.jpg`,
    share_title: 'Old custom title',
    share_description: 'Old custom description',
    share_image_path: `/events/${eventId}/website-assets/card.jpg`,
  };
  const url = `https://example.com/${invitationSlug(eventId, 'Alex & Sam')}`;
  const html = invitationHtml(template, document, 'Alex & Sam', eventId, url);
  assert.match(html, /og:title" content="Alex &quot;and&quot; &lt;Sam&gt;"/);
  assert.match(html, /og:description" content="Come &amp; celebrate"/);
  assert.match(html, new RegExp(`og:image" content="https://example.com/uploads/events/${eventId}/cover/card.jpg"`));
  assert.match(html, /twitter:title" content="Alex &quot;and&quot; &lt;Sam&gt;"/);
  assert.match(html, /twitter:description" content="Come &amp; celebrate"/);
  assert.doesNotMatch(html, /Old custom|website-assets\/card\.jpg/);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  assert.match(html, /id="root"/);
  assert.match(html, /src="\/assets\/app.js"/);
  assert.doesNotMatch(html, /content="generic"/);
});

test('missing or unsafe cover uses the default image instead of an old share image', () => {
  const document = draft();
  document.sections[0].content.share_image_path = `/events/${eventId}/website-assets/card.jpg`;
  for (const cover of ['', 'https://other.example/image.jpg', '/events/other/cover/card.jpg']) {
    document.sections[0].content.cover_photo_path = cover;
    const html = invitationHtml(template, document, 'Alex & Sam', eventId, 'https://example.com/invite');
    assert.match(html, /og:title" content="Alex &amp; Sam"/);
    assert.match(html, /og:image" content="https:\/\/example.com\/invitation-share-default.jpg"/);
  }
});

test('blank invitation text falls back to the event name', () => {
  const document = draft();
  document.sections[0].content = { couple_names: ' ', message: '', share_title: 'Old title', share_description: 'Old description' };
  const html = invitationHtml(template, document, 'Alex & Sam', eventId, 'https://example.com/invite');
  assert.match(html, /og:title" content="Alex &amp; Sam"/);
  assert.match(html, /og:description" content="Join us to celebrate Alex &amp; Sam\."/);
  assert.doesNotMatch(html, /Old title|Old description/);
});
test('published share card uses the configured public image domain', () => {
  const document = draft();
  document.sections[0].content.cover_photo_path = `/events/${eventId}/cover/card.jpg`;
  const html = invitationHtml(template, document, 'Alex & Sam', eventId, 'https://example.com/invite', 'https://images.example.com');
  assert.match(html, new RegExp(`og:image" content="https://images.example.com/events/${eventId}/cover/card.jpg"`));
});

test('default share image uses the built public image URL', () => {
  const builtTemplate = template.replace('/invitation-share-default.jpg', 'https://images.example.com/codebase/release/invitation-share-default.jpg');
  const html = invitationHtml(builtTemplate, draft(), 'Alex & Sam', eventId, 'https://example.com/invite');
  assert.match(html, /og:image" content="https:\/\/images\.example\.com\/codebase\/release\/invitation-share-default\.jpg"/);
});

test('published invitations replace default search and social metadata without duplicates', () => {
  const defaultTemplate = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const html = invitationHtml(defaultTemplate, draft(), 'Alex & Sam', eventId, 'https://example.com/invite');
  for (const name of ['card', 'title', 'description', 'image']) {
    assert.equal((html.match(new RegExp(`name="twitter:${name}"`, 'g')) ?? []).length, 1, name);
  }
  assert.match(html, /name="twitter:title" content="Alex &amp; Sam"/);
  assert.match(html, /name="description" content="Together with their families, invite you to celebrate\."/);
  assert.doesNotMatch(html, /Create digital invitations, manage guest lists/);
});

function draft(): WebsiteDocument {
  return {
    schema_version: 1,
    template_id: 'garden',
    theme: { palette_id: 'garden', font_pair_id: 'editorial' },
    sections: [{ id: 'hero', type: 'hero', visible: true, content: {
      couple_names: 'Alex & Sam',
      message: 'Together with their families, invite you to celebrate.',
    } }],
  };
}
