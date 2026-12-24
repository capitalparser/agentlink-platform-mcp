// tax_verify_citations checks each item of `citations` here, before the domain is called: an unknown field, or an item that is
// neither one article nor one number, is refused with its place. And what the domain says about dates reaches the caller unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { discoverAndVerifyTools } from '../../dist/domains/discovery.js';
import { domainContracts } from './fixtures/contracts.mjs';
import { replayEnv, startUpper } from './fixtures/upper.mjs';

const TOOL = 'tax_verify_citations';
const ARTICLE = { law_name: '소득세법', article: '제59조' };
const NUMBER = { number: '조심2023서0001' };
const REFUSED = `Input validation error: Invalid arguments for tool ${TOOL}: `;
const SHAPE = '항목마다 law_name과 article을 함께 넣거나 number만 넣으세요. at citations';
const unknown = (count) => `Unrecognized key${count > 1 ? 's' : ''}: "#key" (${count > 1 ? `${count}곳, ` : ''}이름은 가림. 쓸 수 있는 칸: law_name, article, number) at citations`;

test('a wrong item is refused with its place and without the name or value that was put in', async (t) => {
  const upper = await startUpper(t, replayEnv(t, { tax: {} }).env);
  const own = 'zq771204';
  for (const [citations, told] of [
    [[{ ...ARTICLE, [own]: own }], `${unknown(1)}[0]`],
    [[ARTICLE, NUMBER, { ...NUMBER, [own]: own, [`${own} 홍길동`]: 1 }], `${unknown(2)}[2]`],
    [[{ law_nme: own, article: '제59조' }], `${unknown(1)}[0]\n${SHAPE}[0]`],
    [[{ ...ARTICLE, [own]: 1 }, ARTICLE, { ...NUMBER, [own]: 1 }], `${unknown(1)}[0]\n${unknown(1)}[2]`],
    [[ARTICLE, { ...ARTICLE, number: own }], `${SHAPE}[1]`],
    [[{ law_name: own, ...NUMBER }], `${SHAPE}[0]`],
    [[{ article: own, ...NUMBER }], `${SHAPE}[0]`],
    [[{ law_name: own }], `${SHAPE}[0]`],
    [[{ article: own }], `${SHAPE}[0]`],
    [[{ law_name: own, article: '' }], `${SHAPE}[0]`],
    [[{ number: null }], `${SHAPE}[0]`],
    [[{}], `${SHAPE}[0]`],
    [[{ number: 771204 }], 'Invalid input: expected string, received number at citations[0].number'],
    [[own], 'Invalid input: expected object, received string at citations[0]'],
  ]) {
    const result = await upper.call(TOOL, { citations });
    const at = JSON.stringify(citations);
    assert.equal(result.isError, true, at);
    assert.equal(result.structuredContent, undefined, at);
    assert.ok(result.content[0].text.endsWith(REFUSED + told), `${at}: ${result.content[0].text}`);
    assert.ok(!JSON.stringify(result).includes(own.slice(2)), at);
  }
});

test('correct items arrive at the domain exactly as they were sent', async (t) => {
  const upper = await startUpper(t, replayEnv(t, { tax: {} }).env);
  for (const args of [
    { citations: [ARTICLE] }, { citations: [NUMBER] }, { citations: [ARTICLE, NUMBER, ARTICLE], as_of: '2026-01-01' },
    { citations: [{ ...ARTICLE, number: null }, { ...ARTICLE, number: '' }, { law_name: null, article: '', ...NUMBER }] },
    { citations: Array.from({ length: 20 }, () => NUMBER) }, { citations: [] }, { citations: null, text: '소득세법 제59조' }, { text: '글', citations: [ARTICLE] }, {},
  ]) {
    const result = await upper.call(TOOL, args);
    assert.notEqual(result.isError, true, JSON.stringify(result));
    assert.deepEqual(result.structuredContent.arguments, args);
  }
});

test('a domain that lists the items without their fields stays connected', async () => {
  const contract = domainContracts('tax', McpServer).contracts.find((one) => one.publicName === TOOL);
  const nullable = (schema) => ({ anyOf: [schema, { type: 'null' }], default: null });
  for (const closed of [{}, { additionalProperties: false }]) {
    const tool = { name: contract.domainName, annotations: contract.expectedAnnotations, inputSchema: { type: 'object', ...closed, properties: {
      text: nullable({ type: 'string', maxLength: 20000 }),
      citations: nullable({ type: 'array', maxItems: 20, items: { type: 'object', additionalProperties: true } }),
      as_of: nullable({ type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' }),
      default_law_name: nullable({ type: 'string', maxLength: 100 }),
    } } };
    const found = await discoverAndVerifyTools({ listTools: async () => ({ tools: [tool] }) }, [contract], 1000);
    assert.ok(found.get(contract.domainName), JSON.stringify([...found]));
  }
});

test('what the domain concludes about dates arrives unchanged, with fields this server does not know', async (t) => {
  const reply = (lines) => {
    const structuredContent = { answer: { made_up_lines: lines }, status: 'ok', made_up_note: ['합성 안내'], made_up_date: '2099-01-01' };
    return { content: [{ type: 'text', text: JSON.stringify(structuredContent) }], structuredContent, isError: false };
  };
  const results = {
    get_law_article: reply(['합성 결론: 이 조문은 2099-01-01부터 시행됩니다. 오늘은 시행 전입니다.', '합성 안내: 기준일을 넣어 다시 조회할 수 있습니다.']),
    verify_citations: reply(['합성 결론: 기준일은 조문 1건에만 적용했습니다.']),
    search_tax_law: reply(['합성 결론: 예전 판이 1건 있습니다. 2001-01-01에 다음 판이 시행됐습니다.']),
  };
  const upper = await startUpper(t, replayEnv(t, { tax: { results } }).env);
  for (const [tool, args, domainTool] of [
    ['tax_get_law_article', ARTICLE, 'get_law_article'], [TOOL, { citations: [ARTICLE, NUMBER], as_of: '2020-01-01' }, 'verify_citations'],
    ['tax_search_law', { query: '소득세법' }, 'search_tax_law'],
  ]) {
    for (const detail of ['full', 'summary']) assert.deepEqual(await upper.call(tool, { ...args, detail }), results[domainTool], tool);
  }
});

const python = process.env.AGENTLINK_TEST_TAX_PYTHON;
test('the installed tax domain takes both kinds of item', { skip: existsSync(python ?? '') ? false : 'Set AGENTLINK_TEST_TAX_PYTHON to run this check.' }, async (t) => {
  const upper = await startUpper(t, { AGENTLINK_TAX_MCP_COMMAND: python });
  assert.ok((await upper.status()).tax.verified_tool_names.includes(TOOL));
  const { isError, structuredContent } = await upper.call(TOOL, { citations: [ARTICLE, NUMBER] });
  assert.notEqual(isError, true, JSON.stringify(structuredContent));
  assert.notEqual(structuredContent.status, 'invalid_input', JSON.stringify(structuredContent));
  assert.equal(structuredContent.results.length, 2);
});
