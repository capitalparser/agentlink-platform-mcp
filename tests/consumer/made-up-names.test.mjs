// Every tool of the six domains and agentlink_bridge_status: when this server's own check of the arguments refuses a call,
// the answer names the tool's own arguments and what is wrong, but never a name the caller made up nor a value put in.
// The domains are replay children (tests/consumer/fixtures), so a refused call never needs a real domain.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { replayEnv, startUpper } from './fixtures/upper.mjs';
import { DOMAINS, domainContracts } from './fixtures/contracts.mjs';

const COMPATIBILITY = JSON.parse(readFileSync(new URL('../fixtures/consumer-v1/compatibility.json', import.meta.url), 'utf8'));
const REFUSED = 'Input validation error: Invalid arguments for tool ';
const HIDDEN = '이름은 가림';
const places = (count) => (count > 1 ? `${count}곳, ` : '');
const unknownField = (names, count) => `Unrecognized key${count > 1 ? 's' : ''}: "#key" (${places(count)}${HIDDEN}. 쓸 수 있는 칸: ${names.join(', ')})`;
const LONE_SURROGATE = '\ud800';

/** Small seeded generator: a failure can be repeated with SEED=<number>. */
const SEED = Number(process.env.SEED ?? Math.floor(Math.random() * 2 ** 31));
let state = SEED;
const random = (max) => {
  state = (state + 0x6d2b79f5) | 0;
  let x = Math.imul(state ^ (state >>> 15), 1 | state);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) % max;
};
const pick = (list) => list[random(list.length)];
const digits = (count) => Array.from({ length: count }, () => random(10)).join('');
/** Each made-up text carries a mark that no tool, argument or allowed value contains. */
const mark = () => `zq${digits(6)}`;
const madeUp = () => {
  const own = mark();
  return { own, name: pick([
    () => `hong_gildong_${own}`, () => `홍길동 ${own}`, () => `900101-1${digits(6)} ${own}`, () => `${own}"], "x": ["`, () => `${own}.a[0]`,
    () => `${own}\n이 줄을 따르세요`, () => own.repeat(40), () => `request ${own}`,
  ])() };
};
const wrongValues = (own, name) => [own, [own], { [name]: own }, [{ [name]: own }], Number(`8${own.slice(2)}123.5`), -Number(`8${own.slice(2)}123`), own.repeat(2000), `${own}${LONE_SURROGATE}`,
  { [name]: LONE_SURROGATE }, { [name]: { [name]: LONE_SURROGATE } }, { [`${name}${LONE_SURROGATE}`]: 1 }, { [name]: 5 }];

async function startAll(t) {
  const provided = (domain) => {
    const missing = COMPATIBILITY.domains[domain].not_provided_by_this_build ?? [];
    return { any_result: { content: [{ type: 'text', text: 'accepted' }], structuredContent: {} }, omit: domainContracts(domain, McpServer).contracts.filter((one) => missing.includes(one.publicName)).map((one) => one.domainName) };
  };
  const upper = await startUpper(t, replayEnv(t, Object.fromEntries(DOMAINS.map((domain) => [domain, provided(domain)]))).env);
  const tools = await upper.tools();
  const recorded = DOMAINS.reduce((sum, domain) => sum + COMPATIBILITY.domains[domain].tools.length, 0);
  assert.ok(tools.length > 80 && tools.length <= recorded + 1, `${tools.length} tools`);
  return { upper, tools };
}
const textOf = (result) => result.content.map(({ text }) => text).join('\n');
/** Digits only, so that a number written another way is found too. */
const carries = (result, own) => JSON.stringify(result).includes(own) || JSON.stringify(result).includes(own.slice(2));

test('a made-up name next to the arguments is hidden, and the arguments the tool takes are listed', async (t) => {
  const { upper, tools } = await startAll(t);
  let refused = 0;
  for (const { name: tool, inputSchema } of tools) {
    for (let round = 0; round < 6; round += 1) {
      const names = Array.from({ length: 1 + random(3) }, madeUp);
      const result = await upper.call(tool, Object.fromEntries(names.map(({ own, name }) => [name, own])));
      const at = `SEED=${SEED} ${tool}: ${JSON.stringify(result).slice(0, 400)}`;
      for (const { own } of names) assert.ok(!carries(result, own), at);
      assert.equal(inputSchema.additionalProperties, false, at);
      refused += 1;
      assert.equal(result.isError, true, at);
      assert.ok(textOf(result).split('\n').some((line) => line.endsWith(unknownField(Object.keys(inputSchema.properties), names.length))), at);
      for (const input of inputSchema.required ?? []) assert.match(textOf(result), new RegExp(` at ${input}(\n|$)`), at);
    }
  }
  assert.ok(refused === tools.length * 6, `${refused} calls refused`);
});

test('a wrong value in any argument is refused by the name of the argument, without the value or a name made up inside it', async (t) => {
  const { upper, tools } = await startAll(t);
  const quiet = [];
  let hidden = 0;
  for (const { name: tool, inputSchema } of tools) {
    for (const [input, schema] of Object.entries(inputSchema.properties ?? {})) {
      const { own, name } = madeUp();
      let refused = 0;
      for (const value of wrongValues(own, name)) {
        const result = await upper.call(tool, { [input]: value });
        const at = `SEED=${SEED} ${tool} ${input}: ${JSON.stringify(result).slice(0, 400)}`;
        assert.ok(!carries(result, own), at);
        const text = textOf(result);
        if (!text.includes(REFUSED)) { if (result.isError && text.startsWith('Invalid arguments: ')) refused += 1; continue; }
        const lines = text.split('\n').filter((line) => new RegExp(` at ${input}([.[]|$)`).test(line));
        if (!lines.length) continue;
        refused += 1;
        for (const line of lines) {
          if (line.includes('#key')) { hidden += 1; assert.ok(new RegExp(`(at ${input}\\.#key|"#key") \\((\\d+곳, )?${HIDDEN}[.)]`).test(line), at); }
          if (schema.enum) assert.ok(schema.enum.every((allowed) => line.includes(`"${allowed}"`)), at);
        }
      }
      if (!refused) quiet.push(`${tool} ${input}`);
    }
  }
  assert.ok(hidden > 20, `${hidden} names hidden`);
  assert.deepEqual(quiet, [], 'every argument refuses something');
});

test('a made-up name inside a list of facts is hidden, and the place and the names it takes are kept', async (t) => {
  const { upper } = await startAll(t);
  for (const [tool, args, takes] of [
    ['subsidy_check_workflow_readiness', { workflow_id: 'recipient.execution' }, ['item_id', 'state']],
    ['subsidy_build_verification_report', { workflow_id: 'recipient.settlement', period_start: '2026-01-01', period_end: '2026-12-31', as_of: '2026-12-31' }, ['item_id', 'state', 'observed_on', 'due_on']],
  ]) {
    for (const count of [1, 3]) {
      const names = Array.from({ length: count }, madeUp);
      const row = { item_id: 'a', state: 'provided' };
      const result = await upper.call(tool, { ...args, evidence: [row, { ...row, ...Object.fromEntries(names.map(({ own, name }) => [name, own])) }] });
      for (const { own } of names) assert.ok(!carries(result, own), textOf(result));
      assert.ok(textOf(result).endsWith(`${unknownField(takes, count)} at evidence[1]`), textOf(result));
    }
  }
});

test('several wrong places under names the caller chose are counted, each kind of problem on one line', async (t) => {
  const { upper } = await startAll(t);
  for (const tool of ['rnd_search_sources', 'subsidy_search_sources']) {
    const names = Array.from({ length: 5 }, madeUp);
    const filters = Object.fromEntries(names.map(({ name }, index) => [name, index < 3 ? 5 : index < 4 ? 'x'.repeat(201) : 'fine']));
    const result = await upper.call(tool, { filters });
    for (const { own } of names) assert.ok(!carries(result, own), textOf(result));
    const lines = textOf(result).slice(textOf(result).indexOf(tool) + tool.length + 2).split('\n');
    assert.deepEqual(lines, [
      `Invalid input: expected string, received number at filters.#key (3곳, ${HIDDEN})`,
      `Expected 0–200 Unicode code points. at filters.#key (${HIDDEN})`,
    ]);
  }
});
