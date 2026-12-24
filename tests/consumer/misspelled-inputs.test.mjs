// A misspelled argument must be refused, not dropped: without it the tool would answer another question (for
// example the law of another date) and look normal. Every argument of every tool, the invoice tools included (a required one is
// misspelled next to the right one), with domain children that ignore unknown arguments and with children that list and refuse them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mismatchedDomains, replayEnv, startUpper } from './fixtures/upper.mjs';
import { DOMAINS } from './fixtures/contracts.mjs';

const INVOICE = ['tax_prepare_invoice', 'tax_get_invoice_status', 'tax_get_invoice_handoff'];
/** Smallest arguments a public input schema accepts. */
function required(schema) {
  const value = (node) => {
    if (node.enum) return node.enum[0];
    if (node.type === 'array') return Array.from({ length: node.minItems ?? 0 }, () => value(node.items ?? {}));
    if (node.type === 'integer' || node.type === 'number') return node.minimum ?? 1;
    if (node.type === 'object') return required(node);
    return /\{4\}-/.test(node.pattern ?? '') ? '2026-01-01' : '1'.repeat(Math.max(1, node.minLength ?? 1));
  };
  return Object.fromEntries((schema.required ?? []).map((name) => [name, value(schema.properties[name])]));
}
// The one tool whose result must have a fixed shape; tests/tax/bridge.test.mjs checks what it sends.
const ANSWER = { schema_version: 'practitioner-answer.v1', next_actions: [] };
const RESULTS = { answer_practitioner_question: { content: [{ type: 'text', text: JSON.stringify(ANSWER) }], structuredContent: ANSWER } };
const misspelled = (name) => [name.slice(0, -1), `${name}f`, `${name.slice(0, -2)}${name.at(-1)}${name.at(-2)}`, name.toUpperCase(), ` ${name}`, name.includes('_') ? name.replaceAll('_', '') : `${name}_`];

for (const [children, closed] of [['children that ignore unknown arguments', false], ['children that refuse unknown arguments', true]]) {
  test(`${children}: every tool is shown, correct calls arrive unchanged, and a misspelled argument is refused here`, async (t) => {
    const upper = await startUpper(t, replayEnv(t, Object.fromEntries(DOMAINS.map((domain) => [domain, { closed, ...(domain === 'tax' ? { results: RESULTS } : {}) }]))).env);
    const tools = await upper.tools();
    const status = await upper.status();
    for (const domain of DOMAINS) assert.equal(status[domain].state, 'ready', domain);
    assert.deepEqual(mismatchedDomains(status, tools), []);
    for (const name of INVOICE) assert.ok(tools.some((tool) => tool.name === name), name);
    let tried = 0;
    for (const { name: tool, inputSchema } of tools) {
      const base = required(inputSchema);
      const names = Object.keys(inputSchema.properties);
      const fine = await upper.call(tool, base);
      assert.notEqual(fine.isError, true, `${tool}: ${fine.content[0].text}`);
      if (tool !== 'agentlink_bridge_status' && tool !== 'tax_answer_practitioner_question') {
        const sent = fine.structuredContent.arguments;
        for (const [name, value] of Object.entries(base)) assert.deepEqual(sent[name], value, `${tool} ${name}`);
        for (const name of Object.keys(sent)) if (!(name in base)) assert.deepEqual(sent[name], inputSchema.properties[name].default, `${tool} added ${name}`);
      }
      for (const name of names) {
        for (const typo of misspelled(name)) {
          if (names.includes(typo)) continue;
          const result = await upper.call(tool, { ...base, [typo]: 'x' });
          const at = `${tool} ${JSON.stringify(typo)}: ${JSON.stringify(result).slice(0, 300)}`;
          tried += 1;
          assert.equal(result.isError, true, at);
          assert.equal(result.structuredContent, undefined, at);
          assert.ok(result.content[0].text.endsWith(`Invalid arguments for tool ${tool}: Unrecognized key: "#key" (이름은 가림. 쓸 수 있는 칸: ${names.join(', ')})`), at);
        }
      }
    }
    assert.ok(tried > 1400, `${tried} misspelled arguments`);
  });
}

test('a tax child without the newer options stays connected when it refuses unknown arguments', async (t) => {
  const upper = await startUpper(t, replayEnv(t, { tax: { closed: true, no_options: true } }).env);
  assert.equal((await upper.status()).tax.state, 'ready');
  const article = { law_name: '소득세법', article: '제59조' };
  const plain = await upper.call('tax_get_law_article', { ...article, as_of: null, include_addenda: false, detail: 'full' });
  assert.deepEqual(plain.structuredContent.arguments, article);
  const dated = await upper.call('tax_get_law_article', { ...article, as_of: '2026-12-24' });
  assert.equal(dated.structuredContent.error_code, 'TAX_DOMAIN_OPTION_UNSUPPORTED');
});
