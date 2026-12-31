/** Optional deal and corporate law domain bridge (agentlink-domain-deal-corporate). Off unless AGENTLINK_DEAL_MCP_* is set. */
import {
  StdioDomainClient, stdioConfigFromEnv, stdioDomainConfigured,
  type StdioDomainClientLike, type StdioDomainConfig, type StdioDomainSpec,
} from "../stdio/client.js";

export const DEAL_DOMAIN_SPEC: StdioDomainSpec<"DEAL"> = {
  codePrefix: "DEAL",
  label: "딜ㆍ기업법",
  envPrefix: "AGENTLINK_DEAL_MCP",
  defaultArgs: ["-m", "agentlink_deal_corporate.server"],
  clientName: "agentlink-deal-bridge",
  errorSchema: "deal-bridge-error.v1",
  // A refused input comes back as an ordinary result with its own status, so no error token is expected.
  domainErrorCodes: new Set<string>(),
};

export type DealDomainClientLike = StdioDomainClientLike<"DEAL">;

export function dealDomainConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return stdioDomainConfigured(DEAL_DOMAIN_SPEC, env);
}

export class DealDomainClient extends StdioDomainClient<"DEAL"> {
  constructor(config: StdioDomainConfig = stdioConfigFromEnv(DEAL_DOMAIN_SPEC), env: NodeJS.ProcessEnv = process.env) {
    super(DEAL_DOMAIN_SPEC, config, env);
  }
}
