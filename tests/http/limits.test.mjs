// Accounts and limits on their own, with a made-up clock.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AccountBook, keyDigest, writePrivateJson } from '../../dist/http/accounts.js';
import { MAX_RUNNING, Usage } from '../../dist/http/usage.js';
import { account, accountsFile, MAIN, tempDir } from './fixtures.mjs';

const NOON = Date.parse('2026-12-25T12:00:00+09:00');
const row = (more = {}) => ({ id: 'one', per_minute: 100, per_day: 100, ...more });

test('the minute limit slides, and refused requests do not extend it', () => {
  let now = NOON;
  const usage = new Usage(undefined, () => now);
  const ask = (toolCall = true) => { const got = usage.admit(row({ per_minute: 2 }), toolCall); got.done?.(); return got; };
  assert.equal(ask().refused, undefined);
  now += 20_000;
  assert.equal(ask(false).refused, undefined);
  now += 10_000;
  assert.deepEqual(ask(), { refused: 'minute', retryAfterSeconds: 30 });
  now += 30_000;
  assert.equal(ask().refused, undefined);
  assert.equal(ask().refused, 'minute');
});

test('the day limit counts tool calls only, per account, and starts over at Korean midnight', () => {
  let now = NOON;
  const usage = new Usage(undefined, () => now);
  const ask = (toolCall, id = 'one') => { const got = usage.admit(row({ id, per_day: 1 }), toolCall); got.done?.(); return got; };
  ask(false); ask(false);
  assert.equal(ask(true).refused, undefined);
  assert.deepEqual(ask(true), { refused: 'day', retryAfterSeconds: 12 * 3600 });
  assert.equal(ask(false).refused, undefined, 'listing the tools still works');
  assert.equal(ask(true, 'two').refused, undefined);
  now = Date.parse('2026-12-25T23:59:59+09:00');
  assert.equal(ask(true).refused, 'day');
  now += 1_000;
  assert.equal(ask(true).refused, undefined);
});

test('requests running at the same time are limited until one ends, and ending twice frees one place', () => {
  const usage = new Usage(undefined, () => NOON);
  const running = Array.from({ length: MAX_RUNNING }, () => usage.admit(row(), true));
  assert.equal(usage.admit(row(), true).refused, 'running');
  running[0].done(); running[0].done();
  assert.equal(usage.admit(row(), true).refused, undefined);
  assert.equal(usage.admit(row(), true).refused, 'running');
});

test('the day count survives a restart on the same day only, and a broken file is not taken as zero', (t) => {
  const path = join(tempDir(t), 'usage.json');
  const first = new Usage(path, () => NOON);
  first.admit(row({ per_day: 1 }), true).done();
  first.save();
  assert.equal(new Usage(path, () => NOON).admit(row({ per_day: 1 }), true).refused, 'day');
  assert.equal(new Usage(path, () => NOON + 86_400_000).admit(row({ per_day: 1 }), true).refused, undefined);
  writeFileSync(path, '{}');
  assert.throws(() => new Usage(path, () => NOON));
});

test('keys: unknown, disabled and expired ones are refused, and the file is followed while running', (t) => {
  const path = join(tempDir(t), 'accounts.json');
  writePrivateJson(path, accountsFile(account('one', 'k1'), account('two', 'k2', { disabled: true }), account('three', 'k3', { expires_on: '2026-12-25' })));
  const book = new AccountBook(path);
  assert.equal(book.find('k1', NOON).id, 'one');
  assert.equal(book.find('k2', NOON), undefined);
  assert.equal(book.find('nope', NOON), undefined);
  assert.equal(book.find(keyDigest('k1'), NOON), undefined, 'the stored digest is not a key');
  assert.equal(book.find('k3', Date.parse('2026-12-25T23:59:59+09:00')).id, 'three');
  assert.equal(book.find('k3', Date.parse('2026-12-26T00:00:00+09:00')), undefined);
  writePrivateJson(path, accountsFile(account('one', 'k1', { disabled: true })));
  assert.equal(book.find('k1', NOON), undefined);
  writePrivateJson(path, accountsFile(account('one', 'k1')));
  assert.equal(book.find('k1', NOON).id, 'one');
  writeFileSync(path, 'not json');
  assert.equal(book.find('k1', NOON), undefined, 'a broken file lets nobody in');
  assert.equal(book.find('k1', NOON), undefined);
  writePrivateJson(path, accountsFile(account('one', 'k1')));
  assert.equal(book.find('k1', NOON).id, 'one');
  renameSync(path, `${path}.away`);
  assert.equal(book.find('k1', NOON), undefined);
  renameSync(`${path}.away`, path);
  assert.equal(book.find('k1', NOON).id, 'one', 'the same file put back is read again');
});

test('account commands at the same time: none reports a change that was lost', async (t) => {
  const path = join(tempDir(t), 'accounts.json');
  const script = fileURLToPath(new URL('../../dist/http/account.js', import.meta.url));
  const ids = ['aaa', 'bbb', 'ccc', 'ddd'];
  writePrivateJson(path, accountsFile(...ids.map((id) => account(id, id))));
  const env = { PATH: process.env.PATH, AGENTLINK_HTTP_ACCOUNTS_FILE: path };
  const disable = (id) => new Promise((resolve) => spawn(process.execPath, [script, 'disable', id], { env, stdio: 'ignore' }).on('exit', resolve));
  const codes = await Promise.all(ids.map(disable));
  const { accounts } = JSON.parse(readFileSync(path, 'utf8'));
  assert.deepEqual(accounts.map(({ disabled }) => disabled === true), codes.map((code) => code === 0));
  assert.ok(codes.includes(0) && !existsSync(`${path}.lock`));
  writeFileSync(`${path}.lock`, '');
  const held = spawnSync(process.execPath, [script, 'enable', 'aaa'], { encoding: 'utf8', env });
  assert.equal(held.status, 1);
  assert.match(held.stderr, /아무것도 바꾸지 않았습니다/);
  assert.ok(existsSync(`${path}.lock`), 'the lock of another command stays');
});

test('a wrong accounts file is refused at start: misspelled field, same id or key twice', (t) => {
  const path = join(tempDir(t), 'accounts.json');
  for (const file of [accountsFile(account('one', 'k1', { perday: 3 })), accountsFile(account('one', 'k1'), account('one', 'k2')),
    accountsFile(account('one', 'k1'), account('two', 'k1')), accountsFile(account('홍길동', 'k1')), { accounts: [] }]) {
    writePrivateJson(path, file);
    assert.throws(() => new AccountBook(path));
  }
  assert.throws(() => new AccountBook(`${path}.missing`));
});

test('the account command prints a key once and stores only its digest', (t) => {
  const path = join(tempDir(t), 'accounts.json');
  const script = fileURLToPath(new URL('../../dist/http/account.js', import.meta.url));
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: { PATH: process.env.PATH, AGENTLINK_HTTP_ACCOUNTS_FILE: path } });
  const key = run('add', 'one', '--per-day', '5', '--expires', '2027-01-31').stdout.trim();
  assert.match(key, /^agl_[\w-]{43}$/);
  assert.equal(statSync(path).mode & 0o777, 0o600);
  assert.ok(!readFileSync(path, 'utf8').includes(key));
  const book = new AccountBook(path);
  assert.deepEqual([book.find(key, NOON).per_day, book.find(key, NOON).toolset], [5, 'guide']);
  const listed = run('list').stdout;
  assert.ok(listed.includes('"one"') && !listed.includes(keyDigest(key)) && !listed.includes(key));
  const next = run('rekey', 'one').stdout.trim();
  assert.equal(new AccountBook(path).find(key, NOON), undefined);
  assert.equal(new AccountBook(path).find(next, NOON).id, 'one');
  assert.equal(run('disable', 'one').status, 0);
  assert.equal(new AccountBook(path).find(next, NOON), undefined);
  const before = readFileSync(path, 'utf8');
  for (const bad of [['add', 'one'], ['add', 'Two'], ['add', 'two', '--per-day', 'x'], ['add', 'two', '--expires', '2026-02-30'], ['disable', 'two'], ['add'], ['list', 'one'], ['drop', 'one'], []]) {
    assert.equal(run(...bad).status, 1, bad.join(' '));
  }
  assert.equal(readFileSync(path, 'utf8'), before);
});

test('the server does not start open to other machines by accident, or without accounts', (t) => {
  const path = join(tempDir(t), 'accounts.json');
  writePrivateJson(path, accountsFile(account('one', 'k1')));
  const run = (env) => spawnSync(process.execPath, [MAIN], { encoding: 'utf8', timeout: 20_000, env: { PATH: process.env.PATH, AGENTLINK_HTTP_PORT: '0', ...env } });
  const withAccounts = { AGENTLINK_HTTP_ACCOUNTS_FILE: path };
  for (const [env, said] of [
    [{}, /ACCOUNTS_FILE/], [{ AGENTLINK_HTTP_ACCOUNTS_FILE: `${path}.missing` }, /missing or has a mistake/],
    [{ ...withAccounts, AGENTLINK_HTTP_HOST: '0.0.0.0' }, /BEHIND_HTTPS/],
    [{ ...withAccounts, AGENTLINK_HTTP_HOST: '0.0.0.0', AGENTLINK_HTTP_BEHIND_HTTPS: '1' }, /ALLOWED_HOSTS/],
    [{ ...withAccounts, AGENTLINK_HTTP_PORT: '99999' }, /PORT/],
  ]) {
    const { status, stderr } = run(env);
    assert.equal(status, 1);
    assert.match(stderr, said);
  }
});
