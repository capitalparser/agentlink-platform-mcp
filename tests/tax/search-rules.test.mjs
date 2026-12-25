// tax_search_rules: shown only with a tax domain that has it, and the short result passes through unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { replayEnv, startUpper } from '../consumer/fixtures/upper.mjs';
import { domainContracts } from '../consumer/fixtures/contracts.mjs';

const TOOL = 'tax_search_rules';

test('it is an optional, closed-world guide tool that needs only a topic', () => {
  const contract = domainContracts('tax', McpServer).contracts.find((one) => one.publicName === TOOL);
  assert.equal(contract.domainName, 'search_rules');
  assert.equal(contract.optional, true);
  assert.equal(contract.kind, 'guide');
  assert.deepEqual(contract.expectedAnnotations, { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
  assert.deepEqual(contract.inputSchema.required.filter((key) => key !== 'limit'), ['query']);
});

test('an older tax domain keeps its other tools', async (t) => {
  const upper = await startUpper(t, replayEnv(t, { tax: { omit: ['search_rules'] } }).env);
  assert.equal((await upper.status()).tax.state, 'ready');
  const names = (await upper.tools()).map((tool) => tool.name);
  assert.ok(!names.includes(TOOL) && names.includes('tax_search_law'));
});

test('the description says what a miss means and that nothing was decided', async (t) => {
  const upper = await startUpper(t, replayEnv(t, { tax: {} }).env);
  const tool = (await upper.tools()).find((one) => one.name === TOOL);
  assert.ok([...tool.description].length <= 300);
  for (const said of ['법에 정함이 없다는 뜻이 아닙니다', '적용되는지는 판단하지 않습니다', '회사 이름이나 금액은 넣지 마세요']) assert.ok(tool.description.includes(said), said);
  for (const args of [{}, { query: '' }, { query: '접대비', limit: 11 }, { query: '접대비', as_of: '2026' }, { query: '접대비', matter: {} }]) {
    assert.equal((await upper.call(TOOL, args)).isError, true, JSON.stringify(args));
  }
  assert.notEqual((await upper.call(TOOL, { query: '접대비 한도' })).isError, true);
});
