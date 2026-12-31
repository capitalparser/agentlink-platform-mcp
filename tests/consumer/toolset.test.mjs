// AGENTLINK_TOOLSET: by default (unset, empty or "guide") only guide tools are listed; "all" lists every tool,
// byte for byte what is recorded; a hidden tool answers like a name that never existed; an unknown value is
// reported, not passed over.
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
  'tax_check_subsidy_deduction', 'tax_check_subsidy_addback', 'tax_check_investment_credit', 'tax_calculate_tax', 'tax_check_tax_requirements',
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
  'disclosure_calculate_inquiry_reply_deadline', 'disclosure_build_exchange_disclosure_calendar',
  'accounting_check_audit_requirement', 'deal_check_deal_requirement', 'deal_plan_due_diligence', 'nonprofit_check_audit_duty', 'nonprofit_calculate_diagnosed_capital',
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
/** toolset undefined starts the server without the variable, the way a consumer who sets nothing does. */
const start = (t, toolset, configs = provided()) => startUpper(t, { ...replayEnv(t, configs).env, AGENTLINK_TOOLSET: toolset });
// Guide tools whose description recommends a draft tool: reworded while draft tools are hidden.
const REWORDED = [
  'tax_answer_practitioner_question', 'tax_list_holidays', 'tax_get_schedule', 'subsidy_status', 'subsidy_get_workflow_guide',
  'rnd_get_workflow_guide', 'pfv_get_workflow_guide', 'funds_get_workflow_guide',
];
const TURN_ON = 'AGENTLINK_TOOLSET=all';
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
  // Each of the first domains keeps its connection check and at least one rule or workflow guide; the later ones start small.
  for (const prefix of ['tax_', 'subsidy_', 'rnd_', 'pfv_', 'funds_', 'labor_']) {
    assert.ok(contracts.filter((contract) => contract.publicName.startsWith(prefix) && contract.kind === 'guide').length >= 4, prefix);
  }
  for (const [prefix, count] of [['accounting_', 4], ['disclosure_', 5], ['law_', 2], ['deal_', 1], ['nonprofit_', 1], ['finance_', 1], ['trade_', 1]]) {
    assert.equal(contracts.filter((contract) => contract.publicName.startsWith(prefix) && contract.kind === 'guide').length, count, prefix);
  }
});

test('only the exact names are toolsets; unset and empty mean the default, guide', () => {
  assert.deepEqual(toolsetFromEnv({}), { selected: 'guide' });
  assert.deepEqual(toolsetFromEnv({ AGENTLINK_TOOLSET: '' }), { selected: 'guide' });
  assert.deepEqual(toolsetFromEnv({ AGENTLINK_TOOLSET: 'all' }), { selected: 'all' });
  assert.deepEqual(toolsetFromEnv({ AGENTLINK_TOOLSET: 'guide' }), { selected: 'guide' });
  for (const value of ['Guide', 'guide ', ' all', 'ALL', 'draft', 'none', '0', 'guide,draft', 'constructor', '__proto__']) {
    assert.deepEqual(toolsetFromEnv({ AGENTLINK_TOOLSET: value }), { selected: 'guide', configInvalid: true }, JSON.stringify(value));
  }
});

test('with all, tools/list is the recorded list, byte for byte, and the status answer gains nothing', async (t) => {
  const upper = await start(t, 'all');
  const tools = await upper.tools();
  assert.deepEqual(measure(tools), RECORDED.all);
  assert.ok(!listJson(tools).includes('AGENTLINK_TOOLSET'));
  assert.equal(upper.stderr, '');
  const status = await upper.status();
  assert.deepEqual(Object.keys(status), ['schema_version', 'tax', 'subsidy', 'rnd', 'pfv', 'funds', 'labor_hr', 'accounting', 'disclosure', 'law', 'deal', 'nonprofit', 'finance', 'trade']);
  assert.deepEqual(mismatchedDomains(status, tools), []);
});

test('by default only the guide tools are listed, and the status tool says how many are hidden and how to turn them on', async (t) => {
  const all = await (await start(t, 'all')).tools();
  const upper = await start(t, undefined);
  const tools = await upper.tools();
  assert.deepEqual(measure(tools), RECORDED.guide);
  assert.deepEqual(names(tools), names(all).filter((name) => !DRAFT_TOOLS.includes(name)));
  // Unset, empty and guide are the same list and the same status answer.
  for (const value of ['', 'guide']) {
    const same = await start(t, value);
    assert.equal(listJson(await same.tools()), listJson(tools), JSON.stringify(value));
    assert.deepEqual(await same.status(), await upper.status());
    assert.equal(same.stderr, '');
  }
  // What stays keeps its schema and annotations. Only the descriptions that recommend a draft tool are reworded.
  const reworded = [];
  for (const tool of tools) {
    const before = all.find((one) => one.name === tool.name);
    assert.deepEqual({ ...tool, description: '' }, { ...before, description: '' }, tool.name);
    if (tool.description !== before.description) reworded.push(tool.name);
  }
  assert.deepEqual(reworded, REWORDED);
  // No listed text points at a hidden tool without saying how to turn it on.
  for (const tool of tools) {
    const named = DRAFT_TOOLS.filter((name) => JSON.stringify(tool).includes(name));
    if (named.length || REWORDED.includes(tool.name)) assert.ok(tool.description.includes(TURN_ON), `${tool.name} names ${named.join(', ')}`);
    else assert.ok(!JSON.stringify(tool).includes('AGENTLINK_TOOLSET'), tool.name);
  }
  assert.ok(names(tools).includes(STATUS_TOOL));

  const status = await upper.status();
  const hidden = all.length - tools.length;
  assert.equal(hidden, RECORDED.all.tools - RECORDED.guide.tools);
  assert.deepEqual(Object.keys(status.toolset), ['selected', 'state', 'hidden_tool_count', 'message']);
  assert.equal(status.toolset.selected, 'guide');
  assert.equal(status.toolset.state, 'ok');
  assert.equal(status.toolset.hidden_tool_count, hidden);
  assert.match(status.toolset.message, /^안내 도구만 켜져 있습니다\(기본값\)/);
  assert.ok(status.toolset.message.includes(`초안 도구 ${hidden}개는 가려져 있습니다`));
  assert.ok(status.toolset.message.includes(`${TURN_ON}로 서버를 다시 시작하세요`));
  // Each domain row names exactly the tools that are listed.
  for (const domain of DOMAINS) assert.equal(status[domain].state, 'ready', domain);
  assert.deepEqual(mismatchedDomains(status, tools), []);
  assert.equal(upper.stderr, '');

  // refresh does not bring a hidden tool back.
  await upper.status({ refresh: true });
  assert.deepEqual(names(await upper.tools()), names(tools));
});

test('the default hides every draft tool a domain can provide, the invoice tools included', async (t) => {
  const everything = Object.fromEntries(DOMAINS.map((domain) => [domain, {}]));
  const all = await (await start(t, 'all', everything)).tools();
  for (const name of DRAFT_TOOLS) assert.ok(names(all).includes(name), `${name} is listed with all`);
  const upper = await start(t, undefined, everything);
  const tools = await upper.tools();
  assert.deepEqual(names(tools), names(all).filter((name) => !DRAFT_TOOLS.includes(name)));
  assert.equal((await upper.status()).toolset.hidden_tool_count, DRAFT_TOOLS.length);
  for (const tool of tools) {
    if (tool.name !== STATUS_TOOL) assert.equal(tool.annotations.readOnlyHint, true, tool.name);
  }
});

test('compatibility.json and the documents say what the default leaves out and how to get it back', async (t) => {
  const { toolset } = COMPATIBILITY.upper;
  const all = names(await (await start(t, 'all')).tools());
  const byDefault = await (await start(t, undefined)).tools();
  assert.equal(toolset.env, 'AGENTLINK_TOOLSET');
  assert.equal(toolset.default, toolsetFromEnv({}).selected);
  assert.deepEqual(toolset.hidden_by_default, all.filter((name) => !names(byDefault).includes(name)));
  assert.deepEqual(toolset.listed, { guide: { tools: RECORDED.guide.tools, bytes: RECORDED.guide.bytes }, all: { tools: RECORDED.all.tools, bytes: RECORDED.all.bytes } });
  const number = (value) => value.toLocaleString('en-US');
  for (const path of ['README.md', 'docs/TOOLS.md', 'docs/CONSUMER_CONTRACT.md']) {
    const text = readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
    assert.ok(text.includes('기본 목록이 줄어') && text.includes('AGENTLINK_TOOLSET=all'), path);
  }
  for (const path of ['README.md', 'docs/TOOLS.md']) {
    const text = readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
    for (const row of [RECORDED.guide, RECORDED.all]) assert.ok(text.includes(number(row.bytes)) && text.includes(`${row.tools}`), `${path} ${row.bytes}`);
  }
  assert.ok(COMPATIBILITY.note.includes('AGENTLINK_TOOLSET=all') && toolset.note.includes('기본 목록이 줄어드는 변경'));
});

test('a hidden tool called by name answers like a tool that does not exist, and never reaches the domain', async (t) => {
  const reached = { content: [{ type: 'text', text: 'REACHED_THE_DOMAIN' }], structuredContent: { reached: true } };
  const configs = provided(Object.fromEntries(DOMAINS.map((domain) => [domain, { any_result: reached }])));
  const upper = await start(t, undefined, configs);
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
  // With all, the same call reaches the domain.
  const open = await start(t, 'all', configs);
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
  for (const toolset of ['all', undefined]) {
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
  assert.deepEqual(rows.undefined, rows.all);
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
