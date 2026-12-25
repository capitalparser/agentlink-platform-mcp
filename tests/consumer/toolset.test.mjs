// AGENTLINK_TOOLSET: unset or "all" lists what was listed before the switch existed, byte for byte; "guide" lists
// guide tools only; a hidden tool answers like a name that never existed; an unknown value is reported, not passed over.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { mismatchedDomains, replayEnv, startUpper } from './fixtures/upper.mjs';
import { DOMAINS, domainContracts } from './fixtures/contracts.mjs';
import { DOMAIN_REGISTRY } from '../../dist/domains/registry.js';
import { TOOL_KINDS, toolsetFromEnv, toolsetShows, unclassifiedTools } from '../../dist/domains/toolset.js';

const COMPATIBILITY = JSON.parse(readFileSync(new URL('../fixtures/consumer-v1/compatibility.json', import.meta.url), 'utf8'));
const RECORDED = JSON.parse(readFileSync(new URL('../fixtures/toolset/tools-list.json', import.meta.url), 'utf8'));
const STATUS_TOOL = 'agentlink_bridge_status';
// Every draft tool, written out: moving a tool between the two kinds has to show up here as well.
const DRAFT_TOOLS = [
  'tax_plan_work', 'tax_create_draft_bundle', 'tax_build_tax_calendar', 'tax_prepare_vat_return_worksheet',
  'tax_prepare_invoice', 'tax_get_invoice_status', 'tax_get_invoice_handoff',
  'subsidy_check_workflow_readiness', 'subsidy_build_verification_report', 'subsidy_precheck_subsidy_expense',
  'subsidy_reconcile_workflow_finances', 'subsidy_review_settlement_finances',
  'rnd_review_settlement_finances', 'rnd_precheck_equipment_purchase', 'rnd_precheck_rnd_expense', 'rnd_review_researcher_payroll',
  'pfv_check_pf_deal_completeness', 'pfv_compute_pf_deal_metrics', 'pfv_build_repayment_waterfall', 'pfv_review_pf_structure',
  'pfv_check_pfv_requirement_inputs', 'pfv_precheck_loan_drawdown', 'pfv_build_project_monitoring_pack',
  'funds_review_fund_consolidation_inputs', 'funds_reconcile_fund_valuation', 'funds_list_impairment_indicators',
  'labor_check_payroll_facts', 'labor_prepare_social_insurance_report', 'labor_review_pay_components',
  'labor_prepare_severance_leave_workpaper', 'labor_prepare_labor_audit_workpaper', 'labor_draft_employment_contract',
  'labor_build_onboarding_offboarding_checklist', 'labor_draft_pay_statements',
];

/** Contracts of every domain, read through the one registry the server walks. */
function registered() {
  const server = new McpServer({ name: 'toolset-test', version: '0' });
  const contracts = DOMAIN_REGISTRY.flatMap((entry) => entry.registerTools(server, { setStatusListener() {} }).contracts);
  return { contracts, names: Object.keys(server._registeredTools) };
}
/** Replay children that list what the checked domain packages provide (the list a real client reads). */
function provided(extra = {}) {
  return Object.fromEntries(DOMAINS.map((domain) => {
    const missing = COMPATIBILITY.domains[domain].not_provided_by_this_build ?? [];
    const omit = domainContracts(domain, McpServer).contracts.filter((one) => missing.includes(one.publicName)).map((one) => one.domainName);
    return [domain, { omit, ...extra[domain] }];
  }));
}
const start = (t, toolset, configs = provided()) =>
  startUpper(t, { ...replayEnv(t, configs).env, ...(toolset === undefined ? {} : { AGENTLINK_TOOLSET: toolset }) });
const listJson = (tools) => JSON.stringify({ tools });
const measure = (tools) => ({
  tools: tools.length, bytes: Buffer.byteLength(listJson(tools)), sha256: createHash('sha256').update(listJson(tools)).digest('hex'),
});
const names = (tools) => tools.map((tool) => tool.name);

test('every domain tool has a kind, and a tool without one is reported', () => {
  const { contracts, names: registeredNames } = registered();
  assert.deepEqual(unclassifiedTools(contracts), []);
  for (const contract of contracts) assert.ok(TOOL_KINDS.includes(contract.kind), contract.publicName);
  // No tool is registered outside the contracts, so none can skip the check.
  assert.deepEqual([...registeredNames].sort(), contracts.map((contract) => contract.publicName).sort());
  assert.equal(new Set(registeredNames).size, contracts.length);

  const [first] = contracts;
  const { kind: _kind, ...withoutKind } = first;
  assert.deepEqual(unclassifiedTools([...contracts, withoutKind]), [first.publicName]);
  assert.deepEqual(unclassifiedTools([{ ...first, kind: 'worksheet' }, { ...first, kind: '' }, { ...first, kind: null }]),
    [first.publicName, first.publicName, first.publicName]);
  // A tool that somehow has no kind is left out of the narrowed set rather than shown.
  for (const kind of [undefined, null, '', 'worksheet', 'draft']) assert.equal(toolsetShows('guide', kind), false);
  assert.equal(toolsetShows('guide', 'guide'), true);
  for (const kind of TOOL_KINDS) assert.equal(toolsetShows('all', kind), true);
});

test('the draft tools are the ones written out here, and every tool that is not read-only is a draft tool', () => {
  const { contracts } = registered();
  assert.deepEqual(contracts.filter((contract) => contract.kind === 'draft').map((contract) => contract.publicName).sort(), [...DRAFT_TOOLS].sort());
  for (const contract of contracts) {
    if (contract.expectedAnnotations?.readOnlyHint === false) assert.equal(contract.kind, 'draft', contract.publicName);
  }
  // Each domain keeps its connection check and at least one rule or workflow guide.
  for (const prefix of ['tax_', 'subsidy_', 'rnd_', 'pfv_', 'funds_', 'labor_']) {
    assert.ok(contracts.filter((contract) => contract.publicName.startsWith(prefix) && contract.kind === 'guide').length >= 4, prefix);
  }
});

test('only the exact names are toolsets; unset and empty mean all', () => {
  assert.deepEqual(toolsetFromEnv({}), { selected: 'all' });
  assert.deepEqual(toolsetFromEnv({ AGENTLINK_TOOLSET: '' }), { selected: 'all' });
  assert.deepEqual(toolsetFromEnv({ AGENTLINK_TOOLSET: 'all' }), { selected: 'all' });
  assert.deepEqual(toolsetFromEnv({ AGENTLINK_TOOLSET: 'guide' }), { selected: 'guide' });
  for (const value of ['Guide', 'guide ', ' all', 'ALL', 'draft', 'none', '0', 'guide,draft', 'constructor', '__proto__']) {
    assert.deepEqual(toolsetFromEnv({ AGENTLINK_TOOLSET: value }), { selected: 'guide', configInvalid: true }, JSON.stringify(value));
  }
});

test('without the variable, and with all, tools/list is the recorded list byte for byte', async (t) => {
  const unset = await start(t, undefined);
  const unsetTools = await unset.tools();
  assert.deepEqual(measure(unsetTools), RECORDED.all);
  for (const value of ['all', '']) {
    const upper = await start(t, value);
    assert.equal(listJson(await upper.tools()), listJson(unsetTools), JSON.stringify(value));
    assert.equal(upper.stderr, '');
    assert.deepEqual(await upper.status(), await unset.status());
  }
  // The status answer keeps its rows and gains nothing.
  const status = await unset.status();
  assert.deepEqual(Object.keys(status), ['schema_version', 'tax', 'subsidy', 'rnd', 'pfv', 'funds', 'labor_hr']);
  assert.deepEqual(mismatchedDomains(status, unsetTools), []);
});

test('guide lists the guide tools only, unchanged, and the status tool says how many are hidden', async (t) => {
  const all = await (await start(t, undefined)).tools();
  const upper = await start(t, 'guide');
  const tools = await upper.tools();
  assert.deepEqual(measure(tools), RECORDED.guide);
  assert.deepEqual(names(tools), names(all).filter((name) => !DRAFT_TOOLS.includes(name)));
  // What stays is listed exactly as before: same description, schema and annotations.
  for (const tool of tools) assert.deepEqual(tool, all.find((one) => one.name === tool.name), tool.name);
  assert.ok(names(tools).includes(STATUS_TOOL));

  const status = await upper.status();
  const hidden = all.length - tools.length;
  assert.equal(hidden, RECORDED.all.tools - RECORDED.guide.tools);
  assert.deepEqual(Object.keys(status.toolset), ['selected', 'state', 'hidden_tool_count', 'message']);
  assert.equal(status.toolset.selected, 'guide');
  assert.equal(status.toolset.state, 'ok');
  assert.equal(status.toolset.hidden_tool_count, hidden);
  assert.match(status.toolset.message, /^안내 도구만 켜져 있습니다/);
  assert.ok(status.toolset.message.includes(`${hidden}개는 가려져 있습니다`));
  assert.ok(status.toolset.message.includes('AGENTLINK_TOOLSET'));
  // Each domain row names exactly the tools that are listed.
  for (const domain of DOMAINS) assert.equal(status[domain].state, 'ready', domain);
  assert.deepEqual(mismatchedDomains(status, tools), []);
  assert.equal(upper.stderr, '');

  // refresh does not bring a hidden tool back.
  await upper.status({ refresh: true });
  assert.deepEqual(names(await upper.tools()), names(tools));
});

test('guide hides every draft tool a domain can provide, the invoice tools included', async (t) => {
  const everything = Object.fromEntries(DOMAINS.map((domain) => [domain, {}]));
  const all = await (await start(t, undefined, everything)).tools();
  for (const name of DRAFT_TOOLS) assert.ok(names(all).includes(name), `${name} is listed without the variable`);
  const upper = await start(t, 'guide', everything);
  const tools = await upper.tools();
  assert.deepEqual(names(tools), names(all).filter((name) => !DRAFT_TOOLS.includes(name)));
  assert.equal((await upper.status()).toolset.hidden_tool_count, DRAFT_TOOLS.length);
  for (const tool of tools) {
    if (tool.name !== STATUS_TOOL) assert.equal(tool.annotations.readOnlyHint, true, tool.name);
  }
});

test('a hidden tool called by name answers like a tool that does not exist, and never reaches the domain', async (t) => {
  const reached = { content: [{ type: 'text', text: 'REACHED_THE_DOMAIN' }], structuredContent: { reached: true } };
  const configs = provided(Object.fromEntries(DOMAINS.map((domain) => [domain, { any_result: reached }])));
  const upper = await start(t, 'guide', configs);
  const listed = names(await upper.tools());
  const args = { matter: { workflow_id: 'withholding-payment', payee_id: 'r-001' }, request: { amount: 987654321 } };
  for (const name of DRAFT_TOOLS) {
    assert.ok(!listed.includes(name), name);
    const madeUp = `${name}_zq`;
    const [hidden, unknown] = await Promise.all([upper.call(name, args), upper.call(madeUp, args)].map((call) => call.then(
      (result) => ({ result }), (error) => ({ error: { code: error.code, message: error.message } }))));
    assert.equal(JSON.stringify(hidden), JSON.stringify(unknown).replaceAll(madeUp, name), name);
    const answer = JSON.stringify(hidden);
    assert.ok(!answer.includes('REACHED_THE_DOMAIN') && !answer.includes('987654321') && !answer.includes('r-001'), name);
    assert.ok(!/disabled|toolset|가려/i.test(answer), name);
  }
  // A guide tool of the same domain still reaches it.
  assert.ok(JSON.stringify(await upper.call('tax_list_workflows')).includes('REACHED_THE_DOMAIN'));
  // Without the variable the same call reaches the domain.
  const open = await start(t, undefined, configs);
  assert.ok(JSON.stringify(await open.call('tax_plan_work', { matter: {} })).includes('REACHED_THE_DOMAIN'));
});

test('a hidden tool still goes through the contract check: a domain without it is refused as before', async (t) => {
  // plan_tax_work and precheck_subsidy_expense are required draft tools; draft_pay_statements is an optional one.
  const broken = () => provided({
    tax: { omit: [...provided().tax.omit, 'plan_tax_work'] },
    subsidy: { break_schema: 'precheck_subsidy_expense' },
    labor_hr: { omit: [...provided().labor_hr.omit, 'draft_pay_statements'] },
  });
  const rows = {};
  for (const toolset of [undefined, 'guide']) {
    const upper = await start(t, toolset, broken());
    const status = await upper.status();
    const tools = names(await upper.tools());
    assert.equal(status.tax.state, 'invalid', String(toolset));
    assert.equal(status.tax.error_code, 'TAX_DOMAIN_TOOL_MISSING');
    assert.equal(status.subsidy.state, 'invalid');
    assert.equal(status.subsidy.error_code, 'SUBSIDY_DOMAIN_SCHEMA_MISMATCH');
    assert.equal(status.labor_hr.state, 'ready');
    assert.ok(!tools.some((name) => name.startsWith('tax_') || name.startsWith('subsidy_')), String(toolset));
    assert.ok(tools.includes('labor_health'));
    rows[String(toolset)] = { tax: status.tax, subsidy: status.subsidy };
  }
  assert.deepEqual(rows.guide, rows.undefined);
});

test('an unknown value is reported in the status tool and on stderr, lists guide tools only, and is never repeated', async (t) => {
  const guide = names(await (await start(t, 'guide')).tools());
  for (const value of ['Guide', 'everything-zq481516', 'draft']) {
    const upper = await start(t, value);
    assert.deepEqual(names(await upper.tools()), guide, value);
    const result = await upper.call(STATUS_TOOL);
    const { toolset } = result.structuredContent;
    assert.deepEqual(Object.keys(toolset), ['selected', 'state', 'error_code', 'hidden_tool_count', 'message']);
    assert.equal(toolset.state, 'invalid');
    assert.equal(toolset.error_code, 'TOOLSET_CONFIG_INVALID');
    assert.equal(toolset.selected, 'guide');
    assert.equal(toolset.hidden_tool_count, RECORDED.all.tools - RECORDED.guide.tools);
    assert.match(toolset.message, /^AGENTLINK_TOOLSET 값을 알 수 없어 안내 도구만 켰습니다/);
    assert.ok(toolset.message.includes('all') && toolset.message.includes('guide'));
    assert.equal(upper.stderr, 'AGENTLINK_TOOLSET is not "all" or "guide"; only guide tools are listed.\n');
    if (value !== 'draft') {
      for (const text of [JSON.stringify(result), upper.stderr]) assert.ok(!text.includes(value) && !text.includes('zq481516'), value);
    }
  }
});
