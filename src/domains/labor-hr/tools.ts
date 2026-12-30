/**
 * labor_* tools: read-only labor-hr workpapers forwarded to the labor-hr domain server.
 * Not bridged: extract_payroll_facts (raw ledger input; the child runs with --no-ledger-input) and
 * build_payroll_facts (needs a job and reviewed facts that exist only in a direct local session).
 * draft_employment_contract, build_onboarding_offboarding_checklist and draft_pay_statements are optional:
 * they take already reviewed facts (never a ledger file) and appear only when the child lists them exactly.
 * search_rules is optional too: it takes a topic and no facts about a person.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { inputMeta } from "../input-examples.js";
import { LABOR_HR_DOMAIN_SPEC, type LaborHrDomainClientLike } from "./bridge.js";
import { exampleObject, registerStdioDomainTools, wellFormed, type RegisteredStdioTools, type StdioToolDefinition } from "../stdio/tools.js";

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

// Descriptions follow one frame: when to use it, an example question, the inputs it needs, what it does not do.
// Longer rules (reference shapes, free-text lines, result states) live in docs/LABOR_HR_DOMAIN_BRIDGE.md.
const REF = " 직원은 이름 대신 py-나 ee- 뒤에 a-f와 숫자로 16자를 붙인 가명 번호로 적습니다.";
const PAY_DOCUMENT = "검토를 마친 급여 지급 자료(payroll-payment-facts.v2). review_basis는 사람이 확인한 자료일 때만 예시처럼 적고, 확인 전이면 이 도구를 부르지 마세요. lines에 직원별 지급 내역이 들어갑니다." + REF;

/** The labor-hr domain fails without a reason on a date the calendar does not have, so it is refused here. */
const onCalendar = (value: string) => {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
};

const records = (min: number, max: number, description: string) =>
  z.array(z.record(z.string(), z.unknown())).min(min).max(max).describe(description);

export const LABOR_HR_TOOL_DEFINITIONS: readonly StdioToolDefinition[] = [
  { name: "health", kind: "guide", description:
    "인사노무 도구가 연결됐는지, 최저임금 같은 법정 숫자 자료를 쓸 수 있는지 볼 때 씁니다. 예: '인사노무 도구가 지금 켜져 있나요?' 입력은 없습니다. 급여나 계약 내용은 점검하지 않습니다. 할 수 있는 업무는 labor_list_labor_hr_workflows에서 봅니다.", shape: {} },
  { name: "list_labor_hr_workflows", kind: "guide", description:
    "인사노무 도구가 다루는 업무 목록과 각 업무가 어디까지 되는지 볼 때 씁니다. 예: '연차 관리도 도와줄 수 있나요?' 입력은 없습니다. labor_get_workflow_contract에 넣을 업무 번호도 여기서 찾습니다. 목록만 보여 주고 급여나 계약을 점검하지는 않습니다.", shape: {} },
  { name: "get_workflow_contract", kind: "guide", description:
    "인사노무 업무 하나를 시작하기 전에 어떤 사실을 모으고 무엇을 물어봐야 하는지 볼 때 씁니다. 예: '퇴직금을 계산하려면 어떤 자료가 필요한가요?' 꼭 필요한 입력: workflow_id(labor_list_labor_hr_workflows 결과에 나온 번호). 필요한 자료와 질문만 알려 주고 계산은 하지 않습니다.", shape: {
    workflow_id: z.string().min(1).max(80).describe("labor_list_labor_hr_workflows 결과의 업무 번호"),
  } },
  { name: "check_payroll_facts", kind: "draft", description:
    "정리해 둔 급여 지급 자료의 형식이 맞는지, 지급 건끼리 어긋나는 금액이 있는지 볼 때 씁니다. 예: '이번 달 급여 자료 합계가 맞나요?' 꼭 필요한 입력: document에 급여 지급 자료. 최저임금과 수당은 labor_review_pay_components로 봅니다. 급여대장 파일은 받지 않습니다. 이름이나 주민등록번호는 넣지 마세요. 0건은 정상이 아닙니다.", shape: {
    document: z.unknown().refine(documentWithinLimit, { error: ({ input }) => `${input === undefined ? "꼭 필요한 칸이 빠졌습니다. " : ""}급여 자료를 262,144바이트를 넘지 않는 JSON으로 넣으세요.` })
      .meta(inputMeta("labor_check_payroll_facts", "document", PAY_DOCUMENT + " v1 형식도 받으며 262,144바이트까지입니다.")),
  } },
  { name: "prepare_social_insurance_report", kind: "draft", description:
    "직원의 4대보험 취득 신고, 상실 신고, 연간 보수총액 신고에 적을 내용을 미리 정리할 때 씁니다. 예: '작년 보수총액 신고에 적을 금액을 정리해 주세요.' 꼭 필요한 입력: 신고 종류(report_kind), 검토를 마친 급여 자료(payment_facts). 취득과 상실은 날짜도 넣습니다. 보험료 계산과 신고는 하지 않습니다. 멈춤이나 정보 부족은 정상이 아닙니다. 사람 검토용 초안입니다. 이름이나 주민등록번호는 넣지 마세요.", shape: {
    report_kind: z.enum(["acquisition", "loss", "annual_remuneration"]).describe("acquisition(취득), loss(상실), annual_remuneration(연간 보수총액)"),
    payment_facts: exampleObject("labor_prepare_social_insurance_report", "payment_facts", PAY_DOCUMENT),
    events: records(0, 5000, "취득과 상실 날짜 목록. payee_ref, event_kind, event_date만 넣습니다.").default([]),
    report_year: z.number().int().min(2000).max(2100).nullable().default(null).describe("보수총액 신고의 대상 연도"),
  } },
  { name: "list_external_labor_sources", kind: "guide", description:
    "노동법 조문, 고용노동부 해석, 노동위원회 판정을 찾아볼 수 있는 바깥 서비스를 알고 싶을 때 씁니다. 예: '해고 관련 판정례는 어디서 찾나요?' 입력은 없습니다. 연결 방법만 알려 주고 직접 찾아 주지는 않습니다. 그 서비스에 급여 자료나 직원 정보를 보내지 마세요.", shape: {} },
  { name: "review_pay_components", kind: "draft", description:
    "직원별 한 달 급여가 최저임금에 못 미치는지, 연장·야간·휴일 수당이 덜 나갔는지 점검할 때 씁니다. 예: '3월 급여 2,156,879원이면 최저임금을 지킨 건가요?' 꼭 필요한 입력: 사업장 규모, 직원별 가명 번호, 월, 연장·야간·휴일 시간. 최저임금을 보려면 최저임금에 넣는 임금과 기준 시간, 수당을 보려면 통상시급과 지급한 수당도 넣습니다. 이름이나 주민등록번호는 넣지 마세요. 위반 여부는 판정하지 않습니다. 멈춤이나 정보 부족은 정상이 아닙니다. 사람 검토용 초안입니다.", shape: {
    workplace_size: z.enum(["five_or_more", "under_five", "unknown"]).describe("five_or_more(5인 이상), under_five(5인 미만), unknown(모름)"),
    workers: z.array(z.record(z.string(), z.unknown())).min(1).max(5000).meta(inputMeta("labor_review_pay_components", "workers",
      "직원 한 명의 한 달이 한 줄입니다. 꼭 필요한 칸: payee_ref, month, overtime_hours, night_hours, holiday_hours_within_8, holiday_hours_over_8(휴일 8시간 초과). 최저임금을 보려면 minimum_wage_included_pay_krw(최저임금에 넣는 임금)와 minimum_wage_hours_basis(월 기준시간)도 넣습니다. 숫자는 문자로 적고, 0은 정말 없을 때만 적습니다." + REF)),
    difference_tolerance_krw: z.string().regex(/^(0|[1-9][0-9]{0,4})$/, "0에서 99999까지의 숫자를 \"0\"처럼 글로 넣으세요.").default("0").describe("이 금액(원)까지의 차이는 넘어갑니다."),
  } },
  { name: "prepare_severance_leave_workpaper", kind: "draft", description:
    "퇴사하는 직원의 퇴직금과 남은 연차 수당을 어림하고, 이미 준 금액과 비교할 때 씁니다. 예: '2023년에 입사해 작년 말 퇴사한 직원의 퇴직금은 얼마인가요?' 꼭 필요한 입력: request에 직원 가명 번호, 입사일, 마지막 근무일, 마지막 석 달 임금, 상여, 연차수당, 주 15시간 여부, 출근율 80% 여부. 여부를 모르면 unknown. 멈춤이나 정보 부족은 정상이 아닙니다. 사람 검토용 초안입니다. 이름이나 주민등록번호는 넣지 마세요.", shape: {
    request: exampleObject("labor_prepare_severance_leave_workpaper", "request", "퇴직금과 연차 계산 내용. last_working_day는 마지막으로 일한 날이고, 퇴직일은 그다음 날로 봅니다. 금액은 문자로 적습니다. weekly_hours_15_or_more(주 15시간 이상)와 attendance_80_percent_each_year(해마다 출근율 80% 이상)는 그렇다고 확인했으면 yes, 확인하지 않았으면 unknown입니다. 상여와 연차수당의 0은 정말 없을 때만 적습니다." + REF),
  } },
  { name: "prepare_labor_audit_workpaper", kind: "draft", description:
    "결산이나 감사 때 재직 직원 전체의 퇴직금 추계액, 못 준 임금, 남은 연차 금액을 장부 잔액과 비교할 때 씁니다. 예: '기말에 미지급 급여가 장부와 맞나요?' 꼭 필요한 입력: request에 기준일, 퇴직급여 제도, 직원별 가명 번호와 입사일, 장부 잔액(모르면 비움). 비교하려면 하루 임금, 못 준 임금, 남은 연차도 넣습니다. 퇴사자 한 명은 labor_prepare_severance_leave_workpaper를 씁니다. 멈춤이나 정보 부족은 정상이 아닙니다. 사람 검토용 초안입니다. 이름이나 주민등록번호는 넣지 마세요.", shape: {
    request: exampleObject("labor_prepare_labor_audit_workpaper", "request", "결산 점검 내용. 꼭 필요한 칸: as_of_date, plan_type, employees {payee_ref, start_date}, ledger. plan_type(퇴직급여 제도)은 severance_pay(퇴직금), defined_benefit(확정급여형), defined_contribution(확정기여형), mixed(섞임), unknown(모름) 중 하나. 직원의 basis_daily_wage_krw(하루 기준임금)는 문자로 적습니다. 모르면 빼세요. 그 직원은 추계에서 빠집니다. ledger(장부 잔액)는 모르면 {}로 둡니다. 모두 지금 퇴직한다고 보고 어림하며 보험수리 평가가 아닙니다." + REF),
  } },
  // Optional relays (labor-hr main bf4dab5 and later): shown only when the child lists them with the same schema and annotations.
  { name: "draft_employment_contract", kind: "draft", optional: true, description:
    "새 직원의 근로계약서 초안을 만들고, 빠진 조건과 최저임금보다 낮은 임금을 찾을 때 씁니다. 예: '주 5일 월급제 근로계약서를 만들어 주세요.' 꼭 필요한 입력: request에 직원 가명 번호, 고용 형태, 사업장 규모(five_or_more, under_five, 모르면 unknown). 입사일이 없으면 법정 기준 점검이 멈춥니다. 멈춤이나 정보 부족은 정상이 아닙니다. 사람 검토용 초안입니다. 이름이나 주민등록번호는 넣지 마세요.", shape: {
    request: exampleObject("labor_draft_employment_contract", "request", "계약 내용. workplace_size는 five_or_more(5인 이상), under_five(5인 미만), unknown(모름) 중 하나. 고용 형태(employment_type)는 사용자가 말한 것만 적습니다. regular는 기간을 정하지 않은 고용입니다. 다른 형태이거나 모르면 regular로 적지 말고, 값을 지어내지 말고 사용자에게 알리세요. 입사일(start_date)을 모르면 작성일(drafting_date)을 YYYY-MM-DD로 적습니다. 자유롭게 적는 칸(calculation_method, other_terms)의 날짜는 2026-12-22, 금액은 1,200,000처럼 적습니다. 연락처와 계좌번호는 넣지 않습니다." + REF),
  } },
  { name: "build_onboarding_offboarding_checklist", kind: "draft", optional: true, description:
    "직원 한 명이 입사하거나 퇴사할 때 회사가 할 일, 기한 후보, 받을 서류를 목록으로 만들 때 씁니다. 예: '퇴사 처리할 때 무엇을 빠뜨리면 안 되나요?' 꼭 필요한 입력: request에 입사·퇴사 구분, 직원 가명 번호, 고용 형태, 날짜. 기한은 공휴일을 반영하기 전입니다. 신고를 대신하지 않습니다. 멈춤이나 정보 부족은 정상이 아닙니다. 사람 검토용 초안입니다. 이름이나 주민등록번호는 넣지 마세요.", shape: {
    request: exampleObject("labor_build_onboarding_offboarding_checklist", "request", "입퇴사 내용. kind는 onboarding(입사) 또는 offboarding(퇴사). 날짜(event_date)는 입사일 또는 마지막 근무일입니다. 고용 형태(employment_type)는 사용자가 말한 것만 적습니다. regular는 기간을 정하지 않은 고용입니다. 다른 형태이거나 모르면 regular로 적지 말고, 값을 지어내지 말고 사용자에게 알리세요. 끝낸 일(completed_steps), 받은 서류(documents), 기준일(as_of_date)도 넣을 수 있습니다." + REF),
  } },
  { name: "draft_pay_statements", kind: "draft", optional: true, description:
    "직원에게 줄 임금명세서 초안을 만들 때 씁니다. 예: '12월 임금명세서를 만들어 주세요.' 꼭 필요한 입력: 검토를 마친 급여 자료(payment_facts). 직원별 임금 항목과 공제는 statements에 넣습니다. 소득세나 보험료 공제액은 계산하지 않으며, 급여 자료와 합계가 다르면 알려 줍니다. 멈춤이나 정보 부족은 정상이 아닙니다. 사람 검토용 초안입니다. 이름이나 주민등록번호는 넣지 마세요.", shape: {
    payment_facts: exampleObject("labor_draft_pay_statements", "payment_facts", PAY_DOCUMENT),
    statements: records(0, 5000, "직원별 한 달 명세. payee_ref와 임금 항목(components), 공제(deductions)를 넣습니다. 계산 방법(calculation_method)의 금액은 1,200,000처럼 적습니다.").default([]),
  } },
  // Optional: a labor-hr domain that has no rule search keeps its other tools.
  { name: "search_rules", kind: "guide", optional: true, description:
    "연차, 해고, 퇴직금 같은 주제어로 인사노무 규칙을 찾습니다. 예: '직원이 4명인데 연차를 줘야 하나요?' 꼭 필요한 입력: 주제어(query). 규모별로 다르니 알면 workplace_size도 넣으세요. 못 찾아도 법에 정함이 없다는 뜻이 아닙니다. 적용되는지는 판단하지 않습니다. 이름은 넣지 마세요.", shape: {
    query: z.string().min(1).max(200).describe("주제어. 예: 연차"),
    workplace_size: z.enum(["five_or_more", "under_five", "unknown"]).default("unknown").describe("five_or_more(5인 이상), under_five(5인 미만), unknown(모름)"),
    as_of: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "날짜를 2026-12-30처럼 넣으세요.").refine(onCalendar, "달력에 있는 날짜를 넣으세요.").nullable().optional().describe("선택. 기준일(YYYY-MM-DD)"),
    limit: z.number().int().min(1).max(10).default(4).describe("받을 건수"),
  } },
];

export function registerLaborHrDomainTools(server: McpServer, client: LaborHrDomainClientLike): RegisteredStdioTools {
  return registerStdioDomainTools(server, client, LABOR_HR_DOMAIN_SPEC, "labor_", LABOR_HR_TOOL_DEFINITIONS);
}
