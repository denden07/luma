import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const remoteScript = fileURLToPath(new URL('../deploy/deploy-remote.sh', import.meta.url));
const release = '0123456789ab-0123456789ab';

function fixture(failure = '') {
  const root = mkdtempSync(join(tmpdir(), 'luma-deploy-test-'));
  const path = (...parts) => join(root, ...parts);
  const bin = path('bin');
  for (const dir of ['bin', 'srv/luma/uploads', 'etc/luma', 'var/lib/luma-deploy/incoming', 'run', 'source']) {
    mkdirSync(path(dir), { recursive: true });
  }
  writeFileSync(path('srv/luma/old.txt'), 'old release');
  writeFileSync(path('srv/luma/uploads/photo.txt'), 'preserved upload');
  writeFileSync(path('source/new.txt'), 'new release');
  writeFileSync(path('etc/luma/luma.env'), 'DATABASE_URL=example\n');
  writeFileSync(path('state'), 'active');
  const archive = path(`var/lib/luma-deploy/incoming/${release}.tar`);
  const tar = spawnSync('tar', ['-cf', archive, '-C', path('source'), '.'], { encoding: 'utf8' });
  assert.equal(tar.status, 0, tar.stderr);

  const scripts = {
    install: '#!/bin/bash\nmkdir -p "${@: -1}"\n',
    chown: '#!/bin/bash\nexit 0\n',
    pg_restore: '#!/bin/bash\nexit 0\n',
    sleep: '#!/bin/bash\nexit 0\n',
    curl: '#!/bin/bash\n[[ "$FAILURE" != health ]]\n',
    systemctl: `#!/bin/bash
case "$1" in
  is-active) [[ $(cat "$MOCK_STATE") == active ]] ;;
  stop) echo inactive > "$MOCK_STATE" ;;
  start) echo active > "$MOCK_STATE" ;;
  *) exit 1 ;;
esac
`,
    runuser: `#!/bin/bash
if [[ "$2" == postgres ]]; then
  [[ "$FAILURE" != backup ]] || exit 1
  printf 'database backup'
  exit 0
fi
if [[ "$*" == *" npm run build" && "$FAILURE" == build ]]; then exit 1; fi
if [[ "$4" == node && "$FAILURE" == migration ]]; then exit 1; fi
exit 0
`,
  };
  for (const [name, content] of Object.entries(scripts)) {
    writeFileSync(join(bin, name), content);
    chmodSync(join(bin, name), 0o755);
  }

  const script = readFileSync(remoteScript, 'utf8')
    .replaceAll('/srv/luma', path('srv/luma'))
    .replaceAll('/etc/luma/luma.env', path('etc/luma/luma.env'))
    .replaceAll('/var/lib/luma-deploy', path('var/lib/luma-deploy'))
    .replaceAll('/var/backups/luma', path('var/backups/luma'))
    .replaceAll('/run/luma-deploy', path('run/luma-deploy'))
    .replaceAll('/tmp/luma-npm-', path('tmp/luma-npm-'))
    .replace('df -Pk /srv', `df -Pk ${path('srv')}`)
    .replace(/\r\n/g, '\n');
  mkdirSync(path('tmp'), { recursive: true });
  const scriptPath = path('deploy.sh');
  writeFileSync(scriptPath, script);
  const result = spawnSync('bash', [scriptPath, release], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, MOCK_STATE: path('state'), FAILURE: failure },
  });
  return { root, path, archive, result };
}

for (const failure of ['', 'build', 'backup', 'migration', 'health']) {
  test(`deployment ${failure || 'success'} preserves data and expected service state`, { skip: process.platform === 'win32' }, () => {
    const f = fixture(failure);
    try {
      const current = f.path('srv/luma');
      const previous = f.path(`srv/luma-previous-${release}`);
      const backup = f.path(`var/backups/luma/luma-${release}.dump`);
      assert.equal(readFileSync(join(current, 'uploads/photo.txt'), 'utf8'), 'preserved upload');
      assert.equal(readFileSync(f.path('state'), 'utf8').trim(), failure === 'migration' ? 'inactive' : 'active');
      assert.equal(f.result.status === 0, failure === '', f.result.stderr);
      assert.equal(existsSync(backup), ['', 'migration', 'health'].includes(failure));
      assert.equal(existsSync(previous), ['', 'health'].includes(failure));
      assert.equal(existsSync(join(current, 'new.txt')), ['', 'health'].includes(failure));
      assert.equal(existsSync(f.archive), failure !== '');
      if (failure === 'migration') assert.match(f.result.stderr, /Do not blindly roll back/);
    } finally {
      rmSync(f.root, { recursive: true, force: true });
    }
  });
}
