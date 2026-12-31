/** Read-only national R&D (agentlink-domain-rnd) tools exposed with the rnd_ prefix. */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { RegisteredTool } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { toJsonSchemaCompat } from "@modelcontextprotocol/sdk/server/zod-json-schema-compat.js";
import { isBridgeError, type RndDomainClientLike } from "./bridge.js";
import { AGENCY_RULE_TOOLS, registerAgencyRuleTools } from "../agency-rules.js";
import type { ToolContract } from "../discovery.js";
import { DETAIL_INPUT, optionalInputSchemas } from "../detail-option.js";
import { ARGUMENTS_LIMIT, BROKEN_TEXT, callerKeyedRecord, closedObject, NESTED_LIMIT, textLength } from "../input-errors.js";
import { inputMeta } from "../input-examples.js";
import { allText, guideTextOf, rewordedForGuide, TURN_ON_DRAFT_TOOLS, type ToolDescription, type ToolKind } from "../toolset.js";

// Descriptions follow one frame: when to use it, an example question, the inputs it needs, what it does not do.
// Longer rules (ID shapes, result states, error locations) live in docs/RND_DOMAIN_BRIDGE.md.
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

export interface RegisteredRndTools {
  contracts: ToolContract[];
  handles: RegisteredTool[];
}

export const RND_DOMAIN_TOOLS = [
  "status", "search_sources", "get_source", "list_programs", "list_review_queue", "get_rule", "search_rules",
  "get_source_evidence", "list_review_tasks", "review_settlement_finances", "precheck_equipment_purchase",
  "precheck_rnd_expense", "review_researcher_payroll", "get_workflow_guide",
  ...AGENCY_RULE_TOOLS,
] as const;
const CALCULATORS: ReadonlySet<string> = new Set([
  "review_settlement_finances", "precheck_equipment_purchase", "precheck_rnd_expense", "review_researcher_payroll",
]);
/**
 * Optional relays (the guide from domain-rnd f4e3542, the ministry-rule tools from 6277ea8): shown only when the child
 * lists them with a compatible schema and the same read-only annotations. An older child keeps the other 13 tools.
 */
const OPTIONAL: ReadonlySet<string> = new Set(["get_workflow_guide", ...AGENCY_RULE_TOOLS]);

const FACT = " 확인한 사실은 값만 적거나 {status: verified | unverified | conflict, value}로 적습니다.";
const NUMBERS = " 사람과 거래처는 이름 대신 R-001, V-0007 같은 내부 번호로 적습니다.";

export function registerRndDomainTools(server: McpServer, client: RndDomainClientLike): RegisteredRndTools {
  const contracts: ToolContract[] = [];
  const handles: RegisteredTool[] = [];
  const reg = (name: (typeof RND_DOMAIN_TOOLS)[number], kind: ToolKind, description: ToolDescription, shape: z.ZodRawShape) => {
    const publicName = `rnd_${name}`;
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
      expectedAnnotations: CALCULATORS.has(name) || OPTIONAL.has(name) ? ANNOTATIONS : undefined,
      ...(OPTIONAL.has(name) ? { optional: true } : {}),
    });
  };
  reg("status", "guide",
    "국가 연구개발비 도구가 연결됐는지, 어떤 도구가 있는지 볼 때 씁니다. 예: '연구비 일은 어떤 도구부터 쓰면 되나요?' 입력은 없습니다. 판 번호와 도구 목록만 나오고 연구비를 점검하지는 않습니다. 업무 순서는 rnd_get_workflow_guide에서 봅니다.", {});
  reg("search_sources", "guide",
    "묶어 둔 국가 연구개발 공고와 정산 매뉴얼을 제목으로 찾을 때 씁니다. 예: '연구비 정산 매뉴얼이 있나요?' 꼭 필요한 입력은 없고, 찾을 낱말(query)을 넣으면 좁혀집니다. 법령에서 온 규칙은 rnd_search_rules로 찾습니다. 0건은 묶어 둔 자료에서 못 찾았다는 뜻이며 없다는 뜻이 아닙니다.", {
    query: text(500).optional().describe("찾을 낱말"),
    filters: nullable(callerKeyedRecord(z.record(recordKey, text(200)))).describe("선택. 분류로 좁히는 조건"), limit: limit(100),
  });
  reg("get_source", "guide",
    "국가 연구개발 공고나 매뉴얼 하나의 제목, 발행 기관, 출처 주소를 볼 때 씁니다. 예: '방금 찾은 매뉴얼은 어느 기관이 낸 것인가요?' 꼭 필요한 입력: source_id(rnd_search_sources 결과에 나온 번호). 문서의 본문은 나오지 않으니 출처 주소에서 읽으세요.", {
    source_id: text(200, 1).describe("rnd_search_sources 결과의 자료 번호(id)"),
  });
  reg("list_programs", "guide",
    "이 서버의 국가 연구개발 자료가 어떤 사업별로 묶여 있는지 볼 때 씁니다. 예: '어느 연구개발사업 자료가 들어 있나요?' 꼭 필요한 입력은 없습니다. 예전 번호로 묶은 것이라 아직 확인되지 않았습니다. 지금 신청할 수 있는 과제를 찾는 도구가 아닙니다. 0건은 그런 사업이 없다는 뜻이 아닙니다.", { limit: limit(500) });
  reg("list_review_queue", "guide",
    "국가 연구개발 자료 가운데 어떤 문서인지, 누가 관리하는지 아직 확인하지 못한 것을 볼 때 씁니다. 예: '출처가 확인되지 않은 연구개발 자료가 있나요?' 꼭 필요한 입력은 없습니다. 법률 검토가 남은 일은 rnd_list_review_tasks로 봅니다. 0건은 모든 자료가 확인됐다는 뜻이 아닙니다.", { limit: limit(500), offset });
  reg("get_rule", "guide",
    "국가 연구개발비 규칙 하나의 내용과 근거 조문을 자세히 볼 때 씁니다. 예: '방금 찾은 연구비 규칙의 근거가 무엇인가요?' 꼭 필요한 입력: card_id(rnd_search_rules 결과에 나온 번호). 모든 규칙은 사람 확인 전이라 그대로 판단에 쓰면 안 됩니다.", {
    card_id: text(200, 1).describe("rnd_search_rules 결과의 규칙 번호"),
  });
  reg("search_rules", "guide",
    "국가 연구개발비를 쓰고 정산하는 규칙을 낱말로 찾아 제목과 근거 조문 목록을 받을 때 씁니다. 예: '학생인건비를 정한 규칙이 있나요?' 꼭 필요한 입력은 없고, query를 빼면 전체 목록이 나옵니다. 0건은 묶어 둔 자료에서 못 찾았다는 뜻이며 규칙이 없다는 뜻이 아닙니다. 모든 규칙은 사람 확인 전이라 그대로 판단에 쓰면 안 됩니다.", {
    query: text(500).optional().describe("찾을 낱말. 문장보다 짧은 낱말이 잘 찾습니다."), limit: limit(100),
  });
  reg("get_source_evidence", "guide",
    "국가 연구개발 공고나 매뉴얼 하나에서 뽑아 둔 문장이 있는지 볼 때 씁니다. 예: '그 매뉴얼에 적힌 문장을 보여 주세요.' 꼭 필요한 입력: source_id(rnd_search_sources 결과에 나온 번호). 문장을 뽑아 두지 않은 자료가 많아 0건이 자주 나오며, 0건은 그런 내용이 없다는 뜻이 아닙니다. 규칙의 근거 문장은 rnd_get_rule에서 봅니다.", {
    source_id: text(200, 1).describe("rnd_search_sources 결과의 자료 번호(id)"), limit: limit(200),
  });
  reg("list_review_tasks", "guide",
    "국가 연구개발 자료에 법률 검토, 이용 권리, 적용 범위 확인이 남아 있는 일을 볼 때 씁니다. 예: '연구비 규칙 가운데 검토가 덜 끝난 것은 무엇인가요?' 꼭 필요한 입력은 없습니다. 문서의 정체나 관리 기관 확인은 rnd_list_review_queue로 봅니다. 0건은 검토가 끝났다는 뜻이 아닙니다.", {
    status: nullable(text(80)).describe("선택. 검토 상태로 좁히기"), kind: nullable(text(80)).describe("선택. 검토 종류로 좁히기"), limit: limit(500), offset,
  });
  reg("review_settlement_finances", "draft",
    "국가 연구개발 과제의 집행 현황을 살피거나 연차 정산할 때, 비목별로 쓴 돈과 빠진 증빙, 반납 후보를 정리할 때 씁니다. 예: '올해 연구비 정산에서 남은 돈은 얼마인가요?' 꼭 필요한 입력: request에 협약 조건, 비목별 예산, 지출. 반납액을 확정하지 않습니다. 지출 0건은 정상이 아닙니다. 이름이나 주민등록번호는 넣지 마세요.",
    { request: requestFor("rnd_review_settlement_finances",
      "정산 내용(rnd-settlement-review-input.v1). workflow_id는 rnd.recipient.execution(집행 점검), rnd.recipient.settlement(정산)," +
      " rnd.agency.settlement_review(전문기관 검토) 중 하나. category_code는 PERSONNEL(인건비), STUDENT_PERSONNEL(학생인건비), EQUIPMENT(연구시설·장비비)," +
      " RESEARCH_MATERIAL(연구재료비), COMMISSIONED_RND(위탁연구개발비), INTERNATIONAL_JOINT_RND(국제공동연구개발비), RND_BURDEN(연구개발부담비)," +
      " RESEARCH_ACTIVITY(연구활동비), RESEARCH_ALLOWANCE(연구수당), SECURITY_ALLOWANCE(보안수당), RESEARCH_INNOVATION(연구혁신비), INDIRECT(간접비) 중 하나." +
      " 여러 해 과제는 한 해씩 나눠 넣고, 금액은 원 단위 정수입니다. 더 넣을 수 있는 칸: evidence_kinds, settlement_inputs, include_report_draft." +
      " 문서 번호는 영문으로 시작하고 이어진 숫자를 8자리까지만 씁니다(예: EXP-2026-0001)." + NUMBERS) });
  reg("precheck_equipment_purchase", "draft",
    "국가 연구개발비로 장비를 사기 전에 미리 승인을 받아야 하는지, 검수를 언제까지 끝내야 하는지 후보를 볼 때 씁니다. 예: '계획에 없던 서버를 연구비로 사려면 어떤 절차가 있나요?' 꼭 필요한 입력: request에 기준일. 계획서에 있던 장비인지도 넣으면 더 봅니다. 멈춤은 정상이 아니며, 사도 되는지는 판단하지 않습니다. 이름이나 주민등록번호는 넣지 마세요.",
    { request: requestFor("rnd_precheck_equipment_purchase",
      "장비 점검 내용(rnd-equipment-precheck-input.v1). prior_approval_facts는 사전 승인 사실, completion_facts는 검수 완료 사실입니다." +
      " 아직 일어나지 않은 납품 예정일이나 계약일은 완료 사실로 넣지 않습니다. 비워 두면 물어볼 항목이 나옵니다." + FACT + NUMBERS) });
  reg("precheck_rnd_expense", "draft",
    "국가 연구개발비로 재료를 사거나 회의비 등을 쓰기 전후에, 기간·남은 예산·결제 방법·검수 서류를 점검할 때 씁니다. 장비 구매와 인건비는 다른 도구를 씁니다. 예: '연구재료 80만 원을 연구비카드로 샀는데 빠진 서류가 있나요?' 꼭 필요한 입력: request에 기준일과 건 정보(비목, 금액, 사용일). 협약 기간, 결제 방법, 증빙도 넣으면 더 봅니다. 멈춤이나 정보 부족은 정상이 아닙니다. 비용 인정 여부는 판단하지 않습니다. 이름이나 주민등록번호는 넣지 마세요.",
    { request: requestFor("rnd_precheck_rnd_expense",
      "지출 점검 내용(rnd-expense-precheck-input.v1). category_id는 research_material(연구재료비), research_activity(연구활동비), commissioned_rnd(위탁)," +
      " international_joint_rnd(국제공동), rnd_burden(부담비), research_allowance(연구수당), security_allowance(보안수당), research_innovation(연구혁신비)," +
      " indirect(간접비) 중 하나. 더 넣을 수 있는 칸:" +
      " agreement_facts {period_start, period_end, category_budget_krw, category_spent_krw, institution_act_art2_item3_letter," +
      " simplified_inspection_rule_adopted, simplified_inspection_used_this_project_year_krw};" +
      " payment_facts {payment_method (research_card | corporate_card_before_research_card | bank_transfer | cash), cash_reason_code," +
      " post_period_cost_kind, activity_kind (meeting | travel | service | other), material_purchase};" +
      " evidence_facts {purchase_request_or_quote, tax_invoice_or_card_slip, transaction_statement, inspection_record," +
      " meeting_minutes_with_attendee_refs, travel_order_and_report, contract_or_agreement, post_period_basis_document}." + FACT + NUMBERS) });
  reg("review_researcher_payroll", "draft",
    "연구원 인건비를 줄 때 여러 과제의 참여율 합계, 동시에 맡은 과제 수, 참여율로 계산한 금액과 준 금액의 차이, 남은 인건비 예산을 볼 때 씁니다. 예: '한 연구원의 참여율이 100%를 넘지 않나요?' 꼭 필요한 입력: request에 기준일, 급여 월, 과제 번호, 연구원별 월급, 참여율, 과제에서 맡은 역할, 시작일, 종료일, 계획 금액. 멈춤이나 연구원 0명은 정상이 아닙니다. 이름이나 주민등록번호는 넣지 마세요.",
    { request: requestFor("rnd_review_researcher_payroll",
      "인건비 점검 내용(rnd-researcher-payroll-input.v1). researchers의 role은 pi(책임자), participant(참여연구원), student(학생), support(지원인력)." +
      " 연구원마다 과제별 role_in_project (pi | participant), starts_on, ends_on과 계획 금액 planned_cash_krw, planned_in_kind_krw를 넣어야 계획과 지급액을 끝까지 비교합니다." +
      " 더 넣을 수 있는 칸: institution_kind (for_profit | university | government_funded_institute | other);" +
      " personnel_budget {cash_budget_krw, cash_spent_before_month_krw, in_kind_budget_krw, in_kind_spent_before_month_krw, planned_cash_total_krw};" +
      " researchers의 employment (existing | new_hire), paid_in_kind_krw;" +
      " researchers.assignments의 national_rnd;" +
      " evidence_facts {participation_registration_record, payroll_ledger, payment_transfer_record, in_kind_basis_document," +
      " other_project_participation_list, plan_change_approval}." + NUMBERS) });
  reg("get_workflow_guide", "guide",
    rewordedForGuide("연구비 지출, 연구원 인건비, 장비 구매, 정산을 할 때 어떤 자료를 어떤 순서로 모으는지 볼 때 씁니다. 예: '연구비 정산은 무엇부터 하면 되나요?' 꼭 필요한 입력은 없습니다. workflow_id를 빼면 업무 네 가지가 나오고, 넣으면 순서와 다음에 쓸 도구가 나옵니다. 안내만 하고 점검은 하지 않습니다.",
      "안내만 하고 점검은 하지 않습니다.",
      `안내만 하고 점검은 하지 않습니다. 결과에 나온 점검 도구는 ${TURN_ON_DRAFT_TOOLS}로 켜야 부를 수 있습니다.`),
    // maxLength mirrors the domain schema (discovery requires it); IDs and dates are ASCII, so UTF-16 length is code points.
    {
      workflow_id: nullable(z.string().max(80).refine(wellFormed, BROKEN_TEXT)).describe("업무 종류: rnd.practice.expense_precheck(지출), rnd.practice.researcher_payroll(인건비), rnd.practice.equipment_purchase(장비), rnd.practice.settlement_preparation(정산). 결과에 나온 도구 이름은 앞에 rnd_를 붙이고, 사실을 채운 뒤 부릅니다."),
      as_of_date: nullable(z.string().max(10).refine(wellFormed, BROKEN_TEXT)).describe("기준일(YYYY-MM-DD)"),
    });

  registerAgencyRuleTools(reg, {
    prefix: "rnd_", subject: "국가연구개발", topics: "협약 변경, 정산, 간접비, 이월, 제재",
    examples: ["산업부 과제는 협약을 어떻게 바꾸나요?", "부처마다 연구비 정산 기한이 어떻게 다른가요?", "방금 찾은 운영규정 조문을 다 보여 주세요."],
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
