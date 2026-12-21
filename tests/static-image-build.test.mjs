import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

test('production build routes bundled and public images to the release R2 prefix', async () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const output = await mkdtemp(join(tmpdir(), 'luma-static-build-'));
  const base = 'https://images.example.com/codebase/test-release';
  try {
    const result = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', output, '--emptyOutDir'], {
      cwd: root, env: { ...process.env, VITE_R2_STATIC_BASE_URL: base }, encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    const html = await readFile(join(output, 'index.html'), 'utf8');
    assert.ok(html.includes(`${base}/favicon.svg`));
    assert.ok(html.includes(`${base}/invitation-share-default.jpg`));
    const assets = join(output, 'assets');
    const names = await readdir(assets);
    const css = await readFile(join(assets, names.find(name => name.endsWith('.css'))), 'utf8');
    assert.ok(css.includes(`${base}/assets/invitation-divider-wave-`));
    const scripts = await Promise.all(names.filter(name => name.endsWith('.js')).map(name => readFile(join(assets, name), 'utf8')));
    const js = scripts.join('\n');
    for (const name of ['attire-illustration-', 'example-filter-photo-', 'youre_in_camera-']) {
      assert.ok(js.includes(`${base}/assets/${name}`), `Missing R2 URL for ${name}`);
    }
  } finally {
    await rm(output, { recursive: true, force: true });
  }
});
