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
import { checkGuidance } from '../fixtures/location-cases.mjs';

// These tests cover every tool, draft tools included, so they run with the full list (the default lists guide tools only).
process.env.AGENTLINK_TOOLSET = 'all';

// Python environment with agentlink-domain-rnd (6277ea8 or later) and Core agentlink-processing 0.11.12 installed.
const PY = process.env.AGENTLINK_RND_E2E_PYTHON;
const skip = !PY || !existsSync(PY) ? 'Set AGENTLINK_RND_E2E_PYTHON to a Python with agentlink-domain-rnd[mcp] installed.' : false;

test('R7: real agentlink-domain-rnd child passes discovery and the four calculators answer', { skip }, async (t) => {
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
  assert.equal(status.rnd.verified_tool_count, 17);

  const call = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    assert.notEqual(result.isError, true, JSON.stringify(result));
    return result.structuredContent;
  };
  const catalog = await call('rnd_status', {});
  assert.ok(catalog.available_tools.includes('precheck_equipment_purchase'));
  assert.ok(Array.isArray((await call('rnd_search_sources', { query: '연구개발', limit: 3 })).result));

  // Rules that differ by ministry: search, open one article, compare; an unknown ministry is said, not passed over.
  const agencyHits = await call('rnd_search_agency_rules', { query: '협약 변경', limit: 3 });
  const [hit] = Object.values(agencyHits).find((value) => Array.isArray(value) && value[0]?.article_id);
  const article = await call('rnd_get_agency_rule', { article_id: hit.article_id });
  const compared = await call('rnd_compare_agency_rules', { topic: '간접비', limit: 3, detail: 'summary' });
  const unknown = await call('rnd_search_agency_rules', { query: '협약 변경', agency: '없는부처' });
  for (const answer of [agencyHits, article, compared, unknown]) assert.equal(answer.decision_use_allowed, false);
  assert.ok(unknown.unmatched.known.length > 5);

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
  assert.equal(invalid.structuredContent.domain_error_code, 'rnd_settlement_review_invalid');

  // domain-rnd 6106e77 (Core 0.11.6): settlement review and equipment precheck now pass the same personal-data boundary as
  // the expense and payroll tools. Unknown keys are refused first with the fixed code (the key never comes back), then
  // identifier-shaped values come back as OPAQUE_INPUT_BOUNDARY_VIOLATION with the known field path only.
  const settlementRequest = (projectId, extra = {}) => ({
    schema_version: 'rnd-settlement-review-input.v1', workflow_id: 'rnd.recipient.settlement',
    award_terms: { terms_id: 'AGR-Y1', project_period_start: '2026-01-01', project_period_end: '2026-12-31',
      grant_amount_krw: 1000, self_funding_amount_krw: 0,
      categories: [{ category_code: 'PERSONNEL', awarded_amount_krw: 600 }, { category_code: 'INDIRECT', awarded_amount_krw: 400 }] },
    budget_categories: [{ budget_id: 'B1', category_code: 'PERSONNEL' }, { budget_id: 'B2', category_code: 'INDIRECT' }],
    current: { scope: { project_id: projectId, dataset_id: 'Y1', period_start: '2026-01-01', period_end: '2026-12-31', ...extra },
      as_of: '2026-12-31', population_state: 'complete_reported',
      budgets: [{ budget_id: 'B1', amount_krw: 600, basis_id: 'A1' }, { budget_id: 'B2', amount_krw: 400, basis_id: 'A1' }],
      expenses: [], supporting_amounts: [] },
  });
  for (const documentNumber of ['EXP-2026-0001', 'DOC-20260315-0007', 'INV-20260315-0001']) {
    const passed = await client.callTool({ name: 'rnd_review_settlement_finances', arguments: { request: settlementRequest(documentNumber) } });
    assert.notEqual(passed.isError, true, `${documentNumber}: ${JSON.stringify(passed.structuredContent)}`);
    assert.equal(passed.structuredContent.report_status, 'no_expenses_in_supplied_data');
  }
  for (const documentNumber of ['2026-0001', 'DOC-2026-03-15-0007', '9001011234567']) {
    const refused = await client.callTool({ name: 'rnd_review_settlement_finances', arguments: { request: settlementRequest(documentNumber) } });
    assert.equal(refused.isError, true, documentNumber);
    assert.equal(refused.structuredContent.domain_error_code, 'OPAQUE_INPUT_BOUNDARY_VIOLATION', documentNumber);
    assert.deepEqual(refused.structuredContent.domain_error_locations, [{ path: '/current/scope/project_id', reason: 'INVALID_OPAQUE_ID' }], documentNumber);
    assert.ok(!JSON.stringify(refused).includes(documentNumber), documentNumber);
  }
  const callerKey = await client.callTool({ name: 'rnd_review_settlement_finances', arguments: { request: settlementRequest('EXP-2026-0001', { vendor_name: 'x' }) } });
  assert.equal(callerKey.structuredContent.domain_error_code, 'rnd_settlement_review_invalid');
  assert.equal('domain_error_locations' in callerKey.structuredContent, false);
  assert.ok(!JSON.stringify(callerKey).includes('vendor_name'));
  const phoneFact = await client.callTool({ name: 'rnd_precheck_equipment_purchase', arguments: { request: {
    schema_version: 'rnd-equipment-precheck-input.v1', as_of_date: '2026-10-22',
    prior_approval_facts: { action: 'purchase', original_plan_included: { status: 'unverified', value: '010 1234 5678' } },
  } } });
  assert.equal(phoneFact.isError, true);
  assert.equal(phoneFact.structuredContent.domain_error_code, 'OPAQUE_INPUT_BOUNDARY_VIOLATION');
  assert.ok(!JSON.stringify(phoneFact).includes('1234'));
  const equipmentKey = await client.callTool({ name: 'rnd_precheck_equipment_purchase', arguments: { request: {
    schema_version: 'rnd-equipment-precheck-input.v1', as_of_date: '2026-10-22', prior_approval_facts: { 'HONG-GILDONG': '010 1234 5678' },
  } } });
  assert.equal(equipmentKey.structuredContent.domain_error_code, 'rnd_equipment_precheck_invalid');
  assert.ok(!JSON.stringify(equipmentKey).includes('HONG'));

  // Day-to-day work: one research-material payment with no agreement facts yet. Blank facts ask for information, never ok.
  const expense = await call('rnd_precheck_rnd_expense', { request: {
    schema_version: 'rnd-expense-precheck-input.v1', as_of_date: '2026-11-20',
    case: { case_ref: 'EXP-0001', category_id: 'research_material', amount_krw: 800000, occurred_on: '2026-11-18', counterparty_ref: 'V-0007' },
  } });
  assert.equal(expense.final_decision, 'not_issued');
  assert.equal(expense.decision_use_allowed, false);
  assert.equal(expense.result_state.state, 'needs_information');
  assert.notEqual(expense.precheck_outcome, 'no_review_point_found_in_supplied_facts');

  // Monthly payroll with synthetic opaque researcher IDs (same shape as the domain's own test input).
  const payrollRequest = {
    schema_version: 'rnd-researcher-payroll-input.v1', as_of_date: '2026-11-25', payroll_month: '2026-11', project_ref: 'PRJ-A',
    institution_kind: 'for_profit',
    personnel_budget: { cash_budget_krw: 120000000, cash_spent_before_month_krw: 100000000, in_kind_budget_krw: 60000000,
      in_kind_spent_before_month_krw: 50000000, planned_cash_total_krw: 120000000 },
    researchers: [
      { researcher_ref: 'R-001', role: 'pi', employment: 'existing', monthly_base_pay_krw: 6000000,
        assignments: [{ project_ref: 'PRJ-A', rate_percent: 40, role_in_project: 'pi' },
          { project_ref: 'PRJ-B', rate_percent: 30, role_in_project: 'pi', ends_on: '2027-06-30' }],
        planned_cash_krw: 0, planned_in_kind_krw: 2400000, paid_cash_krw: 0, paid_in_kind_krw: 2400000 },
      { researcher_ref: 'R-002', role: 'participant', employment: 'new_hire', monthly_base_pay_krw: 4000000,
        assignments: [{ project_ref: 'PRJ-A', rate_percent: '33.33', role_in_project: 'participant' }],
        planned_cash_krw: 1400000, planned_in_kind_krw: 0, paid_cash_krw: 1200000, paid_in_kind_krw: 0 },
    ],
  };
  const payroll = await call('rnd_review_researcher_payroll', { request: payrollRequest });
  assert.equal(payroll.final_decision, 'not_issued');
  assert.equal(payroll.decision_use_allowed, false);
  assert.deepEqual(payroll.researcher_rows.map((row) => row.researcher_ref).sort(), ['R-001', 'R-002']);
  assert.ok(payroll.worksheet_markdown.includes('R-001'));
  assert.notEqual(payroll.result_state.state, 'ok');
  // Zero researchers is an empty result that asks for input, not "no issue".
  const empty = await call('rnd_review_researcher_payroll', { request: { ...payrollRequest, researchers: [] } });
  assert.equal(empty.result_state.state, 'needs_information');
  assert.equal(empty.result_state.checked_count, 0);
  assert.notEqual(empty.payroll_outcome, 'no_review_point_found_in_supplied_facts');

  // Since domain-rnd f4e3542 (Core 0.11.4) researcher_ref is a strict ID field: a romanised name is NAME_SHAPED_ID.
  // The bridge passes the field location, never the value.
  const romanised = await client.callTool({ name: 'rnd_review_researcher_payroll', arguments: { request: { ...payrollRequest,
    researchers: [{ ...payrollRequest.researchers[0], researcher_ref: 'HONG-GILDONG' }] } } });
  assert.equal(romanised.isError, true);
  assert.equal(romanised.structuredContent.domain_error_code, 'OPAQUE_INPUT_BOUNDARY_VIOLATION');
  assert.deepEqual(romanised.structuredContent.domain_error_locations, [{ path: '/researchers/0/researcher_ref', reason: 'NAME_SHAPED_ID' }]);
  assert.ok(!JSON.stringify(romanised).includes('HONG'));
  checkGuidance(assert, romanised, 'romanised');
  // domain-rnd 3b8ea06 (Core 0.11.5) also refuses a romanised name plus digits, and accepts a word prefix plus a number.
  for (const ref of ['GILDONG7', 'hongkd01']) {
    const refused = await client.callTool({ name: 'rnd_review_researcher_payroll', arguments: { request: { ...payrollRequest,
      researchers: [{ ...payrollRequest.researchers[0], researcher_ref: ref }] } } });
    assert.equal(refused.isError, true, ref);
    assert.deepEqual(refused.structuredContent.domain_error_locations, [{ path: '/researchers/0/researcher_ref', reason: 'NAME_SHAPED_ID' }]);
    assert.ok(!JSON.stringify(refused).includes(ref), 'the refused ID is not echoed');
  }
  const wordPrefix = await call('rnd_review_researcher_payroll', { request: { ...payrollRequest,
    researchers: [{ ...payrollRequest.researchers[0], researcher_ref: 'researcher-001' }, payrollRequest.researchers[1]] } });
  assert.deepEqual(wordPrefix.researcher_rows.map((row) => row.researcher_ref).sort(), ['R-002', 'researcher-001']);
  for (const name of ['rnd_precheck_rnd_expense', 'rnd_review_researcher_payroll']) {
    const tool = (await client.listTools()).tools.find((entry) => entry.name === name);
    assert.match(tool.inputSchema.properties.request.description, /이름 대신 R-001/);
  }

  // Workflow guide (f4e3542): a practitioner-answer.v1 answer that is never ok; next tools are domain names called with rnd_.
  const guideList = await call('rnd_get_workflow_guide', {});
  assert.equal(guideList.schema_version, 'practitioner-answer.v1');
  assert.equal(guideList.answer_status, 'needs_need_selection');
  const guide = await call('rnd_get_workflow_guide', { workflow_id: 'rnd.practice.expense_precheck', as_of_date: '2026-12-21' });
  assert.equal(guide.schema_version, 'practitioner-answer.v1');
  assert.equal(guide.answer_status, 'needs_facts');
  assert.notEqual(guide.result_state.state, 'ok');
  assert.equal(guide.result_state.may_read_as_ok, false);
  const guideTools = guide.next_actions.map((action) => action.tool?.name).filter(Boolean);
  assert.ok(guideTools.length > 0);
  const listed = (await client.listTools()).tools.map((tool) => tool.name);
  assert.ok(guideTools.every((name) => listed.includes(`rnd_${name}`)), JSON.stringify(guideTools));
  const badGuide = await client.callTool({ name: 'rnd_get_workflow_guide', arguments: { workflow_id: 'no.such.flow' } });
  assert.equal(badGuide.isError, true);
  assert.equal(badGuide.structuredContent.domain_error_code, 'rnd_workflow_guide_invalid');

  // Privacy: a resident-number-shaped researcher ID or a name field is rejected by the domain's Core opaque-input boundary,
  // and nothing of the value comes back through the bridge.
  const pii = '900101-1234567';
  for (const researcher of [{ ...payrollRequest.researchers[0], researcher_ref: pii }, { ...payrollRequest.researchers[0], name: '홍길동' }]) {
    const rejected = await client.callTool({ name: 'rnd_review_researcher_payroll', arguments: { request: { ...payrollRequest, researchers: [researcher] } } });
    assert.equal(rejected.isError, true);
    assert.equal(rejected.structuredContent.error_code, 'RND_DOMAIN_TOOL_ERROR');
    assert.equal(rejected.structuredContent.domain_error_code, 'OPAQUE_INPUT_BOUNDARY_VIOLATION');
    const echoed = JSON.stringify(rejected);
    assert.ok(!echoed.includes(pii) && !echoed.includes('900101') && !echoed.includes('홍길동'), echoed);
  }
});
