/** Optional trade regulation domain bridge (agentlink-domain-regulation, services/trade-mcp). Off unless AGENTLINK_TRADE_MCP_* is set. */
import {
  StdioDomainClient, stdioConfigFromEnv, stdioDomainConfigured,
  type StdioDomainClientLike, type StdioDomainConfig, type StdioDomainSpec,
} from "../stdio/client.js";

export const TRADE_DOMAIN_SPEC: StdioDomainSpec<"TRADE"> = {
  codePrefix: "TRADE",
  label: "거래 규제",
  envPrefix: "AGENTLINK_TRADE_MCP",
  defaultArgs: ["-m", "agentlink_trade.server"],
  clientName: "agentlink-trade-bridge",
  errorSchema: "trade-bridge-error.v1",
  // A refused input comes back as an ordinary result with its own status, so no error token is expected.
  domainErrorCodes: new Set<string>(),
};

export type TradeDomainClientLike = StdioDomainClientLike<"TRADE">;

export function tradeDomainConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return stdioDomainConfigured(TRADE_DOMAIN_SPEC, env);
}

export class TradeDomainClient extends StdioDomainClient<"TRADE"> {
  constructor(config: StdioDomainConfig = stdioConfigFromEnv(TRADE_DOMAIN_SPEC), env: NodeJS.ProcessEnv = process.env) {
    super(TRADE_DOMAIN_SPEC, config, env);
  }
}
