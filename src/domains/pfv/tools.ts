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
  { name: "get_workflow_guide", description: "Steps, required inputs and helpful tools for pf.structure_review, pfv.establishment, pf.construction_period and pfv.operation. pf.construction_period is the monthly work during construction: before each loan drawdown request run pfv_precheck_loan_drawdown, then each month build the lender report pack with pfv_build_project_monitoring_pack. A step tool named x is called here as pfv_x; tool=null with tool_available=false means no tool covers that step yet and the step stays manual. Omit workflow_id for all.", shape: {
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
  { name: "precheck_loan_drawdown", description: "Monthly, before sending a PF loan drawdown request (pf.construction_period step drawdown_precheck). Pass one request object (pfv-loan-drawdown-precheck-input.v1): case (request ref, use, amount, desired date), facility (commitment, drawn to date, availability period, tranche), progress (supervisor-certified progress, billed amount, equity paid in), uses, conditions precedent and evidence held. Returns remaining commitment, whether the date is inside the availability period, cumulative drawdown rate versus progress, use-total differences, a condition-precedent and attachment checklist, funding-order steps and who to ask for what. Limits, periods and tolerances come from the loan agreement and are supplied by the caller. This tool returns no result_state: read checks (a status of not_supplied means the check was not done), checklist_summary.needs_information and information_requests first. A not_supplied check or an open request is not a clean result, and nothing here says the drawdown may proceed (final_decision=not_issued, drawdown_decided=false). Parties and payees as opaque IDs only; no names, account or registration numbers.", shape: {
    request: jsonObject("pfv-loan-drawdown-precheck-input.v1 object."),
  } },
  { name: "build_project_monitoring_pack", description: "Monthly during construction and sales (pf.construction_period step monitoring_pack): build the lender monitoring pack and report skeleton. Pass request (pfv-project-monitoring-input.v1) with monthly periods (planned and actual cumulative progress, presale contracts and collections, controlled-account inflow and outflow), covenants, deadlines and optional presale; optional deal (pf-deal-input.v1) supplies presale total, completion deadline and maturity; optional evidence says which source documents are held. Returns plan-versus-actual differences, presale and collection rates, month-end balance candidates, covenant comparison candidates, months left to the completion guarantee deadline with required monthly progress, and report, completion and maturity deadline candidates (holidays not adjusted). Blank values stay [확인 필요] with a question. result_state is not ok when a check stopped, an input is blank or an optional block is missing (mark it not_applicable if it does not apply); zero rows is not 'no issue'. No covenant breach, progress adequacy or submission readiness is decided (covenant_breach_decided=false, submission_ready=false).", shape: {
    request: jsonObject("pfv-project-monitoring-input.v1 object."),
    deal: nullable(jsonObject("Optional pf-deal-input.v1 object.")),
    evidence: nullable(jsonObject("Optional evidence-held object.")),
  } },
  { name: "search_sources", description: "Search the hash-pinned PFV statute excerpts.", shape: searchShape },
  { name: "get_source_evidence", description: "Return excerpt text, SHA-256, source URL and effective version for a source_id or excerpt_id.", shape: {
    item_id: text(200, 1),
  } },
];

export function registerPfvDomainTools(server: McpServer, client: PfvDomainClientLike): RegisteredStdioTools {
  return registerStdioDomainTools(server, client, PFV_DOMAIN_SPEC, "pfv_", NOTICE, PFV_TOOL_DEFINITIONS);
}
