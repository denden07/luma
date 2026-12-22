import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const remoteScript = fileURLToPath(new URL('../deploy/deploy-remote.sh', import.meta.url));
const release = '0123456789ab-0123456789ab';
const bash = process.platform === 'win32' ? join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'bin', 'bash.exe') : 'bash';
const skip = process.platform === 'win32' && !existsSync(bash);
const shellPath = value => value.replaceAll('\\', '/').replace(/^([a-zA-Z]):\//, (_, drive) => `/${drive.toLowerCase()}/`);

function fixture(failure = '', marker = '', publicUrl = '') {
  const root = mkdtempSync(join(tmpdir(), 'luma-deploy-test-'));
  const path = (...parts) => join(root, ...parts);
  const bin = path('bin');
  for (const dir of ['bin', 'srv/luma/uploads', 'etc/luma', 'var/lib/luma-deploy/incoming', 'run', 'source']) {
    mkdirSync(path(dir), { recursive: true });
  }
  writeFileSync(path('srv/luma/old.txt'), 'old release');
  writeFileSync(path('srv/luma/uploads/photo.txt'), 'preserved upload');
  writeFileSync(path('source/new.txt'), 'new release');
  writeFileSync(path('etc/luma/luma.env'), `DATABASE_URL=example\nSTORAGE_PROVIDER=r2\nR2_PUBLIC_BASE_URL=${publicUrl}\n`);
  mkdirSync(path('source/server/db'), { recursive: true });
  writeFileSync(path('source/server/db/migrate.ts'), 'migration runner');
  writeFileSync(path('source/server/db/schema.sql'), 'migration sql');
  if (marker) {
    const hash = spawnSync(bash, ['-c', 'sha256sum server/db/migrate.ts server/db/*.sql "$ENV_FILE" | sha256sum | cut -d " " -f 1'], {
      cwd: path('source'), encoding: 'utf8', env: { ...process.env, ENV_FILE: shellPath(path('etc/luma/luma.env')) },
    });
    assert.equal(hash.status, 0, hash.stderr);
    writeFileSync(path('var/lib/luma-deploy/migration-fingerprint'), hash.stdout);
    if (marker === 'changed') writeFileSync(path('source/server/db/schema.sql'), 'changed migration sql');
    if (marker === 'env-changed') writeFileSync(path('etc/luma/luma.env'), 'DATABASE_URL=another-example\n');
  }
  writeFileSync(path('state'), 'active');
  const archive = path(`var/lib/luma-deploy/incoming/${release}.tar`);
  const tar = spawnSync('tar', ['-cf', archive, '-C', path('source'), '.'], { encoding: 'utf8' });
  assert.equal(tar.status, 0, tar.stderr);

  const scripts = {
    install: '#!/bin/bash\nmkdir -p "${@: -1}"\n',
    flock: '#!/bin/bash\nexit 0\n',
    chown: '#!/bin/bash\nexit 0\n',
    pg_restore: '#!/bin/bash\nexit 0\n',
    sleep: '#!/bin/bash\nexit 0\n',
    curl: '#!/bin/bash\n[[ "$FAILURE" != health ]]\n',
    systemctl: `#!/bin/bash
case "$1" in
  is-active) [[ $(cat "$MOCK_STATE") == active ]] ;;
  stop) echo inactive > "$MOCK_STATE" ;;
  start)
    [[ "$FAILURE" != start ]] || exit 1
    echo active > "$MOCK_STATE"
    if [[ "$FAILURE" == cleanup-uploads ]]; then mkdir -p "$MOCK_PREVIOUS/uploads"; fi
    ;;
  *) exit 1 ;;
esac
`,
    runuser: `#!/bin/bash
if [[ "$2" == postgres ]]; then
  [[ "$FAILURE" != backup ]] || exit 1
  printf 'database backup'
  exit 0
fi
if [[ "$*" == *" npm run build" ]]; then
  printf '%s\\n' "$@" > "$MOCK_BUILD_ARGS"
  [[ "$FAILURE" != build ]] || exit 1
fi
if [[ "$4" == node && "$*" == *"upload-r2-images.mjs"* ]]; then
  echo upload >> "$MOCK_UPLOAD"
  [[ "$FAILURE" != upload ]] || exit 1
elif [[ "$4" == node ]]; then
  echo migration >> "$MOCK_CALLS"
  [[ "$FAILURE" != migration ]] || exit 1
fi
exit 0
`,
  };
  for (const [name, content] of Object.entries(scripts)) {
    writeFileSync(join(bin, name), content);
    chmodSync(join(bin, name), 0o755);
  }

  const script = readFileSync(remoteScript, 'utf8')
    .replace('#!/usr/bin/env bash', `#!/usr/bin/env bash\nexport PATH="${process.platform === 'win32' ? `$(cygpath -u "${shellPath(bin)}")` : shellPath(bin)}:$PATH"`)
    .replaceAll('/srv/luma', shellPath(path('srv/luma')))
    .replaceAll('/etc/luma/luma.env', shellPath(path('etc/luma/luma.env')))
    .replaceAll('/var/lib/luma-deploy', shellPath(path('var/lib/luma-deploy')))
    .replaceAll('/var/backups/luma', shellPath(path('var/backups/luma')))
    .replaceAll('/run/luma-deploy', shellPath(path('run/luma-deploy')))
    .replaceAll('/tmp/luma-npm-', shellPath(path('tmp/luma-npm-')))
    .replace('df -Pk /srv', `df -Pk ${shellPath(path('srv'))}`)
    .replace(/\r\n/g, '\n');
  mkdirSync(path('tmp'), { recursive: true });
  const scriptPath = path('deploy.sh');
  writeFileSync(scriptPath, script);
  const result = spawnSync(bash, [shellPath(scriptPath), release], {
    encoding: 'utf8',
    input: failure === 'backup' ? 'BACKUP_FAILED\n' : failure === 'backup-disconnect' ? '' : 'BACKUP_OK\n',
    env: { ...process.env, PATH: `${bin}${process.platform === 'win32' ? ';' : ':'}${process.env.PATH}`, MOCK_STATE: shellPath(path('state')), MOCK_CALLS: shellPath(path('calls')), MOCK_UPLOAD: shellPath(path('upload')), MOCK_BUILD_ARGS: shellPath(path('build-args')), MOCK_PREVIOUS: shellPath(path(`srv/luma-previous-${release}`)), FAILURE: failure },
  });

  return { root, path, archive, result };
}

test('deployment passes the configured R2 domain to the frontend build', { skip }, () => {
  const f = fixture('', '', 'https://images.example.com/');
  try {
    assert.equal(f.result.status, 0, f.result.stderr);
    assert.match(readFileSync(f.path('build-args'), 'utf8'), /VITE_R2_PUBLIC_BASE_URL=https:\/\/images\.example\.com\n/);
    assert.match(readFileSync(f.path('build-args'), 'utf8'), /VITE_R2_STATIC_BASE_URL=https:\/\/images\.example\.com\/codebase\n/);
    assert.equal(readFileSync(f.path('upload'), 'utf8').trim(), 'upload');
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});

test('deployment leaves the running app untouched when static image upload fails', { skip }, () => {
  const f = fixture('upload', '', 'https://images.example.com');
  try {
    assert.notEqual(f.result.status, 0);
    assert.equal(readFileSync(f.path('state'), 'utf8').trim(), 'active');
    assert.ok(existsSync(f.path('srv/luma/old.txt')));
    assert.doesNotMatch(f.result.stdout, /LUMA_LOCAL_BACKUP_REQUIRED/);
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});

test('deployment rejects an invalid public image domain before stopping the app', { skip }, () => {
  const f = fixture('', '', 'http://images.example.com/path');
  try {
    assert.notEqual(f.result.status, 0);
    assert.match(f.result.stderr, /R2_PUBLIC_BASE_URL must be an HTTPS origin/);
    assert.equal(readFileSync(f.path('state'), 'utf8').trim(), 'active');
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});

for (const failure of ['', 'build', 'backup', 'backup-disconnect', 'migration', 'health']) {
  test(`deployment ${failure || 'success'} preserves data and expected service state`, { skip }, () => {
    const f = fixture(failure, failure === 'migration' ? 'changed' : '');
    try {
      const current = f.path('srv/luma');
      const previous = f.path(`srv/luma-previous-${release}`);
      assert.equal(readFileSync(join(current, 'uploads/photo.txt'), 'utf8'), 'preserved upload');
      assert.equal(readFileSync(f.path('state'), 'utf8').trim(), failure === 'migration' ? 'inactive' : 'active');
      assert.equal(f.result.status === 0, failure === '', f.result.stderr);
      assert.equal(existsSync(f.path('var/backups/luma')), false);
      assert.equal(existsSync(previous), failure === 'health');
      assert.equal(existsSync(join(current, 'new.txt')), ['', 'health'].includes(failure));
      assert.equal(existsSync(f.archive), failure !== '');
      assert.equal(existsSync(f.path('var/lib/luma-deploy/migration-fingerprint')), ['', 'health'].includes(failure));
      if (failure === 'migration') assert.match(f.result.stderr, /Do not blindly roll back/);
    } finally {
      rmSync(f.root, { recursive: true, force: true });
    }
  });

}

test('deployment keeps the previous release if its uploads path is present after cutover', { skip }, () => {
  const f = fixture('cleanup-uploads');
  try {
    assert.notEqual(f.result.status, 0);
    assert.match(f.result.stderr, /Refusing to remove the previous release/);
    assert.equal(readFileSync(f.path(`srv/luma-previous-${release}/old.txt`), 'utf8'), 'old release');
    assert.equal(readFileSync(f.path('srv/luma/uploads/photo.txt'), 'utf8'), 'preserved upload');
    assert.equal(readFileSync(f.path('state'), 'utf8').trim(), 'active');
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});

for (const marker of ['unchanged', 'changed', 'env-changed']) {
  test(`deployment with ${marker} migration inputs`, { skip }, () => {
    const f = fixture('', marker);
    try {
      assert.equal(f.result.status, 0, f.result.stderr);
      assert.equal(existsSync(f.path('calls')), marker !== 'unchanged');
      assert.match(f.result.stdout, marker === 'unchanged' ? /skipping/i : /Deployment healthy/);
      assert.match(f.result.stdout, /LUMA_LOCAL_BACKUP_REQUIRED/);
    } finally {
      rmSync(f.root, { recursive: true, force: true });
    }
  });
}

test('cutover failure after a skipped migration reports recovery paths', { skip }, () => {
  const f = fixture('start', 'unchanged');
  try {
    assert.notEqual(f.result.status, 0);
    assert.match(f.result.stderr, /Cutover was attempted/);
    assert.equal(readFileSync(f.path('state'), 'utf8').trim(), 'inactive');
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});
