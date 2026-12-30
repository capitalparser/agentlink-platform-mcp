// How many practice questions the installed domains answer with a rule of their own. This is the yardstick of
// docs/ROADMAP.md: the server is a guide to rules, so the count should go up as the domains gain content.
// A tax question counts as answered when a text that the question brought into the reply (one that is not in the reply
// to the same request without the question) holds the legal term its answer needs and does not open by saying nothing
// was found. No field of a domain's reply is named here that this repository does not already describe.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { startUpper } from './fixtures/upper.mjs';

const SET = JSON.parse(readFileSync(new URL('./fixtures/practice-questions.json', import.meta.url), 'utf8'));
const REQUIRED = process.env.AGENTLINK_REQUIRE_QUESTION_FLOOR === '1';
const skip = (variable) => (existsSync(process.env[variable] ?? '') ? false : `Set ${variable} to run this check.`);
const report = (t, name, counts, total) => {
  const line = Object.entries(counts).map(([what, count]) => `${what} ${count}/${total}`).join(', ');
  t.diagnostic(`${name}: ${line}`);
  console.log(`practice-questions ${name}: ${line}`);
  for (const [what, count] of Object.entries(counts)) {
    const floor = SET.floor[`${name}.${what}`];
    if (REQUIRED && floor !== undefined) assert.ok(count >= floor, `${name}.${what}: ${count} is below the recorded ${floor}`);
  }
};
/** Every piece of text in a reply, with where it sits. */
const texts = (value, path = '', found = new Map()) => {
  if (typeof value === 'string') found.set(`${path}\n${value}`, value);
  else if (value && typeof value === 'object') for (const [key, item] of Object.entries(value)) texts(item, Array.isArray(value) ? path : `${path}/${key}`, found);
  return found;
};
// A text that opens by saying nothing was found, or that there is no rule yet, is not an answer, whatever follows it.
const EMPTY = /^[^\n]*(찾지 못했습니다|아직 없습니다)/;

test('tax: questions that find their work, and questions answered with a rule the question brought', { skip: skip('AGENTLINK_TEST_TAX_PYTHON') }, async (t) => {
  const upper = await startUpper(t, { AGENTLINK_TAX_MCP_COMMAND: process.env.AGENTLINK_TEST_TAX_PYTHON });
  const ask = async (workflow_id, question) => {
    const result = await upper.call('tax_answer_practitioner_question', { matter: { matter_id: 'm-1', workflow_id, as_of: SET.as_of, facts: {} }, ...(question ? { question } : {}) });
    assert.notEqual(result.isError, true, `${question}: ${JSON.stringify(result).slice(0, 400)}`);
    const { question: _asked, conversation_state: _state, ...rest } = result.structuredContent;
    return texts(rest);
  };
  const plain = new Map();
  const counts = { routed: 0, answered: 0 };
  const unanswered = [];
  for (const { workflow_id, question, expect } of SET.tax) {
    const route = (await upper.call('tax_route_question', { question })).structuredContent;
    if ((route.candidates ?? []).some((candidate) => candidate.workflow_id === workflow_id)) counts.routed += 1;
    if (!plain.has(workflow_id)) plain.set(workflow_id, await ask(workflow_id));
    const added = [...await ask(workflow_id, question)].filter(([key, text]) => !plain.get(workflow_id).has(key) && text.includes(expect) && !EMPTY.test(text));
    if (added.length) counts.answered += 1; else unanswered.push(question);
    if (process.env.AGENTLINK_SHOW_QUESTION_ANSWERS === "1" && added.length) console.log(`${question} => ${added[0][1].split("\n")[0].slice(0, 110)}`);
  }
  report(t, 'tax', counts, SET.tax.length);
  t.diagnostic(`not answered with a rule: ${unanswered.join(' | ')}`);
});

for (const [domain, variable, prefix] of [['subsidy', 'AGENTLINK_SUBSIDY_E2E_PYTHON', 'AGENTLINK_SUBSIDY_MCP'], ['rnd', 'AGENTLINK_RND_E2E_PYTHON', 'AGENTLINK_RND_MCP']]) {
  test(`${domain}: everyday words that find a rule, and a rule that has the word in it`, { skip: skip(variable) }, async (t) => {
    const upper = await startUpper(t, { [`${prefix}_COMMAND`]: process.env[variable] });
    const counts = { found: 0, relevant: 0 };
    const missed = [];
    for (const query of SET[domain]) {
      const result = await upper.call(`${domain}_search_rules`, { query });
      assert.notEqual(result.isError, true, `${query}: ${JSON.stringify(result).slice(0, 400)}`);
      const rules = result.structuredContent.result ?? [];
      if (rules.length) counts.found += 1;
      if (rules.some((rule) => JSON.stringify(rule).includes(query))) counts.relevant += 1; else missed.push(query);
    }
    report(t, domain, counts, SET[domain].length);
    t.diagnostic(`no rule with the word: ${missed.join(' | ')}`);
  });
}

test('labor: questions that find a rule, and a found rule that has the term the answer needs', { skip: skip('AGENTLINK_LABOR_HR_E2E_PYTHON') }, async (t) => {
  const upper = await startUpper(t, { AGENTLINK_LABOR_HR_MCP_COMMAND: process.env.AGENTLINK_LABOR_HR_E2E_PYTHON });
  const counts = { found: 0, answered: 0 };
  const unanswered = [];
  for (const { question, expect } of SET.labor) {
    const result = await upper.call('labor_search_rules', { query: question });
    assert.notEqual(result.isError, true, `${question}: ${JSON.stringify(result).slice(0, 400)}`);
    const found = result.structuredContent.status === 'ok';
    if (found) counts.found += 1;
    if (found && JSON.stringify(result.structuredContent).includes(expect)) counts.answered += 1; else unanswered.push(question);
  }
  report(t, 'labor', counts, SET.labor.length);
  t.diagnostic(`not answered with a rule: ${unanswered.join(' | ')}`);
});
