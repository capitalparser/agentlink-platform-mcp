// Starts the network server (node dist/http/main.js) over replay children, with made-up accounts.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { ACCOUNTS_SCHEMA, keyDigest, newKey, writePrivateJson } from '../../dist/http/accounts.js';

export const MAIN = fileURLToPath(new URL('../../dist/http/main.js', import.meta.url));
export const account = (id, key, more = {}) => ({ id, key_sha256: keyDigest(key), ...more });
export const accountsFile = (...accounts) => ({ schema_version: ACCOUNTS_SCHEMA, accounts });

export function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'agentlink-http-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** accounts: {id: {...limits}}. Returns their keys, the address, and the log lines as text. */
export async function startHttp(t, accounts, env = {}) {
  const dir = tempDir(t);
  const accountsPath = join(dir, 'accounts.json');
  const keys = Object.fromEntries(Object.keys(accounts).map((id) => [id, newKey()]));
  const write = (rows) => writePrivateJson(accountsPath, accountsFile(...Object.entries(rows).map(([id, more]) => account(id, keys[id], more))));
  write(accounts);
  const usagePath = join(dir, 'usage.json');
  const child = spawn(process.execPath, [MAIN], { stdio: ['ignore', 'pipe', 'pipe'], env: {
    PATH: process.env.PATH ?? '', HOME: dir, TMPDIR: dir, AGENTLINK_CREDENTIALS_PATH: join(dir, 'none.json'), AGENTLINK_HTTP_PORT: '0',
    AGENTLINK_HTTP_ACCOUNTS_FILE: accountsPath, AGENTLINK_HTTP_USAGE_FILE: usagePath, ...env,
  } });
  const log = [];
  createInterface({ input: child.stdout }).on('line', (line) => log.push(line));
  let stderr = '';
  const exited = new Promise((resolve) => child.on('exit', resolve));
  const port = await new Promise((resolve, reject) => {
    child.stderr.on('data', (chunk) => { stderr += chunk; const found = /port (\d+)\./.exec(stderr); if (found) resolve(Number(found[1])); });
    exited.then((code) => reject(new Error(`exited ${code}: ${stderr}`)));
  });
  const stop = () => { child.kill('SIGTERM'); return exited; };
  t.after(stop);
  const url = `http://127.0.0.1:${port}/mcp`;
  return {
    keys, port, url, log, write, usagePath, stop, get stderr() { return stderr; },
    async connect(id) {
      const client = new Client({ name: 'http-test', version: '0' });
      t.after(() => client.close());
      await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { authorization: `Bearer ${keys[id]}` } } }));
      return client;
    },
    post: (body, headers = {}, more = {}) => fetch(url, {
      method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), ...more,
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers },
    }),
  };
}

export const callTool = (name, args = {}, id = 1) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });
