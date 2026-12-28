/**
 * The network server: MCP Streamable HTTP without sessions, for callers with an access key.
 *
 * POST /mcp takes one JSON-RPC message and answers with JSON. Each request is served by its own MCP server object over
 * the shared domain programs. The log has one line per request with the account, the tool and the result; arguments,
 * answers and keys are never written.
 */

import { createServer as createHttpServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createServer } from "../server.js";
import type { DomainClientOptions } from "../domains/registry.js";
import type { AccountBook, Account } from "./accounts.js";
import { SharedDomains } from "./shared-domains.js";
import type { Refusal, Usage } from "./usage.js";

/** Tool arguments may be up to 256 KiB; the rest is the JSON-RPC envelope and escapes. */
export const MAX_BODY_BYTES = 1_048_576;
/** Requests served at the same time, all accounts together. */
export const MAX_RUNNING_TOTAL = 32;

export interface LogLine {
  at: string;
  account?: string;
  method?: string;
  tool?: string;
  status: number;
  /** Why a request was turned away. */
  refused?: string;
  tool_error?: true;
  ms: number;
}

export interface HttpOptions {
  accounts: AccountBook;
  usage: Usage;
  /** Host header values that are accepted, without the port. */
  allowedHosts: readonly string[];
  /** Values of the Origin header that are accepted. There are no CORS headers yet, so a page in a browser still cannot read the answers. Requests without an Origin header do not come from a page. */
  allowedOrigins?: readonly string[];
  /** Injected clients, for tests. */
  domains?: DomainClientOptions;
  log?: (line: LogLine) => void;
  now?: () => number;
}

const REFUSED: Record<Refusal | "busy", string> = {
  busy: "서버가 바쁩니다. 잠시 뒤 다시 시도하세요. 조회한 결과가 없다는 뜻이 아닙니다.",
  minute: "1분에 쓸 수 있는 횟수를 넘었습니다. 잠시 뒤 다시 시도하세요. 조회한 결과가 없다는 뜻이 아닙니다.",
  day: "오늘 쓸 수 있는 횟수를 다 썼습니다. 한국 시각 자정이 지나면 다시 쓸 수 있습니다. 조회한 결과가 없다는 뜻이 아닙니다.",
  running: "동시에 보낸 요청이 너무 많습니다. 앞의 요청이 끝난 뒤 다시 시도하세요. 조회한 결과가 없다는 뜻이 아닙니다.",
};

class Rejected extends Error {
  constructor(readonly status: number, readonly reason: string, message: string) { super(message); }
}

/** Methods named in the log; anything else could be text the caller made up. */
const METHODS = new Set(["initialize", "notifications/initialized", "notifications/cancelled", "ping", "tools/list", "tools/call"]);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function sendJson(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  if (res.headersSent || res.destroyed) return;
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers });
  res.end(JSON.stringify(body));
}

const rpcError = (id: unknown, message: string) => ({ jsonrpc: "2.0", id: typeof id === "string" || typeof id === "number" ? id : null, error: { code: -32000, message } });

async function readBody(req: IncomingMessage): Promise<string> {
  const tooLarge = () => new Rejected(413, "body_too_large", "요청이 너무 큽니다.");
  if (Number(req.headers["content-length"] ?? 0) > MAX_BODY_BYTES) throw tooLarge();
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw tooLarge();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** Host header without its port; undefined when it is not a plain host. */
function hostName(header: string | undefined): string | undefined {
  try { return header === undefined || /[/@\\?#\s]/.test(header) ? undefined : new URL(`http://${header}`).hostname; } catch { return undefined; }
}

export class HttpMcpServer {
  readonly http: Server;
  private readonly shared: SharedDomains;
  private readonly now: () => number;
  private running = 0;

  constructor(private readonly options: HttpOptions) {
    this.shared = new SharedDomains(options.domains);
    this.now = options.now ?? Date.now;
    this.http = createHttpServer({ headersTimeout: 10_000, requestTimeout: 20_000 }, (req, res) => void this.serve(req, res));
  }

  /** Connects the domains before the first caller arrives. */
  async start(): Promise<void> {
    await (await this.mcpServer("guide")).close();
  }

  private mcpServer(toolset: Account["toolset"], needed?: string) {
    return createServer({ ...this.shared.views(needed), toolset: { selected: toolset }, hosted: true, demo: false });
  }

  private async serve(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const started = performance.now();
    const line: LogLine = { at: new Date(this.now()).toISOString(), status: 0, ms: 0 };
    let hungUp = false;
    res.once("close", () => { hungUp = !res.headersSent; });
    try {
      if (req.url === "/healthz" && req.method === "GET") { sendJson(res, 200, { status: "ok" }); return; }
      await this.mcp(req, res, line);
    } catch (error) {
      const known = error instanceof Rejected;
      if (known) line.refused = error.reason;
      // The rest of a refused body is not read.
      if (!req.complete) res.setHeader("connection", "close");
      if (known && error.status === 401) res.setHeader("www-authenticate", "Bearer");
      if (known && error.status === 405) res.setHeader("allow", "POST");
      sendJson(res, known ? error.status : 500, rpcError(null, known ? error.message : "서버에서 오류가 났습니다. 잠시 뒤 다시 시도하세요."));
    } finally {
      if (req.url !== "/healthz") {
        // 499: the caller hung up before an answer was sent.
        hungUp ||= !res.headersSent;
        line.status = hungUp ? 499 : res.statusCode;
        if (hungUp) line.refused ??= "aborted";
        line.ms = Math.round(performance.now() - started);
        this.options.log?.(line);
      }
    }
  }

  private async mcp(req: IncomingMessage, res: ServerResponse, line: LogLine): Promise<void> {
    if (!this.options.allowedHosts.includes(hostName(req.headers.host) ?? "")) throw new Rejected(403, "host", "허용되지 않은 주소입니다.");
    const { origin } = req.headers;
    if (origin !== undefined && !this.options.allowedOrigins?.includes(origin)) throw new Rejected(403, "origin", "허용되지 않은 웹 페이지입니다.");
    if (req.url !== "/mcp") throw new Rejected(404, "path", "없는 주소입니다.");

    // The key comes first: nothing else about the server is told to a caller without one.
    const key = /^Bearer ([\x21-\x7e]{1,200})$/i.exec(req.headers.authorization ?? "")?.[1];
    const account = key === undefined ? undefined : this.options.accounts.find(key, this.now());
    if (!account) throw new Rejected(401, "key", "접속 키가 없거나 쓸 수 없는 키입니다.");
    line.account = account.id;
    if (req.method !== "POST") throw new Rejected(405, "http_method", "POST로만 부를 수 있습니다.");

    let message: unknown;
    const body = await readBody(req);
    try { message = JSON.parse(body); } catch { throw new Rejected(400, "json", "JSON 형식이 아닙니다."); }
    if (!isRecord(message)) throw new Rejected(400, "not_one_message", "한 번에 메시지 하나만 보낼 수 있습니다.");
    line.method = typeof message.method === "string" && METHODS.has(message.method) ? message.method : "other";
    const toolCall = message.method === "tools/call";
    if (toolCall) {
      const name = isRecord(message.params) ? message.params.name : undefined;
      line.tool = typeof name === "string" && (name === "agentlink_bridge_status" || this.shared.isTool(name)) ? name : "unknown";
    }

    const { id } = message;
    const refuse = (reason: Refusal | "busy", status: number, headers: Record<string, string>) => {
      line.refused = reason;
      const text = REFUSED[reason];
      // A tool result reaches the user through the assistant; an HTTP error would only look like a broken connection.
      if (toolCall && (typeof id === "string" || typeof id === "number")) {
        sendJson(res, 200, { jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text }] } });
      } else {
        sendJson(res, status, rpcError(id, text), headers);
      }
    };
    if (this.running >= MAX_RUNNING_TOTAL) { refuse("busy", 503, { "retry-after": "5" }); return; }
    const admission = this.options.usage.admit(account, toolCall);
    if (admission.refused) { refuse(admission.refused, 429, { "retry-after": String(admission.retryAfterSeconds) }); return; }

    this.running += 1;
    let server: Awaited<ReturnType<typeof createServer>> | undefined;
    try {
      // A tool list is kept by the client, so it waits for every domain; a call waits only for its own.
      server = await this.mcpServer(account.toolset, message.method === "tools/list" ? "all" : line.tool);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      const send = transport.send.bind(transport);
      transport.send = (reply, sendOptions) => {
        if (!("result" in reply) || reply.result.isError !== true) return send(reply, sendOptions);
        line.tool_error = true;
        // The SDK says only "disabled", in English, for a tool whose domain is down. A withheld tool is "not found" and stays so.
        const [first] = Array.isArray(reply.result.content) ? reply.result.content : [];
        const down = line.tool && first?.text === `MCP error -32602: Tool ${line.tool} disabled` ? this.shared.downResult(line.tool) : undefined;
        return send(down ? { ...reply, result: down } : reply, sendOptions);
      };
      await server.connect(transport);
      res.setHeader("cache-control", "no-store");
      await transport.handleRequest(req, res, message);
    } finally {
      this.running -= 1;
      admission.done();
      await server?.close();
    }
  }

  /** Stops taking requests, lets the running ones finish for a moment, then stops the domain programs. */
  async close(graceMs = 5_000): Promise<void> {
    const closed = new Promise<void>((resolve) => { this.http.close(() => resolve()); });
    this.http.closeIdleConnections();
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([closed, new Promise<void>((resolve) => { timer = setTimeout(resolve, graceMs); })]);
    clearTimeout(timer);
    this.http.closeAllConnections();
    await this.shared.close();
    this.options.usage.save();
  }
}
