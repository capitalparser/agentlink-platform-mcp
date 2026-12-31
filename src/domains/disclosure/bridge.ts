/** Optional disclosure domain bridge (agentlink-domain-disclosure). Off unless AGENTLINK_DISCLOSURE_MCP_* is set. */
import {
  StdioDomainClient, stdioConfigFromEnv, stdioDomainConfigured,
  type StdioDomainClientLike, type StdioDomainConfig, type StdioDomainSpec,
} from "../stdio/client.js";

export const DISCLOSURE_DOMAIN_SPEC: StdioDomainSpec<"DISCLOSURE"> = {
  codePrefix: "DISCLOSURE",
  label: "공시",
  envPrefix: "AGENTLINK_DISCLOSURE_MCP",
  defaultArgs: ["-m", "agentlink_disclosure.server"],
  clientName: "agentlink-disclosure-bridge",
  errorSchema: "disclosure-bridge-error.v1",
  // A refused input comes back as an ordinary result with its own status, so no error token is expected.
  domainErrorCodes: new Set<string>(),
  // Only the market action history asks OpenDART, with the user's own key; the other tools use no network.
  extraInheritedEnv: [
    "OPENDART_API_KEY",
    "HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "https_proxy", "http_proxy", "no_proxy",
    "SSL_CERT_FILE", "REQUESTS_CA_BUNDLE",
  ],
};

export type DisclosureDomainClientLike = StdioDomainClientLike<"DISCLOSURE">;

export function disclosureDomainConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return stdioDomainConfigured(DISCLOSURE_DOMAIN_SPEC, env);
}

export class DisclosureDomainClient extends StdioDomainClient<"DISCLOSURE"> {
  constructor(config: StdioDomainConfig = stdioConfigFromEnv(DISCLOSURE_DOMAIN_SPEC), env: NodeJS.ProcessEnv = process.env) {
    super(DISCLOSURE_DOMAIN_SPEC, config, env);
  }
}
