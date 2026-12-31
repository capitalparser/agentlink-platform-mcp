import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../../dist/server.js';
import { RndDomainClient, rndConfigFromEnv, rndDomainConfigured } from '../../dist/domains/rnd/bridge.js';
import { RND_DOMAIN_TOOLS } from '../../dist/domains/rnd/tools.js';
import { AGENCY_RULE_TOOLS } from '../../dist/domains/agency-rules.js';
import { memoryDomainClient } from '../tax/fixtures/memory-domain-client.mjs';
import { checkGuidance, checkLocationCases } from '../fixtures/location-cases.mjs';

// These tests cover every tool, draft tools included, so they run with the full list (the default lists guide tools only).
process.env.AGENTLINK_TOOLSET = 'all';

const FAKE = fileURLToPath(new URL('./fixtures/fake-child.mjs', import.meta.url));
const PUBLIC = RND_DOMAIN_TOOLS.map((name) => `rnd_${name}`);
const scratch = () => mkdtempSync(join(tmpdir(), 'rndbridge-'));

async function open(t, options) {
  const tax = memoryDomainClient();
  const server = await createServer({ taxDomainClient: tax, ...options });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'rnd-tests', version: '0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  t.after(async () => { await client.close(); await server.close(); });
  return client;
}

test('R1: rnd is opt-in; unset AGENTLINK_RND_MCP_* leaves tools and status untouched', async (t) => {
  assert.equal(rndDomainConfigured({}), false);
  for (const key of ['COMMAND', 'ARGS', 'PYTHONPATH', 'STATE_ROOT']) {
    assert.equal(rndDomainConfigured({ [`AGENTLINK_RND_MCP_${key}`]: 'x' }), true, key);
  }
  const client = await open(t, {});
  const { tools } = await client.listTools();
  assert.equal(tools.some((tool) => tool.name.startsWith('rnd_')), false);
  const status = (await client.callTool({ name: 'agentlink_bridge_status', arguments: {} })).structuredContent;
  assert.deepEqual(status.rnd, { configured: false, state: 'not_configured', verified_tool_names: [], verified_tool_count: 0 });
  assert.equal(status.subsidy.state, 'not_configured');
});

test('R2: config parsing defaults to python3 -m agentlink_domain_rnd and fails closed on bad values', () => {
  assert.deepEqual(rndConfigFromEnv({ AGENTLINK_RND_MCP_STATE_ROOT: '/state' }),
    { command: 'python3', args: ['-m', 'agentlink_domain_rnd'], pythonPath: undefined, stateRoot: '/state' });
  assert.equal(rndConfigFromEnv({ AGENTLINK_RND_MCP_ARGS: '["-m", 1]' }).configInvalid, true);
  assert.equal(rndConfigFromEnv({ AGENTLINK_RND_MCP_ARGS: 'not json' }).configInvalid, true);
  assert.equal(rndConfigFromEnv({ AGENTLINK_RND_MCP_COMMAND: ' ' }).configInvalid, true);
  assert.equal(rndConfigFromEnv({ AGENTLINK_RND_MCP_STATE_ROOT: ' ' }).configInvalid, true);
  const invalid = new RndDomainClient({ command: '', args: [], configInvalid: true });
  assert.equal(invalid.getStatus().state, 'invalid');
  assert.equal(invalid.getStatus().error_code, 'RND_DOMAIN_CONFIG_INVALID');
});

test('R3: stdio child passes discovery; rnd_ tools are exposed with annotations and pass through', async (t) => {
  const dir = scratch();
  const rnd = new RndDomainClient({ command: process.execPath, args: [FAKE, join(dir, 'pids.log')], stateRoot: join(dir, 'state') },
    { PATH: process.env.PATH, AGENTLINK_SOURCE_MAINTENANCE_ROOT: '/parent/should/not/leak', SECRET_TOKEN: 'leak' });
  const client = await open(t, { rndDomainClient: rnd });
  const { tools } = await client.listTools();
  const names = tools.map((tool) => tool.name).filter((name) => name.startsWith('rnd_')).sort();
  assert.deepEqual(names, [...PUBLIC].sort());
  for (const tool of tools.filter((x) => x.name.startsWith('rnd_'))) {
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.match(tool.description, /^[가-힣]/, tool.name);
  }
  const status = (await client.callTool({ name: 'agentlink_bridge_status', arguments: {} })).structuredContent;
  assert.equal(status.rnd.state, 'ready');
  assert.equal(status.rnd.verified_tool_count, 17);
  const request = { schema_version: 'rnd-settlement-review-input.v1', workflow_id: 'rnd.recipient.settlement' };
  const result = await client.callTool({ name: 'rnd_review_settlement_finances', arguments: { request } });
  assert.notEqual(result.isError, true);
  assert.deepEqual(result.structuredContent.args, { request });
  assert.equal(result.structuredContent.env_root, join(dir, 'state'));
  assert.equal(result.structuredContent.leaked_secret, null);
  assert.equal((await rnd.callToolResult('env_check', {})).structuredContent.error_code, 'RND_DOMAIN_TOOL_UNKNOWN');
  assert.equal(readFileSync(join(dir, 'pids.log'), 'utf8').trim().split('\n').length, 1);
});

test('R4: a child missing a required tool keeps every rnd_ tool disabled', async (t) => {
  const dir = scratch();
  const rnd = new RndDomainClient({ command: process.execPath, args: [FAKE, join(dir, 'pids.log'), 'precheck_equipment_purchase'] },
    { PATH: process.env.PATH });
  const client = await open(t, { rndDomainClient: rnd });
  const { tools } = await client.listTools();
  assert.equal(tools.some((tool) => tool.name.startsWith('rnd_')), false);
  const status = (await client.callTool({ name: 'agentlink_bridge_status', arguments: {} })).structuredContent;
  assert.equal(status.rnd.state, 'invalid');
  assert.equal(status.rnd.error_code, 'RND_DOMAIN_TOOL_MISSING');
});

test('R5: an unavailable rnd child does not hide tax or subsidy status', async (t) => {
  const rnd = new RndDomainClient({ command: join(scratch(), 'missing-python'), args: [] }, { PATH: process.env.PATH });
  const client = await open(t, { rndDomainClient: rnd });
  const { tools } = await client.listTools();
  assert.ok(tools.some((tool) => tool.name.startsWith('tax_')));
  assert.equal(tools.some((tool) => tool.name.startsWith('rnd_')), false);
  const status = (await client.callTool({ name: 'agentlink_bridge_status', arguments: {} })).structuredContent;
  assert.equal(status.tax.state, 'ready');
  assert.equal(status.rnd.state, 'unavailable');
  assert.equal(status.rnd.error_code, 'RND_DOMAIN_UNAVAILABLE');
});

test('R6: invalid arguments are rejected before reaching the child', async (t) => {
  const rnd = new RndDomainClient({ command: process.execPath, args: [FAKE] }, { PATH: process.env.PATH });
  const client = await open(t, { rndDomainClient: rnd });
  for (const [name, args] of [
    ['rnd_get_source', {}],
    ['rnd_get_source', { source_id: 'x', extra: 1 }],
    ['rnd_review_settlement_finances', { request: 'not-an-object' }],
    ['rnd_precheck_equipment_purchase', {}],
    ['rnd_precheck_rnd_expense', { request: [] }],
    ['rnd_review_researcher_payroll', {}],
    ['rnd_review_researcher_payroll', { request: {}, researchers: [] }],
    ['rnd_search_sources', { limit: 0 }],
  ]) {
    let failed = false;
    try { failed = (await client.callTool({ name, arguments: args })).isError === true; } catch { failed = true; }
    assert.ok(failed, `${name} must reject ${JSON.stringify(args)}`);
  }
});

test('R8: daily expense and monthly payroll tools are listed with their work flow and forward the request unchanged', async (t) => {
  const rnd = new RndDomainClient({ command: process.execPath, args: [FAKE] }, { PATH: process.env.PATH });
  const client = await open(t, { rndDomainClient: rnd });
  const { tools } = await client.listTools();
  const expense = tools.find((tool) => tool.name === 'rnd_precheck_rnd_expense');
  const payroll = tools.find((tool) => tool.name === 'rnd_review_researcher_payroll');
  const status = tools.find((tool) => tool.name === 'rnd_status');
  assert.deepEqual(expense.annotations, { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
  assert.match(expense.description, /비용 인정 여부는 판단하지 않습니다/);
  assert.match(payroll.description, /멈춤이나 연구원 0명은 정상이 아닙니다/);
  for (const tool of [expense, payroll]) assert.match(tool.description, /이름이나 주민등록번호는 넣지 마세요/);
  assert.match(status.description, /rnd_get_workflow_guide/);
  const request = { schema_version: 'rnd-researcher-payroll-input.v1', payroll_month: '2026-11', researchers: [{ researcher_ref: 'R-001' }] };
  const result = await client.callTool({ name: 'rnd_review_researcher_payroll', arguments: { request } });
  assert.notEqual(result.isError, true);
  assert.deepEqual(result.structuredContent.args, { request });
});

test('R9: a payroll error never carries the rejected personal value back into the conversation', async (t) => {
  const rnd = new RndDomainClient({ command: process.execPath, args: [FAKE] }, { PATH: process.env.PATH });
  const client = await open(t, { rndDomainClient: rnd });
  const pii = '900101-1234567';
  for (const name of ['rnd_review_researcher_payroll', 'rnd_precheck_rnd_expense']) {
    const result = await client.callTool({ name, arguments: { request: { marker: 'FAKE_PII', researchers: [{ researcher_ref: pii }] } } });
    assert.equal(result.isError, true);
    assert.deepEqual(result.structuredContent, { schema_version: 'rnd-bridge-error.v1', error_code: 'RND_DOMAIN_TOOL_ERROR', message: '국가연구개발 도메인이 요청을 처리하지 못하고 오류를 냈습니다. 넣은 값이 있으면 도구의 입력 설명과 맞는지 확인하세요. 값이 맞다면 도메인 쪽 문제일 수 있습니다.' });
    assert.ok(!JSON.stringify(result).includes(pii), name);
    assert.ok(!JSON.stringify(result).includes('900101'), name);
  }
});

test('R10: rejections carry an allowlisted domain_error_code so a personal-data rejection and a format error differ', async (t) => {
  const rnd = new RndDomainClient({ command: process.execPath, args: [FAKE] }, { PATH: process.env.PATH });
  const client = await open(t, { rndDomainClient: rnd });
  const opaque = await client.callTool({ name: 'rnd_review_researcher_payroll', arguments: { request: { marker: 'FAKE_OPAQUE' } } });
  assert.equal(opaque.isError, true);
  // Field-name locations are passed on without the rejected value, so the caller knows which ID to fix.
  assert.deepEqual(opaque.structuredContent, { schema_version: 'rnd-bridge-error.v1', error_code: 'RND_DOMAIN_TOOL_ERROR',
    message: '국가연구개발 도메인이 요청을 처리하지 못하고 오류를 냈습니다. 넣은 값이 있으면 도구의 입력 설명과 맞는지 확인하세요. 값이 맞다면 도메인 쪽 문제일 수 있습니다.', domain_error_code: 'OPAQUE_INPUT_BOUNDARY_VIOLATION',
    domain_error_locations: [{ path: '/researchers/0/researcher_ref', reason: 'INVALID_OPAQUE_ID' }],
    domain_error_guidance: ['1번째 항목의 연구원 번호(/researchers/0/researcher_ref): 내부 번호로 쓸 수 없는 값입니다. 기관에서 쓰는 내부 번호를 V-0007처럼 영문자로 시작하는 64자 이하로 넣으세요(한글, 띄어쓰기, 길게 이어진 숫자는 안 됨). 번호를 모르면 지어내지 말고 확인하세요.'] });
  checkGuidance(assert, opaque, 'opaque');
  // Core 0.11.4 strict ID fields: a romanised name as researcher_ref is NAME_SHAPED_ID (domain-rnd f4e3542).
  const named = await client.callTool({ name: 'rnd_review_researcher_payroll', arguments: { request: { marker: 'FAKE_NAME_SHAPED' } } });
  assert.deepEqual(named.structuredContent.domain_error_locations, [{ path: '/researchers/0/researcher_ref', reason: 'NAME_SHAPED_ID' }]);
  // A path through a caller-chosen key may itself be a name: a segment that is not an rnd input field becomes #key.
  const callerKey = await client.callTool({ name: 'rnd_review_researcher_payroll', arguments: { request: { marker: 'FAKE_CALLER_KEY' } } });
  assert.equal(callerKey.structuredContent.domain_error_code, 'OPAQUE_INPUT_BOUNDARY_VIOLATION');
  assert.deepEqual(callerKey.structuredContent.domain_error_locations, [{ path: '/#key/#key', reason: 'INVALID_OPAQUE_ID' }]);
  assert.ok(!JSON.stringify(callerKey).includes('HONG'));
  const invalid = await client.callTool({ name: 'rnd_review_researcher_payroll', arguments: { request: { marker: 'FAKE_INVALID' } } });
  assert.equal(invalid.structuredContent.domain_error_code, 'rnd_researcher_payroll_invalid');
  const echoed = await client.callTool({ name: 'rnd_review_researcher_payroll', arguments: { request: { marker: 'FAKE_PII', ref: '900101-1234567' } } });
  assert.equal('domain_error_code' in echoed.structuredContent, false);
  assert.ok(!JSON.stringify(echoed).includes('900101'));
});

test('R10b: PR #49 review: location segments come from the closed rnd field list', async (t) => {
  const rnd = new RndDomainClient({ command: process.execPath, args: [FAKE] }, { PATH: process.env.PATH });
  const client = await open(t, { rndDomainClient: rnd });
  const run = (text) => client.callTool({ name: 'rnd_review_settlement_finances', arguments: { request: { x: `FAKE_TEXT=${text}` } } });
  await checkLocationCases(assert, run, 'OPAQUE_INPUT_BOUNDARY_VIOLATION');
  await checkLocationCases(assert, run, 'rnd_settlement_review_invalid');
  const field = await run('OPAQUE_INPUT_BOUNDARY_VIOLATION: /researchers/0/researcher_ref NAME_SHAPED_ID, /current/scope/project_id INVALID_OPAQUE_ID');
  assert.deepEqual(field.structuredContent.domain_error_locations, [{ path: '/researchers/0/researcher_ref', reason: 'NAME_SHAPED_ID' },
    { path: '/current/scope/project_id', reason: 'INVALID_OPAQUE_ID' }]);
});

test('R11: the workflow guide and the ministry-rule tools are optional relays; an older child without them keeps the other 13 tools', async (t) => {
  const dir = scratch();
  const older = new RndDomainClient({ command: process.execPath, args: [FAKE, join(dir, 'pids.log'), ['get_workflow_guide', ...AGENCY_RULE_TOOLS].join(',')] },
    { PATH: process.env.PATH });
  const client = await open(t, { rndDomainClient: older });
  const names = (await client.listTools()).tools.map((tool) => tool.name).filter((name) => name.startsWith('rnd_'));
  assert.equal(names.length, 13);
  assert.equal(names.includes('rnd_get_workflow_guide'), false);
  const status = (await client.callTool({ name: 'agentlink_bridge_status', arguments: {} })).structuredContent;
  assert.equal(status.rnd.state, 'ready');
  assert.equal(status.rnd.verified_tool_count, 13);
});

test('R12: the workflow guide says its answer format, the rnd_ prefix and that it is never ok; arguments pass unchanged', async (t) => {
  const rnd = new RndDomainClient({ command: process.execPath, args: [FAKE] }, { PATH: process.env.PATH });
  const client = await open(t, { rndDomainClient: rnd });
  const guide = (await client.listTools()).tools.find((tool) => tool.name === 'rnd_get_workflow_guide');
  assert.deepEqual(guide.annotations, { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
  assert.match(guide.description, /점검은 하지 않습니다/);
  assert.match(guide.inputSchema.properties.workflow_id.description, /앞에 rnd_를 붙이고/);
  const doc = readFileSync(new URL('../../docs/RND_DOMAIN_BRIDGE.md', import.meta.url), 'utf8');
  for (const rule of ['practitioner-answer.v1', '{workflows: [{steps…}]}', '`rnd_precheck_rnd_expense`로 부릅니다', 'may_read_as_ok=false']) assert.ok(doc.includes(rule), rule);
  assert.deepEqual(Object.keys(guide.inputSchema.properties).sort(), ['as_of_date', 'detail', 'workflow_id']);
  const args = { workflow_id: 'rnd.practice.expense_precheck', as_of_date: '2026-12-21' };
  const result = await client.callTool({ name: 'rnd_get_workflow_guide', arguments: args });
  assert.notEqual(result.isError, true);
  assert.deepEqual(result.structuredContent.args, args);
  const invalid = await client.callTool({ name: 'rnd_get_workflow_guide', arguments: { workflow_id: 'FAKE_INVALID' } });
  assert.equal(invalid.isError, true);
  let tooLong = false;
  try { tooLong = (await client.callTool({ name: 'rnd_get_workflow_guide', arguments: { as_of_date: '2026-12-21T00' } })).isError === true; } catch { tooLong = true; }
  assert.ok(tooLong, 'as_of_date longer than 10 characters is rejected before the child');
});

test('R13: inputs ask for internal codes and the bridge document keeps the strict ID rules', async (t) => {
  const rnd = new RndDomainClient({ command: process.execPath, args: [FAKE] }, { PATH: process.env.PATH });
  const client = await open(t, { rndDomainClient: rnd });
  const { tools } = await client.listTools();
  for (const name of ['rnd_precheck_rnd_expense', 'rnd_review_researcher_payroll', 'rnd_review_settlement_finances', 'rnd_precheck_equipment_purchase']) {
    const tool = tools.find((entry) => entry.name === name);
    assert.match(tool.description, /이름이나 주민등록번호는 넣지 마세요/, name);
    assert.match(tool.inputSchema.properties.request.description, /이름 대신 R-001, V-0007/, name);
  }
  const doc = readFileSync(new URL('../../docs/RND_DOMAIN_BRIDGE.md', import.meta.url), 'utf8');
  for (const rule of ['NAME_SHAPED_ID', 'HONG-GILDONG', 'GILDONG7', 'hongkd01', 'researcher-001', 'domain_error_locations', 'STUDENT_PERSONNEL',
    'meeting_minutes_with_attendee_refs', 'other_project_participation_list', '연차마다 한 번']) assert.ok(doc.includes(rule), rule);
  assert.match(tools.find((tool) => tool.name === 'rnd_precheck_equipment_purchase').description, /멈춤은 정상이 아니며/);
});
