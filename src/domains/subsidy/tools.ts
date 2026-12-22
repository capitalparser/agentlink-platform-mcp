/** Read-only subsidy (agentlink-domain-subsidy) tools exposed with the subsidy_ prefix. */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { RegisteredTool } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { toJsonSchemaCompat } from "@modelcontextprotocol/sdk/server/zod-json-schema-compat.js";
import { isBridgeError, type SubsidyDomainClientLike } from "./bridge.js";
import type { ToolContract } from "../discovery.js";

const NOTICE =
  " Results are offline review aids; no eligibility, allowability, deadline, governing-edition or submission decision is made (decision_use_allowed=false)." +
  " (결과는 검토 보조 자료이며 자격·비용 인정·기한·적용 지침·제출 가능 여부를 판단하지 않습니다.)";
const ANNOTATIONS = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const MAX_CONTAINER_DEPTH = 20;
// Settlement and reconciliation requests carry up to 200 budget, expense and supporting-amount rows.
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
    if (Object.prototype.propertyIsEnumerable.call(value, "__proto__")) return false;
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
// Exactly the domain's pattern (discovery requires equal patterns). JavaScript $ without the m flag does not match
// before a trailing newline, so "2026-01-01\n" is refused here although Python's re.match would accept it.
const isoDate = z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/);
const evidenceState = z.enum(["provided", "missing", "unknown", "not_applicable"]);
// The domain publishes minLength: 1 for these strings, so the bridge schema states it too (discovery checks it).
const nonEmpty = (max: number) => z.string().min(1).refine((v) => wellFormed(v) && Array.from(v).length <= max,
  { message: `Expected 1–${max} Unicode code points.` });
const workflowId = nonEmpty(80);
// Unknown keys are refused without naming them: a caller may put a name or registration number in a key, and the
// default zod message ("Unrecognized key: ...") would echo it back. The JSON schema still says additionalProperties: false.
const closed = <T extends z.ZodRawShape>(shape: T) => z.strictObject(shape, { error: (issue) => (issue.code === "unrecognized_keys" ? "Unknown field." : undefined) });
const readinessEvidence = z.array(closed({ item_id: nonEmpty(200), state: evidenceState })).max(30);
const reportEvidence = z.array(closed({
  item_id: nonEmpty(200), state: evidenceState, observed_on: isoDate.optional(), due_on: isoDate.optional(),
})).max(30);

export interface RegisteredSubsidyTools {
  contracts: ToolContract[];
  handles: RegisteredTool[];
}

// Core 0.11.5 catalog list tools (subsidy 43cf0a8): an empty result list is not proof that nothing exists.
const EMPTY_LIST = " An empty list means nothing matched in the bundled catalog, not that no such source or rule exists.";

/** agentlink-domain-subsidy main 56284a3 (0.2.0, Core 0.11.6; same tools/list as 43cf0a8) stdio tools, all required (same tools/list schemas as b7624a3 apart from the schema titles of six list tools). */
export const SUBSIDY_DOMAIN_TOOLS = [
  "status", "search_sources", "get_source", "list_programs", "list_review_queue", "get_rule", "search_rules",
  "get_source_evidence", "list_review_tasks", "query_edition_history", "get_workflow_guide", "check_workflow_readiness",
  "build_verification_report", "precheck_subsidy_expense", "reconcile_workflow_finances", "review_settlement_finances",
] as const;
// Core catalog tools carry no annotations in the domain's tools/list; the domain's own tools must be exactly read-only.
const CATALOG_TOOLS: ReadonlySet<string> = new Set([
  "status", "search_sources", "get_source", "list_programs", "list_review_queue", "get_rule", "search_rules",
  "get_source_evidence", "list_review_tasks",
]);

const WORKFLOWS =
  "recipient.application (신청 준비), recipient.execution (집행 중), recipient.settlement (정산), " +
  "grantor.application_review (교부기관 신청 검토), grantor.settlement_review (교부기관 정산 검토), " +
  "rnd.application_preparation (국가연구개발 신청 준비; hands off to the rnd_ tools)";
const DAILY_FLOW =
  " Day-to-day subsidy work: before each payment -> subsidy_precheck_subsidy_expense; each month or quarter -> " +
  "subsidy_reconcile_workflow_finances; settlement -> subsidy_review_settlement_finances then " +
  "subsidy_build_verification_report; preparing or reviewing an application -> subsidy_get_workflow_guide then " +
  "subsidy_check_workflow_readiness.";

export function registerSubsidyDomainTools(server: McpServer, client: SubsidyDomainClientLike): RegisteredSubsidyTools {
  const contracts: ToolContract[] = [];
  const handles: RegisteredTool[] = [];
  const reg = (name: (typeof SUBSIDY_DOMAIN_TOOLS)[number], description: string, shape: z.ZodRawShape) => {
    const publicName = `subsidy_${name}`;
    const handle = server.registerTool(publicName, {
      description: description + NOTICE, inputSchema: closed(shape), annotations: ANNOTATIONS,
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
      expectedAnnotations: CATALOG_TOOLS.has(name) ? undefined : ANNOTATIONS,
    });
  };

  reg("status", "Show the subsidy catalog snapshot status and available domain tools." + DAILY_FLOW, {});
  reg("search_sources", "Search subsidy source catalog metadata; topic and funding labels are routing hints, not legal applicability." + EMPTY_LIST, {
    query: text(500).optional(), filters: nullable(rejectOwnProtoKey(z.record(recordKey, text(200)))), limit: limit(100),
  });
  reg("get_source", "Get one subsidy catalog source record or its external-owner reference.", { source_id: text(200, 1) });
  reg("list_programs", "List subsidy program groupings from explicit legacy IDs; groupings remain unverified." + EMPTY_LIST, { limit: limit(500) });
  reg("list_review_queue", "List subsidy sources awaiting identity or owner review." + EMPTY_LIST, { limit: limit(500), offset });
  reg("get_rule", "Get one subsidy rule card with its source evidence; all cards remain blocked for decision use.", { card_id: text(200, 1) });
  reg("search_rules", "Search subsidy rule cards; all cards remain blocked for decision use." + EMPTY_LIST, {
    query: text(500).optional(), limit: limit(100),
  });
  reg("get_source_evidence", "Get hash-bound official article excerpts for one subsidy source." + EMPTY_LIST, {
    source_id: text(200, 1), limit: limit(200),
  });
  reg("list_review_tasks", "List open subsidy review tasks (legal, rights, applicability)." + EMPTY_LIST, {
    status: nullable(text(80)), kind: nullable(text(80)), limit: limit(500), offset,
  });
  reg("query_edition_history",
    "Read bundled, hash-verified metadata on statute revisions and subsidy guideline editions. The full response is the " +
    "default; for a compact list pass response_mode \"summary\" with limit (1-50), then continue with the returned " +
    "snapshot_id and offset, and read one record in full with its exact edition_id. It never selects the governing or " +
    "latest edition. no_records_in_bundled_scope means nothing in the bundled scope matched, not that no such edition exists. " +
    "Summary pages carry result_state: read it first. Zero records is needs_information, never ok. A page with more " +
    "records after it is also needs_information, with an information request next_page giving the total, how many " +
    "remain and the next offset (for example 20 of 47 read, call again with offset 20 and the same snapshot_id); only " +
    "the last page can be ok. The full response carries no result_state.",
    {
      family_id: nullable(text(200)), kind: nullable(text(80)), edition_id: nullable(text(200)),
      response_mode: z.enum(["full", "summary"]).optional(), limit: nullable(z.number().int().min(1).max(50)),
      offset, snapshot_id: nullable(text(64)),
    });
  reg("get_workflow_guide",
    "Return one fixed, offline preparation checklist with the information to assemble and official navigation links. " +
    `workflow_id is one of ${WORKFLOWS}. Use it at the start of each stage, then report each item's state with ` +
    "subsidy_check_workflow_readiness." + DAILY_FLOW +
    " It does not verify current legal requirements, eligibility, deadlines or submission readiness.",
    { workflow_id: workflowId });
  reg("check_workflow_readiness",
    "Compare caller-reported checklist states (provided | missing | unknown | not_applicable, at most 30 items) with one " +
    "fixed guide. Presence is self-reported; no file, path, URL or evidence content is read. Items not reported count as " +
    "unknown, so an empty list gives status follow_up_needed. Even all_items_reported_present only restates the caller's " +
    "report: submission_ready is always false. Read result_state first: any item not reported, missing or not_applicable " +
    "makes it needs_information; only every item provided reads ok.",
    { workflow_id: workflowId, evidence: readinessEvidence });
  reg("build_verification_report",
    "Build an offline verification report for one inclusive period (period_start, period_end) and as_of date from " +
    "caller-reported item states with optional observed_on and operational due_on dates (YYYY-MM-DD, Korean business " +
    "dates; due dates are not legal deadlines). Use it at settlement or grantor review. No source refresh, storage, legal " +
    "decision or submission occurs. Read result_state first: an item not reported, missing, not_applicable, or provided " +
    "with an observed_on date outside the period makes it needs_information, never ok.",
    {
      workflow_id: workflowId, period_start: isoDate, period_end: isoDate, as_of: isoDate, evidence: reportEvidence,
    });
  reg("precheck_subsidy_expense",
    "Day-to-day subsidy work: before committing or paying one expense, build the per-expense precheck worksheet. Pass " +
    "one request object: schema_version \"subsidy-expense-precheck-input.v1\", as_of_date, and optional case {case_ref, " +
    "category_id (personnel|travel|meeting|event|outsourcing|materials|asset_acquisition|other), amount_krw, occurred_on, " +
    "counterparty_ref}, execution_facts, evidence_held, award_terms (same shape as subsidy_review_settlement_finances), " +
    "award_category_code and held_evidence_kinds. Returns period, remaining-budget and threshold candidates, cited " +
    "attention questions, an evidence plan by stage, a checklist with information requests and a Korean worksheet. Read " +
    "result_state (ok | needs_information | stopped) first: a blank input or a stopped check is never a clean result. " +
    "Counterparties and people are opaque IDs only; names, registration, phone, account or card numbers are rejected " +
    "without echoing them; the bridge error then carries domain_error_code OPAQUE_INPUT_BOUNDARY_VIOLATION and, " +
    "when every path segment is a plain field name or index, domain_error_locations (path and reason, never the value). " +
    "case.counterparty_ref is a strict ID (subsidy 43cf0a8 and later): a short letter prefix and a number (V-017, V-1, " +
    "VENDOR-001, CP-0001) passes, while a romanised name, a name plus digits, or a company name that reads as romanised " +
    "Korean syllables (HONG-GILDONG, GILDONG7, SAMSUNG-01, HANA-BANK) is rejected with reason NAME_SHAPED_ID. Company " +
    "names are not recognised as such (HYUNDAI-01 or KAKAO-01 passes), so never put company names in IDs; use CP-0001. " +
    "It does not decide allowability or " +
    "prior-approval need.",
    { request });
  reg("reconcile_workflow_finances",
    "Each month or quarter during execution: compare caller-supplied budgets, reported expenses and supporting-amount " +
    "indexes and list exception workpapers, with optional deltas against a previous same-scope snapshot. Pass one request " +
    "object with workflow_id, current {scope, as_of, population_state, budgets, expenses, supporting_amounts} and optional " +
    "previous. Opaque ASCII IDs and whole-KRW integers only; at most 200 rows per list, one period of at most 366 days. " +
    "Read result_state first (needs_information whenever report_status below is not clean), then report_status: population_empty means at least one of budgets, expenses or supporting_amounts has no " +
    "rows (the exception workpaper lists which in empty_collections), and population_incomplete means " +
    "population_state was reported as partial or unknown, so the rows may not cover the whole period; either is " +
    "a partial result, not 'no exception'. Zero exceptions only means no difference in the supplied metadata; evidence " +
    "content, approvals and allowability are not checked.",
    { request });
  reg("review_settlement_finances",
    "At settlement: compute a settlement-review workpaper. Pass one request object: schema_version " +
    "\"subsidy-settlement-review-input.v1\", workflow_id, award_terms (project period, grant and self-funding amounts, " +
    "categories with awarded amounts), budget_categories, current (same snapshot as subsidy_reconcile_workflow_finances), " +
    "and optional evidence_kinds, settlement_inputs and include_report_draft. Returns category execution rows, " +
    "evidence-kind gaps, return-amount candidates, exception workpapers and an optional Korean working draft whose first " +
    "line states the result. Read result_state first, then report_status: population_empty (budgets or expenses " +
    "in current has no rows; empty_collections names which), population_incomplete (population_state partial or " +
    "unknown), a blank settlement_inputs.allocation_method or a zero grant with proportional allocation are " +
    "needs_information, not 'no exception'. It does not verify the terms " +
    "against the grant decision or determine any payable or returnable amount.",
    { request });

  client.setStatusListener((status) => {
    for (const handle of handles) status.state === "ready" ? handle.enable() : handle.disable();
  });
  return { contracts, handles };
}
