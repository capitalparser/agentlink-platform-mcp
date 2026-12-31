/** Optional foreign exchange domain bridge (agentlink-domain-accounting-finance, services/finance-mcp). Off unless AGENTLINK_FINANCE_MCP_* is set. */
import {
  StdioDomainClient, stdioConfigFromEnv, stdioDomainConfigured,
  type StdioDomainClientLike, type StdioDomainConfig, type StdioDomainSpec,
} from "../stdio/client.js";

export const FINANCE_DOMAIN_SPEC: StdioDomainSpec<"FINANCE"> = {
  codePrefix: "FINANCE",
  label: "외국환거래",
  envPrefix: "AGENTLINK_FINANCE_MCP",
  defaultArgs: ["-m", "agentlink_finance.server"],
  clientName: "agentlink-finance-bridge",
  errorSchema: "finance-bridge-error.v1",
  // A refused input comes back as an ordinary result with its own status, so no error token is expected.
  domainErrorCodes: new Set<string>(),
};

export type FinanceDomainClientLike = StdioDomainClientLike<"FINANCE">;

export function financeDomainConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return stdioDomainConfigured(FINANCE_DOMAIN_SPEC, env);
}

export class FinanceDomainClient extends StdioDomainClient<"FINANCE"> {
  constructor(config: StdioDomainConfig = stdioConfigFromEnv(FINANCE_DOMAIN_SPEC), env: NodeJS.ProcessEnv = process.env) {
    super(FINANCE_DOMAIN_SPEC, config, env);
  }
}
