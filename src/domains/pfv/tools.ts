/** pfv_* tools: read-only PF deal and PFV requirement aids forwarded to the PFV domain server. */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { PFV_DOMAIN_SPEC, type PfvDomainClientLike } from "./bridge.js";
import { jsonObject, nullable, registerStdioDomainTools, text, type RegisteredStdioTools, type StdioToolDefinition } from "../stdio/tools.js";

const NOTICE =
  " Results are review aids with decision_use_allowed=false; they do not judge PFV status, tax benefits, deal adequacy or risk." +
  " (결과는 검토 보조 자료이며 decision_use_allowed=false입니다. PFV 해당 여부·세제 적용·딜 적정성·위험 수준은 판단하지 않습니다.)";

const searchShape = {
  query: text(200, 1).describe("Space-separated words; every word must appear in the source."),
  limit: z.number().int().min(1).max(50).default(10),
};

export const PFV_TOOL_DEFINITIONS: readonly StdioToolDefinition[] = [
  { name: "status", description: "PFV domain package version, tool list and source pack SHA-256.", shape: {} },
  { name: "get_workflow_guide", description: "Steps, required inputs and helpful tools for pf.structure_review, pfv.establishment, pf.construction_period (monthly loan drawdown and monitoring work) and pfv.operation. A step tool named x is called here as pfv_x. tool_available reflects the domain server: precheck_loan_drawdown and build_project_monitoring_pack (pf.construction_period) are not relayed by this server yet, so use the domain server directly for those steps. Omit workflow_id for all.", shape: {
    workflow_id: nullable(text(80)),
  } },
  { name: "check_pf_deal_completeness", description: "Flag missing fields and broken references in a pf-deal-input.v1 deal and list documents to check.", shape: {
    deal: jsonObject("pf-deal-input.v1 object."),
  } },
  { name: "compute_pf_deal_metrics", description: "Compute total project cost, equity ratio, LTC, break-even presale rate and presale scenarios; with cash_flows also period and annualised IRR. Formulas are returned.", shape: {
    deal: jsonObject("pf-deal-input.v1 object."),
    presale_rate_scenarios_bp: nullable(z.array(z.number().int()).max(50).describe("Presale rates in basis points (10000 = 100%).")),
    cash_flows: nullable(jsonObject("{\"period_unit\": \"month|quarter|year\", \"amounts_krw\": [...]}")),
  } },
  { name: "build_repayment_waterfall", description: "pf-repayment-waterfall-input.v1: allocate available cash to senior items then tranches by rank (by_rank or interest_first). Not reconciled to the actual agreements.", shape: {
    request: jsonObject("pf-repayment-waterfall-input.v1 object."),
  } },
  { name: "review_pf_structure", description: "Tabulate parties, credit enhancements, completion guarantees and trust structure of a pf-deal-input.v1 deal with workpaper points. No risk grade.", shape: {
    deal: jsonObject("pf-deal-input.v1 object."),
  } },
  { name: "check_pfv_requirement_inputs", description: "pfv-requirement-input.v1: per requirement of 조세특례제한법 제104조의31 and 시행령 제104조의28, show whether inputs match the condition with hash-bound excerpt IDs.", shape: {
    request: jsonObject("pfv-requirement-input.v1 object."),
  } },
  { name: "search_sources", description: "Search the hash-pinned PFV statute excerpts.", shape: searchShape },
  { name: "get_source_evidence", description: "Return excerpt text, SHA-256, source URL and effective version for a source_id or excerpt_id.", shape: {
    item_id: text(200, 1),
  } },
];

export function registerPfvDomainTools(server: McpServer, client: PfvDomainClientLike): RegisteredStdioTools {
  return registerStdioDomainTools(server, client, PFV_DOMAIN_SPEC, "pfv_", NOTICE, PFV_TOOL_DEFINITIONS);
}
