// Stdio fixture whose tools/list schemas come from the public rnd registrations.
import { appendFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { registerRndDomainTools } from '../../../dist/domains/rnd/tools.js';

if (process.argv[2]) appendFileSync(process.argv[2], `${process.pid}\n`);
const omit = new Set((process.argv[3] || '').split(',').filter(Boolean));
const ready = { configured: true, state: 'ready', verified_tool_names: [], verified_tool_count: 0 };
const schemaServer = new McpServer({ name: 'rnd-schema-source', version: '0' });
const registered = registerRndDomainTools(schemaServer, {
  setStatusListener(listener) { listener(ready); },
  async initialize() { return ready; }, async refresh() { return ready; }, getStatus() { return ready; },
  async callTool() { return {}; }, async callToolResult() { return { content: [{ type: 'text', text: '{}' }], structuredContent: {} }; },
  async close() {},
});
const server = new McpServer({ name: 'fake-rnd', version: '0' });
// FAKE_TEXT=<text> anywhere in the arguments answers with "Error executing tool <name>: <text>".
const fakeText = (domainName, args) => {
  const match = JSON.stringify(args).match(/"FAKE_TEXT=((?:[^"\\]|\\.)*)"/);
  return match ? { isError: true, content: [{ type: 'text', text: `Error executing tool ${domainName}: ${JSON.parse(`"${match[1]}"`)}` }] } : undefined;
};
const ok = (structuredContent) => ({ content: [{ type: 'text', text: JSON.stringify(structuredContent) }], structuredContent });
for (let index = 0; index < registered.contracts.length; index++) {
  const { domainName, expectedAnnotations } = registered.contracts[index];
  if (omit.has(domainName)) continue;
  server.registerTool(domainName, { inputSchema: registered.handles[index].inputSchema, annotations: expectedAnnotations },
    async (args) => fakeText(domainName, args) ?? (JSON.stringify(args).includes('FAKE_NAME_SHAPED')
      ? { isError: true, content: [{ type: 'text', text: `Error executing tool ${domainName}: OPAQUE_INPUT_BOUNDARY_VIOLATION: /researchers/0/researcher_ref NAME_SHAPED_ID` }] }
      : JSON.stringify(args).includes('FAKE_CALLER_KEY')
      // A path through a caller-chosen key: the bridge drops every location and keeps only the code.
      ? { isError: true, content: [{ type: 'text', text: `Error executing tool ${domainName}: OPAQUE_INPUT_BOUNDARY_VIOLATION: /extra/HONG-GILDONG INVALID_OPAQUE_ID` }] }
      : JSON.stringify(args).includes('FAKE_OPAQUE')
      ? { isError: true, content: [{ type: 'text', text: `Error executing tool ${domainName}: OPAQUE_INPUT_BOUNDARY_VIOLATION: /researchers/0/researcher_ref INVALID_OPAQUE_ID` }] }
      : JSON.stringify(args).includes('FAKE_INVALID')
      ? { isError: true, content: [{ type: 'text', text: `Error executing tool ${domainName}: rnd_researcher_payroll_invalid` }] }
      : JSON.stringify(args).includes('FAKE_PII')
      // A careless domain that echoes the rejected value; the bridge must never pass this text on.
      ? { isError: true, content: [{ type: 'text', text: `Error executing tool ${domainName}: rejected ${JSON.stringify(args)}` }] }
      : ok({ name: domainName, args, decision_use_allowed: false, env_root: process.env.AGENTLINK_SOURCE_MAINTENANCE_ROOT ?? null,
      leaked_secret: process.env.SECRET_TOKEN ?? null })));
}
await server.connect(new StdioServerTransport());
