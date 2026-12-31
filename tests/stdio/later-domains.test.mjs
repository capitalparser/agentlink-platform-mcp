// The domains after the first six: their contracts against the recorded tools/list of the checked versions,
// how they are turned on, what their children may read from the environment, and the call limit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { discoverAndVerifyTools } from '../../dist/domains/discovery.js';
import { DOMAIN_REGISTRY } from '../../dist/domains/registry.js';
import { stdioConfigFromEnv, stdioDomainConfigured } from '../../dist/domains/stdio/client.js';

const RECORDED = JSON.parse(readFileSync(new URL('./fixtures/domain-tools.2026-12-31.json', import.meta.url), 'utf8')).domains;
const entry = (key) => DOMAIN_REGISTRY.find((one) => one.statusKey === key);
const contractsOf = (key) => entry(key).registerTools(new McpServer({ name: 'contract-source', version: '0' }), { setStatusListener() {} }).contracts;
const MODULES = { deal: 'agentlink_deal_corporate', nonprofit: 'agentlink_nonprofit_audit' }; // the others are agentlink_<key>
const discover = (key, tools) => discoverAndVerifyTools({ async listTools() { return { tools }; } }, contractsOf(key), 1000);

for (const key of Object.keys(RECORDED)) {
  test(`${key}: every recorded tool is connected and passes the contract check`, async () => {
    const verified = await discover(key, RECORDED[key]);
    assert.deepEqual([...verified.keys()].sort(), RECORDED[key].map((tool) => tool.name).sort());
    // A changed hint or a missing tool still stops the domain.
    const [first, ...rest] = RECORDED[key];
    await assert.rejects(discover(key, [{ ...first, annotations: { ...first.annotations, readOnlyHint: false } }, ...rest]), { code: 'DOMAIN_SCHEMA_MISMATCH' });
    await assert.rejects(discover(key, [{ ...first, annotations: { ...first.annotations, openWorldHint: !first.annotations.openWorldHint } }, ...rest]), { code: 'DOMAIN_SCHEMA_MISMATCH' });
    await assert.rejects(discover(key, rest), { code: 'DOMAIN_TOOL_MISSING' });
  });

  test(`${key}: off until one of its own variables is set`, () => {
    const { spec } = entry(key);
    assert.equal(stdioDomainConfigured(spec, {}), false);
    assert.equal(stdioDomainConfigured(spec, { AGENTLINK_FUNDS_MCP_COMMAND: 'python3' }), false);
    assert.equal(stdioDomainConfigured(spec, { [`AGENTLINK_${key.toUpperCase()}_MCP_COMMAND`]: 'python3' }), true);
    assert.deepEqual(stdioConfigFromEnv(spec, {}).args, ['-m', `${MODULES[key] ?? `agentlink_${key}`}.server`]);
  });
}

test('only a tool that asks an outside service says so, and only its domain gets a key', () => {
  const live = Object.keys(RECORDED).flatMap(contractsOf).filter((contract) => contract.expectedAnnotations.openWorldHint).map((contract) => contract.publicName);
  assert.deepEqual(live, ['disclosure_summarize_market_action_history', 'law_get_article_relations', 'law_get_article_later_editions']);
  const keys = (key) => (entry(key).spec.extraInheritedEnv ?? []).filter((name) => /KEY|_OC$|SOURCE/.test(name));
  assert.deepEqual([keys('accounting'), keys('disclosure'), keys('law'), keys('deal'), keys('nonprofit'), keys('finance'), keys('trade')], [[], ['OPENDART_API_KEY'], ['LAW_GO_KR_OC', 'AGENTLINK_LAW_SOURCE'], [], [], [], []]);
});

test('a law call may take longer than the usual 30 s, but less than the 60 s a client waits', () => {
  assert.equal(entry('law').spec.callTimeoutMs, 55_000);
  for (const one of DOMAIN_REGISTRY) if (one.statusKey !== 'law') assert.equal(one.spec.callTimeoutMs, undefined, one.statusKey);
});
