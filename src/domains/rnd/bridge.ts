/**
 * Verified stdio bridge to the optional national R&D MCP domain (agentlink-domain-rnd).
 * Mirrors the subsidy bridge; enabled only when an AGENTLINK_RND_MCP_* variable is set.
 */

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { DEFAULT_INHERITED_ENV_VARS, StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { CallToolResultSchema, ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js";
import { discoverAndVerifyTools, DiscoveryFailure, type ToolContract } from "../discovery.js";
import { forwardableArgs, supportedInputs } from "../detail-option.js";
import type { DomainState } from "../tax/bridge.js";
import { domainErrorDetail, errorContent, locationFieldsFor, type DomainErrorDetail, type DomainErrorLocation } from "../stdio/domain-error.js";
import { LOCATION_FIELDS } from "../stdio/location-fields.js";

export const RND_BRIDGE_ERROR_SCHEMA = "rnd-bridge-error.v1";
export type RndBridgeErrorCode =
  | "RND_DOMAIN_UNAVAILABLE"
  | "RND_DOMAIN_TIMEOUT"
  | "RND_DOMAIN_TOOL_ERROR"
  | "RND_DOMAIN_ERROR"
  | "RND_DOMAIN_TOOL_MISSING"
  | "RND_DOMAIN_SCHEMA_MISMATCH"
  | "RND_DOMAIN_TOOL_UNKNOWN"
  | "RND_DOMAIN_OPTION_UNSUPPORTED"
  | "RND_DOMAIN_CONFIG_INVALID";

export interface RndBridgeError {
  schema_version: typeof RND_BRIDGE_ERROR_SCHEMA;
  error_code: RndBridgeErrorCode;
  message: string;
  /** Allowlisted domain token, e.g. rnd_researcher_payroll_invalid or OPAQUE_INPUT_BOUNDARY_VIOLATION. */
  domain_error_code?: string;
  /** Value-free locations of a Core opaque-input rejection, e.g. /researchers/0/researcher_ref NAME_SHAPED_ID. */
  domain_error_locations?: DomainErrorLocation[];
  /** Fixed marker: the domain sent more locations than are returned (only the first 10 are). */
  domain_error_locations_truncated?: true;
  /** Fixed Korean "how to fix it" text, one per returned location in the same order. */
  domain_error_guidance?: string[];
}

/** Fixed domain error tokens the bridge may pass on; the domain's raw error text never is. */
export const RND_DOMAIN_ERROR_CODES: ReadonlySet<string> = new Set([
  "rnd_settlement_review_invalid", "rnd_equipment_precheck_invalid", "rnd_expense_precheck_invalid",
  "rnd_researcher_payroll_invalid", "rnd_workflow_guide_invalid",
]);

export interface RndDomainStatus {
  configured: boolean;
  state: DomainState;
  error_code?: RndBridgeErrorCode;
  verified_tool_names: string[];
  verified_tool_count: number;
}

export interface RndDomainClientLike {
  initialize(contracts: readonly ToolContract[]): Promise<RndDomainStatus>;
  refresh(contracts?: readonly ToolContract[]): Promise<RndDomainStatus>;
  getStatus(): RndDomainStatus;
  setStatusListener(listener: (status: RndDomainStatus) => void): void;
  callTool(name: string, args: Record<string, unknown>): Promise<Record<string, unknown>>;
  callToolResult(name: string, args: Record<string, unknown>): Promise<CallToolResult>;
  close(): Promise<void>;
}

export interface RndDomainConfig {
  command: string;
  args: string[];
  pythonPath?: string;
  /** Passed to the child as AGENTLINK_SOURCE_MAINTENANCE_ROOT; never inherited from the parent. */
  stateRoot?: string;
  timeoutMs?: number;
  configInvalid?: boolean;
}

const ENV_ALLOWLIST = ["PATH", "HOME", "LANG", "LC_ALL", "TZ", "TMPDIR", "PYTHONPATH"];
const DEFAULT_TIMEOUT_MS = 30_000;

const SAFE_MESSAGES: Record<RndBridgeErrorCode, string> = {
  RND_DOMAIN_UNAVAILABLE: "R&D domain server is unavailable.",
  RND_DOMAIN_TIMEOUT: "R&D domain server did not respond in time.",
  RND_DOMAIN_TOOL_ERROR: "R&D domain tool reported an error.",
  RND_DOMAIN_ERROR: "R&D domain server returned an invalid result.",
  RND_DOMAIN_TOOL_MISSING: "R&D domain server is missing a required tool.",
  RND_DOMAIN_SCHEMA_MISMATCH: "R&D domain tool input does not match the supported contract.",
  RND_DOMAIN_TOOL_UNKNOWN: "R&D domain tool is not supported by this bridge.",
  RND_DOMAIN_OPTION_UNSUPPORTED: "The connected R&D domain server does not support a requested option; omit it or upgrade the R&D domain server.",
  RND_DOMAIN_CONFIG_INVALID: "R&D domain configuration is invalid.",
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function bridgeError(code: RndBridgeErrorCode, message = SAFE_MESSAGES[code]): RndBridgeError {
  return { schema_version: RND_BRIDGE_ERROR_SCHEMA, error_code: code, message };
}

export function isBridgeError(value: unknown): value is RndBridgeError {
  return isRecord(value) && value.schema_version === RND_BRIDGE_ERROR_SCHEMA && typeof value.error_code === "string";
}

export function rndDomainConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.AGENTLINK_RND_MCP_COMMAND !== undefined || env.AGENTLINK_RND_MCP_ARGS !== undefined ||
    env.AGENTLINK_RND_MCP_PYTHONPATH !== undefined || env.AGENTLINK_RND_MCP_STATE_ROOT !== undefined;
}

export function rndConfigFromEnv(env: NodeJS.ProcessEnv = process.env): RndDomainConfig {
  let args = ["-m", "agentlink_domain_rnd"];
  let configInvalid = false;
  const raw = env.AGENTLINK_RND_MCP_ARGS;
  if (raw !== undefined) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.every((item) => typeof item === "string")) args = parsed as string[];
      else configInvalid = true;
    } catch {
      configInvalid = true;
    }
  }
  const command = env.AGENTLINK_RND_MCP_COMMAND ?? "python3";
  if (!command.trim() || command.includes("\0")) configInvalid = true;
  const stateRoot = env.AGENTLINK_RND_MCP_STATE_ROOT;
  if (stateRoot !== undefined && (!stateRoot.trim() || stateRoot.includes("\0"))) configInvalid = true;
  const config: RndDomainConfig = {
    command, args, pythonPath: env.AGENTLINK_RND_MCP_PYTHONPATH || undefined, stateRoot: stateRoot || undefined,
  };
  return configInvalid ? { ...config, configInvalid: true } : config;
}

function childEnv(config: RndDomainConfig, env: NodeJS.ProcessEnv): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const key of DEFAULT_INHERITED_ENV_VARS) out[key] = undefined;
  for (const key of ENV_ALLOWLIST) {
    const value = env[key];
    if (value !== undefined) out[key] = value;
  }
  if (config.pythonPath) out.PYTHONPATH = config.pythonPath;
  if (config.stateRoot) out.AGENTLINK_SOURCE_MAINTENANCE_ROOT = config.stateRoot;
  return out;
}

interface Generation {
  id: number;
  client: Client;
  transport: StdioClientTransport;
  verified: Set<string>;
  supportedOptionalInputs: Map<string, Set<string>>;
}

function mappedCode(error: unknown, connecting: boolean): RndBridgeErrorCode {
  if (error instanceof DiscoveryFailure) {
    if (error.code === "DOMAIN_TOOL_MISSING") return "RND_DOMAIN_TOOL_MISSING";
    if (error.code === "DOMAIN_SCHEMA_MISMATCH") return "RND_DOMAIN_SCHEMA_MISMATCH";
    if (error.code === "DOMAIN_TIMEOUT") return "RND_DOMAIN_TIMEOUT";
    return "RND_DOMAIN_ERROR";
  }
  if (error instanceof McpError) {
    if (error.code === ErrorCode.RequestTimeout) return "RND_DOMAIN_TIMEOUT";
    if (error.code === ErrorCode.ConnectionClosed) return "RND_DOMAIN_UNAVAILABLE";
    return "RND_DOMAIN_ERROR";
  }
  return connecting ? "RND_DOMAIN_UNAVAILABLE" : "RND_DOMAIN_ERROR";
}

function errorResult(code: RndBridgeErrorCode, detail?: DomainErrorDetail): CallToolResult {
  const error: RndBridgeError = { ...bridgeError(code), ...(detail ?? {}) };
  return { isError: true, content: errorContent(error.message, detail), structuredContent: { ...error } };
}

export class RndDomainClient implements RndDomainClientLike {
  private generation: Generation | null = null;
  private connecting: Promise<Generation> | null = null;
  private pending: { client: Client; transport: StdioClientTransport; abort: AbortController; id: number } | null = null;
  private contracts: readonly ToolContract[] = [];
  private readonly timeoutMs: number;
  private readonly configInvalid: boolean;
  private terminal = false;
  private nextGeneration = 1;
  private status: RndDomainStatus = { configured: true, state: "uninitialized", verified_tool_names: [], verified_tool_count: 0 };
  private statusListener: ((status: RndDomainStatus) => void) | null = null;

  constructor(
    private readonly config: RndDomainConfig = rndConfigFromEnv(),
    private readonly env: NodeJS.ProcessEnv = process.env,
  ) {
    this.timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.configInvalid = config.configInvalid === true || !config.command.trim() || config.command.includes("\0") ||
      !Array.isArray(config.args) || !config.args.every((arg) => typeof arg === "string") ||
      !Number.isFinite(this.timeoutMs) || this.timeoutMs <= 0;
    if (this.configInvalid) this.publish({ ...this.status, state: "invalid", error_code: "RND_DOMAIN_CONFIG_INVALID" });
  }

  setStatusListener(listener: (status: RndDomainStatus) => void): void {
    this.statusListener = listener;
    listener(this.getStatus());
  }

  getStatus(): RndDomainStatus {
    return { ...this.status, verified_tool_names: [...this.status.verified_tool_names] };
  }

  private publish(next: RndDomainStatus): void {
    this.status = { ...next, verified_tool_names: [...next.verified_tool_names] };
    try { this.statusListener?.(this.getStatus()); } catch { /* listener failures cannot affect bridge state */ }
  }

  async initialize(contracts: readonly ToolContract[]): Promise<RndDomainStatus> {
    if (contracts.length) this.contracts = contracts;
    if (this.terminal) return this.getStatus();
    if (this.configInvalid) {
      this.publish({ configured: true, state: "invalid", error_code: "RND_DOMAIN_CONFIG_INVALID", verified_tool_names: [], verified_tool_count: 0 });
      return this.getStatus();
    }
    try { await this.ensureGeneration(); } catch { /* status contains the safe failure */ }
    return this.getStatus();
  }

  async refresh(contracts?: readonly ToolContract[]): Promise<RndDomainStatus> {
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
    const deadline = Date.now() + this.timeoutMs;
    const transport = new StdioClientTransport({
      command: this.config.command,
      args: this.config.args,
      env: childEnv(this.config, this.env) as Record<string, string>,
      stderr: "ignore",
    });
    const originalTransportClose = transport.close.bind(transport);
    let transportClosePromise: Promise<void> | undefined;
    transport.close = (): Promise<void> => {
      if (!transportClosePromise) transportClosePromise = Promise.resolve().then(originalTransportClose);
      return transportClosePromise;
    };
    const client = new Client({ name: "agentlink-rnd-bridge", version: "0.1.0" });
    const abort = new AbortController();
    this.pending = { client, transport, abort, id };
    client.onerror = () => {};
    client.onclose = () => {
      if (this.generation?.client === client) {
        this.generation = null;
        this.publish({ configured: true, state: "unavailable", error_code: "RND_DOMAIN_UNAVAILABLE", verified_tool_names: [], verified_tool_count: 0 });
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
      const generation: Generation = { id, client, transport, verified: new Set(tools.keys()), supportedOptionalInputs: supportedInputs(tools) };
      this.generation = generation;
      this.publish({ configured: true, state: "ready", verified_tool_names: [...tools.keys()].map((name) => this.contracts.find((contract) => contract.domainName === name)?.publicName ?? name), verified_tool_count: tools.size });
      return generation;
    } catch (error) {
      const code = this.terminal ? "RND_DOMAIN_UNAVAILABLE" : mappedCode(error, true);
      if (!this.terminal) {
        const state = code === "RND_DOMAIN_UNAVAILABLE" || code === "RND_DOMAIN_TIMEOUT" ? "unavailable" : "invalid";
        this.publish({ configured: true, state, error_code: code, verified_tool_names: [], verified_tool_count: 0 });
      }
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
    return isRecord(result.structuredContent) ? result.structuredContent : { ...bridgeError("RND_DOMAIN_ERROR") };
  }

  async callToolResult(name: string, args: Record<string, unknown>): Promise<CallToolResult> {
    if (this.terminal) return errorResult("RND_DOMAIN_UNAVAILABLE");
    const contract = this.contracts.find((candidate) => candidate.domainName === name);
    if (!contract) return errorResult("RND_DOMAIN_TOOL_UNKNOWN");
    let generation: Generation;
    try { generation = await this.ensureGeneration(); }
    catch (error) { return errorResult(this.status.error_code ?? mappedCode(error, true)); }
    if (!generation.verified.has(name)) return errorResult("RND_DOMAIN_TOOL_MISSING");
    const forwarded = forwardableArgs(contract, generation.supportedOptionalInputs.get(name), args);
    if (forwarded === null) return errorResult("RND_DOMAIN_OPTION_UNSUPPORTED");
    try {
      const result: unknown = await generation.client.callTool({ name, arguments: forwarded }, undefined, { timeout: this.timeoutMs });
      if (isRecord(result) && result.isError === true) {
        return errorResult("RND_DOMAIN_TOOL_ERROR", domainErrorDetail(RND_DOMAIN_ERROR_CODES, name, result,
          locationFieldsFor(LOCATION_FIELDS.rnd, contract.inputSchema)));
      }
      if (!isRecord(result) || !Array.isArray(result.content) || !isRecord(result.structuredContent) || Array.isArray(result.structuredContent) ||
        !CallToolResultSchema.safeParse(result).success) return errorResult("RND_DOMAIN_ERROR");
      return result as unknown as CallToolResult;
    } catch (error) {
      const code = mappedCode(error, false);
      if (code !== "RND_DOMAIN_TIMEOUT") await this.reset(generation);
      return errorResult(code);
    }
  }

  private async reset(expected: Generation): Promise<void> {
    if (this.generation !== expected) return;
    this.generation = null;
    this.publish({ configured: true, state: "unavailable", error_code: "RND_DOMAIN_UNAVAILABLE", verified_tool_names: [], verified_tool_count: 0 });
    try { await expected.client.close(); } catch { /* ignore */ }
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
    this.publish({ configured: true, state: "closed", verified_tool_names: [], verified_tool_count: 0 });
  }
}
