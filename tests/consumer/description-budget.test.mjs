// Keeps the tool list short: an AI client reads every description before its first call.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { replayEnv, startUpper } from './fixtures/upper.mjs';
import { DOMAINS, domainContracts } from './fixtures/contracts.mjs';

const MAX_DESCRIPTION_CHARS = 80_000; // all tools together, Unicode characters
const MAX_LIST_BYTES = 140_000; // the whole tools/list result as JSON
const MAX_HEALTH_CHARS = 300; // tax_health is a short description plus the notice every tax tool ends with
const NOTICE = '결과는 세무사 검토 전 초안이며 신고·납부를 대신하지 않습니다. 이름이나 주민등록번호는 넣지 마세요.';
const LONG_NOTICE = ['tax_plan_work', 'tax_answer_practitioner_question']; // keep the withholding calculation scope
const COMPATIBILITY = JSON.parse(readFileSync(new URL('../fixtures/consumer-v1/compatibility.json', import.meta.url), 'utf8'));

// Lists what the checked domain packages provide, so the numbers are those a real client reads.
function provided(domain) {
  const missing = COMPATIBILITY.domains[domain].not_provided_by_this_build ?? [];
  return { omit: domainContracts(domain, McpServer).contracts
    .filter((contract) => missing.includes(contract.publicName)).map((contract) => contract.domainName) };
}

test('tool descriptions stay within the size budget with all six domains connected', async (t) => {
  const upper = await startUpper(t, replayEnv(t, Object.fromEntries(DOMAINS.map((domain) => [domain, provided(domain)]))).env);
  const status = await upper.status();
  for (const domain of DOMAINS) assert.equal(status[domain].state, 'ready', domain);
  const tools = await upper.tools();
  const chars = (tool) => [...(tool.description ?? '')].length;

  const total = tools.reduce((sum, tool) => sum + chars(tool), 0);
  const largest = [...tools].sort((a, b) => chars(b) - chars(a)).slice(0, 5).map((tool) => `${tool.name} ${chars(tool)}`).join(', ');
  assert.ok(total <= MAX_DESCRIPTION_CHARS, `descriptions: ${total} characters, limit ${MAX_DESCRIPTION_CHARS}; largest: ${largest}`);
  const bytes = Buffer.byteLength(JSON.stringify({ tools }));
  assert.ok(bytes <= MAX_LIST_BYTES, `tools/list: ${bytes} bytes, limit ${MAX_LIST_BYTES}; largest: ${largest}`);

  const health = tools.find((tool) => tool.name === 'tax_health');
  assert.ok(chars(health) <= MAX_HEALTH_CHARS, `tax_health: ${chars(health)} characters, limit ${MAX_HEALTH_CHARS}`);
  for (const tool of tools.filter(({ name }) => name.startsWith('tax_') && !LONG_NOTICE.includes(name))) {
    assert.ok(tool.description.endsWith(NOTICE), `${tool.name} must end with the short notice`);
  }
});
