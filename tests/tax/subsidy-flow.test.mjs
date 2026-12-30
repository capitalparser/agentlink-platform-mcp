// The two subsidy checks: shown only with a tax domain that has them, draft, and nothing is guessed on the way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { replayEnv, startUpper } from '../consumer/fixtures/upper.mjs';
import { domainContracts } from '../consumer/fixtures/contracts.mjs';

const DEDUCTION = 'tax_check_subsidy_deduction';
const ADDBACK = 'tax_check_subsidy_addback';
const CHILD = ['check_subsidy_deduction', 'check_subsidy_addback'];

test('both are optional, draft, closed-world tools that need no field', () => {
  const { contracts } = domainContracts('tax', McpServer);
  for (const [index, name] of [DEDUCTION, ADDBACK].entries()) {
    const contract = contracts.find((one) => one.publicName === name);
    assert.equal(contract.domainName, CHILD[index]);
    assert.equal(contract.optional, true);
    assert.equal(contract.kind, 'draft');
    assert.deepEqual(contract.expectedAnnotations, { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
    assert.deepEqual(contract.inputSchema.required ?? [], []);
  }
});

test('an older tax domain keeps its other tools', async (t) => {
  const upper = await startUpper(t, { ...replayEnv(t, { tax: { omit: CHILD } }).env, AGENTLINK_TOOLSET: 'all' });
  assert.equal((await upper.status()).tax.state, 'ready');
  const names = (await upper.tools()).map((tool) => tool.name);
  assert.ok(!names.includes(DEDUCTION) && !names.includes(ADDBACK) && names.includes('tax_search_law'));
});

test('the descriptions say how to ask on, and dates and amounts are checked here', async (t) => {
  const upper = await startUpper(t, { ...replayEnv(t, { tax: {} }).env, AGENTLINK_TOOLSET: 'all' });
  const tools = await upper.tools();
  for (const name of [DEDUCTION, ADDBACK]) {
    const { description } = tools.find((one) => one.name === name);
    assert.ok([...description].length <= 300, name);
    for (const said of ["예: '", '모르는 값은 비우고, 답에 있는 다음 물음을 사용자에게 물어 다시 부릅니다', '이름이나 주민등록번호는 넣지 마세요', '전문가 검토 전']) {
      assert.ok(description.includes(said), `${name}: ${said}`);
    }
  }
  const refused = [
    [DEDUCTION, { business_year_end: '2026-02-30' }], [DEDUCTION, { received_date: '2026-3-1' }],
    [DEDUCTION, { grant_amount: -1 }], [DEDUCTION, { grant_amount: 10 ** 15 + 1 }], [DEDUCTION, { grant_amount: 1.5 }],
    [ADDBACK, { event_date: '2025-02-29' }], [ADDBACK, { reserve_balance: -1 }], [ADDBACK, { event: '처분' }],
  ];
  for (const [name, args] of refused) assert.equal((await upper.call(name, args)).isError, true, JSON.stringify(args));
  const passed = [[DEDUCTION, {}], [DEDUCTION, { business_year_end: '2028-02-29', grant_amount: 10 ** 15 }], [ADDBACK, { event: null, reserve_balance: 0 }]];
  for (const [name, args] of passed) assert.notEqual((await upper.call(name, args)).isError, true, JSON.stringify(args));
});
