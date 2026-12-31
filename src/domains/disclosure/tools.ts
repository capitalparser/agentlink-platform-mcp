/** disclosure_* tools: disclosure rules, deadline drafts and the market action history, forwarded to the disclosure domain server. */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { nullable, registerStdioDomainTools, text, type RegisteredStdioTools, type StdioToolDefinition } from "../stdio/tools.js";
import { DISCLOSURE_DOMAIN_SPEC, type DisclosureDomainClientLike } from "./bridge.js";

const day = (what: string) => text(10, 1).describe(`${what} YYYY-MM-DD`);
const limit = z.number().int().min(1).max(50).default(10);
const offset = z.number().int().min(0).default(0);
const market = z.enum(["kospi", "kosdaq"]);
const answer = (what: string) => z.enum(["yes", "no", "unknown"]).describe(what);

export const DISCLOSURE_TOOL_DEFINITIONS: readonly StdioToolDefinition[] = [
  { name: "health", kind: "guide", noDetail: true, description:
    "공시 도구가 연결됐는지, 어디까지 만들어졌는지 볼 때 씁니다. 예: '공시 도구로 무엇을 할 수 있나요?' 입력은 없습니다. 판 번호와 다루는 범위만 나오고 공시 내용은 점검하지 않습니다.", shape: {} },
  { name: "search_disclosure_rules", kind: "guide", noDetail: true, description:
    "사업보고서와 분기보고서, 주요사항보고서, 대량보유 보고(5%)의 요건, 예외, 기한, 한도를 조문 구절과 함께 찾을 때 씁니다. 예: '유상증자를 결정하면 언제까지 보고하나요?' 꼭 필요한 입력은 없고, query에 질문을 넣습니다. 거래소 규정은 없습니다. 0건은 의무가 없다는 뜻이 아닙니다.", shape: {
    query: text(200).default("").describe("질문이나 낱말. 비우면 전체"),
    card_id: nullable(text(200, 1)).describe("규칙 하나만 볼 때"),
    as_of: nullable(text(10)).describe("기준일 YYYY-MM-DD"), limit, offset,
  } },
  { name: "search_disclosure_standards", kind: "guide", noDetail: true, description:
    "공시에서 지켜야 할 법령, 고시, 거래소 규정, 안내의 이름과 공식 주소를 찾을 때 씁니다. 예: '코스닥 공시 규정은 어디서 보나요?' 꼭 필요한 입력은 없고, query에 낱말을 넣습니다. 구속력과 확인 상태도 나옵니다. 본문은 없으며 0건은 기준이 없다는 뜻이 아닙니다.", shape: {
    query: text(200).default("").describe("문서 이름이나 낱말. 비우면 전체"), limit, offset,
  } },
  { name: "list_disclosure_figures", kind: "guide", noDetail: true, description:
    "공시 기한 계산에 쓰는 거래소 규정의 숫자와 기한, 휴장일이 무엇이고 사람이 확인했는지 볼 때 씁니다. 예: '조회공시 답변 기한은 어떤 근거로 계산하나요?' 입력은 없습니다. 거래소 원문이 아닌 2차 자료에서 옮긴 값이라 원문 확인이 필요합니다.", shape: {} },
  { name: "summarize_market_action_history", kind: "guide", noDetail: true, live: { openWorldHint: true, idempotentHint: false }, description:
    "상장회사의 관리종목 지정, 매매거래정지, 투자유의, 실질심사 공시를 시간순으로 모아 볼 때 씁니다. 예: '이 회사가 작년에 거래정지된 적이 있나요?' 꼭 필요한 입력: 시작일과 끝일. 바로 물으므로 OpenDART 조회 인증키가 필요합니다. 0건은 이력이나 문제가 없다는 뜻이 아닙니다.", shape: {
    date_from: day("시작일"), date_to: day("끝일"),
    corp_code: nullable(text(8)).describe("DART 고유번호 8자리"),
    stock_code: nullable(text(6)).describe("종목코드 6자리. 이것만 넣으면 92일까지"),
    include_fair_disclosure: z.boolean().default(false).describe("공정공시도 함께 볼지"),
  } },
  { name: "calculate_inquiry_reply_deadline", kind: "draft", noDetail: true, description:
    "거래소에서 조회공시 요구를 받았을 때 답변 기한 후보를 계산합니다. 예: '오늘 오후 2시에 풍문 조회공시를 받았는데 언제까지 답하나요?' 꼭 필요한 입력: 받은 일시, 시장, 요구 종류. 근거와 휴장일 반영 여부도 나옵니다. 2차 자료로 계산하므로 확정 전에 거래소 규정을 확인하세요.", shape: {
    received_at: text(16, 1).describe("받은 일시(한국 시각) YYYY-MM-DDTHH:MM"), market,
    request_type: z.enum(["rumor_or_report", "significant_price_movement"]).describe("풍문이나 보도, 또는 주가 급변"),
  } },
  { name: "build_exchange_disclosure_calendar", kind: "draft", noDetail: true, description:
    "상장회사의 거래소 공시 기한 후보를 기간별 달력으로 만듭니다. 예: '12월 결산 코스피 회사가 내년에 낼 거래소 공시 일정을 정리해 주세요.' 꼭 필요한 입력: 시장, 결산월, 지배구조보고서와 기업가치 제고 공시 해당 여부, 기간. 해당하는지는 정하지 않고 넣은 대로 씁니다.", shape: {
    market, fiscal_year_end_month: z.number().int().min(1).max(12).describe("결산월"),
    governance_report_target: answer("지배구조보고서 대상인지"), valueup_disclosure: answer("기업가치 제고 공시를 하는지"),
    range_from: day("시작일"), range_to: day("끝일. 시작일부터 366일 이내"),
  } },
];

export function registerDisclosureDomainTools(server: McpServer, client: DisclosureDomainClientLike): RegisteredStdioTools {
  return registerStdioDomainTools(server, client, DISCLOSURE_DOMAIN_SPEC, "disclosure_", DISCLOSURE_TOOL_DEFINITIONS);
}
