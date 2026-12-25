/**
 * Verified stdio bridge to the optional national R&D MCP domain (agentlink-domain-rnd).
 * Enabled only when an AGENTLINK_RND_MCP_* variable is set. The shared client does the work.
 */

import {
  StdioDomainClient, bridgeErrorForCode, isStdioBridgeError, stdioConfigFromEnv, stdioDomainConfigured,
  type BridgeErrorCode, type StdioBridgeError, type StdioDomainClientLike, type StdioDomainConfig, type StdioDomainSpec,
  type StdioDomainStatus,
} from "../stdio/client.js";

export const RND_BRIDGE_ERROR_SCHEMA = "rnd-bridge-error.v1";

/** Fixed domain error tokens the bridge may pass on; the domain's raw error text never is. */
export const RND_DOMAIN_ERROR_CODES: ReadonlySet<string> = new Set([
  "rnd_settlement_review_invalid", "rnd_equipment_precheck_invalid", "rnd_expense_precheck_invalid",
  "rnd_researcher_payroll_invalid", "rnd_workflow_guide_invalid",
]);

export const RND_DOMAIN_SPEC: StdioDomainSpec<"RND"> = {
  codePrefix: "RND",
  label: "국가연구개발",
  envPrefix: "AGENTLINK_RND_MCP",
  defaultArgs: ["-m", "agentlink_domain_rnd"],
  clientName: "agentlink-rnd-bridge",
  errorSchema: RND_BRIDGE_ERROR_SCHEMA,
  locationDomain: "rnd",
  domainErrorCodes: RND_DOMAIN_ERROR_CODES,
  // AGENTLINK_RND_MCP_STATE_ROOT reaches the child under this name; it is never inherited from the parent.
  stateRootChildEnv: "AGENTLINK_SOURCE_MAINTENANCE_ROOT",
};

export type RndBridgeErrorCode = BridgeErrorCode<"RND">;
export type RndBridgeError = StdioBridgeError<"RND">;
export type RndDomainStatus = StdioDomainStatus<"RND">;
export type RndDomainClientLike = StdioDomainClientLike<"RND">;
export type RndDomainConfig = StdioDomainConfig;

export function bridgeError(code: RndBridgeErrorCode, message?: string): RndBridgeError {
  return bridgeErrorForCode(RND_DOMAIN_SPEC, code, message);
}

export function isBridgeError(value: unknown): value is RndBridgeError {
  return isStdioBridgeError(RND_DOMAIN_SPEC, value);
}

export function rndDomainConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return stdioDomainConfigured(RND_DOMAIN_SPEC, env);
}

export function rndConfigFromEnv(env: NodeJS.ProcessEnv = process.env): RndDomainConfig {
  return stdioConfigFromEnv(RND_DOMAIN_SPEC, env);
}

export class RndDomainClient extends StdioDomainClient<"RND"> {
  constructor(config: RndDomainConfig = rndConfigFromEnv(), env: NodeJS.ProcessEnv = process.env) {
    super(RND_DOMAIN_SPEC, config, env);
  }
}
