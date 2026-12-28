/**
 * One running program per domain, shared by every request of the network server.
 *
 * The network server builds a fresh MCP server for each request, so nothing of one caller is left for the next. The
 * domain programs are too slow to start that often; each request gets a view of the shared client instead. Closing a
 * view only detaches it.
 */

import type { ToolContract } from "../domains/discovery.js";
import { hostedArguments } from "../domains/hosted.js";
import { DOMAIN_REGISTRY, type AnyDomainClient, type DomainClientOptions, type DomainEntry } from "../domains/registry.js";
import { makeBridgeError, type StdioDomainStatus } from "../domains/stdio/client.js";
import type { BridgeErrorSuffix } from "../domains/failure-messages.js";

/** A domain that is down is tried again at most this often, and a request waits for the attempt only this long. */
const RETRY_EVERY_MS = 30_000;
const RETRY_WAIT_MS = 5_000;
/** Calls in one domain at the same time, all accounts together: half of the server, so that a domain that hangs leaves room for the others. */
export const MAX_RUNNING_PER_DOMAIN = 16;

const DOMAIN_BUSY = "지금 이 분야에 요청이 몰려 있습니다. 잠시 뒤 다시 시도하세요. 조회한 결과가 없다는 뜻이 아닙니다.";

type Status = StdioDomainStatus<string>;
type Listener = (status: Status) => void;
type ToolResult = Awaited<ReturnType<AnyDomainClient["callToolResult"]>>;

class SharedDomain {
  /** Domain name to public name of every tool, offered or not. */
  readonly publicNames = new Map<string, string>();
  private readonly listeners = new Set<Listener>();
  private started: Promise<unknown> | undefined;
  private retrying: Promise<unknown> | undefined;
  private lastAttempt = 0;
  private running = 0;

  constructor(readonly entry: DomainEntry, private readonly client: AnyDomainClient) {
    client.setStatusListener((status) => { for (const listener of this.listeners) listener(status); });
  }

  /** The first request (or the start of the server) connects; later ones only wait when the domain is down and they need it. */
  private async ready(contracts: readonly ToolContract[], wait: boolean): Promise<void> {
    if (!this.started) {
      this.lastAttempt = Date.now();
      this.started = this.client.initialize(contracts).catch(() => undefined);
    }
    await this.started;
    if (this.client.getStatus().state === "ready") return;
    if (!this.retrying) {
      if (Date.now() - this.lastAttempt < RETRY_EVERY_MS) return;
      this.retrying = this.client.refresh(contracts).catch(() => undefined).finally(() => {
        this.lastAttempt = Date.now();
        this.retrying = undefined;
      });
    }
    if (!wait) return;
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([this.retrying, new Promise((resolve) => { timer = setTimeout(resolve, RETRY_WAIT_MS); })]);
    clearTimeout(timer);
  }

  has(publicName: string): boolean { return [...this.publicNames.values()].includes(publicName); }

  /** needed: whether the request waits for this domain when it is down. */
  view(needed: boolean): AnyDomainClient {
    const { client, listeners, publicNames } = this;
    let own: Listener | undefined;
    const connect = async (contracts: readonly ToolContract[], wait: boolean): Promise<Status> => {
      for (const { domainName, publicName } of contracts) publicNames.set(domainName, publicName);
      await this.ready(contracts, wait);
      return client.getStatus();
    };
    const callToolResult: AnyDomainClient["callToolResult"] = async (name, args) => {
      const allowed = hostedArguments(publicNames.get(name) ?? name, args);
      if ("refused" in allowed) return allowed.refused;
      if (this.running >= MAX_RUNNING_PER_DOMAIN) return { isError: true, content: [{ type: "text", text: DOMAIN_BUSY }] };
      this.running += 1;
      try { return await client.callToolResult(name, allowed.args); } finally { this.running -= 1; }
    };
    return {
      initialize: (contracts = []) => connect(contracts, needed),
      refresh: (contracts = []) => connect(contracts, true),
      getStatus: () => client.getStatus(),
      setStatusListener(listener) {
        if (own) listeners.delete(own);
        own = listener;
        listeners.add(listener);
        listener(client.getStatus());
      },
      async callTool(name, args) {
        const { structuredContent } = await callToolResult(name, args);
        return structuredContent as Record<string, unknown> ?? {};
      },
      callToolResult,
      async close() { if (own) listeners.delete(own); },
    };
  }

  /** Why a tool of this domain that is normally offered cannot be used now. */
  downResult(): ToolResult {
    const { spec } = this.entry;
    const { state, error_code } = this.client.getStatus();
    const suffix = state === "ready" ? "TOOL_MISSING" : error_code?.slice(`${spec.codePrefix}_DOMAIN_`.length) as BridgeErrorSuffix | undefined ?? "UNAVAILABLE";
    // The usual text tells the reader to check variables and versions, which only the one who runs the server can do.
    const error = { ...makeBridgeError(spec, suffix), message: `${spec.label} 도구를 지금 쓸 수 없습니다. 서버 쪽 문제이니 잠시 뒤 다시 시도하세요. 조회한 결과가 없다는 뜻이 아닙니다.` };
    return { isError: true, content: [{ type: "text", text: error.message }], structuredContent: { ...error } };
  }

  close(): Promise<void> { return this.client.close(); }
}

export class SharedDomains {
  private readonly domains: readonly SharedDomain[];

  constructor(clients: DomainClientOptions = {}) {
    this.domains = DOMAIN_REGISTRY.filter((entry) => clients[entry.optionKey] || entry.alwaysOn || entry.configured())
      .map((entry) => new SharedDomain(entry, (clients[entry.optionKey] as AnyDomainClient | undefined) ?? entry.createClient()));
  }

  /** createServer options for one request. needed: the tool it calls, or "all" when it needs every domain. */
  views(needed?: string): DomainClientOptions {
    return Object.fromEntries(this.domains.map((domain) => [domain.entry.optionKey, domain.view(needed === "all" || (needed !== undefined && domain.has(needed)))])) as DomainClientOptions;
  }

  /** Whether the text is a tool name of a connected domain, and so safe to write to the log. */
  isTool(name: string): boolean { return this.domains.some((domain) => domain.has(name)); }

  downResult(publicName: string): ToolResult | undefined { return this.domains.find((domain) => domain.has(publicName))?.downResult(); }

  async close(): Promise<void> { await Promise.allSettled(this.domains.map((domain) => domain.close())); }
}
