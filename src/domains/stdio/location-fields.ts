/**
 * Closed lists of input field names that may appear in a domain error location path.
 * Temporarily empty: every path segment except the tool's own top-level argument names is
 * replaced by "#key" before it leaves this server.
 */

export type LocationDomain = "pfv" | "funds" | "rnd" | "subsidy" | "labor_hr";

export const LOCATION_FIELDS: Readonly<Record<LocationDomain, ReadonlySet<string>>> = {
  pfv: new Set<string>(),
  funds: new Set<string>(),
  rnd: new Set<string>(),
  subsidy: new Set<string>(),
  labor_hr: new Set<string>(),
};
