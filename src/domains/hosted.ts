/**
 * What changes when this server is offered to other people over the network (src/http) instead of being started on
 * the user's own computer. The local stdio server does not use anything here.
 *
 * Rule content is served one question at a time. Tools that hand over a whole rule set, show the maintainers' own
 * to-do lists, or keep a caller's records on the server's disk are not offered.
 */

import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { TURN_ON_DRAFT_TOOLS } from "./toolset.js";

/** Public names of the tools a hosted server never offers, whatever the account. */
export const HOSTED_WITHHELD: ReadonlySet<string> = new Set([
  // Whole rule sets in one call.
  "tax_export_rule_cards", "tax_list_rule_cards", "tax_list_practice_cards", "disclosure_list_disclosure_figures",
  // Maintainers' open reviews.
  "subsidy_list_review_queue", "subsidy_list_review_tasks", "rnd_list_review_queue", "rnd_list_review_tasks",
  // Saved on the machine the domain runs on and read back by number, with no notion of whose request it was.
  "tax_prepare_invoice", "tax_get_invoice_status", "tax_get_invoice_handoff",
]);

/** Searches that list everything when the query is left out, and the most results one call gives. A rule is long. */
const SEARCHES: ReadonlyMap<string, number> = new Map([
  ["subsidy_search_rules", 3], ["rnd_search_rules", 3], ["tax_search_rules", 3], ["labor_search_rules", 3],
  ["subsidy_search_sources", 10], ["rnd_search_sources", 10],
  ["subsidy_search_agency_rules", 10], ["rnd_search_agency_rules", 10],
  ["pfv_search_sources", 10], ["funds_search_sources", 10],
  ["funds_search_fund_rules", 3], ["disclosure_search_disclosure_rules", 3],
  ["deal_find_deal_rules", 3], ["nonprofit_find_audit_duty_rule", 3],
  ["finance_find_finance_rules", 3], ["trade_find_trade_rules", 3],
  ["funds_search_fund_standards", 10], ["accounting_search_accounting_standards", 10],
  ["accounting_search_external_audit_rules", 10], ["accounting_find_audit_compliance_rules", 3], ["disclosure_search_disclosure_standards", 10],
]);
const MIN_QUERY = 2;

const QUERY_NEEDED = `찾을 낱말(query)을 ${MIN_QUERY}글자 이상 넣어 주세요. 이 서버에서는 전체 목록을 한 번에 볼 수 없습니다.`;

/** Read from the tax office's own web page, which states no terms for passing its text on to others. */
const NTS_SITE_SOURCES: ReadonlySet<string> = new Set(["nts_interpretation", "moef_interpretation"]);
const NTS_SITE_ONLY = "국세청과 재정경제부 해석의 본문은 이 서버에서 보여 드리지 않습니다. 검색 결과의 링크를 열어 확인해 주세요. 해석이 없다는 뜻이 아닙니다.";

const MAX_DEPTH = 64;
const UNREADABLE = "깨진 글자가 있거나 묶음이 너무 여러 겹이라 읽을 수 없습니다. 입력을 고쳐 다시 불러 주세요. 조회한 결과가 없다는 뜻이 아닙니다.";

/** A domain program cannot parse these and never answers, so the caller would hold a place until the time limit. */
function unreadable(value: unknown, depth = 0): boolean {
  if (typeof value === "string") return /\p{Surrogate}/u.test(value);
  if (typeof value !== "object" || value === null) return false;
  return depth >= MAX_DEPTH || Object.entries(value).some(([key, item]) => unreadable(key) || unreadable(item, depth + 1));
}

const refuse = (text: string): { refused: CallToolResult } => ({ refused: { isError: true, content: [{ type: "text", text }] } });

/** The arguments to forward, or the answer to give instead. */
export function hostedArguments(publicName: string, args: Record<string, unknown>): { args: Record<string, unknown> } | { refused: CallToolResult } {
  if (unreadable(args)) return refuse(UNREADABLE);
  if (publicName === "tax_get_interpretation" && NTS_SITE_SOURCES.has(String(args.source))) return refuse(NTS_SITE_ONLY);
  const most = SEARCHES.get(publicName);
  if (most === undefined) return { args };
  const query = typeof args.query === "string" ? args.query.replace(/[^\p{L}\p{N}]/gu, "") : "";
  // One rule named by its number is not a listing.
  const named = typeof args.card_id === "string" && args.card_id.trim() !== "";
  if (!named && Array.from(query).length < MIN_QUERY) return refuse(QUERY_NEEDED);
  const limit = typeof args.limit === "number" ? Math.min(args.limit, most) : most;
  return { args: { ...args, limit } };
}

export const HOSTED_NO_DRAFTS = "작업표와 계산 초안 도구는 이 계정에서 쓸 수 없습니다.";

/** A hosted user cannot set the server's variables, so the text says the tool is not available instead. */
export function hostedDescription(description: string): string {
  return description.replace(new RegExp(`${TURN_ON_DRAFT_TOOLS}로 켜야 (?:부를 수 있습니다|보입니다)`, "g"), "이 계정에서 쓸 수 없습니다");
}
