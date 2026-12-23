// The input fields, choices and required inputs that the tool descriptions name, sent to the real domain packages.
// Each domain runs only when its Python is given (the variables of the other end-to-end tests).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startUpper } from './fixtures/upper.mjs';
import { CHOICES, VAT_EVIDENCE_STATES, DEAL_FIELDS, DEAL_TOOLS, DESCRIBED, REQUIRED_WORDING, describedPaths, at, without, withValue } from './fixtures/described-inputs.mjs';

const FUNDS_SRC = process.env.AGENTLINK_FUNDS_PFV_E2E_PYTHONPATH;
const PYTHON = {
  tax: ['AGENTLINK_TEST_TAX_PYTHON', 'AGENTLINK_TAX_MCP'],
  subsidy: ['AGENTLINK_SUBSIDY_E2E_PYTHON', 'AGENTLINK_SUBSIDY_MCP'],
  rnd: ['AGENTLINK_RND_E2E_PYTHON', 'AGENTLINK_RND_MCP'],
  pfv: ['AGENTLINK_FUNDS_PFV_E2E_PYTHON', 'AGENTLINK_PFV_MCP', FUNDS_SRC],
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
        }, '');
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
      const required = REQUIRED_WORDING[name] ?? {};
      for (const [wording, path] of Object.entries(required)) {
        if (!(await send(without(example, path))).asks) wrong.push(`${name}: "${wording}" (${path}) is called required, but nothing asks for it`);
      }
      const told = new Set(Object.values(required).map((path) => path.split('.')[0]));
      for (const key of Object.keys(example)) {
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
    // A party number belongs inside an arrangement, an undertaking or a tranche, never next to deal_id.
    for (const key of ['trustee_party_id', 'provider_party_id', 'lender_party_ids']) {
      const misplaced = await call(name, { deal: { ...deal, [key]: 'TRUST-01' } });
      assert.equal(misplaced.refused, true, `${name}: ${key}`);
      assert.deepEqual(misplaced.body.domain_error_locations, [{ path: `/deal/${key}`, reason: 'extra_forbidden' }], `${name}: ${key}`);
    }
  }
});
