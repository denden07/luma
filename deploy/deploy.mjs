import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { backupDatabase, checkPgRestore, key, sshOptions, target } from './backup-local.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} failed${result.status === null ? '' : ` (exit ${result.status})`}`);
  return result.stdout;
}

export async function deployWithLocalBackup(remoteScriptPath, release, { ssh = 'ssh', options = sshOptions, host = target, backup = backupDatabase } = {}) {
  const child = spawn(ssh, [...options, host, `bash ${remoteScriptPath} ${release}`], {
    cwd: root, stdio: ['pipe', 'pipe', 'inherit'],
  });
  let backupError;
  let backupStarted = false;
  let backupPromise;
  const lines = createInterface({ input: child.stdout });
  lines.on('line', line => {
    if (line !== 'LUMA_LOCAL_BACKUP_REQUIRED') {
      console.log(line);
      return;
    }
    if (backupStarted) return;
    backupStarted = true;
    console.log('Saving and validating the database backup locally...');
    backupPromise = backup({ release }).then(path => {
      console.log(`Verified local database backup: ${path}`);
      child.stdin.end('BACKUP_OK\n');
    }).catch(error => {
      backupError = error;
      child.stdin.end('BACKUP_FAILED\n');
    });
  });
  child.stdin.on('error', error => { backupError ||= error; });
  const status = await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', resolve);
  });
  if (backupPromise) await backupPromise;
  if (backupError) throw backupError;
  if (status !== 0) throw new Error(`ssh failed (exit ${status})`);
  if (!backupStarted) throw new Error('Deployment did not request a local database backup.');
}

async function main() {
  let temporaryDirectory;
  let archive;
  let remoteScript;
  try {
    if (!existsSync(key)) throw new Error(`SSH key not found: ${key}`);
    const changes = run('git', ['status', '--porcelain', '--untracked-files=all'], { encoding: 'utf8' });
    if (changes.trim()) throw new Error('Commit or remove all uncommitted changes before deploying. Ignored files are not deployed.');
    checkPgRestore();
    const commit = run('git', ['rev-parse', '--verify', 'HEAD'], { encoding: 'utf8' }).trim();
    if (!/^[a-f0-9]{40,64}$/.test(commit)) throw new Error('Git returned an invalid commit ID.');

    console.log(`Ready to deploy commit ${commit} to ${target}.`);
    console.log('The site will briefly stop; a PostgreSQL backup will be saved locally. Keep independent R2 backups.');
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
      await deployWithLocalBackup(remoteScriptPath, release);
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
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
