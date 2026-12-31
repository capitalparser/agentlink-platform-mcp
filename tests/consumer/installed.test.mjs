// The "installed" fixtures against installed domains, through node dist/index.js over stdio.
// Set AGENTLINK_RND_E2E_PYTHON and AGENTLINK_SUBSIDY_E2E_PYTHON (AGENTLINK_TEST_TAX_PYTHON adds the tax cases).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { domainContracts } from './fixtures/contracts.mjs';
import { compareOptions, differences } from './fixtures/compare.mjs';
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
// The recorded replies are older than the written `answer` and `data_basis`. Both must now be there as an object, the same in the text
// and in the data; the rest must still equal the record. Only a plain list, { result: [...] }, has none in full: it says where
// its data comes from in `_meta`, which must reach the caller as the domain wrote it.
const plainList = ({ structuredContent }) => Array.isArray(structuredContent.result) && Object.keys(structuredContent).length === 1;
const BASIS = 'agentlink/data_basis';
const sourced = (row) => ['stored', 'live'].includes(row.path) && Boolean(row.label_ko);
function withoutAnswer(reply, id) {
  const { answer, data_basis: basis, ...rest } = reply.structuredContent;
  assert.ok(basis.every(sourced), `${id} must say where its data comes from`);
  assert.ok(answer && typeof answer === 'object' && !Array.isArray(answer) && Object.keys(answer).length > 0, `${id} must carry a written answer`);
  const { answer: written, data_basis: told, ...text } = JSON.parse(reply.content[0].text);
  assert.deepEqual([written, told], [answer, basis], id);
  return { ...reply, content: [{ ...reply.content[0], text: JSON.stringify(text, null, 2) }, ...reply.content.slice(1)], structuredContent: rest };
}
const MODULE = { rnd: 'agentlink_domain_rnd', subsidy: 'agentlink_domain_subsidy', tax: 'agentlink_tax.server' };
/** The same calls on the domain itself, without this server. */
async function startDomain(t, domain) {
  const home = mkdtempSync(join(tmpdir(), 'installed-'));
  const client = new Client({ name: 'installed', version: '0' });
  t.after(async () => { await client.close(); rmSync(home, { recursive: true, force: true }); });
  await client.connect(new StdioClientTransport({ command: PYTHON[domain], args: ['-B', '-m', MODULE[domain]], stderr: 'ignore',
    env: { PATH: process.env.PATH, HOME: home, AGENTLINK_CREDENTIALS_PATH: join(home, 'none.json') } }));
  const domainNames = new Map(domainContracts(domain, McpServer).contracts.map((contract) => [contract.publicName, contract.domainName]));
  return (name, args) => client.callTool({ name: domainNames.get(name), arguments: args });
}
/** The same call made again is equal except for its time. */
const withoutClock = (value) => JSON.parse(JSON.stringify(value).replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|\+0[09]:00)/g, 'TIME'));
const at = (value, path) => path.split('.').reduce((node, key) => node?.[key], value);

const cases = readdirSync(ROOT, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name)
  .filter((id) => read(id, 'response.json').about.shape === 'installed' && read(id, 'request.json').calls.every((call) => call.name));
for (const id of cases) {
  const { calls } = read(id, 'request.json');
  test(`installed ${id}`, { skip: missing(calls[0].name.split('_')[0]) }, async (t) => {
    const domain = calls[0].name.split('_')[0];
    const [upper, direct] = await Promise.all([startUpper(t, env), startDomain(t, domain)]);
    const { about, responses } = read(id, 'response.json');
    const links = read(id, 'expected.json').follow_up ?? [];
    const live = {};
    for (const call of calls) {
      const args = { ...call.arguments };
      for (const link of links.filter((item) => item.call === call.id)) args[link.argument] = at(live, link.from);
      live[call.id] = await upper.call(call.name, args);
      let compared = live[call.id];
      if (!compared.isError) {
        // The written answer is there, and the whole reply is the one that the domain itself gives.
        const { content, structuredContent, _meta } = await direct(call.name, args);
        const list = domain !== 'tax' && plainList(compared);
        if (list) {
          const { _meta: { [BASIS]: basis, ...meta }, ...rest } = compared;
          assert.ok(basis.length > 0 && basis.every(sourced), `${id} must say where its data comes from`);
          assert.deepEqual(withoutClock(basis), withoutClock(_meta[BASIS]), id);
          compared = Object.keys(meta).length ? { ...rest, _meta: meta } : rest;
        } else compared = withoutAnswer(compared, id);
        const reply = [live[call.id].content, live[call.id].structuredContent];
        assert.deepEqual(withoutClock(reply), withoutClock([content, structuredContent]), id);
      }
      if (!about.reduced) assert.deepEqual(compared, responses[call.id]);
      else assert.deepEqual(differences({ ...responses[call.id], content: undefined }, { ...live[call.id], content: undefined }, [call.id], compareOptions(about)), []);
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
