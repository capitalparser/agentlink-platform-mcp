/**
 * The one list of domains. Add a domain here (its spec lives in its own bridge.ts, its tools in its own
 * tools.ts); server.ts only walks this list. The order is the order of tool registration, of tools/list
 * and of the rows in agentlink_bridge_status, so it must not be reshuffled.
 */

import type { McpServer, RegisteredTool } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ToolContract } from "./discovery.js";
import type { StdioDomainClientLike, StdioDomainSpec } from "./stdio/client.js";
import { TAX_DOMAIN_SPEC, TaxDomainClient, type TaxDomainClientLike } from "./tax/bridge.js";
import { registerTaxDomainTools } from "./tax/tools.js";
import { SUBSIDY_DOMAIN_SPEC, SubsidyDomainClient, subsidyDomainConfigured, type SubsidyDomainClientLike } from "./subsidy/bridge.js";
import { registerSubsidyDomainTools } from "./subsidy/tools.js";
import { RND_DOMAIN_SPEC, RndDomainClient, rndDomainConfigured, type RndDomainClientLike } from "./rnd/bridge.js";
import { registerRndDomainTools } from "./rnd/tools.js";
import { PFV_DOMAIN_SPEC, PfvDomainClient, pfvDomainConfigured, type PfvDomainClientLike } from "./pfv/bridge.js";
import { registerPfvDomainTools } from "./pfv/tools.js";
import { FUNDS_DOMAIN_SPEC, FundsDomainClient, fundsDomainConfigured, type FundsDomainClientLike } from "./funds/bridge.js";
import { registerFundsDomainTools } from "./funds/tools.js";
import { LABOR_HR_DOMAIN_SPEC, LaborHrDomainClient, laborHrDomainConfigured, type LaborHrDomainClientLike } from "./labor-hr/bridge.js";
import { registerLaborHrDomainTools } from "./labor-hr/tools.js";

/** Clients a caller of createServer may inject, one per domain. */
export interface DomainClientOptions {
  taxDomainClient?: TaxDomainClientLike;
  subsidyDomainClient?: SubsidyDomainClientLike;
  /** Opt-in national R&D domain; otherwise enabled only by AGENTLINK_RND_MCP_* variables. */
  rndDomainClient?: RndDomainClientLike;
  /** Optional PFV domain; otherwise created only when AGENTLINK_PFV_MCP_* is set. */
  pfvDomainClient?: PfvDomainClientLike;
  /** Optional funds domain; otherwise created only when AGENTLINK_FUNDS_MCP_* is set. */
  fundsDomainClient?: FundsDomainClientLike;
  /** Optional labor-hr domain; otherwise created only when AGENTLINK_LABOR_HR_MCP_* is set. */
  laborHrDomainClient?: LaborHrDomainClientLike;
}

export type AnyDomainClient = StdioDomainClientLike<string>;

/** What a domain's registration returns: one handle per contract, in the same order. */
export interface RegisteredDomainTools {
  contracts: readonly ToolContract[];
  handles: readonly RegisteredTool[];
}

export interface DomainEntry {
  /** Row name in agentlink_bridge_status. */
  statusKey: string;
  /** createServer option that injects a client for this domain. */
  optionKey: keyof DomainClientOptions;
  /** Connection description; its codePrefix names the <PREFIX>_DOMAIN_* error codes. */
  spec: StdioDomainSpec<string>;
  /** True for a domain that is always created (tax). The others are created only when their variables are set. */
  alwaysOn?: true;
  /** Whether the environment turns the domain on. */
  configured(): boolean;
  /** Client built from the environment. */
  createClient(): AnyDomainClient;
  /** Registers the domain's public tools (hidden until verified) and returns their contracts and handles. */
  registerTools(server: McpServer, client: AnyDomainClient): RegisteredDomainTools;
}

/** Checks one declaration against its own client type, then stores it under the common one. */
function domain<C>(entry: Omit<DomainEntry, "createClient" | "registerTools"> & {
  createClient(): C;
  registerTools(server: McpServer, client: C): RegisteredDomainTools;
}): DomainEntry {
  return entry as unknown as DomainEntry;
}

export const DOMAIN_REGISTRY: readonly DomainEntry[] = [
  domain<TaxDomainClientLike>({
    statusKey: "tax", optionKey: "taxDomainClient", spec: TAX_DOMAIN_SPEC, alwaysOn: true,
    configured: () => true, createClient: () => new TaxDomainClient(), registerTools: registerTaxDomainTools,
  }),
  domain<SubsidyDomainClientLike>({
    statusKey: "subsidy", optionKey: "subsidyDomainClient", spec: SUBSIDY_DOMAIN_SPEC,
    configured: () => subsidyDomainConfigured(), createClient: () => new SubsidyDomainClient(), registerTools: registerSubsidyDomainTools,
  }),
  domain<RndDomainClientLike>({
    statusKey: "rnd", optionKey: "rndDomainClient", spec: RND_DOMAIN_SPEC,
    configured: () => rndDomainConfigured(), createClient: () => new RndDomainClient(), registerTools: registerRndDomainTools,
  }),
  domain<PfvDomainClientLike>({
    statusKey: "pfv", optionKey: "pfvDomainClient", spec: PFV_DOMAIN_SPEC,
    configured: () => pfvDomainConfigured(), createClient: () => new PfvDomainClient(), registerTools: registerPfvDomainTools,
  }),
  domain<FundsDomainClientLike>({
    statusKey: "funds", optionKey: "fundsDomainClient", spec: FUNDS_DOMAIN_SPEC,
    configured: () => fundsDomainConfigured(), createClient: () => new FundsDomainClient(), registerTools: registerFundsDomainTools,
  }),
  domain<LaborHrDomainClientLike>({
    statusKey: "labor_hr", optionKey: "laborHrDomainClient", spec: LABOR_HR_DOMAIN_SPEC,
    configured: () => laborHrDomainConfigured(), createClient: () => new LaborHrDomainClient(), registerTools: registerLaborHrDomainTools,
  }),
];
