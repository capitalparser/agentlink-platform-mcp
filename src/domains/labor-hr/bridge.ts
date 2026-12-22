/**
 * Optional labor-hr domain bridge (agentlink-domain-labor-hr). Off unless AGENTLINK_LABOR_HR_MCP_* is set.
 * The child always runs with --no-ledger-input, so the raw payroll ledger tool (extract_payroll_facts)
 * is never registered in the child and never reaches this upper server.
 */
import {
  StdioDomainClient, stdioConfigFromEnv, stdioDomainConfigured,
  type StdioDomainClientLike, type StdioDomainConfig, type StdioDomainSpec, type StdioDomainStatus,
} from "../stdio/client.js";

export const LABOR_HR_BRIDGE_ERROR_SCHEMA = "labor-hr-bridge-error.v1";
export const NO_LEDGER_INPUT_FLAG = "--no-ledger-input";

export const LABOR_HR_DOMAIN_SPEC: StdioDomainSpec<"LABOR_HR"> = {
  codePrefix: "LABOR_HR",
  label: "Labor-HR",
  envPrefix: "AGENTLINK_LABOR_HR_MCP",
  defaultArgs: ["-m", "agentlink_labor_hr.server", NO_LEDGER_INPUT_FLAG],
  clientName: "agentlink-labor-hr-bridge",
  errorSchema: LABOR_HR_BRIDGE_ERROR_SCHEMA,
  // The labor-hr tools return value-free {status: "invalid", code} results instead of raising, so no
  // raw error token is passed through.
  locationDomain: "labor_hr",
  domainErrorCodes: new Set<string>(),
  // Second switch next to --no-ledger-input: the child also turns ledger input off from its env.
  fixedChildEnv: { LABOR_HR_MCP_LEDGER_INPUT: "off" },
};

export type LaborHrDomainStatus = StdioDomainStatus<"LABOR_HR">;
export type LaborHrDomainClientLike = StdioDomainClientLike<"LABOR_HR">;

/** Append --no-ledger-input when a custom AGENTLINK_LABOR_HR_MCP_ARGS (or explicit config) omits it. */
export function withNoLedgerInput(config: StdioDomainConfig): StdioDomainConfig {
  if (!Array.isArray(config.args) || config.args.includes(NO_LEDGER_INPUT_FLAG)) return config;
  return { ...config, args: [...config.args, NO_LEDGER_INPUT_FLAG] };
}

export function laborHrDomainConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return stdioDomainConfigured(LABOR_HR_DOMAIN_SPEC, env);
}

export function laborHrConfigFromEnv(env: NodeJS.ProcessEnv = process.env): StdioDomainConfig {
  return withNoLedgerInput(stdioConfigFromEnv(LABOR_HR_DOMAIN_SPEC, env));
}

export class LaborHrDomainClient extends StdioDomainClient<"LABOR_HR"> {
  constructor(config: StdioDomainConfig = laborHrConfigFromEnv(), env: NodeJS.ProcessEnv = process.env) {
    super(LABOR_HR_DOMAIN_SPEC, withNoLedgerInput(config), env);
  }
}
