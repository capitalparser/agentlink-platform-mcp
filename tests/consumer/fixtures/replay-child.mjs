// Stdio stand-in for any of the six domains. tools/list comes from the public registrations in dist/;
// tools/call replays results given in a JSON config, so a test sees what the upper server does with them.
// argv: <tax|rnd|subsidy|labor_hr|pfv|funds> [config.json]
// config: omit [tool], no_options (leave out optional arguments), break_schema tool, results {tool: CallToolResult}, any_result (for every other tool), crash tool, hang tool,
//         down_until path (exit at start until that file exists)
import { existsSync, readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { domainContracts } from './contracts.mjs';

const [domain, configPath] = process.argv.slice(2);
const config = configPath ? JSON.parse(readFileSync(configPath, 'utf8')) : {};
if (config.down_until && !existsSync(config.down_until)) {
  process.stderr.write('CHILD_STDERR_SENTINEL /private/fixture/path\n');
  process.exit(3);
}

const { contracts, handles } = domainContracts(domain, McpServer);
const tools = contracts.map((contract, index) => {
  const inputSchema = structuredClone(contract.inputSchema);
  for (const [name, schema] of Object.entries(config.no_options ? {} : contract.optionalInputSchemas ?? {})) {
    inputSchema.properties[name] = schema.properties[name];
  }
  if (config.break_schema === contract.domainName) {
    for (const name of Object.keys(inputSchema.properties)) inputSchema.properties[name] = { type: 'boolean' };
  }
  return { name: contract.domainName, inputSchema, annotations: handles[index].annotations };
}).filter((tool) => !config.omit?.includes(tool.name));

const server = new Server({ name: `replay-${domain}`, version: '0' }, { capabilities: { tools: {} } });
server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));
server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
  if (config.crash === params.name) process.exit(3);
  if (config.hang === params.name) return new Promise(() => {});
  const structuredContent = { tool: params.name, arguments: params.arguments ?? {} };
  return config.results?.[params.name] ?? config.any_result ?? { content: [{ type: 'text', text: JSON.stringify(structuredContent) }], structuredContent, isError: false };
});
await server.connect(new StdioServerTransport());
