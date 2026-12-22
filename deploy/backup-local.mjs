import { randomBytes } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, openSync, closeSync, fsyncSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

export const target = 'root@157.245.207.197';
export const key = join(homedir(), '.ssh', 'id_ed25519_do');
export const sshOptions = ['-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=10', '-i', key];
const backupDirectory = resolve(fileURLToPath(new URL('../..', import.meta.url)), 'backups');

export function findPgRestore() {
  if (process.env.LUMA_PG_RESTORE) return process.env.LUMA_PG_RESTORE;
  if (process.platform === 'win32') {
    const root = join(process.env.ProgramFiles || 'C:\\Program Files', 'PostgreSQL');
    if (existsSync(root)) {
      const versions = readdirSync(root).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
      for (const version of versions) {
        const executable = join(root, version, 'bin', 'pg_restore.exe');
        if (existsSync(executable)) return executable;
      }
    }
  }
  return 'pg_restore';
}

export function checkPgRestore(executable = findPgRestore()) {
  const result = spawnSync(executable, ['--version'], { stdio: 'ignore' });
  if (result.error || result.status !== 0) {
    throw new Error('pg_restore is required locally; install PostgreSQL or set LUMA_PG_RESTORE to its executable.');
  }
  return executable;
}

export async function backupDatabase({ release, directory = backupDirectory, ssh = 'ssh', options = sshOptions, host = target, pgRestore = findPgRestore() }) {
  checkPgRestore(pgRestore);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const name = release || `manual-${new Date().toISOString().replace(/[:.]/g, '-')}-${randomBytes(4).toString('hex')}`;
  if (!/^[a-zA-Z0-9-]+$/.test(name)) throw new Error('Invalid backup name.');
  const destination = join(directory, `luma-${name}.dump`);
  const partial = `${destination}.partial`;
  if (existsSync(destination)) throw new Error(`Backup already exists: ${destination}`);
  const file = openSync(partial, 'wx', 0o600);
  const child = spawn(ssh, [...options, host, 'runuser -u postgres -- pg_dump -Fc luma'], { stdio: ['ignore', 'pipe', 'inherit'] });
  const completion = new Promise((resolvePromise, reject) => {
    child.once('error', reject);
    child.once('close', code => code === 0 ? resolvePromise() : reject(new Error(`Database backup failed (ssh exit ${code}).`)));
  });
  try {
    const transfer = pipeline(child.stdout, createWriteStream(partial, { fd: file })).catch(error => {
      child.kill();
      throw error;
    });
    const results = await Promise.allSettled([transfer, completion]);
    const failure = results.find(result => result.status === 'rejected');
    if (failure) throw failure.reason;
    if (statSync(partial).size === 0) throw new Error('Database backup is empty.');
    const validation = spawnSync(pgRestore, [`--file=${process.platform === 'win32' ? 'NUL' : '/dev/null'}`, partial], { stdio: 'inherit' });
    if (validation.error || validation.status !== 0) throw new Error('Local database backup validation failed.');
    const fd = openSync(partial, 'r+');
    try { fsyncSync(fd); } finally { closeSync(fd); }
    renameSync(partial, destination);
    return destination;
  } catch (error) {
    child.kill();
    if (existsSync(partial)) rmSync(partial);
    throw error;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  backupDatabase({}).then(path => console.log(`Verified local database backup: ${path}`)).catch(error => {
    console.error(`Backup failed: ${error.message}`);
    process.exitCode = 1;
  });
}
