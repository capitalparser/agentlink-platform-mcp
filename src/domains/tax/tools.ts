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
  ], "지급 근거 법률. subsidy_management_act(보조금법), local_finance_act(지방재정법), local_subsidy_act(지방보조금법), rural_electricity_act(농어촌 전기공급사업 촉진법), electricity_business_act(전기사업법), private_investment_act(민간투자법), korail_act(한국철도공사법), rural_improvement_act(농어촌정비법), urban_renewal_act(도시정비법), industrial_accident_act(산재보험법), environment_policy_act(환경정책기본법), industrial_technology_act(산업기술혁신 촉진법), other(그 밖)"),
  asset_type: choice(["tangible", "intangible", "petroleum", "not_business_asset"],
    "마련하는 자산. tangible(사업용 유형자산, 토지 포함), intangible(사업용 무형자산), petroleum(석유류), not_business_asset(그 밖: 재고자산, 비용 지출 등)"),
  local_subsidy: choice(YES_NO, "지방자치단체의 지방보조금이면 yes. 출연금, 위탁비 등이면 no"),
  used_year_start: day("취득·개량한(할) 날이 속하는 사업연도의 개시일. 받은 사업연도와 같으면 business_year_start와 같은 날"),
  depreciable: choice(YES_NO, "감가상각하는 자산이면 yes(토지는 no)"),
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
  depreciable: choice(YES_NO, "감가상각하는 자산이면 yes"),
  deducted_under_plan: choice(YES_NO, "쓰기 전에 사용계획서로 손금산입(법 제36조 제2항)했으면 yes, 이미 쓴 금액이면 no"),
  delay_reason: choice(["exists", "none"], "기한을 늘리는 사유(허가·인가 지연 등)가 exists(있음), none(없음)"),
  deducted_amount: won("당초 손금에 넣은 금액(원)"),
  reserve_balance: won("그 일이 생기기 직전의 충당금 잔액(원). 당초 손금산입액과 다를 수 있습니다."),
  asset_cost: won("자산 전체의 취득가액(원)"),
  depreciation_amount: won("그 사업연도에 이 자산에서 손금에 넣은 감가상각비(원)"),
  disposed_cost: won("처분한 부분의 취득가액(원). 판 값이 아닙니다."),
  unused_amount: won("손금에 넣고 아직 쓰지 않은 금액(원)"),
};

/** Inputs of the integrated investment credit check (조세특례제한법 제24조). Every one may be left out: the answer asks for the next one. */
const INVESTMENT_CREDIT_SHAPE = {
  year_start: day("투자한(할) 날이 속하는 과세연도의 개시일"),
  year_end: day("그 과세연도의 종료일"),
  taxpayer: choice(["domestic_corp", "resident", "foreign"],
    "공제받을 사람. domestic_corp(내국법인), resident(거주자인 개인사업자), foreign(외국법인·비거주자)"),
  business: choice(["eligible", "consumer_service", "real_estate", "mixed"],
    "자산을 쓰는 사업. consumer_service(소비성서비스업: 관광숙박업이 아닌 호텔·여관업, 유흥주점업, 단란주점, 무도장, 사행시설, 안마·마사지업), real_estate(부동산임대 및 공급업), mixed(그 업종과 다른 사업에 함께 씀), eligible(그 밖의 사업)"),
  asset_type: choice(["machinery", "annex1", "land", "software", "office_software", "ip", "other_intangible", "not_business_asset"],
    "투자 자산. machinery(기계장치 등 시행규칙 별표 1에 없는 사업용 유형자산), annex1(별표 1의 자산: 차량·운반구, 공구, 기구, 비품, 선박, 항공기, 건물과 부속설비, 구축물), land(토지), software(업종의 사업에 직접 쓰는 소프트웨어), office_software(인사·급여·회계·일반 사무·운영체제 소프트웨어), ip(특허권·실용신안권·디자인권), other_intangible(그 밖의 무형자산), not_business_asset(사업용 자산이 아님: 재고자산 등)"),
  special_use: choice(["facility", "transport_fishery", "other_industry", "none"],
    "시행규칙 제12조가 정한 시설. facility(제2항: 연구·시험·직업훈련, 에너지절약, 환경보전, 근로자복지, 안전), transport_fishery(제3항 제1호·제2호: 운수업의 차량·운반구·선박, 어업의 선박. 자가용 승용차 제외), other_industry(제3항 제3호~제6호: 건설업 기계장비, 도소매·물류업, 관광숙박·국제회의·휴양업의 시설), none(해당 없음)"),
  ip_origin: choice(["bought_unrelated", "bought_related", "own", "not_domestic_first"],
    "ip를 얻은 방법. bought_unrelated(국내에서 연구·개발해 최초로 설정등록된 권리를 특수관계 없는 자에게서 취득), bought_related(특수관계인에게서 취득), own(스스로 개발해 등록), not_domestic_first(국내 연구·개발이나 최초 등록이 아님)"),
  used_asset: choice(YES_NO, "중고품이면 yes"),
  lease_out: choice(YES_NO, "남에게 빌려주려고 취득했으면 yes"),
  financing: choice(["purchase", "finance_lease", "operating_lease"],
    "purchase(직접 취득. 할부·대출 포함), finance_lease(시행규칙 제3조의2의 금융리스), operating_lease(그 밖의 리스나 빌려 씀)"),
  invested_in_year: choice(YES_NO, "그 과세연도에 투자했거나 투자할 예정이면 yes"),
  in_metro: choice(YES_NO, "자산을 쓰는 사업장이 수도권정비계획법의 과밀억제권역 안이면 yes"),
  metro_exempt: choice(YES_NO, "과밀억제권역에서도 허용되는 자산(방송장비, 전기통신·정보처리설비, 시행규칙 별표 7·7의2·11의 시설)이면 yes"),
  expansion: choice(YES_NO, "증설투자(공장은 연면적, 그 밖의 사업장은 고정자산 수량이나 연면적이 늘어남)면 yes, 낡은 설비 교체 등이면 no"),
  industrial_zone: choice(YES_NO, "사업장이 산업단지나 공업지역이면 yes"),
  site_start: choice(["before_1990", "after_as_sme", "after_not_sme"],
    "과밀억제권역 사업장을 새로 설치하거나 이전해 온 때. before_1990(1989-12-31 이전부터), after_as_sme(1990-01-01 이후, 그때 중소기업), after_not_sme(1990-01-01 이후, 그때 중소기업이 아님)"),
  other_benefit: choice(["none", "both", "separate_accounting", "foreign_investment"],
    "이 자산의 다른 투자세액공제나 같은 과세연도의 세액감면(제7조 등). none(받지 않음), both(함께 받으려 함), separate_accounting(감면 사업을 구분경리하고 이 자산은 그 밖의 사업에 씀), foreign_investment(외국인투자 감면을 받음)"),
  filing_basis: choice(["books", "estimated"], "소득금액 신고. books(장부), estimated(추계)"),
  investment_proof: choice(YES_NO, "투자 증거서류를 냈거나 낼 예정이면 yes"),
  application: choice(["submitted", "with_return", "missed", "no"],
    "공제신청서. submitted(신고서와 함께 냈음), with_return(함께 낼 예정), missed(신고하면서 빠뜨림), no(신청하지 않음)"),
  company_size: choice(["sme", "graduated", "mid", "large"],
    "그 과세연도의 기업 규모. sme(중소기업, 유예기간 포함), graduated(2025-01-01 이후 개시한 과세연도에 유예기간까지 지나 처음 중소기업이 아니게 되고 그 개시일부터 3년 안), mid(그 밖의 중견기업), large(그 밖의 기업)"),
  facility_class: choice(["general", "tech"], "general(일반 자산), tech(신성장·원천기술이나 국가전략기술 시설로 공제받으려 함)"),
  invested_amount: won("그 과세연도에 이 자산에 투자한(할) 금액(원). 여러 해에 걸치면 시행령 제21조 제7항으로 계산한 그해 몫"),
  grant_used: won("그중 국가·지방자치단체·공공기관·지방공기업의 출연금 등으로 쓴 금액(원). 없으면 0"),
  other_support: choice(YES_NO, "이 투자에 국가 등의 이자 지원(저리 융자 포함)이나 공사부담금을 받았으면 yes"),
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
    "세무 도구가 연결됐는지, 법령 조회 등에 쓰는 인증키가 있는지 볼 때 씁니다. 예: '세무 조회가 왜 안 되나요?' 입력은 없습니다. 인증키가 있다고 나와도 실제 조회가 된다는 뜻은 아닙니다.", {});

  reg("tax_list_workflows", "list_tax_workflows", "guide",
    "세무 도구가 다루는 업무 목록과 각 업무가 어디까지 되는지 볼 때 씁니다. 예: '법인세 조정도 도와줄 수 있나요?' 입력은 없습니다. 업무 번호(workflow_id)도 여기서 찾습니다. 세액 계산은 원천징수 업무만 되고 나머지는 준비 안내입니다.", {});

  reg("tax_get_workflow_contract", "get_workflow_contract", "guide",
    "세무 업무 하나에 어떤 사실을 모아야 하는지 볼 때 씁니다. 예: '종합소득세를 준비하려면 고객에게 무엇을 물어보나요?' 꼭 필요한 입력: 업무 번호(workflow_id). 필요한 사실과 담당 역할만 알려 주고 고객 자료를 점검하지는 않습니다.",
    { workflow_id: z.string().describe(WORKFLOW_ID) });

  reg("tax_get_automation_offer", "get_automation_offer", "guide",
    "세무 업무를 자동으로 해 주는 서비스 안내가 있는지 볼 때 씁니다. 예: '이 일을 매달 자동으로 돌릴 수 있나요?' 꼭 필요한 입력은 없습니다. 안내만 보여 주며 세법 설명이나 세무 판단이 아닙니다.",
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
    "부가세 매입 내역, 법인 장부와 신고 금액, 소득 자료와 장부, 원천징수 지급 내역을 검토용 표 파일로 묶을 때 씁니다. 예: '매입 내역을 검토용 표로 정리해 주세요.' 꼭 필요한 입력: matter에 업무 종류와 기준일, draft에 정리할 내역. 세액 계산, 저장, 신고는 하지 않습니다. 이름이나 주민등록번호는 넣지 마세요. 세무사 검토 전 초안입니다.",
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
      question: z.string().max(500).nullable().optional().describe("사용자의 질문"),
      conversation_state: z.object({}).passthrough().nullable().optional().describe("앞 답변에서 받은 대화 상태. 이어서 물을 때만 넣습니다."),
      include_evidence: z.boolean().optional().describe("현행 법령 문장과 해석 후보를 함께 가져올지(기본 false). 세액을 계산하려면 true여야 합니다."),
    }, true);

  reg("tax_export_rule_cards", "export_rule_cards", "guide",
    "세무 규칙이나 실무 요령 전체를 받을 때 씁니다. 예: '가지고 있는 세무 규칙을 모두 내려 주세요.' 꼭 필요한 입력은 없습니다. 한 업무의 규칙만 볼 때는 tax_list_rule_cards를 씁니다. 실무 요령은 검증되지 않은 참고 자료입니다.",
    {
      layer: z.enum(["rules", "practice"]).default("rules").describe("rules(규칙), practice(검증되지 않은 실무 요령)"),
      workflow_id: z.string().max(80).nullable().optional().describe("선택. 업무 번호. 빼면 모두"),
    });

  reg("tax_list_rule_cards", "list_rule_cards", "guide",
    "세무 업무 하나의 규칙과, 법령 원문과 맞춰 봤는지 볼 때 씁니다. 예: '부가세 업무에는 어떤 규칙이 들어 있나요?' 꼭 필요한 입력: 업무 번호(workflow_id). 원문과 맞춰 보지 않은 규칙은 그대로 판단에 쓰지 마세요. 실무 요령은 tax_list_practice_cards로 봅니다.",
    { workflow_id: z.string().describe(WORKFLOW_ID) });

  reg("tax_search_law", "search_tax_law", "guide",
    "세법 이름을 모를 때 법령, 행정규칙, 법령 해석을 낱말로 찾습니다. 예: '접대비 규정이 들어 있는 법령을 찾아 주세요.' 꼭 필요한 입력: 찾을 낱말(query). 조문 문장은 tax_get_law_article로 읽습니다. 찾은 것은 후보이며, 0건은 그런 법령이 없다는 뜻이 아닙니다. 법령 조회 인증키가 필요합니다.",
    {
      query: z.string().min(1).max(200).describe("찾을 낱말"),
      target: z.enum(["law", "admrul", "expc"]).default("law").describe("law(법령), admrul(행정규칙), expc(법령 해석)"),
      limit: z.number().int().min(1).max(20).default(10),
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
    "세무 업무 하나의 실무 요령과 주의점을 볼 때 씁니다. 예: '원천세 신고할 때 흔히 하는 실수가 있나요?' 꼭 필요한 입력: 업무 번호(workflow_id). 검증되지 않은 참고 자료이며 법적 근거가 아닙니다. 규칙은 tax_list_rule_cards로 봅니다.",
    {
      workflow_id: z.string().describe(WORKFLOW_ID),
      topic_query: z.string().max(100).optional().describe("선택. 주제에 들어 있는 낱말"),
    });

  reg("tax_list_holidays", "list_holidays", "guide",
    rewordedForGuide("한 해의 공휴일과 대체공휴일을 볼 때 씁니다. 예: '2027년 5월에 쉬는 날이 언제인가요?' 꼭 필요한 입력: 연도(year). 회사 일정은 tax_build_tax_calendar를 씁니다. 조회하지 못한 것은 쉬는 날이 없다는 뜻이 아닙니다. 조회 인증키가 필요합니다.",
      "회사 일정은 tax_build_tax_calendar를 씁니다.",
      `신고 기한은 계산하지 않습니다. 회사 일정을 만드는 tax_build_tax_calendar는 ${TURN_ON_DRAFT_TOOLS}로 켜야 보입니다.`),
    { year: z.number().int().min(1900).max(2100).describe("연도") }, true);

  reg("tax_get_schedule", "get_tax_schedule", "guide",
    rewordedForGuide("국세청이 공개한 한 해 세무 일정표를 볼 때 씁니다. 예: '국세청 일정표에서 3월 일정을 보여 주세요.' 꼭 필요한 입력: 연도(year). 모든 사업자 공통 표입니다. 회사에 맞춘 기한은 tax_build_tax_calendar를 씁니다. 조회 인증키가 필요합니다.",
      "회사에 맞춘 기한은 tax_build_tax_calendar를 씁니다.",
      `회사에 맞춘 기한을 만드는 tax_build_tax_calendar는 ${TURN_ON_DRAFT_TOOLS}로 켜야 보입니다.`),
    {
      year: z.number().int().min(2000).max(2100).describe("연도"),
      query: z.string().max(100).optional().describe("선택. 일정 이름에 들어 있는 낱말"),
      month: z.number().int().min(1).max(12).optional().describe("선택. 달"),
      limit: z.number().int().min(1).max(300).default(100),
    }, true);

  reg("tax_find_office", "find_tax_office", "guide",
    "어느 세무서가 맡는 지역인지 찾을 때 씁니다. 예: '강남구 역삼동은 어느 세무서인가요?' 꼭 필요한 입력: 세무서 이름이나 지역(query). 찾은 것은 후보이므로 정확한 관할은 국세청에서 확인하세요. 0건은 맡는 세무서가 없다는 뜻이 아닙니다. 조회 인증키가 필요합니다.",
    { query: z.string().min(1).max(100).describe("세무서 이름이나 구·동 이름 하나. 예: 역삼동") }, true);

  reg("tax_search_interpretations", "search_tax_interpretations", "guide",
    "국세청과 재정경제부(옛 기획재정부) 해석, 조세심판 결정, 법원 판례를 낱말로 찾을 때 씁니다. 예: '비슷한 경우에 국세청이 답한 사례가 있나요?' 꼭 필요한 입력: 찾을 낱말(query). source를 빼면 국세청 해석만 찾습니다. 찾은 것은 후보이고 0건은 사례가 없다는 뜻이 아닙니다. 법령 조회 인증키가 필요합니다.",
    {
      query: z.string().min(1).max(200).describe("찾을 낱말"),
      source: z.enum([
        "nts_interpretation", "moef_interpretation", "mois_interpretation",
        "tribunal_decision", "precedent", "admin_rule",
      ]).default("nts_interpretation").describe("차례로 국세청, 재정경제부, 행정안전부, 조세심판, 판례, 행정규칙"),
      limit: z.number().int().min(1).max(20).default(10),
    }, true);

  reg("tax_get_tribunal_decision", "get_tribunal_decision", "guide",
    "조세심판 결정 한 건의 요지와 이유만 읽을 때 씁니다. 예: '이 심판 결정의 이유를 보여 주세요.' 꼭 필요한 입력: tax_search_interpretations로 찾은 결정 번호(id). 법령 조회 인증키가 필요합니다.",
    { id: z.string().regex(/^\d{1,12}$/, "숫자만 1자리에서 12자리까지 글로 넣으세요.").describe("검색 결과의 결정 번호(숫자)") }, true);

  reg("tax_search_forms", "search_tax_forms", "guide",
    "세무 신고 서식의 원본 파일 주소를 찾을 때 씁니다. 예: '지급명세서 서식 파일은 어디서 받나요?' 꼭 필요한 입력: 서식 이름(query). 적는 방법은 tax_list_form_guides나 tax_get_form_field_tips로 봅니다. 0건은 그런 서식이 없다는 뜻이 아닙니다. 법령 조회 인증키가 필요합니다.",
    {
      query: z.string().min(1).max(100).describe("서식 이름에 들어 있는 낱말"),
      law_name: z.string().optional().describe("선택. 서식이 붙은 법령의 정확한 이름. 예: 소득세법 시행규칙"),
      limit: z.number().int().min(1).max(20).default(10),
    }, true);

  reg("tax_list_form_guides", "list_form_guides", "guide",
    "원천세 서식의 작성 방법과 예시 자료 주소를 볼 때 씁니다. 예: '원천징수 신고서 작성 예시가 있나요?' 꼭 필요한 입력은 없습니다. 서식 번호(form_id)도 나옵니다. 칸마다 무엇을 적는지는 tax_get_form_field_tips로 봅니다. 내용을 확인하지 않은 주소이며 법적 근거가 아닙니다.",
    { form_id: z.string().max(60).optional().describe("선택. 서식 번호. 빼면 모두") });

  reg("tax_get_form_field_tips", "get_form_field_tips", "guide",
    "서식의 어느 칸에 무엇을 적는지 볼 때 씁니다. 원천징수 신고서, 반기별 납부 승인 신청서, 간이지급명세서만 됩니다. 예: '간이지급명세서의 귀속연도 칸에는 무엇을 적나요?' 꼭 필요한 입력: 서식 번호(form_id). 공식 작성 방법과 실무 요령을 섞지 마세요. 신고 전에 서식 원본을 확인하세요.",
    {
      form_id: z.string().min(1).max(60).describe("tax_list_form_guides 결과에 나온 서식 번호. 예: wh-payment-report"),
      code: z.string().max(80).optional().describe("선택. 서식에 적힌 칸 번호나 기호"),
      query: z.string().max(100).optional().describe("선택. 칸 이름이나 설명에 들어 있는 낱말"),
      limit: z.number().int().min(1).max(50).default(20),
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
    text: z.string().max(20000).nullable().optional().describe("확인할 글"),
    citations: z.array(item).max(20).nullable().optional()
      .describe("확인할 조문이나 번호 목록. [{law_name, article}] 또는 [{number}], 20개까지"),
    as_of: z.string().regex(DATE, DATE_SHAPE).nullable().optional().describe("그날 시행되던 조문으로 확인할 날짜(YYYY-MM-DD)"),
    default_law_name: z.string().max(100).nullable().optional().describe("글에 법령 이름 없이 조 번호만 있을 때 쓸 법령 이름"),
  });
  optionalTool("tax_verify_citations", "verify_citations", "guide",
    "답변을 내보내기 전에 세법 조문과 해석, 심판, 판결 번호가 실제로 있는지 볼 때 씁니다. 예: '제가 쓴 답변에 나오는 조문이 실제로 있나요?' 꼭 필요한 입력: text에 글 또는 citations에 번호 목록. gate가 pass가 아니면 통과가 아닙니다. 번호만 보고 내용이 맞는지는 보지 않습니다. 법령 조회 인증키가 필요합니다. 이름이나 주민등록번호는 넣지 마세요.",
    citationsShape(CITATION), citationsShape(z.object({}).passthrough()));

  optionalTool("tax_get_interpretation", "get_tax_interpretation", "guide",
    "세법 해석, 판례, 심판 결정 한 건의 결론을 읽을 때 씁니다. 예: '이 국세청 해석의 결론은 무엇인가요?' 꼭 필요한 입력: source, tax_search_interpretations 결과의 read_id(id). 우리 경우에 맞는지는 판단하지 않습니다. 법령 조회 인증키가 필요합니다.",
    {
      source: z.enum(["nts_interpretation", "moef_interpretation", "mois_interpretation", "tribunal_decision", "precedent"])
        .describe("찾을 때 쓴 source"),
      id: z.string().regex(/^\d{1,20}$/, "숫자만 1자리에서 20자리까지 글로 넣으세요.").describe("결과의 read_id"),
    });

  const casesShape = {
    query: z.string().max(100).nullable().optional().describe("쟁점의 낱말"),
    article: z.string().max(60).nullable().optional().describe("예: 법인세법 제52조"),
    similar_to: z.string().regex(/^\d{1,12}$/, "찾은 결정의 번호를 숫자로 넣으세요.").nullable().optional().describe("결과의 id"),
    result: z.enum(["취소", "경정", "재조사", "기각", "각하"]).nullable().optional(),
    from_year: z.number().int().min(1970).max(2100).nullable().optional(),
  };
  optionalTool("tax_search_tribunal_cases", "search_tribunal_cases", "guide",
    "법인세 조세심판에서 비슷한 사례와 결과별 건수를 볼 때 씁니다. 예: '부당행위계산을 다툰 심판은 어떻게 끝났나요?' 꼭 필요한 입력: query, article, similar_to 가운데 하나. 공개된 결정만 센 것이라 이길 가능성을 뜻하지 않습니다. 회사 이름은 넣지 마세요.",
    casesShape, casesShape, false);

  const searchRulesShape = {
    query: z.string().min(1).max(200).describe("주제어. 예: 접대비 한도"),
    workflow_id: z.string().nullable().optional().describe("선택. 업무 번호. 넣으면 그 업무의 규칙만 봅니다."),
    as_of: z.string().regex(DATE, DATE_SHAPE).nullable().optional().describe("선택. 기준일(YYYY-MM-DD). 확인한 조문의 시행일보다 앞이면 알려 줍니다."),
    limit: z.number().int().min(1).max(10).default(4),
  };
  optionalTool("tax_search_rules", "search_rules", "guide",
    "주제어 하나로 세무 규칙만 짧게 찾을 때 씁니다. 예: '접대비 한도 규칙을 찾아 주세요.' 꼭 필요한 입력: 주제어(query). 조건, 예외, 근거 조문, 시행일을 나눠 줍니다. 못 찾아도 법에 정함이 없다는 뜻이 아닙니다. 우리 경우에 적용되는지는 판단하지 않습니다. 회사 이름이나 금액은 넣지 마세요.",
    searchRulesShape, searchRulesShape, false);

  optionalTool("tax_build_tax_calendar", "build_tax_calendar", "draft",
    "회사 조건에 맞춰 한 해의 국세, 지방세 기한 후보를 만들 때 씁니다. 예: '반기 납부 사업자의 내년 신고 일정을 만들어 주세요.' 꼭 필요한 입력: year, profile에 법인·개인 구분, 부가세 유형, 원천세 납부 주기. 휴업이나 폐업을 모르면 비워 두세요. 면제되는지는 판단하지 않습니다. 멈춤이나 정보 부족은 정상이 아닙니다. 이름이나 주민등록번호는 넣지 마세요. 세무사 검토 전 초안입니다.",
    {
      profile: z.object({}).passthrough().meta(inputMeta("tax_build_tax_calendar", "profile",
        "회사 조건. entity_type (corporation | individual), vat_type (general | simplified | exempt), withholding_cycle (none | monthly | semiannual)." +
        " 더 넣을 수 있는 칸: has_employees, has_daily_workers, pays_business_income, fiscal_year_end_month, vat_preliminary_notice," +
        " sincerity_confirmation, company_ref(내부 번호). has_closure_or_change_in_year는 그해 휴업, 폐업, 사업 변경이 있으면 true, 없다고 확인했으면 false이고, 모르면 뺍니다.")),
      year: z.number().int().min(2000).max(2100).describe("연도. 규칙이 없는 해는 멈춥니다."),
    });

  optionalTool("tax_prepare_vat_return_worksheet", "prepare_vat_return_worksheet", "draft",
    "부가세 예정신고나 확정신고 전에 매출과 매입을 신고서 칸별로 나눠 정리할 때 씁니다. 예: '카드로 산 비용은 신고서 어느 칸에 넣나요?' 꼭 필요한 입력: request에 기준일, 신고 기간, 사업자 구분, 매출·매입 내역. 낼 세액은 초안일 뿐이며 제출하지 않습니다. 멈춤이나 정보 부족은 정상이 아닙니다. 이름이나 주민등록번호는 넣지 마세요. 세무사 검토 전 초안입니다.",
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

  optionalTool("tax_check_investment_credit", "check_investment_credit", "draft",
    "통합투자세액공제(조세특례제한법 제24조) 요건과 기본공제액을 하나씩 점검할 때 씁니다. 예: '새로 산 기계로 투자세액공제를 받을 수 있나요?' 꼭 필요한 입력은 없습니다. 모르는 값은 비우고, 답에 있는 다음 물음을 사용자에게 물어 다시 부릅니다. 추가공제와 사후관리 추징액은 계산하지 않습니다. 이름이나 주민등록번호는 넣지 마세요. 전문가 검토 전입니다.",
    INVESTMENT_CREDIT_SHAPE, INVESTMENT_CREDIT_SHAPE, false);

  // One tool per kind of answer; a new subject is a new `topic`, not a new tool. The domain says which facts a topic takes.
  const facts = z.record(z.string(), z.unknown()).nullable().optional()
    .describe("칸 이름과 값. 비우면 물을 칸이 나옵니다. 고르는 값, 날짜(YYYY-MM-DD), 원 단위 금액만 넣습니다.");
  const calculateShape = {
    topic: z.enum(["entertainment", "depreciation", "bad_debt_allowance", "donation", "retirement", "loss_carryforward",
      "tax_deadline", "unlisted_stock_value", "estate_gift_filing"])
      .describe("접대비, 감가상각, 대손충당금, 기부금, 퇴직급여, 이월결손금, 불복·경정청구 기한, 비상장주식 평가, 상속·증여세 신고기한"),
    facts,
  };
  optionalTool("tax_calculate_tax", "calculate_tax", "draft",
    "법인세 세무조정 한도, 불복 기한, 비상장주식 가액을 조문의 산식대로 계산할 때 씁니다. 예: '중소기업의 올해 접대비 한도는 얼마인가요?' 꼭 필요한 입력: 주제(topic). 주제만 넣으면 물을 값이 나오고, 사용자에게 물어 facts에 채워 다시 부릅니다. 모르는 값은 지어내지 말고 비우세요. 이름이나 주민등록번호는 넣지 마세요. 전문가 검토 전입니다.",
    calculateShape, calculateShape, false);
  const requirementsShape = {
    topic: z.enum(["bad_debt_write_off", "rnd_credit", "employment_credit", "employment_credit_followup", "startup_reduction",
      "credit_asset_disposal", "amended_claim", "tax_appeal", "pre_assessment_review", "tax_audit_procedure",
      "stock_valuation_method", "business_succession_deduction", "business_succession_followup",
      "business_succession_gift", "business_succession_gift_followup", "public_interest_corporation"])
      .describe("대손금, 연구개발 공제, 고용 공제(followup=사후관리), 창업 감면, 공제자산 처분, 경정청구, 불복, 과세전적부심사, 세무조사, 주식 평가방법, 가업상속공제, 가업승계 증여특례, 공익법인"),
    facts,
  };
  optionalTool("tax_check_tax_requirements", "check_tax_requirements", "draft",
    "세법 요건을 하나씩 충족, 미충족, 모름으로 점검할 때 씁니다. 예: '받지 못한 외상값을 대손금으로 넣을 수 있나요?' 꼭 필요한 입력: 주제(topic). 주제만 넣으면 물을 값이 나오고, 사용자에게 물어 facts에 채워 다시 부릅니다. 모름이 있으면 결론을 내지 않습니다. 이름이나 주민등록번호는 넣지 마세요. 전문가 검토 전입니다.",
    requirementsShape, requirementsShape, false);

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
