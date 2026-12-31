/** Optional law article domain bridge (agentlink-domain-regulation, law-mcp). Off unless AGENTLINK_LAW_MCP_* is set. */
import {
  StdioDomainClient, stdioConfigFromEnv, stdioDomainConfigured,
  type StdioDomainClientLike, type StdioDomainConfig, type StdioDomainSpec,
} from "../stdio/client.js";

export const LAW_DOMAIN_SPEC: StdioDomainSpec<"LAW"> = {
  codePrefix: "LAW",
  label: "법령",
  envPrefix: "AGENTLINK_LAW_MCP",
  defaultArgs: ["-m", "agentlink_law.server"],
  clientName: "agentlink-law-bridge",
  errorSchema: "law-bridge-error.v1",
  // A refused input comes back as an ordinary result with its own status, so no error token is expected.
  domainErrorCodes: new Set<string>(),
  // One answer reads several pages of law.go.kr: 26 to 34 s when measured on 2026-12-31. MCP clients commonly wait 60 s.
  callTimeoutMs: 55_000,
  // Both tools read law.go.kr: with the user's own key (LAW_GO_KR_OC), or its public pages when AGENTLINK_LAW_SOURCE says so.
  extraInheritedEnv: [
    "LAW_GO_KR_OC", "AGENTLINK_LAW_SOURCE",
    "HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "https_proxy", "http_proxy", "no_proxy",
    "SSL_CERT_FILE", "REQUESTS_CA_BUNDLE",
  ],
};

export type LawDomainClientLike = StdioDomainClientLike<"LAW">;

export function lawDomainConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return stdioDomainConfigured(LAW_DOMAIN_SPEC, env);
}

export class LawDomainClient extends StdioDomainClient<"LAW"> {
  constructor(config: StdioDomainConfig = stdioConfigFromEnv(LAW_DOMAIN_SPEC), env: NodeJS.ProcessEnv = process.env) {
    super(LAW_DOMAIN_SPEC, config, env);
  }
}
