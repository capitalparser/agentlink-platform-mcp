import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../../dist/server.js';
import { RndDomainClient, rndConfigFromEnv, rndDomainConfigured } from '../../dist/domains/rnd/bridge.js';
import { RND_DOMAIN_TOOLS } from '../../dist/domains/rnd/tools.js';
import { memoryDomainClient } from '../tax/fixtures/memory-domain-client.mjs';

const FAKE = fileURLToPath(new URL('./fixtures/fake-child.mjs', import.meta.url));
const PUBLIC = RND_DOMAIN_TOOLS.map((name) => `rnd_${name}`);
const scratch = () => mkdtempSync(join(tmpdir(), 'rndbridge-'));

async function open(t, options) {
  const tax = memoryDomainClient();
  const server = await createServer({ taxDomainClient: tax, ...options });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'rnd-tests', version: '0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  t.after(async () => { await client.close(); await server.close(); });
  return client;
}

test('R1: rnd is opt-in; unset AGENTLINK_RND_MCP_* leaves tools and status untouched', async (t) => {
  assert.equal(rndDomainConfigured({}), false);
  for (const key of ['COMMAND', 'ARGS', 'PYTHONPATH', 'STATE_ROOT']) {
    assert.equal(rndDomainConfigured({ [`AGENTLINK_RND_MCP_${key}`]: 'x' }), true, key);
  }
  const client = await open(t, {});
  const { tools } = await client.listTools();
  assert.equal(tools.some((tool) => tool.name.startsWith('rnd_')), false);
  const status = (await client.callTool({ name: 'agentlink_bridge_status', arguments: {} })).structuredContent;
  assert.deepEqual(status.rnd, { configured: false, state: 'not_configured', verified_tool_names: [], verified_tool_count: 0 });
  assert.equal(status.subsidy.state, 'not_configured');
});

test('R2: config parsing defaults to python3 -m agentlink_domain_rnd and fails closed on bad values', () => {
  assert.deepEqual(rndConfigFromEnv({ AGENTLINK_RND_MCP_STATE_ROOT: '/state' }),
    { command: 'python3', args: ['-m', 'agentlink_domain_rnd'], pythonPath: undefined, stateRoot: '/state' });
  assert.equal(rndConfigFromEnv({ AGENTLINK_RND_MCP_ARGS: '["-m", 1]' }).configInvalid, true);
  assert.equal(rndConfigFromEnv({ AGENTLINK_RND_MCP_ARGS: 'not json' }).configInvalid, true);
  assert.equal(rndConfigFromEnv({ AGENTLINK_RND_MCP_COMMAND: ' ' }).configInvalid, true);
  assert.equal(rndConfigFromEnv({ AGENTLINK_RND_MCP_STATE_ROOT: ' ' }).configInvalid, true);
  const invalid = new RndDomainClient({ command: '', args: [], configInvalid: true });
  assert.equal(invalid.getStatus().state, 'invalid');
  assert.equal(invalid.getStatus().error_code, 'RND_DOMAIN_CONFIG_INVALID');
});

test('R3: stdio child passes discovery; rnd_ tools are exposed with annotations and pass through', async (t) => {
  const dir = scratch();
  const rnd = new RndDomainClient({ command: process.execPath, args: [FAKE, join(dir, 'pids.log')], stateRoot: join(dir, 'state') },
    { PATH: process.env.PATH, AGENTLINK_SOURCE_MAINTENANCE_ROOT: '/parent/should/not/leak', SECRET_TOKEN: 'leak' });
  const client = await open(t, { rndDomainClient: rnd });
  const { tools } = await client.listTools();
  const names = tools.map((tool) => tool.name).filter((name) => name.startsWith('rnd_')).sort();
  assert.deepEqual(names, [...PUBLIC].sort());
  for (const tool of tools.filter((x) => x.name.startsWith('rnd_'))) {
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.ok(tool.description.includes('decision_use_allowed=false'));
  }
  const status = (await client.callTool({ name: 'agentlink_bridge_status', arguments: {} })).structuredContent;
  assert.equal(status.rnd.state, 'ready');
  assert.equal(status.rnd.verified_tool_count, 11);
  const request = { schema_version: 'rnd-settlement-review-input.v1', workflow_id: 'rnd.recipient.settlement' };
  const result = await client.callTool({ name: 'rnd_review_settlement_finances', arguments: { request } });
  assert.notEqual(result.isError, true);
  assert.deepEqual(result.structuredContent.args, { request });
  assert.equal(result.structuredContent.env_root, join(dir, 'state'));
  assert.equal(result.structuredContent.leaked_secret, null);
  assert.equal((await rnd.callToolResult('env_check', {})).structuredContent.error_code, 'RND_DOMAIN_TOOL_UNKNOWN');
  assert.equal(readFileSync(join(dir, 'pids.log'), 'utf8').trim().split('\n').length, 1);
});

test('R4: a child missing a required tool keeps every rnd_ tool disabled', async (t) => {
  const dir = scratch();
  const rnd = new RndDomainClient({ command: process.execPath, args: [FAKE, join(dir, 'pids.log'), 'precheck_equipment_purchase'] },
    { PATH: process.env.PATH });
  const client = await open(t, { rndDomainClient: rnd });
  const { tools } = await client.listTools();
  assert.equal(tools.some((tool) => tool.name.startsWith('rnd_')), false);
  const status = (await client.callTool({ name: 'agentlink_bridge_status', arguments: {} })).structuredContent;
  assert.equal(status.rnd.state, 'invalid');
  assert.equal(status.rnd.error_code, 'RND_DOMAIN_TOOL_MISSING');
});

test('R5: an unavailable rnd child does not hide tax or subsidy status', async (t) => {
  const rnd = new RndDomainClient({ command: join(scratch(), 'missing-python'), args: [] }, { PATH: process.env.PATH });
  const client = await open(t, { rndDomainClient: rnd });
  const { tools } = await client.listTools();
  assert.ok(tools.some((tool) => tool.name.startsWith('tax_')));
  assert.equal(tools.some((tool) => tool.name.startsWith('rnd_')), false);
  const status = (await client.callTool({ name: 'agentlink_bridge_status', arguments: {} })).structuredContent;
  assert.equal(status.tax.state, 'ready');
  assert.equal(status.rnd.state, 'unavailable');
  assert.equal(status.rnd.error_code, 'RND_DOMAIN_UNAVAILABLE');
});

test('R6: invalid arguments are rejected before reaching the child', async (t) => {
  const rnd = new RndDomainClient({ command: process.execPath, args: [FAKE] }, { PATH: process.env.PATH });
  const client = await open(t, { rndDomainClient: rnd });
  for (const [name, args] of [
    ['rnd_get_source', {}],
    ['rnd_get_source', { source_id: 'x', extra: 1 }],
    ['rnd_review_settlement_finances', { request: 'not-an-object' }],
    ['rnd_precheck_equipment_purchase', {}],
    ['rnd_search_sources', { limit: 0 }],
  ]) {
    let failed = false;
    try { failed = (await client.callTool({ name, arguments: args })).isError === true; } catch { failed = true; }
    assert.ok(failed, `${name} must reject ${JSON.stringify(args)}`);
  }
});
