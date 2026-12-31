// Consumer contract v1: starts node dist/index.js the way a consumer does and replays tests/fixtures/consumer-v1.
// Domains are stand-ins here. installed.test.mjs compares the same files with installed domains.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { createServer } from '../../dist/server.js';
import { RndDomainClient } from '../../dist/domains/rnd/bridge.js';
import { TaxDomainClient } from '../../dist/domains/tax/bridge.js';
import { compareOptions, differences } from './fixtures/compare.mjs';
import { DOMAINS, domainContracts } from './fixtures/contracts.mjs';
import { mismatchedDomains, REPLAY_CHILD, replayEnv, startUpper } from './fixtures/upper.mjs';

// These tests cover every tool, draft tools included, so they run with the full list (the default lists guide tools only).
process.env.AGENTLINK_TOOLSET = 'all';

const ROOT = fileURLToPath(new URL('../fixtures/consumer-v1/', import.meta.url));
const read = (id, file) => JSON.parse(readFileSync(join(ROOT, id, file), 'utf8'));
const CASES = readdirSync(ROOT, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
const at = (value, path) => path.split('.').reduce((node, key) => node?.[key], value);
const domainOf = (name) => name.slice(0, name.indexOf('_'));
// Public name -> the domain's own tool name (tax renames some).
const BARE = new Map(DOMAINS.flatMap((domain) => domainContracts(domain, McpServer).contracts.map((contract) => [contract.publicName, contract.domainName])));
const bare = (name) => BARE.get(name);
const EXTRA = { // cases whose response comes from the upper server itself
  'N01-no-structured-content': { rnd: { results: { search_rules: { content: [{ type: 'text', text: 'RAW_TEXT_SENTINEL' }] } } } },
  'N01-tool-error': { rnd: { results: { get_source_evidence: { isError: true, content: [{ type: 'text', text: 'RAW_TEXT_SENTINEL /private/path' }] } } } },
  'E01-invalid-argument': { rnd: {} },
  'E02-json-rpc-error': {},
  'T01-option-unsupported': { tax: { no_options: true } },
};
const SPECIAL = ['B01', 'B01-optional-tool-missing', 'N01-timeout'];
const COMPATIBILITY = JSON.parse(readFileSync(join(ROOT, 'compatibility.json'), 'utf8'));
// Optional tools this build knows but the checked domain packages do not provide.
const notProvided = (domain) => (COMPATIBILITY.domains[domain].not_provided_by_this_build ?? []).map(bare);

function checkExpected(id, responses) {
  for (const check of read(id, 'expected.json').checks) {
    const value = at(responses, check.path);
    assert.deepEqual(value, check.absent ? undefined : check.value, `${id}: ${check.path}`);
  }
}

test('every case has the three files, says how its shape was confirmed, and its checks hold', () => {
  assert.ok(CASES.length >= 6);
  for (const id of CASES) {
    for (const file of ['request.json', 'response.json', 'expected.json']) {
      const { about } = read(id, file);
      assert.equal(about.id, id);
      assert.ok(['synthetic', 'installed'].includes(about.shape), `${id}/${file}`);
      assert.equal(typeof about.reduced, 'boolean');
      assert.ok(about.note.length > 0);
    }
    const { calls } = read(id, 'request.json');
    const { responses } = read(id, 'response.json');
    assert.deepEqual(Object.keys(responses), calls.map((call) => call.id));
    checkExpected(id, responses);
    for (const link of read(id, 'expected.json').follow_up ?? []) {
      assert.equal(calls.find((call) => call.id === link.call).arguments[link.argument], at(responses, link.from), `${id}: follow-up argument`);
    }
  }
});

for (const id of CASES.filter((name) => !SPECIAL.includes(name))) {
  test(`${id}: the public tool call returns the recorded response unchanged`, async (t) => {
    const { calls } = read(id, 'request.json');
    const { responses } = read(id, 'response.json');
    const configs = structuredClone(EXTRA[id] ?? {});
    if (!EXTRA[id]) {
      for (const call of calls) ((configs[domainOf(call.name)] ??= { results: {} }).results)[bare(call.name)] = responses[call.id];
    }
    const upper = await startUpper(t, replayEnv(t, configs).env);
    const links = read(id, 'expected.json').follow_up ?? [];
    const actual = {};
    for (const call of calls) {
      if (call.method) {
        actual[call.id] = await upper.client.request({ method: call.method, params: call.arguments }, z.any())
          .then(() => assert.fail('expected a JSON-RPC error'), (error) => ({ error: { code: error.code, message: error.message.replace(/^MCP error -?\d+: /, '') } }));
        continue;
      }
      const args = { ...call.arguments };
      for (const link of links.filter((item) => item.call === call.id)) args[link.argument] = at(actual, link.from);
      actual[call.id] = await upper.call(call.name, args);
    }
    assert.deepEqual(actual, responses);
    assert.doesNotMatch(JSON.stringify(actual), /RAW_TEXT_SENTINEL/);
  });
}

for (const [id, omit] of [['B01', []], ['B01-optional-tool-missing', ['verify_citations']]]) {
  test(`${id}: one ready, one not configured and one unreachable domain are told apart`, async (t) => {
    const { env } = replayEnv(t, { tax: { omit: [...notProvided('tax'), ...omit] }, subsidy: { down_until: '/nonexistent/consumer-v1' } });
    const upper = await startUpper(t, env);
    const tools = await upper.tools();
    const result = await upper.call('agentlink_bridge_status');
    assert.deepEqual(result, read(id, 'response.json').responses.B01);
    assert.deepEqual(mismatchedDomains(result.structuredContent, tools), []);
    assert.equal(tools.length, result.structuredContent.tax.verified_tool_count + 1);
    assert.doesNotMatch(JSON.stringify(result) + upper.stderr, /CHILD_STDERR_SENTINEL/);
    assert.notEqual((await upper.call('tax_get_automation_offer')).isError, true);
  });
}

test('N01-timeout: a silent domain gives the timeout error, not an empty list', async (t) => {
  const { env } = replayEnv(t, { rnd: { hang: 'search_rules' } });
  const rnd = new RndDomainClient({ command: process.execPath, args: JSON.parse(env.AGENTLINK_RND_MCP_ARGS), timeoutMs: 10_000 }, { PATH: process.env.PATH });
  const server = await createServer({ rndDomainClient: rnd, taxDomainClient: new TaxDomainClient({ command: '', args: [], configInvalid: true }) });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'consumer-v1', version: '0' });
  t.after(async () => { await client.close(); await server.close(); });
  await Promise.all([server.connect(a), client.connect(b)]);
  const [call] = read('N01-timeout', 'request.json').calls;
  assert.deepEqual(await client.callTool({ name: call.name, arguments: call.arguments }), read('N01-timeout', 'response.json').responses.N01);
});

test('every domain: the status names are exactly the listed tools', async (t) => {
  const upper = await startUpper(t, replayEnv(t, Object.fromEntries(DOMAINS.map((domain) => [domain, {}]))).env);
  const [tools, status] = [await upper.tools(), await upper.status()];
  for (const domain of DOMAINS) assert.equal(status[domain].state, 'ready', domain);
  assert.deepEqual(mismatchedDomains(status, tools), []);
  assert.equal(tools.length, 1 + DOMAINS.reduce((sum, domain) => sum + status[domain].verified_tool_count, 0));
});

test('each failure kind is reported as itself while a healthy domain keeps working', async (t) => {
  const { contracts } = domainContracts('rnd', McpServer);
  const required = contracts.find((contract) => !contract.optional && Object.keys(contract.inputSchema.properties).length > 0).domainName;
  const optional = contracts.find((contract) => contract.optional).domainName;
  const kinds = [
    ['not configured', null, 'not_configured', undefined, 0],
    ['configuration error', 'bad-args', 'invalid', 'RND_DOMAIN_CONFIG_INVALID', 0],
    ['startup failure', { down_until: '/nonexistent/consumer-v1' }, 'unavailable', 'RND_DOMAIN_UNAVAILABLE', 0],
    ['required schema mismatch', { break_schema: required }, 'invalid', 'RND_DOMAIN_SCHEMA_MISMATCH', 0],
    ['required tool missing', { omit: [required] }, 'invalid', 'RND_DOMAIN_TOOL_MISSING', 0],
    ['optional tool missing', { omit: [optional] }, 'ready', undefined, contracts.length - 1],
  ];
  await Promise.all(kinds.map(async ([label, config, state, code, count]) => {
    const { env } = replayEnv(t, { tax: {}, ...(config && config !== 'bad-args' ? { rnd: config } : {}) });
    if (config === 'bad-args') Object.assign(env, { AGENTLINK_RND_MCP_COMMAND: process.execPath, AGENTLINK_RND_MCP_ARGS: '{not json' });
    const upper = await startUpper(t, env);
    const [tools, status] = [await upper.tools(), await upper.status()];
    assert.equal(status.rnd.state, state, label);
    assert.equal(status.rnd.error_code, code, label);
    assert.equal(status.rnd.verified_tool_count, count, label);
    assert.deepEqual(mismatchedDomains(status, tools), [], label);
    assert.equal(status.tax.state, 'ready', label);
    assert.notEqual((await upper.call('tax_get_automation_offer')).isError, true, label);
  }));
});

test('refresh retries a failed start and a dead child; a changed configuration needs a restart', async (t) => {
  const { env, dir } = replayEnv(t, { tax: {}, rnd: { crash: 'search_rules' } });
  const flag = join(dir, 'up');
  const config = join(dir, 'subsidy.json');
  writeFileSync(config, JSON.stringify({ down_until: flag }));
  env.AGENTLINK_SUBSIDY_MCP_COMMAND = process.execPath;
  env.AGENTLINK_SUBSIDY_MCP_ARGS = JSON.stringify([REPLAY_CHILD, 'subsidy', config]);
  env.AGENTLINK_PFV_MCP_COMMAND = process.execPath;
  env.AGENTLINK_PFV_MCP_ARGS = '{not json';
  const upper = await startUpper(t, env);
  assert.equal((await upper.status()).subsidy.state, 'unavailable');

  // The cause of the failed start is gone: refresh is enough.
  writeFileSync(flag, '');
  let status = await upper.status({ refresh: true });
  assert.equal(status.subsidy.state, 'ready');
  assert.deepEqual(mismatchedDomains(status, await upper.tools()), []);
  // A bad configuration was read at start: refresh cannot repair it.
  assert.equal(status.pfv.state, 'invalid');
  assert.equal(status.pfv.error_code, 'PFV_DOMAIN_CONFIG_INVALID');
  assert.equal(status.rnd.state, 'ready');
  assert.equal(status.labor_hr.state, 'not_configured');

  // A child that dies takes its tools off the list. The next call does not reconnect; refresh does.
  assert.equal((await upper.call('rnd_search_rules', { query: 'x' })).isError, true);
  status = await upper.status();
  assert.equal(status.rnd.state, 'unavailable');
  assert.deepEqual(mismatchedDomains(status, await upper.tools()), []);
  const disabled = await upper.call('rnd_status');
  assert.equal(disabled.isError, true);
  assert.equal(disabled.structuredContent, undefined);
  assert.match(disabled.content[0].text, /disabled/);
  assert.equal((await upper.status()).rnd.state, 'unavailable');
  assert.notEqual((await upper.call('tax_get_automation_offer')).isError, true);
  status = await upper.status({ refresh: true });
  assert.equal(status.rnd.state, 'ready');
  assert.deepEqual(mismatchedDomains(status, await upper.tools()), []);
});

test('compatibility.json lists exactly the public tools, schemas and annotations of this build', async (t) => {
  const upper = await startUpper(t, replayEnv(t, Object.fromEntries(DOMAINS.map((domain) => [domain, { omit: notProvided(domain) }]))).env);
  const listed = new Map((await upper.tools()).map((tool) => [tool.name, tool]));
  assert.deepEqual(Object.keys(COMPATIBILITY.domains).sort(), [...DOMAINS].sort());
  const rows = Object.values(COMPATIBILITY.domains).flatMap((domain) => domain.tools);
  assert.deepEqual([...rows.map((row) => row.name), 'agentlink_bridge_status'].sort(), [...listed.keys()].sort());
  for (const row of [...rows, COMPATIBILITY.upper.status_tool]) {
    assert.deepEqual(row.inputSchema, listed.get(row.name).inputSchema, row.name);
    assert.deepEqual(row.annotations, listed.get(row.name).annotations, row.name);
    for (const example of row.examples ?? []) assert.ok(CASES.includes(example.split('/')[0]), example);
  }
  for (const domain of DOMAINS) {
    const { tools, tool_count: count } = COMPATIBILITY.domains[domain];
    assert.equal(tools.length, count);
    for (const contract of domainContracts(domain, McpServer).contracts) {
      if (contract.optional && notProvided(domain).includes(contract.domainName)) continue;
      const row = tools.find((tool) => tool.name === contract.publicName);
      assert.equal(row.required, contract.optional !== true, row.name);
      assert.deepEqual(row.optional_arguments ?? [], Object.keys(contract.optionalInputSchemas ?? {}), row.name);
    }
  }
});

// Smallest arguments a public input schema accepts.
function sampleArguments(schema) {
  const value = (node) => {
    if (node.anyOf) return value(node.anyOf[0]);
    if (node.enum) return node.enum[0];
    if (node.const !== undefined) return node.const;
    if (node.type === 'array') return Array.from({ length: node.minItems ?? 0 }, () => value(node.items ?? {}));
    if (node.type === 'integer' || node.type === 'number') return node.minimum ?? 1;
    if (node.type === 'boolean') return false;
    if (node.type === 'object') return sampleArguments(node);
    return /\{4\}-/.test(node.pattern ?? '') ? '2026-01-01' : '1'.repeat(Math.max(1, node.minLength ?? 1));
  };
  return Object.fromEntries((schema.required ?? []).map((name) => [name, value(schema.properties[name])]));
}

test('every domain tool passes unknown fields and blocked-use flags through unchanged', async (t) => {
  // Made-up field names: the upper server cannot know them, so dropping or rewriting any of them shows here.
  const flags = { decision_use_allowed: false, may_read_as_ok: false };
  const structuredContent = {
    ...flags,
    result: [{ ...flags, made_up_field: 'kept', made_up_null: null, made_up_list: [], made_up_parent: { ...flags, made_up_child: [{ ...flags, made_up_zero: 0 }] } }],
    made_up_top: { made_up_text: '원문 그대로', made_up_empty: '' },
    // tax_answer_practitioner_question accepts only this shape; tool names inside next_actions are the one thing the server rewrites.
    schema_version: 'practitioner-answer.v1', next_actions: [],
  };
  const reply = { content: [{ type: 'text', text: JSON.stringify(structuredContent) }], structuredContent, isError: false };
  const upper = await startUpper(t, replayEnv(t, Object.fromEntries(DOMAINS.map((domain) => [domain, { any_result: reply }]))).env);
  const tools = (await upper.tools()).filter((tool) => tool.name !== 'agentlink_bridge_status');
  for (const domain of DOMAINS) assert.ok(tools.some((tool) => BARE.has(tool.name) && tool.name.startsWith(`${domain === 'labor_hr' ? 'labor' : domain}_`)), domain);
  for (const tool of tools) assert.deepEqual(await upper.call(tool.name, sampleArguments(tool.inputSchema)), reply, tool.name);
});

test('the installed comparison notices a missing edition or missing evidence in S01', () => {
  const { about, responses } = read('S01', 'response.json');
  const compare = (change) => {
    const fixture = structuredClone(responses);
    change(fixture.S01a.structuredContent.result[0].versions, fixture);
    return differences(fixture, responses, [], compareOptions(about));
  };
  assert.deepEqual(compare(() => {}), []);
  const versions = 'S01a.structuredContent.result.0';
  assert.deepEqual(compare((list) => list.splice(1, 1)), [versions]);
  assert.deepEqual(compare((list) => { list[1].source_refs = []; }), [versions]);
  assert.deepEqual(compare((list) => { list[1].source_refs[0].candidate_evidence_ids = []; }), [versions]);
  assert.deepEqual(compare((list, fixture) => { fixture.S01b.structuredContent.result = []; }), ['S01b.structuredContent.result']);
});

test('compatibility.json agrees with the documents on commits, read-only marks and unchecked systems', () => {
  const file = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
  const [guide, readme] = [file('docs/CONSUMER_CONTRACT.md'), file('README.md')];
  const { core, domains, upper, runtime } = COMPATIBILITY;
  const row = (text, label) => text.split('\n').find((line) => line.startsWith(`| ${label} |`));
  const bundle = guide.slice(guide.indexOf('## 되돌리기'));
  const labels = { tax: '세무', rnd: '국가연구개발', subsidy: '보조금', labor_hr: '인사노무', pfv: 'PFV·펀드', funds: 'PFV·펀드', accounting: '회계·감사', disclosure: '공시', law: '법령', deal: '딜·기업법', nonprofit: '비영리·공공 감사', finance: '외국환', trade: '거래 규제' };
  // The guide and README give short commits, so the full value is checked by its prefix and form.
  const same = (text, commit) => { assert.match(commit, /^[0-9a-f]{40}$/); assert.ok(text?.includes(`\`${commit.slice(0, 7)}\``), `${commit}: ${text}`); };
  const current = (label) => row(bundle, label).split('|')[2];
  same(current('상위 서버'), upper.base_commit);
  same(current('Core'), core.commit);
  assert.ok(current('Core').includes(core.package_version));
  assert.ok(guide.includes(`archive ${core.commit.slice(0, 7)} packages/agentlink-processing`));
  assert.deepEqual(Object.keys(domains).sort(), Object.keys(labels).sort());
  for (const [domain, entry] of Object.entries(domains)) {
    same(current(labels[domain]), entry.commit);
    same(row(readme.slice(readme.indexOf('실제 도메인을 연결해 시험한 기준')), labels[domain]), entry.commit);
    if (domain !== 'tax') assert.ok(guide.includes(`archive ${entry.commit.slice(0, 7)} |`), `${domain}: install command`); // tax is a supplied wheel
    for (const tool of entry.tools) assert.equal(tool.read_only, tool.annotations.readOnlyHint, tool.name);
  }
  assert.deepEqual(Object.entries(domains).filter(([, entry]) => !entry.wheel_rebuild_reproducible).map(([domain]) => domain).sort(), ['labor_hr', 'tax']);
  assert.equal(runtime.windows, 'not_run');
  assert.match(row(guide, 'Windows'), /확인하지 않음/);
  assert.equal(runtime.linux, 'run');
  assert.ok(runtime.linux_checked.os.endsWith('x86_64'));
  assert.match(row(guide, 'Linux (x86_64)'), /확인함.*runtime\.linux_checked/);
});

test('fixtures carry no local path, address or key-like value', () => {
  for (const id of CASES) for (const file of ['request.json', 'response.json', 'expected.json']) {
    assert.doesNotMatch(readFileSync(join(ROOT, id, file), 'utf8'), /\/Users\/|\/home\/|\/private\/|[\w.]+@[\w-]+\.(com|kr|net)|(?:OC|api_?key|token)=/i, `${id}/${file}`);
  }
});
