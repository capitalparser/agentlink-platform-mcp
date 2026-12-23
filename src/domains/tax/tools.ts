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
import type { ToolContract } from "../discovery.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { registerInvoiceTools } from "./invoice-tools.js";

// domain-tax 709ccd8 (Core 0.11.4): person IDs are strict, and answers carry result_state.
// domain-tax db38794 (Core 0.11.5): name-plus-digit IDs are refused, word prefixes and random uuids pass, and a py-
// payroll reference is refused when its digits read as a resident-registration or phone number.
// domain-tax 2b6faab (Core 0.11.6): the payroll-reference digit check moved to Core; 13 joined digits are refused.
const PERSON_IDS =
  " payee_id and recipient_id are opaque person IDs: a letter prefix and a number (r-001, p1, E001, recipient-1), a letter" +
  " prefix with 8+ hex characters that include a digit (py-e545e86321bae63b, ab-1f3e9c2d) or a random uuid. A romanised" +
  " name, also with digits (HONG-GILDONG, kim_cheolsu, GILDONG7, hongkd01, emp-kim-01), a bare word (A, person-a) and a" +
  " run of nine or more digits return invalid_input without the value. A py-<16 hex> payroll reference may hold a long" +
  " digit run but is refused when its digits read as a resident-registration or phone number (py-9001011234567abc);" +
  " since domain-tax 2b6faab (Core 0.11.6) exactly 13 joined digits are refused even when they are not a real date" +
  " (py-6209316237963525).";
// domain-tax 8388670: business income paid from 2027-01-01 needs a rate category, and only general is computed (2%).
const BUSINESS_RATE =
  " Business income paid from 2027-01-01 needs business_rate_category; send general only when the user confirmed it," +
  " never guess, else ask. The payment date sets the rate.";
const ANSWER_STATE =
  " The answer carries result_state: read it before answer_status. While facts are open it is needs_information; a" +
  " stopped check reads stopped, with stop_kind update_pending (rules or the tool's date window must be updated first)" +
  " or source_unavailable (an official-text lookup failed) when every stop has that cause. None of these reads ok.";

// Every tax tool ends with this line. Shared rules live in docs/TAX_DOMAIN_BRIDGE.md, not in each description:
// tests/consumer/description-budget.test.mjs fails when the tool list grows back.
const NOTICE =
  " 결과는 세무사 검토 전 초안이며 신고·납부를 대신하지 않습니다. 이름이나 주민등록번호는 넣지 마세요.";
// Withholding calculation scope, only for the two tools that return those calculations.
const CALCULATION_NOTICE =
  " Results are review drafts. Per-payment withholding calculations are limited to explicitly selected business_lecture, other_lecture, business_personal_service, and other_personal_service profiles when complete user facts and matched current-law evidence are available; whole-matter applicability remains not_determined. The other_personal_service profile covers only three user-confirmed temporary payment types: manuscript_fee is 원고료 paid to the original author of a qualifying creative work under Article 21(1)(15)(a), not an 인세 royalty under (b) or a creative-work sale or other consideration under (c); expert_advisory is temporary paid use of professional knowledge or special skill under Article 21(1)(19)(c), excluding services under (15)–(17) and receipts of a professional practice or continuing business; broadcast_commentary is temporary explanation, enlightenment, or acting judging through radio, television, or analogous broadcasting media under Article 21(1)(19)(b), not generic committee judging, online content, performances, or consulting. For all three, the user must assert that the receipt is outside the other listed income types, professional-practice or continuing-business revenue, royalties, license fees, rights transfers or use, and inseparable mixed consideration; a one-off payment does not establish that classification. For the supported OTHER profiles, the statute permits actual necessary expenses above the 60% standard allowance, including an amount above gross. The calculator can use a user-supplied whole-won total only when the user confirms that it corresponds to this payment's current-period receipts, is ordinary and deductible, exceeds the 60% standard amount, is supported by records the payer can ascertain, and is within the existing 1,000,000,000,000,000-won input limit. This is an unverified user assertion: the calculator has not inspected or authenticated records and does not resolve allocation, depreciation, statutory limits, timing, duplication, or reimbursement questions. Computed actual rows use expense_method=actual, place the total in expense_amount, set expense_rate to null, and report any amount above gross separately as expense_excess_amount. When the signed payment-level OTHER difference is negative, the result keeps that negative value in income_amount, uses a zero withholding base and zero withholding for that payment, and leaves net_payment at gross. This payment-level calculation does not compute annual OTHER-income netting, cross-income offsets, loss carryforward, or refunds, and does not decide eligibility for them. The user-provided classifications remain unverified. The personal-service profile covers only these explicitly selected continuing independent services: authorship (저술 용역), artwork_design (도안 용역), illustration (삽화 용역), composition (작곡 용역), voice_acting (성우 용역), entertainment_direction (연예에 관한 연출 용역), entertainment_filming (연예에 관한 촬영 용역), proofreading (교정 용역), translation (번역 용역), and shorthand (속기 용역). Facts and calculations remain pending review, and no filing decision or submission is issued." +
  " (결과는 검토용 초안입니다. 지급별 원천징수 계산은 business_lecture, other_lecture, business_personal_service, other_personal_service 중 명시적으로 선택한 유형에 필요한 사용자 사실이 모두 제공되고 현행 법령 근거가 대조된 경우에만 제공합니다. other_personal_service는 사용자가 조건 충족을 확인한 세 가지 일시적 지급만 다룹니다. manuscript_fee는 소득세법 제21조 제1항 제15호 가목의 창작품 원작자 원고료이며 나목 인세나 다목 창작품 판매·그 밖의 대가가 아닙니다. expert_advisory는 같은 법 제21조 제1항 제19호 다목의 전문지식·특별기능을 활용한 일시적 유상 용역이며 제15호부터 제17호까지의 용역이나 전문직업·계속 사업의 수입이 아닙니다. broadcast_commentary는 제19호 나목의 라디오·텔레비전 또는 유사 방송 매체를 통한 일시적 해설·계몽·연기 심사이며 일반 위원회 심사, 온라인 콘텐츠, 공연, 자문을 뜻하지 않습니다. 세 유형 모두 이자·배당·사업·근로·연금·퇴직·양도소득, 전문직업·계속 사업 수입, 인세·권리 사용료·라이선스·권리 이전 대가 또는 불가분 혼합 대가가 아니라고 사용자가 확인해야 합니다. 일회 지급만으로 그 분류가 확정되지 않습니다. 지원하는 기타소득 유형은 법령상 60% 표준 필요경비를 넘는 실제 필요경비도 반영할 수 있으며 총수입금액보다 큰 금액도 기존 1,000,000,000,000,000원 상한 내에서 입력할 수 있습니다. 사용자가 이번 지급의 해당 과세기간 수입에 대응하는 통상적·공제 가능한 필요경비 총액(원 단위 정수)을 확인하고 지급자가 대응 금액을 확인할 수 있는 기록을 보유한 경우에만 계산합니다. 이는 검증되지 않은 사용자 진술이며 기록을 확인하거나 인증하지 않습니다. 배분, 감가상각, 법정 한도, 시기, 중복 공제 또는 환급·제3자 부담 여부는 별도 검토가 필요합니다. 계산된 actual 행은 expense_method=actual로 표시하고 expense_amount에 총액을 담으며 expense_rate는 null로 두고, 총수입금액 초과분은 expense_excess_amount에 별도로 담습니다. 실제 필요경비가 지급액보다 큰 경우 지급 건별 기타소득 차액만 음수 income_amount로 표시하고 원천징수 계산용 과세표준과 해당 지급의 원천징수는 0원이며 순지급액은 지급액으로 유지합니다. 이 지급별 결과는 연간 기타소득 상계, 다른 소득과의 상계, 결손금 이월 또는 환급을 계산하지 않으며 그 자격을 결정하지 않습니다. 사용자의 분류 확인은 검증되지 않았습니다. business_personal_service는 계속적·독립적으로 제공하는 저술 용역·도안 용역·삽화 용역·작곡 용역·성우 용역·연예에 관한 연출 용역·연예에 관한 촬영 용역·교정 용역·번역 용역·속기 용역만 다룹니다. 전체 사안의 적용 여부는 not_determined로 유지되며 사실과 계산은 검토 대기 중이고 신고 판단이나 제출을 대행하지 않습니다.)";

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
    description: string,
    shape: z.ZodRawShape,
    openWorld = false,
    optionalShape: z.ZodRawShape = {},
    notice = NOTICE,
  ) => {
    const publicShape = { ...shape, ...optionalShape };
    const handle = server.tool(name, description + notice, publicShape, annotations(openWorld), async (args) => {
      const result = await client.callToolResult(domainTool, args as Record<string, unknown>);
      if (domainTool === "answer_practitioner_question") {
        const projected = projectPractitionerResult(result, contracts);
        return { ...projected, ...(isBridgeError(projected.structuredContent) ? { isError: true } : {}) };
      }
      return { ...result, ...(isBridgeError(result.structuredContent) ? { isError: true } : {}) };
    });
    handle.disable();
    handles.push(handle);
    const optionalKeys = Object.keys(optionalShape);
    contracts.push({
      publicName: name,
      domainName: domainTool,
      inputSchema: toJsonSchemaCompat(z.object(shape), { pipeStrategy: "input" }),
      ...(optionalKeys.length ? {
        optionalInputSchemas: Object.fromEntries(optionalKeys.map((key) => [key,
          toJsonSchemaCompat(z.object({ ...shape, [key]: optionalShape[key] }), { pipeStrategy: "input" })])),
      } : {}),
    });
  };

  reg("tax_route_question", "route_tax_question",
    "Find possible tax workflows from a question using a closed keyword registry. Candidates require user confirmation; this is not legal or semantic classification (질문에서 키워드 기준 세무 업무 후보를 찾습니다. 후보는 사용자가 확인해야 하며 법률·의미 분류가 아닙니다).",
    { question: z.string().max(500).describe("Tax preparation question, at most 500 characters (세무 준비 질문, 최대 500자)") });

  reg("tax_health", "health",
    "Show tax-domain health and credential-presence booleans only. Credential presence does not prove authorization or successful provider access (세무 도메인 상태와 자격증명 존재 여부만 표시합니다. 자격증명 존재가 인증·제공처 조회 성공을 뜻하지 않습니다).",
    {});

  reg("tax_list_workflows", "list_tax_workflows",
    "List the tax sub-workflows and their implementation status (세무 하위 업무와 구현 상태 목록).", {});

  reg("tax_get_workflow_contract", "get_workflow_contract",
    "Get required facts, roles and status contract of a workflow (업무의 필요 사실·역할·상태 계약).",
    { workflow_id: z.string().describe("Workflow id (업무 ID)") });

  reg("tax_get_automation_offer", "get_automation_offer",
    "Get automation offers separately from legal content (법률 내용과 분리된 자동화 안내 조회).",
    { workflow_id: z.string().max(80).optional() });

  reg("tax_plan_work", "plan_tax_work",
    "Plan tax work from a TaxMatter: questions, evidence, deadline candidates, unresolved items, and scoped draft withholding calculations for the supported lecture, continuing personal-service, or three temporary other-personal-service types when required facts and current-law evidence are complete. OTHER profiles can use a user-supplied actual-expense total above the 60% standard, including above gross within the input limit, when actual_expense_amount and actual_expense_scope_confirmed are provided, both unverified. Above-gross payments show zero withholding, without annual netting, offsets, carryforward, or refunds." + BUSINESS_RATE + PERSON_IDS + " (TaxMatter 업무 계획·질문·근거·기한 후보·미해결 항목 및 요건 충족 시 두 강의 유형, 열 가지 계속적 인적용역 또는 세 가지 한정된 일시적 기타 인적용역의 지급별 원천징수 계산 초안. 기타소득 실제 필요경비는 60% 표준액이나 총수입금액을 넘어도 상한 내에서 actual_expense_amount와 actual_expense_scope_confirmed를 모두 제공하면 계산하며 진술·증빙은 검증하지 않습니다. 초과 지급의 원천징수는 0원이며 연간 합산·상계·이월·환급은 계산하지 않습니다. 2027-01-01 이후 지급하는 사업소득은 세율 구분이 필요하며, general은 사용자가 확인한 때만 넣고 짐작하지 말고 물으세요. 세율은 지급일 기준입니다).",
    {
      matter: z.object({}).passthrough().describe("TaxMatter object (matter_id, workflow_id, as_of, taxpayer, facts)"),
      include_evidence: z.boolean().optional().describe("Attach current law text, official form links and evidence candidates from law.go.kr; selected lecture, personal-service, and other_personal_service calculations require matched current-law evidence (default true, 현행 법령 본문·서식 원본·근거 후보 첨부; 선택한 강의·인적용역 계산은 현행 법령 대조 필요)"),
      include_filling_guide: z.boolean().optional().describe("Attach a draft filling guide mapping payments to form fields; not a tax computation (default true, 작성 안내 초안 첨부)"),
    }, true, {
      include_calc_crosscheck: z.boolean().optional().describe("Compare per-payment national tax of calculation candidates against an operator-configured external calculator MCP and attach calculation_crosscheck; rows stay unverified when it is not configured. Needs a tax domain server that supports it; true on an older server returns TAX_DOMAIN_OPTION_UNSUPPORTED. calculation_crosscheck.status is ok only when every compared row matches: needs_information when a row differs, partial when a row is unverified, not_found when nothing was compared, disabled when no calculator is configured. It never changes the calculation rows or the work status (default false, 외부 계산기 교차검증 첨부, 모든 행이 일치할 때만 ok)"),
    }, CALCULATION_NOTICE);

  reg("tax_create_draft_bundle", "create_tax_draft_bundle",
    "Create an offline, response-only review bundle from explicitly supplied VAT purchase rows, corporate ledger/return rows, user-paired income source and ledger rows with collected expense and prepaid-tax amounts, or existing withholding payment facts. Returns pending JSON and CSV workpapers with traceable input values; income amounts are not aggregated across sources or used for tax computation. It does not fetch sources, decide tax treatment, calculate filing liability, persist artifacts, or file." + PERSON_IDS + " (사용자가 명시적으로 제공한 부가세 매입 행·법인 장부/신고 행·대응 관계를 사용자가 지정한 소득 자료와 장부 행 및 수집 경비·기납부세액 또는 기존 원천징수 지급 사실로 오프라인 검토용 번들을 생성합니다. 추적 가능한 입력 값이 포함된 검토 대기 JSON·CSV 작업표를 반환합니다. 소득 금액을 자료 간 합산하거나 세액 계산에 사용하지 않으며 자료 조회, 세무 판단, 신고세액 계산, 저장 또는 신고는 수행하지 않습니다).",
    {
      matter: z.object({}).passthrough().describe("TaxMatter object used to validate the workflow, period, facts, and evidence references"),
      draft: z.object({}).passthrough().describe("Versioned tax-draft-input.v1 object containing explicit rows or an empty withholding row list"),
    });

  reg("tax_answer_practitioner_question", "answer_practitioner_question",
    "Answer a practitioner question using the common practitioner packet. It may project scoped draft withholding calculations for the supported lecture profiles, ten explicitly listed continuing personal-service subtypes, and three user-confirmed temporary other_personal_service types only when complete facts and matched current-law evidence are available. Supported OTHER profiles may use a user-supplied actual_expense_amount above the 60% standard, including above gross within the existing limit, only with actual_expense_scope_confirmed; neither the assertion nor supporting records are verified. Above-gross output preserves signed payment-level income and separate expense_excess_amount, applies zero withholding to that payment, and does not compute annual netting, offsets, carryforward, or refunds. The final decision is not issued." + ANSWER_STATE + PERSON_IDS,
    {
      matter: z.object({}).passthrough().describe("TaxMatter object"),
      question: z.string().max(500).nullable().optional(),
      conversation_state: z.object({}).passthrough().nullable().optional(),
      include_evidence: z.boolean().optional().describe("Opt in to current law text and unreviewed interpretation evidence; selected lecture, personal-service, and other_personal_service calculations require matched current-law evidence (default false, 현행 법령 본문·미검토 해석 후보 조회; 선택한 강의·인적용역 계산은 현행 법령 대조 필요)"),
    }, true, {}, CALCULATION_NOTICE);

  reg("tax_export_rule_cards", "export_rule_cards",
    "Export common rule cards or the separate practice_signal registry.",
    {
      layer: z.enum(["rules", "practice"]).default("rules"),
      workflow_id: z.string().max(80).nullable().optional(),
    });

  reg("tax_list_rule_cards", "list_rule_cards",
    "List rule cards of a workflow with verification status (업무의 규칙 카드와 원문 대조 상태).",
    { workflow_id: z.string().describe("Workflow id (업무 ID)") });

  reg("tax_search_law", "search_tax_law",
    "Search law.go.kr for statutes, administrative rules or interpretations; candidates only (법령·행정규칙·해석례 검색, 후보일 뿐).",
    {
      query: z.string().min(1).max(200).describe("Search query (검색어)"),
      target: z.enum(["law", "admrul", "expc"]).default("law").describe("law | admrul | expc"),
      limit: z.number().int().min(1).max(20).default(10).describe("Max results (1-20)"),
    }, true);

  reg("tax_get_law_article", "get_law_article",
    "Fetch current official text for one statute article. Optional lookup_basis selects promulgation or effective wording; when omitted, the child keeps its promulgation default. Effective lookup requires an explicit numeric law_id. This does not establish historical wording, applicability, or completed text verification (법령 조문 본문 조회. lookup_basis는 공포 또는 시행 기준을 선택하며 생략 시 하위 도구의 공포 기준 기본값을 유지합니다. 시행 기준 조회에는 숫자 법령 ID가 필요합니다. 과거 문구·적용 여부·원문 대조 완료를 확정하지 않음).",
    {
      law_name: z.string().min(1).max(100).describe("Law name (법령명)"),
      article: z.string().min(1).max(20).describe("Article locator (조문 위치)"),
      law_id: z.string().max(10).nullable().optional().describe("Optional law ID from tax_search_law (법령 ID)"),
      lookup_basis: z.enum(["promulgation", "effective"]).optional()
        .describe("Optional lookup basis; omitted preserves the child default (promulgation). effective requires a numeric law_id (조회 기준, 생략 시 하위 도구의 공포 기준 기본값 유지; 시행 기준에는 숫자 법령 ID 필요)"),
    }, true, {
      as_of: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional()
        .describe("Reference date YYYY-MM-DD; selects the version in force on that date and takes precedence over lookup_basis. Needs a tax domain server that supports it, otherwise TAX_DOMAIN_OPTION_UNSUPPORTED (기준일, 그날 시행본 조회)"),
      include_addenda: z.boolean().optional()
        .describe("Attach addenda (부칙) excerpts that mention this article in the selected version; defaults to today when as_of is omitted. Needs a tax domain server that supports it. When no addendum mentions the article the top-level status is partial (addenda.status not_found: none found, not a confirmation that none applies); when the addenda lookup fails it is stopped (addenda.status error). Read parts_status and result_state (부칙 발췌 첨부, 기본 false. 부칙 0건은 partial, 조회 실패는 stopped)"),
    });

  reg("tax_check_business_status", "check_business_status",
    "Check NTS business registration status (국세청 사업자등록 상태 조회: 계속/휴업/폐업).",
    { b_nos: z.array(z.string()).min(1).max(100).describe("Business numbers (사업자등록번호 목록)") }, true);

  reg("tax_list_practice_cards", "list_practice_cards",
    "List practice cards (unverified practitioner signals) of a workflow, optionally filtered by topic (업무의 실무 카드, 미검증 실무 신호).",
    {
      workflow_id: z.string().describe("Workflow id (업무 ID)"),
      topic_query: z.string().max(100).optional().describe("Substring filter (주제 부분 문자열 필터)"),
    });

  reg("tax_list_holidays", "list_holidays",
    "List public holidays of a year from KASI (해당 연도 공휴일·대체공휴일 목록).",
    { year: z.number().int().min(1900).max(2100).describe("Year (1900-2100)") }, true);

  reg("tax_get_schedule", "get_tax_schedule",
    "NTS tax calendar entries of a year; deadline candidates only (국세청 세무일정, 기한 후보일 뿐).",
    {
      year: z.number().int().min(2000).max(2100).describe("Year (2000-2100)"),
      query: z.string().max(100).optional().describe("Substring of title/note (세무내용·비고 필터)"),
      month: z.number().int().min(1).max(12).optional().describe("Month filter (1-12)"),
      limit: z.number().int().min(1).max(300).default(100).describe("Max entries (1-300)"),
    }, true);

  reg("tax_find_office", "find_tax_office",
    "Find candidate tax offices by office name or district (세무서명·관할구역으로 관할 세무서 후보 검색).",
    { query: z.string().min(1).max(100).describe("Office name or district (세무서명 또는 관할구역)") }, true);

  reg("tax_search_interpretations", "search_tax_interpretations",
    "Search tax interpretation sources: NTS/MOEF/MOIS interpretations, tribunal decisions, precedents, administrative rules; candidates only (세법 해석·재결·판례 검색, 후보일 뿐).",
    {
      query: z.string().min(1).max(200).describe("Search query (검색어)"),
      source: z.enum([
        "nts_interpretation", "moef_interpretation", "mois_interpretation",
        "tribunal_decision", "precedent", "admin_rule",
      ]).default("nts_interpretation").describe("Interpretation source (해석 출처)"),
      limit: z.number().int().min(1).max(20).default(10).describe("Max results (1-20)"),
    }, true);

  reg("tax_get_tribunal_decision", "get_tribunal_decision",
    "Get a tax tribunal decision detail by id from tax_search_interpretations source=tribunal_decision (조세심판원 재결례 상세).",
    { id: z.string().regex(/^\d{1,12}$/).describe("Decision id (재결례 일련번호)") }, true);

  reg("tax_search_forms", "search_tax_forms",
    "Search law.go.kr appendices/forms (licbyl) for official form source HWP/PDF links; not filling guidance (법령정보센터 별표·서식 검색, 서식 원본 링크).",
    {
      query: z.string().min(1).max(100).describe("Form name query (별표·서식명 검색어)"),
      law_name: z.string().optional().describe("Exact related law name filter, e.g. 소득세법 시행규칙 (관련법령명 정확 일치)"),
      limit: z.number().int().min(1).max(20).default(10).describe("Max results (1-20)"),
    }, true);

  reg("tax_list_form_guides", "list_form_guides",
    "List form filling guides and examples from the registry; links only, content unverified, not legal basis (서식 작성요령·예시 자료 목록).",
    { form_id: z.string().max(60).optional().describe("Form id; omit for all (서식 ID, 생략 시 전체)") });

  reg("tax_get_form_field_tips", "get_form_field_tips",
    "Get per-field tips of a form in three labeled layers: official instruction, practice signal, guide; do not mix layers (서식 칸별 작성 tips 3계층).",
    {
      form_id: z.string().min(1).max(60).describe("Form id (서식 ID)"),
      code: z.string().max(80).optional().describe("Field key, code (A25) or circled number (칸 key·코드·원문자)"),
      query: z.string().max(100).optional().describe("Substring of label/instruction (라벨·작성방법 필터)"),
      limit: z.number().int().min(1).max(50).default(20).describe("Max tips (1-50)"),
    });

  // Optional tools: each is enabled only when the connected tax domain server advertises it with a
  // compatible schema and the exact read-only, open-world annotations. Older children keep working without them.
  const optionalAnnotations = annotations(true);
  const optionalContracts: ToolContract[] = [];
  const optionalHandles: RegisteredTool[] = [];
  const optionalTool = (name: string, domainTool: string, description: string, shape: z.ZodRawShape) => {
    const handle = server.tool(name, description + NOTICE, shape, optionalAnnotations, async (args) => {
      const result = await client.callToolResult(domainTool, args as Record<string, unknown>);
      return { ...result, ...(isBridgeError(result.structuredContent) ? { isError: true } : {}) };
    });
    handle.disable();
    optionalHandles.push(handle);
    optionalContracts.push({
      publicName: name,
      domainName: domainTool,
      inputSchema: toJsonSchemaCompat(z.object(shape), { pipeStrategy: "input" }),
      optional: true,
      expectedAnnotations: optionalAnnotations,
    });
  };

  optionalTool("tax_verify_citations", "verify_citations",
    "Citation gate: check that statute articles and NTS/tribunal/court document numbers in an answer draft or explicit citations exist on law.go.kr before exporting them. evidence is confirmed (원문 확인) or unlinked (원문 미연결); when gate is not pass, fix or drop the citation. The top-level status is ok only when gate is pass: blocked reads needs_information, incomplete reads partial and no citations found reads not_found, none of which means the citations are fine. Checks existence only, not content or applicability (인용 검증 게이트, 번호 실존만 확인. status는 gate가 pass일 때만 ok).",
    {
      text: z.string().max(20000).nullable().optional().describe("Answer draft whose statute articles and ruling/decision numbers are checked, at most 20000 characters (검증할 답변 초안)"),
      citations: z.array(z.object({}).passthrough()).max(20).nullable().optional()
        .describe("Explicit citations: [{law_name, article}] or [{number}], at most 20 (명시 인용 목록)"),
      as_of: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().describe("Check articles in the version in force on YYYY-MM-DD (기준일)"),
      default_law_name: z.string().max(100).nullable().optional().describe("Law name for bare article references (법령명 생략 조문의 기본 법령명)"),
    });

  optionalTool("tax_build_tax_calendar", "build_tax_calendar",
    "Company tax calendar: from a company profile (entity_type corporation|individual, vat_type general|simplified|exempt, withholding_cycle none|monthly|semiannual, has_employees, has_daily_workers, pays_business_income, fiscal_year_end_month, vat_preliminary_notice, sincerity_confirmation, has_closure_or_change_in_year, optional opaque company_ref; no names or registration numbers) list the year's withholding, VAT, corporate or income tax, local tax and statement deadline candidates, rolled over weekends and holidays. has_closure_or_change_in_year is the user's answer about a suspension, closure, fiscal-year change or VAT-type switch in that year: true = yes, there was one (the calendar does not reflect it, so a question asking for the change and its date stays open); false = no, the user checked (that confirmation question closes); omit when unknown (the question stays open). Do not send false for 'not sure yet'. Deadline candidates are the same in all three cases. Deadline figures come from a human-checked rule file; years it does not cover return status=stopped. status is needs_information while any confirmation question is open or holiday data is missing. Candidates only: applicability and exemptions are not decided (회사별 세무 달력: 기한 후보 목록, 적용·면제 판단 없음, 규칙 파일 밖 연도는 중단. has_closure_or_change_in_year — true: 올해 휴업·폐업·사업 변경 있음 / false: 없음(확인함) / 생략: 모름, 확인 질문이 열림).",
    {
      profile: z.object({}).passthrough().describe("Company profile with opaque ids only; include has_closure_or_change_in_year (true/false) when known (회사 조건, 불투명 ID만; 휴업·폐업·변경 여부를 알면 has_closure_or_change_in_year를 넣음)"),
      year: z.number().int().min(2000).max(2100).describe("Year (2000-2100)"),
    });

  optionalTool("tax_prepare_vat_return_worksheet", "prepare_vat_return_worksheet",
    "VAT return worksheet for preliminary or final filing: maps reconciled sales/purchase rows (opaque row_ref, counterparty_ref) to the general-taxpayer VAT return boxes (1)-(17), card purchases (41)(42) and non-deductible (50); separates card purchases, lists non-deductible candidates and open questions, an evidence checklist, and the period's deadline candidates from the company tax calendar. request.schema_version is tax-vat-return-worksheet-input.v1. Each request.evidence item takes true/false, a status string or {status, value}: only true, 'provided' or 'verified' counts as held; 'missing', 'unverified', 'conflict', 'unknown', 'not_applicable', false and null leave a document request open, so the result is not ok; numbers (0, 1) and unknown strings are rejected as invalid_evidence. In {status, value}, value may only be true or false: a numeric or string value, or 'provided'/'verified' with value false, is invalid_evidence. Box amounts only add user values: no tax payable, penalty or bad-debt computation. Only user-marked rows enter non-deductible boxes; tool-found signals stay candidates. decision_use_allowed and submission_ready are always false; years outside the form map return status=stopped (부가세 신고서 칸 매핑 작업표, 불공제 후보·카드매입 분리, 세액 계산·제출 없음).",
    {
      request: z.object({}).passthrough().describe("Worksheet request (작업표 입력, tax-vat-return-worksheet-input.v1)"),
    });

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
