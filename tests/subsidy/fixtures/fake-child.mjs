// Stdio fixture whose tools/list schemas and annotations come from the public subsidy registrations.
// argv: [pid log] [comma-separated domain tools to omit]
import { appendFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { registerSubsidyDomainTools } from '../../../dist/domains/subsidy/tools.js';

if (process.argv[2]) appendFileSync(process.argv[2], `${process.pid}\n`);
const omit = new Set((process.argv[3] || '').split(',').filter(Boolean));
const ready = { configured: true, state: 'ready', verified_tool_names: [], verified_tool_count: 0 };
const schemaServer = new McpServer({ name: 'subsidy-schema-source', version: '0' });
const registered = registerSubsidyDomainTools(schemaServer, {
  setStatusListener(listener) { listener(ready); },
  async initialize() { return ready; }, async refresh() { return ready; }, getStatus() { return ready; },
  async callTool() { return {}; }, async callToolResult() { return { content: [{ type: 'text', text: '{}' }], structuredContent: {} }; },
  async close() {},
});

const server = new McpServer({ name: 'fake-subsidy', version: '0' });
// Domain error texts keyed by a marker in the arguments (shapes taken from the real domain and Core).
const ERROR_TEXTS = {
  FAKE_TOKEN: 'workflow_finance_invalid',
  FAKE_OPAQUE_SAFE: 'OPAQUE_INPUT_BOUNDARY_VIOLATION: /case/counterparty_ref INVALID_OPAQUE_ID, /#key2 KEY_NOT_IDENTIFIER',
  FAKE_OPAQUE_PATTERNS: 'OPAQUE_INPUT_BOUNDARY_VIOLATION: /case/note RESIDENT_REGISTRATION_NUMBER_PATTERN, ' +
    '/execution_facts/stage PHONE_NUMBER_PATTERN, /a/0 BUSINESS_REGISTRATION_NUMBER_PATTERN, /a/1 EMAIL_ADDRESS_PATTERN, /a/2 CARD_NUMBER_PATTERN',
  FAKE_OPAQUE_KEY: 'OPAQUE_INPUT_BOUNDARY_VIOLATION: /HONG-GILDONG/ref INVALID_OPAQUE_ID',
  FAKE_OPAQUE_FORGED: 'OPAQUE_INPUT_BOUNDARY_VIOLATION: /case HONGGILDONG, /ref INVALID_OPAQUE_ID',
  FAKE_ECHO_TOKEN: 'source_catalog_unknown_source:900101-1234567',
};
const markedError = (domainName, args) => {
  // FAKE_TEXT=<text> anywhere in the arguments answers with "Error executing tool <name>: <text>".
  const text = JSON.stringify(args).match(/"FAKE_TEXT=((?:[^"\\]|\\.)*)"/);
  if (text) return { isError: true, content: [{ type: 'text', text: `Error executing tool ${domainName}: ${JSON.parse(`"${text[1]}"`)}` }] };
  const marker = Object.keys(ERROR_TEXTS).find((key) => JSON.stringify(args).includes(key));
  return marker && { isError: true, content: [{ type: 'text', text: `Error executing tool ${domainName}: ${ERROR_TEXTS[marker]}` }] };
};
const ok = (structuredContent) => ({ content: [{ type: 'text', text: JSON.stringify(structuredContent) }], structuredContent });
for (let index = 0; index < registered.contracts.length; index++) {
  const { domainName, expectedAnnotations } = registered.contracts[index];
  if (omit.has(domainName)) continue;
  server.registerTool(domainName, { inputSchema: registered.handles[index].inputSchema, annotations: expectedAnnotations }, async (args) => markedError(domainName, args) ??
    (JSON.stringify(args).includes('FAKE_PII')
      // A careless domain that echoes the rejected value; the bridge must never pass this text on.
      ? { isError: true, content: [{ type: 'text', text: `Error executing tool ${domainName}: rejected ${JSON.stringify(args)}` }] }
      : ok({ name: domainName, args, nested: { applicability: 'not_determined', values: [1, null, '원문'] },
        env_root: process.env.AGENTLINK_SOURCE_MAINTENANCE_ROOT ?? null })));
}
server.tool('ping', async () => ok({ pid: process.pid }));
server.tool('crash', async () => { console.error('RAW_STDERR /secret/path'); process.exit(3); });
server.tool('sleep', async () => { await new Promise((resolve) => setTimeout(resolve, 1000)); return ok({ slept: true }); });
server.tool('env_check', async () => ok({ env: process.env }));
server.tool('fail', async () => ({ isError: true, content: [{ type: 'text', text: 'RAW_DOMAIN_SECRET /private/path' }] }));
server.tool('missing_structured', async () => ({ content: [{ type: 'text', text: 'RAW_DOMAIN_SECRET /private/path' }] }));
server.tool('array_structured', async () => ({ content: [], structuredContent: [] }));
await server.connect(new StdioServerTransport());
