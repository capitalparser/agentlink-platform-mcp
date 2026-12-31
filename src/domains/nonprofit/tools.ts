/** nonprofit_* tools: audits that other laws than the External Audit Act require, and construction company diagnosis, answered by the nonprofit and public audit domain server. */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { nullable, registerStdioDomainTools, text, type RegisteredStdioTools, type StdioToolDefinition } from "../stdio/tools.js";
import { NONPROFIT_DOMAIN_SPEC, type NonprofitDomainClientLike } from "./bridge.js";

const won = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const wonOrNone = nullable(won);

// The child knows each item by its code only, and an unknown code is refused without the list. So the codes are here.
const CATEGORIES = [
  "cash=현금", "deposits=예금", "deposits_unproven=증명 없는 예금", "deposits_restricted=질권 등으로 묶인 예금",
  "mutual_aid_shares=공제조합 출자금", "securities_with_statement=잔고증명 있는 유가증권", "project_company_shares=건설사업용 특수목적법인 지분", "other_securities=그 밖의 유가증권",
  "receivables_recent=2년 안 된 공사채권", "receivables_old=2년 지난 채권", "receivables_public=국가ㆍ공공기관 채권", "receivables_disputed=소송ㆍ판결 채권", "receivables_side=공사와 무관한 채권",
  "tax_refund_unsettled=미결정 환급세금ㆍ선납세금", "materials_confirmed=1년 안에 산 공사용 원자재", "materials_other=그 밖의 원자재", "housing_or_trees=조경수ㆍ판매용 주택", "inventory_side=공사와 무관한 재고",
  "loans_related=특수관계자 대여금", "loans_other=그 밖의 대여금", "loans_employees=종업원 주택자금 등", "advances_confirmed=확인한 선급금", "advances_other=확인 못 한 선급금ㆍ선급비용ㆍ미수수익",
  "dishonored_notes=부도어음", "lease_deposits=공사용 사무실 임차보증금", "lease_deposits_unaccepted=인정 안 되는 임차보증금(허위, 임직원 주택 등)", "lease_deposits_side=공사에 안 쓰는 임차보증금", "work_guarantees=공사 보증금ㆍ공탁금",
  "investments=그 밖의 투자자산", "tangible_used=공사용 유형자산", "tangible_not_owned=소유권 없는 유형자산", "tangible_side=임대ㆍ유휴 유형자산",
  "intangible_accepted=지침 제24조 예외 무형자산", "intangible_other=그 밖의 무형자산", "unsupported=출처 불명 자산",
].join(", ");

export const NONPROFIT_TOOL_DEFINITIONS: readonly StdioToolDefinition[] = [
  { name: "find_audit_duty_rule", kind: "guide", noDetail: true, description:
    "아파트, 집합건물, 정비사업, 공익법인, 학교, 공공기관의 회계감사와 보조금 정산 검증, 기업진단 규칙을 찾을 때 씁니다. 꼭 필요한 입력은 없습니다. 예: '아파트도 회계감사를 받나요?' 0건은 의무가 없다는 뜻이 아닙니다.", shape: {
    query: z.string().max(200).default("").describe("질문이나 낱말. 비우면 전체"),
    card_id: nullable(text(200)).describe("규칙 하나만 볼 때"),
    as_of: nullable(text(10)).describe("기준일 YYYY-MM-DD"),
    limit: z.number().int().min(1).max(50).default(10), offset: z.number().int().min(0).default(0),
  } },
  { name: "check_audit_duty", kind: "draft", noDetail: true, description:
    "아파트, 공익법인, 보조사업자 등이 회계감사나 정산 검증 대상인지 점검할 때 씁니다. 예: '우리 재단은 회계감사 대상인가요?' 꼭 필요한 입력은 없고, 비우면 확인 목록이, check_id만 넣으면 물을 사실이 나옵니다. 모름은 대상이 아니라는 뜻이 아닙니다. 이름이나 주민등록번호는 넣지 마세요.", shape: {
    check_id: text(100).default("").describe("확인 이름. 비우면 목록"),
    facts: z.record(z.string(), z.unknown()).nullable().optional().describe("확인한 사실만"),
  } },
  { name: "calculate_diagnosed_capital", kind: "draft", noDetail: true, description:
    "건설업 기업진단의 실질자본을 계산할 때 씁니다. 예: '건축공사업 등록기준 자본금을 채우나요?' 꼭 필요한 입력: 자산총계, 부채총계. 분류와 증빙은 판단하지 않습니다. 이름이나 주민등록번호는 넣지 마세요.", shape: {
    total_assets: won.describe("자산총계(원)"),
    total_liabilities: won.describe("부채총계(원)"),
    items: z.array(z.strictObject({
      category: z.string().describe(CATEGORIES),
      amount: won.describe("장부금액(원)"),
      evaluated_amount: wonOrNone.describe("평가액. 예금은 30일 평균잔액, 출자금은 시가"),
      related_debt: won.default(0).describe("겸업자산에 딸린 차입금"),
      name: nullable(z.string().max(80)).describe("계정 이름"),
    })).max(200).nullable().optional().describe("자산 항목별 금액. 적지 않은 자산은 되묻습니다"),
    hidden_liabilities: won.default(0).describe("빠뜨린 부채"),
    deferred_tax_liabilities: won.default(0).describe("부채총계에 든 이연법인세부채"),
    undeclared_equity: won.default(0).describe("세무신고 없이 늘린 이익잉여금 등"),
    side_business: z.strictObject({
      direct_assets: won.default(0).describe("겸업에 바로 속하는 자산. items에 겸업자산으로 적은 것은 뺍니다"),
      direct_liabilities: won.default(0).describe("겸업에 바로 속하는 부채"),
      common_assets: wonOrNone.describe("나눌 수 없는 자산. 비우면 남은 전부"),
      common_liabilities: wonOrNone.describe("나눌 수 없는 부채. 비우면 남은 전부"),
      side_measure: wonOrNone.describe("겸업 수입금액. 없으면 면적이나 종업원 수"),
      total_measure: wonOrNone.describe("전체 사업의 같은 값"),
      minimum_capital: won.default(0).describe("겸업의 법정 자본금"),
    }).nullable().optional().describe("건설업이 아닌 사업도 하면"),
    trades: z.array(z.string()).nullable().optional().describe("견줄 업종. 예: 건축공사업. 틀리면 쓸 수 있는 이름이 나옵니다"),
    is_company: z.boolean().nullable().optional().describe("법인이면 true, 개인이면 false"),
    required_capital: wonOrNone.describe("등록기준 자본금을 알 때만"),
  } },
];

export function registerNonprofitDomainTools(server: McpServer, client: NonprofitDomainClientLike): RegisteredStdioTools {
  return registerStdioDomainTools(server, client, NONPROFIT_DOMAIN_SPEC, "nonprofit_", NONPROFIT_TOOL_DEFINITIONS);
}
