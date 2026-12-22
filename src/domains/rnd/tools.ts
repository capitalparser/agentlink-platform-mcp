/** Read-only national R&D (agentlink-domain-rnd) tools exposed with the rnd_ prefix. */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { RegisteredTool } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { toJsonSchemaCompat } from "@modelcontextprotocol/sdk/server/zod-json-schema-compat.js";
import { isBridgeError, type RndDomainClientLike } from "./bridge.js";
import type { ToolContract } from "../discovery.js";

const NOTICE =
  " Results are offline drafts for review; no approval, expense recognition, deadline, or refund decision is made (decision_use_allowed=false)." +
  " (결과는 검토용 초안이며 승인·비용 인정·기한·반납액을 판단하지 않습니다.)";
const ANNOTATIONS = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const MAX_CONTAINER_DEPTH = 20;
// Settlement requests carry up to 200 expense and supporting-amount rows.
const MAX_ARGUMENT_BYTES = 262_144;
function wellFormed(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const unit = value.charCodeAt(i);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = value.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
      i++;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) return false;
  }
  return true;
}
function validPayload(args: Record<string, unknown>, rootDepth = 0): boolean {
  const pending: Array<{ value: unknown; depth: number }> = [{ value: args, depth: rootDepth }];
  while (pending.length) {
    const { value, depth } = pending.pop()!;
    if (typeof value === "string") { if (!wellFormed(value)) return false; continue; }
    if (value === null || typeof value !== "object") continue;
    if (depth > MAX_CONTAINER_DEPTH) return false;
    for (const key of Object.keys(value)) {
      if (!wellFormed(key)) return false;
      pending.push({ value: (value as Record<string, unknown>)[key], depth: depth + 1 });
    }
  }
  try { return Buffer.byteLength(JSON.stringify(args), "utf8") <= MAX_ARGUMENT_BYTES; }
  catch { return false; }
}
const unknownPayload = z.unknown().superRefine((value, ctx) => {
  if (!validPayload({ value }, 1)) ctx.addIssue({ code: "custom", message: "Invalid nested payload." });
});
const recordKey = z.string().refine(wellFormed);
const rejectOwnProtoKey = <T extends z.ZodType>(schema: T) => {
  const metadata = toJsonSchemaCompat(schema, { pipeStrategy: "input" });
  delete metadata.$schema;
  return z.preprocess((value, ctx) => {
    if (value !== null && typeof value === "object" && Object.prototype.propertyIsEnumerable.call(value, "__proto__")) {
      ctx.addIssue({ code: "custom", message: "Invalid nested payload." });
      return z.NEVER;
    }
    return value;
  }, schema).meta(metadata);
};
// Python len(str) counts Unicode code points, unlike JavaScript string.length.
const text = (max: number, min = 0) => z.string().refine(
  (v) => wellFormed(v) && Array.from(v).length >= min && Array.from(v).length <= max,
  { message: `Expected ${min}–${max} Unicode code points.` },
);
const nullable = <T extends z.ZodType>(schema: T) => schema.nullable().optional();
const limit = (max: number) => z.number().int().min(1).max(max).optional();
const offset = z.number().int().min(0).optional();
const request = rejectOwnProtoKey(z.record(recordKey, unknownPayload));

export interface RegisteredRndTools {
  contracts: ToolContract[];
  handles: RegisteredTool[];
}

export const RND_DOMAIN_TOOLS = [
  "status", "search_sources", "get_source", "list_programs", "list_review_queue", "get_rule", "search_rules",
  "get_source_evidence", "list_review_tasks", "review_settlement_finances", "precheck_equipment_purchase",
  "precheck_rnd_expense", "review_researcher_payroll", "get_workflow_guide",
] as const;
const CALCULATORS: ReadonlySet<string> = new Set([
  "review_settlement_finances", "precheck_equipment_purchase", "precheck_rnd_expense", "review_researcher_payroll",
]);
/**
 * Optional relays (domain-rnd f4e3542 and later): shown only when the child lists them with a compatible schema and the
 * same read-only annotations. An older child without them keeps the other 13 tools.
 */
const OPTIONAL: ReadonlySet<string> = new Set(["get_workflow_guide"]);

export function registerRndDomainTools(server: McpServer, client: RndDomainClientLike): RegisteredRndTools {
  const contracts: ToolContract[] = [];
  const handles: RegisteredTool[] = [];
  const reg = (name: (typeof RND_DOMAIN_TOOLS)[number], description: string, shape: z.ZodRawShape) => {
    const publicName = `rnd_${name}`;
    const handle = server.registerTool(publicName, {
      description: description + NOTICE, inputSchema: z.object(shape).strict(), annotations: ANNOTATIONS,
    }, async (args) => {
      if (!validPayload(args)) return {
        isError: true, content: [{ type: "text" as const, text: "Invalid arguments: payload exceeds supported limits or contains malformed text." }],
      };
      const result = await client.callToolResult(name, args);
      return { ...result, ...(isBridgeError(result.structuredContent) ? { isError: true } : {}) };
    });
    handle.disable();
    handles.push(handle);
    contracts.push({
      publicName, domainName: name, inputSchema: toJsonSchemaCompat(z.object(shape), { pipeStrategy: "input" }),
      expectedAnnotations: CALCULATORS.has(name) || OPTIONAL.has(name) ? ANNOTATIONS : undefined,
      ...(OPTIONAL.has(name) ? { optional: true } : {}),
    });
  };
  reg("status",
    "Show the national R&D catalog snapshot status and available domain tools. Day-to-day research-cost work: each payment " +
    "-> rnd_precheck_rnd_expense; equipment purchase -> rnd_precheck_equipment_purchase; each month's researcher pay -> " +
    "rnd_review_researcher_payroll; execution check and year-end settlement -> rnd_review_settlement_finances.", {});
  reg("search_sources", "Search national R&D source catalog metadata; matches are routing candidates, not legal applicability.", {
    query: text(500).optional(), filters: nullable(rejectOwnProtoKey(z.record(recordKey, text(200)))), limit: limit(100),
  });
  reg("get_source", "Get one national R&D catalog source record or its external-owner reference.", { source_id: text(200, 1) });
  reg("list_programs", "List national R&D program groupings from explicit legacy IDs; groupings remain unverified.", { limit: limit(500) });
  reg("list_review_queue", "List national R&D sources awaiting identity or owner review.", { limit: limit(500), offset });
  reg("get_rule", "Get one national R&D rule card with its source evidence and blocked decision-use status.", { card_id: text(200, 1) });
  reg("search_rules", "Search national R&D rule cards; all cards remain blocked for decision use.", {
    query: text(500).optional(), limit: limit(100),
  });
  reg("get_source_evidence", "Get hash-bound evidence records for one national R&D source.", {
    source_id: text(200, 1), limit: limit(200),
  });
  reg("list_review_tasks", "List open national R&D review tasks (legal, rights, applicability).", {
    status: nullable(text(80)), kind: nullable(text(80)), limit: limit(500), offset,
  });
  reg("review_settlement_finances",
    "Compute an offline national R&D settlement-review workpaper. Pass one request object: schema_version " +
    "\"rnd-settlement-review-input.v1\", workflow_id (rnd.recipient.execution | rnd.recipient.settlement | " +
    "rnd.agency.settlement_review), award_terms, budget_categories, current, and optional evidence_kinds, settlement_inputs, " +
    "include_report_draft. category_code is one of PERSONNEL (인건비), STUDENT_PERSONNEL (학생인건비), EQUIPMENT " +
    "(연구시설·장비비), RESEARCH_MATERIAL (연구재료비), COMMISSIONED_RND (위탁연구개발비), INTERNATIONAL_JOINT_RND " +
    "(국제공동연구개발비), RND_BURDEN (연구개발부담비), RESEARCH_ACTIVITY (연구활동비), RESEARCH_ALLOWANCE (연구수당), " +
    "SECURITY_ALLOWANCE (보안수당), RESEARCH_INNOVATION (연구혁신비), INDIRECT (간접비). Multi-year agreements: call once " +
    "per agreement year with that year's amounts and period (snapshot at most 366 days; no cross-year totals). Use opaque " +
    "ASCII IDs and whole-KRW integers only; no names, URLs, paths, or document bodies. result_state (ok | needs_information " +
    "| stopped | invalid) carries checked_count and completed_count; zero expenses is an empty result with report_status " +
    "no_expenses_in_supplied_data, never ok. Privacy (domain-rnd 6106e77, Core 0.11.6): an unknown key, including name " +
    "fields such as vendor_name, is refused first as rnd_settlement_review_invalid without echoing the key; then " +
    "identifier-shaped values (resident, business, phone, card numbers, also split by spaces) are refused without echoing " +
    "them (domain_error_code OPAQUE_INPUT_BOUNDARY_VIOLATION with domain_error_locations naming the known field). ID fields " +
    "(expense_id, terms_id, evidence_id, project_id, budget_id, basis_id) must start with a letter and hold fewer than 9 " +
    "digits joined by - . or spaces (one YYYYMMDD date block is exempt), else INVALID_OPAQUE_ID: 2026-0001, A-123456789, " +
    "DOC-2026-03-15-0007 and TAX2026031500012 are refused; write EXP-2026-0001, A-12345678, DOC-20260315-0007 or " +
    "TAX-20260315-00012 instead (E1, INV-20260315-0001 and PO-26-000123 pass). Name-shaped IDs are not refused here, so " +
    "never put names in IDs.",
    { request });
  reg("precheck_equipment_purchase",
    "Build an offline equipment purchase precheck checklist for a national R&D agreement. Pass one request object: " +
    "schema_version \"rnd-equipment-precheck-input.v1\", as_of_date (YYYY-MM-DD), and optional prior_approval_facts and " +
    "completion_facts keyed by evaluator field names. Returns Article 73(1)5 prior-approval branch candidates, a " +
    "completion-deadline candidate, a fixed Korean checklist and information requests; final_decision is not_issued. " +
    "Do not supply planned delivery or contract dates as completion events. Read result_state and precheck_outcome first: " +
    "an exception (basic project, emergency, facility main purpose) whose evidence is not marked verified stops that " +
    "check (for example completion_exception_evidence_required or conditional_exception_candidate_evidence_required) and " +
    "the result is needs_information, never ok. Privacy (domain-rnd 6106e77, Core 0.11.6): an unknown key or name field is " +
    "refused first as rnd_equipment_precheck_invalid without echoing the key; then identifier-shaped fact values (resident " +
    "or phone numbers, also split by spaces such as 010 1234 5678, or a code holding 9+ joined digits such as " +
    "DOC-2026-03-15-0007) are refused without echoing them (domain_error_code OPAQUE_INPUT_BOUNDARY_VIOLATION with " +
    "domain_error_locations naming the known field, ending in /value for a {status, value} fact).",
    { request });
  reg("precheck_rnd_expense",
    "Day-to-day research-cost work: precheck one national R&D payment (research card or transfer) before or right after " +
    "paying it. Pass one request object: schema_version \"rnd-expense-precheck-input.v1\", as_of_date (YYYY-MM-DD), case " +
    "{case_ref, category_id, amount_krw, occurred_on, counterparty_ref} with category_id research_material, research_activity, " +
    "commissioned_rnd, international_joint_rnd, rnd_burden, research_allowance, security_allowance, research_innovation or " +
    "indirect (equipment goes to rnd_precheck_equipment_purchase, personnel and student_personnel to " +
    "rnd_review_researcher_payroll), and optional agreement_facts {period_start, period_end, category_budget_krw, " +
    "category_spent_krw, institution_act_art2_item3_letter, simplified_inspection_rule_adopted, " +
    "simplified_inspection_used_this_project_year_krw}, payment_facts {payment_method (research_card | " +
    "corporate_card_before_research_card | bank_transfer | cash), cash_reason_code, post_period_cost_kind, activity_kind " +
    "(meeting | travel | service | other), material_purchase} and evidence_facts {purchase_request_or_quote, " +
    "tax_invoice_or_card_slip, transaction_statement, inspection_record, meeting_minutes_with_attendee_refs, " +
    "travel_order_and_report, contract_or_agreement, post_period_basis_document}. Each fact value is a bool, whole-KRW " +
    "integer, short code or date string, or {\"status\": \"verified\" | \"unverified\" | \"conflict\", \"value\": ...}. " +
    "Returns period, remaining-budget, payment-method and simplified-inspection candidates, the legal figures used with " +
    "their period and human_check status, a Korean evidence checklist and information requests. Read result_state (ok | " +
    "needs_information | stopped | invalid) and precheck_outcome first: a calculation stops when no legal figure covers " +
    "the date, and a stopped or blank check is never a clean result. IDs must be opaque: identifier-shaped values " +
    "(registration, account, card or phone numbers) and name fields are rejected without echoing them " +
    "(domain_error_code OPAQUE_INPUT_BOUNDARY_VIOLATION with domain_error_locations naming the field; a format error is " +
    "rnd_expense_precheck_invalid). case.counterparty_ref is a strict ID: a letter prefix, an optional - _ . or :, then a " +
    "part with a number (V-0007, CP-2026-0001, R001, researcher-001), a letter prefix with 8+ hex characters, or a uuid. " +
    "A value that reads as a romanised name, also with digits or as a company name in romanised Korean syllables " +
    "(HONG-GILDONG, kim_cheolsu, R-001-HONG, GILDONG7, hongkd01, emp-kim-01, CPTY_SAMSUNG_01, HANA-BANK), is rejected " +
    "as NAME_SHAPED_ID. The check is by shape only, so a surname plus a number (KIM01), initials (hkd01) and other " +
    "company names (HYUNDAI-01) still pass: never put names in IDs; use an internal number such as V-0007. " +
    "final_decision is not_issued.",
    { request });
  reg("review_researcher_payroll",
    "Monthly payroll work: before or right after paying researchers on one national R&D project, build the payroll " +
    "worksheet. Pass one request object: schema_version \"rnd-researcher-payroll-input.v1\", as_of_date, payroll_month " +
    "(YYYY-MM), project_ref, optional institution_kind (for_profit | university | government_funded_institute | other), " +
    "personnel_budget {cash_budget_krw, cash_spent_before_month_krw, in_kind_budget_krw, in_kind_spent_before_month_krw, " +
    "planned_cash_total_krw}, researchers [{researcher_ref, role (pi | participant | student | support), employment " +
    "(existing | new_hire), monthly_base_pay_krw, assignments [{project_ref, rate_percent (integer or decimal string, at " +
    "most 2 places), role_in_project (pi | participant), national_rnd (bool), starts_on, ends_on}], planned_cash_krw, " +
    "planned_in_kind_krw, paid_cash_krw, paid_in_kind_krw}] and evidence_facts {participation_registration_record, " +
    "payroll_ledger, payment_transfer_record, in_kind_basis_document, other_project_participation_list, " +
    "plan_change_approval}. Returns per-researcher participation-rate total against the monthly cap, concurrent-project " +
    "counts (all and as PI), rate-based amount versus paid, cash and in-kind budget remaining, for-profit prior-approval " +
    "questions, a Korean worksheet, a checklist and information requests. Read payroll_outcome and result_state first: " +
    "stopped_legal_figure_missing, needs_information or zero researchers are not 'no issue'. Privacy: payroll data goes in " +
    "only as opaque researcher IDs and numbers. Identifier-shaped values (resident, account or phone numbers) and name " +
    "fields are rejected by the domain without echoing them (domain_error_code OPAQUE_INPUT_BOUNDARY_VIOLATION with " +
    "domain_error_locations naming the field; a format error is rnd_researcher_payroll_invalid). researcher_ref is a " +
    "strict ID: use institution codes such as R-001, R001 or EMP-0001 and match them to people inside the institution, " +
    "not in this conversation. A word prefix and a number (researcher-001) passes; a value that reads as a romanised name, " +
    "also with digits (HONG-GILDONG, kim_cheolsu, R-001-HONG, GILDONG7, hongkd01, emp-kim-01), is rejected as " +
    "NAME_SHAPED_ID. The check is by shape only, so a surname plus a number (KIM01) or initials (hkd01) still pass. " +
    "final_decision is not_issued.",
    { request });

  reg("get_workflow_guide",
    "Daily national R&D desk guide: what to collect, in which order and which rnd_ tool to run next. Optional nullable " +
    "workflow_id (rnd.practice.expense_precheck, rnd.practice.researcher_payroll, rnd.practice.equipment_purchase, " +
    "rnd.practice.settlement_preparation) and as_of_date (YYYY-MM-DD). The answer is a Core practitioner-answer.v1 object, " +
    "not the {workflows: [...]} list of pfv_get_workflow_guide and funds_get_workflow_guide: without workflow_id, " +
    "answer_status is needs_need_selection and candidate_needs lists the four flows; with one, read evidence_checklist, " +
    "procedure_steps and next_actions. next_actions[].tool.name is the domain name (precheck_rnd_expense): call it here as " +
    "rnd_precheck_rnd_expense. Its request skeleton only fills schema_version, workflow_id and as_of_date; fill the facts " +
    "first, or the expense, payroll and settlement tools return their *_invalid error. The guide checks nothing: " +
    "answer_status is needs_facts or needs_need_selection and result_state reads open_items (may_read_as_ok=false), never " +
    "ok. Invalid input returns rnd_workflow_guide_invalid.",
    // maxLength mirrors the domain schema (discovery requires it); IDs and dates are ASCII, so UTF-16 length is code points.
    { workflow_id: nullable(z.string().max(80).refine(wellFormed)), as_of_date: nullable(z.string().max(10).refine(wellFormed)) });

  client.setStatusListener((status) => {
    const verified = new Set(status.verified_tool_names);
    handles.forEach((handle, index) => {
      const contract = contracts[index];
      status.state === "ready" && (!contract.optional || verified.has(contract.publicName)) ? handle.enable() : handle.disable();
    });
  });
  return { contracts, handles };
}
