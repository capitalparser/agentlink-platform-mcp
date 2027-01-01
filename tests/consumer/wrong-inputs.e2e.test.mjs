// Wrong requests to every labor, pfv and funds tool, through this server and to the domain directly. Both must refuse the
// same requests for the same reasons; the only difference allowed is a field name hidden as "#key". The value put in
// never comes back, nor does a made-up field name, inside an argument (request, deal, ...) or next to the arguments.
// Requests come from the tool list, tests/consumer/fixtures and the domain's own examples (read at run time). It needs the
// variables of the other end-to-end tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { locationFieldsOf } from '../../dist/domains/stdio/location-fields.js';
import { GUIDED_REASONS } from '../../dist/domains/stdio/error-guidance.js';
import { checkGuidance } from '../fixtures/location-cases.mjs';
import { startUpper } from './fixtures/upper.mjs';
import { DEAL_FIELDS, DESCRIBED, withValue, without } from './fixtures/described-inputs.mjs';

const FUNDS_SRC = process.env.AGENTLINK_FUNDS_PFV_E2E_PYTHONPATH;
const SERVERS = {
  labor: ['AGENTLINK_LABOR_HR_E2E_PYTHON', 'AGENTLINK_LABOR_HR_MCP', ['agentlink_labor_hr.server', '--no-ledger-input'], process.env.AGENTLINK_LABOR_HR_E2E_PYTHONPATH],
  pfv: ['AGENTLINK_FUNDS_PFV_E2E_PYTHON', 'AGENTLINK_PFV_MCP', ['agentlink_domain_funds_pfv.pfv.server'], FUNDS_SRC],
  funds: ['AGENTLINK_FUNDS_PFV_E2E_PYTHON', 'AGENTLINK_FUNDS_MCP', ['agentlink_domain_funds_pfv.funds.server'], FUNDS_SRC],
};
const skipFor = (domain) => {
  if (!existsSync(process.env[SERVERS[domain][0]] ?? '')) return `Set ${SERVERS[domain][0]} to run this check.`;
  return domain !== 'labor' && !FUNDS_SRC ? 'Set AGENTLINK_FUNDS_PFV_E2E_PYTHONPATH to run this check.' : false;
};
const SECRET = 'zz-secret-4417';
const MADE_UP = 'hong_gildong_memo';
/** Arguments the examples leave out, and tools without an example. */
const MORE = {
  compute_pf_deal_metrics: { presale_rate_scenarios_bp: [5000], cash_flows: { period_unit: 'month', amounts_krw: [-100, 120] } },
  build_project_monitoring_pack: { evidence: { doc_progress_report: true } },
  list_audit_points: { topics: ['valuation'] }, get_workflow_guide: { workflow_id: 'none' }, get_workflow_contract: { workflow_id: 'none' },
  get_source_evidence: { item_id: 'none' }, search_sources: { query: '요건', limit: 5 },
  search_fund_rules: { query: '평가', topic: 'valuation', fund_type: 'public', as_of: '2026-12-31', limit: 3, offset: 0 },
  search_fund_standards: { query: '자본시장', binding_force: 'statute', applies_to: 'asset_manager', limit: 3, offset: 0 },
  search_rules: { query: '연차', workplace_size: 'five_or_more', as_of: '2026-12-30', limit: 3 },
};

async function connect(t, domain) {
  const [python, prefix, module, path] = SERVERS[domain];
  const command = process.env[python];
  const home = mkdtempSync(join(tmpdir(), 'wrong-inputs-'));
  const native = new Client({ name: 'wrong-inputs', version: '0' });
  t.after(async () => { await native.close(); rmSync(home, { recursive: true, force: true }); });
  const [upper] = await Promise.all([
    startUpper(t, { [`${prefix}_COMMAND`]: command, ...(path ? { [`${prefix}_PYTHONPATH`]: path } : {}) }),
    native.connect(new StdioClientTransport({ command, args: ['-B', '-m', ...module], stderr: 'ignore',
      env: { PATH: process.env.PATH, HOME: home, ...(path ? { PYTHONPATH: path } : {}) } })),
  ]);
  return { upper, direct: (tool, args) => native.callTool({ name: tool, arguments: args }) };
}

/** The domain's own synthetic requests, whole or under an argument name, by schema_version. */
function domainExamples() {
  const dir = join(FUNDS_SRC, '..', 'examples');
  const files = readdirSync(dir).filter((file) => file.endsWith('.json')).map((file) => JSON.parse(readFileSync(join(dir, file), 'utf8')));
  return new Map(files.flatMap((data) => [data, data.request, data.deal]).filter((data) => data?.schema_version).map((data) => [data.schema_version, data]));
}

/** Every request to start from: tool -> list of arguments. */
async function requests(domain, upper) {
  const examples = domain === 'labor' ? new Map() : domainExamples();
  const out = {};
  for (const { name, inputSchema } of await upper.tools()) {
    if (!name.startsWith(`${domain}_`)) continue;
    const tool = name.slice(domain.length + 1);
    const shown = { ...MORE[tool] };
    for (const [input, schema] of Object.entries(inputSchema.properties ?? {})) {
      const own = examples.get(/\(([a-z-]+\.v\d+)\)/.exec(schema.description ?? '')?.[1]);
      if (schema.examples?.length) [shown[input]] = schema.examples;
      else if (own && inputSchema.required?.includes(input)) shown[input] = own;
    }
    if (!Object.keys(shown).length) {
      assert.deepEqual(Object.keys(inputSchema.properties ?? {}).filter((input) => input !== 'detail'), [], `${name}: give it a request to start from`);
      continue;
    }
    const described = DESCRIBED[name];
    const filled = described ? { ...shown, ...described.args, [described.input]: described.value } : 'deal' in shown ? { ...shown, deal: { ...DEAL_FIELDS } } : shown;
    const own = Object.fromEntries(Object.entries(filled).map(([input, value]) => [input, examples.get(value?.schema_version) ?? value]));
    out[tool] = [filled, own];
  }
  return out;
}

/** Paths of every place inside the arguments below the argument itself, lists by their first item. */
function placesIn(value, base = '') {
  if (value === null || typeof value !== 'object') return [];
  const entries = Array.isArray(value) ? Object.entries(value).slice(0, 1) : Object.entries(value);
  return entries.flatMap(([key, inner]) => [`${base}${key}`, ...placesIn(inner, `${base}${key}.`)]);
}
const WRONG = [SECRET, 4417.5, -4417, true, null, [SECRET], { [MADE_UP]: SECRET }, '2026-13-45', 10 ** 15];
function* wrongOnes(args) {
  yield [MADE_UP, { ...args, [MADE_UP]: SECRET }];
  for (const path of placesIn(args)) {
    for (const value of WRONG) yield [path, withValue(args, path, value)];
    if (path.includes('.')) yield [path, without(args, path)];
    const inner = path.split('.').reduce((item, key) => item[key], args);
    if (inner && typeof inner === 'object') yield [path, withValue(args, Array.isArray(inner) ? `${path}.${inner.length}` : `${path}.${MADE_UP}`, SECRET)];
  }
}

/** "Error executing tool x: code: /a/0/b reason, /c reason" -> { code, places } */
function readError(result, tool) {
  const text = result.content[0].text;
  const head = `Error executing tool ${tool}: `;
  assert.ok(text.startsWith(head), text.slice(0, 200));
  const [code, rest] = text.slice(head.length).split(/: (.*)/s);
  return { code, places: rest ? rest.split(', ').map((place) => { const at = place.lastIndexOf(' '); return { path: place.slice(0, at), reason: place.slice(at + 1) }; }) : [] };
}
/** The same place with every name that is not public for this tool hidden. */
const hide = (path, known) => (path === '/' ? path : `/${path.slice(1).split('/').map((part) => (/^\d{1,3}$/.test(part) || known.has(part) ? part : /^\d+$/.test(part) ? '#n' : '#key')).join('/')}`);

for (const domain of Object.keys(SERVERS)) {
  test(`${domain}: a wrong request is refused in the same place, and neither the value nor a made-up name comes back`, { skip: skipFor(domain) }, async (t) => {
    const { upper, direct } = await connect(t, domain);
    const all = await requests(domain, upper);
    const locationDomain = domain === 'labor' ? 'labor_hr' : domain;
    const problems = [];
    const refused = new Set();
    let hidden = 0;
    const check = async (tool, known, path, args) => {
      const [relayed, own] = await Promise.all([upper.call(`${domain}_${tool}`, args), direct(tool, args)]);
      const at = `${tool} ${path}`;
      const text = JSON.stringify(relayed);
      const wrong = (what) => problems.push(`${at}: ${what}: ${text.slice(0, 300)}`);
      const body = relayed.structuredContent ?? {};
      if (relayed.isError !== true) {
        assert.deepEqual([body, relayed.content], [own.structuredContent, own.content], at);
        if (body.status !== 'invalid') return;
      }
      refused.add(tool);
      if (text.includes(SECRET)) wrong('the value came back');
      if (text.includes(MADE_UP)) wrong('the made-up name came back');
      if (relayed.isError !== true) { if (text.includes('#key')) hidden += 1; return; }
      if (path === MADE_UP && !text.includes('도구에 없는 칸이 있습니다: \\"#key')) wrong('a field next to the arguments was not refused');
      if (text.includes('Input validation error')) return; // this server's own check of the arguments, before the domain
      if (own.isError !== true && own.structuredContent?.status !== 'invalid') { wrong('refused here only'); return; }
      if (!body.domain_error_code) { wrong('refused without a reason'); return; }
      const error = readError(own, tool);
      if (error.code !== body.domain_error_code) wrong(`code ${error.code}`);
      for (const { reason } of error.places) if (!GUIDED_REASONS.has(reason)) wrong(`no guidance for ${reason}`);
      const expected = [];
      for (const place of error.places.slice(0, 10)) {
        const shown = { path: hide(place.path, known), reason: place.reason };
        if (!expected.some((one) => one.path === shown.path && one.reason === shown.reason)) expected.push(shown);
      }
      // Two numbered places in a row could spell a number, so the server answers with the code alone (domain-error.ts).
      if (error.places.slice(0, 10).some(({ path: place }) => /\/\d+\/\d+(?:\/|$)/.test(place))) expected.length = 0;
      const got = body.domain_error_locations ?? [];
      const cut = body.domain_error_locations_truncated ? got.length : Math.max(expected.length, got.length);
      try { assert.deepEqual(got, expected.slice(0, cut)); } catch { wrong(`expected ${JSON.stringify(expected)}`); }
      if (Boolean(body.domain_error_locations_truncated) !== (error.places.length > 10 || cut < expected.length)) wrong('cut short without saying so');
      if (got.length) checkGuidance(assert, relayed, at);
      if (got.some(({ path: place }) => place.includes('#key'))) hidden += 1;
    };
    for (const [tool, starts] of Object.entries(all)) {
      const known = new Set([...locationFieldsOf(locationDomain, tool), ...Object.keys((await upper.tools()).find(({ name }) => name === `${domain}_${tool}`).inputSchema.properties)]);
      for (const start of starts) {
        const jobs = [...wrongOnes(start)];
        for (let i = 0; i < jobs.length; i += 40) await Promise.all(jobs.slice(i, i + 40).map(([path, args]) => check(tool, known, path, args)));
      }
    }
    assert.deepEqual(problems.slice(0, 20), [], `${problems.length} problems`);
    assert.deepEqual(Object.keys(all).filter((tool) => !refused.has(tool)), [], 'every tool refused something');
    assert.ok(hidden > 0, 'a made-up name was hidden');
  });
}

test('many and long locations: the first ones come back, the rest is said to be cut', { skip: skipFor('pfv') }, async (t) => {
  const { upper, direct } = await connect(t, 'pfv');
  const { value } = DESCRIBED.pfv_precheck_loan_drawdown;
  const wrongAll = (part) => Object.fromEntries(Object.keys(value[part]).map((name) => [name, SECRET]));
  const few = await upper.call('pfv_precheck_loan_drawdown', { request: { ...value, uses: wrongAll('uses') } });
  assert.equal(few.structuredContent.domain_error_locations.length, Object.keys(value.uses).length);
  assert.equal('domain_error_locations_truncated' in few.structuredContent, false);
  const args = { request: { ...value, uses: wrongAll('uses'), facility: wrongAll('facility'), progress: wrongAll('progress') } };
  const [many, own] = await Promise.all([upper.call('pfv_precheck_loan_drawdown', args), direct('precheck_loan_drawdown', args)]);
  const { places } = readError(own, 'precheck_loan_drawdown');
  assert.ok(places.length > 10);
  const got = many.structuredContent.domain_error_locations;
  assert.deepEqual(got, places.slice(0, got.length));
  assert.equal(many.structuredContent.domain_error_locations_truncated, true);
  assert.ok(got.length > 5 && got.length <= 10 && got.reduce((sum, { path, reason }) => sum + path.length + reason.length, 0) <= 600);
  checkGuidance(assert, many, 'many');

  const rows = { ...DESCRIBED.pfv_build_project_monitoring_pack.value };
  rows.periods = Array.from({ length: 20 }, () => ({ ...rows.periods[0], planned_presale_contracted_krw: SECRET, [MADE_UP]: SECRET }));
  const months = await upper.call('pfv_build_project_monitoring_pack', { request: rows });
  assert.ok(months.structuredContent.domain_error_locations.some(({ path }) => path === '/request/periods/1/planned_presale_contracted_krw'));
  assert.equal(months.structuredContent.domain_error_locations_truncated, true);
  for (const result of [few, many, months]) assert.ok(!JSON.stringify(result).includes(SECRET) && !JSON.stringify(result).includes(MADE_UP));
});
