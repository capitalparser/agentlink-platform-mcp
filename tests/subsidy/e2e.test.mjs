import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../../dist/server.js';
import { SubsidyDomainClient } from '../../dist/domains/subsidy/bridge.js';
import { TaxDomainClient } from '../../dist/domains/tax/bridge.js';
import { SUBSIDY_DOMAIN_TOOLS } from '../../dist/domains/subsidy/tools.js';
import { checkGuidance } from '../fixtures/location-cases.mjs';

// These tests cover every tool, draft tools included, so they run with the full list (the default lists guide tools only).
process.env.AGENTLINK_TOOLSET = 'all';

// Python with agentlink-domain-subsidy[mcp] (efea471 or later) and Core agentlink-processing 0.11.12 installed.
const PY = process.env.AGENTLINK_SUBSIDY_E2E_PYTHON;
const skip = !PY || !existsSync(PY) ? 'Set AGENTLINK_SUBSIDY_E2E_PYTHON to a Python with agentlink-domain-subsidy[mcp] installed.' : false;

const period = { period_start: '2026-01-01', period_end: '2026-12-31' };
const current = (expenses) => ({
  scope: { project_id: 'P1', dataset_id: 'Y1', ...period }, as_of: '2026-12-31', population_state: 'complete_reported',
  budgets: [{ budget_id: 'B1', amount_krw: 1000, basis_id: 'A1' }], expenses, supporting_amounts: [],
});
const awardTerms = {
  terms_id: 'AGR-1', project_period_start: '2026-01-01', project_period_end: '2026-12-31', grant_amount_krw: 1000,
  self_funding_amount_krw: 0, categories: [{ category_code: 'materials', awarded_amount_krw: 1000 }],
};

test('T6: real agentlink-domain-subsidy child passes discovery and the daily subsidy work tools answer', { skip }, async (t) => {
  const subsidy = new SubsidyDomainClient({ command: PY, args: ['-B', '-m', 'agentlink_domain_subsidy'], stateRoot: mkdtempSync(join(tmpdir(), 'subsidy-e2e-')) },
    { PATH: process.env.PATH, HOME: process.env.HOME });
  const tax = new TaxDomainClient({ command: '', args: [], configInvalid: true });
  const server = await createServer({ subsidyDomainClient: subsidy, taxDomainClient: tax });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'subsidy-e2e', version: '0' });
  t.after(async () => { await client.close(); await server.close(); });
  await Promise.all([server.connect(a), client.connect(b)]);

  const status = (await client.callTool({ name: 'agentlink_bridge_status', arguments: {} })).structuredContent;
  assert.equal(status.subsidy.state, 'ready', JSON.stringify(status.subsidy));
  assert.equal(status.subsidy.verified_tool_count, 19);
  const names = (await client.listTools()).tools.map((tool) => tool.name).filter((name) => name.startsWith('subsidy_'));
  assert.deepEqual(names.sort(), SUBSIDY_DOMAIN_TOOLS.map((name) => `subsidy_${name}`).sort());

  const call = async (name, args) => {
    const result = await client.callTool({ name: `subsidy_${name}`, arguments: args });
    assert.notEqual(result.isError, true, `${name}: ${JSON.stringify(result)}`);
    return result.structuredContent;
  };
  const catalog = await call('status', {});
  assert.ok(catalog.available_tools.includes('precheck_subsidy_expense'));
  assert.ok(Array.isArray((await call('search_sources', { query: '보조금', limit: 3 })).result));

  // Rules that differ by ministry: search, open one article, compare; an unknown ministry is said, not passed over.
  const agencyHits = await call('search_agency_rules', { query: '이월', limit: 3 });
  const [hit] = Object.values(agencyHits).find((value) => Array.isArray(value) && value[0]?.article_id);
  const article = await call('get_agency_rule', { article_id: hit.article_id });
  const compared = await call('compare_agency_rules', { topic: '정산', limit: 3, detail: 'summary' });
  const unknown = await call('search_agency_rules', { query: '이월', agency: '없는부처' });
  for (const answer of [agencyHits, article, compared, unknown]) assert.equal(answer.decision_use_allowed, false);
  assert.ok(unknown.unmatched.known.length > 5);

  // Execution stage: the guide lists items; reporting none leaves every item unknown, never ready.
  const guide = await call('get_workflow_guide', { workflow_id: 'recipient.execution' });
  assert.equal(guide.decision_use_allowed, false);
  assert.ok(guide.items.length > 0);
  const readiness = await call('check_workflow_readiness', { workflow_id: 'recipient.execution', evidence: [] });
  assert.equal(readiness.status, 'follow_up_needed');
  assert.equal(readiness.submission_ready, false);
  assert.equal(readiness.counts.unknown, guide.items.length);
  // Since 55d0095 (Core 0.11.4) readiness, reconciliation, settlement, verification report and history summary carry result_state.
  assert.equal(readiness.result_state.state, 'needs_information');

  // Before a payment: an empty precheck asks for information instead of reading as ok.
  const precheck = await call('precheck_subsidy_expense', { request: { schema_version: 'subsidy-expense-precheck-input.v1', as_of_date: '2026-11-20' } });
  assert.equal(precheck.decision_use_allowed, false);
  assert.equal(precheck.result_state.state, 'needs_information');

  // Monthly reconciliation and settlement with no expenses: population_empty, never a clean result.
  const reconcile = await call('reconcile_workflow_finances', { request: { workflow_id: 'recipient.execution', current: current([]) } });
  assert.equal(reconcile.report_status, 'population_empty');
  assert.equal(reconcile.result_state.state, 'needs_information');
  assert.equal(reconcile.submission_ready, false);
  const settlement = await call('review_settlement_finances', { request: {
    schema_version: 'subsidy-settlement-review-input.v1', workflow_id: 'recipient.settlement', award_terms: awardTerms,
    budget_categories: [{ budget_id: 'B1', category_code: 'materials' }], current: current([]),
  } });
  assert.equal(settlement.report_status, 'population_empty');
  assert.equal(settlement.result_state.state, 'needs_information');
  // Expenses present but supporting_amounts empty: still population_empty, not a clean result.
  const partialLists = await call('reconcile_workflow_finances', { request: { workflow_id: 'recipient.execution', current: current([
    { expense_id: 'E1', budget_id: 'B1', amount_krw: 5, occurred_on: '2026-03-02', evidence_ids: [] }]) } });
  assert.equal(partialLists.report_status, 'population_empty', JSON.stringify(partialLists).slice(0, 400));
  assert.equal(settlement.decision_use_allowed, false);

  const report = await call('build_verification_report', { workflow_id: 'recipient.settlement', ...period, as_of: '2026-12-31',
    evidence: [{ item_id: 'award_terms', state: 'provided', observed_on: '2026-03-02' }] });
  assert.equal(report.decision_use_allowed, false);
  assert.equal(report.result_state.state, 'needs_information');

  // Edition history: summary page, and a filter with no bundled match says so without claiming absence.
  const summary = await call('query_edition_history', { response_mode: 'summary', limit: 5 });
  assert.equal(summary.response_mode, 'summary');
  assert.equal(summary.selected_governing_edition, null);
  // A first page with more records after it is not ok: a next_page request says how to read the rest.
  assert.equal(summary.pagination.next_offset, 5);
  assert.ok(summary.total_record_count > summary.record_count);
  assert.equal(summary.result_state.state, 'needs_information');
  assert.ok(summary.result_state.information_requests.some((item) => item.request_id === 'next_page'), JSON.stringify(summary.result_state));
  const none = await call('query_edition_history', { kind: 'annual_program_guideline', family_id: 'no-such-family' });
  assert.equal(none.status, 'no_records_in_bundled_scope');

  // Invalid input and a resident-number-shaped counterparty come back with value-free codes and paths, never the value.
  const invalid = await client.callTool({ name: 'subsidy_review_settlement_finances', arguments: { request: { schema_version: 'x' } } });
  assert.equal(invalid.isError, true);
  assert.equal(invalid.structuredContent.error_code, 'SUBSIDY_DOMAIN_TOOL_ERROR');
  assert.equal(invalid.structuredContent.domain_error_code, 'settlement_review_invalid');
  const pii = await client.callTool({ name: 'subsidy_precheck_subsidy_expense', arguments: { request: {
    schema_version: 'subsidy-expense-precheck-input.v1', as_of_date: '2026-11-20',
    case: { case_ref: 'EXP-1', category_id: 'materials', amount_krw: 1000, occurred_on: '2026-11-18', counterparty_ref: '900101-1234567' },
  } } });
  assert.equal(pii.isError, true);
  assert.equal(pii.structuredContent.domain_error_code, 'OPAQUE_INPUT_BOUNDARY_VIOLATION');
  assert.deepEqual(pii.structuredContent.domain_error_locations, [{ path: '/case/counterparty_ref', reason: 'INVALID_OPAQUE_ID' }]);
  assert.ok(!JSON.stringify(pii).includes('900101'));
  checkGuidance(assert, pii, 'pii');
  // A caller-chosen lowercase key under case comes back from the domain as /case/hong_gildong; the bridge replaces it (PR #49 review).
  const keyed0 = await client.callTool({ name: 'subsidy_precheck_subsidy_expense', arguments: { request: {
    schema_version: 'subsidy-expense-precheck-input.v1', as_of_date: '2026-11-20',
    case: { case_ref: 'EXP-1', category_id: 'materials', amount_krw: 1000, occurred_on: '2026-11-18', counterparty_ref: 'V-017', hong_gildong: '010-1234-5678' },
  } } });
  assert.equal(keyed0.isError, true);
  assert.ok(keyed0.structuredContent.domain_error_locations?.every((location) => !location.path.includes('hong')), JSON.stringify(keyed0.structuredContent));
  assert.ok(!JSON.stringify(keyed0).includes('hong_gildong') && !JSON.stringify(keyed0).includes('1234-5678'));
  // Since subsidy 43cf0a8 (Core 0.11.5) case.counterparty_ref is a strict ID field: a romanised name, a name plus digits
  // and a company name that reads as romanised Korean syllables (SAMSUNG-01, HANA-BANK) are NAME_SHAPED_ID; a short prefix
  // and a number passes. Company names are not recognised as such, so HYUNDAI-01 passes too (documented limit).
  for (const named of ['HONG-GILDONG', 'GILDONG7', 'SAMSUNG-01', 'HANA-BANK']) {
    const refused = await client.callTool({ name: 'subsidy_precheck_subsidy_expense', arguments: { request: {
      schema_version: 'subsidy-expense-precheck-input.v1', as_of_date: '2026-11-20',
      case: { case_ref: 'EXP-1', category_id: 'materials', amount_krw: 1000, occurred_on: '2026-11-18', counterparty_ref: named },
    } } });
    assert.equal(refused.isError, true, named);
    assert.deepEqual(refused.structuredContent.domain_error_locations, [{ path: '/case/counterparty_ref', reason: 'NAME_SHAPED_ID' }]);
    assert.ok(!JSON.stringify(refused).includes(named), 'the refused ID is not echoed');
  }
  for (const passing of ['V-017', 'CP-0001', 'HYUNDAI-01']) {
    const vendor = await client.callTool({ name: 'subsidy_precheck_subsidy_expense', arguments: { request: {
      schema_version: 'subsidy-expense-precheck-input.v1', as_of_date: '2026-11-20',
      case: { case_ref: 'EXP-1', category_id: 'materials', amount_krw: 1000, occurred_on: '2026-11-18', counterparty_ref: passing },
    } } });
    assert.notEqual(vendor.isError, true, `${passing} ${JSON.stringify(vendor).slice(0, 300)}`);
  }
  // A personal value used as a key: Core reports "/#key2 KEY_NOT_IDENTIFIER" and the key itself never comes back.
  const keyed = await client.callTool({ name: 'subsidy_precheck_subsidy_expense', arguments: { request: {
    schema_version: 'subsidy-expense-precheck-input.v1', as_of_date: '2026-11-20', '홍길동 900101-1234567': { case_ref: 'EXP-1' },
  } } });
  assert.equal(keyed.isError, true);
  assert.equal(keyed.structuredContent.domain_error_code, 'OPAQUE_INPUT_BOUNDARY_VIOLATION');
  assert.ok(!JSON.stringify(keyed).includes('홍길동') && !JSON.stringify(keyed).includes('900101'));
  // A phone-number-shaped value in an ordinary field: the location and reason come back, the value does not.
  const phone = await client.callTool({ name: 'subsidy_precheck_subsidy_expense', arguments: { request: {
    schema_version: 'subsidy-expense-precheck-input.v1', as_of_date: '2026-11-20', execution_facts: { stage: '010-1234-5678' },
  } } });
  assert.equal(phone.isError, true);
  assert.deepEqual(phone.structuredContent.domain_error_locations, [{ path: '/execution_facts/stage', reason: 'PHONE_NUMBER_PATTERN' }]);
  assert.ok(!JSON.stringify(phone).includes('1234-5678'));
  const finance = await client.callTool({ name: 'subsidy_reconcile_workflow_finances', arguments: { request: { workflow_id: 'recipient.execution' } } });
  assert.equal(finance.structuredContent.domain_error_code, 'workflow_finance_invalid');
});
