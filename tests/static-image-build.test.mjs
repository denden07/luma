import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

test('production build routes bundled and content-versioned public images to R2', async () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const output = await mkdtemp(join(tmpdir(), 'luma-static-build-'));
  const base = 'https://images.example.com/codebase';
  try {
    const result = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', output, '--emptyOutDir'], {
      cwd: root, env: { ...process.env, VITE_R2_STATIC_BASE_URL: base }, encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    const html = await readFile(join(output, 'index.html'), 'utf8');
    const hash = async name => createHash('sha256').update(await readFile(join(root, 'public', name))).digest('hex');
    const favicon = `${base}/public/${await hash('favicon.svg')}/favicon.svg`;
    const defaultImage = `${base}/public/${await hash('invitation-share-default.jpg')}/invitation-share-default.jpg`;
    assert.ok(html.includes(favicon));
    assert.ok(html.includes(defaultImage));
    assert.ok(html.includes(`name="twitter:image" content="${defaultImage}"`));
    const assets = join(output, 'assets');
    const names = await readdir(assets);
    const css = await readFile(join(assets, names.find(name => name.endsWith('.css'))), 'utf8');
    assert.ok(!css.includes(`${base}/assets/invitation-divider-wave`), 'Wave masks must not require cross-origin image access');
    assert.ok(css.includes('M0%2050C185%2021%20304%2011%20480%2033'), 'The wave mask should be embedded in the stylesheet');
    const scripts = await Promise.all(names.filter(name => name.endsWith('.js')).map(name => readFile(join(assets, name), 'utf8')));
    const js = scripts.join('\n');
    assert.ok(js.includes(defaultImage));
    for (const name of ['example-filter-photo-', 'youre_in_camera-', 'ico-']) {
      assert.ok(js.includes(`${base}/assets/${name}`), `Missing R2 URL for ${name}`);
    }
  } finally {
    await rm(output, { recursive: true, force: true });
  }
});
