import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('bulk RSVP actions reflect unanimous, mixed and empty choices accessibly', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { RsvpBulkActions } = await server.ssrLoadModule('/src/screens/websiteBuilder/InvitationDocument.tsx');
    const pressed = (statuses: string[]) => {
      const html = renderToStaticMarkup(createElement(RsvpBulkActions, { statuses, onSelect: () => {} }));
      assert.match(html, /role="group" aria-label="Set attendance for everyone"/);
      return [...html.matchAll(/aria-pressed="(true|false)"/g)].map(match => match[1]);
    };
    assert.deepEqual(pressed(['attending', 'attending']), ['true', 'false']);
    assert.deepEqual(pressed(['declined', 'declined']), ['false', 'true']);
    assert.deepEqual(pressed(['attending', 'declined']), ['false', 'false']);
    assert.deepEqual(pressed(['attending', 'undecided']), ['false', 'false']);
    assert.deepEqual(pressed([]), ['false', 'false']);
  } finally {
    await server.close();
  }
});
