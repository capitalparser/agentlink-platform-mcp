/** Optional fund accounting domain bridge (agentlink-domain-funds-pfv, funds server). Off unless AGENTLINK_FUNDS_MCP_* is set. */
import {
  StdioDomainClient, stdioConfigFromEnv, stdioDomainConfigured,
  type StdioDomainClientLike, type StdioDomainConfig, type StdioDomainSpec, type StdioDomainStatus,
} from "../stdio/client.js";

export const FUNDS_BRIDGE_ERROR_SCHEMA = "funds-bridge-error.v1";

export const FUNDS_DOMAIN_SPEC: StdioDomainSpec<"FUNDS"> = {
  codePrefix: "FUNDS",
  label: "펀드",
  envPrefix: "AGENTLINK_FUNDS_MCP",
  defaultArgs: ["-m", "agentlink_domain_funds_pfv.funds.server"],
  clientName: "agentlink-funds-bridge",
  errorSchema: FUNDS_BRIDGE_ERROR_SCHEMA,
  locationDomain: "funds",
  domainErrorCodes: new Set([
    "fund_consolidation_invalid", "fund_valuation_invalid", "fund_impairment_invalid", "audit_points_invalid",
    "workflow_guide_invalid", "search_sources_invalid", "source_not_found",
    "search_fund_rules_invalid", "search_fund_standards_invalid",
  ]),
};

export type FundsDomainStatus = StdioDomainStatus<"FUNDS">;
export type FundsDomainClientLike = StdioDomainClientLike<"FUNDS">;

export function fundsDomainConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return stdioDomainConfigured(FUNDS_DOMAIN_SPEC, env);
}

export function fundsConfigFromEnv(env: NodeJS.ProcessEnv = process.env): StdioDomainConfig {
  return stdioConfigFromEnv(FUNDS_DOMAIN_SPEC, env);
}

export class FundsDomainClient extends StdioDomainClient<"FUNDS"> {
  constructor(config: StdioDomainConfig = fundsConfigFromEnv(), env: NodeJS.ProcessEnv = process.env) {
    super(FUNDS_DOMAIN_SPEC, config, env);
  }
}
