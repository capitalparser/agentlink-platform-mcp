// The written `answer` and the `detail` input, for every domain with stand-in children.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { DOMAINS, domainContracts } from './fixtures/contracts.mjs';

// The accounting, disclosure, law, deal and nonprofit tools have one result size, so they do not take `detail`.
const WITH_DETAIL = DOMAINS.filter((domain) => domainContracts(domain, McpServer).contracts.some((contract) => contract.optionalInputSchemas?.detail));
import { replayEnv, startUpper } from './fixtures/upper.mjs';

const PRACTITIONER = 'tax_answer_practitioner_question';
const all = (config) => Object.fromEntries(DOMAINS.map((domain) => [domain, config]));
const domainTools = async (upper) => (await upper.tools()).filter((tool) => tool.name !== 'agentlink_bridge_status');
const json = (structuredContent) => ({ content: [{ type: 'text', text: JSON.stringify(structuredContent) }], structuredContent, isError: false });

// Smallest arguments a public input schema accepts.
function sample(schema) {
  const value = (node) => {
    if (node.anyOf) return value(node.anyOf[0]);
    if (node.enum) return node.enum[0];
    if (node.const !== undefined) return node.const;
    if (node.type === 'array') return Array.from({ length: node.minItems ?? 0 }, () => value(node.items ?? {}));
    if (node.type === 'integer' || node.type === 'number') return node.minimum ?? 1;
    if (node.type === 'boolean') return false;
    if (node.type === 'object') return sample(node);
    return /\{4\}-/.test(node.pattern ?? '') ? '2026-01-01' : '1'.repeat(Math.max(1, node.minLength ?? 1));
  };
  return Object.fromEntries((schema.required ?? []).map((name) => [name, value(schema.properties[name])]));
}

test('a failed answer passes through every tool unchanged', async (t) => {
  const reply = json({ answer: { failed: true, made_up_text: '결론을 만들지 못했습니다.' }, decision_use_allowed: false,
    schema_version: 'practitioner-answer.v1', next_actions: [] });
  const upper = await startUpper(t, replayEnv(t, all({ any_result: reply })).env);
  for (const tool of await domainTools(upper)) assert.deepEqual(await upper.call(tool.name, sample(tool.inputSchema)), reply, tool.name);
});

test('detail reaches the domain, and a short result whose text is not JSON comes back unchanged', async (t) => {
  const reply = { content: [{ type: 'text', text: '**결론** 확인할 것이 1건 있습니다.\n\n- 다음 할 일' }],
    structuredContent: { answer: { made_up_text: '확인할 것이 1건 있습니다.' }, made_up_state: 'open' }, isError: false };
  const [echo, short] = await Promise.all([
    startUpper(t, replayEnv(t, all({})).env), startUpper(t, replayEnv(t, all({ any_result: reply })).env)]);
  const tools = (await domainTools(echo)).filter((tool) => 'detail' in tool.inputSchema.properties);
  assert.ok(tools.length > 80);
  for (const { name, inputSchema } of tools) {
    for (const detail of ['full', 'summary']) {
      const { structuredContent } = await echo.call(name, { ...sample(inputSchema), detail });
      assert.equal(structuredContent.arguments.detail, detail, name);
    }
    assert.equal('detail' in (await echo.call(name, sample(inputSchema))).structuredContent.arguments, false, name);
    assert.deepEqual(await short.call(name, { ...sample(inputSchema), detail: 'summary' }), reply, name);
    assert.equal((await echo.call(name, { ...sample(inputSchema), detail: 'other' })).isError, true, name);
  }
});

test('an older domain without detail is used as before: full is left out, summary is refused', async (t) => {
  const upper = await startUpper(t, replayEnv(t, all({ no_options: true })).env);
  const status = await upper.status();
  for (const domain of DOMAINS) assert.equal(status[domain].state, 'ready', domain);
  for (const { name, inputSchema } of (await domainTools(upper)).filter((tool) => 'detail' in tool.inputSchema.properties)) {
    const args = sample(inputSchema);
    const plain = await upper.call(name, args);
    assert.notEqual(plain.isError, true, name);
    assert.deepEqual(await upper.call(name, { ...args, detail: 'full' }), plain, name);
    const refused = await upper.call(name, { ...args, detail: 'summary' });
    assert.equal(refused.isError, true, name);
    assert.match(refused.structuredContent.error_code, /_DOMAIN_OPTION_UNSUPPORTED$/, name);
  }
});

test('detail is known per tool: one tool that takes it does not speak for the next one', async (t) => {
  const configs = Object.fromEntries(WITH_DETAIL.map((domain) => {
    const takes = domainContracts(domain, McpServer).contracts.filter((contract) => contract.optionalInputSchemas?.detail);
    return [domain, { options_only: [takes[0].domainName] }];
  }));
  const upper = await startUpper(t, replayEnv(t, configs).env);
  const tools = new Map((await domainTools(upper)).map((tool) => [tool.name, tool]));
  for (const domain of WITH_DETAIL) {
    const [first, second] = domainContracts(domain, McpServer).contracts.filter((contract) => contract.optionalInputSchemas?.detail).map((contract) => contract.publicName);
    const ask = (name) => upper.call(name, { ...sample(tools.get(name).inputSchema), detail: 'summary' });
    assert.equal((await ask(first)).structuredContent.arguments.detail, 'summary', first);
    assert.match((await ask(second)).structuredContent.error_code, /_DOMAIN_OPTION_UNSUPPORTED$/, second);
  }
});

test('after a reconnect the new child decides: detail starts or stops being forwarded', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'answers-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  await Promise.all(WITH_DETAIL.map(async (domain) => {
    const flag = join(dir, domain);
    const [crash, used] = domainContracts(domain, McpServer).contracts.filter((contract) => contract.optionalInputSchemas?.detail);
    const upper = await startUpper(t, replayEnv(t, { [domain]: { options_file: flag, crash: crash.domainName } }).env);
    const tools = new Map((await domainTools(upper)).map((tool) => [tool.name, tool]));
    const [crashArgs, args] = [crash, used].map((contract) => sample(tools.get(contract.publicName).inputSchema));
    const ask = () => upper.call(used.publicName, { ...args, detail: 'summary' });
    const restart = async () => {
      assert.equal((await upper.call(crash.publicName, crashArgs)).isError, true, crash.publicName);
      assert.equal((await upper.status({ refresh: true }))[domain].state, 'ready', domain);
    };
    assert.match((await ask()).structuredContent.error_code, /_DOMAIN_OPTION_UNSUPPORTED$/, domain);
    writeFileSync(flag, '');
    await restart();
    assert.equal((await ask()).structuredContent.arguments?.detail, 'summary', `${domain}: a newer child after the restart`);
    rmSync(flag);
    await restart();
    assert.match((await ask()).structuredContent.error_code, /_DOMAIN_OPTION_UNSUPPORTED$/, `${domain}: an older child after the restart`);
  }));
});

test('detail null is an input error with a newer and an older child', async (t) => {
  const uppers = await Promise.all([{}, { no_options: true }].map((config) => startUpper(t, replayEnv(t, all(config)).env)));
  for (const upper of uppers) {
    for (const { name, inputSchema } of (await domainTools(upper)).filter((tool) => 'detail' in tool.inputSchema.properties)) {
      const { isError, content } = await upper.call(name, { ...sample(inputSchema), detail: null });
      assert.equal(isError, true, name);
      assert.match(content[0].text, /validation error/i, name);
    }
  }
});

test('the practitioner answer may carry an `answer` object, but text other than the data is still an error', async (t) => {
  const answer = { failed: true, made_up_text: '결론을 만들지 못했습니다.' };
  const packet = { answer, schema_version: 'practitioner-answer.v1', next_actions: [] };
  const short = { error: 'invalid_input', field: 'matter' };
  const text = (value, data) => ({ ...json(data), content: [{ type: 'text', text: JSON.stringify(value) }] });
  const missing = { status: 'credential_missing', provider: 'law_go_kr_oc' };
  const accepted = { packet: json(packet), 'short reply': json(short), 'no credential': json(missing) };
  const refused = {
    'other answer in the text': text({ ...packet, answer: { ...answer, failed: false } }, packet),
    'answer only in the text': text(packet, { ...packet, answer: undefined }),
    'answer only in the data': text({ ...packet, answer: undefined }, packet),
    'short reply, answer only in the data': text(short, { answer, ...short }),
    // An error has no written answer: one that says there is no problem must not pass.
    'short reply with an answer': json({ answer, ...short }),
    'short reply with a false answer': json({ ...short, answer: { made_up_text: '결론: 이상이 없습니다.' } }),
    'no credential with an answer': json({ answer, ...missing }),
    'short reply with an answer that is not an object': json({ answer: '결론', ...short }),
  };
  const check = async (label, reply, ok) => {
    const upper = await startUpper(t, replayEnv(t, { tax: { any_result: reply } }).env);
    const result = await upper.call(PRACTITIONER, { matter: {} });
    if (ok) assert.deepEqual(result.structuredContent, reply.structuredContent, label);
    else {
      assert.equal(result.isError, true, label);
      assert.match(result.structuredContent.error_code, /^TAX_DOMAIN_/, label);
      assert.ok(!JSON.stringify(result).includes('결론'), label);
    }
  };
  await Promise.all([...Object.entries(accepted).map(([label, reply]) => check(label, reply, true)),
    ...Object.entries(refused).map(([label, reply]) => check(label, reply, false))]);
});
