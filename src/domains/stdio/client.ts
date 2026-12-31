/**
 * Verified stdio bridge shared by every Python domain MCP server. A domain is described by a
 * StdioDomainSpec; what really differs per domain (extra inherited variables, a state root, masked
 * domain errors) is an optional field on that spec.
 */

import { failureMessage, type BridgeErrorSuffix } from "../failure-messages.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { DEFAULT_INHERITED_ENV_VARS, StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { CallToolResultSchema, ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js";
import { discoverAndVerifyTools, DiscoveryFailure, type ToolContract } from "../discovery.js";
import { forwardableArgs, supportedInputs } from "../detail-option.js";
import { domainErrorDetail, errorContent, locationFieldsFor, type DomainErrorDetail, type DomainErrorLocation } from "./domain-error.js";
import { locationFieldsOf, type LocationDomain } from "./location-fields.js";

export type DomainState = "not_configured" | "uninitialized" | "ready" | "unavailable" | "invalid" | "closed";

export type BridgeErrorCode<P extends string> = `${P}_DOMAIN_${BridgeErrorSuffix}`;

export interface StdioBridgeError<P extends string> {
  schema_version: string;
  error_code: BridgeErrorCode<P>;
  message: string;
  /** Fixed domain error token (for example "pf_deal_invalid"), only when it is on the bridge allowlist. */
  domain_error_code?: string;
  /** Value-free locations after the code (Core opaque-input rejections, funds-pfv tools), e.g. /case/counterparty_ref NAME_SHAPED_ID. */
  domain_error_locations?: DomainErrorLocation[];
  /** Fixed marker: the domain sent more locations than are returned (only the first 10 are). */
  domain_error_locations_truncated?: true;
  /** Fixed Korean "how to fix it" text, one per returned location in the same order. */
  domain_error_guidance?: string[];
}

export interface StdioDomainStatus<P extends string> {
  configured: boolean;
  state: DomainState;
  error_code?: BridgeErrorCode<P>;
  verified_tool_names: string[];
  verified_tool_count: number;
}

export interface StdioDomainClientLike<P extends string> {
  initialize(contracts: readonly ToolContract[]): Promise<StdioDomainStatus<P>>;
  refresh(contracts?: readonly ToolContract[]): Promise<StdioDomainStatus<P>>;
  getStatus(): StdioDomainStatus<P>;
  setStatusListener(listener: (status: StdioDomainStatus<P>) => void): void;
  callTool(name: string, args: Record<string, unknown>): Promise<Record<string, unknown>>;
  callToolResult(name: string, args: Record<string, unknown>): Promise<CallToolResult>;
  close(): Promise<void>;
}

export interface StdioDomainConfig {
  command: string;
  args: string[];
  pythonPath?: string;
  /** Only for a domain with stateRootChildEnv: passed to the child under that name; never inherited from the parent. */
  stateRoot?: string;
  timeoutMs?: number;
  /**
   * Limit for starting the child and checking its tool list (startup and refresh). Unset: 20 s, or
   * timeoutMs if that is shorter. A child that is slower gets the usual <PREFIX>_DOMAIN_TIMEOUT status.
   */
  connectTimeoutMs?: number;
  configInvalid?: boolean;
}

/** Static description of one optional domain. */
export interface StdioDomainSpec<P extends string> {
  /** Error-code prefix, e.g. "PFV". */
  codePrefix: P;
  /** Korean name used in failure messages, e.g. "PFV". */
  label: string;
  /** Environment prefix, e.g. "AGENTLINK_PFV_MCP". */
  envPrefix: string;
  /** Module arguments used when <envPrefix>_ARGS is unset. */
  defaultArgs: readonly string[];
  /** MCP client name announced to the child. */
  clientName: string;
  /** Error schema version written on every bridge error. */
  errorSchema: string;
  /** Domain error tokens that may be passed through (the raw text never is). */
  domainErrorCodes: ReadonlySet<string>;
  /** Which closed field-name list (location-fields.ts) error locations are checked against. */
  locationDomain?: LocationDomain;
  /** Fixed variables always set in the child environment; they override inherited values. */
  fixedChildEnv?: Readonly<Record<string, string>>;
  /**
   * Child variable that receives the state root. When set, <envPrefix>_STATE_ROOT also turns the domain on
   * and is checked like the command.
   */
  stateRootChildEnv?: string;
  /** Parent variables passed to the child in addition to the common allowlist. */
  extraInheritedEnv?: readonly string[];
  /** Limit for one call when the caller sets none; unset: 30 s. For a domain that reads several pages of an outside site per call. */
  callTimeoutMs?: number;
  /** Keep the SDK's default inherited variables instead of clearing those not on the allowlist. */
  keepSdkDefaultEnv?: true;
  /** A domain tool error is returned as the fixed bridge error only: no domain token, no locations. */
  maskDomainErrors?: true;
}

const ENV_ALLOWLIST = ["PATH", "HOME", "LANG", "LC_ALL", "TZ", "TMPDIR", "PYTHONPATH"];
const DEFAULT_TIMEOUT_MS = 30_000;
/**
 * Start limit when none is set. Six installed domains starting together took at most 9.1 s on Linux (first run after
 * install, one CPU), and 20 s plus about 2 s to end a silent child stays under a client's 30 s wait for initialize.
 */
const DEFAULT_CONNECT_TIMEOUT_MS = 20_000;
const MAX_CONNECT_TIMEOUT_MS = 600_000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function makeBridgeError<P extends string>(spec: StdioDomainSpec<P>, suffix: BridgeErrorSuffix, detail?: string | DomainErrorDetail): StdioBridgeError<P> {
  const extra = typeof detail === "string" ? { domain_error_code: detail } : detail ?? {};
  return {
    schema_version: spec.errorSchema,
    error_code: `${spec.codePrefix}_DOMAIN_${suffix}`,
    message: failureMessage(spec.label, suffix),
    ...extra,
  };
}

/** Bridge error for a full code such as "TAX_DOMAIN_TIMEOUT"; message replaces the fixed text when given. */
export function bridgeErrorForCode<P extends string>(spec: StdioDomainSpec<P>, code: BridgeErrorCode<P>, message?: string): StdioBridgeError<P> {
  const error = makeBridgeError(spec, code.slice(`${spec.codePrefix}_DOMAIN_`.length) as BridgeErrorSuffix);
  return message === undefined ? error : { ...error, message };
}

export function isStdioBridgeError(spec: StdioDomainSpec<string>, value: unknown): boolean {
  return isRecord(value) && value.schema_version === spec.errorSchema && typeof value.error_code === "string";
}

export function stdioDomainConfigured(spec: StdioDomainSpec<string>, env: NodeJS.ProcessEnv = process.env): boolean {
  return env[`${spec.envPrefix}_COMMAND`] !== undefined || env[`${spec.envPrefix}_ARGS`] !== undefined ||
    env[`${spec.envPrefix}_PYTHONPATH`] !== undefined ||
    (spec.stateRootChildEnv !== undefined && env[`${spec.envPrefix}_STATE_ROOT`] !== undefined);
}

export function stdioConfigFromEnv(spec: StdioDomainSpec<string>, env: NodeJS.ProcessEnv = process.env): StdioDomainConfig {
  let args = [...spec.defaultArgs];
  let configInvalid = false;
  const raw = env[`${spec.envPrefix}_ARGS`];
  if (raw !== undefined) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.every((item) => typeof item === "string")) args = parsed as string[];
      else configInvalid = true;
    } catch {
      configInvalid = true;
    }
  }
  const command = env[`${spec.envPrefix}_COMMAND`] ?? "python3";
  if (!command.trim() || command.includes("\0")) configInvalid = true;
  const config: StdioDomainConfig = { command, args, pythonPath: env[`${spec.envPrefix}_PYTHONPATH`] || undefined };
  if (spec.stateRootChildEnv !== undefined) {
    const stateRoot = env[`${spec.envPrefix}_STATE_ROOT`];
    if (stateRoot !== undefined && (!stateRoot.trim() || stateRoot.includes("\0"))) configInvalid = true;
    config.stateRoot = stateRoot || undefined;
  }
  const connectTimeout = env[`${spec.envPrefix}_CONNECT_TIMEOUT_MS`];
  if (connectTimeout !== undefined) {
    // Whole milliseconds from 1 to 600000 (ten minutes); anything else is a configuration error, not a default.
    if (/^[1-9]\d{0,5}$/.test(connectTimeout) && Number(connectTimeout) <= MAX_CONNECT_TIMEOUT_MS) config.connectTimeoutMs = Number(connectTimeout);
    else configInvalid = true;
  }
  return configInvalid ? { ...config, configInvalid: true } : config;
}

/** How long a domain may take to start: connectTimeoutMs, otherwise 20 s or the call limit if that is shorter. */
export function startLimitMs(config: Pick<StdioDomainConfig, "timeoutMs" | "connectTimeoutMs">): number {
  return config.connectTimeoutMs ?? Math.min(config.timeoutMs ?? DEFAULT_TIMEOUT_MS, DEFAULT_CONNECT_TIMEOUT_MS);
}

function childEnv(spec: StdioDomainSpec<string>, config: StdioDomainConfig, env: NodeJS.ProcessEnv): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  if (!spec.keepSdkDefaultEnv) for (const key of DEFAULT_INHERITED_ENV_VARS) out[key] = undefined;
  for (const key of [...ENV_ALLOWLIST, ...(spec.extraInheritedEnv ?? [])]) {
    const value = env[key];
    if (value !== undefined) out[key] = value;
  }
  if (config.pythonPath) out.PYTHONPATH = config.pythonPath;
  if (spec.stateRootChildEnv !== undefined && config.stateRoot) out[spec.stateRootChildEnv] = config.stateRoot;
  return out;
}

interface Generation {
  id: number;
  client: Client;
  transport: StdioClientTransport;
  verified: Set<string>;
  supportedOptionalInputs: Map<string, Set<string>>;
  /** Messages received from the program, also answers that came after their call had run out of time. */
  received: number;
  checking?: true;
}

function mappedSuffix(error: unknown, connecting: boolean): BridgeErrorSuffix {
  if (error instanceof DiscoveryFailure) {
    if (error.code === "DOMAIN_TOOL_MISSING") return "TOOL_MISSING";
    if (error.code === "DOMAIN_SCHEMA_MISMATCH") return "SCHEMA_MISMATCH";
    if (error.code === "DOMAIN_TIMEOUT") return "TIMEOUT";
    return "ERROR";
  }
  if (error instanceof McpError) {
    if (error.code === ErrorCode.RequestTimeout) return "TIMEOUT";
    if (error.code === ErrorCode.ConnectionClosed) return "UNAVAILABLE";
    return "ERROR";
  }
  return connecting ? "UNAVAILABLE" : "ERROR";
}

/** Core opaque-input-boundary.v1 rejection (names, registration, account, phone or card numbers). */
export const OPAQUE_INPUT_BOUNDARY_VIOLATION = "OPAQUE_INPUT_BOUNDARY_VIOLATION";

/**
 * Extract a fixed domain error token from a FastMCP error result. Only the form
 * "Error executing tool <name>: <token>" with an allowlisted token is accepted, either alone or
 * followed by ": <locations>" (Core opaque-input rejections, and funds-pfv tool errors such
 * as "pf_deal_invalid: /deal/parties/0/party_id NAME_SHAPED_ID"). Anything else (tracebacks,
 * paths, user input) is dropped. Only the code is returned here; domainErrorDetail decides which
 * locations, if any, are safe to pass on.
 */
export function domainErrorToken(allowed: ReadonlySet<string>, name: string, result: Record<string, unknown>): string | undefined {
  if (!Array.isArray(result.content) || result.content.length !== 1) return undefined;
  const [item] = result.content;
  if (!isRecord(item) || item.type !== "text" || typeof item.text !== "string") return undefined;
  const prefix = `Error executing tool ${name}: `;
  if (!item.text.startsWith(prefix)) return undefined;
  const token = item.text.slice(prefix.length);
  if (token.startsWith(`${OPAQUE_INPUT_BOUNDARY_VIOLATION}:`)) return OPAQUE_INPUT_BOUNDARY_VIOLATION;
  if (allowed.has(token)) return token;
  const colon = token.indexOf(": ");
  if (colon <= 0) return undefined;
  const code = token.slice(0, colon);
  return allowed.has(code) ? code : undefined;
}

export class StdioDomainClient<P extends string> implements StdioDomainClientLike<P> {
  private generation: Generation | null = null;
  private connecting: Promise<Generation> | null = null;
  private pending: { client: Client; transport: StdioClientTransport; abort: AbortController; id: number } | null = null;
  private contracts: readonly ToolContract[] = [];
  private readonly timeoutMs: number;
  private readonly connectTimeoutMs: number;
  private readonly configInvalid: boolean;
  private readonly stopping = new Set<Promise<void>>();
  private terminal = false;
  private nextGeneration = 1;
  private status: StdioDomainStatus<P> = { configured: true, state: "uninitialized", verified_tool_names: [], verified_tool_count: 0 };
  private statusListener: ((status: StdioDomainStatus<P>) => void) | null = null;

  constructor(
    private readonly spec: StdioDomainSpec<P>,
    private readonly config: StdioDomainConfig = stdioConfigFromEnv(spec),
    private readonly env: NodeJS.ProcessEnv = process.env,
  ) {
    this.timeoutMs = config.timeoutMs ?? spec.callTimeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.connectTimeoutMs = startLimitMs(config);
    this.configInvalid = config.configInvalid === true || typeof config.command !== "string" || !config.command.trim() ||
      config.command.includes("\0") || !Array.isArray(config.args) || !config.args.every((arg) => typeof arg === "string") ||
      !Number.isFinite(this.timeoutMs) || this.timeoutMs <= 0 ||
      !Number.isFinite(this.connectTimeoutMs) || this.connectTimeoutMs <= 0;
    if (this.configInvalid) this.publish({ ...this.status, state: "invalid", error_code: this.code("CONFIG_INVALID") });
  }

  private code(suffix: BridgeErrorSuffix): BridgeErrorCode<P> {
    return `${this.spec.codePrefix}_DOMAIN_${suffix}`;
  }

  private errorResult(suffix: BridgeErrorSuffix, detail?: DomainErrorDetail): CallToolResult {
    const error = makeBridgeError(this.spec, suffix, detail);
    return { isError: true, content: errorContent(error.message, detail), structuredContent: { ...error } };
  }

  private failed(state: DomainState, suffix: BridgeErrorSuffix): StdioDomainStatus<P> {
    return { configured: true, state, error_code: this.code(suffix), verified_tool_names: [], verified_tool_count: 0 };
  }

  setStatusListener(listener: (status: StdioDomainStatus<P>) => void): void {
    this.statusListener = listener;
    listener(this.getStatus());
  }

  getStatus(): StdioDomainStatus<P> {
    return { ...this.status, verified_tool_names: [...this.status.verified_tool_names] };
  }

  private publish(next: StdioDomainStatus<P>): void {
    this.status = { ...next, verified_tool_names: [...next.verified_tool_names] };
    try { this.statusListener?.(this.getStatus()); } catch { /* listener failures cannot affect bridge state */ }
  }

  async initialize(contracts: readonly ToolContract[]): Promise<StdioDomainStatus<P>> {
    if (contracts.length) this.contracts = contracts;
    if (this.terminal) return this.getStatus();
    if (this.configInvalid) {
      this.publish(this.failed("invalid", "CONFIG_INVALID"));
      return this.getStatus();
    }
    try { await this.ensureGeneration(); } catch { /* status contains the safe failure */ }
    return this.getStatus();
  }

  async refresh(contracts?: readonly ToolContract[]): Promise<StdioDomainStatus<P>> {
    if (contracts) this.contracts = contracts;
    if (this.terminal || this.configInvalid) return this.getStatus();
    if (this.generation && this.status.state === "ready") return this.getStatus();
    try { await this.ensureGeneration(); } catch { /* status contains the safe failure */ }
    return this.getStatus();
  }

  private async ensureGeneration(): Promise<Generation> {
    if (this.terminal) throw new Error("closed");
    if (this.generation) return this.generation;
    if (!this.contracts.length) throw new DiscoveryFailure("DOMAIN_SCHEMA_MISMATCH");
    if (!this.connecting) {
      const id = this.nextGeneration++;
      this.connecting = this.openAndVerify(id).finally(() => {
        if (this.connecting) this.connecting = null;
      });
    }
    return this.connecting;
  }

  private async openAndVerify(id: number): Promise<Generation> {
    const deadline = Date.now() + this.connectTimeoutMs;
    const transport = new StdioClientTransport({
      command: this.config.command,
      args: this.config.args,
      env: { ...childEnv(this.spec, this.config, this.env), ...this.spec.fixedChildEnv } as Record<string, string>,
      stderr: "ignore",
    });
    const originalTransportClose = transport.close.bind(transport);
    let transportClosePromise: Promise<void> | undefined;
    transport.close = (): Promise<void> => {
      if (!transportClosePromise) transportClosePromise = Promise.resolve().then(originalTransportClose);
      return transportClosePromise;
    };
    const client = new Client({ name: this.spec.clientName, version: "0.1.0" });
    const abort = new AbortController();
    this.pending = { client, transport, abort, id };
    client.onerror = () => {};
    client.onclose = () => {
      if (this.generation?.client === client) {
        this.generation = null;
        this.publish(this.failed("unavailable", "UNAVAILABLE"));
      }
    };
    try {
      const connectionTimeout = deadline - Date.now();
      if (connectionTimeout <= 0) throw new DiscoveryFailure("DOMAIN_TIMEOUT");
      await client.connect(transport, { timeout: connectionTimeout, signal: abort.signal });
      if (this.terminal) throw new Error("closed");
      const discoveryTimeout = deadline - Date.now();
      if (discoveryTimeout <= 0) throw new DiscoveryFailure("DOMAIN_TIMEOUT");
      const tools = await discoverAndVerifyTools(client, this.contracts, discoveryTimeout);
      if (this.terminal || this.pending?.id !== id) throw new Error("closed");
      const generation: Generation = { id, client, transport, verified: new Set(tools.keys()), supportedOptionalInputs: supportedInputs(tools), received: 0 };
      const { onmessage } = transport;
      transport.onmessage = (message) => { generation.received += 1; onmessage?.(message); };
      this.generation = generation;
      this.publish({
        configured: true, state: "ready",
        verified_tool_names: [...tools.keys()].map((name) => this.contracts.find((contract) => contract.domainName === name)?.publicName ?? name),
        verified_tool_count: tools.size,
      });
      return generation;
    } catch (error) {
      const suffix = this.terminal ? "UNAVAILABLE" : mappedSuffix(error, true);
      if (!this.terminal) this.publish(this.failed(suffix === "UNAVAILABLE" || suffix === "TIMEOUT" ? "unavailable" : "invalid", suffix));
      abort.abort();
      try { await transport.close(); } catch { /* ignore */ }
      try { await client.close(); } catch { /* ignore */ }
      throw error;
    } finally {
      if (this.pending?.id === id) this.pending = null;
    }
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const result = await this.callToolResult(name, args);
    return isRecord(result.structuredContent) ? result.structuredContent : { ...makeBridgeError(this.spec, "ERROR") };
  }

  async callToolResult(name: string, args: Record<string, unknown>): Promise<CallToolResult> {
    if (this.terminal) return this.errorResult("UNAVAILABLE");
    const contract = this.contracts.find((candidate) => candidate.domainName === name);
    if (!contract) return this.errorResult("TOOL_UNKNOWN");
    let generation: Generation;
    try { generation = await this.ensureGeneration(); }
    catch (error) {
      const code = this.status.error_code;
      const suffix = code ? code.slice(`${this.spec.codePrefix}_DOMAIN_`.length) as BridgeErrorSuffix : mappedSuffix(error, true);
      return this.errorResult(suffix);
    }
    if (!generation.verified.has(name)) return this.errorResult("TOOL_MISSING");
    const forwarded = forwardableArgs(contract, generation.supportedOptionalInputs.get(name), args);
    if (forwarded === null) return this.errorResult("OPTION_UNSUPPORTED");
    const receivedBefore = generation.received;
    try {
      const result: unknown = await generation.client.callTool({ name, arguments: forwarded }, undefined, { timeout: this.timeoutMs });
      if (isRecord(result) && result.isError === true) {
        if (this.spec.maskDomainErrors) return this.errorResult("TOOL_ERROR");
        const domainFields = this.spec.locationDomain ? locationFieldsOf(this.spec.locationDomain, name) : new Set<string>();
        return this.errorResult("TOOL_ERROR", domainErrorDetail(this.spec.domainErrorCodes, name, result,
          locationFieldsFor(domainFields, contract.inputSchema)));
      }
      if (!isRecord(result) || !Array.isArray(result.content) || !isRecord(result.structuredContent) ||
        !CallToolResultSchema.safeParse(result).success) return this.errorResult("ERROR");
      return result as unknown as CallToolResult;
    } catch (error) {
      const suffix = mappedSuffix(error, false);
      if (suffix === "TIMEOUT") void this.checkAlive(generation, receivedBefore);
      // An error the program answered with is about this one call; other calls may be running in the same program.
      else if (!(error instanceof McpError && suffix === "ERROR")) await this.reset(generation);
      return this.errorResult(suffix);
    }
  }

  /** A slow call leaves the program running. One that answers nothing at all is stopped, so that the next call starts a new one.
   *  A program that works on one call at a time says nothing until all waiting calls are done. The check therefore takes as long
   *  as a call may take: every call sent before it has then been answered or has run out of time itself. */
  private async checkAlive(generation: Generation, receivedBefore: number): Promise<void> {
    if (generation.checking || generation.received !== receivedBefore) return;
    generation.checking = true;
    try { await generation.client.ping({ timeout: this.timeoutMs }); }
    catch (error) {
      if (mappedSuffix(error, false) === "TIMEOUT" && generation.received === receivedBefore) await this.reset(generation);
    } finally { generation.checking = undefined; }
  }

  private async reset(expected: Generation): Promise<void> {
    if (this.generation !== expected) return;
    this.generation = null;
    this.publish(this.failed("unavailable", "UNAVAILABLE"));
    const stopped = expected.client.close().catch(() => undefined);
    this.stopping.add(stopped);
    await stopped;
    this.stopping.delete(stopped);
  }

  async close(): Promise<void> {
    if (this.terminal) return;
    this.terminal = true;
    const pending = this.pending;
    pending?.abort.abort();
    if (pending) {
      try { await pending.transport.close(); } catch { /* ignore */ }
    }
    const generation = this.generation;
    this.generation = null;
    if (generation) {
      try { await generation.client.close(); } catch { /* ignore */ }
    }
    if (this.connecting) {
      try { await this.connecting; } catch { /* ignore */ }
    }
    await Promise.all(this.stopping);
    this.publish({ configured: true, state: "closed", verified_tool_names: [], verified_tool_count: 0 });
  }
}
