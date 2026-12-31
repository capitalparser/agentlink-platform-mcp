/** funds_* tools: read-only fund accounting and audit aids forwarded to the funds domain server. */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { rewordedForGuide, TURN_ON_DRAFT_TOOLS } from "../toolset.js";
import { FUNDS_DOMAIN_SPEC, type FundsDomainClientLike } from "./bridge.js";
import { exampleObject, nullable, registerStdioDomainTools, text, type RegisteredStdioTools, type StdioToolDefinition } from "../stdio/tools.js";

// Descriptions follow one frame: when to use it, an example question, the inputs it needs, what it does not do.
// Longer rules live in docs/FUNDS_PFV_DOMAIN_BRIDGE.md.
/** The other fields are optional; the result lists the ones still open. */
const MISSING_INPUTS = " 더 넣을 칸은 결과의 missing_inputs에 나옵니다.";

export const FUNDS_TOOL_DEFINITIONS: readonly StdioToolDefinition[] = [
  { name: "status", kind: "guide", description:
    "펀드 회계와 감사 도구가 연결됐는지, 어떤 판인지 볼 때 씁니다. 예: '펀드 도구가 지금 켜져 있나요?' 입력은 없습니다. 판 번호와 도구 목록만 나오고 펀드 내용은 점검하지 않습니다. 업무 순서는 funds_get_workflow_guide에서 봅니다.", shape: {} },
  { name: "get_workflow_guide", kind: "guide", description:
    rewordedForGuide("펀드 설정, 운용 중 회계, 매일과 매월 업무, 결산과 감사에서 무엇을 어떤 순서로 하는지 볼 때 씁니다. 예: '펀드 기준가격은 어떤 자료로 맞춰 보나요?' 꼭 필요한 입력은 없고, workflow_id를 넣으면 그 업무만 봅니다. 도구가 없다고 나온 단계는 사람이 직접 해야 합니다. 순서만 알려 주고 점검은 하지 않습니다.",
      "순서만 알려 주고 점검은 하지 않습니다.",
      `순서만 알려 주고 점검은 하지 않습니다. 결과에 나온 점검·계산 도구는 ${TURN_ON_DRAFT_TOOLS}로 켜야 부를 수 있습니다.`), shape: {
    workflow_id: nullable(text(80)).describe("업무 종류: fund.setup(설정), fund.operation_accounting(운용 중 회계), fund.daily_operation(매일과 매월), fund.audit_reporting(결산과 감사). 비우면 모두. 결과에 나온 도구 이름은 앞에 funds_를 붙여 부릅니다."),
  } },
  { name: "review_fund_consolidation_inputs", kind: "draft", description:
    "투자한 펀드를 연결 대상으로 볼지 검토할 때, 회계기준이 묻는 질문과 아직 모르는 사실을 정리합니다. 예: '우리가 지분 40%를 가진 펀드를 지배하는지 무엇으로 따지나요?' 꼭 필요한 입력: request에 펀드 번호와 우리 회사의 역할. 의사결정 권한, 수익 노출 등은 확인한 사실만 넣습니다. 연결해야 하는지는 결론 내지 않습니다. 멈춤이나 정보 부족은 정상이 아닙니다. 이름이나 주민등록번호는 넣지 마세요.", shape: {
    request: exampleObject("funds_review_fund_consolidation_inputs", "request", "연결 검토 내용(fund-consolidation-input.v1). 꼭 필요한 칸: schema_version, fund_id, facts {reporting_entity_role}. reporting_entity_role(우리 회사의 역할)은 investor(투자자), asset_manager(운용사), investor_and_asset_manager(둘 다) 중 하나." + MISSING_INPUTS + " 기업회계기준서 제1110호 기준입니다."),
  } },
  { name: "reconcile_fund_valuation", kind: "draft", description:
    "펀드 자산의 기초 평가액에서 기말 평가액까지 움직임을 맞춰 보고, 장부의 평가손익과 다른 곳을 찾을 때 씁니다. 예: '기말 평가액과 평가손익이 자산별로 맞나요?' 꼭 필요한 입력: request에 펀드 번호와 자산 번호. 맞춰 보려면 자산별 기초·기말 평가액, 취득·처분, 평가손익도 넣습니다. 평가액이 적정한지는 판단하지 않습니다. 멈춤이나 정보 부족은 정상이 아닙니다. 이름이나 주민등록번호는 넣지 마세요.", shape: {
    request: exampleObject("funds_reconcile_fund_valuation", "request", "평가 대조 내용(fund-valuation-input.v1). 꼭 필요한 칸: schema_version, fund_id, assets {asset_id}." + MISSING_INPUTS + " 0이 아닌 공정가치는 그 수준(1, 2, 3)과 함께 넣습니다: 기초 opening_fair_value_krw와 opening_level, 기말 closing_fair_value_krw와 closing_level. 수준별로도 대조합니다. 금액은 원 단위 숫자입니다."),
  } },
  { name: "list_impairment_indicators", kind: "draft", description:
    "펀드가 가진 PF 대출, 관계기업 투자, 지분, 보증에 가치가 떨어진 신호가 있는지 모아 볼 때 씁니다. 예: '만기를 두 번 늘린 대출은 무엇을 확인해야 하나요?' 꼭 필요한 입력: request에 자산별 번호와 종류. 신호를 보려면 연체 일수, 만기 연장, 공사 지연, 신용등급 하락 여부도 넣습니다. 손상 여부나 손실 금액은 정하지 않습니다. 신호 0건은 손상이 없다는 뜻이 아닙니다. 이름이나 주민등록번호는 넣지 마세요.", shape: {
    request: exampleObject("funds_list_impairment_indicators", "request", "손상 신호 점검 내용(fund-impairment-input.v1). 꼭 필요한 칸: schema_version, exposures {exposure_id, kind}. kind는 pf_loan(PF 대출), equity_method_investment(관계기업 투자), fvpl_units(공정가치로 재는 지분), guarantee_commitment(보증) 중 하나." + MISSING_INPUTS + " 사람과 회사는 이름 대신 내부 번호로 적습니다."),
  } },
  { name: "list_audit_points", kind: "guide", description:
    "펀드 결산과 회계감사를 앞두고 확인할 항목 목록을 볼 때 씁니다. 예: '펀드 감사 전에 우발부채는 무엇을 봐야 하나요?' 꼭 필요한 입력은 없습니다. topics를 넣으면 그 주제만, 빼면 전부 나옵니다. 우리 펀드 자료를 점검하지는 않고 확인할 항목만 알려 줍니다.", shape: {
    topics: nullable(z.array(text(80, 1)).min(1).max(20)).describe("주제: reporting(보고), valuation(평가), consolidation(연결), impairment(손상), contingencies(우발부채), presentation(표시). 전부 보려면 빼세요. 빈 목록은 받지 않습니다."),
  } },
  { name: "search_sources", kind: "guide", description:
    "펀드 관련 자본시장법 조문과 회계기준 문단 번호를 낱말로 찾을 때 씁니다. 예: '집합투자재산 평가를 정한 조문이 있나요?' 꼭 필요한 입력: 찾을 낱말(query). 조문 문장은 funds_get_source_evidence로 읽습니다. 묶어 둔 자료만 찾으므로 0건은 그런 조문이 없다는 뜻이 아닙니다.", shape: {
    query: text(200, 1).describe("찾을 낱말. 띄어 쓴 낱말이 모두 들어 있는 자료만 나옵니다."),
    limit: z.number().int().min(1).max(50).default(10),
  } },
  { name: "get_source_evidence", kind: "guide", description:
    "펀드 관련 조문 하나의 실제 문장과 출처를 볼 때 씁니다. 예: '방금 찾은 자본시장법 조문을 그대로 보여 주세요.' 꼭 필요한 입력: item_id(funds_search_sources 결과에 나온 번호). 회계기준은 문단 번호만 나오고 문장은 나오지 않습니다. 지금 시행 중인 내용인지는 출처에서 확인하세요.", shape: {
    item_id: text(200, 1).describe("funds_search_sources 결과의 자료 번호(source_id)나 발췌 번호(excerpt_id)"),
  } },
  { name: "search_fund_rules", kind: "guide", optional: true, description:
    "펀드 평가, 기준가격, 보고서, 수시공시, 회계감사의 규칙을 요건, 예외, 기한, 한도로 나눠 조문 구절과 함께 찾을 때 씁니다. 예: '사모펀드도 회계감사를 받아야 하나요?' 꼭 필요한 입력은 없고, query에 질문을 넣습니다. 우리 펀드가 해당하는지는 정하지 않습니다. 0건은 의무가 없다는 뜻이 아닙니다.", shape: {
    query: text(200).default("").describe("질문이나 낱말. 비우면 전체"),
    topic: nullable(z.enum(["valuation", "nav", "reporting", "disclosure", "audit"])).describe("평가, 기준가격, 보고서, 수시공시, 회계감사"),
    fund_type: nullable(z.enum(["public", "general_private_professional", "general_private_retail", "institutional_private"])).describe("공모, 일반 사모(전문투자자만), 일반 사모(일반투자자 대상), 기관전용 사모"),
    as_of: nullable(text(10)).describe("기준일 YYYY-MM-DD"),
    limit: z.number().int().min(1).max(50).default(5), offset: z.number().int().min(0).default(0),
  } },
  { name: "search_fund_standards", kind: "guide", optional: true, description:
    "자산운용사, 신탁업자, 사무관리회사, 펀드가 지켜야 할 법령, 고시, 협회 규정의 이름과 공식 주소를 찾을 때 씁니다. 예: '리츠 자산관리회사가 따라야 할 규정은 무엇인가요?' 꼭 필요한 입력은 없고, query에 낱말을 넣습니다. 본문은 없으며 0건은 기준이 없다는 뜻이 아닙니다.", shape: {
    query: text(200).default("").describe("문서 이름이나 낱말. 비우면 전체"),
    binding_force: nullable(z.enum(["statute", "delegated_notice", "self_regulation", "guidance", "accounting_standard"])).describe("법령, 위임 고시, 자율규정, 안내, 회계기준"),
    applies_to: nullable(z.enum(["asset_manager", "trustee", "fund_administrator", "public_fund", "general_private_fund", "institutional_private_fund", "real_estate_fund", "infrastructure_fund", "venture_fund", "venture_manager", "new_technology_manager", "reit", "reit_manager"])).describe("지켜야 할 곳"),
    limit: z.number().int().min(1).max(50).default(10), offset: z.number().int().min(0).default(0),
  } },
];

export function registerFundsDomainTools(server: McpServer, client: FundsDomainClientLike): RegisteredStdioTools {
  return registerStdioDomainTools(server, client, FUNDS_DOMAIN_SPEC, "funds_", FUNDS_TOOL_DEFINITIONS);
}
