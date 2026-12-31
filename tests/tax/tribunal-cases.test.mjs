// tax_search_tribunal_cases: shown only with a tax domain that keeps the decisions; it reads stored data, so it needs no key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { replayEnv, startUpper } from '../consumer/fixtures/upper.mjs';
import { domainContracts } from '../consumer/fixtures/contracts.mjs';

const TOOL = 'tax_search_tribunal_cases';

test('it is an optional guide tool that asks no outside source', () => {
  const contract = domainContracts('tax', McpServer).contracts.find((one) => one.publicName === TOOL);
  assert.deepEqual([contract.domainName, contract.optional, contract.kind, contract.expectedAnnotations.openWorldHint], ['search_tribunal_cases', true, 'guide', false]);
});

test('an older tax domain keeps its other tools', async (t) => {
  const upper = await startUpper(t, replayEnv(t, { tax: { omit: ['search_tribunal_cases'] } }).env);
  const names = (await upper.tools()).map((tool) => tool.name);
  assert.ok(names.includes('tax_get_interpretation') && !names.includes(TOOL));
});

test('conditions reach the domain as given, and a wrong one is refused here', async (t) => {
  const upper = await startUpper(t, replayEnv(t, { tax: {} }).env);
  const args = { article: '법인세법 제52조', result: '기각', from_year: 2020 };
  assert.deepEqual((await upper.call(TOOL, args)).structuredContent.arguments, args);
  for (const wrong of [{ result: '인용' }, { similar_to: '조심 2026서1' }, { from_year: 26 }]) {
    assert.equal((await upper.call(TOOL, wrong)).isError, true, JSON.stringify(wrong));
  }
});
