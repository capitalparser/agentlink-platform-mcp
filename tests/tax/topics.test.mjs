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

// The domain (806ae27) answers each of these; a subject missing here could not be asked, and an extra one would hide the tool.
const TOPICS = {
  tax_calculate_tax: ['entertainment', 'depreciation', 'bad_debt_allowance', 'donation', 'retirement', 'loss_carryforward',
    'tax_deadline', 'unlisted_stock_value', 'estate_gift_filing', 'vat_deemed_input', 'vat_common_input'],
  tax_check_tax_requirements: ['bad_debt_write_off', 'treasury_shares', 'rnd_credit', 'employment_credit', 'employment_credit_followup', 'startup_reduction',
    'credit_asset_disposal', 'amended_claim', 'tax_appeal', 'pre_assessment_review', 'tax_audit_procedure', 'stock_valuation_method',
    'business_succession_deduction', 'business_succession_followup', 'business_succession_gift', 'business_succession_gift_followup',
    'public_interest_corporation'],
};

test('the subjects are the ones the tax domain answers', () => {
  const { contracts } = domainContracts('tax', McpServer);
  for (const [name, topics] of Object.entries(TOPICS)) {
    assert.deepEqual(contracts.find((one) => one.publicName === name).inputSchema.properties.topic.enum, topics);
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
