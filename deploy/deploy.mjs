import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';

const root = fileURLToPath(new URL('..', import.meta.url));
const target = 'root@157.245.207.197';
const key = join(homedir(), '.ssh', 'id_ed25519_do');
const sshOptions = ['-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=10', '-i', key];

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} failed${result.status === null ? '' : ` (exit ${result.status})`}`);
  return result.stdout;
}

let temporaryDirectory;
let archive;
let remoteScript;
try {
  if (!existsSync(key)) throw new Error(`SSH key not found: ${key}`);
  const changes = run('git', ['status', '--porcelain', '--untracked-files=all'], { encoding: 'utf8' });
  if (changes.trim()) throw new Error('Commit or remove all uncommitted changes before deploying. Ignored files are not deployed.');
  const commit = run('git', ['rev-parse', '--verify', 'HEAD'], { encoding: 'utf8' }).trim();
  if (!/^[a-f0-9]{40,64}$/.test(commit)) throw new Error('Git returned an invalid commit ID.');

  console.log(`Ready to deploy commit ${commit} to ${target}.`);
  console.log('The site will briefly stop; keep independent PostgreSQL and R2 backups.');
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise((resolve) => {
    prompt.question('Deploy now? [y/N] ', resolve);
    prompt.once('close', () => resolve(''));
  });
  prompt.close();
  if (!/^y(es)?$/i.test(answer.trim())) {
    console.log('Deployment cancelled.');
  } else {
    const release = `${commit.slice(0, 12)}-${randomBytes(6).toString('hex')}`;
    const remoteArchive = `/var/lib/luma-deploy/incoming/${release}.tar`;
    const remoteScriptPath = `/var/lib/luma-deploy/incoming/${release}.sh`;
    temporaryDirectory = mkdtempSync(join(tmpdir(), 'luma-deploy-'));
    archive = join(temporaryDirectory, 'release.tar');
    remoteScript = join(temporaryDirectory, 'deploy.sh');
    run('git', ['archive', '--format=tar', `--output=${archive}`, commit], { stdio: 'inherit' });
    const script = run('git', ['show', `${commit}:deploy/deploy-remote.sh`], { encoding: 'utf8' });
    writeFileSync(remoteScript, script.replace(/\r\n/g, '\n'), { mode: 0o600 });
    console.log(`Deploying commit ${commit} as ${release}.`);
    const remoteOptions = { stdio: ['ignore', 'inherit', 'inherit'] };
    console.log('Preparing the Droplet...');
    run('ssh', [...sshOptions, target, 'install -d -o root -g root -m 700 /var/lib/luma-deploy/incoming'], remoteOptions);
    console.log('Uploading the release...');
    run('scp', [...sshOptions, archive, `${target}:${remoteArchive}`], remoteOptions);
    run('scp', [...sshOptions, remoteScript, `${target}:${remoteScriptPath}`], remoteOptions);
    console.log('Building and deploying on the Droplet...');
    run('ssh', [...sshOptions, target, `bash ${remoteScriptPath} ${release}`], remoteOptions);
    console.log('Deployment finished. Verify the site and an image upload.');
  }
} catch (error) {
  console.error(`Deployment failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  if (archive && existsSync(archive)) rmSync(archive);
  if (remoteScript && existsSync(remoteScript)) rmSync(remoteScript);
  if (temporaryDirectory && existsSync(temporaryDirectory)) rmdirSync(temporaryDirectory);
}
