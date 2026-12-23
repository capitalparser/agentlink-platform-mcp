// The "installed" fixtures against installed domains, through node dist/index.js over stdio.
// Set AGENTLINK_RND_E2E_PYTHON and AGENTLINK_SUBSIDY_E2E_PYTHON (AGENTLINK_TEST_TAX_PYTHON adds the tax cases).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mismatchedDomains, startUpper } from './fixtures/upper.mjs';

const ROOT = fileURLToPath(new URL('../fixtures/consumer-v1/', import.meta.url));
const read = (id, file) => JSON.parse(readFileSync(join(ROOT, id, file), 'utf8'));
const PYTHON = {
  rnd: process.env.AGENTLINK_RND_E2E_PYTHON,
  subsidy: process.env.AGENTLINK_SUBSIDY_E2E_PYTHON,
  tax: process.env.AGENTLINK_TEST_TAX_PYTHON,
};
const missing = (domain) => (PYTHON[domain] && existsSync(PYTHON[domain]) ? false : `No installed ${domain} Python was given.`);
const env = Object.fromEntries(Object.keys(PYTHON).filter((domain) => !missing(domain)).map((domain) => [`AGENTLINK_${domain.toUpperCase()}_MCP_COMMAND`, PYTHON[domain]]));
const at = (value, path) => path.split('.').reduce((node, key) => node?.[key], value);

/** Paths where the reduced fixture says something the live value does not. Array items may sit at any index. */
function differences(expected, actual, path, replaced) {
  if (replaced.some((pattern) => pattern.length === path.length && pattern.every((part, index) => part === '*' || part === path[index]))) return [];
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || (expected.length === 0 && actual.length > 0)) return [path.join('.')];
    return expected.flatMap((item, index) => (actual.some((other) => differences(item, other, [...path, String(index)], replaced).length === 0) ? [] : [[...path, index].join('.')]));
  }
  if (expected && typeof expected === 'object') {
    return Object.keys(expected).flatMap((key) => differences(expected[key], actual?.[key], [...path, key], replaced));
  }
  return expected === actual ? [] : [path.join('.')];
}

const cases = readdirSync(ROOT, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name)
  .filter((id) => read(id, 'response.json').about.shape === 'installed' && read(id, 'request.json').calls.every((call) => call.name));
for (const id of cases) {
  const { calls } = read(id, 'request.json');
  test(`installed ${id}`, { skip: missing(calls[0].name.split('_')[0]) }, async (t) => {
    const upper = await startUpper(t, env);
    const { about, responses } = read(id, 'response.json');
    const replaced = (about.replaced_values ?? []).map((path) => path.split('.'));
    const links = read(id, 'expected.json').follow_up ?? [];
    const live = {};
    for (const call of calls) {
      const args = { ...call.arguments };
      for (const link of links.filter((item) => item.call === call.id)) args[link.argument] = at(live, link.from);
      live[call.id] = await upper.call(call.name, args);
      if (!about.reduced) assert.deepEqual(live[call.id], responses[call.id]);
      else assert.deepEqual(differences({ ...responses[call.id], content: undefined }, { ...live[call.id], content: undefined }, [call.id], replaced), []);
    }
  });
}

for (const domain of ['rnd', 'subsidy']) {
  test(`installed ${domain}: status matches the list, and the narrower limits in compatibility.json are the real ones`, { skip: missing(domain) }, async (t) => {
    const upper = await startUpper(t, env);
    const status = await upper.status();
    assert.equal(status[domain].state, 'ready');
    assert.deepEqual(mismatchedDomains(status, await upper.tools()), []);
    const failed = async (name, args) => (await upper.call(name, args)).isError === true;
    const { tools } = JSON.parse(readFileSync(join(ROOT, 'compatibility.json'), 'utf8')).domains[domain];
    const limited = tools.filter((tool) => tool.installed_domain_limits);
    assert.ok(limited.length > 0);
    for (const { name, installed_domain_limits: { limit, query_characters: characters } } of limited) {
      const base = name.endsWith('get_source_evidence') ? { source_id: 'unknown-source' } : {};
      if (limit) assert.deepEqual([await failed(name, { ...base, limit }), await failed(name, { ...base, limit: limit + 1 })], [false, true], name);
      if (characters) assert.deepEqual([await failed(name, { query: 'x'.repeat(characters) }), await failed(name, { query: 'x'.repeat(characters + 1) })], [false, true], name);
    }
    assert.equal(await failed(`${domain}_get_source_evidence`, { source_id: 'unknown-source', limit: 200 }), true);
  });
}
