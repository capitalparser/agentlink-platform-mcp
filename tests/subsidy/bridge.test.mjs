import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { createServer } from '../../dist/server.js';
import { discoverAndVerifyTools, inputSchemasCompatible } from '../../dist/domains/discovery.js';
import { SubsidyDomainClient, subsidyConfigFromEnv, subsidyDomainConfigured } from '../../dist/domains/subsidy/bridge.js';
import { registerSubsidyDomainTools, SUBSIDY_DOMAIN_TOOLS } from '../../dist/domains/subsidy/tools.js';
import { AGENCY_RULE_TOOLS } from '../../dist/domains/agency-rules.js';
import { memoryDomainClient, genericContracts } from '../tax/fixtures/memory-domain-client.mjs';
import { checkGuidance, checkLocationCases } from '../fixtures/location-cases.mjs';

// These tests cover every tool, draft tools included, so they run with the full list (the default lists guide tools only).
process.env.AGENTLINK_TOOLSET = 'all';

const FAKE = fileURLToPath(new URL('./fixtures/fake-child.mjs', import.meta.url));
const RECORDED = JSON.parse(readFileSync(new URL('./fixtures/domain-tools.efea471.json', import.meta.url), 'utf8')).tools;
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const { idempotentHint: _repeated, ...LISTED } = READ_ONLY; // what tools/list shows (src/domains/compact-list.ts)
export const SUBSIDY = [...SUBSIDY_DOMAIN_TOOLS];
const CATALOG = ['status', 'search_sources', 'get_source', 'list_programs', 'list_review_queue', 'get_rule', 'search_rules',
  'get_source_evidence', 'list_review_tasks'];
// Public names of the old subsidy-rnd (regulation_reference.server) contract, removed by this bridge.
const REMOVED = ['list_workflows', 'get_reference_bundle', 'search_references', 'get_reference',
  'answer_practitioner_question', 'list_practitioner_topics', 'get_official_text'];
const BASELINE = [
  'agentlink_bridge_status',
  'get_business_info', 'get_disaster_alerts', 'get_income_tax_summary', 'get_procurement_data', 'get_tax_invoice',
  'get_vat_data', 'search_court_precedents', 'search_public_notices', 'tax_answer_practitioner_question',
  'tax_check_business_status', 'tax_create_draft_bundle', 'tax_export_rule_cards', 'tax_find_office', 'tax_get_automation_offer',
  'tax_get_form_field_tips', 'tax_get_law_article', 'tax_get_schedule', 'tax_get_tribunal_decision', 'tax_get_workflow_contract',
  'tax_list_form_guides', 'tax_list_holidays', 'tax_list_practice_cards', 'tax_list_rule_cards', 'tax_list_workflows',
  'tax_plan_work', 'tax_route_question', 'tax_health', 'tax_search_forms', 'tax_search_interpretations', 'tax_search_law', 'verify_business_registration',
];
const schemaSource = new McpServer({ name: 'subsidy-contract-source', version: '0' });
const { contracts: DOMAIN_CONTRACTS, handles: DOMAIN_HANDLES } = registerSubsidyDomainTools(schemaSource, memoryDomainClient());
const FAKE_TOOL_NAMES = ['ping', 'crash', 'sleep', 'env_check', 'fail', 'missing_structured', 'array_structured'];
const FAKE_CONTRACTS = [...DOMAIN_CONTRACTS, ...genericContracts(FAKE_TOOL_NAMES)];
const fake = async (config = {}, env = { PATH: process.env.PATH }) => {
  const client = new SubsidyDomainClient({ command: process.execPath, args: [FAKE], ...config }, env);
  await client.initialize(FAKE_CONTRACTS);
  return client;
};
const spawnLog = () => join(mkdtempSync(join(tmpdir(), 'subsidybridge-')), 'pids.log');
const pids = p => readFileSync(p, 'utf8').trim().split('\n');

// In-memory domain whose tools/list carries the annotations each contract expects.
function annotatedMemoryClient(callTool) {
  let contracts = [];
  let listener = () => {};
  let status = { configured: true, state: 'uninitialized', verified_tool_names: [], verified_tool_count: 0 };
  const initialize = async (next) => {
    if (next?.length) contracts = next;
    const verified = await discoverAndVerifyTools({
      async listTools() {
        return { tools: contracts.map(({ domainName, inputSchema, expectedAnnotations }) => ({
          name: domainName, inputSchema, ...(expectedAnnotations ? { annotations: expectedAnnotations } : {}) })) };
      },
    }, contracts, 1000);
    status = { configured: true, state: 'ready', verified_tool_names: [...verified.keys()].map((name) => `subsidy_${name}`), verified_tool_count: verified.size };
    listener({ ...status });
    return { ...status };
  };
  const callToolResult = async (name, args) => {
    const value = await callTool(name, args);
    return { content: [{ type: 'text', text: JSON.stringify(value) }], structuredContent: value };
  };
  return {
    initialize, refresh: initialize, callToolResult,
    getStatus() { return { ...status, verified_tool_names: [...status.verified_tool_names] }; },
    setStatusListener(next) { listener = next; listener({ ...status }); },
    async callTool(name, args) { return (await callToolResult(name, args)).structuredContent; },
    async close() {},
  };
}

async function connect(t, subsidy) {
  const tax = memoryDomainClient();
  const domain = typeof subsidy.initialize === 'function' ? subsidy : annotatedMemoryClient(subsidy.callTool);
  const server = await createServer({ subsidyDomainClient: domain, taxDomainClient: tax, demo: true });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'subsidy-tests', version: '0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  t.after(async () => { await client.close(); await server.close(); await domain.close(); });
  return client;
}
const call = (client, name, args = {}) => client.callTool({ name: `subsidy_${name}`, arguments: args });
const rejected = async (client, name, args) => {
  let failed = false;
  try { failed = (await call(client, name, args)).isError === true; } catch { failed = true; }
  assert.ok(failed, `${name} must reject ${JSON.stringify(args)}`);
};
const recorder = () => {
  const calls = [];
  return { calls, callTool: async (name, args) => { calls.push([name, args]); return {}; } };
};

test('C1: contracts match the recorded agentlink-domain-subsidy efea471 tools/list', () => {
  assert.deepEqual(DOMAIN_CONTRACTS.map((c) => c.domainName), SUBSIDY);
  assert.deepEqual(RECORDED.map((tool) => tool.name).sort(), [...SUBSIDY].sort());
  for (const contract of DOMAIN_CONTRACTS) {
    const child = RECORDED.find((tool) => tool.name === contract.domainName);
    assert.equal(contract.publicName, `subsidy_${contract.domainName}`);
    assert.ok(inputSchemasCompatible(contract.inputSchema, child.inputSchema), `${contract.publicName} schema`);
    if (CATALOG.includes(contract.domainName)) {
      assert.equal(child.annotations, null);
      assert.equal(contract.expectedAnnotations, undefined);
    } else {
      assert.deepEqual(child.annotations, READ_ONLY);
      assert.deepEqual(contract.expectedAnnotations, READ_ONLY);
    }
  }
});

test('T1: exact tax and subsidy tools, notices, annotations and stdio structured passthrough', async t => {
  const log = spawnLog();
  const subsidy = await fake({ args: [FAKE, log], stateRoot: '/state/subsidy' });
  const client = await connect(t, subsidy);
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(x => x.name).sort(), [...BASELINE, ...SUBSIDY.map(x => `subsidy_${x}`)].sort());
  for (const name of REMOVED) assert.equal(tools.some((x) => x.name === `subsidy_${name}`), false, `${name} was removed`);
  assert.equal(tools.filter(x => x.name.startsWith('tax_')).length, 22);
  for (const name of SUBSIDY) {
    const tool = tools.find(x => x.name === `subsidy_${name}`);
    assert.deepEqual(tool.annotations, LISTED);
    assert.match(tool.description, /^[가-힣]/, name);
    assert.equal(tool.inputSchema.additionalProperties, false);
  }
  const status = (await client.callTool({ name: 'agentlink_bridge_status', arguments: {} })).structuredContent;
  assert.equal(status.subsidy.state, 'ready');
  for (const name of SUBSIDY) assert.ok(status.subsidy.verified_tool_names.includes(`subsidy_${name}`), name);
  const res = await call(client, 'get_workflow_guide', { workflow_id: 'recipient.execution' });
  assert.equal(res.isError, undefined);
  assert.deepEqual(res.structuredContent, { name: 'get_workflow_guide', args: { workflow_id: 'recipient.execution' },
    nested: { applicability: 'not_determined', values: [1, null, '원문'] }, env_root: '/state/subsidy' });
  assert.deepEqual(JSON.parse(res.content[0].text), res.structuredContent);
  assert.equal(pids(log).length, 1);
});

test('T1b: descriptions carry the day-to-day work flow and never present empty or stopped results as clean', async t => {
  const client = await connect(t, recorder());
  const { tools } = await client.listTools();
  const tool = (name) => tools.find((x) => x.name === `subsidy_${name}`);
  const describe = (name) => tool(name).description;
  const input = (name, key) => tool(name).inputSchema.properties[key].description;
  for (const name of ['get_workflow_guide', 'check_workflow_readiness', 'build_verification_report']) {
    for (const id of ['recipient.application', 'recipient.execution', 'recipient.settlement', 'grantor.application_review',
      'grantor.settlement_review', 'rnd.application_preparation']) assert.ok(input(name, 'workflow_id').includes(id), `${name} ${id}`);
  }
  for (const step of ['subsidy_precheck_subsidy_expense', 'subsidy_reconcile_workflow_finances', 'subsidy_review_settlement_finances']) {
    assert.ok(describe('status').includes(step), step);
  }
  assert.match(describe('precheck_subsidy_expense'), /멈춤은 정상이 아니며/);
  assert.match(describe('reconcile_workflow_finances'), /0건이거나 일부면 차이가 없어도 정상이 아닙니다/);
  assert.match(describe('review_settlement_finances'), /빈 자료는 정상이 아닙니다/);
  assert.match(describe('build_verification_report'), /빠진 항목이 있으면 정상이 아닙니다/);
  assert.match(describe('check_workflow_readiness'), /제출해도 된다는 뜻은 아닙니다/);
  assert.match(describe('query_edition_history'), /다음 쪽이 남으면 아직 다 본 것이 아닙니다/);
  for (const name of ['search_sources', 'list_programs', 'list_review_queue', 'search_rules', 'get_source_evidence',
    'list_review_tasks', 'query_edition_history']) {
    assert.match(describe(name), /0건.*(뜻이 아닙니다|뜻이 아니고)/, name);
  }
  for (const name of ['precheck_subsidy_expense', 'reconcile_workflow_finances', 'review_settlement_finances']) {
    assert.match(describe(name), /이름이나 주민등록번호는 넣지 마세요/, name);
    assert.match(input(name, 'request'), /이름 대신 V-017/, name);
  }
  // The detailed rules moved from the descriptions to the bridge document.
  const doc = readFileSync(new URL('../../docs/SUBSIDY_DOMAIN_BRIDGE.md', import.meta.url), 'utf8');
  for (const rule of ['result_state', 'population_empty', 'population_incomplete', 'empty_collections', 'next_page', '마지막 쪽만 `ok`',
    'no_records_in_bundled_scope', '`submission_ready`는 항상 `false`', 'NAME_SHAPED_ID', 'SAMSUNG-01', 'HYUNDAI-01',
    'asset_acquisition', '최대 200줄', 'decision_use_allowed=false']) assert.ok(doc.includes(rule), rule);
});

test('T2: exact forwarding and valid boundary values', async t => {
  const rec = recorder();
  const client = await connect(t, rec);
  const inputs = [
    ['status', {}],
    ['search_sources', { query: '청년농업인', filters: { funding: 'national' }, limit: 100 }],
    ['search_sources', { filters: null }],
    ['get_source', { source_id: '😀'.repeat(200) }],
    ['list_review_queue', { limit: 500, offset: 0 }],
    ['list_review_tasks', { status: null, kind: 'legal', limit: 1, offset: 10 }],
    ['get_source_evidence', { source_id: 's', limit: 200 }],
    ['query_edition_history', {}],
    ['query_edition_history', { response_mode: 'summary', limit: 50, offset: 20, snapshot_id: 'a'.repeat(64) }],
    ['query_edition_history', { kind: 'revision_guideline', family_id: null, edition_id: null, limit: null }],
    ['get_workflow_guide', { workflow_id: 'recipient.application' }],
    ['check_workflow_readiness', { workflow_id: 'recipient.execution', evidence: [] }],
    ['check_workflow_readiness', { workflow_id: 'grantor.settlement_review', evidence: Array.from({ length: 30 }, (_, i) => ({ item_id: `i${i}`, state: ['provided', 'missing', 'unknown', 'not_applicable'][i % 4] })) }],
    ['build_verification_report', { workflow_id: 'recipient.settlement', period_start: '2026-01-01', period_end: '2026-12-31', as_of: '2026-12-31',
      evidence: [{ item_id: 'award_terms', state: 'provided', observed_on: '2026-03-02', due_on: '2026-12-31' }] }],
    ['precheck_subsidy_expense', { request: { schema_version: 'subsidy-expense-precheck-input.v1', as_of_date: '2026-11-20', case: { case_ref: 'EXP-1' } } }],
    ['reconcile_workflow_finances', { request: { workflow_id: 'recipient.execution', current: { budgets: [], expenses: [] } } }],
    ['review_settlement_finances', { request: { schema_version: 'subsidy-settlement-review-input.v1', nested: { 'ключ': ['한글 😀', null, 1] } } }],
  ];
  for (const [name, args] of inputs) assert.notEqual((await call(client, name, args)).isError, true, name);
  assert.deepEqual(rec.calls, inputs);
});

test('T2b: invalid type, range and shape are rejected before the domain is called', async t => {
  const rec = recorder();
  const client = await connect(t, rec);
  const bad = [
    ['status', { extra: true }],
    ['search_sources', { limit: 0 }], ['search_sources', { limit: 101 }], ['search_sources', { query: 'x'.repeat(501) }],
    ['search_sources', { filters: { k: 1 } }],
    ['get_source', {}], ['get_source', { source_id: '' }], ['get_rule', { card_id: 1 }],
    ['list_programs', { limit: 501 }], ['list_review_queue', { offset: -1 }],
    ['query_edition_history', { response_mode: 'compact' }], ['query_edition_history', { limit: 51 }],
    ['query_edition_history', { limit: 0 }], ['query_edition_history', { offset: 1.5 }], ['query_edition_history', { snapshot_id: 'a'.repeat(65) }],
    ['get_workflow_guide', {}], ['get_workflow_guide', { workflow_id: '' }], ['get_workflow_guide', { workflow_id: 'x'.repeat(81) }],
    ['check_workflow_readiness', { workflow_id: 'recipient.execution' }],
    ['check_workflow_readiness', { workflow_id: 'recipient.execution', evidence: [{ item_id: 'a', state: 'done' }] }],
    ['check_workflow_readiness', { workflow_id: 'recipient.execution', evidence: [{ item_id: '', state: 'provided' }] }],
    ['check_workflow_readiness', { workflow_id: 'recipient.execution', evidence: [{ item_id: 'a', state: 'provided', note: 'x' }] }],
    ['check_workflow_readiness', { workflow_id: 'recipient.execution', evidence: Array.from({ length: 31 }, (_, i) => ({ item_id: `i${i}`, state: 'provided' })) }],
    ['build_verification_report', { workflow_id: 'recipient.settlement', period_start: '2026-1-1', period_end: '2026-12-31', as_of: '2026-12-31', evidence: [] }],
    ['build_verification_report', { workflow_id: 'recipient.settlement', period_start: '2026-01-01\n', period_end: '2026-12-31', as_of: '2026-12-31', evidence: [] }],
    ['build_verification_report', { workflow_id: 'recipient.settlement', period_start: '2026-01-01', period_end: '2026-12-31', evidence: [] }],
    ['build_verification_report', { workflow_id: 'recipient.settlement', period_start: '2026-01-01', period_end: '2026-12-31', as_of: '2026-12-31',
      evidence: [{ item_id: 'a', state: 'provided', due_on: '31/12/2026' }] }],
    ['precheck_subsidy_expense', {}], ['precheck_subsidy_expense', { request: [] }], ['precheck_subsidy_expense', { request: 'x' }],
    ['reconcile_workflow_finances', { request: {}, previous: {} }],
    ['review_settlement_finances', { request: null }],
  ];
  for (const [name, args] of bad) await rejected(client, name, args);
  assert.equal(rec.calls.length, 0);
});

test('T2b2: an unknown key is refused without echoing the key name', async t => {
  const rec = recorder();
  const client = await connect(t, rec);
  const key = '홍길동 900101-1234567';
  for (const [name, args] of [
    ['status', { [key]: 1 }],
    ['get_workflow_guide', { workflow_id: 'recipient.execution', [key]: 1 }],
    ['check_workflow_readiness', { workflow_id: 'recipient.execution', evidence: [{ item_id: 'a', state: 'provided', [key]: 1 }] }],
    ['build_verification_report', { workflow_id: 'recipient.settlement', period_start: '2026-01-01', period_end: '2026-12-31',
      as_of: '2026-12-31', evidence: [{ item_id: 'a', state: 'provided', [key]: 1 }] }],
  ]) {
    let diagnostic;
    try { const result = await call(client, name, args); assert.equal(result.isError, true, name); diagnostic = JSON.stringify(result); }
    catch (error) { diagnostic = String(error?.message ?? error); }
    for (const leak of ['홍길동', '900101']) assert.ok(!diagnostic.includes(leak), `${name}: ${diagnostic}`);
    assert.match(diagnostic, /도구에 없는 칸이 있습니다: \\*"#key/, name);
  }
  assert.equal(rec.calls.length, 0);
  const { tools } = await client.listTools();
  assert.equal(tools.find((x) => x.name === 'subsidy_check_workflow_readiness').inputSchema.additionalProperties, false);
});

test('T2c: Unicode, own __proto__, depth and size guards run before forwarding', async t => {
  const rec = recorder();
  const client = await connect(t, rec);
  const marker = 'PROTO_VALUE_MUST_NOT_LEAK';
  const proto = JSON.parse('{"safe":"retained"}');
  Object.defineProperty(proto, '__proto__', { enumerable: true, configurable: true, value: { leak: marker } });
  const nested = depth => { let value = 'leaf'; for (let i = depth; i >= 1; i--) value = i % 2 ? { child: value } : [value]; return value; };
  const sized = (target) => {
    const base = { request: { filler: '' } };
    base.request.filler = 'a'.repeat(target - Buffer.byteLength(JSON.stringify(base)));
    return base;
  };
  for (const args of [{ request: { bad: '\ud800' } }, { request: { ['k\udfff']: 1 } }, { request: { nested: proto } }, { request: proto },
    { request: nested(21) }, sized(262_145)]) {
    let diagnostic;
    try { const result = await call(client, 'review_settlement_finances', args); assert.equal(result.isError, true); diagnostic = JSON.stringify(result); }
    catch (error) { diagnostic = String(error); }
    assert.ok(!diagnostic.includes(marker));
  }
  await rejected(client, 'get_source', { source_id: '\ud800' });
  await rejected(client, 'search_sources', { filters: proto });
  assert.equal(rec.calls.length, 0);
  for (const args of [{ request: { root: nested(19) } }, sized(262_144), { request: { constructor: 0, prototype: null, '키😀\u0000': ['عربي', '١٢'] } }]) {
    assert.notEqual((await call(client, 'review_settlement_finances', args)).isError, true);
  }
  assert.equal(rec.calls.length, 3);
});

test('T2d: a rejected personal value never comes back through the bridge', async t => {
  const subsidy = await fake();
  const client = await connect(t, subsidy);
  const pii = '900101-1234567';
  for (const name of ['precheck_subsidy_expense', 'review_settlement_finances', 'reconcile_workflow_finances']) {
    const result = await call(client, name, { request: { marker: 'FAKE_PII', case: { counterparty_ref: pii } } });
    assert.equal(result.isError, true);
    assert.deepEqual(result.structuredContent, { schema_version: 'subsidy-bridge-error.v1', error_code: 'SUBSIDY_DOMAIN_TOOL_ERROR', message: '보조금 도메인이 요청을 처리하지 못하고 오류를 냈습니다. 넣은 값이 있으면 도구의 입력 설명과 맞는지 확인하세요. 값이 맞다면 도메인 쪽 문제일 수 있습니다.' });
    assert.ok(!JSON.stringify(result).includes('900101'), name);
  }
});

test('T2e: value-free domain errors keep code and safe paths; echoed values and unsafe keys stay masked', async t => {
  const subsidy = await fake();
  const client = await connect(t, subsidy);
  const base = { schema_version: 'subsidy-bridge-error.v1', error_code: 'SUBSIDY_DOMAIN_TOOL_ERROR', message: '보조금 도메인이 요청을 처리하지 못하고 오류를 냈습니다. 넣은 값이 있으면 도구의 입력 설명과 맞는지 확인하세요. 값이 맞다면 도메인 쪽 문제일 수 있습니다.' };
  const cases = [
    ['FAKE_TOKEN', { ...base, domain_error_code: 'workflow_finance_invalid' }],
    ['FAKE_OPAQUE_SAFE', { ...base, domain_error_code: 'OPAQUE_INPUT_BOUNDARY_VIOLATION', domain_error_locations: [
      { path: '/case/counterparty_ref', reason: 'INVALID_OPAQUE_ID' }, { path: '/#key2', reason: 'KEY_NOT_IDENTIFIER' }] }],
    ['FAKE_OPAQUE_PATTERNS', { ...base, domain_error_code: 'OPAQUE_INPUT_BOUNDARY_VIOLATION', domain_error_locations: [
      { path: '/case/#key', reason: 'RESIDENT_REGISTRATION_NUMBER_PATTERN' }, { path: '/execution_facts/stage', reason: 'PHONE_NUMBER_PATTERN' },
      // 'note' and 'a' are not public subsidy input fields, so they are replaced by #key.
      { path: '/#key/0', reason: 'BUSINESS_REGISTRATION_NUMBER_PATTERN' }, { path: '/#key/1', reason: 'EMAIL_ADDRESS_PATTERN' },
      { path: '/#key/2', reason: 'CARD_NUMBER_PATTERN' }] }],
    ['FAKE_OPAQUE_KEY', { ...base, domain_error_code: 'OPAQUE_INPUT_BOUNDARY_VIOLATION', domain_error_locations: [{ path: '/#key/#key', reason: 'INVALID_OPAQUE_ID' }] }],
    ['FAKE_OPAQUE_FORGED', { ...base, domain_error_code: 'OPAQUE_INPUT_BOUNDARY_VIOLATION' }],
    ['FAKE_ECHO_TOKEN', base],
  ];
  for (const [marker, expected] of cases) {
    const result = await call(client, 'reconcile_workflow_finances', { request: { marker } });
    assert.equal(result.isError, true, marker);
    const { domain_error_guidance: guidance, ...rest } = result.structuredContent;
    assert.deepEqual(rest, expected, marker);
    checkGuidance(assert, result, marker);
    if (marker === 'FAKE_OPAQUE_SAFE') assert.deepEqual(guidance, [
      '거래처 번호(/case/counterparty_ref): 내부 번호로 쓸 수 없는 값입니다. 기관에서 쓰는 내부 번호를 V-0007처럼 영문자로 시작하는 64자 이하로 넣으세요(한글, 띄어쓰기, 길게 이어진 숫자는 안 됨). 번호를 모르면 지어내지 말고 확인하세요.',
      '이름을 가린 칸(/#key2): 칸 이름으로 쓸 수 없는 이름입니다. 입력 양식에 있는 영문 칸 이름을 그대로 쓰고, 사람 이름이나 번호를 칸 이름으로 쓰지 마세요.']);
    const text = JSON.stringify(result);
    for (const leak of ['900101', 'HONG', 'source_catalog_unknown_source']) assert.ok(!text.includes(leak), `${marker} ${leak}`);
  }
});

test('T2f: PR #49 review: location segments come from the closed subsidy field list', async t => {
  const subsidy = await fake();
  const client = await connect(t, subsidy);
  const run = (text) => call(client, 'reconcile_workflow_finances', { request: { x: `FAKE_TEXT=${text}` } });
  await checkLocationCases(assert, run, 'OPAQUE_INPUT_BOUNDARY_VIOLATION');
  await checkLocationCases(assert, run, 'workflow_finance_invalid');
});

test('T3: opt-in, config defaults, state root and invalid values', () => {
  assert.equal(subsidyDomainConfigured({}), false);
  for (const key of ['COMMAND', 'ARGS', 'PYTHONPATH', 'STATE_ROOT']) assert.equal(subsidyDomainConfigured({ [`AGENTLINK_SUBSIDY_MCP_${key}`]: 'x' }), true, key);
  assert.deepEqual(subsidyConfigFromEnv({}), { command: 'python3', args: ['-m', 'agentlink_domain_subsidy'], pythonPath: undefined, stateRoot: undefined });
  for (const value of ['bad', '{}', '[1]']) {
    const config = subsidyConfigFromEnv({ AGENTLINK_SUBSIDY_MCP_ARGS: value });
    assert.deepEqual(config.args, ['-m', 'agentlink_domain_subsidy']);
    assert.equal(config.configInvalid, true);
  }
  assert.deepEqual(subsidyConfigFromEnv({ AGENTLINK_SUBSIDY_MCP_COMMAND: '/venv/bin/agentlink-subsidy-domain', AGENTLINK_SUBSIDY_MCP_ARGS: '[]',
    AGENTLINK_SUBSIDY_MCP_PYTHONPATH: '/src', AGENTLINK_SUBSIDY_MCP_STATE_ROOT: '/state' }),
  { command: '/venv/bin/agentlink-subsidy-domain', args: [], pythonPath: '/src', stateRoot: '/state' });
  assert.equal(subsidyConfigFromEnv({ AGENTLINK_SUBSIDY_MCP_STATE_ROOT: ' ' }).configInvalid, true);
});

test('T3b: a child without the new tools (old subsidy-rnd contract or one tool missing) keeps every subsidy_ tool hidden', async t => {
  for (const omit of ['precheck_subsidy_expense', SUBSIDY.join(',')]) {
    const subsidy = new SubsidyDomainClient({ command: process.execPath, args: [FAKE, '', omit] }, { PATH: process.env.PATH });
    const client = await connect(t, subsidy);
    const { tools } = await client.listTools();
    assert.equal(tools.some((tool) => tool.name.startsWith('subsidy_')), false);
    assert.ok(tools.some((tool) => tool.name.startsWith('tax_')));
    const status = (await client.callTool({ name: 'agentlink_bridge_status', arguments: {} })).structuredContent;
    assert.equal(status.subsidy.state, 'invalid');
    assert.equal(status.subsidy.error_code, 'SUBSIDY_DOMAIN_TOOL_MISSING');
    assert.equal(status.tax.state, 'ready');
  }
});

test('P3-2 stale failed client cannot reset a replacement child', async t => {
  const log = spawnLog();
  const c = await fake({ args: [FAKE, log], timeoutMs: 5000 });
  t.after(() => c.close());
  const first = await c.callTool('ping', {});
  const old = c.generation.client;
  let signalCaught;
  const caught = new Promise(resolve => { signalCaught = resolve; });
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const original = old.callTool.bind(old);
  old.callTool = async (...args) => { try { return await original(...args); } catch (error) { signalCaught(); await gate; throw error; } };
  try {
    const failed = c.callTool('crash', {});
    await caught;
    const replacement = await c.callTool('ping', {});
    assert.notEqual(replacement.pid, first.pid);
    assert.equal(pids(log).length, 2);
    release();
    assert.equal((await failed).error_code, 'SUBSIDY_DOMAIN_UNAVAILABLE');
    assert.equal((await c.callTool('ping', {})).pid, replacement.pid);
    assert.equal(pids(log).length, 2);
  } finally { release(); }
});

test('T3: safe unavailable, timeout, tool and malformed-result errors', async t => {
  const clients = [
    new SubsidyDomainClient({ command: '/nonexistent/SECRET_PATH', args: [] }),
    new SubsidyDomainClient({ command: process.execPath, args: ['-e', 'console.error("RAW_STDERR /secret/path"); process.exit(3)'] }),
    new SubsidyDomainClient({ command: process.execPath, args: ['-e', 'setInterval(()=>{},1000)'], timeoutMs: 300 }), await fake(),
  ];
  await Promise.all(clients.slice(0, 3).map(client => client.initialize(genericContracts(['ping', 'fail', 'missing_structured', 'array_structured']))));
  t.after(async () => { await Promise.all(clients.map(c => c.close())); });
  for (const [index, name, expected] of [[0, 'ping', 'UNAVAILABLE'], [1, 'ping', 'UNAVAILABLE'], [2, 'ping', 'TIMEOUT'], [3, 'fail', 'TOOL_ERROR'], [3, 'missing_structured', 'ERROR'], [3, 'array_structured', 'ERROR']]) {
    const res = await clients[index].callTool(name, {});
    assert.equal(res.schema_version, 'subsidy-bridge-error.v1');
    assert.equal(res.error_code, `SUBSIDY_DOMAIN_${expected}`);
    assert.doesNotMatch(JSON.stringify(res), /SECRET|RAW_|\/secret|\/private|nonexistent/);
  }
  assert.deepEqual(await clients[3].callTool('fail', {}), { schema_version: 'subsidy-bridge-error.v1', error_code: 'SUBSIDY_DOMAIN_TOOL_ERROR', message: '보조금 도메인이 요청을 처리하지 못하고 오류를 냈습니다. 넣은 값이 있으면 도구의 입력 설명과 맞는지 확인하세요. 값이 맞다면 도메인 쪽 문제일 수 있습니다.' });
});

test('T3: crash reconnect, first-call concurrency, timeout leaves shared child intact', async t => {
  const log = spawnLog();
  // The limit also covers starting the child, which can take over 500 ms on a busy machine, so only the sleep call gets a short one.
  const c = await fake({ args: [FAKE, log], timeoutMs: 10_000 });
  t.after(() => c.close());
  const results = await Promise.all([1, 2, 3, 4].map(() => c.callTool('ping', {})));
  assert.equal(new Set(results.map(r => r.pid)).size, 1);
  assert.equal(pids(log).length, 1);
  c.timeoutMs = 300;
  assert.equal((await c.callTool('sleep', {})).error_code, 'SUBSIDY_DOMAIN_TIMEOUT');
  c.timeoutMs = 10_000;
  assert.equal((await c.callTool('ping', {})).pid, results[0].pid);
  assert.equal(pids(log).length, 1);
  assert.equal((await c.callTool('crash', {})).error_code, 'SUBSIDY_DOMAIN_UNAVAILABLE');
  const reconnected = await c.callTool('ping', {});
  assert.equal(typeof reconnected.pid, 'number', JSON.stringify(reconnected));
  assert.notEqual(reconnected.pid, results[0].pid);
  assert.equal(pids(log).length, 2);
});

test('T4: actual child receives only allowlisted env plus the configured state root', async t => {
  const allowed = ['PATH', 'HOME', 'LANG', 'LC_ALL', 'TZ', 'TMPDIR', 'PYTHONPATH'];
  const denied = ['AGENTLINK_CREDENTIALS_PATH', 'LAW_API_ID', 'AGENTLINK_CORE_URL', 'AGENTLINK_SOURCE_MAINTENANCE_ROOT',
    'REGULATION_CATALOG', 'REGULATION_USAGE_SIGNALS', 'REGULATION_HOST', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'https_proxy',
    'SSL_CERT_FILE', 'REQUESTS_CA_BUNDLE', 'FOO_SECRET', 'LOGNAME', 'SHELL', 'TERM', 'USER'];
  const env = Object.fromEntries([...allowed, ...denied].map(k => [k, `test_${k}`]));
  env.PATH = process.env.PATH;
  env.__CF_USER_TEXT_ENCODING = 'parent_marker_must_not_forward';
  const previous = Object.fromEntries(['LOGNAME', 'SHELL', 'TERM', 'USER'].map(k => [k, process.env[k]]));
  for (const k of Object.keys(previous)) process.env[k] = `parent_${k}`;
  t.after(() => { for (const [k, v] of Object.entries(previous)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  const c = await fake({ pythonPath: '/configured/pythonpath', stateRoot: '/configured/state' }, env);
  t.after(() => c.close());
  const child = (await c.callTool('env_check', {})).env;
  // macOS initializes this native runtime variable even with spawn(env: {}).
  assert.notEqual(child.__CF_USER_TEXT_ENCODING, env.__CF_USER_TEXT_ENCODING);
  const keys = Object.keys(child).filter(k => process.platform !== 'darwin' || k !== '__CF_USER_TEXT_ENCODING');
  assert.deepEqual(keys.sort(), [...allowed, 'AGENTLINK_SOURCE_MAINTENANCE_ROOT'].sort());
  for (const k of allowed) assert.equal(child[k], k === 'PYTHONPATH' ? '/configured/pythonpath' : env[k]);
  assert.equal(child.AGENTLINK_SOURCE_MAINTENANCE_ROOT, '/configured/state', 'the parent value is never inherited');
  for (const k of denied.filter((k) => k !== 'AGENTLINK_SOURCE_MAINTENANCE_ROOT')) assert.equal(child[k], undefined, `${k} leaked to child`);
});

test('T5: domain results pass unchanged; a bridge error result is marked isError', async t => {
  const results = [{ status: 'no_records_in_bundled_scope', record_count: 0, records: [] }, { result: [{ id: 's1' }] }];
  for (const result of results) {
    const client = await connect(t, { async callTool() { return result; } });
    const response = await call(client, 'query_edition_history', { kind: 'revision_guideline' });
    assert.equal(response.isError, undefined);
    assert.deepEqual(response.structuredContent, result);
    assert.deepEqual(JSON.parse(response.content[0].text), result);
  }
  const client = await connect(t, { async callTool() { return { schema_version: 'subsidy-bridge-error.v1', error_code: 'SUBSIDY_DOMAIN_ERROR', message: 'Subsidy domain call failed.' }; } });
  assert.equal((await call(client, 'status')).isError, true);
});

test('SDK eager close and subsidy shutdown share one awaited transport close', { timeout: 10_000 }, async () => {
  const originalClose = StdioClientTransport.prototype.close;
  let closeCalls = 0;
  let releaseGate;
  const gate = new Promise(resolve => { releaseGate = resolve; });
  StdioClientTransport.prototype.close = function (...args) {
    closeCalls++;
    return gate.then(() => originalClose.apply(this, args));
  };
  const domain = new SubsidyDomainClient({ command: 'missing-subsidy-child-command', args: [], timeoutMs: 1_000 }, { PATH: process.env.PATH });
  let initializing;
  let closing;
  try {
    initializing = domain.initialize(FAKE_CONTRACTS);
    const deadline = Date.now() + 3_000;
    while (closeCalls === 0 && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(closeCalls, 1, 'the SDK eager close enters the owned transport close once');

    let closeSettled = false;
    closing = domain.close().then(() => { closeSettled = true; });
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(closeCalls, 1, 'subsidy shutdown reuses the eager transport close');
    assert.equal(closeSettled, false, 'subsidy shutdown waits for that close to finish');
  } finally {
    StdioClientTransport.prototype.close = originalClose;
    releaseGate();
    await Promise.allSettled([initializing, closing].filter(Boolean));
  }
});

test('C2: the ministry-rule tools are optional; an older child without them keeps the 16 required tools', async t => {
  const older = await fake({ args: [FAKE, spawnLog(), AGENCY_RULE_TOOLS.join(',')] });
  const client = await connect(t, older);
  const names = (await client.listTools()).tools.map(tool => tool.name).filter(name => name.startsWith('subsidy_'));
  assert.deepEqual(names.sort(), SUBSIDY.filter(name => !AGENCY_RULE_TOOLS.includes(name)).map(name => `subsidy_${name}`).sort());
  assert.equal(names.length, 16);
  const { subsidy } = (await client.callTool({ name: 'agentlink_bridge_status', arguments: {} })).structuredContent;
  assert.equal(subsidy.state, 'ready');
  for (const name of AGENCY_RULE_TOOLS) assert.equal(subsidy.verified_tool_names.includes(`subsidy_${name}`), false, name);
});

test('C3: ministry-rule inputs are checked before the domain is asked', () => {
  for (const [name, bad] of [
    ['search_agency_rules', { query: '' }], ['search_agency_rules', { query: '이월', limit: 31 }],
    ['search_agency_rules', { query: '이월', as_of: '2026.12.31' }], ['compare_agency_rules', { topic: '정산', agencies: Array(21).fill('산림청') }],
    ['compare_agency_rules', { topic: '정산', offset: -1 }], ['get_agency_rule', { article_id: 'x'.repeat(81) }], ['get_agency_rule', {}],
  ]) {
    const index = SUBSIDY.indexOf(name);
    assert.equal(DOMAIN_HANDLES[index].inputSchema.safeParse(bad).success, false, `${name} ${JSON.stringify(bad).slice(0, 60)}`);
  }
});
