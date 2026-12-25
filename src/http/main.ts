#!/usr/bin/env node
/** Starts the network server from its variables: node dist/http/main.js. See docs/HTTP_SERVER.md. */

import { AccountBook } from "./accounts.js";
import { HttpMcpServer } from "./server.js";
import { Usage } from "./usage.js";

const LOOPBACK = ["127.0.0.1", "localhost", "[::1]"];

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

const list = (name: string): string[] => (process.env[name] ?? "").split(",").map((item) => item.trim()).filter(Boolean);

const host = process.env.AGENTLINK_HTTP_HOST || "127.0.0.1";
const rawPort = process.env.AGENTLINK_HTTP_PORT || "8787";
const port = /^\d{1,5}$/.test(rawPort) && Number(rawPort) <= 65_535 ? Number(rawPort) : stop("AGENTLINK_HTTP_PORT must be a port number.");
const accountsPath = process.env.AGENTLINK_HTTP_ACCOUNTS_FILE || stop("Set AGENTLINK_HTTP_ACCOUNTS_FILE to the accounts file.");
const allowedHosts = list("AGENTLINK_HTTP_ALLOWED_HOSTS").map((name) => name.toLowerCase());
const local = ["127.0.0.1", "localhost", "::1"].includes(host);
// The keys travel in every request, so other machines may only come in through something that adds HTTPS.
if (!local && process.env.AGENTLINK_HTTP_BEHIND_HTTPS !== "1") stop("AGENTLINK_HTTP_HOST opens the server to other machines. Put an HTTPS proxy in front and set AGENTLINK_HTTP_BEHIND_HTTPS=1.");
if (!local && allowedHosts.length === 0) stop("Set AGENTLINK_HTTP_ALLOWED_HOSTS to the public host name.");

// Fixed text only: a parse error could repeat what is in the file.
let accounts: AccountBook;
try { accounts = new AccountBook(accountsPath); } catch { stop("The accounts file is missing or has a mistake."); }
let usage: Usage;
try { usage = new Usage(process.env.AGENTLINK_HTTP_USAGE_FILE || undefined); } catch { stop("The usage file has a mistake."); }

const server = new HttpMcpServer({
  accounts, usage, allowedHosts: [...LOOPBACK, ...allowedHosts], allowedOrigins: list("AGENTLINK_HTTP_ALLOWED_ORIGINS"),
  log: (line) => console.log(JSON.stringify(line)),
});

let stopping: Promise<void> | undefined;
const shutdown = () => {
  stopping ??= server.close().catch(() => undefined).then(() => process.exit(0));
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

server.http.on("error", () => { if (!stopping) stop("Could not open the port."); });
await server.start();
if (!stopping) server.http.listen(port, host, () => {
  const address = server.http.address();
  console.error(`AgentLink MCP server is listening on port ${typeof address === "object" && address ? address.port : port}.`);
});
