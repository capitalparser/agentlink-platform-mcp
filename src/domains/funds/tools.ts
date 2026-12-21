/** funds_* tools: read-only fund accounting and audit aids forwarded to the funds domain server. */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { FUNDS_DOMAIN_SPEC, type FundsDomainClientLike } from "./bridge.js";
import { jsonObject, nullable, registerStdioDomainTools, text, type RegisteredStdioTools, type StdioToolDefinition } from "../stdio/tools.js";

const NOTICE =
  " Results are review aids with decision_use_allowed=false; they do not conclude on control, fair value or impairment." +
  " (결과는 검토 보조 자료이며 decision_use_allowed=false입니다. 지배력·공정가치·손상 여부는 판단하지 않습니다.)";

export const FUNDS_TOOL_DEFINITIONS: readonly StdioToolDefinition[] = [
  { name: "status", description: "Funds domain package version, tool list and source pack SHA-256.", shape: {} },
  { name: "get_workflow_guide", description: "Steps, required inputs and helpful tools for fund.setup, fund.operation_accounting, fund.daily_operation (day-to-day and monthly work: NAV check, investment limits, fees and distributions, PF exposure) and fund.audit_reporting. Steps with no tool yet show tool=null and tool_available=false. A step tool named x is called here as funds_x. Omit workflow_id for all.", shape: {
    workflow_id: nullable(text(80)),
  } },
  { name: "review_fund_consolidation_inputs", description: "fund-consolidation-input.v1: K-IFRS 1110 control questions (power, variable returns, principal/agent) with input status and paragraph references. Does not decide consolidation.", shape: {
    request: jsonObject("fund-consolidation-input.v1 object."),
  } },
  { name: "reconcile_fund_valuation", description: "fund-valuation-input.v1: opening-to-closing fair value roll-forward per asset, differences from recognised valuation gains/losses and a level 1/2/3 reconciliation.", shape: {
    request: jsonObject("fund-valuation-input.v1 object."),
  } },
  { name: "list_impairment_indicators", description: "fund-impairment-input.v1: impairment signals entered per PF loan, associate, FVPL equity or guarantee with paragraph references. Does not assign ECL stage or impairment.", shape: {
    request: jsonObject("fund-impairment-input.v1 object."),
  } },
  { name: "list_audit_points", description: "Reporting and audit checkpoints, optionally filtered by topics: reporting, valuation, consolidation, impairment, contingencies, presentation. Omit topics (or pass null) for every checkpoint; an empty list is rejected, because zero checkpoints would read as nothing to check.", shape: {
    topics: nullable(z.array(text(80, 1)).min(1).max(20)),
  } },
  { name: "search_sources", description: "Search the hash-pinned fund sources (Capital Markets Act excerpts, K-IFRS paragraph references).", shape: {
    query: text(200, 1).describe("Space-separated words; every word must appear in the source."),
    limit: z.number().int().min(1).max(50).default(10),
  } },
  { name: "get_source_evidence", description: "Return a statute excerpt with its hash, or a K-IFRS paragraph reference (no text), for a source_id or excerpt_id.", shape: {
    item_id: text(200, 1),
  } },
];

export function registerFundsDomainTools(server: McpServer, client: FundsDomainClientLike): RegisteredStdioTools {
  return registerStdioDomainTools(server, client, FUNDS_DOMAIN_SPEC, "funds_", NOTICE, FUNDS_TOOL_DEFINITIONS);
}
