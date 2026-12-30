/**
 * Tax domain tools (세무 도메인 도구) bridged to agentlink-domain-tax-mcp.
 * Existing practitioner tools are read-only. Optional owned-invoice tools are
 * registered separately and are enabled only when their exact child contracts pass discovery.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { RegisteredTool } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { toJsonSchemaCompat } from "@modelcontextprotocol/sdk/server/zod-json-schema-compat.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import type { TaxDomainClientLike } from "./bridge.js";
import { bridgeError, isBridgeError } from "./bridge.js";
import { DETAIL_INPUT, optionalInputSchemas } from "../detail-option.js";
import { closedObject, DATE_SHAPE } from "../input-errors.js";
import type { ToolContract } from "../discovery.js";
import { inputMeta } from "../input-examples.js";
import { allText, guideTextOf, rewordedForGuide, TURN_ON_DRAFT_TOOLS, type ToolDescription, type ToolKind } from "../toolset.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { registerInvoiceTools } from "./invoice-tools.js";

// Descriptions follow one frame: when to use it, an example question, the inputs it needs, what it does not do.
// Longer rules (person ID shapes, calculation scope, result states) live in docs/TAX_DOMAIN_BRIDGE.md:
// tests/consumer/description-budget.test.mjs fails when the tool list grows back.
const WORKFLOW_ID = "업무 번호. tax_list_workflows에서 확인합니다. 예: withholding-payment(원천징수), vat-return(부가가치세)";
const matterFor = (tool: string, description: string) =>
  z.object({}).passthrough().meta(inputMeta(tool, "matter", description));
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A date the calendar has, sent as the plain `format: date` the domain declares. */
const onCalendar = (value: string) => {
  if (!DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
};
const day = (description: string) =>
  z.string().refine(onCalendar, "달력에 있는 날짜를 2026-03-31처럼 넣으세요.").meta({ format: "date", description }).nullable().optional();
const won = (description: string) => z.number().int().min(0).max(10 ** 15).nullable().optional().describe(description);
const choice = <const T extends readonly [string, ...string[]]>(values: T, description: string) =>
  z.enum(values).nullable().optional().describe(description);
const YES_NO = ["yes", "no"] as const;

/** Inputs of the two subsidy checks (법인세법 제36조). Every one may be left out: the answer asks for the next one. */
const SUBSIDY_DEDUCTION_SHAPE = {
  business_year_start: day("보조금을 받은 사업연도의 개시일"),
  business_year_end: day("보조금을 받은 사업연도의 종료일"),
  grant_law: choice([
    "subsidy_management_act", "local_finance_act", "local_subsidy_act", "rural_electricity_act", "electricity_business_act",
    "private_investment_act", "korail_act", "rural_improvement_act", "urban_renewal_act", "industrial_accident_act",
    "environment_policy_act", "industrial_technology_act", "other",
  ], "지급 근거 법률. subsidy_management_act(보조금 관리에 관한 법률), local_finance_act(지방재정법), local_subsidy_act(지방자치단체 보조금 관리에 관한 법률), rural_electricity_act(농어촌 전기공급사업 촉진법), electricity_business_act(전기사업법), private_investment_act(사회기반시설에 대한 민간투자법), korail_act(한국철도공사법), rural_improvement_act(농어촌정비법), urban_renewal_act(도시 및 주거환경정비법), industrial_accident_act(산업재해보상보험법), environment_policy_act(환경정책기본법), industrial_technology_act(산업기술혁신 촉진법), other(그 밖)"),
  asset_type: choice(["tangible", "intangible", "petroleum", "not_business_asset"],
    "마련하는 자산. tangible(사업용 유형자산, 토지 포함), intangible(사업용 무형자산), petroleum(석유류), not_business_asset(그 밖: 재고자산, 비용 지출 등)"),
  local_subsidy: choice(YES_NO, "지방자치단체의 지방보조금이면 yes. 출연금, 위탁비 등이면 no"),
  used_year_start: day("취득·개량한(할) 날이 속하는 사업연도의 개시일. 받은 사업연도와 같으면 business_year_start와 같은 날"),
  depreciable: choice(YES_NO, "감가상각하는 자산이면 yes, 토지처럼 아니면 no"),
  receipt_form: choice(["money", "asset"], "보조금을 받은 형태. money(금전), asset(금전이 아닌 자산)"),
  received_date: day("보조금을 받은 날. 자산을 취득한 날이 아닙니다."),
  acquisition_status: choice(["done", "not_yet"], "done(이미 취득·개량함. 자산으로 받았으면 사업에 사용함), not_yet(아직 아님)"),
  used_date: day("자산을 취득·개량한 날(자산으로 받았으면 사업에 사용한 날). 이미 한 일만 넣고 예정일은 넣지 않습니다."),
  plan_within_deadline: choice(YES_NO, "아직이면, 기한 안에 취득·개량(자산으로 받았으면 사용)할 계획이 있는지"),
  delay_reason: choice(["permit_delay", "site_undetermined", "compensation_suit", "similar", "none"],
    "기한을 못 지키는 사유. permit_delay(공사 허가·인가 지연), site_undetermined(공사 장소 미확정 등으로 공사기간 연장), compensation_suit(용지 보상 소송 등), similar(이에 준함), none(없음)"),
  delay_reason_state: choice(["ended", "ongoing"], "그 사유가 ended(끝남), ongoing(계속 중)"),
  delay_end_year_end: day("사유가 끝난 날이 아니라, 그날이 속하는 사업연도의 종료일"),
  elects_deduction: choice(["yes", "no", "missed"], "손금산입을 신고에 넣었거나 넣을 예정(yes), 하지 않기로 함(no), 신고에서 빠뜨림(missed)"),
  statement: choice(["submitted", "with_return", "not_submitted"],
    "명세서(아직 안 썼으면 사용계획서)를 submitted(냈음), with_return(법인세 신고와 함께 낼 예정), not_submitted(신고하면서 안 냄)"),
  grant_amount: won("받은 보조금 전체 금액(원). 자산으로 받았으면 그 자산의 가액"),
  used_amount: won("받은 보조금 가운데 이 자산의 취득·개량에 쓴(쓸) 금액(원). 자산값 전체가 아닙니다."),
  asset_cost: won("이 자산의 가액(원). 보조금이 아닌 돈까지 포함한 취득·개량 금액"),
  prior_depreciation: won("보조금을 받은 사업연도 전에 이 자산에 이미 손금에 넣은 감가상각비(원). 없으면 0"),
  as_of: day("기준일. 빼면 오늘"),
};
const SUBSIDY_ADDBACK_SHAPE = {
  event: choice([
    "depreciation", "disposal", "partial_disposal", "unused_by_deadline", "closure_before_use", "dissolution_before_use",
    "succeeded_in_merger_or_split",
  ], "손금산입한 뒤의 일. depreciation(감가상각), disposal(전부 처분), partial_disposal(일부 처분), unused_by_deadline(기한 안에 안 씀), closure_before_use(쓰기 전 폐업), dissolution_before_use(쓰기 전 해산), succeeded_in_merger_or_split(쓰기 전 합병·분할로 승계)"),
  event_date: day("감가상각, 처분, 폐업, 해산이 있었던 날"),
  use_deadline: day("사용 기한이 끝나는 날. 실제 쓴 날이 아닙니다. 늘어난 기한이면 늘어난 끝 날"),
  depreciable: choice(YES_NO, "감가상각하는 자산이면 yes, 아니면 no"),
  deducted_under_plan: choice(YES_NO, "쓰기 전에 사용계획서로 손금산입(법 제36조 제2항)했으면 yes, 이미 쓴 금액이면 no"),
  delay_reason: choice(["exists", "none"], "기한을 늘리는 사유(허가·인가 지연 등)가 exists(있음), none(없음)"),
  deducted_amount: won("당초 손금에 넣은 금액(원)"),
  reserve_balance: won("그 일이 생기기 직전의 충당금 잔액(원). 당초 손금산입액과 다를 수 있습니다."),
  asset_cost: won("자산 전체의 취득가액(원)"),
  depreciation_amount: won("그 사업연도에 이 자산에서 손금에 넣은 감가상각비(원)"),
  disposed_cost: won("처분한 부분의 취득가액(원). 판 값이 아닙니다."),
  unused_amount: won("손금에 넣고 아직 쓰지 않은 금액(원)"),
};

/** One citation: a statute article or a document number, never both. Empty text and null count as left out. */
const citationPart = z.string().nullable().optional();
const CITATION = closedObject({ law_name: citationPart, article: citationPart, number: citationPart })
  .refine(({ law_name, article, number }) => (number ? !law_name && !article : law_name && article),
    { error: "항목마다 law_name과 article을 함께 넣거나 number만 넣으세요." });

const annotations = (openWorld: boolean) => ({
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: openWorld,
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function canonicalJson(value: unknown): string | undefined {
  const sortKeys = (item: unknown): unknown => {
    if (Array.isArray(item)) return item.map(sortKeys);
    if (isRecord(item)) {
      return Object.fromEntries(Object.keys(item).sort().map((key) => [key, sortKeys(item[key])]));
    }
    return item;
  };
  try {
    const serialized = JSON.stringify(sortKeys(value));
    return typeof serialized === "string" ? serialized : undefined;
  } catch {
    return undefined;
  }
}

function hasExactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  const keys = Object.keys(value);
  return keys.length === expected.length && expected.every((key) => Object.hasOwn(value, key));
}

function isSafePractitionerNonAnswer(value: Record<string, unknown>): boolean {
  if (hasExactKeys(value, ["error", "field"]) && value.error === "invalid_input" &&
    typeof value.field === "string" && ["matter", "question", "conversation_state"].includes(value.field)) return true;
  if (hasExactKeys(value, ["error", "field", "code", "available_focus_ids"]) &&
    value.error === "invalid_input" && value.field === "guidance_focus" &&
    value.code === "unsupported_guidance_focus" && Array.isArray(value.available_focus_ids)) {
    const focusIds = value.available_focus_ids;
    return focusIds.length > 0 && focusIds.length <= 20 &&
      focusIds.every((focusId) => typeof focusId === "string" && /^[a-z][a-z0-9-]{0,79}$/.test(focusId)) &&
      new Set(focusIds).size === focusIds.length;
  }
  return hasExactKeys(value, ["status", "provider"]) &&
    value.status === "credential_missing" && value.provider === "law_go_kr_oc";
}

function taxDomainErrorResult(): CallToolResult {
  const structuredContent = { ...bridgeError("TAX_DOMAIN_ERROR") };
  return {
    isError: true,
    content: [{ type: "text", text: JSON.stringify(structuredContent) }],
    structuredContent,
  };
}

function projectPractitionerResult(result: CallToolResult, contracts: readonly ToolContract[]): CallToolResult {
  if (!isRecord(result) || !CallToolResultSchema.safeParse(result).success) return taxDomainErrorResult();
  if (result.isError === true || isBridgeError(result.structuredContent)) return result;
  const source = result.structuredContent;
  if (!isRecord(source)) return taxDomainErrorResult();

  const sourceJson = canonicalJson(source);
  if (sourceJson === undefined) return taxDomainErrorResult();
  const matchingTextBlocks = new Set<number>();
  for (const [index, block] of result.content.entries()) {
    if (!isRecord(block) || block.type !== "text" || typeof block.text !== "string") continue;
    try {
      if (canonicalJson(JSON.parse(block.text)) === sourceJson) matchingTextBlocks.add(index);
    } catch {
      // Explanatory text blocks are preserved as-is.
    }
  }
  if (matchingTextBlocks.size === 0) return taxDomainErrorResult();
  if (source.schema_version !== "practitioner-answer.v1") {
    return isSafePractitionerNonAnswer(source) ? result : taxDomainErrorResult();
  }
  if (!Array.isArray(source.next_actions)) return taxDomainErrorResult();

  const domainNameByToolName = new Map<string, ToolContract>();
  for (const contract of contracts) {
    domainNameByToolName.set(contract.domainName, contract);
    domainNameByToolName.set(contract.publicName, contract);
  }

  const nextActions: Record<string, unknown>[] = [];
  for (const action of source.next_actions) {
    if (!isRecord(action) || !Object.hasOwn(action, "tool")) return taxDomainErrorResult();
    if (action.tool === null) {
      nextActions.push(action);
      continue;
    }
    if (!isRecord(action.tool) || typeof action.tool.name !== "string" || !isRecord(action.tool.arguments)) {
      return taxDomainErrorResult();
    }
    const contract = domainNameByToolName.get(action.tool.name);
    if (!contract) return taxDomainErrorResult();
    nextActions.push({ ...action, tool: { ...action.tool, name: contract.publicName } });
  }

  const structuredContent = { ...source, next_actions: nextActions };
  let text: string;
  try {
    text = JSON.stringify(structuredContent);
  } catch {
    return taxDomainErrorResult();
  }
  const content = result.content.map((block, index) =>
    matchingTextBlocks.has(index) && isRecord(block) ? { ...block, text } : block);
  return { ...result, content, structuredContent };
}

export interface RegisteredDomainTools {
  contracts: ToolContract[];
  handles: RegisteredTool[];
}

export function registerTaxDomainTools(server: McpServer, client: TaxDomainClientLike): RegisteredDomainTools {
  const contracts: ToolContract[] = [];
  const handles: RegisteredTool[] = [];
  const reg = (
    name: string,
    domainTool: string,
    kind: ToolKind,
    description: ToolDescription,
    shape: z.ZodRawShape,
    openWorld = false,
    extraShape: z.ZodRawShape = {},
  ) => {
    // The practitioner packet has one size: the domain has no `detail` input for it.
    const optionalShape = domainTool === "answer_practitioner_question" ? extraShape : { ...extraShape, ...DETAIL_INPUT };
    const publicShape = { ...shape, ...optionalShape };
    const handle = server.registerTool(name, {
      description: allText(description), inputSchema: closedObject(publicShape), annotations: annotations(openWorld),
    }, async (args) => {
      const result = await client.callToolResult(domainTool, args as Record<string, unknown>);
      if (domainTool === "answer_practitioner_question") {
        const projected = projectPractitionerResult(result, contracts);
        return { ...projected, ...(isBridgeError(projected.structuredContent) ? { isError: true } : {}) };
      }
      return { ...result, ...(isBridgeError(result.structuredContent) ? { isError: true } : {}) };
    });
    handle.disable();
    handles.push(handle);
    contracts.push({
      publicName: name,
      domainName: domainTool,
      kind,
      ...guideTextOf(description),
      inputSchema: toJsonSchemaCompat(z.object(shape), { pipeStrategy: "input" }),
      ...optionalInputSchemas(shape, optionalShape),
    });
  };

  reg("tax_route_question", "route_tax_question", "guide",
    "세무 질문이 어느 업무에 해당하는지 모를 때 먼저 후보를 찾습니다. 예: '매입 세금계산서 정리는 어떤 세무 업무인가요?' 꼭 필요한 입력: question에 질문 한 문장. 낱말만 보고 찾은 후보라서 맞는지는 사용자에게 물어보세요. 질문에 답하거나 세액을 계산하지는 않습니다. 이름이나 주민등록번호는 넣지 마세요.",
    { question: z.string().max(500).describe("세무 질문 한 문장. 500자까지") });

  reg("tax_health", "health", "guide",
    "세무 도구가 연결됐는지, 법령 조회 등에 쓰는 인증키가 있는지 볼 때 씁니다. 예: '세무 조회가 왜 안 되나요?' 입력은 없습니다. 인증키가 있다고 나와도 실제 조회가 된다는 뜻은 아닙니다. 인증키 값은 보여 주지 않습니다.", {});

  reg("tax_list_workflows", "list_tax_workflows", "guide",
    "세무 도구가 다루는 업무 목록과 각 업무가 어디까지 되는지 볼 때 씁니다. 예: '법인세 조정도 도와줄 수 있나요?' 입력은 없습니다. 다른 세무 도구에 넣을 업무 번호(workflow_id)도 여기서 찾습니다. 세액 계산은 원천징수 업무만 되고 나머지는 준비 안내입니다.", {});

  reg("tax_get_workflow_contract", "get_workflow_contract", "guide",
    "세무 업무 하나를 시작하기 전에 어떤 사실을 모아야 하는지 볼 때 씁니다. 예: '종합소득세를 준비하려면 고객에게 무엇을 물어보나요?' 꼭 필요한 입력: workflow_id(tax_list_workflows에서 확인). 필요한 사실과 담당 역할만 알려 주고 고객 자료를 점검하지는 않습니다.",
    { workflow_id: z.string().describe(WORKFLOW_ID) });

  reg("tax_get_automation_offer", "get_automation_offer", "guide",
    "세무 업무를 자동으로 해 주는 서비스 안내가 있는지 볼 때 씁니다. 예: '이 일을 매달 자동으로 돌릴 수 있나요?' 꼭 필요한 입력은 없고, workflow_id를 넣으면 그 업무 것만 봅니다. 안내만 보여 주며 세법 설명이나 세무 판단이 아닙니다.",
    { workflow_id: z.string().max(80).optional().describe("선택. 업무 번호. 빼면 모두") });

  reg("tax_plan_work", "plan_tax_work", "draft",
    "강의료·원고료·자문료를 줄 때 얼마를 떼고 언제까지 신고·납부하는지 준비할 때 씁니다. 종합소득세, 부가가치세 준비 목록도 만듭니다. 예: '10월 22일에 강사료 100만 원을 줬는데 얼마를 떼나요?' 꼭 필요한 입력: matter에 업무 종류, 지급일, 지급액, 소득 구분, 받는 사람 구분. 금액 계산에는 법령 조회 인증키가 필요합니다. 2027년부터 주는 사업소득의 세율 구분 general은 사용자가 확인한 때만 넣으세요. 멈춤이나 정보 부족은 정상이 아닙니다. 이름이나 주민등록번호는 넣지 마세요. 세무사 검토 전 초안입니다.",
    {
      matter: matterFor("tax_plan_work",
        "세무 업무 내용. matter_id, workflow_id, as_of(기준일), taxpayer, facts를 넣습니다. facts.payments에는 지급 건마다 income_type, payee_type, payment_date," +
        " gross_amount를 넣고, 금액을 계산하려면 withholding_profile도 넣습니다: business_lecture(계속하는 강의), other_lecture(일시적 강의)," +
        " business_personal_service(계속하는 번역 등 인적용역), other_personal_service(일시적 원고료, 자문료, 방송 해설)." +
        " 짐작하지 말고 사용자가 확인한 것만 넣고, 모르는 값은 비워 두면 되묻습니다. 2027년부터 주는 사업소득은 business_rate_category도 필요합니다." +
        " 실제 쓴 경비는 actual_expense_amount와 actual_expense_scope_confirmed를 함께 넣습니다." +
        " payee_id와 recipient_id는 이름 대신 r-001 같은 내부 번호로 적습니다."),
      include_evidence: z.boolean().optional().describe("현행 법령 문장과 서식 주소를 함께 가져올지(기본 true). 세액을 계산하려면 true여야 합니다."),
      include_filling_guide: z.boolean().optional().describe("신고서 어느 칸에 적는지 안내 초안을 붙일지(기본 true)"),
    }, true, {
      include_calc_crosscheck: z.boolean().optional().describe("다른 계산기와 세액을 맞춰 볼지(기본 false). 모든 줄이 같을 때만 ok이고, needs_information, partial, not_found, disabled는 맞춰 보지 못했거나 차이가 있다는 뜻입니다. 지원하지 않는 서버는 오류를 냅니다."),
    });

  reg("tax_create_draft_bundle", "create_tax_draft_bundle", "draft",
    "이미 가진 부가세 매입 내역, 법인 장부와 신고 금액, 소득 자료와 장부, 원천징수 지급 내역을 검토용 표 파일로 묶을 때 씁니다. 예: '매입 내역을 검토용 표로 정리해 주세요.' 꼭 필요한 입력: matter에 업무 종류와 기준일, draft에 정리할 내역. 세액 계산, 저장, 신고는 하지 않습니다. 이름이나 주민등록번호는 넣지 마세요. 세무사 검토 전 초안입니다.",
    {
      matter: matterFor("tax_create_draft_bundle",
        "세무 업무 내용. matter_id, workflow_id, as_of, facts, evidence를 넣습니다. 업무 종류는 draft의 kind와 맞아야 합니다. payee_id와 recipient_id는 이름 대신 r-001 같은 내부 번호로 적습니다."),
      draft: z.object({}).passthrough().meta(inputMeta("tax_create_draft_bundle", "draft",
        "정리할 내역(tax-draft-input.v1). rows에 줄을 직접 적습니다. 원천징수는 rows를 비우고 matter의 지급 내역을 씁니다.")),
    });

  reg("tax_answer_practitioner_question", "answer_practitioner_question", "guide",
    rewordedForGuide("세무 업무 질문에 필요한 사실, 준비 자료, 다음 할 일을 정리해 답할 때 씁니다. 예: '부가세 신고 전에 무엇을 확인해야 하나요?' 꼭 필요한 입력: matter에 업무 종류와 기준일. 금액 계산이 목적이면 tax_plan_work를 쓰세요. 2027년부터 주는 사업소득의 세율 구분 general은 사용자가 확인한 때만 넣으세요. 멈춤이나 정보 부족은 정상이 아닙니다. 이름이나 주민등록번호는 넣지 마세요. 세무사 검토 전 초안입니다.",
      "금액 계산이 목적이면 tax_plan_work를 쓰세요.",
      `금액 계산 도구 tax_plan_work처럼 답에 나오는 초안 도구는 ${TURN_ON_DRAFT_TOOLS}로 켜야 부를 수 있습니다.`),
    {
      matter: matterFor("tax_answer_practitioner_question",
        "세무 업무 내용. matter_id, workflow_id, as_of(기준일), facts를 넣습니다. facts는 비워도 되며 부족한 사실을 되묻습니다. payee_id와 recipient_id는 이름 대신 r-001 같은 내부 번호로 적습니다."),
      question: z.string().max(500).nullable().optional().describe("사용자의 질문. 500자까지"),
      conversation_state: z.object({}).passthrough().nullable().optional().describe("앞 답변에서 받은 대화 상태. 이어서 물을 때만 넣습니다."),
      include_evidence: z.boolean().optional().describe("현행 법령 문장과 해석 후보를 함께 가져올지(기본 false). 세액을 계산하려면 true여야 합니다."),
    }, true);

  reg("tax_export_rule_cards", "export_rule_cards", "guide",
    "세무 규칙 전체나 실무 요령 전체를 한꺼번에 받을 때 씁니다. 예: '가지고 있는 세무 규칙을 모두 내려 주세요.' 꼭 필요한 입력은 없습니다. layer로 규칙과 실무 요령 중 하나를 고릅니다. 한 업무의 규칙만 볼 때는 tax_list_rule_cards를 씁니다. 실무 요령은 검증되지 않은 참고 자료입니다.",
    {
      layer: z.enum(["rules", "practice"]).default("rules").describe("rules(규칙), practice(검증되지 않은 실무 요령)"),
      workflow_id: z.string().max(80).nullable().optional().describe("선택. 업무 번호. 빼면 모두"),
    });

  reg("tax_list_rule_cards", "list_rule_cards", "guide",
    "세무 업무 하나에 적용할 규칙과, 그 규칙을 법령 원문과 맞춰 봤는지 볼 때 씁니다. 예: '부가세 업무에는 어떤 규칙이 들어 있나요?' 꼭 필요한 입력: workflow_id(tax_list_workflows에서 확인). 원문과 맞춰 보지 않은 규칙은 그대로 판단에 쓰지 마세요. 실무 요령은 tax_list_practice_cards로 봅니다.",
    { workflow_id: z.string().describe(WORKFLOW_ID) });

  reg("tax_search_law", "search_tax_law", "guide",
    "세법 이름을 모를 때 법령, 행정규칙, 법령 해석을 낱말로 찾습니다. 예: '접대비 규정이 들어 있는 법령을 찾아 주세요.' 꼭 필요한 입력: 찾을 낱말(query). 조문 문장은 tax_get_law_article로 읽습니다. 찾은 것은 후보이며, 0건은 그런 법령이 없다는 뜻이 아닙니다. 법령 조회 인증키가 필요합니다.",
    {
      query: z.string().min(1).max(200).describe("찾을 낱말"),
      target: z.enum(["law", "admrul", "expc"]).default("law").describe("law(법령), admrul(행정규칙), expc(법령 해석)"),
      limit: z.number().int().min(1).max(20).default(10).describe("받을 건수"),
    }, true);

  reg("tax_get_law_article", "get_law_article", "guide",
    "법령 이름과 조 번호를 알 때 그 조문의 공식 문장을 읽습니다. 예: '소득세법 제127조 내용을 보여 주세요.' 꼭 필요한 입력: 법령 이름(law_name), 조 번호(article). as_of를 빼면 오늘 시행 중인 문장이고, 다른 날 기준이면 as_of에 그날을 넣으세요. 결과의 시행일을 확인하세요. 우리 경우에 적용되는지는 판단하지 않습니다. 법령 조회 인증키가 필요합니다.",
    {
      law_name: z.string().min(1).max(100).describe("법령 이름. 예: 소득세법"),
      article: z.string().min(1).max(20).describe("조 번호. 예: 제127조"),
      law_id: z.string().max(10).nullable().optional().describe("선택. tax_search_law 결과의 법령 번호"),
      lookup_basis: z.enum(["promulgation", "effective"]).optional()
        .describe("빼면 시행 중인 문장. promulgation(공포된 문장. 시행 전이거나 옛 문장일 수 있음), effective(law_id도 필요)"),
    }, true, {
      as_of: z.string().regex(DATE, DATE_SHAPE).nullable().optional()
        .describe("그날 시행되던 문장을 볼 날짜(YYYY-MM-DD). 넣으면 lookup_basis보다 먼저 봅니다. 지원하지 않는 서버는 오류를 냅니다."),
      include_addenda: z.boolean().optional()
        .describe("이 조문을 말하는 부칙도 붙일지(기본 false). 부칙 0건은 partial, 조회 실패는 stopped이며 부칙이 없다는 뜻이 아닙니다."),
    });

  reg("tax_check_business_status", "check_business_status", "guide",
    "사업자등록번호로 거래처가 영업 중인지, 휴업이나 폐업했는지 확인할 때 씁니다. 예: '거래처가 문을 닫지 않았는지 봐 주세요.' 꼭 필요한 입력: 사업자등록번호 목록(b_nos), 한 번에 100개까지. 상호나 대표자 이름으로는 찾지 못합니다. 이름이나 주민등록번호는 넣지 마세요. 조회 인증키가 필요합니다.",
    { b_nos: z.array(z.string()).min(1).max(100).describe("사업자등록번호 목록") }, true);

  reg("tax_list_practice_cards", "list_practice_cards", "guide",
    "세무 업무 하나에서 실무자가 자주 챙기는 요령과 주의점을 볼 때 씁니다. 예: '원천세 신고할 때 흔히 하는 실수가 있나요?' 꼭 필요한 입력: workflow_id(tax_list_workflows에서 확인). 검증되지 않은 참고 자료이며 법적 근거가 아닙니다. 법령에서 온 규칙은 tax_list_rule_cards로 봅니다.",
    {
      workflow_id: z.string().describe(WORKFLOW_ID),
      topic_query: z.string().max(100).optional().describe("선택. 주제에 들어 있는 낱말"),
    });

  reg("tax_list_holidays", "list_holidays", "guide",
    rewordedForGuide("한 해의 공휴일과 대체공휴일을 볼 때 씁니다. 예: '2027년 5월에 쉬는 날이 언제인가요?' 꼭 필요한 입력: 연도(year). 신고 기한을 계산하지는 않으므로 회사 일정은 tax_build_tax_calendar를 씁니다. 조회하지 못한 것은 쉬는 날이 없다는 뜻이 아닙니다. 조회 인증키가 필요합니다.",
      "신고 기한을 계산하지는 않으므로 회사 일정은 tax_build_tax_calendar를 씁니다.",
      `신고 기한은 계산하지 않습니다. 회사 일정을 만드는 tax_build_tax_calendar는 ${TURN_ON_DRAFT_TOOLS}로 켜야 보입니다.`),
    { year: z.number().int().min(1900).max(2100).describe("연도") }, true);

  reg("tax_get_schedule", "get_tax_schedule", "guide",
    rewordedForGuide("국세청이 공개한 한 해 세무 일정표를 볼 때 씁니다. 예: '국세청 일정표에서 3월 일정을 보여 주세요.' 꼭 필요한 입력: 연도(year). 달(month)이나 낱말(query)로 좁힐 수 있습니다. 모든 사업자에게 공통인 표라 우리 회사에 해당하는지는 모릅니다. 회사에 맞춘 기한은 tax_build_tax_calendar를 씁니다. 조회 인증키가 필요합니다.",
      "회사에 맞춘 기한은 tax_build_tax_calendar를 씁니다.",
      `회사에 맞춘 기한을 만드는 tax_build_tax_calendar는 ${TURN_ON_DRAFT_TOOLS}로 켜야 보입니다.`),
    {
      year: z.number().int().min(2000).max(2100).describe("연도"),
      query: z.string().max(100).optional().describe("선택. 일정 이름에 들어 있는 낱말"),
      month: z.number().int().min(1).max(12).optional().describe("선택. 달"),
      limit: z.number().int().min(1).max(300).default(100).describe("받을 건수"),
    }, true);

  reg("tax_find_office", "find_tax_office", "guide",
    "어느 세무서가 맡는 지역인지 찾을 때 씁니다. 예: '강남구 역삼동은 어느 세무서인가요?' 꼭 필요한 입력: 세무서 이름이나 지역(query). 찾은 것은 후보이므로 정확한 관할은 국세청에서 확인하세요. 0건은 맡는 세무서가 없다는 뜻이 아닙니다. 조회 인증키가 필요합니다.",
    { query: z.string().min(1).max(100).describe("세무서 이름이나 구·동 이름 하나. 예: 역삼동") }, true);

  reg("tax_search_interpretations", "search_tax_interpretations", "guide",
    "세법을 실제로 어떻게 풀이했는지, 국세청과 재정경제부(옛 기획재정부) 해석, 조세심판 결정, 법원 판례를 낱말로 찾을 때 씁니다. 예: '비슷한 경우에 국세청이 답한 사례가 있나요?' 꼭 필요한 입력: 찾을 낱말(query). source를 빼면 국세청 해석만 찾습니다. 찾은 것은 후보이고 0건은 사례가 없다는 뜻이 아닙니다. 법령 조회 인증키가 필요합니다.",
    {
      query: z.string().min(1).max(200).describe("찾을 낱말"),
      source: z.enum([
        "nts_interpretation", "moef_interpretation", "mois_interpretation",
        "tribunal_decision", "precedent", "admin_rule",
      ]).default("nts_interpretation").describe("nts_interpretation(국세청), moef_interpretation(재정경제부, 옛 기획재정부), mois_interpretation(행정안전부), tribunal_decision(조세심판), precedent(판례), admin_rule(행정규칙)"),
      limit: z.number().int().min(1).max(20).default(10).describe("받을 건수"),
    }, true);

  reg("tax_get_tribunal_decision", "get_tribunal_decision", "guide",
    "조세심판 결정 한 건의 자세한 내용을 읽을 때 씁니다. 예: '방금 찾은 심판 결정의 이유를 보여 주세요.' 꼭 필요한 입력: 결정 번호(id). tax_search_interpretations에서 source를 tribunal_decision으로 찾으면 나옵니다. 법원 판례와 국세청 해석은 읽지 못합니다. 법령 조회 인증키가 필요합니다.",
    { id: z.string().regex(/^\d{1,12}$/, "숫자만 1자리에서 12자리까지 글로 넣으세요.").describe("검색 결과의 결정 번호(숫자)") }, true);

  reg("tax_search_forms", "search_tax_forms", "guide",
    "세무 신고 서식의 원본 파일을 내려받을 주소를 찾을 때 씁니다. 예: '지급명세서 서식 파일은 어디서 받나요?' 꼭 필요한 입력: 서식 이름(query). 적는 방법은 tax_list_form_guides나 tax_get_form_field_tips로 봅니다. 0건은 그런 서식이 없다는 뜻이 아닙니다. 법령 조회 인증키가 필요합니다.",
    {
      query: z.string().min(1).max(100).describe("서식 이름에 들어 있는 낱말"),
      law_name: z.string().optional().describe("선택. 서식이 붙은 법령의 정확한 이름. 예: 소득세법 시행규칙"),
      limit: z.number().int().min(1).max(20).default(10).describe("받을 건수"),
    }, true);

  reg("tax_list_form_guides", "list_form_guides", "guide",
    "원천세 서식을 쓰는 방법과 작성 예시가 실린 자료의 주소를 볼 때 씁니다. 예: '원천징수 신고서 작성 예시가 있나요?' 꼭 필요한 입력은 없고, form_id를 빼면 전체와 서식 번호가 나옵니다. 칸마다 무엇을 적는지는 tax_get_form_field_tips로 봅니다. 내용을 확인하지 않은 주소이며 법적 근거가 아닙니다.",
    { form_id: z.string().max(60).optional().describe("선택. 서식 번호. 빼면 모두") });

  reg("tax_get_form_field_tips", "get_form_field_tips", "guide",
    "서식의 어느 칸에 무엇을 적는지 볼 때 씁니다. 원천징수 신고서, 반기별 납부 승인 신청서, 간이지급명세서만 됩니다. 예: '간이지급명세서의 귀속연도 칸에는 무엇을 적나요?' 꼭 필요한 입력: 서식 번호(form_id). 원천징수 신고서는 wh-payment-report이고, 나머지는 tax_list_form_guides에 나옵니다. 공식 작성 방법, 실무 요령, 안내 자료가 따로 나오니 섞지 마세요. 신고 전에 서식 원본을 확인하세요.",
    {
      form_id: z.string().min(1).max(60).describe("tax_list_form_guides 결과에 나온 서식 번호. 예: wh-payment-report"),
      code: z.string().max(80).optional().describe("선택. 서식에 적힌 칸 번호나 기호"),
      query: z.string().max(100).optional().describe("선택. 칸 이름이나 설명에 들어 있는 낱말"),
      limit: z.number().int().min(1).max(50).default(20).describe("받을 건수"),
    });

  // Optional tools: each is enabled only when the connected tax domain server advertises it with a
  // compatible schema and the exact read-only annotations. Older children keep working without them.
  const optionalContracts: ToolContract[] = [];
  const optionalHandles: RegisteredTool[] = [];
  // `contractShape` is what the child must accept, when this server's own check is stricter than any child's schema.
  const optionalTool = (name: string, domainTool: string, kind: ToolKind, description: string, shape: z.ZodRawShape, contractShape = shape, openWorld = true) => {
    const optionalAnnotations = annotations(openWorld);
    const handle = server.registerTool(name, {
      description, inputSchema: closedObject({ ...shape, ...DETAIL_INPUT }), annotations: optionalAnnotations,
    }, async (args) => {
      const result = await client.callToolResult(domainTool, args as Record<string, unknown>);
      return { ...result, ...(isBridgeError(result.structuredContent) ? { isError: true } : {}) };
    });
    handle.disable();
    optionalHandles.push(handle);
    optionalContracts.push({
      publicName: name,
      domainName: domainTool,
      kind,
      inputSchema: toJsonSchemaCompat(z.object(contractShape), { pipeStrategy: "input" }),
      ...optionalInputSchemas(contractShape, DETAIL_INPUT),
      optional: true,
      expectedAnnotations: optionalAnnotations,
    });
  };

  // Some children drop an unknown field of an item, and others answer it without a place: checked here, with the place.
  const citationsShape = (item: z.ZodType) => ({
    text: z.string().max(20000).nullable().optional().describe("확인할 글. 20000자까지"),
    citations: z.array(item).max(20).nullable().optional()
      .describe("확인할 조문이나 번호 목록. [{law_name, article}] 또는 [{number}], 20개까지"),
    as_of: z.string().regex(DATE, DATE_SHAPE).nullable().optional().describe("그날 시행되던 조문으로 확인할 날짜(YYYY-MM-DD)"),
    default_law_name: z.string().max(100).nullable().optional().describe("글에 법령 이름 없이 조 번호만 있을 때 쓸 법령 이름"),
  });
  optionalTool("tax_verify_citations", "verify_citations", "guide",
    "답변이나 보고서를 내보내기 전에, 적어 둔 세법 조문과 해석, 심판, 판결 번호가 실제로 있는지 확인할 때 씁니다. 예: '제가 쓴 답변에 나오는 조문이 실제로 있나요?' 꼭 필요한 입력: text에 글 또는 citations에 번호 목록. gate가 pass가 아니면 통과가 아닙니다. 번호만 보고 내용이 맞는지는 보지 않습니다. 법령 조회 인증키가 필요합니다. 이름이나 주민등록번호는 넣지 마세요.",
    citationsShape(CITATION), citationsShape(z.object({}).passthrough()));

  const searchRulesShape = {
    query: z.string().min(1).max(200).describe("주제어. 예: 접대비 한도"),
    workflow_id: z.string().nullable().optional().describe("선택. 업무 번호. 넣으면 그 업무의 규칙만 봅니다."),
    as_of: z.string().regex(DATE, DATE_SHAPE).nullable().optional().describe("선택. 기준일(YYYY-MM-DD). 확인한 조문의 시행일보다 앞이면 알려 줍니다."),
    limit: z.number().int().min(1).max(10).default(4).describe("받을 건수"),
  };
  optionalTool("tax_search_rules", "search_rules", "guide",
    "주제어 하나로 세무 규칙만 짧게 찾을 때 씁니다. 예: '접대비 한도 규칙을 찾아 주세요.' 꼭 필요한 입력: 주제어(query). 문장, 조건, 예외, 근거 조문, 시행일, 금액과 비율을 나눠 줍니다. 못 찾아도 법에 정함이 없다는 뜻이 아닙니다. 우리 경우에 적용되는지는 판단하지 않습니다. 회사 이름이나 금액은 넣지 마세요.",
    searchRulesShape, searchRulesShape, false);

  optionalTool("tax_build_tax_calendar", "build_tax_calendar", "draft",
    "우리 회사 조건에 맞춰 한 해의 원천세, 부가세, 법인세, 소득세, 지방세 기한 후보를 만들 때 씁니다. 예: '반기 납부 사업자의 내년 신고 일정을 만들어 주세요.' 꼭 필요한 입력: year, profile에 법인·개인 구분, 부가세 유형, 원천세 납부 주기. 휴업이나 폐업을 모르면 비워 두세요. 면제되는지는 판단하지 않습니다. 멈춤이나 정보 부족은 정상이 아닙니다. 이름이나 주민등록번호는 넣지 마세요. 세무사 검토 전 초안입니다.",
    {
      profile: z.object({}).passthrough().meta(inputMeta("tax_build_tax_calendar", "profile",
        "회사 조건. entity_type (corporation | individual), vat_type (general | simplified | exempt), withholding_cycle (none | monthly | semiannual)." +
        " 더 넣을 수 있는 칸: has_employees, has_daily_workers, pays_business_income, fiscal_year_end_month, vat_preliminary_notice," +
        " sincerity_confirmation, company_ref(내부 번호). has_closure_or_change_in_year는 그해 휴업, 폐업, 사업 변경이 있으면 true, 없다고 확인했으면 false이고, 모르면 뺍니다.")),
      year: z.number().int().min(2000).max(2100).describe("연도. 규칙이 없는 해는 멈춥니다."),
    });

  optionalTool("tax_prepare_vat_return_worksheet", "prepare_vat_return_worksheet", "draft",
    "부가세 예정신고나 확정신고 전에 매출과 매입을 신고서 칸별로 나눠 정리할 때 씁니다. 예: '카드로 산 비용은 신고서 어느 칸에 넣나요?' 꼭 필요한 입력: request에 기준일, 신고 기간, 사업자 구분, 매출·매입 내역. 공제받지 못할 수 있는 매입과 빠진 자료도 알려 줍니다. 낼 세액은 초안일 뿐이며 제출하지 않습니다. 멈춤이나 정보 부족은 정상이 아닙니다. 이름이나 주민등록번호는 넣지 마세요. 세무사 검토 전 초안입니다.",
    {
      request: z.object({}).passthrough().meta(inputMeta("tax_prepare_vat_return_worksheet", "request",
        "신고서 정리 내용(tax-vat-return-worksheet-input.v1). rows의 줄과 거래처는 row_ref, counterparty_ref에 이름 대신 내부 번호로 적습니다." +
        " evidence는 항목마다 true, false 또는 상태(provided, verified, missing, unverified, conflict, unknown, not_applicable)를 적고," +
        " 숫자는 받지 않습니다. true, provided, verified만 가진 자료로 봅니다.")),
    });

  optionalTool("tax_check_subsidy_deduction", "check_subsidy_deduction", "draft",
    "정부보조금(국고보조금등) 손금산입 요건을 하나씩 점검할 때 씁니다. 예: '보조금으로 산 기계를 손금산입할 수 있나요?' 꼭 필요한 입력은 없습니다. 모르는 값은 비우고, 답에 있는 다음 물음을 사용자에게 물어 다시 부릅니다. 회계처리와 기부금 한도는 다루지 않습니다. 이름이나 주민등록번호는 넣지 마세요. 전문가 검토 전입니다.",
    SUBSIDY_DEDUCTION_SHAPE, SUBSIDY_DEDUCTION_SHAPE, false);

  optionalTool("tax_check_subsidy_addback", "check_subsidy_addback", "draft",
    "정부보조금을 손금산입한 뒤 감가상각, 처분, 기한 안 미사용, 폐업 때 익금에 넣을 금액을 볼 때 씁니다. 예: '보조금으로 산 기계를 팔면 익금은 얼마인가요?' 꼭 필요한 입력은 없습니다. 모르는 값은 비우고, 답에 있는 다음 물음을 사용자에게 물어 다시 부릅니다. 이름이나 주민등록번호는 넣지 마세요. 전문가 검토 전입니다.",
    SUBSIDY_ADDBACK_SHAPE, SUBSIDY_ADDBACK_SHAPE, false);

  const invoiceTools = registerInvoiceTools(server, client);
  optionalContracts.push(...invoiceTools.contracts);
  optionalHandles.push(...invoiceTools.handles);
  const allContracts = [...contracts, ...optionalContracts];
  const allHandles = [...handles, ...optionalHandles];

  client.setStatusListener((status) => {
    for (const handle of handles) status.state === "ready" ? handle.enable() : handle.disable();
    optionalHandles.forEach((handle, index) => {
      const verified = status.state === "ready" && status.verified_tool_names.includes(optionalContracts[index].publicName);
      verified ? handle.enable() : handle.disable();
    });
  });
  return { contracts: allContracts, handles: allHandles };
}
