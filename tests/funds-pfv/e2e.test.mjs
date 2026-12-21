import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../../dist/server.js';
import { PfvDomainClient, pfvConfigFromEnv } from '../../dist/domains/pfv/bridge.js';
import { FundsDomainClient, fundsConfigFromEnv } from '../../dist/domains/funds/bridge.js';
import { memoryDomainClient } from '../tax/fixtures/memory-domain-client.mjs';

const PY = process.env.AGENTLINK_FUNDS_PFV_E2E_PYTHON;
const SRC = process.env.AGENTLINK_FUNDS_PFV_E2E_PYTHONPATH;
const skip = !PY || !existsSync(PY) || !SRC || !existsSync(join(SRC, 'agentlink_domain_funds_pfv'))
  ? 'Set AGENTLINK_FUNDS_PFV_E2E_PYTHON to a Python with mcp/pydantic and AGENTLINK_FUNDS_PFV_E2E_PYTHONPATH to agentlink-domain-funds-pfv/src.' : false;

test('E2E: real agentlink-domain-funds-pfv PFV and funds servers behind pfv_/funds_ tools', { skip }, async t => {
  const env = { PATH: process.env.PATH };
  const pfv = new PfvDomainClient(pfvConfigFromEnv({ AGENTLINK_PFV_MCP_COMMAND: PY, AGENTLINK_PFV_MCP_PYTHONPATH: SRC }), env);
  const funds = new FundsDomainClient(fundsConfigFromEnv({ AGENTLINK_FUNDS_MCP_COMMAND: PY, AGENTLINK_FUNDS_MCP_PYTHONPATH: SRC }), env);
  const server = await createServer({ taxDomainClient: memoryDomainClient(), pfvDomainClient: pfv, fundsDomainClient: funds });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'funds-pfv-e2e', version: '0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  t.after(async () => { await client.close(); await server.close(); });

  const status = (await client.callTool({ name: 'agentlink_bridge_status', arguments: {} })).structuredContent;
  assert.equal(status.pfv.state, 'ready', JSON.stringify(status.pfv));
  assert.equal(status.pfv.verified_tool_count, 9);
  assert.equal(status.funds.state, 'ready', JSON.stringify(status.funds));
  assert.equal(status.funds.verified_tool_count, 8);
  const names = (await client.listTools()).tools.map((tool) => tool.name);

  const pfvStatus = await client.callTool({ name: 'pfv_status', arguments: {} });
  assert.equal(pfvStatus.structuredContent.schema_version, 'pfv-status.v1');
  assert.equal(pfvStatus.structuredContent.decision_use_allowed, false);
  const search = await client.callTool({ name: 'pfv_search_sources', arguments: { query: '프로젝트금융투자회사' } });
  assert.equal(search.structuredContent.schema_version, 'pfv-source-search.v1');
  assert.ok(search.structuredContent.results.length > 0);
  const invalid = await client.callTool({ name: 'pfv_check_pf_deal_completeness', arguments: { deal: { unexpected: 1 } } });
  assert.equal(invalid.isError, true);
  assert.equal(invalid.structuredContent.error_code, 'PFV_DOMAIN_TOOL_ERROR');
  assert.equal(invalid.structuredContent.domain_error_code, 'pf_deal_invalid');
  const missing = await client.callTool({ name: 'funds_get_source_evidence', arguments: { item_id: 'no.such.item' } });
  assert.equal(missing.structuredContent.domain_error_code, 'source_not_found');

  const points = await client.callTool({ name: 'funds_list_audit_points', arguments: { topics: ['valuation'] } });
  assert.notEqual(points.isError, true);
  assert.equal(points.structuredContent.decision_use_allowed, false);
  // fund.daily_operation (funds-pfv 9807811+) lists steps without a tool honestly; the bridge passes the guide unchanged.
  const daily = await client.callTool({ name: 'funds_get_workflow_guide', arguments: { workflow_id: 'fund.daily_operation' } });
  assert.notEqual(daily.isError, true);
  const dailySteps = daily.structuredContent.workflows[0].steps;
  assert.ok(dailySteps.some((step) => step.tool === null && step.tool_available === false));
  assert.ok(dailySteps.filter((step) => step.tool).every((step) => names.includes(`funds_${step.tool}`)));
  const pfvGuide = await client.callTool({ name: 'pfv_get_workflow_guide', arguments: {} });
  assert.deepEqual(pfvGuide.structuredContent.workflows.map((w) => w.workflow_id),
    ['pf.structure_review', 'pfv.establishment', 'pf.construction_period', 'pfv.operation']);
  // Tools the PFV guide names that this server does not relay yet; the pfv_get_workflow_guide description says so.
  const unrelayed = pfvGuide.structuredContent.workflows.flatMap((w) => w.steps).map((step) => step.tool)
    .filter((tool) => tool && !names.includes(`pfv_${tool}`));
  assert.deepEqual([...new Set(unrelayed)].sort(), ['build_project_monitoring_pack', 'precheck_loan_drawdown']);
  const fundsStatus = await client.callTool({ name: 'funds_status', arguments: {} });
  assert.equal(fundsStatus.structuredContent.package_version, '0.1.0');
});
