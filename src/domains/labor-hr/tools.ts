/**
 * labor_* tools: read-only labor-hr workpapers forwarded to the labor-hr domain server.
 * Not bridged: extract_payroll_facts (raw ledger input; the child runs with --no-ledger-input) and
 * build_payroll_facts (needs a job and reviewed facts that exist only in a direct local session).
 * draft_employment_contract, build_onboarding_offboarding_checklist and draft_pay_statements are optional:
 * they take already reviewed facts (never a ledger file) and appear only when the child lists them exactly.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { LABOR_HR_DOMAIN_SPEC, type LaborHrDomainClientLike } from "./bridge.js";
import { jsonObject, registerStdioDomainTools, wellFormed, type RegisteredStdioTools, type StdioToolDefinition } from "../stdio/tools.js";

/** Explicit cap for one payroll-payment-facts document (UTF-8 bytes of its JSON form). */
export const MAX_PAYROLL_DOCUMENT_BYTES = 262_144;

function documentWithinLimit(value: unknown): boolean {
  try {
    const serialized = JSON.stringify(value);
    return serialized !== undefined && wellFormed(serialized) && Buffer.byteLength(serialized, "utf8") <= MAX_PAYROLL_DOCUMENT_BYTES;
  } catch {
    return false;
  }
}

const NOTICE =
  " Results are workpaper drafts for human review with decision_use_allowed=false; legal figures stay pending until a person confirms them." +
  " Send pseudonymous payee_ref values only, never names or resident registration numbers." +
  " payee_ref and employee_ref are py- or ee- plus 16 hex characters; since labor-hr 98b842e a reference whose digits" +
  " hold a resident-registration or phone number (ee-1111111111111111 reads as 111111-1111111) is invalid, with the" +
  " field path only and never the value; since labor-hr ceaf370 (Core 0.11.6) exactly 13 joined digits are refused too." +
  " A payroll facts document saved under Core 0.11.5 can rarely (about 0.16% of lines) fail as PAYROLL_FACTS_INVALID:" +
  " extract it again from the same ledger." +
  " Free-text calculation_method and other_terms refuse a line with a dotted date, a quantity and an amount without commas" +
  " (2026.12.22 12 1200000) as IDENTIFIER_IN_FREE_TEXT; write 2026-12-22 or 1,200,000 instead." +
  " (결과는 사람 검토용 workpaper 초안이며 decision_use_allowed=false입니다. 성명·주민등록번호 대신 가명 payee_ref만 보내세요." +
  " 참조 안의 숫자가 주민등록번호·휴대전화·유선전화 번호로 읽히면 invalid입니다. 계산 방법 칸에 점 날짜·수량·쉼표 없는 금액을 이어 쓰면 거부되니" +
  " 하이픈 날짜나 쉼표 금액으로 쓰세요.)";

const records = (min: number, max: number, description: string) =>
  z.array(z.record(z.string(), z.unknown())).min(min).max(max).describe(description);

export const LABOR_HR_TOOL_DEFINITIONS: readonly StdioToolDefinition[] = [
  { name: "health", description: "Labor-hr domain server status and registry summary.", shape: {} },
  { name: "list_labor_hr_workflows", description: "Labor-hr workflows with their status (contract_only or workpaper_draft) and tools.", shape: {} },
  { name: "get_workflow_contract", description: "Required facts, intake questions and tools for one labor-hr workflow.", shape: {
    workflow_id: z.string().min(1).max(80),
  } },
  { name: "check_payroll_facts", description: "Validate a payroll-payment-facts v1/v2 document, list differences between payments as workpapers and give simple totals.", shape: {
    document: z.unknown().refine(documentWithinLimit, { message: "Document exceeds 262,144 UTF-8 bytes or is not JSON." })
      .describe("payroll-payment-facts.v1 or v2 document, at most 262,144 UTF-8 bytes as JSON."),
  } },
  { name: "prepare_social_insurance_report", description: "Acquisition, loss or annual remuneration field candidates from reviewed payroll-payment-facts.v2 and user events. Form layout unverified; no premium calculation or filing.", shape: {
    report_kind: z.enum(["acquisition", "loss", "annual_remuneration"]),
    payment_facts: jsonObject("payroll-payment-facts.v2 document."),
    events: records(0, 5000, "Events with payee_ref, event_kind and event_date only.").default([]),
    report_year: z.number().int().min(2000).max(2100).nullable().default(null),
  } },
  { name: "list_external_labor_sources", description: "External labor law sources the user may connect separately (official law.go.kr MCP first). This server never calls them.", shape: {} },
  { name: "review_pay_components", description: "Per payee-month minimum-wage and premium-pay candidates compared with ledger amounts; differences become workpapers.", shape: {
    workplace_size: z.enum(["five_or_more", "under_five", "unknown"]),
    workers: records(1, 5000, "Payee-month rows with pseudonymous payee_ref."),
    difference_tolerance_krw: z.string().regex(/^(0|[1-9][0-9]{0,4})$/).default("0"),
  } },
  { name: "prepare_severance_leave_workpaper", description: "Service period (last_working_day; separation is the next day), average wage period checks, severance and annual leave candidates and differences from paid amounts.", shape: {
    request: jsonObject("Severance and leave request object."),
  } },
  { name: "prepare_labor_audit_workpaper", description: "Severance provision estimate (liquidation basis, not actuarial), unpaid wages and unused leave totals reconciled with ledger balances.", shape: {
    request: jsonObject("Labor audit request object."),
  } },
  // Optional relays (labor-hr main bf4dab5 and later): shown only when the child lists them with the same schema and annotations.
  { name: "draft_employment_contract", optional: true, description: "Employment contract Markdown draft from an opaque employee_ref and terms; missing inputs become blanks and confirmation questions, and gaps such as below-minimum-wage pay become workpapers. Party names are left for the company to fill in. Legal figures (minimum wage, working hours) are looked up for start_date, or for drafting_date (YYYY-MM-DD, labor-hr 354a1c9 and later) when the start date is still blank; legal_figures_basis says which. With neither date the server does not use today's date: the comparison stops (result_state.stops, uncounted_stop_checks legal_figure_comparison, legal_figures_status not_used, legal_figures []) and the result is needs_information, not a checked contract. Read result_state first.", shape: {
    request: jsonObject("Employment contract request object (employee_ref, employment_type, start_date or drafting_date, schedule, wage terms; no names, resident numbers, contacts or account numbers)."),
  } },
  { name: "build_onboarding_offboarding_checklist", optional: true, description: "Onboarding or offboarding checklist with deadline candidates (before holiday adjustment), evidence list and Markdown checklist for one opaque employee_ref.", shape: {
    request: jsonObject("Onboarding/offboarding request object (kind, employee_ref, event_date, completed_steps, documents)."),
  } },
  { name: "draft_pay_statements", optional: true, description: "Pay statement Markdown drafts laid out in the Labor Standards Act Article 48 fields from reviewed payroll-payment-facts.v2 and per-payee components and deductions. Deductions are not calculated; total or income tax differences from the ledger become workpapers. Employee names are left for the company to fill in.", shape: {
    payment_facts: jsonObject("Reviewed payroll-payment-facts.v2 document."),
    statements: records(0, 5000, "Per payee-month statements with pseudonymous payee_ref, components and deductions.").default([]),
  } },
];

export function registerLaborHrDomainTools(server: McpServer, client: LaborHrDomainClientLike): RegisteredStdioTools {
  return registerStdioDomainTools(server, client, LABOR_HR_DOMAIN_SPEC, "labor_", NOTICE, LABOR_HR_TOOL_DEFINITIONS);
}
