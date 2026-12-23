// Stdio fixture serving the recorded agentlink-domain-labor-hr tools/list.
// argv: [mode] [...rest]; mode is ok | ledger | mismatch | missing | legacy | optional-annotations | optional-schema.
// legacy drops the optional tools added after 2fabb03; optional-* break only draft_pay_statements. "ledger" also advertises the raw
// ledger tool, as a child started without --no-ledger-input would.
import { readFileSync } from 'node:fs';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';

const [mode = 'ok'] = process.argv.slice(2);
let tools = structuredClone(JSON.parse(readFileSync(new URL('./domain-tools.99a5904.json', import.meta.url), 'utf8')).tools);
if (mode === 'ledger') tools.push({ name: 'extract_payroll_facts', inputSchema: { type: 'object', properties: { ledger_path: { title: 'Ledger Path' } }, required: ['ledger_path'] }, annotations: tools[0].annotations });
if (mode === 'mismatch') tools.find((t) => t.name === 'review_pay_components').inputSchema.properties.workplace_size = { type: 'integer' };
if (mode === 'missing') tools = tools.filter((t) => t.name !== 'prepare_labor_audit_workpaper');
if (mode === 'legacy') tools = tools.filter((t) => !['draft_employment_contract', 'build_onboarding_offboarding_checklist', 'draft_pay_statements'].includes(t.name));
if (mode === 'optional-annotations') tools.find((t) => t.name === 'draft_pay_statements').annotations = { ...tools[0].annotations, openWorldHint: true };
if (mode === 'optional-schema') tools.find((t) => t.name === 'draft_pay_statements').inputSchema.properties.payment_facts = { type: 'string' };

const server = new Server({ name: 'fake-labor-hr', version: '0' }, { capabilities: { tools: {} } });
server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));
server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
  const args = params.arguments ?? {};
  const signal = JSON.stringify(args);
  // FAKE_TEXT=<text> anywhere in the arguments answers with "Error executing tool <name>: <text>".
  const fakeText = signal.match(/"FAKE_TEXT=((?:[^"\\]|\\.)*)"/);
  if (fakeText) return { isError: true, content: [{ type: 'text', text: `Error executing tool ${params.name}: ${JSON.parse(`"${fakeText[1]}"`)}` }] };
  if (signal.includes('FAKE_RAW_ERROR')) return { isError: true, content: [{ type: 'text', text: `Error executing tool ${params.name}: RAW_DOMAIN_SECRET 900101-1234567` }] };
  if (signal.includes('FAKE_CRASH')) process.exit(3);
  const structuredContent = signal.includes('FAKE_ARGV')
    ? { argv: process.argv.slice(2), env: { ...process.env } }
    : { schema_version: 'labor-hr-echo.v1', tool: params.name, args, decision_use_allowed: false };
  return { content: [{ type: 'text', text: JSON.stringify(structuredContent) }], structuredContent };
});
await server.connect(new StdioServerTransport());
