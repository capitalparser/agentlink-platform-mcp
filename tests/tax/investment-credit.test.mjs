// The integrated investment credit check: shown only with a tax domain that has it, draft, and nothing is guessed on the way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { replayEnv, startUpper } from '../consumer/fixtures/upper.mjs';
import { domainContracts } from '../consumer/fixtures/contracts.mjs';

const CREDIT = 'tax_check_investment_credit';
const CHILD = 'check_investment_credit';

test('it is an optional, draft, closed-world tool that needs no field', () => {
  const { contracts } = domainContracts('tax', McpServer);
  const contract = contracts.find((one) => one.publicName === CREDIT);
  assert.equal(contract.domainName, CHILD);
  assert.equal(contract.optional, true);
  assert.equal(contract.kind, 'draft');
  assert.deepEqual(contract.expectedAnnotations, { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
  assert.deepEqual(contract.inputSchema.required ?? [], []);
});

test('an older tax domain keeps its other tools', async (t) => {
  const upper = await startUpper(t, { ...replayEnv(t, { tax: { omit: [CHILD] } }).env, AGENTLINK_TOOLSET: 'all' });
  assert.equal((await upper.status()).tax.state, 'ready');
  const names = (await upper.tools()).map((tool) => tool.name);
  assert.ok(!names.includes(CREDIT) && names.includes('tax_check_subsidy_deduction'));
});

test('the description says how to ask on and what is left out, and dates and amounts are checked here', async (t) => {
  const upper = await startUpper(t, { ...replayEnv(t, { tax: {} }).env, AGENTLINK_TOOLSET: 'all' });
  const { description } = (await upper.tools()).find((one) => one.name === CREDIT);
  assert.ok([...description].length <= 300);
  for (const said of ["예: '", '모르는 값은 비우고, 답에 있는 다음 물음을 사용자에게 물어 다시 부릅니다', '이름이나 주민등록번호는 넣지 마세요',
    '추가공제와 사후관리 추징액은 계산하지 않습니다', '전문가 검토 전']) assert.ok(description.includes(said), said);
  const refused = [{ year_end: '2026-02-30' }, { year_start: '2026-1-1' }, { invested_amount: -1 }, { invested_amount: 10 ** 15 + 1 },
    { grant_used: 1.5 }, { company_size: '중소기업' }, { used_asset: true }];
  for (const args of refused) assert.equal((await upper.call(CREDIT, args)).isError, true, JSON.stringify(args));
  const passed = [{}, { year_start: '2026-01-01', invested_amount: 10 ** 15 }, { company_size: null, grant_used: 0 }];
  for (const args of passed) assert.notEqual((await upper.call(CREDIT, args)).isError, true, JSON.stringify(args));
});
