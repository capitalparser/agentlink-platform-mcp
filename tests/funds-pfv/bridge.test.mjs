import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { createServer } from '../../dist/server.js';
import { discoverAndVerifyTools, inputSchemasCompatible } from '../../dist/domains/discovery.js';
import { PfvDomainClient, pfvConfigFromEnv, pfvDomainConfigured } from '../../dist/domains/pfv/bridge.js';
import { FundsDomainClient, fundsConfigFromEnv, fundsDomainConfigured } from '../../dist/domains/funds/bridge.js';
import { registerPfvDomainTools } from '../../dist/domains/pfv/tools.js';
import { registerFundsDomainTools } from '../../dist/domains/funds/tools.js';
import { memoryDomainClient } from '../tax/fixtures/memory-domain-client.mjs';

const FAKE = fileURLToPath(new URL('./fixtures/fake-child.mjs', import.meta.url));
const RECORDED = JSON.parse(readFileSync(new URL('./fixtures/domain-tools.1eff285.json', import.meta.url), 'utf8')).domains;
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const PFV = ['status', 'get_workflow_guide', 'check_pf_deal_completeness', 'compute_pf_deal_metrics', 'build_repayment_waterfall',
  'review_pf_structure', 'check_pfv_requirement_inputs', 'precheck_loan_drawdown', 'build_project_monitoring_pack',
  'search_sources', 'get_source_evidence'];
const FUNDS = ['status', 'get_workflow_guide', 'review_fund_consolidation_inputs', 'reconcile_fund_valuation',
  'list_impairment_indicators', 'list_audit_points', 'search_sources', 'get_source_evidence'];
const DOMAINS = {
  pfv: { Client: PfvDomainClient, register: registerPfvDomainTools, names: PFV, code: 'PFV', schema: 'pfv-bridge-error.v1', domainError: 'pf_deal_invalid', objectTool: 'check_pf_deal_completeness', objectArg: 'deal' },
  funds: { Client: FundsDomainClient, register: registerFundsDomainTools, names: FUNDS, code: 'FUNDS', schema: 'funds-bridge-error.v1', domainError: 'fund_valuation_invalid', objectTool: 'reconcile_fund_valuation', objectArg: 'request' },
};

// In-memory domain whose tools/list advertises the read-only annotations the contracts require.
function annotatedMemoryClient(callTool) {
  let contracts = [];
  let listener = () => {};
  let status = { configured: true, state: 'uninitialized', verified_tool_names: [], verified_tool_count: 0 };
  const initialize = async (next) => {
    if (next?.length) contracts = next;
    const verified = await discoverAndVerifyTools({
      async listTools() { return { tools: contracts.map(({ domainName, inputSchema }) => ({ name: domainName, inputSchema, annotations: READ_ONLY })) }; },
    }, contracts, 1000);
    status = { configured: true, state: 'ready', verified_tool_names: [...verified.keys()].map((name) => `pfv_${name}`), verified_tool_count: verified.size };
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

const fakeClient = (key, mode = 'ok') => new DOMAINS[key].Client({ command: process.execPath, args: [FAKE, key, mode], timeoutMs: 10_000 }, { PATH: process.env.PATH });

async function open(t, options) {
  const server = await createServer({ taxDomainClient: memoryDomainClient(), ...options });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'funds-pfv-tests', version: '0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  t.after(async () => { await client.close(); await server.close(); });
  return client;
}
const bridgeStatus = async (client, args = {}) => (await client.callTool({ name: 'agentlink_bridge_status', arguments: args })).structuredContent;

test('contracts match the recorded agentlink-domain-funds-pfv 1eff285 tools/list schemas and annotations', () => {
  for (const [key, spec] of Object.entries(DOMAINS)) {
    const { contracts } = spec.register(new McpServer({ name: 'contract-source', version: '0' }), memoryDomainClient());
    assert.deepEqual(contracts.map((c) => c.domainName), spec.names);
    assert.deepEqual(RECORDED[key].map((tool) => tool.name).sort(), [...spec.names].sort(), `${key} recorded tool list`);
    for (const contract of contracts) {
      const child = RECORDED[key].find((tool) => tool.name === contract.domainName);
      assert.equal(contract.publicName, `${key}_${contract.domainName}`);
      assert.ok(inputSchemasCompatible(contract.inputSchema, child.inputSchema), `${contract.publicName} schema`);
      assert.deepEqual(child.annotations, READ_ONLY);
      assert.deepEqual(contract.expectedAnnotations, READ_ONLY);
    }
  }
});

test('opt-in only: AGENTLINK_PFV_MCP_* / AGENTLINK_FUNDS_MCP_* decide configuration and defaults', () => {
  assert.equal(pfvDomainConfigured({}), false);
  assert.equal(fundsDomainConfigured({ AGENTLINK_PFV_MCP_COMMAND: 'python3' }), false);
  for (const suffix of ['COMMAND', 'ARGS', 'PYTHONPATH']) {
    assert.equal(pfvDomainConfigured({ [`AGENTLINK_PFV_MCP_${suffix}`]: '' }), true);
    assert.equal(fundsDomainConfigured({ [`AGENTLINK_FUNDS_MCP_${suffix}`]: '' }), true);
  }
  assert.deepEqual(pfvConfigFromEnv({ AGENTLINK_PFV_MCP_PYTHONPATH: '/x/src' }),
    { command: 'python3', args: ['-m', 'agentlink_domain_funds_pfv.pfv.server'], pythonPath: '/x/src' });
  assert.deepEqual(fundsConfigFromEnv({ AGENTLINK_FUNDS_MCP_COMMAND: '/venv/bin/python' }),
    { command: '/venv/bin/python', args: ['-m', 'agentlink_domain_funds_pfv.funds.server'], pythonPath: undefined });
  assert.equal(pfvConfigFromEnv({ AGENTLINK_PFV_MCP_ARGS: '{"no":1}' }).configInvalid, true);
  assert.equal(fundsConfigFromEnv({ AGENTLINK_FUNDS_MCP_ARGS: 'not json' }).configInvalid, true);
  assert.equal(fundsConfigFromEnv({ AGENTLINK_FUNDS_MCP_COMMAND: ' ' }).configInvalid, true);
});

test('default assembly is unchanged: no pfv_/funds_ tools and both report not_configured', async t => {
  const client = await open(t, {});
  const { tools } = await client.listTools();
  assert.equal(tools.some((tool) => /^(pfv|funds)_/.test(tool.name)), false);
  assert.equal(tools.filter((tool) => tool.name.startsWith('tax_')).length, 22);
  const status = await bridgeStatus(client, { refresh: true });
  for (const key of ['pfv', 'funds']) assert.deepEqual(status[key], { configured: false, state: 'not_configured', verified_tool_names: [], verified_tool_count: 0 });
  assert.equal(status.subsidy.state, 'not_configured');
});

test('both bridges verified over stdio: prefixed read-only tools, passthrough, safe errors, tax/subsidy untouched', async t => {
  const client = await open(t, { pfvDomainClient: fakeClient('pfv'), fundsDomainClient: fakeClient('funds') });
  const { tools } = await client.listTools();
  const names = tools.map((tool) => tool.name);
  assert.equal(names.filter((name) => name.startsWith('tax_')).length, 22);
  assert.equal(names.some((name) => name.startsWith('subsidy_')), false);
  const status = await bridgeStatus(client);
  for (const [key, spec] of Object.entries(DOMAINS)) {
    const publicNames = spec.names.map((name) => `${key}_${name}`);
    assert.deepEqual(names.filter((name) => name.startsWith(`${key}_`)).sort(), [...publicNames].sort());
    assert.equal(status[key].state, 'ready');
    assert.deepEqual([...status[key].verified_tool_names].sort(), [...publicNames].sort());
    for (const name of publicNames) {
      const tool = tools.find((x) => x.name === name);
      assert.deepEqual(tool.annotations, READ_ONLY);
      assert.match(tool.description, /decision_use_allowed=false/);
      assert.equal(tool.inputSchema.additionalProperties, false);
    }
    const ok = await client.callTool({ name: `${key}_${spec.objectTool}`, arguments: { [spec.objectArg]: { a: 1, nested: { b: [1, null, '원문'] } } } });
    assert.equal(ok.isError, undefined);
    assert.deepEqual(ok.structuredContent, { schema_version: `${key}-echo.v1`, tool: spec.objectTool, args: { [spec.objectArg]: { a: 1, nested: { b: [1, null, '원문'] } } }, decision_use_allowed: false });
    const search = await client.callTool({ name: `${key}_search_sources`, arguments: { query: '요건' } });
    assert.deepEqual(search.structuredContent.args, { query: '요건', limit: 10 });

    const domainError = await client.callTool({ name: `${key}_${spec.objectTool}`, arguments: { [spec.objectArg]: { x: 'FAKE_DOMAIN_ERROR' } } });
    assert.equal(domainError.isError, true);
    assert.deepEqual(domainError.structuredContent, { schema_version: spec.schema, error_code: `${spec.code}_DOMAIN_TOOL_ERROR`, message: domainError.content[0].text, domain_error_code: spec.domainError });
    const raw = await client.callTool({ name: `${key}_${spec.objectTool}`, arguments: { [spec.objectArg]: { x: 'FAKE_RAW_ERROR' } } });
    assert.equal(raw.isError, true);
    assert.equal(raw.structuredContent.error_code, `${spec.code}_DOMAIN_TOOL_ERROR`);
    assert.equal('domain_error_code' in raw.structuredContent, false);
    assert.ok(!JSON.stringify(raw).includes('RAW_DOMAIN_SECRET'));
    // Core opaque-input rejections keep field-name locations (never the value); a caller-chosen key drops them all.
    const field = await client.callTool({ name: `${key}_${spec.objectTool}`, arguments: { [spec.objectArg]: { x: 'FAKE_OPAQUE_FIELD' } } });
    assert.equal(field.structuredContent.domain_error_code, 'OPAQUE_INPUT_BOUNDARY_VIOLATION');
    assert.deepEqual(field.structuredContent.domain_error_locations, [{ path: '/case/counterparty_ref', reason: 'NAME_SHAPED_ID' }]);
    const callerKey = await client.callTool({ name: `${key}_${spec.objectTool}`, arguments: { [spec.objectArg]: { x: 'FAKE_OPAQUE_KEY' } } });
    assert.equal(callerKey.structuredContent.domain_error_code, 'OPAQUE_INPUT_BOUNDARY_VIOLATION');
    assert.equal('domain_error_locations' in callerKey.structuredContent, false);
    assert.ok(!JSON.stringify(callerKey).includes('HONG'));
  }
});

test('payload guard rejects own __proto__ keys, malformed Unicode and out-of-range arguments before forwarding', async t => {
  const calls = [];
  const pfv = annotatedMemoryClient(async (name, args) => { calls.push([name, args]); return { ok: true }; });
  const client = await open(t, { pfvDomainClient: pfv });
  assert.equal(pfv.getStatus().state, 'ready');
  assert.equal((await client.callTool({ name: 'pfv_status', arguments: {} })).isError, undefined);
  calls.length = 0;
  const proto = JSON.parse('{"safe":1}');
  Object.defineProperty(proto, '__proto__', { enumerable: true, value: { leak: 'PROTO_VALUE_MUST_NOT_LEAK' } });
  const cases = [
    ['check_pf_deal_completeness', { deal: { nested: proto } }],
    ['check_pf_deal_completeness', { deal: { ['bad\ud800']: 1 } }],
    ['check_pf_deal_completeness', { deal: { text: '\udfff' } }],
    ['search_sources', { query: '' }],
    ['search_sources', { query: 'x', limit: 51 }],
    ['get_source_evidence', {}],
    ['status', { extra: true }],
    ['compute_pf_deal_metrics', { deal: {}, presale_rate_scenarios_bp: [1.5] }],
  ];
  for (const [name, args] of cases) {
    let result;
    try { result = await client.callTool({ name: `pfv_${name}`, arguments: args }); } catch (error) { result = { isError: true, error: String(error) }; }
    assert.equal(result.isError, true, `${name} ${JSON.stringify(args)}`);
    assert.ok(!JSON.stringify(result).includes('PROTO_VALUE_MUST_NOT_LEAK'));
  }
  assert.equal(calls.length, 0);
  const valid = { deal: { name: '한글 😀', tranches: [{ rank: 1 }] }, presale_rate_scenarios_bp: [6000, 8000], cash_flows: null };
  assert.notEqual((await client.callTool({ name: 'pfv_compute_pf_deal_metrics', arguments: valid })).isError, true);
  assert.deepEqual(calls.at(-1), ['compute_pf_deal_metrics', valid]);
});

test('pf.construction_period tools: drawdown precheck and monitoring pack forward unchanged and say a non-ok result is not clean', async t => {
  const calls = [];
  const pfv = annotatedMemoryClient(async (name, args) => { calls.push([name, args]); return { ok: true }; });
  const client = await open(t, { pfvDomainClient: pfv });
  const { tools } = await client.listTools();
  const drawdown = tools.find((tool) => tool.name === 'pfv_precheck_loan_drawdown');
  const monitoring = tools.find((tool) => tool.name === 'pfv_build_project_monitoring_pack');
  const guide = tools.find((tool) => tool.name === 'pfv_get_workflow_guide');
  for (const tool of [drawdown, monitoring]) {
    assert.match(tool.description, /pf\.construction_period/);
    assert.match(tool.description, /not (a clean result|'no issue')/);
  }
  assert.match(drawdown.description, /Read result_state first/);
  assert.match(drawdown.description, /NAME_SHAPED_ID/);
  assert.doesNotMatch(drawdown.description, /returns no result_state|is not detected/);
  const waterfall = tools.find((tool) => tool.name === 'pfv_build_repayment_waterfall');
  assert.match(waterfall.description, /principal_due_krw: 0/);
  assert.match(waterfall.description, /blank input, not zero/);
  assert.match(drawdown.description, /not_supplied/);
  assert.match(monitoring.description, /result_state is not ok/);
  assert.deepEqual(drawdown.inputSchema.required, ['request']);
  assert.deepEqual(Object.keys(monitoring.inputSchema.properties).sort(), ['deal', 'evidence', 'request']);
  assert.match(guide.description, /pfv_precheck_loan_drawdown/);
  assert.match(guide.description, /pfv_build_project_monitoring_pack/);
  assert.doesNotMatch(guide.description, /not relayed/);

  const request = { schema_version: 'pfv-loan-drawdown-precheck-input.v1', case: { case_ref: 'SYN-DD-07' } };
  assert.notEqual((await client.callTool({ name: 'pfv_precheck_loan_drawdown', arguments: { request } })).isError, true);
  assert.deepEqual(calls.at(-1), ['precheck_loan_drawdown', { request }]);
  const pack = { request: { schema_version: 'pfv-project-monitoring-input.v1' }, deal: null, evidence: { doc_progress_certificate: true } };
  assert.notEqual((await client.callTool({ name: 'pfv_build_project_monitoring_pack', arguments: pack })).isError, true);
  assert.deepEqual(calls.at(-1), ['build_project_monitoring_pack', pack]);
  calls.length = 0;
  for (const args of [{}, { request: 'x' }, { request: {}, extra: 1 }]) {
    let result;
    try { result = await client.callTool({ name: 'pfv_precheck_loan_drawdown', arguments: args }); } catch { result = { isError: true }; }
    assert.equal(result.isError, true, JSON.stringify(args));
  }
  assert.equal(calls.length, 0);
});

for (const mode of ['mismatch', 'no_annotations', 'missing']) {
  test(`child with ${mode} tools stays hidden with a safe status`, async t => {
    const client = await open(t, { pfvDomainClient: fakeClient('pfv', mode), fundsDomainClient: fakeClient('funds') });
    const { tools } = await client.listTools();
    assert.equal(tools.some((tool) => tool.name.startsWith('pfv_')), false);
    assert.equal(tools.filter((tool) => tool.name.startsWith('funds_')).length, FUNDS.length, 'funds is isolated from pfv failure');
    const status = await bridgeStatus(client);
    assert.equal(status.pfv.state, 'invalid');
    assert.equal(status.pfv.error_code, mode === 'missing' ? 'PFV_DOMAIN_TOOL_MISSING' : 'PFV_DOMAIN_SCHEMA_MISMATCH');
    assert.equal(status.funds.state, 'ready');
  });
}

test('invalid config and unavailable child report safe states; crash resets and refresh recovers', async t => {
  const invalid = new PfvDomainClient({ ...fundsConfigFromEnv({}), configInvalid: true });
  assert.equal(invalid.getStatus().error_code, 'PFV_DOMAIN_CONFIG_INVALID');
  const missing = new FundsDomainClient({ command: '/nonexistent/agentlink-python', args: [], timeoutMs: 5_000 }, { PATH: process.env.PATH });
  const client = await open(t, { pfvDomainClient: fakeClient('pfv'), fundsDomainClient: missing });
  let status = await bridgeStatus(client);
  assert.equal(status.funds.state, 'unavailable');
  assert.equal(status.funds.error_code, 'FUNDS_DOMAIN_UNAVAILABLE');
  const crashed = await client.callTool({ name: 'pfv_check_pf_deal_completeness', arguments: { deal: { x: 'FAKE_CRASH' } } });
  assert.equal(crashed.isError, true);
  assert.match(crashed.structuredContent.error_code, /^PFV_DOMAIN_(UNAVAILABLE|ERROR)$/);
  status = await bridgeStatus(client);
  assert.equal(status.pfv.state, 'unavailable');
  assert.equal((await client.listTools()).tools.some((tool) => tool.name.startsWith('pfv_')), false);
  status = await bridgeStatus(client, { refresh: true });
  assert.equal(status.pfv.state, 'ready');
  assert.equal((await client.callTool({ name: 'pfv_status', arguments: {} })).isError, undefined);
});

test('close terminates the children and reports closed', async () => {
  const pfv = fakeClient('pfv');
  const funds = fakeClient('funds');
  const server = await createServer({ taxDomainClient: memoryDomainClient(), pfvDomainClient: pfv, fundsDomainClient: funds });
  assert.equal(pfv.getStatus().state, 'ready');
  await server.close();
  assert.equal(pfv.getStatus().state, 'closed');
  assert.equal(funds.getStatus().state, 'closed');
  assert.equal((await pfv.callToolResult('status', {})).structuredContent.error_code, 'PFV_DOMAIN_UNAVAILABLE');
});

test('child env is limited to the allowlist; PYTHONPATH override wins and secrets are not inherited', async t => {
  const parent = {
    PATH: process.env.PATH, HOME: '/home/agentlink', LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8', TZ: 'Asia/Seoul', TMPDIR: '/tmp',
    PYTHONPATH: '/parent/src', AGENTLINK_CREDENTIALS_PATH: '/secret/credentials.json', AGENTLINK_CORE_TOKEN: 'CORE_SECRET',
    HTTPS_PROXY: 'http://proxy.invalid', NODE_EXTRA_CA_CERTS: '/secret/ca.pem', USER: 'someone', SHELL: '/bin/zsh', LOGNAME: 'someone',
    AGENTLINK_PFV_MCP_COMMAND: 'python3', LAW_API_ID: 'LAW_SECRET',
  };
  const allowed = new Set(['PATH', 'HOME', 'LANG', 'LC_ALL', 'TZ', 'TMPDIR', 'PYTHONPATH', '__CF_USER_TEXT_ENCODING']);
  const pfv = new PfvDomainClient({ command: process.execPath, args: [FAKE, 'pfv'], pythonPath: '/override/src', timeoutMs: 10_000 }, parent);
  const funds = new FundsDomainClient({ command: process.execPath, args: [FAKE, 'funds'], timeoutMs: 10_000 }, parent);
  t.after(async () => { await pfv.close(); await funds.close(); });
  const contracts = (key) => DOMAINS[key].register(new McpServer({ name: 'env', version: '0' }), memoryDomainClient()).contracts;
  await pfv.initialize(contracts('pfv'));
  await funds.initialize(contracts('funds'));
  const pfvEnv = (await pfv.callToolResult('check_pf_deal_completeness', { deal: { x: 'FAKE_ENV' } })).structuredContent.env;
  const fundsEnv = (await funds.callToolResult('reconcile_fund_valuation', { request: { x: 'FAKE_ENV' } })).structuredContent.env;
  for (const env of [pfvEnv, fundsEnv]) {
    assert.deepEqual(Object.keys(env).filter((key) => !allowed.has(key)), []);
    assert.equal(env.HOME, '/home/agentlink');
    assert.equal(env.TZ, 'Asia/Seoul');
    assert.ok(!JSON.stringify(env).includes('SECRET'));
  }
  assert.equal(pfvEnv.PYTHONPATH, '/override/src');
  assert.equal(fundsEnv.PYTHONPATH, '/parent/src');
});

test('funds_list_audit_points rejects an empty topics list before forwarding; omitted topics still pass', async t => {
  const calls = [];
  const funds = annotatedMemoryClient(async (name, args) => { calls.push([name, args]); return { ok: true }; });
  const client = await open(t, { fundsDomainClient: funds });
  let rejected;
  try { rejected = await client.callTool({ name: 'funds_list_audit_points', arguments: { topics: [] } }); } catch { rejected = { isError: true }; }
  assert.equal(rejected.isError, true);
  assert.equal(calls.length, 0);
  assert.notEqual((await client.callTool({ name: 'funds_list_audit_points', arguments: {} })).isError, true);
  assert.notEqual((await client.callTool({ name: 'funds_list_audit_points', arguments: { topics: ['valuation'] } })).isError, true);
  assert.deepEqual(calls.map(([name]) => name), ['list_audit_points', 'list_audit_points']);
});
