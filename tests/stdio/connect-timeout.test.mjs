// The time a domain gets to start (connectTimeoutMs, <PREFIX>_CONNECT_TIMEOUT_MS) is separate from the time a call gets
// (timeoutMs). A domain that does not answer in its start time is reported the way any failed start is, and the
// other domains and the server's own start do not wait longer than that. The limits here are short so the checks stay fast.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../../dist/server.js';
import { StdioDomainClient, startLimitMs, stdioConfigFromEnv } from '../../dist/domains/stdio/client.js';
import { RND_DOMAIN_SPEC, RndDomainClient } from '../../dist/domains/rnd/bridge.js';
import { TaxDomainClient } from '../../dist/domains/tax/bridge.js';
import { REPLAY_CHILD } from '../consumer/fixtures/upper.mjs';

const SLOW_CHILD = fileURLToPath(new URL('./fixtures/slow-child.mjs', import.meta.url));
const ENV = { PATH: process.env.PATH };
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const PING = [{ publicName: 'rnd_ping', domainName: 'ping', expectedAnnotations: READ_ONLY, inputSchema: { type: 'object', properties: {} } }];
const child = (mode, config) => ({ command: process.execPath, args: [SLOW_CHILD, mode], ...config });
const TIMED_OUT = { configured: true, state: 'unavailable', error_code: 'RND_DOMAIN_TIMEOUT', verified_tool_names: [], verified_tool_count: 0 };

async function listed(t, options) {
  const server = await createServer(options);
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'connect-timeout', version: '0' });
  t.after(async () => { await client.close(); await server.close(); });
  await Promise.all([server.connect(a), client.connect(b)]);
  return {
    tools: (await client.listTools()).tools,
    status: (await client.callTool({ name: 'agentlink_bridge_status', arguments: {} })).structuredContent,
  };
}

test('a silent child is given up after connectTimeoutMs, not after the call limit', async (t) => {
  const client = new StdioDomainClient(RND_DOMAIN_SPEC, child('silent', { timeoutMs: 60_000, connectTimeoutMs: 300 }), ENV);
  t.after(() => client.close());
  const started = Date.now();
  assert.deepEqual(await client.initialize(PING), TIMED_OUT);
  const elapsed = Date.now() - started;
  assert.ok(elapsed >= 300 && elapsed < 10_000, `gave up after ${elapsed} ms`);
  // The same limit holds when the status tool asks for another try.
  assert.deepEqual(await client.refresh(), TIMED_OUT);
});

test('a child that starts slowly is connected when connectTimeoutMs allows it, whatever the call limit is', async (t) => {
  const patient = new StdioDomainClient(RND_DOMAIN_SPEC, child('600', { timeoutMs: 200, connectTimeoutMs: 20_000 }), ENV);
  const hasty = new StdioDomainClient(RND_DOMAIN_SPEC, child('600', { timeoutMs: 200 }), ENV);
  t.after(() => Promise.all([patient.close(), hasty.close()]));
  const [slowStart, unset] = await Promise.all([patient.initialize(PING), hasty.initialize(PING)]);
  assert.deepEqual(slowStart, { configured: true, state: 'ready', verified_tool_names: ['rnd_ping'], verified_tool_count: 1 });
  // Without connectTimeoutMs a call limit under 20 s is the start limit too.
  assert.deepEqual(unset, TIMED_OUT);
});

test('one silent domain: the server starts after that domain\'s limit, and the other domain\'s tools are the same', async (t) => {
  const tax = () => new TaxDomainClient({ command: process.execPath, args: [REPLAY_CHILD, 'tax'] }, ENV);
  const alone = await listed(t, { taxDomainClient: tax() });
  const started = Date.now();
  const withSilent = await listed(t, {
    taxDomainClient: tax(),
    rndDomainClient: new RndDomainClient(child('silent', { connectTimeoutMs: 300 }), ENV),
  });
  const elapsed = Date.now() - started;
  assert.ok(elapsed < 10_000, `started after ${elapsed} ms`);
  assert.deepEqual(withSilent.status.rnd, TIMED_OUT);
  assert.equal(withSilent.status.tax.state, 'ready');
  assert.ok(alone.tools.length > 1);
  assert.equal(JSON.stringify(withSilent.tools), JSON.stringify(alone.tools));
  assert.deepEqual(withSilent.status.tax, alone.status.tax);
});

test('the start limit is 20 s when none is set, and a set one is used as it is', () => {
  const base = { AGENTLINK_RND_MCP_COMMAND: 'python3' };
  assert.equal(startLimitMs(stdioConfigFromEnv(RND_DOMAIN_SPEC, base)), 20_000);
  assert.equal(startLimitMs(stdioConfigFromEnv(RND_DOMAIN_SPEC, { ...base, AGENTLINK_RND_MCP_CONNECT_TIMEOUT_MS: '45000' })), 45_000);
  assert.equal(startLimitMs({ timeoutMs: 60_000 }), 20_000);
  assert.equal(startLimitMs({ timeoutMs: 200 }), 200);
  assert.equal(startLimitMs({ timeoutMs: 200, connectTimeoutMs: 45_000 }), 45_000);
});

test('<PREFIX>_CONNECT_TIMEOUT_MS: whole milliseconds are read, anything else is a configuration error', () => {
  const base = { AGENTLINK_RND_MCP_COMMAND: 'python3' };
  assert.equal('connectTimeoutMs' in stdioConfigFromEnv(RND_DOMAIN_SPEC, base), false);
  assert.equal(stdioConfigFromEnv(RND_DOMAIN_SPEC, { ...base, AGENTLINK_RND_MCP_CONNECT_TIMEOUT_MS: '5000' }).connectTimeoutMs, 5000);
  assert.equal(stdioConfigFromEnv(RND_DOMAIN_SPEC, { ...base, AGENTLINK_RND_MCP_CONNECT_TIMEOUT_MS: '600000' }).connectTimeoutMs, 600000);
  for (const bad of ['', '0', '-1', '1.5', '5s', ' 5000', '600001', '1e3']) {
    const config = stdioConfigFromEnv(RND_DOMAIN_SPEC, { ...base, AGENTLINK_RND_MCP_CONNECT_TIMEOUT_MS: bad });
    assert.equal(config.configInvalid, true, JSON.stringify(bad));
    assert.equal(new StdioDomainClient(RND_DOMAIN_SPEC, config, ENV).getStatus().error_code, 'RND_DOMAIN_CONFIG_INVALID');
  }
  // The variable alone does not turn an optional domain on.
  assert.equal(stdioConfigFromEnv(RND_DOMAIN_SPEC, { AGENTLINK_RND_MCP_CONNECT_TIMEOUT_MS: '5000' }).command, 'python3');
});
