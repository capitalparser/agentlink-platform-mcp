// tax_get_interpretation: shown only with a tax domain that has it; one document by the read_id of a search result.
import test from 'node:test';
import assert from 'node:assert/strict';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { replayEnv, startUpper } from '../consumer/fixtures/upper.mjs';
import { domainContracts } from '../consumer/fixtures/contracts.mjs';
import { hostedArguments } from '../../dist/domains/hosted.js';

const TOOL = 'tax_get_interpretation';

test('it is an optional guide tool that reads an outside source', () => {
  const contract = domainContracts('tax', McpServer).contracts.find((one) => one.publicName === TOOL);
  assert.equal(contract.domainName, 'get_tax_interpretation');
  assert.equal(contract.optional, true);
  assert.equal(contract.kind, 'guide');
  assert.equal(contract.expectedAnnotations.openWorldHint, true);
  assert.deepEqual([...contract.inputSchema.required].sort(), ['id', 'source']);
});

test('an older tax domain keeps its other tools', async (t) => {
  const upper = await startUpper(t, replayEnv(t, { tax: { omit: ['get_tax_interpretation'] } }).env);
  assert.equal((await upper.status()).tax.state, 'ready');
  const names = (await upper.tools()).map((tool) => tool.name);
  assert.ok(!names.includes(TOOL) && names.includes('tax_get_tribunal_decision'));
});

test('the longest document number is passed on and wrong input stops here', async (t) => {
  const upper = await startUpper(t, replayEnv(t, { tax: {} }).env);
  assert.notEqual((await upper.call(TOOL, { source: 'nts_interpretation', id: '010000000000111159' })).isError, true);
  for (const args of [{}, { id: '1' }, { source: 'precedent' }, { source: 'admin_rule', id: '1' }, { source: 'precedent', id: '1a' }, { source: 'precedent', id: '1'.repeat(21) }]) {
    assert.equal((await upper.call(TOOL, args)).isError, true, JSON.stringify(args));
  }
});

test('a hosted server does not pass on text of the tax office site, and says that this is not an absence', () => {
  for (const source of ['nts_interpretation', 'moef_interpretation']) {
    assert.match(hostedArguments(TOOL, { source, id: '1' }).refused.content[0].text, /해석이 없다는 뜻이 아닙니다/);
  }
  assert.deepEqual(hostedArguments(TOOL, { source: 'precedent', id: '1' }), { args: { source: 'precedent', id: '1' } });
});
