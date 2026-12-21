// Stdio fixture serving the recorded agentlink-domain-funds-pfv tools/list for one domain.
// argv: <pfv|funds> [mode] where mode is ok | mismatch | no_annotations | missing.
import { readFileSync } from 'node:fs';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';

const [domain, mode = 'ok'] = process.argv.slice(2);
const recorded = JSON.parse(readFileSync(new URL('./domain-tools.1791b28.json', import.meta.url), 'utf8')).domains[domain];
let tools = structuredClone(recorded);
if (mode === 'mismatch') tools[2].inputSchema.properties[Object.keys(tools[2].inputSchema.properties)[0]] = { type: 'string' };
if (mode === 'no_annotations') tools = tools.map(({ annotations, ...rest }) => rest);
if (mode === 'missing') tools = tools.slice(1);

const server = new Server({ name: `fake-${domain}`, version: '0' }, { capabilities: { tools: {} } });
server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));
server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
  const args = params.arguments ?? {};
  const signal = JSON.stringify(args);
  if (signal.includes('FAKE_DOMAIN_ERROR')) return { isError: true, content: [{ type: 'text', text: `Error executing tool ${params.name}: ${domain === 'pfv' ? 'pf_deal_invalid' : 'fund_valuation_invalid'}` }] };
  if (signal.includes('FAKE_OPAQUE_FIELD')) return { isError: true, content: [{ type: 'text', text: `Error executing tool ${params.name}: OPAQUE_INPUT_BOUNDARY_VIOLATION: /case/counterparty_ref NAME_SHAPED_ID` }] };
  if (signal.includes('FAKE_OPAQUE_KEY')) return { isError: true, content: [{ type: 'text', text: `Error executing tool ${params.name}: OPAQUE_INPUT_BOUNDARY_VIOLATION: /HONG-GILDONG/ref INVALID_OPAQUE_ID` }] };
  if (signal.includes('FAKE_RAW_ERROR')) return { isError: true, content: [{ type: 'text', text: `Error executing tool ${params.name}: RAW_DOMAIN_SECRET /private/path` }] };
  if (signal.includes('FAKE_CRASH')) process.exit(3);
  if (signal.includes('FAKE_ENV')) { const structuredContent = { env: { ...process.env } }; return { content: [{ type: 'text', text: JSON.stringify(structuredContent) }], structuredContent }; }
  const structuredContent = { schema_version: `${domain}-echo.v1`, tool: params.name, args, decision_use_allowed: false };
  return { content: [{ type: 'text', text: JSON.stringify(structuredContent) }], structuredContent };
});
await server.connect(new StdioServerTransport());
