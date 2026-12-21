import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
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
  assert.equal(status.pfv.verified_tool_count, 11);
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
  // Every tool the PFV guide names (including pf.construction_period's monthly drawdown and monitoring steps) is relayed.
  const unrelayed = pfvGuide.structuredContent.workflows.flatMap((w) => w.steps).map((step) => step.tool)
    .filter((tool) => tool && !names.includes(`pfv_${tool}`));
  assert.deepEqual(unrelayed, []);

  // Monthly construction-period work with the domain's own synthetic examples.
  const example = (file) => JSON.parse(readFileSync(join(SRC, '..', 'examples', file), 'utf8'));
  const drawdown = await client.callTool({ name: 'pfv_precheck_loan_drawdown', arguments: { request: example('pfv-loan-drawdown.synthetic.json') } });
  assert.notEqual(drawdown.isError, true, JSON.stringify(drawdown));
  assert.equal(drawdown.structuredContent.final_decision, 'not_issued');
  assert.equal(drawdown.structuredContent.drawdown_decided, false);
  assert.equal(drawdown.structuredContent.decision_use_allowed, false);
  assert.ok(drawdown.structuredContent.checks.length > 0);
  // Since funds-pfv 1791b28 (Core 0.11.4) the drawdown precheck carries result_state; an unverified condition keeps it open.
  assert.equal(drawdown.structuredContent.result_state.contract, 'result-state.v1');
  assert.notEqual(drawdown.structuredContent.result_state.state, 'ok');
  // Blank facility and progress: every check is not_supplied and information is requested, never a clean result.
  const blank = await client.callTool({ name: 'pfv_precheck_loan_drawdown', arguments: { request: {
    schema_version: 'pfv-loan-drawdown-precheck-input.v1', as_of_date: '2026-12-15',
    case: { case_ref: 'SYN-DD-00', category_id: 'construction', amount_krw: 1, occurred_on: '2026-12-20', counterparty_ref: 'BANK-01' },
  } } });
  assert.notEqual(blank.isError, true, JSON.stringify(blank));
  assert.ok(blank.structuredContent.checks.every((check) => check.status === 'not_supplied'));
  assert.ok(blank.structuredContent.checklist_summary.needs_information > 0);
  assert.equal(blank.structuredContent.result_state.state, 'needs_information');
  assert.ok(blank.structuredContent.result_state.information_requests.length > 0);
  // counterparty_ref is a strict ID field: letters glued to the number (P-BANK1) or a romanised name is NAME_SHAPED_ID.
  // funds-pfv 1eff285 (Core 0.11.5) also refuses a romanised name plus digits (GILDONG7, hongkd01).
  // The bridge passes the field location and never the value.
  for (const named of ['P-BANK1', 'HONG-GILDONG', 'GILDONG7', 'hongkd01']) {
    const rejected = await client.callTool({ name: 'pfv_precheck_loan_drawdown', arguments: { request: {
      schema_version: 'pfv-loan-drawdown-precheck-input.v1', as_of_date: '2026-12-15',
      case: { case_ref: 'SYN-DD-00', category_id: 'construction', amount_krw: 1, occurred_on: '2026-12-20', counterparty_ref: named },
    } } });
    assert.equal(rejected.isError, true);
    assert.equal(rejected.structuredContent.domain_error_code, 'OPAQUE_INPUT_BOUNDARY_VIOLATION');
    assert.deepEqual(rejected.structuredContent.domain_error_locations, [{ path: '/case/counterparty_ref', reason: 'NAME_SHAPED_ID' }]);
    assert.ok(!JSON.stringify(rejected).includes(named));
  }
  const piiDrawdown = await client.callTool({ name: 'pfv_precheck_loan_drawdown', arguments: { request: {
    schema_version: 'pfv-loan-drawdown-precheck-input.v1', as_of_date: '2026-12-15',
    case: { case_ref: 'SYN-DD-01', category_id: 'construction', amount_krw: 1, occurred_on: '2026-12-20', counterparty_ref: '900101-1234567' },
  } } });
  assert.equal(piiDrawdown.isError, true);
  assert.equal(piiDrawdown.structuredContent.domain_error_code, 'OPAQUE_INPUT_BOUNDARY_VIOLATION');
  // The location names the field only; the resident-number-shaped value never comes back.
  assert.ok(!JSON.stringify(piiDrawdown).includes('900101'));
  assert.deepEqual(piiDrawdown.structuredContent.domain_error_locations.map((location) => location.path), ['/case/counterparty_ref']);
  const badDrawdown = await client.callTool({ name: 'pfv_precheck_loan_drawdown', arguments: { request: { schema_version: 'x' } } });
  assert.equal(badDrawdown.isError, true);
  assert.equal(badDrawdown.structuredContent.domain_error_code, 'precheck_loan_drawdown_invalid');

  const monthly = example('pfv-project-monitoring.synthetic.json');
  const pack = await client.callTool({ name: 'pfv_build_project_monitoring_pack', arguments: { request: monthly.request, evidence: monthly.evidence } });
  assert.notEqual(pack.isError, true, JSON.stringify(pack));
  assert.equal(pack.structuredContent.covenant_breach_decided, false);
  assert.equal(pack.structuredContent.submission_ready, false);
  assert.equal(pack.structuredContent.result_state.contract, 'result-state.v1');
  // The example leaves the completion and maturity deadlines blank, so the pack is not ok.
  assert.equal(pack.structuredContent.result_state.state, 'needs_information');
  assert.ok(pack.structuredContent.result_state.completed_count < pack.structuredContent.result_state.checked_count);
  const badPack = await client.callTool({ name: 'pfv_build_project_monitoring_pack', arguments: { request: {} } });
  assert.equal(badPack.isError, true);
  assert.equal(badPack.structuredContent.domain_error_code, 'build_project_monitoring_pack_invalid');

  // Deal tools hold deal and party IDs to the strict shape; the error is the fixed code only.
  const deal = example('pf-deal.synthetic.json');
  const okDeal = await client.callTool({ name: 'pfv_check_pf_deal_completeness', arguments: { deal } });
  assert.equal(okDeal.structuredContent.result_state.contract, 'result-state.v1');
  const namedDeal = await client.callTool({ name: 'pfv_check_pf_deal_completeness', arguments: { deal: { ...deal, deal_id: 'HANGANG-CNT' } } });
  assert.equal(namedDeal.isError, true);
  assert.deepEqual(Object.keys(namedDeal.structuredContent).sort(), ['domain_error_code', 'error_code', 'message', 'schema_version']);
  assert.equal(namedDeal.structuredContent.domain_error_code, 'pf_deal_invalid');
  assert.ok(!JSON.stringify(namedDeal).includes('HANGANG'));

  // A tranche amount left out is a blank input, not zero: the waterfall is not ok until every due is written (0 when not due).
  const waterfall = (tranches) => client.callTool({ name: 'pfv_build_repayment_waterfall', arguments: { request: {
    schema_version: 'pf-repayment-waterfall-input.v1', available_cash_krw: 1000, tranches } } });
  const partial = await waterfall([{ tranche_id: 'T-A', repayment_rank: 1, interest_due_krw: 100, principal_due_krw: 0 },
    { tranche_id: 'T-B', repayment_rank: 2 }]);
  assert.notEqual(partial.isError, true, JSON.stringify(partial));
  assert.equal(partial.structuredContent.result_state.state, 'needs_information');
  const filled = await waterfall([{ tranche_id: 'T-A', repayment_rank: 1, interest_due_krw: 100, principal_due_krw: 0 },
    { tranche_id: 'T-B', repayment_rank: 2, interest_due_krw: 50, principal_due_krw: 0 }]);
  assert.equal(filled.structuredContent.result_state.state, 'ok');

  // Zero search hits are needs_information, not "nothing applies".
  const noHit = await client.callTool({ name: 'funds_search_sources', arguments: { query: 'zzzz없는검색어' } });
  assert.equal(noHit.structuredContent.results.length, 0);
  assert.equal(noHit.structuredContent.result_state.state, 'needs_information');
  const fundsStatus = await client.callTool({ name: 'funds_status', arguments: {} });
  assert.equal(fundsStatus.structuredContent.package_version, '0.1.0');
});
