/** Optional accounting and audit domain bridge (agentlink-domain-accounting-finance). Off unless AGENTLINK_ACCOUNTING_MCP_* is set. */
import {
  StdioDomainClient, stdioConfigFromEnv, stdioDomainConfigured,
  type StdioDomainClientLike, type StdioDomainConfig, type StdioDomainSpec,
} from "../stdio/client.js";

export const ACCOUNTING_DOMAIN_SPEC: StdioDomainSpec<"ACCOUNTING"> = {
  codePrefix: "ACCOUNTING",
  label: "회계ㆍ감사",
  envPrefix: "AGENTLINK_ACCOUNTING_MCP",
  defaultArgs: ["-m", "agentlink_accounting.server"],
  clientName: "agentlink-accounting-bridge",
  errorSchema: "accounting-bridge-error.v1",
  // A refused input comes back as an ordinary result with its own status, so no error token is expected.
  domainErrorCodes: new Set<string>(),
};

export type AccountingDomainClientLike = StdioDomainClientLike<"ACCOUNTING">;

export function accountingDomainConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return stdioDomainConfigured(ACCOUNTING_DOMAIN_SPEC, env);
}

export class AccountingDomainClient extends StdioDomainClient<"ACCOUNTING"> {
  constructor(config: StdioDomainConfig = stdioConfigFromEnv(ACCOUNTING_DOMAIN_SPEC), env: NodeJS.ProcessEnv = process.env) {
    super(ACCOUNTING_DOMAIN_SPEC, config, env);
  }
}
