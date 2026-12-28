// After a call runs out of time the bridge asks the program whether it still answers, and stops one that does not.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { SubsidyDomainClient } from '../../dist/domains/subsidy/bridge.js';
import { domainContracts } from '../consumer/fixtures/contracts.mjs';
import { REPLAY_CHILD } from '../consumer/fixtures/upper.mjs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

async function start(t, config) {
  const dir = mkdtempSync(join(tmpdir(), 'alive-'));
  writeFileSync(join(dir, 'c.json'), JSON.stringify(config));
  const client = new SubsidyDomainClient({ command: process.execPath, args: [REPLAY_CHILD, 'subsidy', join(dir, 'c.json')], timeoutMs: 10_000 }, { PATH: process.env.PATH });
  t.after(async () => { await client.close(); rmSync(dir, { recursive: true, force: true }); });
  assert.equal((await client.initialize(domainContracts('subsidy', McpServer).contracts)).state, 'ready');
  const states = [];
  client.setStatusListener(({ state }) => states.push(state));
  return { client, states, call: async (name) => (await client.callToolResult(name, {})).structuredContent };
}
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('one test per kind of program', { concurrency: true }, async (t) => {
  await Promise.all([
    t.test('a program that answers nothing is stopped, and the next call starts a new one', async (t) => {
      const { client, states, call } = await start(t, { freeze: 'get_rule' });
      client.timeoutMs = 300;
      assert.equal((await call('get_rule')).error_code, 'SUBSIDY_DOMAIN_TIMEOUT');
      for (let i = 0; i < 100 && client.getStatus().state === 'ready'; i++) await pause(100);
      assert.deepEqual(states, ['ready', 'unavailable']);
      client.timeoutMs = 10_000;
      assert.equal((await call('search_rules')).tool, 'search_rules');
      assert.deepEqual(states, ['ready', 'unavailable', 'ready']);
    }),
    t.test('a slow call leaves a program that still answers running', async (t) => {
      const { client, states, call } = await start(t, { hang: 'get_rule' });
      client.timeoutMs = 300;
      assert.equal((await call('get_rule')).error_code, 'SUBSIDY_DOMAIN_TIMEOUT');
      await pause(1_000);
      assert.deepEqual(states, ['ready']);
    }),
    t.test('a program busy with one call after the other is not stopped while a call can still be answered in time', async (t) => {
      const { client, states, call } = await start(t, { busy: { get_rule: 7_000, search_rules: 5_000 } });
      client.timeoutMs = 6_500;
      const late = call('get_rule');
      await pause(6_000);
      const next = call('search_rules');
      assert.equal((await late).error_code, 'SUBSIDY_DOMAIN_TIMEOUT');
      assert.equal((await next).tool, 'search_rules');
      assert.deepEqual(states, ['ready']);
    }),
    t.test('a protocol error on one call leaves the program running for the others', async (t) => {
      const { states, call } = await start(t, { reject: 'get_rule' });
      assert.equal((await call('get_rule')).error_code, 'SUBSIDY_DOMAIN_ERROR');
      assert.equal((await call('search_rules')).tool, 'search_rules');
      assert.deepEqual(states, ['ready']);
    }),
  ]);
});
