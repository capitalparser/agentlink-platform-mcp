import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../../dist/server.js';
import { RndDomainClient } from '../../dist/domains/rnd/bridge.js';
import { TaxDomainClient } from '../../dist/domains/tax/bridge.js';

// Python environment with agentlink-domain-rnd (with the settlement and precheck tools) installed.
const PY = process.env.AGENTLINK_RND_E2E_PYTHON;
const skip = !PY || !existsSync(PY) ? 'Set AGENTLINK_RND_E2E_PYTHON to a Python with agentlink-domain-rnd[mcp] installed.' : false;

test('R7: real agentlink-domain-rnd child passes discovery and both calculators answer', { skip }, async (t) => {
  const rnd = new RndDomainClient({ command: PY, args: ['-B', '-m', 'agentlink_domain_rnd'], stateRoot: mkdtempSync(join(tmpdir(), 'rnd-e2e-')) },
    { PATH: process.env.PATH, HOME: process.env.HOME });
  const tax = new TaxDomainClient({ command: '', args: [], configInvalid: true });
  const server = await createServer({ rndDomainClient: rnd, taxDomainClient: tax });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'rnd-e2e', version: '0' });
  t.after(async () => { await client.close(); await server.close(); });
  await Promise.all([server.connect(a), client.connect(b)]);
  const status = (await client.callTool({ name: 'agentlink_bridge_status', arguments: {} })).structuredContent;
  assert.equal(status.rnd.state, 'ready', JSON.stringify(status.rnd));
  assert.equal(status.rnd.verified_tool_count, 11);

  const call = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    assert.notEqual(result.isError, true, JSON.stringify(result));
    return result.structuredContent;
  };
  const catalog = await call('rnd_status', {});
  assert.ok(catalog.available_tools.includes('precheck_equipment_purchase'));
  assert.ok(Array.isArray((await call('rnd_search_sources', { query: '연구개발', limit: 3 })).result));

  const precheck = await call('rnd_precheck_equipment_purchase', { request: {
    schema_version: 'rnd-equipment-precheck-input.v1', as_of_date: '2026-10-22',
    prior_approval_facts: { action: 'purchase', original_plan_included: { status: 'unverified', value: false } },
  } });
  assert.equal(precheck.decision_use_allowed, false);
  assert.equal(precheck.final_decision, 'not_issued');
  assert.ok(precheck.information_requests.some((item) => item.item_id === 'plan_inclusion'));

  const review = await call('rnd_review_settlement_finances', { request: {
    schema_version: 'rnd-settlement-review-input.v1', workflow_id: 'rnd.recipient.settlement',
    award_terms: { terms_id: 'AGR-Y1', project_period_start: '2026-01-01', project_period_end: '2026-12-31',
      grant_amount_krw: 1000, self_funding_amount_krw: 0,
      categories: [{ category_code: 'PERSONNEL', awarded_amount_krw: 600 }, { category_code: 'INDIRECT', awarded_amount_krw: 400 }] },
    budget_categories: [{ budget_id: 'B1', category_code: 'PERSONNEL' }, { budget_id: 'B2', category_code: 'INDIRECT' }],
    current: { scope: { project_id: 'P1', dataset_id: 'Y1', period_start: '2026-01-01', period_end: '2026-12-31' },
      as_of: '2026-12-31', population_state: 'complete_reported',
      budgets: [{ budget_id: 'B1', amount_krw: 600, basis_id: 'A1' }, { budget_id: 'B2', amount_krw: 400, basis_id: 'A1' }],
      expenses: [], supporting_amounts: [] },
  } });
  assert.equal(review.decision_use_allowed, false);
  assert.equal(review.multi_year_policy.unit, 'one_agreement_year_per_call');
  // Since domain-rnd bd75ea8 (Core 0.11.3) zero expenses never read as ok, even when other workpapers (return candidates) exist,
  // and result_state carries completed_count next to checked_count. The bridge passes both through unchanged.
  assert.equal(review.report_status, 'no_expenses_in_supplied_data');
  assert.notEqual(review.result_state.state, 'ok');
  assert.equal(typeof review.result_state.completed_count, 'number');
  assert.ok(review.result_state.completed_count <= review.result_state.checked_count);
  assert.equal(typeof precheck.result_state.completed_count, 'number');

  const invalid = await client.callTool({ name: 'rnd_review_settlement_finances', arguments: { request: { schema_version: 'x' } } });
  assert.equal(invalid.isError, true);
  assert.equal(invalid.structuredContent.error_code, 'RND_DOMAIN_TOOL_ERROR');
});
