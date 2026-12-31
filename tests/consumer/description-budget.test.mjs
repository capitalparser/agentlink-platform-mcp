// Keeps the tool list short: an AI client reads every description before its first call.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { replayEnv, startUpper } from './fixtures/upper.mjs';
import { DOMAINS, domainContracts } from './fixtures/contracts.mjs';

const MAX_TOOL_CHARS = 300; // one tool description, Unicode characters
// Raised from 19,000 and 151,000 when the seventh to ninth domains came in (99 tools to 113). Clients read the default list below.
const MAX_DESCRIPTION_CHARS = 22_000; // all tools together
const MAX_LIST_BYTES = 160_000; // the whole tools/list result as JSON
// The default list (guide tools only) has to stay under 135,000 bytes when there are fourteen domains, so each
// connected domain may add a fourteenth of it on average: 125,357 bytes for the thirteen domains of today.
const PLANNED_DOMAINS = 14;
const MAX_PLANNED_DEFAULT_BYTES = 135_000;
const MAX_DEFAULT_LIST_BYTES = Math.floor(MAX_PLANNED_DEFAULT_BYTES * DOMAINS.length / PLANNED_DOMAINS);
const PRIVACY = '이름이나 주민등록번호는 넣지 마세요';
const EXAMPLE_NOTE = '예시는 지어낸 값이니 그대로 쓰지 마세요.';
// Tools that take facts about a person, a payment or a case.
const PERSON_INPUT = [
  'tax_route_question', 'tax_plan_work', 'tax_create_draft_bundle', 'tax_answer_practitioner_question',
  'tax_check_business_status', 'tax_verify_citations', 'tax_build_tax_calendar', 'tax_prepare_vat_return_worksheet',
  'tax_check_subsidy_deduction', 'tax_check_subsidy_addback', 'tax_check_investment_credit', 'tax_calculate_tax', 'tax_check_tax_requirements',
  'subsidy_precheck_subsidy_expense', 'subsidy_reconcile_workflow_finances', 'subsidy_review_settlement_finances',
  'rnd_review_settlement_finances', 'rnd_precheck_equipment_purchase', 'rnd_precheck_rnd_expense',
  'rnd_review_researcher_payroll', 'pfv_check_pf_deal_completeness', 'pfv_compute_pf_deal_metrics',
  'pfv_review_pf_structure', 'pfv_build_repayment_waterfall', 'pfv_check_pfv_requirement_inputs', 'pfv_precheck_loan_drawdown', 'pfv_build_project_monitoring_pack',
  'funds_review_fund_consolidation_inputs', 'funds_reconcile_fund_valuation', 'funds_list_impairment_indicators', 'labor_check_payroll_facts',
  'labor_prepare_social_insurance_report', 'labor_review_pay_components', 'labor_prepare_severance_leave_workpaper',
  'labor_prepare_labor_audit_workpaper', 'labor_draft_employment_contract',
  'labor_build_onboarding_offboarding_checklist', 'labor_draft_pay_statements',
  'accounting_check_audit_requirement', 'deal_check_deal_requirement', 'deal_plan_due_diligence', 'nonprofit_check_audit_duty', 'nonprofit_calculate_diagnosed_capital',
];
const COMPATIBILITY = JSON.parse(readFileSync(new URL('../fixtures/consumer-v1/compatibility.json', import.meta.url), 'utf8'));

// Lists what the checked domain packages provide, so the numbers are those a real client reads.
function provided(domain) {
  const missing = COMPATIBILITY.domains[domain].not_provided_by_this_build ?? [];
  return { omit: domainContracts(domain, McpServer).contracts
    .filter((contract) => missing.includes(contract.publicName)).map((contract) => contract.domainName) };
}

test('tool descriptions stay within the size budget with every domain connected', async (t) => {
  const upper = await startUpper(t, replayEnv(t, Object.fromEntries(DOMAINS.map((domain) => [domain, provided(domain)]))).env);
  const status = await upper.status();
  for (const domain of DOMAINS) assert.equal(status[domain].state, 'ready', domain);
  const tools = await upper.tools();
  const chars = (tool) => [...(tool.description ?? '')].length;

  const total = tools.reduce((sum, tool) => sum + chars(tool), 0);
  const largest = [...tools].sort((a, b) => chars(b) - chars(a)).slice(0, 5).map((tool) => `${tool.name} ${chars(tool)}`).join(', ');
  assert.ok(total <= MAX_DESCRIPTION_CHARS, `descriptions: ${total} characters, limit ${MAX_DESCRIPTION_CHARS}; largest: ${largest}`);
  const bytes = Buffer.byteLength(JSON.stringify({ tools }));
  assert.ok(bytes <= MAX_LIST_BYTES, `tools/list: ${bytes} bytes, limit ${MAX_LIST_BYTES}; largest: ${largest}`);

  for (const tool of tools) {
    assert.ok(chars(tool) <= MAX_TOOL_CHARS, `${tool.name}: ${chars(tool)} characters, limit ${MAX_TOOL_CHARS}`);
    assert.match(tool.description, /^[가-힣]/, `${tool.name} must start in Korean`);
    assert.match(tool.description, /예: '[^']+'/, `${tool.name} must show an example question`);
  }
});

test('the default list, guide tools only, leaves room for fourteen domains', async (t) => {
  const env = replayEnv(t, Object.fromEntries(DOMAINS.map((domain) => [domain, provided(domain)]))).env;
  const upper = await startUpper(t, { ...env, AGENTLINK_TOOLSET: undefined });
  const status = await upper.status();
  for (const domain of DOMAINS) assert.equal(status[domain].state, 'ready', domain);
  const tools = await upper.tools();
  const all = await (await startUpper(t, env)).tools();
  assert.ok(tools.length < all.length, 'the default list is the shorter one');
  const chars = (tool) => [...(tool.description ?? '')].length;

  const bytes = Buffer.byteLength(JSON.stringify({ tools }));
  const largest = [...tools].sort((a, b) => chars(b) - chars(a)).slice(0, 5).map((tool) => `${tool.name} ${chars(tool)}`).join(', ');
  assert.equal(MAX_DEFAULT_LIST_BYTES, 125_357);
  assert.ok(bytes <= MAX_DEFAULT_LIST_BYTES, `default tools/list: ${bytes} bytes, limit ${MAX_DEFAULT_LIST_BYTES}; largest: ${largest}`);
  assert.ok(bytes / DOMAINS.length * PLANNED_DOMAINS <= MAX_PLANNED_DEFAULT_BYTES);

  for (const tool of tools) {
    assert.ok(chars(tool) <= MAX_TOOL_CHARS, `${tool.name}: ${chars(tool)} characters, limit ${MAX_TOOL_CHARS}`);
    assert.match(tool.description, /^[가-힣]/, `${tool.name} must start in Korean`);
    assert.match(tool.description, /예: '[^']+'/, `${tool.name} must show an example question`);
    if (PERSON_INPUT.includes(tool.name)) assert.ok(tool.description.includes(PRIVACY), `${tool.name} must say to leave names out`);
  }
});

test('what every tool would repeat is left out of the list, and an input schema still says what it takes', async (t) => {
  const upper = await startUpper(t, replayEnv(t, { funds: {} }).env);
  const tools = await upper.tools();
  for (const tool of tools) {
    assert.ok(!('execution' in tool) && !('$schema' in tool.inputSchema), tool.name);
    assert.equal(tool.inputSchema.type, 'object', tool.name);
    assert.equal(tool.inputSchema.additionalProperties, false, tool.name);
  }
  assert.deepEqual(tools.find((tool) => tool.name === 'funds_search_sources').inputSchema.required, ['query']);
});

test('object inputs with an example say it is made up, and case inputs say to leave names out', async (t) => {
  const upper = await startUpper(t, replayEnv(t, Object.fromEntries(DOMAINS.map((domain) => [domain, provided(domain)]))).env);
  let examples = 0;
  for (const tool of await upper.tools()) {
    for (const [key, schema] of Object.entries(tool.inputSchema.properties ?? {})) {
      if (/[a-z]/i.test(schema.description ?? '')) assert.match(schema.description, /[가-힣]/, `${tool.name}.${key} must be explained in Korean`);
      if (!schema.examples) continue;
      examples += 1;
      assert.equal(schema.examples.length, 1, `${tool.name}.${key}`);
      assert.ok(schema.description.endsWith(EXAMPLE_NOTE), `${tool.name}.${key} must say the example is made up`);
    }
    if (PERSON_INPUT.includes(tool.name)) assert.ok(tool.description.includes(PRIVACY), `${tool.name} must say to leave names out`);
  }
  assert.equal(examples, 30);
});
