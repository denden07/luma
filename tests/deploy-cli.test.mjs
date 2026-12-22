import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { deployWithLocalBackup } from '../deploy/deploy.mjs';

const source = fileURLToPath(new URL('../deploy/', import.meta.url));

function command(cwd, executable, args, options = {}) {
  const result = spawnSync(executable, args, { cwd, encoding: 'utf8', ...options });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'luma-deploy-cli-test-'));
  const repo = join(root, 'repo');
  const home = join(root, 'home');
  const bin = join(root, 'bin');
  const captured = join(root, 'captured');
  for (const dir of [repo, join(repo, 'deploy'), join(home, '.ssh'), bin, captured]) {
    mkdirSync(dir, { recursive: true });
  }
  writeFileSync(join(home, '.ssh', 'id_ed25519_do'), 'test key');
  writeFileSync(join(repo, '.gitignore'), '.env\n');
  writeFileSync(join(repo, '.env'), 'not for deployment');
  writeFileSync(join(repo, 'content.txt'), 'committed');
  copyFileSync(join(source, 'deploy.mjs'), join(repo, 'deploy', 'deploy.mjs'));
  copyFileSync(join(source, 'deploy-remote.sh'), join(repo, 'deploy', 'deploy-remote.sh'));
  copyFileSync(join(source, 'backup-local.mjs'), join(repo, 'deploy', 'backup-local.mjs'));
  command(repo, 'git', ['init', '-q']);
  command(repo, 'git', ['add', '.']);
  command(repo, 'git', [
    '-c', 'user.name=Deployment Test', '-c', 'user.email=test@example.invalid',
    '-c', 'commit.gpgsign=false', 'commit', '-qm', 'Test snapshot',
    '-m', 'Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>',
  ]);
  const ssh = `#!/bin/bash
printf "ssh\\n" >> "$MOCK_DIR/calls"
if [[ "\${@: -1}" == "runuser -u postgres -- pg_dump -Fc luma" ]]; then
  printf 'database backup'
  exit 0
fi
if [[ "\${@: -1}" == "bash "* ]]; then
  echo LUMA_LOCAL_BACKUP_REQUIRED
  IFS= read -r line
  [[ "$line" == BACKUP_OK ]]
  exit $?
fi
if [[ "$CHECK_STDIN" == 1 ]]; then
  IFS= read -r -t 2 line
  [[ $? == 1 ]] || exit 1
fi
[[ "$FAIL_SSH" != 1 ]]
`;
  const scp = `#!/bin/bash
printf 'scp\\n' >> "$MOCK_DIR/calls"
args=("$@")
count=\${#args[@]}
source=\${args[count-2]}
destination=\${args[count-1]}
case "$destination" in
  *.tar) cp "$source" "$MOCK_DIR/release.tar" ;;
  *.sh) cp "$source" "$MOCK_DIR/deploy.sh" ;;
  *) exit 1 ;;
esac
`;
  const pg_restore = '#!/bin/bash\nexit 0\n';
  for (const [name, content] of Object.entries({ ssh, scp, pg_restore })) {
    writeFileSync(join(bin, name), content);
    chmodSync(join(bin, name), 0o755);
  }
  return {
    root, repo, captured,
    env: { ...process.env, HOME: home, USERPROFILE: home, PATH: `${bin}:${process.env.PATH}`, MOCK_DIR: captured },
  };
}

test('deploy refuses uncommitted changes before connecting', { skip: process.platform === 'win32' }, () => {
  const f = fixture();
  try {
    writeFileSync(join(f.repo, 'content.txt'), 'uncommitted');
    const result = spawnSync('node', ['deploy/deploy.mjs'], { cwd: f.repo, env: f.env, encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Commit or remove all uncommitted changes/);
    assert.throws(() => readFileSync(join(f.captured, 'calls')));
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});

test('deploy transfers the committed snapshot and script, excluding ignored environment files', { skip: process.platform === 'win32' }, () => {
  const f = fixture();
  try {
    command(f.repo, 'node', ['deploy/deploy.mjs'], { env: f.env, input: 'yes\n' });
    const calls = readFileSync(join(f.captured, 'calls'), 'utf8').trim().split('\n');
    assert.deepEqual(calls, ['ssh', 'scp', 'scp', 'ssh', 'ssh']);
    const backups = readdirSync(join(f.root, 'backups'));
    assert.equal(backups.length, 1);
    assert.equal(readFileSync(join(f.root, 'backups', backups[0]), 'utf8'), 'database backup');
    const files = command(f.repo, 'tar', ['-tf', join(f.captured, 'release.tar')]);
    assert.match(files, /content\.txt/);
    assert.doesNotMatch(files, /(?:^|\n)\.env(?:\n|$)/);
    assert.match(readFileSync(join(f.captured, 'deploy.sh'), 'utf8'), /Migration was attempted/);
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});

test('deployment waits for a successful local backup before acknowledging it', async () => {
  const script = `
    console.log('LUMA_LOCAL_BACKUP_REQUIRED');
    process.stdin.once('data', data => process.exit(data.toString().trim() === 'BACKUP_OK' ? 0 : 1));
  `;
  let saved = false;
  await deployWithLocalBackup('script', 'release', {
    ssh: process.execPath, options: ['-e', script, '--'], host: 'test',
    backup: async () => { await new Promise(resolve => setTimeout(resolve, 20)); saved = true; return 'local backup'; },
  });
  assert.equal(saved, true);
});

test('deployment rejects a failed local backup and signals failure to the remote script', async () => {
  const script = `
    console.log('LUMA_LOCAL_BACKUP_REQUIRED');
    process.stdin.once('data', data => process.exit(data.toString().trim() === 'BACKUP_FAILED' ? 0 : 2));
  `;
  await assert.rejects(deployWithLocalBackup('script', 'release', {
    ssh: process.execPath, options: ['-e', script, '--'], host: 'test',
    backup: async () => { throw new Error('disk full'); },
  }), /disk full/);
});

test('deployment fails if the remote script never requests a backup', async () => {
  await assert.rejects(deployWithLocalBackup('script', 'release', {
    ssh: process.execPath, options: ['-e', 'process.exit(0)', '--'], host: 'test',
  }), /did not request a local database backup/);
});

test('deploy stops if SSH setup fails', { skip: process.platform === 'win32' }, () => {
  const f = fixture();
  try {
    const result = spawnSync('node', ['deploy/deploy.mjs'], {
      cwd: f.repo, env: { ...f.env, FAIL_SSH: '1' }, encoding: 'utf8', input: 'y\n',
    });

    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /ssh failed/);
    assert.equal(readFileSync(join(f.captured, 'calls'), 'utf8').trim(), 'ssh');
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});

for (const input of ['n\n', '\n', '']) {
  test(`deploy cancels without confirmation (${JSON.stringify(input)})`, { skip: process.platform === 'win32' }, () => {
    const f = fixture();
    try {
      const result = spawnSync('node', ['deploy/deploy.mjs'], {
        cwd: f.repo, env: f.env, encoding: 'utf8', input,
      });
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /Deployment cancelled/);
      assert.throws(() => readFileSync(join(f.captured, 'calls')));
    } finally {
      rmSync(f.root, { recursive: true, force: true });
    }

  });
}

test('deploy does not pass its interactive input to SSH', { skip: process.platform === 'win32' }, async () => {
  const f = fixture();
  try {
    const child = spawn('node', ['deploy/deploy.mjs'], {
      cwd: f.repo, env: { ...f.env, CHECK_STDIN: '1' }, stdio: ['pipe', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { output += chunk; });
    const completion = new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('close', resolve);
    });
    child.stdin.write('y\n');
    const code = await completion;
    assert.equal(code, 0, output);
    assert.match(output, /Deployment finished/);
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});
