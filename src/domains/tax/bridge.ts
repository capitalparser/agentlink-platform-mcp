/** Verified stdio bridge to the separately installed tax MCP domain. Always on; the shared client does the work. */

import {
  StdioDomainClient, bridgeErrorForCode, isStdioBridgeError, stdioConfigFromEnv,
  type StdioBridgeError, type StdioDomainClientLike, type StdioDomainConfig, type StdioDomainSpec,
  type StdioDomainStatus,
} from "../stdio/client.js";

export type { DomainState } from "../stdio/client.js";
export { forwardableArgs } from "../detail-option.js";

export const TAX_BRIDGE_ERROR_SCHEMA = "tax-bridge-error.v1";

export const TAX_DOMAIN_SPEC: StdioDomainSpec<"TAX"> = {
  codePrefix: "TAX",
  label: "Tax",
  sentenceLabel: "tax",
  envPrefix: "AGENTLINK_TAX_MCP",
  defaultArgs: ["-m", "agentlink_tax.server"],
  clientName: "agentlink-tax-bridge",
  errorSchema: TAX_BRIDGE_ERROR_SCHEMA,
  // Tax only: a tool error is the fixed TAX_DOMAIN_TOOL_ERROR alone; no domain token or location is passed on.
  maskDomainErrors: true,
  domainErrorCodes: new Set<string>(),
  // Tax only: the child also gets the credential, registry, offer, invoice profile, proxy and CA variables,
  // and keeps the SDK's default inherited variables.
  extraInheritedEnv: [
    "AGENTLINK_CREDENTIALS_PATH",
    "AGENTLINK_TAX_REGISTRY", "AGENTLINK_AUTOMATION_OFFER_PATH", "AGENTLINK_TAX_INVOICE_PROFILE",
    "HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "https_proxy", "http_proxy", "no_proxy",
    "SSL_CERT_FILE", "REQUESTS_CA_BUNDLE",
  ],
  keepSdkDefaultEnv: true,
};

/**
 * Written out because docs/TAX_DOMAIN_BRIDGE.md is checked against this list. TaxBridgeError below makes the
 * compiler reject a list that differs from the shared codes in either direction.
 */
export type TaxBridgeErrorCode =
  | "TAX_DOMAIN_UNAVAILABLE"
  | "TAX_DOMAIN_TIMEOUT"
  | "TAX_DOMAIN_TOOL_ERROR"
  | "TAX_DOMAIN_ERROR"
  | "TAX_DOMAIN_TOOL_MISSING"
  | "TAX_DOMAIN_SCHEMA_MISMATCH"
  | "TAX_DOMAIN_TOOL_UNKNOWN"
  | "TAX_DOMAIN_OPTION_UNSUPPORTED"
  | "TAX_DOMAIN_CONFIG_INVALID";

export interface TaxBridgeError extends StdioBridgeError<"TAX"> {
  error_code: TaxBridgeErrorCode;
}
export type DomainStatus = StdioDomainStatus<"TAX">;
export type TaxDomainClientLike = StdioDomainClientLike<"TAX">;
export type TaxDomainConfig = StdioDomainConfig;

export function bridgeError(code: TaxBridgeErrorCode, message?: string): TaxBridgeError {
  return bridgeErrorForCode(TAX_DOMAIN_SPEC, code, message);
}

export function isBridgeError(value: unknown): value is TaxBridgeError {
  return isStdioBridgeError(TAX_DOMAIN_SPEC, value);
}

export function taxConfigFromEnv(env: NodeJS.ProcessEnv = process.env): TaxDomainConfig {
  return stdioConfigFromEnv(TAX_DOMAIN_SPEC, env);
}

export class TaxDomainClient extends StdioDomainClient<"TAX"> {
  constructor(config: TaxDomainConfig = taxConfigFromEnv(), env: NodeJS.ProcessEnv = process.env) {
    super(TAX_DOMAIN_SPEC, config, env);
  }
}
