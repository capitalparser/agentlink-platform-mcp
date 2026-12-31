/** finance_* tools: foreign exchange reporting rules, answered by the finance domain server. */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { nullable, registerStdioDomainTools, text, type RegisteredStdioTools, type StdioToolDefinition } from "../stdio/tools.js";
import { FINANCE_DOMAIN_SPEC, type FinanceDomainClientLike } from "./bridge.js";

export const FINANCE_TOOL_DEFINITIONS: readonly StdioToolDefinition[] = [
  { name: "find_finance_rules", kind: "guide", noDetail: true, description:
    "외화 송금, 차입, 대여, 상계, 해외투자의 외국환거래 신고와 보고 규칙을 찾을 때 씁니다. 예: '해외 자회사에 돈을 빌려주면 신고하나요?' 0건은 의무가 없다는 뜻이 아닙니다.", shape: {
    query: text(200).default("").describe("질문이나 낱말. 비우면 전체"),
    card_id: nullable(text(200)).describe("규칙 하나만 볼 때"),
    as_of: nullable(text(10)).describe("기준일 YYYY-MM-DD"),
    limit: z.number().int().min(1).max(50).default(10), offset: z.number().int().min(0).default(0),
  } },
];

export function registerFinanceDomainTools(server: McpServer, client: FinanceDomainClientLike): RegisteredStdioTools {
  return registerStdioDomainTools(server, client, FINANCE_DOMAIN_SPEC, "finance_", FINANCE_TOOL_DEFINITIONS);
}
