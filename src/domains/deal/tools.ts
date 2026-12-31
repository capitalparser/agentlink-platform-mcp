/** deal_* tools: merger, split, transfer and corporate law rules and requirement checks and a due diligence checklist, answered by the deal domain server. */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { nullable, registerStdioDomainTools, text, type RegisteredStdioTools, type StdioToolDefinition } from "../stdio/tools.js";
import { callerKeyedRecord } from "../input-errors.js";
import { DEAL_DOMAIN_SPEC, type DealDomainClientLike } from "./bridge.js";

export const DEAL_TOOL_DEFINITIONS: readonly StdioToolDefinition[] = [
  { name: "find_deal_rules", kind: "guide", noDetail: true, description:
    "합병, 분할, 영업양수도, 상장사 합병 가액, 회생, 기업결합 신고 규칙을 찾을 때 씁니다. 예: '소규모합병은 주주총회를 생략하나요?' 0건은 의무가 없다는 뜻이 아닙니다.", shape: {
    query: text(200).default("").describe("질문이나 낱말. 비우면 전체"),
    card_id: nullable(text(200)).describe("규칙 하나만 볼 때"),
    as_of: nullable(text(10)).describe("기준일 YYYY-MM-DD"),
    limit: z.number().int().min(1).max(50).default(10), offset: z.number().int().min(0).default(0),
  } },
  { name: "check_deal_requirement", kind: "draft", noDetail: true, description:
    "딜 요건을 충족, 미충족, 모름으로 점검할 때 씁니다. 예: '이 합병은 기업결합 신고 대상인가요?' 비우면 확인 목록이, check_id만 넣으면 물을 사실이 나옵니다. 모름은 충족이 아닙니다. 이름이나 주민등록번호는 넣지 마세요.", shape: {
    check_id: text(100).default("").describe("확인 이름. 비우면 목록"),
    facts: z.record(z.string(), z.unknown()).nullable().optional().describe("확인한 사실만"),
  } },
  { name: "plan_due_diligence", kind: "draft", noDetail: true, optional: true, description:
    "인수나 합병의 재무, 세무, 노무, 법무 실사 점검표 초안을 만들 때 씁니다. 예: '비상장사 인수 실사에서 무엇을 보나요?' 비우면 물을 사실과 항목이 나옵니다. 실사 결과나 의견이 아닙니다. 이름이나 주민등록번호는 넣지 마세요.", shape: {
    facts: nullable(callerKeyedRecord(z.record(z.string(), z.string()))).describe("확인한 사실만"),
    area: text(20).default("").describe("financial=재무, tax=세무, labor=노무, legal=법무. 고르면 할 일과 볼 규칙까지"),
    received: nullable(callerKeyedRecord(z.record(z.string(), z.string()))).describe("받은 자료의 상태"),
  } },
];

export function registerDealDomainTools(server: McpServer, client: DealDomainClientLike): RegisteredStdioTools {
  return registerStdioDomainTools(server, client, DEAL_DOMAIN_SPEC, "deal_", DEAL_TOOL_DEFINITIONS);
}
