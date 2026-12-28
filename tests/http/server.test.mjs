// The network server as a caller sees it, over replay children.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import test from 'node:test';
import { hostedArguments, HOSTED_WITHHELD } from '../../dist/domains/hosted.js';
import { MAX_BODY_BYTES } from '../../dist/http/server.js';
import { SharedDomains } from '../../dist/http/shared-domains.js';
import { MAX_RUNNING } from '../../dist/http/usage.js';
import { DOMAINS } from '../consumer/fixtures/contracts.mjs';
import { replayEnv, startUpper } from '../consumer/fixtures/upper.mjs';
import { callTool, startHttp } from './fixtures.mjs';

const every = (config = {}) => Object.fromEntries(DOMAINS.map((domain) => [domain, config]));
const names = (tools) => tools.map(({ name }) => name).sort();
const init = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'x', version: '0' } } };
const bearer = (key) => ({ authorization: `Bearer ${key}` });

test('each account sees its tools: the local list without the withheld ones', async (t) => {
  const { env } = replayEnv(t, every());
  const http = await startHttp(t, { guides: {}, drafts: { toolset: 'all' } }, { ...env, AGENTLINK_DEMO_TOOLS: '1' });
  const guides = await http.connect('guides');
  const drafts = await http.connect('drafts');
  const [guideTools, allTools] = [(await guides.listTools()).tools, (await drafts.listTools()).tools];
  for (const [toolset, tools] of [['guide', guideTools], ['all', allTools]]) {
    const local = await (await startUpper(t, { ...env, AGENTLINK_TOOLSET: toolset })).tools();
    assert.deepEqual(names(tools), names(local).filter((name) => !HOSTED_WITHHELD.has(name)), toolset);
  }
  for (const name of HOSTED_WITHHELD) {
    const answer = await drafts.callTool({ name, arguments: {} });
    assert.equal(answer.isError, true);
    assert.match(answer.content[0].text, /not found/);
  }
  // Nothing tells a remote user to set a variable, or to use a tool that is not there.
  const texts = JSON.stringify([guideTools, allTools, guides.getInstructions(), drafts.getInstructions(),
    (await guides.callTool({ name: 'agentlink_bridge_status', arguments: {} })).structuredContent]);
  assert.ok(!texts.includes('AGENTLINK_'));
  for (const name of HOSTED_WITHHELD) assert.ok(!texts.includes(name), name);
  assert.match(guides.getInstructions(), /이 계정에서 쓸 수 없습니다/);
  // Official texts are looked up elsewhere, and both accounts are told where. Checking citations stays here.
  for (const client of [guides, drafts]) assert.ok(client.getInstructions().includes('https://www.law.go.kr/lawmcp'));
  for (const tools of [guideTools, allTools]) assert.ok(names(tools).includes('tax_verify_citations'));
});

// A new tool that lists or exports everything has to be looked at before it is offered to other people.
test('tools whose name says list, export, search or history were each decided on', async (t) => {
  const http = await startHttp(t, { drafts: { toolset: 'all' } }, replayEnv(t, every()).env);
  const { tools } = await (await http.connect('drafts')).listTools();
  assert.deepEqual(names(tools).filter((name) => /_(list|export|search|queue|history)(_|$)/.test(name)), [
    'funds_list_audit_points', 'funds_list_impairment_indicators', 'funds_search_sources', 'labor_list_external_labor_sources',
    'labor_list_labor_hr_workflows', 'pfv_search_sources', 'rnd_list_programs', 'rnd_search_rules', 'rnd_search_sources',
    'subsidy_list_programs', 'subsidy_query_edition_history', 'subsidy_search_rules', 'subsidy_search_sources', 'tax_list_form_guides',
    'tax_list_holidays', 'tax_list_workflows', 'tax_search_rules']);
});

test('a search needs words and gives a few results; other tools are passed on unchanged', async (t) => {
  const http = await startHttp(t, { one: {} }, replayEnv(t, every()).env);
  const client = await http.connect('one');
  const ask = (name, args) => client.callTool({ name, arguments: args });
  for (const args of [{}, { limit: 100 }, { query: ' ' }, { query: '가' }, { query: '%%' }, { query: '. *' }]) {
    const refused = await ask('subsidy_search_rules', args);
    assert.equal(refused.isError, true, JSON.stringify(args));
    assert.match(refused.content[0].text, /2글자 이상/);
  }
  const sent = async (name, args) => (await ask(name, args)).structuredContent.arguments;
  assert.deepEqual(await sent('subsidy_search_rules', { query: '정산', limit: 100 }), { query: '정산', limit: 3 });
  assert.deepEqual(await sent('rnd_search_rules', { query: '정산' }), { query: '정산', limit: 3 });
  assert.deepEqual(await sent('tax_search_rules', { query: '접대비' }), { query: '접대비', limit: 3 });
  assert.deepEqual(await sent('rnd_search_sources', { query: '정산', limit: 2 }), { query: '정산', limit: 2 });
  assert.deepEqual(await sent('subsidy_get_rule', { card_id: 'x' }), { card_id: 'x' });
});

test('without a usable key nothing is answered, and a key can be turned off while running', async (t) => {
  const http = await startHttp(t, { one: {}, off: { disabled: true } }, replayEnv(t, { tax: {} }).env);
  for (const headers of [{}, bearer('nope'), bearer(http.keys.off), { authorization: `Basic ${http.keys.one}` }, { authorization: http.keys.one }]) {
    const answer = await http.post(init, headers);
    assert.equal(answer.status, 401);
    assert.equal(answer.headers.get('www-authenticate'), 'Bearer');
  }
  assert.equal((await http.post(init, bearer(http.keys.one))).status, 200);
  http.write({ one: { disabled: true } });
  assert.equal((await http.post(init, bearer(http.keys.one))).status, 401);
});

test('requests that are not one MCP message from an allowed place are refused', async (t) => {
  const http = await startHttp(t, { one: {} }, { ...replayEnv(t, { tax: {} }).env, AGENTLINK_HTTP_ALLOWED_ORIGINS: 'https://app.example' });
  const key = bearer(http.keys.one);
  assert.equal((await http.post(init, { ...key, origin: 'https://evil.example' })).status, 403);
  assert.equal((await http.post(init, { ...key, origin: 'https://app.example' })).status, 200);
  assert.equal((await http.post('{', key)).status, 400);
  assert.equal((await http.post([init, init], key)).status, 400);
  assert.equal((await http.post('"x"', key)).status, 400);
  assert.equal((await fetch(http.url, { headers: key })).status, 405);
  assert.equal((await fetch(http.url.replace('/mcp', '/other'), { headers: key })).status, 404);
  const large = await http.post(' '.repeat(MAX_BODY_BYTES + 1), key).then(({ status }) => status, () => 'closed');
  assert.ok(large === 413 || large === 'closed');
  // The size is also counted while reading, when the caller does not say it first.
  const chunked = await new Promise((resolve) => {
    const req = request(http.url, { method: 'POST', headers: key }, (res) => { res.resume(); resolve(res.statusCode); });
    req.on('error', () => resolve('closed'));
    for (let i = 0; i < 20; i++) req.write(Buffer.alloc(65_536, 32));
    req.end();
  });
  assert.ok(chunked === 413 || chunked === 'closed');
  const wrongHost = await new Promise((resolve) => {
    const req = request(http.url, { method: 'POST', headers: { ...key, host: 'evil.example' } }, (res) => { res.resume(); resolve(res.statusCode); });
    req.end(JSON.stringify(init));
  });
  assert.equal(wrongHost, 403);
  assert.deepEqual(await (await fetch(http.url.replace('/mcp', '/healthz'))).json(), { status: 'ok' });
  assert.equal((await http.post(init, key)).status, 200, 'still serving');
});

test('over the day limit a tool call says so in words, one account does not use up another, and the count is saved', async (t) => {
  const http = await startHttp(t, { one: { per_day: 2 }, two: { per_day: 2 } }, replayEnv(t, { tax: {} }).env);
  const [one, two] = [await http.connect('one'), await http.connect('two')];
  const ask = (client) => client.callTool({ name: 'tax_health', arguments: {} });
  assert.equal((await ask(one)).isError, false);
  assert.equal((await ask(one)).isError, false);
  const over = await ask(one);
  assert.equal(over.isError, true);
  assert.match(over.content[0].text, /오늘 쓸 수 있는 횟수.*없다는 뜻이 아닙니다/);
  assert.equal((await one.listTools()).tools.length > 1, true);
  assert.equal((await ask(two)).isError, false);
  await http.stop();
  assert.deepEqual(JSON.parse(readFileSync(http.usagePath, 'utf8')).calls, { one: 2, two: 1 });
});

test('over the minute limit other messages get 429 with a time to wait', async (t) => {
  const http = await startHttp(t, { one: { per_minute: 1 } }, replayEnv(t, { tax: {} }).env);
  const key = bearer(http.keys.one);
  assert.equal((await http.post(init, key)).status, 200);
  const refused = await http.post(init, key);
  assert.equal(refused.status, 429);
  assert.ok(Number(refused.headers.get('retry-after')) >= 1);
  const call = await http.post(callTool('tax_health', {}, 7), key);
  assert.deepEqual([call.status, (await call.json()).id], [200, 7]);
});

test('answers of requests running together go to the one who asked', async (t) => {
  const http = await startHttp(t, { one: { per_minute: 500 }, two: { per_minute: 500 } }, replayEnv(t, { subsidy: {} }).env);
  const ask = async (id, n) => (await (await http.post(callTool('subsidy_get_rule', { card_id: `${id}-${n}` }, 1), bearer(http.keys[id]))).json()).result.structuredContent.arguments.card_id;
  const wanted = [0, 1, 2, 3, 4, 5].flatMap((n) => [['one', n], ['two', n]]);
  assert.deepEqual(await Promise.all(wanted.map(([id, n]) => ask(id, n))), wanted.map(([id, n]) => `${id}-${n}`));
});

test('the log has no key, argument, answer or made-up name', async (t) => {
  const http = await startHttp(t, { one: {} }, replayEnv(t, { subsidy: {} }).env);
  const key = bearer(http.keys.one);
  await http.post(callTool('subsidy_get_rule', { card_id: 'SECRET-ARG' }), key);
  await http.post(callTool('SECRET-TOOL'), key);
  await http.post({ jsonrpc: '2.0', id: 1, method: 'SECRET-METHOD' }, key);
  await http.post(init, bearer('SECRET-KEY'));
  await http.stop();
  const text = http.log.join('\n') + http.stderr;
  assert.ok(!text.includes('SECRET') && !text.includes(http.keys.one));
  const lines = http.log.map((line) => JSON.parse(line));
  assert.deepEqual(lines.map(({ account, method, tool, status, refused }) => [account, method, tool, status, refused]), [
    ['one', 'tools/call', 'subsidy_get_rule', 200, undefined], ['one', 'tools/call', 'unknown', 200, undefined],
    ['one', 'other', undefined, 200, undefined], [undefined, undefined, undefined, 401, 'key']]);
});

test('a domain that stops does not stop the server or the other domains', async (t) => {
  const http = await startHttp(t, { one: {} }, replayEnv(t, { subsidy: { crash: 'get_rule' }, rnd: {} }).env);
  const client = await http.connect('one');
  assert.equal((await client.callTool({ name: 'subsidy_get_rule', arguments: { card_id: 'x' } })).isError, true);
  assert.equal((await client.callTool({ name: 'rnd_get_rule', arguments: { card_id: 'x' } })).isError, false);
  // Within the pause before the next attempt the domain is shown as down, not left out.
  const { structuredContent } = await client.callTool({ name: 'agentlink_bridge_status', arguments: {} });
  assert.deepEqual([structuredContent.subsidy.state, structuredContent.rnd.state], ['unavailable', 'ready']);
});

test('a domain that is down is tried again after a pause, once for all waiting requests', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  let state = 'unavailable';
  let attempts = 0;
  const status = () => ({ configured: true, state, verified_tool_names: [], verified_tool_count: 0 });
  const connect = async () => { attempts += 1; return status(); };
  const shared = new SharedDomains({ taxDomainClient: {
    initialize: connect, refresh: async () => { state = 'ready'; return connect(); }, getStatus: status, setStatusListener() {}, async close() {},
  } });
  const ask = async () => (await shared.views().taxDomainClient.initialize([])).state;
  assert.equal(await ask(), 'unavailable');
  assert.equal(await ask(), 'unavailable');
  assert.equal(attempts, 1);
  t.mock.timers.tick(30_000);
  assert.deepEqual(await Promise.all([ask(), ask()]), ['ready', 'ready']);
  assert.equal(attempts, 2);
});

test('input a domain program could not parse is refused at once', () => {
  const nested = (depth) => (depth ? [nested(depth - 1)] : 'x');
  for (const args of [{ question: '\ud800부가세' }, { matter: { '\udc00': 1 } }, { matter: nested(5_000) }]) {
    assert.match(hostedArguments('tax_route_question', args).refused.content[0].text, /읽을 수 없습니다/);
  }
  const fine = { question: '부가세 😀', matter: nested(20), n: null };
  assert.deepEqual(hostedArguments('tax_route_question', fine), { args: fine });
});

test('callers who hang up give their places back', async (t) => {
  const http = await startHttp(t, { one: { per_minute: 500 } }, replayEnv(t, { subsidy: {} }).env);
  const headers = { ...bearer(http.keys.one), 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
  await Promise.all(Array.from({ length: 3 * MAX_RUNNING }, (_, i) => new Promise((resolve) => {
    const req = request(http.url, { method: 'POST', headers });
    req.on('error', () => {});
    req.on('close', resolve);
    req.end(JSON.stringify(callTool('subsidy_get_rule', { card_id: 'x' })));
    setTimeout(() => req.destroy(), i % 6);
  })));
  const ask = async () => (await (await http.post(callTool('subsidy_get_rule', { card_id: 'x' }), headers)).json()).result.isError;
  // The last ones may still be finishing; a lost place would never come back.
  for (let i = 0; i < 50 && await ask(); i++) await new Promise((resolve) => setTimeout(resolve, 100));
  assert.deepEqual(await Promise.all(Array.from({ length: MAX_RUNNING }, ask)), Array(MAX_RUNNING).fill(false));
});
