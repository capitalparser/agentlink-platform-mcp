// The network server as a caller sees it, over replay children.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';
import test from 'node:test';
import { hostedArguments, HOSTED_WITHHELD } from '../../dist/domains/hosted.js';
import { SubsidyDomainClient } from '../../dist/domains/subsidy/bridge.js';
import { AccountBook, writePrivateJson } from '../../dist/http/accounts.js';
import { HttpMcpServer, MAX_BODY_BYTES, MAX_RUNNING_TOTAL } from '../../dist/http/server.js';
import { MAX_RUNNING_PER_DOMAIN, SharedDomains } from '../../dist/http/shared-domains.js';
import { MAX_RUNNING, Usage } from '../../dist/http/usage.js';
import { DOMAINS } from '../consumer/fixtures/contracts.mjs';
import { REPLAY_CHILD, replayEnv, startUpper } from '../consumer/fixtures/upper.mjs';
import { account, accountsFile, callTool, startHttp, tempDir } from './fixtures.mjs';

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
});

// A new tool that lists or exports everything has to be looked at before it is offered to other people.
test('tools whose name says list, export, search, find or history were each decided on', async (t) => {
  const http = await startHttp(t, { drafts: { toolset: 'all' } }, replayEnv(t, every()).env);
  const { tools } = await (await http.connect('drafts')).listTools();
  assert.deepEqual(names(tools).filter((name) => /_(list|export|search|find|queue|history)(_|$)/.test(name)).sort(), [
    'accounting_find_audit_compliance_rules', 'accounting_search_accounting_standards', 'accounting_search_external_audit_rules', 'deal_find_deal_rules', 'disclosure_search_disclosure_rules',
    'disclosure_search_disclosure_standards', 'disclosure_summarize_market_action_history',
    'finance_find_finance_rules', 'funds_list_audit_points', 'funds_list_impairment_indicators', 'funds_search_fund_rules', 'funds_search_fund_standards', 'funds_search_sources', 'labor_list_external_labor_sources',
    'labor_list_labor_hr_workflows', 'labor_search_rules', 'nonprofit_find_audit_duty_rule', 'pfv_search_sources', 'rnd_list_programs', 'rnd_search_agency_rules', 'rnd_search_rules', 'rnd_search_sources',
    'subsidy_list_programs', 'subsidy_query_edition_history', 'subsidy_search_agency_rules', 'subsidy_search_rules', 'subsidy_search_sources', 'tax_find_office', 'tax_list_form_guides',
    'tax_list_holidays', 'tax_list_workflows', 'tax_search_forms', 'tax_search_interpretations', 'tax_search_law', 'tax_search_rules',
    'tax_search_tribunal_cases', 'trade_find_trade_rules']); // public decisions that may be passed on with their source, so not narrowed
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
  assert.deepEqual(await sent('labor_search_rules', { query: '연차', limit: 10 }), { query: '연차', workplace_size: 'unknown', limit: 3 });
  assert.deepEqual(await sent('rnd_search_sources', { query: '정산', limit: 2 }), { query: '정산', limit: 2 });
  assert.deepEqual(await sent('subsidy_search_agency_rules', { query: '이월', limit: 30 }), { query: '이월', limit: 10 });
  assert.deepEqual(await sent('disclosure_search_disclosure_rules', { query: '유상증자', limit: 50 }), { query: '유상증자', limit: 3, offset: 0 });
  // One rule asked for by its number needs no words.
  assert.deepEqual(await sent('disclosure_search_disclosure_rules', { card_id: 'rule.x' }), { query: '', card_id: 'rule.x', limit: 3, offset: 0 });
  assert.equal((await ask('disclosure_search_disclosure_rules', { card_id: ' ' })).isError, true);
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
  const down = await client.callTool({ name: 'subsidy_get_rule', arguments: { card_id: 'x' } });
  assert.deepEqual([down.isError, down.structuredContent.error_code], [true, 'SUBSIDY_DOMAIN_UNAVAILABLE']);
  assert.match(down.content[0].text, /서버 쪽 문제.*없다는 뜻이 아닙니다/);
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
  const ask = async () => (await shared.views('all').taxDomainClient.initialize([])).state;
  assert.equal(await ask(), 'unavailable');
  assert.equal(await ask(), 'unavailable');
  assert.equal(attempts, 1);
  t.mock.timers.tick(30_000);
  assert.deepEqual(await Promise.all([ask(), ask()]), ['ready', 'ready']);
  assert.equal(attempts, 2);
});

test('while a domain is being connected again only the requests that need it wait', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  let state = 'unavailable';
  let finish;
  const status = () => ({ configured: true, state, verified_tool_names: [], verified_tool_count: 0 });
  const shared = new SharedDomains({ taxDomainClient: {
    initialize: async () => status(), refresh: () => new Promise((resolve) => { finish = () => { state = 'ready'; resolve(status()); }; }),
    getStatus: status, setStatusListener() {}, async close() {},
  } });
  const contracts = [{ domainName: 'health', publicName: 'tax_health' }];
  const ask = async (needed) => (await shared.views(needed).taxDomainClient.initialize(contracts)).state;
  assert.equal(await ask(), 'unavailable');
  t.mock.timers.tick(30_000);
  const asked = performance.now();
  assert.equal(await ask('subsidy_get_rule'), 'unavailable');
  assert.ok(performance.now() - asked < 2_000, 'a request for another domain does not wait');
  assert.equal(typeof finish, 'function', 'the attempt started without a request waiting for it');
  const waiting = [ask('tax_health'), ask('all'), shared.views().taxDomainClient.refresh(contracts).then(({ state }) => state)];
  await new Promise((resolve) => setTimeout(resolve, 20));
  finish();
  assert.deepEqual(await Promise.all(waiting), ['ready', 'ready', 'ready']);
});

test('one domain cannot fill the server, and when the server is full a tool call says so in words', async (t) => {
  const ids = ['aaa', 'bbb', 'ccc', 'ddd'];
  const http = await startHttp(t, Object.fromEntries([...ids, 'eee'].map((id) => [id, {}])), replayEnv(t, { subsidy: { hang: 'get_rule' }, rnd: { hang: 'get_rule' }, tax: {} }).env);
  const hangUp = new AbortController();
  const last = bearer(http.keys.eee);
  const hold = (name, from) => Array.from({ length: MAX_RUNNING_PER_DOMAIN }, (_, i) => from + i).map(async (i) => {
    // Sent again when it was turned away: a request of the test itself may have had the last place for a moment.
    while (!hangUp.signal.aborted) await http.post(callTool(name, { card_id: 'x' }), bearer(http.keys[ids[i % ids.length]]), { signal: hangUp.signal }).then(() => new Promise((resolve) => setTimeout(resolve, 50)), () => {});
  });
  const held = hold('subsidy_get_rule', 0);
  let busy;
  for (let i = 0; i < 100 && !busy?.result; i++) {
    busy = await (await http.post(callTool('subsidy_get_rule', { card_id: 'x' }), { ...last }, { signal: AbortSignal.timeout(500) }).catch(() => undefined))?.json();
  }
  assert.match(busy.result.content[0].text, /이 분야에 요청이 몰려/);
  assert.equal((await (await http.post(callTool('tax_health'), last)).json()).result.isError, false, 'another domain still answers');
  held.push(...hold('rnd_get_rule', MAX_RUNNING_PER_DOMAIN));
  const list = { jsonrpc: '2.0', id: 7, method: 'tools/list' };
  let full;
  for (let i = 0; i < 100 && full?.status !== 503; i++) { full = await http.post(list, last); await new Promise((resolve) => setTimeout(resolve, 50)); }
  assert.deepEqual([full.status, (await full.json()).id], [503, 7]);
  const call = await http.post(callTool('subsidy_get_rule', { card_id: 'x' }, 8), last);
  const answer = await call.json();
  assert.deepEqual([call.status, answer.id, answer.result.isError], [200, 8, true]);
  assert.match(answer.result.content[0].text, /서버가 바쁩니다/);
  hangUp.abort();
  await Promise.all(held);
});

test('a request cut off while it is sent is not logged as answered', async (t) => {
  const http = await startHttp(t, { one: {} }, replayEnv(t, { tax: {} }).env);
  const req = request(http.url, { method: 'POST', headers: { ...bearer(http.keys.one), 'content-length': '500' } });
  req.on('error', () => {});
  req.write('{"jsonrpc"');
  await new Promise((resolve) => setTimeout(resolve, 200));
  req.destroy();
  for (let i = 0; i < 50 && !http.log.length; i++) await new Promise((resolve) => setTimeout(resolve, 50));
  const { status, refused } = JSON.parse(http.log[0]);
  assert.deepEqual([status, refused], [499, 'aborted']);
});

test('a tool call whose caller hung up is not logged as answered', async (t) => {
  const dir = tempDir(t);
  writePrivateJson(join(dir, 'accounts.json'), accountsFile(account('one', 'k1')));
  writePrivateJson(join(dir, 'child.json'), { hang: 'get_rule' });
  const log = [];
  const server = new HttpMcpServer({
    accounts: new AccountBook(join(dir, 'accounts.json')), usage: new Usage(undefined), allowedHosts: ['127.0.0.1'], log: (line) => log.push(line),
    domains: { subsidyDomainClient: new SubsidyDomainClient({ command: process.execPath, args: [REPLAY_CHILD, 'subsidy', join(dir, 'child.json')], timeoutMs: 3_000 }) },
  });
  t.after(() => server.close());
  await server.start();
  await new Promise((resolve) => server.http.listen(0, '127.0.0.1', resolve));
  const req = request({ host: '127.0.0.1', port: server.http.address().port, path: '/mcp', method: 'POST', headers: { ...bearer('k1'), 'content-type': 'application/json', accept: 'application/json, text/event-stream' } });
  req.on('error', () => {});
  req.end(JSON.stringify(callTool('subsidy_get_rule', { card_id: 'x' })));
  await new Promise((resolve) => setTimeout(resolve, 700));
  req.destroy();
  for (let i = 0; i < 100 && !log.length; i++) await new Promise((resolve) => setTimeout(resolve, 50));
  const { status, refused, tool } = log[0];
  assert.deepEqual([status, refused, tool], [499, 'aborted', 'subsidy_get_rule']);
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
