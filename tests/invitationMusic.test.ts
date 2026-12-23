import assert from 'node:assert/strict';
import { createElement, createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { test } from 'node:test';
import { createServer } from 'vite';

test('music player streams on demand and provides accessible floating controls', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { default: InvitationMusic } = await server.ssrLoadModule('/src/screens/websiteBuilder/InvitationMusic.tsx');
    const render = (visible: boolean) => renderToStaticMarkup(createElement(InvitationMusic, {
      ref: createRef(), src: '/track.mp3', visible, palette: 'garden',
    }));
    assert.match(render(false), /<audio[^>]*preload="none"/);
    assert.doesNotMatch(render(false), /Play music/);
    assert.match(render(true), /aria-label="Play music"/);
    assert.match(render(true), /aria-label="Mute music"/);
  } finally {
    await server.close();
  }
});
