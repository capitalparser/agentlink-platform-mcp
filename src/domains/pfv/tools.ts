/** pfv_* tools: read-only PF deal and PFV requirement aids forwarded to the PFV domain server. */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { PFV_DOMAIN_SPEC, type PfvDomainClientLike } from "./bridge.js";
import { jsonObject, nullable, registerStdioDomainTools, text, type RegisteredStdioTools, type StdioToolDefinition } from "../stdio/tools.js";

const NOTICE =
  " Results are review aids with decision_use_allowed=false; they do not judge PFV status, tax benefits, deal adequacy or risk." +
  " (결과는 검토 보조 자료이며 decision_use_allowed=false입니다. PFV 해당 여부·세제 적용·딜 적정성·위험 수준은 판단하지 않습니다.)";

const DEAL_IDS =
  " deal_id and party IDs (parties[].party_id, trustee_party_id, provider_party_id, lender_party_ids) take a letter prefix of" +
  " 1-8 letters and a number (DEV-01, BANK-01, SYNPF-001, PF-2026-001) or a random token; digits only (2026-001), a" +
  " multi-part prefix (KB-PF-2026-001), letters only (LENDER-A, HANGANG-CNT) or a name plus digits (GILDONG7, hongkd01)" +
  " are rejected. Never put names in IDs: the check is by shape, so a surname plus a number (KIM01) still passes." +
  " Since funds-pfv 9c707db a rejected deal comes back as domain_error_code pf_deal_invalid with value-free" +
  " domain_error_locations naming the field and the reason, e.g. {path: /deal/parties/0/party_id, reason: NAME_SHAPED_ID};" +
  " an unknown field is {path: /deal/#key, reason: extra_forbidden} and a text amount is" +
  " {path: /deal/cost_budget/land_krw, reason: int_type}. The rejected value is never returned, and this server replaces any" +
  " path segment that is not on its list of public input field names (keys you chose included) with #key;" +
  " if a location cannot be passed safely only the code comes back. It is an error, not a result.";

const searchShape = {
  query: text(200, 1).describe("Space-separated words; every word must appear in the source."),
  limit: z.number().int().min(1).max(50).default(10),
};

export const PFV_TOOL_DEFINITIONS: readonly StdioToolDefinition[] = [
  { name: "status", description: "PFV domain package version, tool list and source pack SHA-256.", shape: {} },
  { name: "get_workflow_guide", description: "Steps, required inputs and helpful tools for pf.structure_review, pfv.establishment, pf.construction_period and pfv.operation. pf.construction_period is the monthly work during construction: before each loan drawdown request run pfv_precheck_loan_drawdown, then each month build the lender report pack with pfv_build_project_monitoring_pack. A step tool named x is called here as pfv_x; tool=null with tool_available=false means no tool covers that step yet and the step stays manual. Omit workflow_id for all.", shape: {
    workflow_id: nullable(text(80)),
  } },
  { name: "check_pf_deal_completeness", description: "Flag missing fields and broken references in a pf-deal-input.v1 deal and list documents to check. Read result_state first: a missing field or open request is needs_information, not a clean deal." + DEAL_IDS, shape: {
    deal: jsonObject("pf-deal-input.v1 object."),
  } },
  { name: "compute_pf_deal_metrics", description: "Compute total project cost, equity ratio, LTC, break-even presale rate and presale scenarios; with cash_flows also period and annualised IRR. Formulas are returned. Read result_state first: a metric that could not be computed is needs_information. A malformed cash_flows is domain_error_code pf_deal_metrics_invalid with locations such as {path: /cash_flows/period_unit, reason: literal_error}." + DEAL_IDS, shape: {
    deal: jsonObject("pf-deal-input.v1 object."),
    presale_rate_scenarios_bp: nullable(z.array(z.number().int()).max(50).describe("Presale rates in basis points (10000 = 100%).")),
    cash_flows: nullable(jsonObject("{\"period_unit\": \"month|quarter|year\", \"amounts_krw\": [...]}")),
  } },
  { name: "build_repayment_waterfall", description: "pf-repayment-waterfall-input.v1: allocate available cash to senior items then tranches by rank (by_rank or interest_first). Not reconciled to the actual agreements. Give every tranche both interest_due_krw and principal_due_krw for the period: an omitted amount is a blank input, not zero, so result_state is needs_information even when other tranches are filled. Write 0 for an amount that is really not due (an interest-only month has principal_due_krw: 0).", shape: {
    request: jsonObject("pf-repayment-waterfall-input.v1 object."),
  } },
  { name: "review_pf_structure", description: "Tabulate parties, credit enhancements, completion guarantees and trust structure of a pf-deal-input.v1 deal with workpaper points. No risk grade. Zero structure rows is needs_information, not 'no issue'." + DEAL_IDS, shape: {
    deal: jsonObject("pf-deal-input.v1 object."),
  } },
  { name: "check_pfv_requirement_inputs", description: "pfv-requirement-input.v1: per requirement of 조세특례제한법 제104조의31 and 시행령 제104조의28, show whether inputs match the condition with hash-bound excerpt IDs.", shape: {
    request: jsonObject("pfv-requirement-input.v1 object."),
  } },
  { name: "precheck_loan_drawdown", description: "Monthly, before sending a PF loan drawdown request (pf.construction_period step drawdown_precheck). Pass one request object (pfv-loan-drawdown-precheck-input.v1) with schema_version, as_of_date and: case {case_ref, category_id (construction | land | interest | fees | mixed | other), amount_krw, occurred_on (desired drawdown date), counterparty_ref}; facility {commitment_krw, drawn_to_date_krw, availability_start_on, availability_end_on, drawdown_seq, min_drawdown_krw, draw_progress_tolerance_bp, construction_commitment_krw, construction_drawn_to_date_krw, notice_business_days}; progress {certified_progress_bp, planned_progress_bp, this_period_certified_krw, equity_required_krw, equity_paid_krw}; uses {use_construction_krw, use_land_krw, use_interest_krw, use_fees_krw, use_other_krw}; conditions {no_default_confirmed, representations_repeated, insurance_in_force, drawdown_notice_delivered, equity_injection_evidenced, trust_registration_done, building_permit_obtained, security_documents_executed, construction_commenced, completion_undertaking_in_force, progress_confirmed_by_supervisor, proceeds_to_controlled_account, construction_paid_to_contractor_directly}; evidence {doc_drawdown_request, doc_progress_certificate, doc_contractor_invoice, doc_payment_schedule, doc_previous_usage_report, doc_controlled_account_statement, doc_insurance_certificate, doc_equity_evidence, doc_officer_certificate}. Condition and evidence values are bool or {\"status\": \"verified\" | \"unverified\" | \"conflict\", \"value\": ...}; rates are basis points (10000 = 100%). Returns remaining commitment, whether the date is inside the availability period, cumulative drawdown rate versus progress, use-total differences, a condition-precedent and attachment checklist, funding-order steps and who to ask for what. Limits, periods and tolerances come from the loan agreement and are supplied by the caller. Read result_state first (funds-pfv 1791b28 and later): a check with status not_supplied (not done), a blank input or an open information request makes it needs_information, never ok and not a clean result; then read checks, checklist_summary and information_requests. Nothing here says the drawdown may proceed (final_decision=not_issued, drawdown_decided=false). Parties and payees as opaque IDs only. case.counterparty_ref is a strict ID: a letter prefix of 1-8 letters and a number (BANK-01, AMC-01, DEV-01). A romanised name, letters only or a second word before the number (HONG-GILDONG, LENDER-A, P-BANK1) is rejected with domain_error_code OPAQUE_INPUT_BOUNDARY_VIOLATION and domain_error_locations [{path: /case/counterparty_ref, reason: NAME_SHAPED_ID}]; identifier-shaped values (registration, account, phone numbers) are rejected the same way. The rejected value is never returned. The check is by shape, so a short name plus digits still passes: never put names in IDs.", shape: {
    request: jsonObject("pfv-loan-drawdown-precheck-input.v1 object."),
  } },
  { name: "build_project_monitoring_pack", description: "Monthly during construction and sales (pf.construction_period step monitoring_pack): build the lender monitoring pack and report skeleton. Pass request (pfv-project-monitoring-input.v1): schema_version, as_of_date, project_ref, report_month (YYYY-MM), optional total_sales_krw, total_units, opening_cash_balance_krw, periods [{month, planned_progress_bp, actual_progress_bp, planned_presale_contracted_krw, presale_contracted_krw, presale_collected_krw, presale_units, inflow_equity_krw, inflow_loan_krw, inflow_presale_krw, inflow_other_krw, outflow_land_krw, outflow_construction_krw, outflow_interest_krw, outflow_fees_krw, outflow_other_krw, planned_inflow_krw, planned_outflow_krw}] (progress and presale cumulative, cash for the month), covenants [{covenant_ref, metric (presale_rate_bp | collection_rate_bp | progress_bp | progress_gap_bp | cash_balance_krw), bound (min | max), threshold_bp or threshold_krw, test_month, clause_ref}], deadlines {completion_due_on, completion_grace_days, completion_clause_ref, maturity_on, maturity_clause_ref, lender_report_day (1-31 or end), lender_report_months_after, lender_report_clause_ref, last_report_submitted_month}, presale {regime (building_sale_act | housing_supply_rules | other | not_applicable | unknown), presale_started_on, protection, frame_progress_bp_at_start, construction_reported_before_start} and not_applicable (covenants | completion_due_on | maturity_on | lender_report_day). Optional deal (pf-deal-input.v1) supplies presale total, completion deadline and maturity; optional evidence {doc_progress_report, doc_sales_status, doc_controlled_account_statement, doc_payment_ledger, doc_loan_agreement_covenants} says which source documents are held. Returns plan-versus-actual differences, presale and collection rates, month-end balance candidates, covenant comparison candidates, months left to the completion guarantee deadline with required monthly progress, and report, completion and maturity deadline candidates (holidays not adjusted). Blank values stay [확인 필요] with a question. result_state is not ok when a check stopped, an input is blank or an optional block is missing (mark it not_applicable if it does not apply); zero rows is not 'no issue'. No covenant breach, progress adequacy or submission readiness is decided (covenant_breach_decided=false, submission_ready=false).", shape: {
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
