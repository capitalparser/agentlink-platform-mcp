// The two tools that take a subject as `topic`: draft, optional, and asked for the missing facts instead of guessing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { replayEnv, startUpper } from '../consumer/fixtures/upper.mjs';
import { domainContracts } from '../consumer/fixtures/contracts.mjs';

const TOOLS = { tax_calculate_tax: ['calculate_tax', 'donation'], tax_check_tax_requirements: ['check_tax_requirements', 'bad_debt_write_off'] };

test('both are optional draft tools that need only the subject', () => {
  const { contracts } = domainContracts('tax', McpServer);
  for (const [name, [child]] of Object.entries(TOOLS)) {
    const contract = contracts.find((one) => one.publicName === name);
    assert.deepEqual([contract.domainName, contract.optional, contract.kind, contract.expectedAnnotations.openWorldHint], [child, true, 'draft', false]);
    assert.deepEqual(contract.inputSchema.required, ['topic']);
  }
});

test('an older tax domain keeps its other tools', async (t) => {
  const upper = await startUpper(t, replayEnv(t, { tax: { omit: Object.values(TOOLS).map(([child]) => child) } }).env);
  assert.equal((await upper.status()).tax.state, 'ready');
  const names = (await upper.tools()).map((tool) => tool.name);
  assert.ok(names.includes('tax_check_investment_credit') && Object.keys(TOOLS).every((name) => !names.includes(name)));
});

test('facts reach the domain as given, and an unknown subject is refused here', async (t) => {
  const upper = await startUpper(t, replayEnv(t, { tax: {} }).env);
  for (const [name, [, topic]] of Object.entries(TOOLS)) {
    const facts = { year_start: '2026-01-01', amount: 0 };
    assert.deepEqual((await upper.call(name, { topic, facts })).structuredContent.arguments, { topic, facts });
    assert.deepEqual((await upper.call(name, { topic })).structuredContent.arguments, { topic });
    for (const args of [{}, { topic: 'inheritance' }, { topic, facts: [] }]) assert.equal((await upper.call(name, args)).isError, true, JSON.stringify(args));
  }
});
