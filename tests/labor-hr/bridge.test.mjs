import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { createServer } from '../../dist/server.js';
import { inputSchemasCompatible } from '../../dist/domains/discovery.js';
import {
  LaborHrDomainClient, laborHrConfigFromEnv, laborHrDomainConfigured, withNoLedgerInput,
} from '../../dist/domains/labor-hr/bridge.js';
import { MAX_PAYROLL_DOCUMENT_BYTES, registerLaborHrDomainTools } from '../../dist/domains/labor-hr/tools.js';
import { memoryDomainClient } from '../tax/fixtures/memory-domain-client.mjs';
import { checkLocationCases } from '../fixtures/location-cases.mjs';

// These tests cover every tool, draft tools included, so they run with the full list (the default lists guide tools only).
process.env.AGENTLINK_TOOLSET = 'all';

const FAKE = fileURLToPath(new URL('./fixtures/fake-child.mjs', import.meta.url));
const RECORDED = JSON.parse(readFileSync(new URL('./fixtures/domain-tools.6420525.json', import.meta.url), 'utf8')).tools;
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const { idempotentHint: _repeated, ...LISTED } = READ_ONLY; // what tools/list shows (src/domains/compact-list.ts)
const NAMES = ['health', 'list_labor_hr_workflows', 'get_workflow_contract', 'check_payroll_facts', 'prepare_social_insurance_report',
  'list_external_labor_sources', 'review_pay_components', 'prepare_severance_leave_workpaper', 'prepare_labor_audit_workpaper'];
const OPTIONAL = ['draft_employment_contract', 'build_onboarding_offboarding_checklist', 'draft_pay_statements'];
const ALL = [...NAMES, ...OPTIONAL];
// Relayed when the domain has it; the recorded version does not. See search-rules.test.mjs.
const LATER = ['search_rules'];
const NOT_BRIDGED = ['build_payroll_facts', 'extract_payroll_facts'];
const NOT_CONFIGURED = { configured: false, state: 'not_configured', verified_tool_names: [], verified_tool_count: 0 };

const fakeClient = (mode = 'ok', env = { PATH: process.env.PATH }) =>
  new LaborHrDomainClient({ command: process.execPath, args: [FAKE, mode], timeoutMs: 10_000 }, env);

async function open(t, options) {
  const server = await createServer({ taxDomainClient: memoryDomainClient(), ...options });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'labor-hr-tests', version: '0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  t.after(async () => { await client.close(); await server.close(); });
  return client;
}
const bridgeStatus = async (client, args = {}) => (await client.callTool({ name: 'agentlink_bridge_status', arguments: args })).structuredContent;

test('contracts match the recorded agentlink-domain-labor-hr tools/list; ledger tools are not bridged', () => {
  const { contracts } = registerLaborHrDomainTools(new McpServer({ name: 'contract-source', version: '0' }), memoryDomainClient());
  assert.deepEqual(contracts.map((c) => c.domainName), [...ALL, ...LATER]);
  assert.deepEqual(contracts.filter((c) => c.optional).map((c) => c.domainName), [...OPTIONAL, ...LATER]);
  assert.deepEqual(RECORDED.map((tool) => tool.name).filter((name) => !ALL.includes(name)), ['build_payroll_facts']);
  assert.equal(RECORDED.some((tool) => tool.name === 'extract_payroll_facts'), false, 'recorded with --no-ledger-input');
  for (const contract of contracts.filter((c) => !LATER.includes(c.domainName))) {
    const child = RECORDED.find((tool) => tool.name === contract.domainName);
    assert.equal(contract.publicName, `labor_${contract.domainName}`);
    assert.ok(inputSchemasCompatible(contract.inputSchema, child.inputSchema), `${contract.publicName} schema`);
    assert.deepEqual(child.annotations, READ_ONLY);
    assert.deepEqual(contract.expectedAnnotations, READ_ONLY);
  }
});

test('opt-in only: AGENTLINK_LABOR_HR_MCP_* decides configuration; --no-ledger-input is always passed', () => {
  assert.equal(laborHrDomainConfigured({}), false);
  assert.equal(laborHrDomainConfigured({ AGENTLINK_FUNDS_MCP_COMMAND: 'python3' }), false);
  for (const suffix of ['COMMAND', 'ARGS', 'PYTHONPATH']) assert.equal(laborHrDomainConfigured({ [`AGENTLINK_LABOR_HR_MCP_${suffix}`]: '' }), true);
  assert.deepEqual(laborHrConfigFromEnv({ AGENTLINK_LABOR_HR_MCP_PYTHONPATH: '/x/src' }),
    { command: 'python3', args: ['-m', 'agentlink_labor_hr.server', '--no-ledger-input'], pythonPath: '/x/src' });
  assert.deepEqual(laborHrConfigFromEnv({ AGENTLINK_LABOR_HR_MCP_ARGS: '["-m","agentlink_labor_hr.server"]' }).args,
    ['-m', 'agentlink_labor_hr.server', '--no-ledger-input']);
  assert.deepEqual(withNoLedgerInput({ command: 'x', args: ['--no-ledger-input', 'a'] }).args, ['--no-ledger-input', 'a']);
  assert.equal(laborHrConfigFromEnv({ AGENTLINK_LABOR_HR_MCP_ARGS: 'not json' }).configInvalid, true);
});

test('default assembly is unchanged: no labor_ tools and labor_hr reports not_configured', async t => {
  const client = await open(t, {});
  const { tools } = await client.listTools();
  assert.equal(tools.some((tool) => tool.name.startsWith('labor_')), false);
  assert.equal(tools.filter((tool) => tool.name.startsWith('tax_')).length, 22);
  const status = await bridgeStatus(client, { refresh: true });
  assert.deepEqual(status.labor_hr, NOT_CONFIGURED);
  for (const key of ['pfv', 'funds']) assert.deepEqual(status[key], NOT_CONFIGURED);
});

test('verified over stdio: labor_ read-only tools, passthrough, no ledger tool even if the child offers one', async t => {
  for (const mode of ['ok', 'ledger']) {
    const client = await open(t, { laborHrDomainClient: fakeClient(mode) });
    const { tools } = await client.listTools();
    const names = tools.map((tool) => tool.name);
    const publicNames = ALL.map((name) => `labor_${name}`);
    assert.deepEqual(names.filter((name) => name.startsWith('labor_')).sort(), [...publicNames].sort(), mode);
    for (const hidden of NOT_BRIDGED) assert.equal(names.some((name) => name.includes(hidden)), false, `${mode} ${hidden}`);
    assert.equal(names.filter((name) => name.startsWith('tax_')).length, 22);
    const status = await bridgeStatus(client);
    assert.equal(status.labor_hr.state, 'ready');
    assert.deepEqual([...status.labor_hr.verified_tool_names].sort(), [...publicNames].sort());
    for (const name of publicNames) {
      const tool = tools.find((x) => x.name === name);
      assert.deepEqual(tool.annotations, LISTED);
      assert.match(tool.description, /^[가-힣]/, name);
      assert.equal(tool.inputSchema.additionalProperties, false);
    }
    const request = { payee_ref: 'py-0000000000000001', start_date: '2024-01-01', last_working_day: '2025-12-31' };
    const ok = await client.callTool({ name: 'labor_prepare_severance_leave_workpaper', arguments: { request } });
    assert.equal(ok.isError, undefined);
    assert.deepEqual(ok.structuredContent.args, { request });
    const review = await client.callTool({ name: 'labor_review_pay_components', arguments: { workplace_size: 'unknown', workers: [{ payee_ref: 'py-0000000000000001' }] } });
    assert.deepEqual(review.structuredContent.args, { workplace_size: 'unknown', workers: [{ payee_ref: 'py-0000000000000001' }], difference_tolerance_krw: '0' });
    const raw = await client.callTool({ name: 'labor_prepare_labor_audit_workpaper', arguments: { request: { x: 'FAKE_RAW_ERROR' } } });
    assert.equal(raw.isError, true);
    assert.equal(raw.structuredContent.error_code, 'LABOR_HR_DOMAIN_TOOL_ERROR');
    assert.equal('domain_error_code' in raw.structuredContent, false);
    assert.ok(!JSON.stringify(raw).includes('RAW_DOMAIN_SECRET') && !JSON.stringify(raw).includes('900101'));
  }
});

test('PR #49 review: location segments come from the closed labor-hr field list', async t => {
  const client = await open(t, { laborHrDomainClient: fakeClient() });
  const run = (text) => client.callTool({ name: 'labor_prepare_labor_audit_workpaper', arguments: { request: { x: `FAKE_TEXT=${text}` } } });
  await checkLocationCases(assert, run, 'OPAQUE_INPUT_BOUNDARY_VIOLATION', { box: 'request', leaf: 'payee_ref' });
});

test('input guard: bad enum, pattern, empty workers and extra keys are rejected before forwarding', async t => {
  const client = await open(t, { laborHrDomainClient: fakeClient() });
  const cases = [
    ['review_pay_components', { workplace_size: 'big', workers: [{}] }],
    ['review_pay_components', { workplace_size: 'unknown', workers: [] }],
    ['review_pay_components', { workplace_size: 'unknown', workers: [{}], difference_tolerance_krw: '1.5' }],
    ['prepare_social_insurance_report', { report_kind: 'acquisition', payment_facts: {}, report_year: 1999 }],
    ['get_workflow_contract', { workflow_id: '' }],
    ['health', { ledger_path: 'x.csv' }],
  ];
  for (const [name, args] of cases) {
    let result;
    try { result = await client.callTool({ name: `labor_${name}`, arguments: args }); } catch (error) { result = { isError: true, error: String(error) }; }
    assert.equal(result.isError, true, `${name} ${JSON.stringify(args)}`);
  }
});

for (const mode of ['mismatch', 'missing']) {
  test(`child with ${mode} tools stays hidden with a safe status`, async t => {
    const client = await open(t, { laborHrDomainClient: fakeClient(mode) });
    assert.equal((await client.listTools()).tools.some((tool) => tool.name.startsWith('labor_')), false);
    const status = await bridgeStatus(client);
    assert.equal(status.labor_hr.state, 'invalid');
    assert.equal(status.labor_hr.error_code, mode === 'missing' ? 'LABOR_HR_DOMAIN_TOOL_MISSING' : 'LABOR_HR_DOMAIN_SCHEMA_MISMATCH');
  });
}

test('child gets --no-ledger-input and only allowlisted env; crash resets and refresh recovers; close reports closed', async t => {
  const parent = { PATH: process.env.PATH, HOME: '/home/agentlink', LABOR_HR_LEDGER_DIR: '/secret/ledgers', AGENTLINK_CORE_TOKEN: 'CORE_SECRET', LABOR_HR_MCP_LEDGER_INPUT: 'on' };
  const client = await open(t, { laborHrDomainClient: fakeClient('ok', parent) });
  const probe = (await client.callTool({ name: 'labor_prepare_labor_audit_workpaper', arguments: { request: { x: 'FAKE_ARGV' } } })).structuredContent;
  assert.deepEqual(probe.argv, ['ok', '--no-ledger-input']);
  assert.equal('LABOR_HR_LEDGER_DIR' in probe.env, false);
  assert.equal(probe.env.LABOR_HR_MCP_LEDGER_INPUT, 'off', 'fixed child env overrides the parent');
  assert.ok(!JSON.stringify(probe.env).includes('SECRET'));
  const crashed = await client.callTool({ name: 'labor_prepare_labor_audit_workpaper', arguments: { request: { x: 'FAKE_CRASH' } } });
  assert.match(crashed.structuredContent.error_code, /^LABOR_HR_DOMAIN_(UNAVAILABLE|ERROR)$/);
  assert.equal((await bridgeStatus(client)).labor_hr.state, 'unavailable');
  assert.equal((await bridgeStatus(client, { refresh: true })).labor_hr.state, 'ready');

  const direct = fakeClient();
  const server = await createServer({ taxDomainClient: memoryDomainClient(), laborHrDomainClient: direct });
  assert.equal(direct.getStatus().state, 'ready');
  await server.close();
  assert.equal(direct.getStatus().state, 'closed');
});


test('check_payroll_facts document has an explicit size cap; oversized documents are not forwarded', async t => {
  const client = await open(t, { laborHrDomainClient: fakeClient() });
  const sized = (bytes) => ({ schema_version: 'payroll-payment-facts.v2', pad: 'x'.repeat(bytes - 50) });
  const under = sized(MAX_PAYROLL_DOCUMENT_BYTES - 1000);
  const ok = await client.callTool({ name: 'labor_check_payroll_facts', arguments: { document: under } });
  assert.equal(ok.isError, undefined);
  assert.equal(ok.structuredContent.tool, 'check_payroll_facts');
  for (const document of [sized(MAX_PAYROLL_DOCUMENT_BYTES + 10), { text: '\udfff' }]) {
    let result;
    try { result = await client.callTool({ name: 'labor_check_payroll_facts', arguments: { document } }); } catch (error) { result = { isError: true, error: String(error) }; }
    assert.equal(result.isError, true);
    assert.equal(result.structuredContent?.tool, undefined, 'not forwarded');
  }
});

test('other stdio domains get no fixed child env: the spawned funds child sees only the allowlist', async t => {
  const { FundsDomainClient, FUNDS_DOMAIN_SPEC } = await import('../../dist/domains/funds/bridge.js');
  const { registerFundsDomainTools } = await import('../../dist/domains/funds/tools.js');
  assert.equal(FUNDS_DOMAIN_SPEC.fixedChildEnv, undefined);
  const fundsFake = fileURLToPath(new URL('../funds-pfv/fixtures/fake-child.mjs', import.meta.url));
  const parent = { PATH: process.env.PATH, HOME: '/home/agentlink', LABOR_HR_MCP_LEDGER_INPUT: 'on' };
  const funds = new FundsDomainClient({ command: process.execPath, args: [fundsFake, 'funds'], timeoutMs: 10_000 }, parent);
  t.after(() => funds.close());
  const { contracts } = registerFundsDomainTools(new McpServer({ name: 'env', version: '0' }), memoryDomainClient());
  assert.equal((await funds.initialize(contracts)).state, 'ready');
  const env = (await funds.callToolResult('reconcile_fund_valuation', { request: { x: 'FAKE_ENV' } })).structuredContent.env;
  assert.equal('LABOR_HR_MCP_LEDGER_INPUT' in env, false, 'no fixed or inherited labor-hr switch in other children');
  const allowed = new Set(['PATH', 'HOME', 'LANG', 'LC_ALL', 'TZ', 'TMPDIR', 'PYTHONPATH', '__CF_USER_TEXT_ENCODING']);
  assert.deepEqual(Object.keys(env).filter((key) => !allowed.has(key)), []);
});

const PUBLIC_OPTIONAL = OPTIONAL.map((name) => `labor_${name}`);
const listedLabor = async (client) => (await client.listTools()).tools.map((tool) => tool.name).filter((name) => name.startsWith('labor_'));

test('optional relays: an older child without them keeps the 9 tools ready and hides only the optional ones', async t => {
  const client = await open(t, { laborHrDomainClient: fakeClient('legacy') });
  assert.deepEqual((await listedLabor(client)).sort(), NAMES.map((name) => `labor_${name}`).sort());
  const status = await bridgeStatus(client);
  assert.equal(status.labor_hr.state, 'ready');
  assert.equal(status.labor_hr.verified_tool_count, 9);
  let hidden;
  try { hidden = await client.callTool({ name: 'labor_draft_pay_statements', arguments: { payment_facts: {} } }); } catch (error) { hidden = { isError: true, error: String(error) }; }
  assert.equal(hidden.isError, true);
  assert.equal(hidden.structuredContent?.tool, undefined, 'not forwarded');
});

for (const mode of ['optional-annotations', 'optional-schema']) {
  test(`optional relay stays off unless schema and annotations match exactly (${mode})`, async t => {
    const client = await open(t, { laborHrDomainClient: fakeClient(mode) });
    const listed = await listedLabor(client);
    assert.equal(listed.includes('labor_draft_pay_statements'), false);
    assert.ok(listed.includes('labor_draft_employment_contract') && listed.includes('labor_build_onboarding_offboarding_checklist'));
    const status = await bridgeStatus(client);
    assert.equal(status.labor_hr.state, 'ready');
    assert.equal(status.labor_hr.verified_tool_count, 11);
    assert.equal(status.labor_hr.verified_tool_names.includes('labor_draft_pay_statements'), false);
  });
}

test('optional relays forward exact arguments, reject extra keys and apply the statements default', async t => {
  const client = await open(t, { laborHrDomainClient: fakeClient() });
  const request = { employee_ref: 'ee-0000000000000001', kind: 'onboarding' };
  for (const name of ['draft_employment_contract', 'build_onboarding_offboarding_checklist']) {
    const ok = await client.callTool({ name: `labor_${name}`, arguments: { request } });
    assert.equal(ok.isError, undefined, name);
    assert.deepEqual(ok.structuredContent, { schema_version: 'labor-hr-echo.v1', tool: name, args: { request }, decision_use_allowed: false });
  }
  const facts = { schema_version: 'payroll-payment-facts.v2' };
  const pay = await client.callTool({ name: 'labor_draft_pay_statements', arguments: { payment_facts: facts } });
  assert.deepEqual(pay.structuredContent.args, { payment_facts: facts, statements: [] });
  const cases = [
    ['draft_pay_statements', { payment_facts: facts, ledger_path: 'x.csv' }],
    ['draft_pay_statements', { payment_facts: 'x' }],
    ['draft_pay_statements', { payment_facts: facts, statements: [1] }],
    ['draft_pay_statements', { payment_facts: facts, statements: Array.from({ length: 5001 }, () => ({})) }],
    ['draft_employment_contract', { request, job_id: 'j' }],
    ['build_onboarding_offboarding_checklist', {}],
  ];
  for (const [name, args] of cases) {
    let result;
    try { result = await client.callTool({ name: `labor_${name}`, arguments: args }); } catch (error) { result = { isError: true, error: String(error) }; }
    assert.equal(result.isError, true, `${name} ${Object.keys(args)}`);
    assert.equal(result.structuredContent?.tool, undefined, 'not forwarded');
  }
});

test('draft_pay_statements: pay values never appear in bridge errors; ledger input stays off for its child', async t => {
  const parent = { PATH: process.env.PATH, LABOR_HR_LEDGER_DIR: '/secret/ledgers', LABOR_HR_MCP_LEDGER_INPUT: 'on' };
  const client = await open(t, { laborHrDomainClient: fakeClient('ok', parent) });
  const PII = 'PAY_PII_3456789_KRW';
  const invalidInputs = [
    { payment_facts: { pay: PII }, statements: [{ payee_ref: PII }], extra: PII },
    { payment_facts: PII, statements: [] },
    { payment_facts: {}, statements: [PII] },
    { payment_facts: { text: `\udfff${PII}` } },
  ];
  for (const args of invalidInputs) {
    let result;
    try { result = await client.callTool({ name: 'labor_draft_pay_statements', arguments: args }); } catch (error) { result = { isError: true, error: String(error) }; }
    assert.equal(result.isError, true);
    assert.ok(!JSON.stringify(result).includes(PII), `validation error echoes input: ${JSON.stringify(result)}`);
  }
  const raw = await client.callTool({ name: 'labor_draft_pay_statements', arguments: { payment_facts: { pay: PII, x: 'FAKE_RAW_ERROR' } } });
  assert.equal(raw.isError, true);
  assert.equal(raw.structuredContent.error_code, 'LABOR_HR_DOMAIN_TOOL_ERROR');
  for (const leaked of [PII, 'RAW_DOMAIN_SECRET', '900101']) assert.ok(!JSON.stringify(raw).includes(leaked), leaked);
  const probe = (await client.callTool({ name: 'labor_draft_pay_statements', arguments: { payment_facts: { x: 'FAKE_ARGV' } } })).structuredContent;
  assert.deepEqual(probe.argv, ['ok', '--no-ledger-input']);
  assert.equal(probe.env.LABOR_HR_MCP_LEDGER_INPUT, 'off');
  assert.equal('LABOR_HR_LEDGER_DIR' in probe.env, false);
});
