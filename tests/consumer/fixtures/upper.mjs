// Starts the built upper server (node dist/index.js) over stdio, the way a consumer does.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { DOMAINS } from './contracts.mjs';

const ENTRY = fileURLToPath(new URL('../../../dist/index.js', import.meta.url));
export const REPLAY_CHILD = fileURLToPath(new URL('./replay-child.mjs', import.meta.url));

/**
 * env: domain environment variables only. Nothing else of the caller's environment reaches the server.
 * The server lists every tool (AGENTLINK_TOOLSET=all) unless env says otherwise: the consumer tests cover the draft
 * tools too. Pass AGENTLINK_TOOLSET: undefined to start it the way a consumer who sets nothing does.
 */
export async function startUpper(t, env) {
  const home = mkdtempSync(join(tmpdir(), 'consumer-v1-'));
  const transport = new StdioClientTransport({
    command: process.execPath, args: [ENTRY], cwd: home, stderr: 'pipe',
    env: { PATH: process.env.PATH ?? '', HOME: home, TMPDIR: home, AGENTLINK_CREDENTIALS_PATH: join(home, 'none.json'), AGENTLINK_TOOLSET: 'all', ...env },
  });
  let stderr = '';
  transport.stderr?.on('data', (chunk) => { stderr += String(chunk); });
  const client = new Client({ name: 'consumer-v1', version: '0' });
  t.after(async () => { await client.close(); rmSync(home, { recursive: true, force: true }); });
  await client.connect(transport);
  return {
    client, get stderr() { return stderr; },
    call: (name, args = {}) => client.callTool({ name, arguments: args }),
    async tools() {
      const tools = [];
      let cursor;
      do {
        const page = await client.listTools(cursor ? { cursor } : undefined);
        tools.push(...page.tools);
        cursor = page.nextCursor;
      } while (cursor);
      return tools;
    },
    status: async (args = {}) => (await client.callTool({ name: 'agentlink_bridge_status', arguments: args })).structuredContent,
  };
}

/** Environment that runs replay children: {tax: {...config}, rnd: {...}}. Domains left out stay unconfigured. */
export function replayEnv(t, configs) {
  const dir = mkdtempSync(join(tmpdir(), 'consumer-v1-config-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const env = {};
  for (const [domain, config] of Object.entries(configs)) {
    const file = join(dir, `${domain}.json`);
    writeFileSync(file, JSON.stringify(config));
    env[`AGENTLINK_${domain.toUpperCase()}_MCP_COMMAND`] = process.execPath;
    env[`AGENTLINK_${domain.toUpperCase()}_MCP_ARGS`] = JSON.stringify([REPLAY_CHILD, domain, file]);
  }
  return { env, dir };
}

/** Every status row must name exactly the tools that tools/list shows for that domain. */
export function mismatchedDomains(status, tools) {
  return DOMAINS.filter((domain) => {
    const prefix = domain === 'labor_hr' ? 'labor_' : `${domain}_`;
    const listed = tools.map((tool) => tool.name).filter((name) => name.startsWith(prefix)).sort();
    const row = status[domain];
    return JSON.stringify(listed) !== JSON.stringify([...row.verified_tool_names].sort()) || row.verified_tool_count !== listed.length;
  });
}
