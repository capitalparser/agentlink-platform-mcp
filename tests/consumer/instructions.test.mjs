// The instructions a client gets in the initialize result: they are there, short, and name only tools it can call.
import test from 'node:test';
import assert from 'node:assert/strict';
import { replayEnv, startUpper } from './fixtures/upper.mjs';
import { DOMAINS } from './fixtures/contracts.mjs';
import { DOMAIN_REGISTRY } from '../../dist/domains/registry.js';
import { GUIDANCE_MAX_CHARS, INSTRUCTIONS_MAX_CHARS, serverInstructions } from '../../dist/domains/instructions.js';

const chars = (text) => [...text].length;
const PLANNED_DOMAINS = 12;
const TURN_ON = 'AGENTLINK_TOOLSET=all';
const every = Object.fromEntries(DOMAINS.map((domain) => [domain, {}]));

test('the default server tells the client how to use it, naming only tools it lists', async (t) => {
  const upper = await startUpper(t, { ...replayEnv(t, every).env, AGENTLINK_TOOLSET: undefined });
  const text = upper.client.getInstructions();
  assert.ok(text, 'initialize carries instructions');
  assert.ok(chars(text) <= INSTRUCTIONS_MAX_CHARS);
  const listed = new Set((await upper.tools()).map((tool) => tool.name));
  const named = text.match(/\b(?:tax|subsidy|rnd|pfv|funds|labor|agentlink)_[a-z_]+/g);
  for (const name of named) assert.ok(listed.has(name), `${name} is named but not listed`);
  for (const { guidance } of DOMAIN_REGISTRY) assert.ok(text.includes(guidance));
  assert.ok(text.includes(TURN_ON));
  // What an answer must keep: its source, its link, how far it was checked, and that "not found" is not "does not exist".
  for (const part of ['웹 검색으로 답하기 전에', '근거 조문', '원문 링크는 그대로', '확인 상태', '곧 시행될 개정이 있는지 웹 검색으로도 확인', '법에 없다는 뜻이 아닙니다', '도구가 정하지 않습니다']) assert.ok(text.includes(part), part);
});

test('only the domains the server was set up with are described, and turned-on draft tools are not called off', async (t) => {
  const upper = await startUpper(t, { ...replayEnv(t, { rnd: {} }).env, AGENTLINK_TOOLSET: 'all' });
  const text = upper.client.getInstructions();
  assert.ok(text.includes('rnd_search_rules') && text.includes('tax_route_question'), 'tax is always on');
  assert.ok(!text.includes('lawmcp'), 'the look-up tools are here, so nobody is sent elsewhere');
  for (const prefix of ['subsidy_', 'pfv_', 'funds_', 'labor_']) assert.ok(!text.includes(prefix), prefix);
  assert.ok(!text.includes(TURN_ON));
});

test('there is room for twelve domains', () => {
  for (const { statusKey, guidance } of DOMAIN_REGISTRY) {
    assert.ok(chars(guidance) <= GUIDANCE_MAX_CHARS, `${statusKey}: ${chars(guidance)} characters, limit ${GUIDANCE_MAX_CHARS}`);
  }
  for (const hosted of [false, true]) {
    const full = serverInstructions(Array.from({ length: PLANNED_DOMAINS }, () => '가'.repeat(GUIDANCE_MAX_CHARS)), 'guide', hosted);
    assert.ok(chars(full) <= INSTRUCTIONS_MAX_CHARS, `${chars(full)} characters with twelve full lines, hosted: ${hosted}`);
  }
});
