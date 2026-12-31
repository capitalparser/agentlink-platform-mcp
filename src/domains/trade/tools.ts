/** trade_* tools: subcontracting, standard terms and e-commerce rules, answered by the trade domain server. */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { nullable, registerStdioDomainTools, text, type RegisteredStdioTools, type StdioToolDefinition } from "../stdio/tools.js";
import { TRADE_DOMAIN_SPEC, type TradeDomainClientLike } from "./bridge.js";

export const TRADE_TOOL_DEFINITIONS: readonly StdioToolDefinition[] = [
  { name: "find_trade_rules", kind: "guide", noDetail: true, description:
    "하도급, 약관, 전자상거래 규칙을 찾을 때 씁니다. 예: '하도급대금은 며칠 안에 주나요?' 위반인지는 판정하지 않습니다. 0건은 의무가 없다는 뜻이 아닙니다.", shape: {
    query: text(200).default("").describe("질문이나 낱말. 비우면 전체"),
    card_id: nullable(text(200)).describe("규칙 하나만 볼 때"),
    as_of: nullable(text(10)).describe("기준일 YYYY-MM-DD"),
    limit: z.number().int().min(1).max(50).default(10), offset: z.number().int().min(0).default(0),
  } },
];

export function registerTradeDomainTools(server: McpServer, client: TradeDomainClientLike): RegisteredStdioTools {
  return registerStdioDomainTools(server, client, TRADE_DOMAIN_SPEC, "trade_", TRADE_TOOL_DEFINITIONS);
}
