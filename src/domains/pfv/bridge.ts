/** Optional PFV/PF deal domain bridge (agentlink-domain-funds-pfv, PFV server). Off unless AGENTLINK_PFV_MCP_* is set. */
import {
  StdioDomainClient, stdioConfigFromEnv, stdioDomainConfigured,
  type StdioDomainClientLike, type StdioDomainConfig, type StdioDomainSpec, type StdioDomainStatus,
} from "../stdio/client.js";

export const PFV_BRIDGE_ERROR_SCHEMA = "pfv-bridge-error.v1";

export const PFV_DOMAIN_SPEC: StdioDomainSpec<"PFV"> = {
  codePrefix: "PFV",
  label: "PFV",
  envPrefix: "AGENTLINK_PFV_MCP",
  defaultArgs: ["-m", "agentlink_domain_funds_pfv.pfv.server"],
  clientName: "agentlink-pfv-bridge",
  errorSchema: PFV_BRIDGE_ERROR_SCHEMA,
  locationDomain: "pfv",
  domainErrorCodes: new Set([
    "pf_deal_invalid", "pf_deal_metrics_invalid", "pf_waterfall_invalid", "pfv_requirement_invalid",
    "workflow_guide_invalid", "search_sources_invalid", "source_not_found",
    "precheck_loan_drawdown_invalid", "build_project_monitoring_pack_invalid",
  ]),
};

export type PfvDomainStatus = StdioDomainStatus<"PFV">;
export type PfvDomainClientLike = StdioDomainClientLike<"PFV">;

export function pfvDomainConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return stdioDomainConfigured(PFV_DOMAIN_SPEC, env);
}

export function pfvConfigFromEnv(env: NodeJS.ProcessEnv = process.env): StdioDomainConfig {
  return stdioConfigFromEnv(PFV_DOMAIN_SPEC, env);
}

export class PfvDomainClient extends StdioDomainClient<"PFV"> {
  constructor(config: StdioDomainConfig = pfvConfigFromEnv(), env: NodeJS.ProcessEnv = process.env) {
    super(PFV_DOMAIN_SPEC, config, env);
  }
}
