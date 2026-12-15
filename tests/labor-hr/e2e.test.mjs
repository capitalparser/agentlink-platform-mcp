import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../../dist/server.js';
import { LaborHrDomainClient, laborHrConfigFromEnv } from '../../dist/domains/labor-hr/bridge.js';
import { memoryDomainClient } from '../tax/fixtures/memory-domain-client.mjs';

const PY = process.env.AGENTLINK_LABOR_HR_E2E_PYTHON;
const SRC = process.env.AGENTLINK_LABOR_HR_E2E_PYTHONPATH;
const skip = !PY || !existsSync(PY) || !SRC || !existsSync(join(SRC, 'agentlink_labor_hr'))
  ? 'Set AGENTLINK_LABOR_HR_E2E_PYTHON to a Python with mcp/pydantic/jsonschema and AGENTLINK_LABOR_HR_E2E_PYTHONPATH to agentlink-domain-labor-hr/services/labor-hr-mcp/src.' : false;

test('E2E: real agentlink-domain-labor-hr server behind labor_ tools, ledger input off', { skip }, async t => {
  const labor = new LaborHrDomainClient(laborHrConfigFromEnv({ AGENTLINK_LABOR_HR_MCP_COMMAND: PY, AGENTLINK_LABOR_HR_MCP_PYTHONPATH: SRC }), { PATH: process.env.PATH });
  const server = await createServer({ taxDomainClient: memoryDomainClient(), laborHrDomainClient: labor });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'labor-hr-e2e', version: '0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  t.after(async () => { await client.close(); await server.close(); });

  const status = (await client.callTool({ name: 'agentlink_bridge_status', arguments: {} })).structuredContent;
  assert.equal(status.labor_hr.state, 'ready', JSON.stringify(status.labor_hr));
  assert.equal(status.labor_hr.verified_tool_count, 9);
  const names = (await client.listTools()).tools.map((tool) => tool.name);
  assert.equal(names.some((name) => /payroll_facts$/.test(name) && name !== 'labor_check_payroll_facts'), false);

  const workflows = await client.callTool({ name: 'labor_list_labor_hr_workflows', arguments: {} });
  assert.notEqual(workflows.isError, true);
  // Synthetic pseudonymous input only.
  const severance = await client.callTool({ name: 'labor_prepare_severance_leave_workpaper', arguments: { request: {
    payee_ref: 'py-00000000000000aa', start_date: '2023-01-01', last_working_day: '2025-12-31', weekly_hours_15_or_more: 'yes',
    last_3_months_wages: [{ month: '2025-10', wages_krw: '3000000' }, { month: '2025-11', wages_krw: '3000000' }, { month: '2025-12', wages_krw: '3000000' }],
    annual_bonus_krw: '0', annual_leave_allowance_krw: '0', attendance_80_percent_each_year: 'yes',
  } } });
  assert.notEqual(severance.isError, true, JSON.stringify(severance));
  assert.equal(severance.structuredContent.decision_use_allowed, false);
  assert.equal(severance.structuredContent.service.separation_date, '2026-01-01');
  assert.equal(severance.structuredContent.legal_figures_status, 'pending_human_check');
  const invalid = await client.callTool({ name: 'labor_prepare_labor_audit_workpaper', arguments: { request: { unexpected: 'VALUE_MUST_NOT_ECHO' } } });
  assert.equal(invalid.structuredContent.status, 'invalid');
  assert.equal(invalid.structuredContent.error_code, 'LABOR_AUDIT_REQUEST_INVALID');
  assert.ok(!JSON.stringify(invalid).includes('VALUE_MUST_NOT_ECHO'), 'errors carry paths, not values');
});
