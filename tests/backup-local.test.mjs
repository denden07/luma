import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { backupDatabase, checkPgRestore } from '../deploy/backup-local.mjs';

let pgRestore;
try { pgRestore = checkPgRestore(); } catch { /* PostgreSQL tools are optional for local tests. */ }

test('invalid streamed backup is rejected and its partial file removed', { skip: !pgRestore }, async () => {
  const directory = mkdtempSync(join(tmpdir(), 'luma-backup-test-'));
  try {
    await assert.rejects(backupDatabase({
      directory, release: 'invalid', pgRestore, ssh: process.execPath,
      options: ['-e', 'process.stdout.write("not a database dump")', '--'], host: 'test',
    }), /validation failed/);
    assert.deepEqual(readdirSync(directory), []);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('an existing partial backup is never overwritten or removed', { skip: !pgRestore }, async () => {
  const directory = mkdtempSync(join(tmpdir(), 'luma-backup-test-'));
  const partial = join(directory, 'luma-existing.dump.partial');
  try {
    writeFileSync(partial, 'existing backup');
    await assert.rejects(backupDatabase({ directory, release: 'existing', pgRestore }), /EEXIST/);
    assert.equal(readFileSync(partial, 'utf8'), 'existing backup');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('a failed database export is not retained as a backup', { skip: !pgRestore }, async () => {
  const directory = mkdtempSync(join(tmpdir(), 'luma-backup-test-'));
  try {
    await assert.rejects(backupDatabase({
      directory, release: 'failed', pgRestore, ssh: process.execPath,
      options: ['-e', 'process.stdout.write("partial"); process.exit(1)', '--'], host: 'test',
    }), /Database backup failed/);
    assert.deepEqual(readdirSync(directory), []);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
