// Stdio child for connection-time checks. argv: silent (reads, never answers; exits when its input closes)
// or <milliseconds> (waits that long, then serves one read-only tool, ping).
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';

const [mode] = process.argv.slice(2);
if (mode === 'silent') process.stdin.resume();
else {
  await new Promise((resolve) => setTimeout(resolve, Number(mode)));
  const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
  const server = new Server({ name: 'slow-child', version: '0' }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: [{ name: 'ping', inputSchema: { type: 'object', properties: {} }, annotations }] }));
  server.setRequestHandler(CallToolRequestSchema, async () => ({ content: [{ type: 'text', text: '{}' }], structuredContent: {} }));
  await server.connect(new StdioServerTransport());
}
