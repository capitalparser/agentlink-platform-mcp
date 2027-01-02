// The real domain servers through this server and called directly: the same reply from both, in full and in short, and the
// checks that changed with the versions in compatibility.json. Field names this repository does not describe are read from
// the domain at run time, never written here. It needs the variables of the other end-to-end tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { startUpper } from './fixtures/upper.mjs';
import { DESCRIBED } from './fixtures/described-inputs.mjs';

const FUNDS_SRC = process.env.AGENTLINK_FUNDS_PFV_E2E_PYTHONPATH;
const SERVERS = {
  labor: ['AGENTLINK_LABOR_HR_E2E_PYTHON', 'AGENTLINK_LABOR_HR_MCP', ['agentlink_labor_hr.server', '--no-ledger-input'], process.env.AGENTLINK_LABOR_HR_E2E_PYTHONPATH],
  rnd: ['AGENTLINK_RND_E2E_PYTHON', 'AGENTLINK_RND_MCP', ['agentlink_domain_rnd']],
  subsidy: ['AGENTLINK_SUBSIDY_E2E_PYTHON', 'AGENTLINK_SUBSIDY_MCP', ['agentlink_domain_subsidy']],
  pfv: ['AGENTLINK_FUNDS_PFV_E2E_PYTHON', 'AGENTLINK_PFV_MCP', ['agentlink_domain_funds_pfv.pfv.server'], FUNDS_SRC],
  funds: ['AGENTLINK_FUNDS_PFV_E2E_PYTHON', 'AGENTLINK_FUNDS_MCP', ['agentlink_domain_funds_pfv.funds.server'], FUNDS_SRC],
};
const skipFor = (domain) => {
  const [python, , , path] = SERVERS[domain];
  if (!existsSync(process.env[python] ?? '')) return `Set ${python} to run this check.`;
  return SERVERS[domain].length > 3 && domain !== 'labor' && !path ? 'Set AGENTLINK_FUNDS_PFV_E2E_PYTHONPATH to run this check.' : false;
};

/** both(tool, args): the reply through this server, once the domain is known to give the very same one directly. */
async function connect(t, domain) {
  const [python, prefix, module, path] = SERVERS[domain];
  const command = process.env[python];
  const home = mkdtempSync(join(tmpdir(), 'answers-e2e-'));
  const native = new Client({ name: 'answers-e2e', version: '0' });
  t.after(async () => { await native.close(); rmSync(home, { recursive: true, force: true }); });
  const [upper] = await Promise.all([
    startUpper(t, { [`${prefix}_COMMAND`]: command, ...(path ? { [`${prefix}_PYTHONPATH`]: path } : {}) }),
    native.connect(new StdioClientTransport({ command, args: ['-B', '-m', ...module], stderr: 'ignore',
      env: { PATH: process.env.PATH, HOME: home, ...(path ? { PYTHONPATH: path } : {}) } })),
  ]);
  const one = async (tool, args) => {
    const [relayed, direct] = await Promise.all([upper.call(`${domain}_${tool}`, args), native.callTool({ name: tool, arguments: args })]);
    assert.notEqual(relayed.isError, true, `${tool}: ${JSON.stringify(relayed).slice(0, 600)}`);
    assert.deepEqual(relayed.structuredContent, direct.structuredContent, tool);
    assert.deepEqual(relayed.content, direct.content, tool);
    return relayed;
  };
  const both = async (tool, args) => {
    const [full, short] = await Promise.all([one(tool, args), one(tool, { ...args, detail: 'summary' })]);
    const data = full.structuredContent;
    assert.deepEqual(JSON.parse(full.content[0].text), data, tool);
    for (const { structuredContent } of [full, short]) {
      assert.equal(Object.keys(structuredContent)[0], 'answer', tool);
      assert.notEqual(structuredContent.answer.failed, true, tool);
    }
    // The short one may name what it leaves out; its first part is the same.
    assert.deepEqual(Object.values(short.structuredContent.answer)[0], Object.values(data.answer)[0], tool);
    assert.throws(() => JSON.parse(short.content[0].text), `${tool}: the short text is written, not JSON`);
    return data;
  };
  return { both, upper };
}
const changed = (value, patch) => { const copy = structuredClone(value); patch(copy); return copy; };
const state = (data) => data.result_state.state;
// Fields of a reply found by their shape.
const places = (data) => Object.values(data).find((value) => Array.isArray(value) && value.length && value.every((item) => /^\w+\/\d+\//.test(item)));
const named = (value, name) => Boolean(value) && typeof value === 'object' && ((typeof value[name] === 'object' && value[name] !== null) || Object.values(value).some((item) => named(item, name)));
const approval = (data) => Object.values(data).find((value) => Array.isArray(value?.missing_fields));

test('labor: zero hours, a leave date that does not exist and a payment entered twice', { skip: skipFor('labor') }, async (t) => {
  const { both, upper } = await connect(t, 'labor');
  const person = { payee_ref: 'py-0000000000000001', month: '2026-12' };
  const pay = (hours, rest) => both('review_pay_components', { workplace_size: 'five_or_more', workers: [{ ...person, minimum_wage_hours_basis: hours, ...rest }] });
  // The domain names the hours it needs; here they are all 0.
  const invalid = await pay('209', {});
  assert.equal(invalid.status, 'invalid');
  const none = Object.fromEntries(places(invalid).map((path) => [path.split('/').at(-1), '0']));
  assert.notEqual((await pay('209', none)).status, 'invalid');
  const zero = await pay('0', none);
  assert.equal(zero.status, 'invalid', '0 monthly hours are refused');
  assert.notEqual(zero.error_code, invalid.error_code);

  // One synthetic payment in the empty document that the tool list shows as its example.
  const [document] = (await upper.tools()).find((tool) => tool.name === 'labor_check_payroll_facts').inputSchema.properties.document.examples;
  const line = { payee_ref: 'py-0000000000000001', payee_residency: 'resident', pay_category: 'employment_wage', attributable_month: '2026-12',
    payment_date: '2026-12-24', gross_pay_krw: '3500000', income_tax_withheld_krw: '85000', settlement_kind: 'none' };
  const { payee_ref } = line;
  const facts = { ...document, lines: [{ ...line, line_id: `${document.source_attachments[0].attachment_id}:r2`, edited_fields: [], employment_end_date: null,
    field_fact_ids: Object.fromEntries(Object.keys(line).map((key, i) => [key, [`fct_${(i + 1).toString(16).padStart(32, '0')}`]])) }] };
  const base = await both('check_payroll_facts', { document: facts });
  assert.equal(state(base), 'ok');
  const twice = await both('check_payroll_facts', { document: changed(facts, (copy) => { copy.lines.push(structuredClone(copy.lines[0])); }) });
  assert.notEqual(state(twice), 'ok', 'the same payment line twice is a question');

  const report = (date) => both('prepare_social_insurance_report', { report_kind: 'loss',
    payment_facts: changed(facts, (copy) => { copy.lines[0].employment_end_date = date; }),
    events: [{ payee_ref, event_kind: 'loss', event_date: '2026-12-31' }] });
  assert.notEqual((await report(null)).status, 'invalid');
  assert.equal((await report('2026-02-30')).status, 'invalid');
});

test('rnd: from 2028 only the equipment checks that need an amount line stop', { skip: skipFor('rnd') }, async (t) => {
  const { both } = await connect(t, 'rnd');
  const compare = async (original_plan_included) => {
    const facts = { action: 'purchase', original_plan_included };
    const check = (as_of_date) => both('precheck_equipment_purchase', { request: { schema_version: 'rnd-equipment-precheck-input.v1', as_of_date, prior_approval_facts: facts } });
    // Fill in what the domain says is missing until nothing is: 40,000,000 won, installed in another place, no exception.
    for (let turn = 0; turn < 5; turn += 1) {
      const reply = await check('2027-12-31');
      const { missing_fields: missing } = approval(reply);
      if (!missing.length) break;
      for (const path of missing) {
        const field = path.split(/[./]/).at(-1);
        // The reply lists each exception under the name of its own input, so a field that names a part of the reply is an exception.
        facts[field] = field.endsWith('_krw') ? 40000000 : !named(reply, field);
      }
    }
    return Promise.all([check('2027-12-31'), check('2028-01-03')]);
  };
  const [[known, knownLater], [added, newLater]] = await Promise.all([compare(true), compare(false)]);
  // In the plan, installed in another place: this check needs no amount, so its finding stays.
  assert.equal(approval(knownLater).outcome, approval(known).outcome);
  assert.deepEqual([known, knownLater, added].map((data) => data.stopped_checks.length), [0, 0, 0]);
  // Not in the plan: that check compares the amount, and there is no line for 2028.
  assert.ok(newLater.stopped_checks.length > 0);
  assert.equal(approval(newLater).outcome, approval(added).outcome, 'the finding on the place stays');
  assert.notEqual(state(newLater), 'ok');

  const payroll = DESCRIBED.rnd_review_researcher_payroll.value;
  for (const field of ['role_in_project', 'starts_on', 'ends_on']) {
    const blank = await both('review_researcher_payroll', { request: changed(payroll, (copy) => { delete copy.researchers[0].assignments[0][field]; }) });
    assert.equal(state(blank), 'needs_information', field);
  }
});

test('subsidy: a category without a budget is not compared with 0 won, and an expense without a category is told apart', { skip: skipFor('subsidy') }, async (t) => {
  const { both } = await connect(t, 'subsidy');
  const expense = (n, amount_krw) => ({ expense_id: `E${n}`, budget_id: `B${n}`, amount_krw, occurred_on: '2026-03-02', evidence_ids: [`V${n}`] });
  const request = {
    schema_version: 'subsidy-settlement-review-input.v1', workflow_id: 'recipient.settlement',
    award_terms: { terms_id: 'AGR-1', project_period_start: '2026-01-01', project_period_end: '2026-12-31', grant_amount_krw: 1000, self_funding_amount_krw: 0,
      categories: [{ category_code: 'materials', awarded_amount_krw: 600 }, { category_code: 'travel', awarded_amount_krw: 400 }] },
    budget_categories: [{ budget_id: 'B1', category_code: 'materials' }, { budget_id: 'B2', category_code: 'travel' }],
    current: { scope: { project_id: 'P1', dataset_id: 'Y1', period_start: '2026-01-01', period_end: '2026-12-31' }, as_of: '2026-12-31',
      population_state: 'complete_reported', budgets: [{ budget_id: 'B1', amount_krw: 600, basis_id: 'A1' }, { budget_id: 'B2', amount_krw: 400, basis_id: 'A1' }],
      expenses: [expense(1, 500), expense(2, 300)],
      supporting_amounts: [1, 2].map((n) => ({ evidence_id: `V${n}`, expense_id: `E${n}`, occurred_on: '2026-03-02', amount_krw: n === 1 ? 500 : 300 })) },
  };
  const review = (patch) => both('review_settlement_finances', { request: changed(request, patch) });
  const blankRate = (row) => Object.keys(row).find((key) => key.endsWith('_bp') && row[key] === null);
  const rows = (data) => Object.values(data).flat().filter((row) => row?.category_code === 'travel');
  const plain = await review(() => {});
  // The request gives no rate for the category, and the domain's own row shows it as null: that is its name.
  const limit = rows(plain).map(blankRate).find(Boolean);
  assert.ok(limit);
  const travel = (data) => rows(data).find((row) => Object.hasOwn(row, limit));
  const limited = (copy) => { for (const row of copy.award_terms.categories) row[limit] = 1000; };
  const drop = (copy) => { copy.budget_categories.pop(); copy.current.budgets.pop(); copy.current.expenses.pop(); copy.current.supporting_amounts.pop(); };
  const given = await review(limited);
  const none = await review((copy) => { limited(copy); drop(copy); });
  const zero = await review((copy) => { limited(copy); copy.current.budgets[1].amount_krw = 0; });
  const words = (data) => Object.entries(travel(data)).filter(([key, value]) => /state$/.test(key) && typeof value === 'string').map(([, value]) => value).join();
  assert.equal(new Set([given, none, zero].map(words)).size, 3, 'no budget, a budget of 0 won and a budget of 400 won must have three states');
  assert.notDeepEqual(none.answer, zero.answer);
  // An awarded category with no budget keeps the whole review from being ok; a budget of 0 won or an awarded 0 won does not ask.
  const asks = (data) => data.result_state.missing_inputs.includes('current.budgets');
  assert.equal(state(plain), 'ok');
  const open = await review(drop);
  assert.equal(state(open), 'needs_information');
  assert.ok(asks(open));
  assert.equal(state(none), 'needs_information');
  const noAward = await review((copy) => { drop(copy); copy.award_terms.categories[0].awarded_amount_krw = 1000; copy.award_terms.categories[1].awarded_amount_krw = 0; copy.current.budgets[0].amount_krw = 1000; });
  assert.deepEqual([plain, zero, noAward].map(asks), [false, false, false]);
  assert.equal(state(noAward), 'ok');

  const free = await review((copy) => { copy.current.expenses[1].budget_id = null; });
  const kinds = (data) => new Set(data.workpapers.map((row) => JSON.stringify(Object.entries(row).filter(([key]) => /(kind|type|code)$/.test(key)))));
  assert.ok([...kinds(free)].some((kind) => !kinds(plain).has(kind)), 'the expense without a category has its own kind of workpaper');
});

const example = (version) => {
  const dir = join(FUNDS_SRC, '..', 'examples');
  return readdirSync(dir).filter((file) => file.endsWith('.json')).map((file) => JSON.parse(readFileSync(join(dir, file), 'utf8'))).find((data) => data.schema_version === version);
};

test('funds: a blank value gives null, not 0 won', { skip: skipFor('funds') }, async (t) => {
  const { both, upper } = await connect(t, 'funds');
  const request = example('fund-valuation-input.v1');
  const review = (patch) => both('reconcile_fund_valuation', { request: changed(request, patch) });
  const full = await review(() => {});
  const amounts = Object.keys(full).filter((key) => typeof full[key] === 'number');
  assert.ok(amounts.length > 0);
  // One blank value must turn a total into null, with a question.
  const nulled = [];
  for (const field of Object.keys(request.assets[0]).filter((key) => key.endsWith('_krw'))) {
    const args = { request: changed(request, (copy) => { delete copy.assets[0][field]; }) };
    if ((await upper.call('funds_reconcile_fund_valuation', args)).isError) continue; // a field the domain cannot go without
    const blank = await both('reconcile_fund_valuation', args);
    const nulls = amounts.filter((key) => blank[key] === null);
    if (nulls.length) { nulled.push(field); assert.equal(state(blank), 'needs_information', field); }
  }
  assert.equal(nulled.length, 1);
  const zero = await review((copy) => { copy.assets[0][nulled[0]] = 0; });
  assert.ok(amounts.every((key) => typeof zero[key] === 'number'), 'a written 0 is a value');
});

test('funds: accounting judgement is pointed at by standard and paragraph, and days past due carry no threshold', { skip: skipFor('funds') }, async (t) => {
  const { both } = await connect(t, 'funds');
  const { exposures: [exposure] } = await both('list_impairment_indicators', { request: {
    schema_version: 'fund-impairment-input.v1', exposures: [{ exposure_id: 'X-1', kind: 'pf_loan', days_past_due: 45 }] } });
  assert.deepEqual([exposure.signals_present, exposure.days_past_due], [['past_due'], 45]);
  assert.ok(exposure.references.length && exposure.references.every((r) => r.standard && r.paragraphs.length && r.label.startsWith(r.standard)));
});

test('pfv: a blank yes/no in the completion part is a question, not read as no', { skip: skipFor('pfv') }, async (t) => {
  const { both } = await connect(t, 'pfv');
  const deal = example('pf-deal-input.v1');
  const review = async (patch) => (await both('review_pf_structure', { deal: changed(deal, patch) })).result_state.missing_inputs;
  const before = await review(() => {});
  const group = Object.keys(deal).find((key) => key.startsWith('completion_'));
  const flag = Object.keys(deal[group][0]).find((key) => typeof deal[group][0][key] === 'boolean');
  const [blank, no] = await Promise.all([null, false].map((value) => review((copy) => { copy[group][0][flag] = value; })));
  assert.ok(blank.length > before.length, JSON.stringify(blank));
  assert.ok(no.length <= before.length);
});
