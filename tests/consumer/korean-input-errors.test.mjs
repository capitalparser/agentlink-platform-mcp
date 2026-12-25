// When this server's own check refuses the arguments, every line says in Korean what to put in, and never what was put in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { replayEnv, startUpper } from './fixtures/upper.mjs';
import { DOMAINS } from './fixtures/contracts.mjs';

const start = (t) => startUpper(t, replayEnv(t, Object.fromEntries(DOMAINS.map((domain) => [domain, {}]))).env);
const linesOf = (result, tool) => {
  const text = result.content.map((block) => block.text).join('\n');
  const prefix = `Invalid arguments for tool ${tool}: `;
  return (text.includes(prefix) ? text.slice(text.indexOf(prefix) + prefix.length) : text).split('\n');
};
/** What is left of a line once the argument's place, quoted allowed values and field names are taken away. */
const wording = (line) => line.replace(/ at [^ ]+( \(.*\))?$/, '').replace(/"[^"]*"/g, '').replace(/쓸 수 있는 칸: [^)]*/, '')
  .replace(/true나 false|null|law_name|article|number|JSON/g, '');

test('each kind of problem has its own Korean line', async (t) => {
  const upper = await start(t);
  for (const [tool, args, expected] of [
    ['tax_list_holidays', {}, ['꼭 필요한 칸이 빠졌습니다. 숫자를 넣으세요. at year']],
    ['tax_list_holidays', { year: null }, ['숫자를 넣어야 하는데 빈 값(null)을 넣었습니다. at year']],
    ['tax_list_holidays', { year: '2026' }, ['숫자를 넣어야 하는데 글을 넣었습니다. at year']],
    ['tax_list_holidays', { year: 2026.5 }, ['소수점 없는 숫자를 넣으세요. at year']],
    ['tax_list_holidays', { year: 1899 }, ['숫자가 너무 작습니다. 1900 이상으로 넣으세요. at year']],
    ['tax_list_holidays', { year: 2101 }, ['숫자가 너무 큽니다. 2100 이하로 넣으세요. at year']],
    ['tax_route_question', { question: '가'.repeat(501) }, ['글이 너무 깁니다. 500자까지 넣을 수 있습니다. at question']],
    ['tax_route_question', { question: '원천세 질문', detail: 'long' }, ['"full", "summary" 가운데 하나를 넣으세요. at detail']],
    ['tax_get_law_article', { law_name: '소득세법', article: '제59조', as_of: '2026.1.1' }, ['날짜를 2026-01-31 같은 모양으로 넣으세요. at as_of']],
    ['labor_review_pay_components', { workers: [] }, [
      '꼭 필요한 칸이 빠졌습니다. "five_or_more", "under_five", "unknown" 가운데 하나를 넣으세요. at workplace_size',
      '목록이 비었거나 너무 짧습니다. 1개 이상 넣으세요. at workers',
    ]],
    ['labor_check_payroll_facts', {}, ['꼭 필요한 칸이 빠졌습니다. 급여 자료를 262,144바이트를 넘지 않는 JSON으로 넣으세요. at document']],
    ['rnd_review_researcher_payroll', { request: { '\ud800x': 1 } }, ['칸 이름에 깨진 글자가 있습니다. 칸 이름을 다시 넣으세요. at request.#key (이름은 가림)']],
    ['subsidy_precheck_subsidy_expense', { request: JSON.parse('{"__proto__": 1}') }, ['안쪽 내용이 너무 크거나 깊거나, 깨진 글자나 쓸 수 없는 칸 이름이 있습니다. at request']],
    ['subsidy_get_source', { source_id: '' }, ['깨진 글자 없이 1자에서 200자까지 넣을 수 있습니다. at source_id']],
  ]) {
    const result = await upper.call(tool, args);
    assert.equal(result.isError, true, tool);
    assert.equal(result.structuredContent, undefined, tool);
    assert.deepEqual(linesOf(result, tool), expected, tool);
  }
});

test('no argument of any tool is refused in English', async (t) => {
  const upper = await start(t);
  const values = [undefined, null, 5, -1, 1.5, 1e300, '', 'x', 'x'.repeat(300_001), true, [], {}, ['x'], [5], [{}], { a: 5 }, Array(5001).fill('x'), Array(5001).fill({}), '\ud800', ['\ud800'], { a: '\ud800' }];
  let checked = 0;
  for (const { name: tool, inputSchema } of await upper.tools()) {
    for (const input of Object.keys(inputSchema.properties ?? {})) {
      for (const value of values) {
        const result = await upper.call(tool, { [input]: value });
        if (!result.isError || result.structuredContent) continue; // accepted here; anything else is the domain's answer
        for (const line of linesOf(result, tool)) {
          assert.match(line, /[가-힣]/, `${tool} ${input}: ${line}`);
          assert.doesNotMatch(wording(line), /[A-Za-z]/, `${tool} ${input}: ${line}`);
          checked += 1;
        }
      }
    }
  }
  assert.ok(checked > 1000, `${checked} lines`);
});
