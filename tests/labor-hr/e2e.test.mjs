import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../../dist/server.js';
import { LaborHrDomainClient, laborHrConfigFromEnv } from '../../dist/domains/labor-hr/bridge.js';
import { memoryDomainClient } from '../tax/fixtures/memory-domain-client.mjs';

// These tests cover every tool, draft tools included, so they run with the full list (the default lists guide tools only).
process.env.AGENTLINK_TOOLSET = 'all';

const PY = process.env.AGENTLINK_LABOR_HR_E2E_PYTHON;
// Optional since labor-hr 70b80f1 (registry and vendor data ship in the package): leave unset for an installed
// agentlink-domain-labor-hr, or point it at services/labor-hr-mcp/src (optionally followed by Core's
// packages/agentlink-processing/src) to run from a source checkout.
const SRC = process.env.AGENTLINK_LABOR_HR_E2E_PYTHONPATH || undefined;
// Optional Pythons that run the same labor-hr code without Core, or with a Core version older than 0.11.10 (e.g. 0.11.6).
const NO_CORE_PY = process.env.AGENTLINK_LABOR_HR_E2E_NO_CORE_PYTHON;
const MISMATCH_CORE_PY = process.env.AGENTLINK_LABOR_HR_E2E_CORE_MISMATCH_PYTHON;
const srcInvalid = SRC !== undefined && !SRC.split(delimiter).some((entry) => existsSync(join(entry, 'agentlink_labor_hr')));
const skip = !PY || !existsSync(PY) || srcInvalid
  ? 'Set AGENTLINK_LABOR_HR_E2E_PYTHON to a Python with agentlink-domain-labor-hr (f9e1aa4 or later) and agentlink-processing 0.11.10 (Core f3c6ddf) installed; AGENTLINK_LABOR_HR_E2E_PYTHONPATH is optional and must contain agentlink_labor_hr when set.' : false;
const skipFor = (python, name) => !python || !existsSync(python) || srcInvalid ? `Set ${name} to run this check.` : false;

// Synthetic pseudonymous input only.
const SEVERANCE_REQUEST = {
  payee_ref: 'py-00000000000000aa', start_date: '2023-01-01', last_working_day: '2025-12-31', weekly_hours_15_or_more: 'yes',
  last_3_months_wages: [{ month: '2025-10', wages_krw: '3000000' }, { month: '2025-11', wages_krw: '3000000' }, { month: '2025-12', wages_krw: '3000000' }],
  annual_bonus_krw: '0', annual_leave_allowance_krw: '0', attendance_80_percent_each_year: 'yes',
};

// Synthetic payroll-payment-facts.v2 with one pseudonymous payee (no names or resident numbers).
const PAYMENT_FACTS = {
  schema_version: 'payroll-payment-facts.v2',
  producer: { adapter_id: 'labor_hr.payroll_ledger', adapter_version: '1.0.0', owner_note: 'core_transitional_move_to_agentlink-domain-labor-hr' },
  job_id: 'job_00000000000000000000000000000001',
  source_attachments: [{ attachment_id: 'att_00000000000000000000000000000001', sha256: '0'.repeat(64) }],
  lines: [{
    line_id: 'att_00000000000000000000000000000001:r2', payee_ref: 'py-0000000000000001', payee_residency: 'resident',
    pay_category: 'employment_wage', attributable_month: '2026-12', payment_date: '2026-12-24',
    gross_pay_krw: '3500000', income_tax_withheld_krw: '85000',
    field_fact_ids: Object.fromEntries(['payee_ref', 'payee_residency', 'pay_category', 'attributable_month', 'payment_date',
      'gross_pay_krw', 'income_tax_withheld_krw', 'settlement_kind'].map((key, i) => [key, [`fct_${(i + 1).toString(16).padStart(32, '0')}`]])),
    edited_fields: [], settlement_kind: 'none', employment_end_date: null,
  }],
  excluded_lines: [], issues: [],
  pii: { resident_id_columns_read: false, payee_names_included: false, payee_ref_method: 'hmac_sha256_job_secret_16hex' },
  review_basis: 'accepted_or_edited_facts_only', calculation_status: 'not_computed',
};

async function connect(t, python) {
  const labor = new LaborHrDomainClient(laborHrConfigFromEnv({ AGENTLINK_LABOR_HR_MCP_COMMAND: python, ...(SRC ? { AGENTLINK_LABOR_HR_MCP_PYTHONPATH: SRC } : {}) }), { PATH: process.env.PATH });
  const server = await createServer({ taxDomainClient: memoryDomainClient(), laborHrDomainClient: labor });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'labor-hr-e2e', version: '0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  t.after(async () => { await client.close(); await server.close(); });
  const status = (await client.callTool({ name: 'agentlink_bridge_status', arguments: {} })).structuredContent;
  assert.equal(status.labor_hr.state, 'ready', JSON.stringify(status.labor_hr));
  return { client, status };
}

test('E2E: real agentlink-domain-labor-hr server behind labor_ tools, ledger input off', { skip }, async t => {
  const { client, status } = await connect(t, PY);
  assert.equal(status.labor_hr.verified_tool_count, 13);
  const health = await client.callTool({ name: 'labor_health', arguments: {} });
  assert.equal(health.structuredContent.legal_figures_registry, 'available', 'the labor-hr Python must have agentlink-processing 0.11.10');
  const names = (await client.listTools()).tools.map((tool) => tool.name);
  assert.equal(names.some((name) => /payroll_facts$/.test(name) && name !== 'labor_check_payroll_facts'), false);

  const workflows = await client.callTool({ name: 'labor_list_labor_hr_workflows', arguments: {} });
  assert.notEqual(workflows.isError, true);
  const severance = await client.callTool({ name: 'labor_prepare_severance_leave_workpaper', arguments: { request: SEVERANCE_REQUEST } });
  assert.notEqual(severance.isError, true, JSON.stringify(severance));
  assert.equal(severance.structuredContent.decision_use_allowed, false);
  assert.equal(severance.structuredContent.service.separation_date, '2026-01-01');
  assert.equal(severance.structuredContent.legal_figures_status, 'pending_human_check');
  // Legal figures come from the Core registry: 97,826 KRW/day x 30 days x 1,096 days / 365.
  assert.equal(severance.structuredContent.severance.candidate_krw, '8812388');
  const days = severance.structuredContent.legal_figures.find((figure) => figure.figure === 'severance_days_per_year');
  assert.equal(days?.value, '30', JSON.stringify(severance.structuredContent.legal_figures));
  assert.equal(days?.registry, 'legal-figures.v1');
  // Core 0.9.0+ adds a Markdown table of the figures used (labor-hr 70b80f1).
  assert.match(severance.structuredContent.legal_figures_table_md, /severance\\_days\\_per\\_year/);
  // Core 0.10.0+ result-state.v1 is attached to every check result (labor-hr e3cf0d5).
  assert.equal(severance.structuredContent.result_state.contract, 'result-state.v1');
  assert.equal(severance.structuredContent.result_state.decision_use_allowed, false);
  const facts = await client.callTool({ name: 'labor_check_payroll_facts', arguments: { document: PAYMENT_FACTS } });
  assert.equal(facts.structuredContent.status, 'ok', JSON.stringify(facts.structuredContent).slice(0, 500));
  assert.equal(facts.structuredContent.result_state.state, 'ok');
  assert.equal(typeof facts.structuredContent.result_state.completed_count, 'number');
  const invalid = await client.callTool({ name: 'labor_prepare_labor_audit_workpaper', arguments: { request: { unexpected: 'VALUE_MUST_NOT_ECHO' } } });
  assert.equal(invalid.structuredContent.status, 'invalid');
  assert.equal(invalid.structuredContent.error_code, 'LABOR_AUDIT_REQUEST_INVALID');

  // Optional relays added in labor-hr bf4dab5, one real call each with synthetic input.
  const contract = await client.callTool({ name: 'labor_draft_employment_contract', arguments: { request: {
    employee_ref: 'ee-1a1a1a1a1a1a1a1a', employment_type: 'regular', workplace_size: 'five_or_more', start_date: '2026-03-02',
    workplace_location: '본사 사무실(합성)', job_description: '총무 사무(합성)',
    work_schedule: ['mon', 'tue', 'wed', 'thu', 'fri'].map((day) => ({ day, scheduled_hours: '8', start_time: '09:00', end_time: '18:00', break_minutes: 60 })),
    weekly_paid_holiday: 'sun', wage_type: 'monthly', base_pay_krw: '2156880', minimum_wage_hours_basis: '209',
    allowances: [{ label: '식대', amount_krw: '200000', calculation_method: '매월 정액', minimum_wage_included: 'no' }],
    payment_day: '25', payment_method: 'bank_transfer', annual_leave_terms: 'statutory',
    social_insurance: ['national_pension', 'health', 'employment', 'industrial_accident'],
  } } });
  assert.notEqual(contract.isError, true, JSON.stringify(contract));
  assert.equal(contract.structuredContent.status, 'ok');
  assert.equal(contract.structuredContent.result_kind, 'employment_contract_draft');
  assert.equal(contract.structuredContent.decision_use_allowed, false);
  assert.match(contract.structuredContent.markdown, /2,156,880원/);
  assert.deepEqual(contract.structuredContent.legal_figures_basis, { basis_date: '2026-03-02', basis: 'start_date' });

  // labor-hr 354a1c9 (Core 0.11.4): with neither start_date nor drafting_date the server does not use today's date.
  // The legal-figure comparison stops and the draft is needs_information, never a checked contract.
  const undated = { employee_ref: 'ee-1a1a1a1a1a1a1a1a', employment_type: 'regular', workplace_size: 'five_or_more',
    workplace_location: '본사 사무실(합성)', job_description: '총무 사무(합성)', wage_type: 'monthly', base_pay_krw: '2156880',
    minimum_wage_hours_basis: '209', payment_day: '25', payment_method: 'bank_transfer', annual_leave_terms: 'statutory',
    work_schedule: ['mon', 'tue', 'wed', 'thu', 'fri'].map((day) => ({ day, scheduled_hours: '8', start_time: '09:00', end_time: '18:00', break_minutes: 60 })) };
  const noDate = await client.callTool({ name: 'labor_draft_employment_contract', arguments: { request: undated } });
  assert.notEqual(noDate.isError, true, JSON.stringify(noDate));
  assert.equal(noDate.structuredContent.status, 'needs_information');
  assert.equal(noDate.structuredContent.result_state.state, 'needs_information');
  assert.deepEqual(noDate.structuredContent.legal_figures_basis, { basis_date: null, basis: 'basis_date_missing' });
  assert.equal(noDate.structuredContent.legal_figures_status, 'not_used');
  assert.deepEqual(noDate.structuredContent.legal_figures, []);
  assert.deepEqual(noDate.structuredContent.result_state.uncounted_stop_checks, ['legal_figure_comparison']);
  assert.equal(noDate.structuredContent.result_state.stops.length, 1);
  assert.ok(noDate.structuredContent.result_state.completed_count < noDate.structuredContent.result_state.checked_count);
  // drafting_date stands in for a blank start date; the result says so.
  const drafted = await client.callTool({ name: 'labor_draft_employment_contract', arguments: { request: { ...undated, drafting_date: '2026-12-21' } } });
  assert.notEqual(drafted.isError, true, JSON.stringify(drafted));
  assert.deepEqual(drafted.structuredContent.legal_figures_basis, { basis_date: '2026-12-21', basis: 'drafting_date_start_date_blank' });
  assert.deepEqual(drafted.structuredContent.result_state.stops, []);
  assert.ok(drafted.structuredContent.legal_figures.length > 0);
  // The start date is still a blank input, so the draft stays needs_information.
  assert.ok(drafted.structuredContent.result_state.missing_inputs.includes('근로개시일'));

  // Every open document (not given, unknown, missing) is an empty input in the '증빙' section (labor-hr 3e02e41), so
  // without as_of_date and documents the result asks for both instead of reporting ok.
  const CHECKLIST_REQUEST = { kind: 'onboarding', employee_ref: 'ee-1a1a1a1a1a1a1a1a', employment_type: 'regular', event_date: '2026-03-02' };
  const ONBOARDING_DOCUMENTS = {
    signed_contract_copy: '근로계약서 서명본과 사본 교부 확인',
    si_acquisition_receipt: '4대보험 취득신고 접수증',
    withholding_deduction_form: '근로소득자 소득·세액 공제신고서',
    withholding_rate_request: '원천징수세액 비율 신청서(선택한 경우)',
    payroll_account_confirmation: '급여 입금 계좌 확인 자료',
    previous_employer_withholding_receipt: '전 근무지 근로소득 원천징수영수증(중도 입사)',
  };
  const openChecklist = await client.callTool({ name: 'labor_build_onboarding_offboarding_checklist', arguments: { request: CHECKLIST_REQUEST } });
  assert.notEqual(openChecklist.isError, true, JSON.stringify(openChecklist));
  assert.equal(openChecklist.structuredContent.status, 'needs_information');
  assert.equal(openChecklist.structuredContent.result_state.state, 'needs_information');
  // labor-hr 24d3911 (Core 0.11.3) names the missing as_of_date input '기준일'.
  assert.deepEqual(openChecklist.structuredContent.result_state.missing_inputs, ['기준일', ...Object.values(ONBOARDING_DOCUMENTS)]);
  assert.deepEqual(openChecklist.structuredContent.open_documents, Object.keys(ONBOARDING_DOCUMENTS));
  // Since labor-hr 24d3911 (Core 0.11.3) a result that is not ok never reads as ok: report_status points to result_state,
  // completed_count counts only checks that ran to the end, and the document question offers '필요 없음' (not_applicable).
  assert.equal(openChecklist.structuredContent.report_status, 'checks_incomplete_see_result_state');
  assert.equal(openChecklist.structuredContent.result_state.completed_count, 0);
  assert.match(openChecklist.structuredContent.result_state.missing_input_questions_ko['4대보험 취득신고 접수증'], /필요 없음/);
  // as_of_date alone is not enough: the documents stay open.
  const datedChecklist = await client.callTool({ name: 'labor_build_onboarding_offboarding_checklist', arguments: { request: { ...CHECKLIST_REQUEST, as_of_date: '2026-03-03' } } });
  assert.notEqual(datedChecklist.isError, true, JSON.stringify(datedChecklist));
  assert.equal(datedChecklist.structuredContent.status, 'needs_information');
  assert.deepEqual(datedChecklist.structuredContent.result_state.missing_inputs, Object.values(ONBOARDING_DOCUMENTS));
  // With as_of_date and every document received, the checklist is ok.
  const received = Object.fromEntries(Object.keys(ONBOARDING_DOCUMENTS).map((id) => [id, 'received']));
  const checklist = await client.callTool({ name: 'labor_build_onboarding_offboarding_checklist', arguments: { request: { ...CHECKLIST_REQUEST, as_of_date: '2026-03-03', documents: received } } });
  assert.notEqual(checklist.isError, true, JSON.stringify(checklist));
  assert.equal(checklist.structuredContent.status, 'ok', JSON.stringify(checklist.structuredContent.result_state));
  assert.equal(checklist.structuredContent.result_state.state, 'ok');
  assert.equal(checklist.structuredContent.result_state.completed_count, checklist.structuredContent.result_state.checked_count);
  assert.deepEqual(checklist.structuredContent.result_state.missing_inputs, []);
  assert.deepEqual(checklist.structuredContent.open_documents, []);
  assert.equal(checklist.structuredContent.decision_use_allowed, false);
  assert.ok(checklist.structuredContent.steps.length > 0);

  const statements = await client.callTool({ name: 'labor_draft_pay_statements', arguments: { payment_facts: PAYMENT_FACTS, statements: [{
    payee_ref: 'py-0000000000000001', attributable_month: '2026-12',
    components: [{ component_kind: 'base', amount_krw: '3000000' }, { component_kind: 'fixed_allowance', label: '식대', amount_krw: '200000' },
      { component_kind: 'overtime', amount_krw: '300000', hours: '10', calculation_method: '통상시급 20,000원 × 10시간 × 1.5' }],
    deductions: [{ deduction_kind: 'income_tax', amount_krw: '85000' }, { deduction_kind: 'local_income_tax', amount_krw: '8500' }],
  }] } });
  assert.notEqual(statements.isError, true, JSON.stringify(statements));
  assert.equal(statements.structuredContent.status, 'ok', JSON.stringify(statements.structuredContent).slice(0, 500));
  assert.equal(statements.structuredContent.result_kind, 'pay_statement_draft');
  assert.equal(statements.structuredContent.deductions_computed, false);
  assert.equal(statements.structuredContent.statements[0].gross_pay_krw, '3500000');
  assert.equal(statements.structuredContent.statements[0].net_pay_candidate_krw, '3406500');
  // A free-text calculation_method line with a dotted date, a quantity and an amount without commas reads as an
  // identifier and is invalid without the value; the same line with a hyphen date or a comma amount passes.
  const payWithMethod = (method) => client.callTool({ name: 'labor_draft_pay_statements', arguments: { payment_facts: PAYMENT_FACTS, statements: [{
    payee_ref: 'py-0000000000000001', attributable_month: '2026-12',
    components: [{ component_kind: 'base', amount_krw: '3000000' }, { component_kind: 'fixed_allowance', label: '식대', amount_krw: '200000' },
      { component_kind: 'overtime', amount_krw: '300000', hours: '10', calculation_method: method }],
    deductions: [{ deduction_kind: 'income_tax', amount_krw: '85000' }, { deduction_kind: 'local_income_tax', amount_krw: '8500' }],
  }] } });
  const dotted = await payWithMethod('2026.12.22 12 1200000');
  assert.equal(dotted.structuredContent.status, 'invalid', JSON.stringify(dotted.structuredContent).slice(0, 500));
  assert.match(JSON.stringify(dotted.structuredContent), /IDENTIFIER_IN_FREE_TEXT/);
  assert.ok(!JSON.stringify(dotted).includes('1200000'));
  for (const method of ['2026-12-22 12 1200000', '2026.12.22 12 1,200,000']) {
    const passed = await payWithMethod(method);
    assert.equal(passed.structuredContent.status, 'ok', `${method}: ${JSON.stringify(passed.structuredContent).slice(0, 300)}`);
  }
  // labor-hr ceaf370 (Core 0.11.6): exactly 13 joined digits in a reference are refused even when the date is not real.
  const thirteen = await client.callTool({ name: 'labor_build_onboarding_offboarding_checklist', arguments: { request: { ...CHECKLIST_REQUEST, employee_ref: 'ee-a9013321234567bc' } } });
  assert.equal(thirteen.structuredContent.status, 'invalid');
  assert.ok(!JSON.stringify(thirteen).includes('9013321234567'));
  const badPay = await client.callTool({ name: 'labor_draft_pay_statements', arguments: {
    payment_facts: { ...PAYMENT_FACTS, lines: [{ ...PAYMENT_FACTS.lines[0], gross_pay_krw: 'PAY_SENTINEL_9876543' }] } } });
  assert.equal(badPay.structuredContent.status, 'invalid');
  assert.ok(!JSON.stringify(badPay).includes('PAY_SENTINEL_9876543'), 'domain errors carry paths, not pay values');
  assert.ok(!JSON.stringify(invalid).includes('VALUE_MUST_NOT_ECHO'), 'errors carry paths, not values');

  // labor-hr 6420525: a field name made up by the caller is hidden in the places the result names; the known names stay.
  const madeUp = await client.callTool({ name: 'labor_build_onboarding_offboarding_checklist', arguments: { request: { ...CHECKLIST_REQUEST, event_date: 'x', hong_gildong_memo: 'x' } } });
  assert.equal(madeUp.structuredContent.status, 'invalid');
  assert.ok(!JSON.stringify(madeUp).includes('hong_gildong'));
  assert.match(JSON.stringify(madeUp.structuredContent), /#key/);
  assert.match(JSON.stringify(madeUp.structuredContent), /event_date/);

  // labor-hr 98b842e: a person reference whose hex body holds resident-number or phone-number digits is invalid,
  // even though it matches the py-/ee- + 16 hex format. Synthetic values: 111111-1111111 (a valid-looking date),
  // the 010-1234-5678 placeholder mobile number and the 02-1234-5678 placeholder Seoul number.
  for (const body of ['1111111111111111', 'a01012345678bcde', 'ab0212345678cdef']) {
    const refused = await client.callTool({ name: 'labor_build_onboarding_offboarding_checklist', arguments: { request: { ...CHECKLIST_REQUEST, employee_ref: `ee-${body}` } } });
    assert.equal(refused.structuredContent.status, 'invalid', body);
    assert.match(refused.structuredContent.error_code, /_REQUEST_INVALID$/);
    assert.ok(!JSON.stringify(refused).includes(body), 'the refused reference is not echoed');
    const refusedFacts = await client.callTool({ name: 'labor_check_payroll_facts', arguments: { document: {
      ...PAYMENT_FACTS, lines: [{ ...PAYMENT_FACTS.lines[0], payee_ref: `py-${body}` }] } } });
    assert.equal(refusedFacts.structuredContent.status, 'invalid', body);
    assert.equal(refusedFacts.structuredContent.error_code, 'PAYROLL_FACTS_INVALID');
    assert.ok(!JSON.stringify(refusedFacts).includes(body), 'the refused payee_ref is not echoed');
  }
});

const CORE_STOPS = [
  { name: 'without Core', python: NO_CORE_PY, env: 'AGENTLINK_LABOR_HR_E2E_NO_CORE_PYTHON', registry: 'unavailable_core_package_missing', reason: 'core_package_missing', coreCode: 'CORE_PACKAGE_UNAVAILABLE' },
  { name: 'with a Core older than 0.11.10', python: MISMATCH_CORE_PY, env: 'AGENTLINK_LABOR_HR_E2E_CORE_MISMATCH_PYTHON', registry: 'unavailable_core_version_mismatch', reason: 'core_version_mismatch', coreCode: 'CORE_VERSION_MISMATCH' },
];

for (const stop of CORE_STOPS) {
  test(`E2E: ${stop.name} check tools stop and basic tools still work`, { skip: skipFor(stop.python, stop.env) }, async t => {
    const { client, status } = await connect(t, stop.python);
    assert.equal(status.labor_hr.verified_tool_count, 13);
    // Basic tools keep working.
    const health = await client.callTool({ name: 'labor_health', arguments: {} });
    assert.equal(health.structuredContent.status, 'ok');
    assert.equal(health.structuredContent.legal_figures_registry, stop.registry);
    const workflows = await client.callTool({ name: 'labor_list_labor_hr_workflows', arguments: {} });
    assert.notEqual(workflows.isError, true);
    assert.ok(workflows.structuredContent.workflows.length > 0);
    const workflowContract = await client.callTool({ name: 'labor_get_workflow_contract', arguments: { workflow_id: 'payroll-facts' } });
    assert.notEqual(workflowContract.isError, true, JSON.stringify(workflowContract));
    assert.notEqual(workflowContract.structuredContent.status, 'stopped');
    const sources = await client.callTool({ name: 'labor_list_external_labor_sources', arguments: {} });
    assert.notEqual(sources.isError, true, JSON.stringify(sources));
    // Legal-figure tools stop on the registry.
    const severance = await client.callTool({ name: 'labor_prepare_severance_leave_workpaper', arguments: { request: SEVERANCE_REQUEST } });
    assert.notEqual(severance.isError, true, JSON.stringify(severance));
    assert.equal(severance.structuredContent.status, 'stopped');
    assert.equal(severance.structuredContent.error_code, 'LEGAL_FIGURE_REGISTRY_UNAVAILABLE');
    assert.equal(severance.structuredContent.legal_figure_stop.stop_reason, stop.reason);
    assert.equal(severance.structuredContent.legal_figure_stop.decision_use_allowed, false);
    assert.equal(severance.structuredContent.severance, undefined, 'no value substitutes for an unusable registry');
    // Other check tools stop on Core itself (result-state and workpaper helpers need Core 0.11.10).
    for (const [name, args] of [
      ['labor_check_payroll_facts', { document: PAYMENT_FACTS }],
      ['labor_draft_pay_statements', { payment_facts: PAYMENT_FACTS }],
    ]) {
      const result = await client.callTool({ name, arguments: args });
      assert.notEqual(result.isError, true, JSON.stringify(result));
      assert.equal(result.structuredContent.status, 'stopped', name);
      assert.equal(result.structuredContent.error_code, stop.coreCode, name);
      assert.equal(result.structuredContent.core_stop.stop_reason, stop.reason, name);
      assert.equal(result.structuredContent.statements, undefined, `${name} returns no values`);
    }
    // labor-hr 354a1c9: the employment contract stops on the registry when it has a date to look figures up for,
    // and on Core itself when it has none. A bridge must accept both codes.
    const contractStops = [];
    for (const dates of [{ start_date: '2026-03-02' }, {}]) {
      const result = await client.callTool({ name: 'labor_draft_employment_contract', arguments: { request: {
        employee_ref: 'ee-1a1a1a1a1a1a1a1a', employment_type: 'regular', workplace_size: 'five_or_more', ...dates } } });
      assert.notEqual(result.isError, true, JSON.stringify(result));
      assert.equal(result.structuredContent.status, 'stopped');
      contractStops.push(result.structuredContent.error_code);
    }
    assert.deepEqual(contractStops, ['LEGAL_FIGURE_REGISTRY_UNAVAILABLE', stop.coreCode]);
  });
}
