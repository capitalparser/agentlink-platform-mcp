/** Read-only subsidy (agentlink-domain-subsidy) tools exposed with the subsidy_ prefix. */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { RegisteredTool } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { toJsonSchemaCompat } from "@modelcontextprotocol/sdk/server/zod-json-schema-compat.js";
import { isBridgeError, type SubsidyDomainClientLike } from "./bridge.js";
import { AGENCY_RULE_TOOLS, registerAgencyRuleTools } from "../agency-rules.js";
import type { ToolContract } from "../discovery.js";
import { DETAIL_INPUT, optionalInputSchemas } from "../detail-option.js";
import { ARGUMENTS_LIMIT, BROKEN_TEXT, callerKeyedRecord, closedObject, DATE_SHAPE, NESTED_LIMIT, textLength } from "../input-errors.js";
import { inputMeta } from "../input-examples.js";
import { allText, guideTextOf, rewordedForGuide, TURN_ON_DRAFT_TOOLS, type ToolDescription, type ToolKind } from "../toolset.js";

// Descriptions follow one frame: when to use it, an example question, the inputs it needs, what it does not do.
// Longer rules (ID shapes, result states, error locations) live in docs/SUBSIDY_DOMAIN_BRIDGE.md.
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
  if (!validPayload({ value }, 1)) ctx.addIssue({ code: "custom", message: NESTED_LIMIT });
});
const recordKey = z.string().refine(wellFormed, BROKEN_TEXT);
// Python len(str) counts Unicode code points, unlike JavaScript string.length.
const text = (max: number, min = 0) => z.string().refine(
  (v) => wellFormed(v) && Array.from(v).length >= min && Array.from(v).length <= max,
  { message: textLength(min, max) },
);
const nullable = <T extends z.ZodType>(schema: T) => schema.nullable().optional();
const limit = (max: number) => z.number().int().min(1).max(max).optional();
const offset = z.number().int().min(0).optional();
// The metadata sits on the inner record: zod drops `examples` from a preprocess wrapper's own metadata.
const requestFor = (tool: string, description: string) =>
  callerKeyedRecord(z.record(recordKey, unknownPayload).meta(inputMeta(tool, "request", description)));
// Exactly the domain's pattern (discovery requires equal patterns). JavaScript $ without the m flag does not match
// before a trailing newline, so "2026-01-01\n" is refused here although Python's re.match would accept it.
const isoDate = z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/, DATE_SHAPE);
const evidenceState = z.enum(["provided", "missing", "unknown", "not_applicable"]);
// The domain publishes minLength: 1 for these strings, so the bridge schema states it too (discovery checks it).
const nonEmpty = (max: number) => z.string().min(1).refine((v) => wellFormed(v) && Array.from(v).length <= max,
  { message: textLength(1, max) });
const workflowId = nonEmpty(80);
const readinessEvidence = z.array(closedObject({ item_id: nonEmpty(200), state: evidenceState })).max(30);
const reportEvidence = z.array(closedObject({
  item_id: nonEmpty(200), state: evidenceState, observed_on: isoDate.optional(), due_on: isoDate.optional(),
})).max(30);

export interface RegisteredSubsidyTools {
  contracts: ToolContract[];
  handles: RegisteredTool[];
}

/**
 * agentlink-domain-subsidy stdio tools: the 16 of a7d5627 (0.2.0, Core 0.11.6), all required, then the optional
 * ministry-rule tools (efea471 and later). A server without the optional `detail` input still connects.
 */
export const SUBSIDY_DOMAIN_TOOLS = [
  "status", "search_sources", "get_source", "list_programs", "list_review_queue", "get_rule", "search_rules",
  "get_source_evidence", "list_review_tasks", "query_edition_history", "get_workflow_guide", "check_workflow_readiness",
  "build_verification_report", "precheck_subsidy_expense", "reconcile_workflow_finances", "review_settlement_finances",
  ...AGENCY_RULE_TOOLS,
] as const;
/** Shown only when the child lists them with a compatible schema and the same read-only annotations. */
const OPTIONAL: ReadonlySet<string> = new Set(AGENCY_RULE_TOOLS);
// Core catalog tools carry no annotations in the domain's tools/list; the domain's own tools must be exactly read-only.
const CATALOG_TOOLS: ReadonlySet<string> = new Set([
  "status", "search_sources", "get_source", "list_programs", "list_review_queue", "get_rule", "search_rules",
  "get_source_evidence", "list_review_tasks",
]);

const WORKFLOW_IDS =
  "업무 종류: recipient.application(신청 준비), recipient.execution(집행 중), recipient.settlement(정산)," +
  " grantor.application_review(교부기관 신청 검토), grantor.settlement_review(교부기관 정산 검토)," +
  " rnd.application_preparation(국가연구개발 신청 준비)";
const STATES = "provided(있음), missing(없음), unknown(모름), not_applicable(해당 없음)";
const SNAPSHOT =
  "workflow_id는 recipient.execution(집행 중), recipient.settlement(정산), grantor.settlement_review(교부기관 정산 검토) 중 하나. " +
  "current에는 scope(과제와 기간), as_of, population_state, budgets, expenses, supporting_amounts를 넣습니다." +
  " population_state는 complete_reported(전부), partial(일부), unknown(모름) 중 하나. 목록마다 200줄, 기간은 366일까지, 금액은 원 단위 정수입니다.";
const NUMBERS = " 거래처와 문서는 이름 대신 V-017, CP-0001 같은 내부 번호로 적습니다.";

export function registerSubsidyDomainTools(server: McpServer, client: SubsidyDomainClientLike): RegisteredSubsidyTools {
  const contracts: ToolContract[] = [];
  const handles: RegisteredTool[] = [];
  const reg = (name: (typeof SUBSIDY_DOMAIN_TOOLS)[number], kind: ToolKind, description: ToolDescription, shape: z.ZodRawShape) => {
    const publicName = `subsidy_${name}`;
    const handle = server.registerTool(publicName, {
      description: allText(description), inputSchema: closedObject({ ...shape, ...DETAIL_INPUT }), annotations: ANNOTATIONS,
    }, async (args) => {
      if (!validPayload(args)) return {
        isError: true, content: [{ type: "text" as const, text: ARGUMENTS_LIMIT }],
      };
      const result = await client.callToolResult(name, args);
      return { ...result, ...(isBridgeError(result.structuredContent) ? { isError: true } : {}) };
    });
    handle.disable();
    handles.push(handle);
    contracts.push({
      publicName, domainName: name, kind, ...guideTextOf(description), inputSchema: toJsonSchemaCompat(z.object(shape), { pipeStrategy: "input" }),
      ...optionalInputSchemas(shape, DETAIL_INPUT),
      expectedAnnotations: CATALOG_TOOLS.has(name) ? undefined : ANNOTATIONS,
      ...(OPTIONAL.has(name) ? { optional: true } : {}),
    });
  };

  reg("status", "guide",
    rewordedForGuide("보조금 도구가 연결됐는지, 어떤 도구가 있는지 볼 때 씁니다. 예: '보조금 일은 어떤 도구부터 쓰면 되나요?' 입력은 없습니다. 돈을 쓰기 전에는 subsidy_precheck_subsidy_expense, 매월에는 subsidy_reconcile_workflow_finances, 사업이 끝나면 subsidy_review_settlement_finances를 씁니다.",
      "돈을 쓰기 전에는 subsidy_precheck_subsidy_expense, 매월에는 subsidy_reconcile_workflow_finances, 사업이 끝나면 subsidy_review_settlement_finances를 씁니다.",
      `규칙은 subsidy_search_rules, 준비할 자료는 subsidy_get_workflow_guide에서 봅니다. 지출 점검, 매월 대조, 정산 같은 초안 도구는 ${TURN_ON_DRAFT_TOOLS}로 켜야 보입니다.`), {});
  reg("search_sources", "guide",
    "묶어 둔 보조금 지침, 공고, 정산 매뉴얼을 제목으로 찾을 때 씁니다. 예: '보조금 집행 지침 문서를 찾아 주세요.' 꼭 필요한 입력은 없고, 찾을 낱말(query)을 넣으면 좁혀집니다. 규칙은 subsidy_search_rules, 조문 문장은 subsidy_get_source_evidence, 개정 이력은 subsidy_query_edition_history로 봅니다. 0건은 묶어 둔 자료에서 못 찾았다는 뜻이며 없다는 뜻이 아닙니다.", {
    query: text(500).optional().describe("찾을 낱말"),
    filters: nullable(callerKeyedRecord(z.record(recordKey, text(200)))).describe("선택. 분류로 좁히는 조건"), limit: limit(100),
  });
  reg("get_source", "guide",
    "보조금 지침이나 공고 하나의 제목, 발행 기관, 출처 주소를 볼 때 씁니다. 예: '방금 찾은 지침은 어디서 나온 문서인가요?' 꼭 필요한 입력: source_id(subsidy_search_sources 결과에 나온 번호). 조문 문장은 나오지 않으므로 subsidy_get_source_evidence로 읽습니다.", {
    source_id: text(200, 1).describe("subsidy_search_sources 결과의 자료 번호(id)"),
  });
  reg("list_programs", "guide",
    "이 서버의 보조금 자료가 어떤 사업별로 묶여 있는지 볼 때 씁니다. 예: '어느 보조사업 자료가 들어 있나요?' 꼭 필요한 입력은 없습니다. 예전 번호로 묶은 것이라 아직 확인되지 않았습니다. 지금 신청할 수 있는 지원사업을 찾는 도구가 아닙니다. 0건은 그런 사업이 없다는 뜻이 아닙니다.", { limit: limit(500) });
  reg("list_review_queue", "guide",
    "보조금 자료 가운데 어떤 문서인지, 누가 관리하는지 아직 확인하지 못한 것을 볼 때 씁니다. 예: '출처가 확인되지 않은 보조금 자료가 있나요?' 꼭 필요한 입력은 없습니다. 법률 검토가 남은 일은 subsidy_list_review_tasks로 봅니다. 0건은 모든 자료가 확인됐다는 뜻이 아닙니다.", { limit: limit(500), offset });
  reg("get_rule", "guide",
    "보조금 규칙 하나의 내용과 근거 조문을 자세히 볼 때 씁니다. 예: '방금 찾은 규칙의 근거가 무엇인가요?' 꼭 필요한 입력: card_id(subsidy_search_rules 결과에 나온 번호). 모든 규칙은 사람 확인 전이라 그대로 판단에 쓰면 안 됩니다.", {
    card_id: text(200, 1).describe("subsidy_search_rules 결과의 규칙 번호"),
  });
  reg("search_rules", "guide",
    "보조금 집행·정산 규칙을 낱말로 찾아 제목과 근거 조문 목록을 받을 때 씁니다. 예: '정산할 때 감사보고서를 내야 하는 금액 기준이 있나요?' 꼭 필요한 입력은 없고, query를 빼면 전체 목록이 나옵니다. 0건은 묶어 둔 자료에서 못 찾았다는 뜻이며 규칙이 없다는 뜻이 아닙니다. 모든 규칙은 사람 확인 전이라 그대로 판단에 쓰면 안 됩니다.", {
    query: text(500).optional().describe("찾을 낱말. 문장보다 짧은 낱말이 잘 찾습니다."), limit: limit(100),
  });
  reg("get_source_evidence", "guide",
    "보조금 지침 하나에서 뽑아 둔 조문 문장을 그대로 읽을 때 씁니다. 예: '그 지침에 적힌 문장을 보여 주세요.' 꼭 필요한 입력: source_id(subsidy_search_sources 결과에 나온 번호). 보관해 둔 판이라 지금 내용과 다를 수 있습니다. 문장을 뽑아 두지 않은 자료가 많아 0건이 자주 나오며, 0건은 그런 조문이 없다는 뜻이 아닙니다.", {
    source_id: text(200, 1).describe("subsidy_search_sources 결과의 자료 번호(id)"), limit: limit(200),
  });
  reg("list_review_tasks", "guide",
    "보조금 자료에 법률 검토, 이용 권리, 적용 범위 확인이 남아 있는 일을 볼 때 씁니다. 예: '보조금 규칙 가운데 검토가 덜 끝난 것은 무엇인가요?' 꼭 필요한 입력은 없습니다. 문서의 정체나 관리 기관 확인은 subsidy_list_review_queue로 봅니다. 0건은 검토가 끝났다는 뜻이 아닙니다.", {
    status: nullable(text(80)).describe("선택. 검토 상태로 좁히기"), kind: nullable(text(80)).describe("선택. 검토 종류로 좁히기"), limit: limit(500), offset,
  });
  reg("query_edition_history", "guide",
    "보조금 법령과 지침의 개정 이력, 곧 언제 어떤 판으로 바뀌었는지를 볼 때 씁니다. 문서를 먼저 찾지 않고 바로 부르면 됩니다. 예: '보조금법은 몇 번 개정됐나요?' 꼭 필요한 입력은 없습니다. 짧게 보려면 response_mode를 summary로 하세요. 어느 판을 적용할지는 고르지 않습니다. 0건은 없다는 뜻이 아니고, 다음 쪽이 남으면 아직 다 본 것이 아닙니다.",
    {
      family_id: nullable(text(200)).describe("선택. 한 문서 묶음의 번호"), kind: nullable(text(80)).describe("선택. 문서 종류"),
      edition_id: nullable(text(200)).describe("선택. 판 하나를 자세히 볼 때 그 번호"),
      response_mode: z.enum(["full", "summary"]).optional().describe("full(전체, 기본값), summary(짧은 목록)"),
      limit: nullable(z.number().int().min(1).max(50)).describe("summary에서 한 쪽에 볼 건수"),
      offset: offset.describe("다음 쪽은 앞 결과의 next_offset을 넣습니다."),
      snapshot_id: nullable(text(64)).describe("다음 쪽을 볼 때 앞 결과의 snapshot_id를 그대로 넣습니다."),
    });
  reg("get_workflow_guide", "guide",
    rewordedForGuide("보조금 신청, 집행, 정산을 시작할 때 준비할 자료와 공식 안내 주소를 볼 때 씁니다. 예: '보조금을 신청하려면 어떤 서류를 준비하나요?' 꼭 필요한 입력: workflow_id(업무 종류). 가진 자료를 맞춰 보는 일은 subsidy_check_workflow_readiness로 합니다. 신청 자격, 기한, 제출해도 되는지는 판단하지 않습니다.",
      "가진 자료를 맞춰 보는 일은 subsidy_check_workflow_readiness로 합니다.",
      `가진 자료를 맞춰 보는 subsidy_check_workflow_readiness는 ${TURN_ON_DRAFT_TOOLS}로 켜야 보입니다.`),
    { workflow_id: workflowId.describe(WORKFLOW_IDS) });
  reg("check_workflow_readiness", "draft",
    "보조금 준비 목록에서 어떤 자료가 있고 어떤 자료가 빠졌는지 맞춰 볼 때 씁니다. 예: '신청 서류 중에 아직 없는 것이 무엇인가요?' 꼭 필요한 입력: workflow_id, evidence에 항목별 상태. 항목 번호는 subsidy_get_workflow_guide에서 봅니다. 파일은 읽지 않으며, 모두 있다고 나와도 제출해도 된다는 뜻은 아닙니다.",
    { workflow_id: workflowId.describe(WORKFLOW_IDS), evidence: readinessEvidence.describe(`항목 번호(item_id)와 상태(state): ${STATES}. 적지 않은 항목은 모름으로 봅니다.`) });
  reg("build_verification_report", "draft",
    "보조금 정산이나 교부기관 검토 때, 기간 안에 자료를 다 확인했는지 보고서로 남길 때 씁니다. 예: '상반기 증빙 확인 결과를 보고서로 만들어 주세요.' 꼭 필요한 입력: workflow_id, 기간 시작일과 끝일, 기준일, evidence에 항목별 상태. 금액은 계산하지 않습니다. 빠진 항목이 있으면 정상이 아닙니다.",
    {
      workflow_id: workflowId.describe(WORKFLOW_IDS), period_start: isoDate.describe("기간 시작일(YYYY-MM-DD)"),
      period_end: isoDate.describe("기간 끝일(YYYY-MM-DD)"), as_of: isoDate.describe("보고서 기준일(YYYY-MM-DD)"),
      evidence: reportEvidence.describe(`항목 번호(item_id)와 상태(state): ${STATES}. 확인한 날(observed_on)과 내부 마감일(due_on)도 적을 수 있습니다.`),
    });
  reg("precheck_subsidy_expense", "draft",
    "보조금으로 한 건을 결제하기 전에 사업 기간, 남은 예산, 금액 기준, 필요한 증빙을 점검할 때 씁니다. 예: '보조금으로 홍보물 인쇄비를 결제해도 예산이 남나요?' 꼭 필요한 입력: request에 기준일과 건 정보(비목, 금액, 쓰는 날). 연구개발비는 rnd_precheck_rnd_expense를 씁니다. 멈춤은 정상이 아니며, 비용 인정은 판단하지 않습니다. 이름이나 주민등록번호는 넣지 마세요.",
    { request: requestFor("subsidy_precheck_subsidy_expense",
      "지출 점검 내용(subsidy-expense-precheck-input.v1). category_id는 personnel(인건비), travel(여비), meeting(회의), event(행사)," +
      " outsourcing(용역), materials(재료), asset_acquisition(자산 취득), other(기타) 중 하나. 더 넣을 수 있는 칸: award_terms(교부 조건)," +
      " award_category_code, execution_facts, evidence_held, held_evidence_kinds." + NUMBERS) });
  reg("reconcile_workflow_finances", "draft",
    "보조사업을 하는 동안 매월이나 분기마다 예산, 쓴 돈, 증빙 금액이 서로 맞는지 볼 때 씁니다. 예: '상반기 지출 중에 증빙이 모자란 곳이 있나요?' 꼭 필요한 입력: request에 업무 종류와 기간별 예산, 지출, 증빙 금액. 반납할 돈은 subsidy_review_settlement_finances로 봅니다. 자료가 0건이거나 일부면 차이가 없어도 정상이 아닙니다. 이름이나 주민등록번호는 넣지 마세요.",
    { request: requestFor("subsidy_reconcile_workflow_finances",
      "대조할 내용. " + SNAPSHOT + " 지난번과 비교하려면 previous에 같은 모양으로 넣습니다." + NUMBERS) });
  reg("review_settlement_finances", "draft",
    "보조사업이 끝난 뒤 정산할 때, 비목별로 쓴 돈과 돌려줄 수 있는 금액 후보, 빠진 증빙을 정리할 때 씁니다. 예: '정산 보고서에 적을 비목별 집행률을 내 주세요.' 꼭 필요한 입력: request에 업무 종류, 교부 조건, 비목별 예산, 지출. 반납액을 확정하지 않습니다. 빈 자료는 정상이 아닙니다. 이름이나 주민등록번호는 넣지 마세요.",
    { request: requestFor("subsidy_review_settlement_finances",
      "정산 내용(subsidy-settlement-review-input.v1). award_terms는 교부 조건, budget_categories는 예산과 비목을 잇는 표입니다. " + SNAPSHOT +
      " 더 넣을 수 있는 칸: evidence_kinds, settlement_inputs(allocation_method 등), include_report_draft." + NUMBERS) });

  registerAgencyRuleTools(reg, {
    prefix: "subsidy_", subject: "보조금과 정부지원사업", topics: "이월, 정산, 자부담, 인건비, 부정수급",
    examples: ["산림청 보조금은 이월할 수 있나요?", "부처마다 보조금 정산 기한이 어떻게 다른가요?", "방금 찾은 지침 조문을 다 보여 주세요."],
  });

  client.setStatusListener((status) => {
    const verified = new Set(status.verified_tool_names);
    handles.forEach((handle, index) => {
      const contract = contracts[index];
      status.state === "ready" && (!contract.optional || verified.has(contract.publicName)) ? handle.enable() : handle.disable();
    });
  });
  return { contracts, handles };
}
