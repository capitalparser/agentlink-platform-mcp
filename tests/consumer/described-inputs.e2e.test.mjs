// The input fields, choices and required inputs that the tool descriptions name, sent to the real domain packages.
// Each domain runs only when its Python is given (the variables of the other end-to-end tests).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startUpper } from './fixtures/upper.mjs';
import { CHOICES, VAT_EVIDENCE_STATES, DEAL_CODES, DEAL_FIELDS, DEAL_LIST_REQUIRED, DEAL_REQUIRED, DEAL_TOOLS, DESCRIBED, REQUIRED_WORDING, describedPaths, at, requiredPaths, without, withValue } from './fixtures/described-inputs.mjs';

const FUNDS_SRC = process.env.AGENTLINK_FUNDS_PFV_E2E_PYTHONPATH;
const PYTHON = {
  tax: ['AGENTLINK_TEST_TAX_PYTHON', 'AGENTLINK_TAX_MCP'],
  subsidy: ['AGENTLINK_SUBSIDY_E2E_PYTHON', 'AGENTLINK_SUBSIDY_MCP'],
  rnd: ['AGENTLINK_RND_E2E_PYTHON', 'AGENTLINK_RND_MCP'],
  pfv: ['AGENTLINK_FUNDS_PFV_E2E_PYTHON', 'AGENTLINK_PFV_MCP', FUNDS_SRC],
  funds: ['AGENTLINK_FUNDS_PFV_E2E_PYTHON', 'AGENTLINK_FUNDS_MCP', FUNDS_SRC],
  labor: ['AGENTLINK_LABOR_HR_E2E_PYTHON', 'AGENTLINK_LABOR_HR_MCP', process.env.AGENTLINK_LABOR_HR_E2E_PYTHONPATH],
};
const skipFor = (domain) => (existsSync(process.env[PYTHON[domain][0]] ?? '') ? false : `Set ${PYTHON[domain][0]} to run this check.`);

async function connect(t, domain) {
  const [python, prefix, path] = PYTHON[domain];
  const upper = await startUpper(t, { [`${prefix}_COMMAND`]: process.env[python], ...(path ? { [`${prefix}_PYTHONPATH`]: path } : {}) });
  const tools = new Map((await upper.tools()).map((tool) => [tool.name, tool]));
  const call = async (name, args) => {
    const result = await upper.call(name, args);
    const body = result.structuredContent ?? {};
    const refused = result.isError === true || ['invalid', 'invalid_input'].includes(body.status) || body.error === 'invalid_input';
    const state = body.result_state?.state ?? body.status;
    return { refused, asks: refused || !['ok', 'draft'].includes(state), text: JSON.stringify(body).slice(0, 500), body };
  };
  return { tools, call };
}

for (const domain of Object.keys(PYTHON)) {
  test(`${domain}: described input fields, choices and required inputs match the real domain`, { skip: skipFor(domain) }, async (t) => {
    const { tools, call } = await connect(t, domain);
    const wrong = [];
    for (const [name, { input, value, args }] of Object.entries(DESCRIBED).filter(([tool]) => tool.startsWith(`${domain}_`))) {
      const tool = tools.get(name);
      assert.ok(tool, `${name} is not provided`);
      const { description, examples } = tool.inputSchema.properties[input];
      const send = (request) => call(name, { ...args, [input]: request });

      const full = await send(value);
      if (full.refused) wrong.push(`${name}: a request with every described field is refused: ${full.text}`);
      // The domain refuses unknown names at the places described, so "accepted" above means the names are right.
      const places = new Set(['', ...describedPaths(description).map((path) => path.split('.').slice(0, -1).join('.'))]);
      for (const place of places) {
        const parent = place.split('.').filter(Boolean).reduce((path, key) => {
          const next = path ? `${path}.${key}` : key;
          return Array.isArray(at(value, next)[0]) ? `${next}.0` : next;
        }, Array.isArray(value) ? '0' : '');
        const probe = await send(withValue(value, parent ? `${parent}.zz_not_a_field` : 'zz_not_a_field', false));
        if (!probe.refused) wrong.push(`${name}: an unknown field under "${place}" is accepted`);
      }
      for (const [path, choices] of Object.entries(CHOICES[name] ?? {})) {
        for (const choice of choices) {
          const result = await send(withValue(value, path, choice));
          if (result.refused) wrong.push(`${name}: ${path}=${choice} is refused: ${result.text}`);
        }
      }

      const [example] = examples;
      // The listed tools are checked below, field by field.
      const required = LISTED.some((tool) => tool.name === name) ? {} : REQUIRED_WORDING[name] ?? {};
      for (const [wording, path] of Object.entries(required)) {
        if (!(await send(without(example, path))).asks) wrong.push(`${name}: "${wording}" (${path}) is called required, but nothing asks for it`);
      }
      const told = new Set(Object.values(required).map((path) => path.split('.')[0]));
      for (const key of Object.keys(Array.isArray(example) ? {} : example)) {
        if (told.has(key) || description.includes(key) || (typeof example[key] === 'string' && description.includes(example[key]))) continue;
        if ((await send(without(example, key))).refused) wrong.push(`${name}: "${key}" is required, but no description says so`);
      }
    }
    assert.deepEqual(wrong, []);
  });
}

test('tax: every evidence state the VAT worksheet describes is accepted', { skip: skipFor('tax') }, async (t) => {
  const { call } = await connect(t, 'tax');
  const { value } = DESCRIBED.tax_prepare_vat_return_worksheet;
  // The domain's own answer says which evidence item is still open.
  const item = (await call('tax_prepare_vat_return_worksheet', { request: value })).body.checklist.flatMap((row) => Object.values(row).filter(Array.isArray).flat())[0];
  assert.ok(item);
  for (const state of [true, false, ...VAT_EVIDENCE_STATES]) {
    const result = await call('tax_prepare_vat_return_worksheet', { request: { ...value, evidence: { [item]: state } } });
    assert.equal(result.refused, false, `${state}: ${result.text}`);
  }
  assert.equal((await call('tax_prepare_vat_return_worksheet', { request: { ...value, evidence: { [item]: 'zz' } } })).refused, true);
});

test('pfv: the deal fields are described at the place the domain takes them', { skip: skipFor('pfv') || (FUNDS_SRC ? false : 'Set AGENTLINK_FUNDS_PFV_E2E_PYTHONPATH to run this check.') }, async (t) => {
  const { tools, call } = await connect(t, 'pfv');
  const deal = JSON.parse(readFileSync(join(FUNDS_SRC, '..', 'examples', 'pf-deal.synthetic.json'), 'utf8'));
  for (const name of DEAL_TOOLS) {
    assert.equal((await call(name, { deal })).refused, false, name);
    for (const path of describedPaths(tools.get(name).inputSchema.properties.deal.description)) assert.notEqual(at(deal, path).length, 0, `${name}: ${path}`);
    for (const key of Object.keys(DEAL_FIELDS)) assert.ok(at(deal, key).length, `${name}: ${key}`);
    // A party number belongs inside another list, never next to deal_id.
    for (const key of ['trustee_party_id', 'provider_party_id', 'lender_party_ids']) {
      const misplaced = await call(name, { deal: { ...deal, [key]: 'TRUST-01' } });
      assert.equal(misplaced.refused, true, `${name}: ${key}`);
      assert.deepEqual(misplaced.body.domain_error_locations, [{ path: `/deal/${key}`, reason: 'extra_forbidden' }], `${name}: ${key}`);
    }
  }
});

// These tools list their required fields and choices in the input description.
const LISTED = [
  ...DEAL_TOOLS.map((name) => ({ name, input: 'deal', value: DEAL_FIELDS, choices: DEAL_CODES })),
  ...['funds_review_fund_consolidation_inputs', 'funds_reconcile_fund_valuation', 'funds_list_impairment_indicators', 'labor_review_pay_components',
    'labor_prepare_labor_audit_workpaper'].map((name) => ({ name, ...DESCRIBED[name], choices: CHOICES[name] ?? {} })),
];
const SENTINEL = 'zz-secret-4417';

for (const domain of ['pfv', 'funds', 'labor']) {
  test(`${domain}: the required fields described are exactly the ones the domain refuses to be without, and a wrong value is not sent back`, { skip: skipFor(domain) }, async (t) => {
    const { tools, call } = await connect(t, domain);
    const wrong = [];
    await Promise.all(LISTED.filter(({ name }) => name.startsWith(`${domain}_`)).map(async ({ name, input, value, args, choices }) => {
      const { description, examples: [example] } = tools.get(name).inputSchema.properties[input];
      const send = (request) => call(name, { ...args, [input]: request });
      const required = requiredPaths(description, example);
      if (required.length < 3) wrong.push(`${name}: required fields are not listed: ${required}`);
      if (input === 'deal') assert.deepEqual(required, DEAL_REQUIRED, name);
      // "꼭 필요한 입력" in the tool description names the same fields (schema_version is in the example only), and nothing optional.
      const written = Object.values(REQUIRED_WORDING[name]).flat().filter((path) => !(path in (args ?? {})));
      assert.deepEqual(written.toSorted(), required.filter((path) => path !== 'schema_version' && !required.some((inner) => inner.startsWith(`${path}.`))).toSorted(), name);
      for (const request of [example, value]) {
        const sent = await send(request);
        if (sent.refused) wrong.push(`${name}: refused: ${sent.text}`);
      }
      // Where the caller reads which field is wrong.
      const names = (result, path) => {
        const at = `/${path.replaceAll('.', '/')}`;
        if (domain !== 'labor') return result.body.domain_error_locations?.some((place) => place.path === `/${input}${at}`);
        return Object.values(result.body).filter(Array.isArray).flat().some((place) => place === at.slice(1) || place === `${input}${at}`);
      };
      const must = [...required, ...(input === 'deal' ? DEAL_LIST_REQUIRED : [])];
      for (const path of must) {
        const result = await send(without(value, path));
        if (!result.refused) wrong.push(`${name}: ${path} is called required, but the domain accepts a request without it`);
        else if (!names(result, path)) wrong.push(`${name}: ${path} is missing, but the answer does not say where: ${result.text}`);
      }
      // Everything else in the example may be left out.
      const open = (Array.isArray(example) ? Object.keys(example[0]).map((key) => `0.${key}`) : Object.keys(example)).filter((path) => !must.some((one) => one.startsWith(path)));
      for (const path of open) if ((await send(without(example, path))).refused) wrong.push(`${name}: ${path} is required, but not listed`);
      for (const path of new Set([...must, ...Object.keys(choices)])) {
        if (Array.isArray(at(value, path)[0]) || typeof at(value, path)[0] === 'object') continue;
        const result = await send(withValue(value, path, SENTINEL));
        const id = /_id$/.test(path); // some number fields take any text without a blank
        if (!result.refused && !id) wrong.push(`${name}: ${path} takes any text`);
        if (!result.refused) continue;
        if (!names(result, path)) wrong.push(`${name}: ${path} is wrong, but the answer does not say where: ${result.text}`);
        if (JSON.stringify(result.body).includes(SENTINEL)) wrong.push(`${name}: the value put in ${path} is in the answer`);
      }
      for (const [path, list] of Object.entries(choices)) for (const choice of list) {
        const result = await send(withValue(value, path, choice));
        if (result.refused) wrong.push(`${name}: ${path}=${choice} is refused: ${result.text}`);
      }
    }));
    assert.deepEqual(wrong, []);
  });
}

test('funds and pfv: a request filled in with what the result still needs is accepted, as described', { skip: skipFor('funds') || skipFor('pfv') }, async (t) => {
  const funds = await connect(t, 'funds');
  const pfv = await connect(t, 'pfv');
  const missing = (result) => result.body.result_state.missing_inputs;
  const description = (domain, name, input) => domain.tools.get(name).inputSchema.properties[input].description;

  // An amount the result asks for is taken only together with 1, 2 or 3 in a second field, which the result shows as blank.
  const valuation = 'funds_reconcile_fund_valuation';
  const { value } = DESCRIBED[valuation];
  const first = await funds.call(valuation, { request: value });
  const asset = (fields) => funds.call(valuation, { request: { ...value, assets: [{ ...value.assets[0], ...fields }] } });
  assert.match(description(funds, valuation, 'request'), /수준\(1, 2, 3\)과 함께/);
  const taken = async (fields) => !(await asset(fields)).refused;
  const shown = Object.keys(first.body.assets[0]);
  const named = missing(first).map((path) => path.split('.').at(-1));
  let count = 0;
  for (const amount of new Set([...named, ...shown])) {
    if (await taken({ [amount]: 100 })) continue;
    for (const second of shown.filter((key) => key !== amount && first.body.assets[0][key] === null)) {
      if (!(await taken({ [amount]: 100, [second]: 2 }))) continue;
      count += 1;
      assert.ok(named.includes(second), 'the result asks for the second field together with the amount');
    }
  }
  assert.equal(count, 1, 'one amount the result asks for needs a second field');
  // An amount without its level is refused and the level is named; a level without its amount is asked for in the result.
  const id = value.assets[0].asset_id;
  const SIDES = ['opening', 'closing'];
  for (const side of SIDES) {
    const [amount, level] = [`${side}_fair_value_krw`, `${side}_level`];
    assert.ok([amount, level].every((name) => description(funds, valuation, 'request').includes(name)), side);
    const without = await asset({ [amount]: 4417 });
    assert.deepEqual(without.body.domain_error_locations, [{ path: `/request/assets/0/${level}`, reason: 'missing' }], side);
    assert.ok(!JSON.stringify(without.body).includes('4417'), 'the amount does not come back');
    const alone = await asset({ [level]: 2 });
    assert.equal(alone.refused, false, side);
    assert.ok(missing(alone).includes(`assets[${id}].${amount}`), `${side}: ${missing(alone)}`);
    assert.ok(!missing(alone).includes(`assets[${id}].${level}`), side);
    assert.equal(await taken({ [amount]: 4417, [level]: 2 }), true, side);
    assert.equal(await taken({ [amount]: 0 }), true, `${side}: 0 needs no level`);
  }
  const both = await asset(Object.fromEntries(SIDES.map((side) => [`${side}_fair_value_krw`, 4417])));
  assert.deepEqual(both.body.domain_error_locations, SIDES.map((side) => ({ path: `/request/assets/0/${side}_level`, reason: 'missing' })));
  assert.equal((await funds.call(valuation, { request: { ...value, assets: [value.assets[0], value.assets[0]] } })).refused, true, 'the same number twice');

  // The other funds tools take each field they ask for on its own.
  for (const [name, input] of [['funds_review_fund_consolidation_inputs', 'request'], ['funds_list_impairment_indicators', 'request']]) {
    let request = DESCRIBED[name].value;
    const open = missing(await funds.call(name, { [input]: request }));
    assert.ok(open.length > 0, name);
    for (const field of open) {
      const path = field.replace(/\[[^\]]+\]/, '.0');
      const tries = await Promise.all([false, 0].map((filled) => funds.call(name, { [input]: withValue(request, path, filled) })));
      assert.ok(tries.some((result) => !result.refused), `${name}: ${field}`);
      request = withValue(request, path, tries[0].refused ? 0 : false);
    }
    assert.deepEqual(missing(await funds.call(name, { [input]: request })), [], name);
  }

  // This review names nothing in missing_inputs until one of its lists is given; the answer says what to add.
  for (const name of DEAL_TOOLS) {
    const [example] = pfv.tools.get(name).inputSchema.properties.deal.examples;
    const result = await pfv.call(name, { deal: example });
    assert.equal(missing(result).length === 0, name === 'pfv_review_pf_structure', name);
    if (name === 'pfv_review_pf_structure') assert.match(JSON.stringify(result.body.answer), /대출.*알려 주세요/);
    assert.match(description(pfv, name, 'deal'), /원 단위 숫자.*0은 정말 없을 때만/);
    assert.match(description(pfv, name, 'deal'), /값을 지어내지 말고 사용자에게 알리세요/);
  }
});
