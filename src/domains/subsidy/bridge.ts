/**
 * Verified stdio bridge to the optional subsidy MCP domain (agentlink-domain-subsidy).
 * Enabled only when an AGENTLINK_SUBSIDY_MCP_* variable is set. The shared client does the work.
 */

import {
  StdioDomainClient, bridgeErrorForCode, isStdioBridgeError, stdioConfigFromEnv, stdioDomainConfigured,
  type BridgeErrorCode, type StdioBridgeError, type StdioDomainClientLike, type StdioDomainConfig, type StdioDomainSpec,
  type StdioDomainStatus,
} from "../stdio/client.js";

export const SUBSIDY_BRIDGE_ERROR_SCHEMA = "subsidy-bridge-error.v1";

/**
 * Fixed domain error tokens (agentlink-domain-subsidy b7624a3) that carry no caller value. Texts that may echo input,
 * such as "source_catalog_unknown_source:<id>" or free-text argument errors, are not listed and stay masked.
 */
export const SUBSIDY_DOMAIN_ERROR_CODES: ReadonlySet<string> = new Set([
  "workflow_invalid", "workflow_evidence_invalid", "workflow_finance_invalid",
  "settlement_review_invalid", "subsidy_expense_precheck_invalid", "domain_rule_pack_unknown_rule",
]);

export const SUBSIDY_DOMAIN_SPEC: StdioDomainSpec<"SUBSIDY"> = {
  codePrefix: "SUBSIDY",
  label: "Subsidy",
  sentenceLabel: "subsidy",
  envPrefix: "AGENTLINK_SUBSIDY_MCP",
  defaultArgs: ["-m", "agentlink_domain_subsidy"],
  clientName: "agentlink-subsidy-bridge",
  errorSchema: SUBSIDY_BRIDGE_ERROR_SCHEMA,
  locationDomain: "subsidy",
  domainErrorCodes: SUBSIDY_DOMAIN_ERROR_CODES,
  // AGENTLINK_SUBSIDY_MCP_STATE_ROOT reaches the child under this name; it is never inherited from the parent.
  stateRootChildEnv: "AGENTLINK_SOURCE_MAINTENANCE_ROOT",
};

export type SubsidyBridgeErrorCode = BridgeErrorCode<"SUBSIDY">;
export type SubsidyBridgeError = StdioBridgeError<"SUBSIDY">;
export type SubsidyDomainStatus = StdioDomainStatus<"SUBSIDY">;
export type SubsidyDomainClientLike = StdioDomainClientLike<"SUBSIDY">;
export type SubsidyDomainConfig = StdioDomainConfig;

export function bridgeError(code: SubsidyBridgeErrorCode, message?: string): SubsidyBridgeError {
  return bridgeErrorForCode(SUBSIDY_DOMAIN_SPEC, code, message);
}

export function isBridgeError(value: unknown): value is SubsidyBridgeError {
  return isStdioBridgeError(SUBSIDY_DOMAIN_SPEC, value);
}

export function subsidyDomainConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return stdioDomainConfigured(SUBSIDY_DOMAIN_SPEC, env);
}

export function subsidyConfigFromEnv(env: NodeJS.ProcessEnv = process.env): SubsidyDomainConfig {
  return stdioConfigFromEnv(SUBSIDY_DOMAIN_SPEC, env);
}

export class SubsidyDomainClient extends StdioDomainClient<"SUBSIDY"> {
  constructor(config: SubsidyDomainConfig = subsidyConfigFromEnv(), env: NodeJS.ProcessEnv = process.env) {
    super(SUBSIDY_DOMAIN_SPEC, config, env);
  }
}
