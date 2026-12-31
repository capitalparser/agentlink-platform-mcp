/** Optional nonprofit and public audit domain bridge (agentlink-domain-nonprofit-public-audit). Off unless AGENTLINK_NONPROFIT_MCP_* is set. */
import {
  StdioDomainClient, stdioConfigFromEnv, stdioDomainConfigured,
  type StdioDomainClientLike, type StdioDomainConfig, type StdioDomainSpec,
} from "../stdio/client.js";

export const NONPROFIT_DOMAIN_SPEC: StdioDomainSpec<"NONPROFIT"> = {
  codePrefix: "NONPROFIT",
  label: "비영리ㆍ공공 감사",
  envPrefix: "AGENTLINK_NONPROFIT_MCP",
  defaultArgs: ["-m", "agentlink_nonprofit_audit.server"],
  clientName: "agentlink-nonprofit-bridge",
  errorSchema: "nonprofit-bridge-error.v1",
  // A refused input comes back as an ordinary result with its own status, so no error token is expected.
  domainErrorCodes: new Set<string>(),
};

export type NonprofitDomainClientLike = StdioDomainClientLike<"NONPROFIT">;

export function nonprofitDomainConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return stdioDomainConfigured(NONPROFIT_DOMAIN_SPEC, env);
}

export class NonprofitDomainClient extends StdioDomainClient<"NONPROFIT"> {
  constructor(config: StdioDomainConfig = stdioConfigFromEnv(NONPROFIT_DOMAIN_SPEC), env: NodeJS.ProcessEnv = process.env) {
    super(NONPROFIT_DOMAIN_SPEC, config, env);
  }
}
