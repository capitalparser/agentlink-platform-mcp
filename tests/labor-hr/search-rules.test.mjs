// labor_search_rules: shown only with a labor-hr domain that has it, takes a topic and nothing about a person.
import test from 'node:test';
import assert from 'node:assert/strict';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { replayEnv, startUpper } from '../consumer/fixtures/upper.mjs';
import { domainContracts } from '../consumer/fixtures/contracts.mjs';

const TOOL = 'labor_search_rules';

test('it is an optional, closed-world guide tool that needs only a topic', () => {
  const contract = domainContracts('labor_hr', McpServer).contracts.find((one) => one.publicName === TOOL);
  assert.equal(contract.domainName, 'search_rules');
  assert.equal(contract.optional, true);
  assert.equal(contract.kind, 'guide');
  assert.deepEqual(contract.expectedAnnotations, { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
  assert.deepEqual(contract.inputSchema.required.filter((key) => !['limit', 'workplace_size'].includes(key)), ['query']);
});

test('a labor-hr domain without it keeps its other tools', async (t) => {
  const upper = await startUpper(t, replayEnv(t, { labor_hr: { omit: ['search_rules'] } }).env);
  assert.equal((await upper.status()).labor_hr.state, 'ready');
  const names = (await upper.tools()).map((tool) => tool.name);
  assert.ok(!names.includes(TOOL) && names.includes('labor_list_labor_hr_workflows'));
});

test('the description says what a miss means and that nothing was decided; wrong input is refused', async (t) => {
  const upper = await startUpper(t, replayEnv(t, { labor_hr: {} }).env);
  const tool = (await upper.tools()).find((one) => one.name === TOOL);
  for (const said of ['법에 정함이 없다는 뜻이 아닙니다', '적용되는지는 판단하지 않습니다', '이름은 넣지 마세요', 'workplace_size']) assert.ok(tool.description.includes(said), said);
  for (const args of [{}, { query: '' }, { query: '연차', limit: 11 }, { query: '연차', workplace_size: '4' }, { query: '연차', as_of: '2026' }, { query: '연차', as_of: '2026-13-45' }, { query: '연차', as_of: '2026-02-30' }, { query: '연차', payee_ref: 'x' }]) {
    assert.equal((await upper.call(TOOL, args)).isError, true, JSON.stringify(args));
  }
  assert.notEqual((await upper.call(TOOL, { query: '연차', workplace_size: 'under_five' })).isError, true);
});
