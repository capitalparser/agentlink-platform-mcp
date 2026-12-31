/** law_* tools: what one law article is connected to and how later editions change it, read live from law.go.kr by the law domain server. */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { nullable, registerStdioDomainTools, text, type RegisteredStdioTools, type StdioToolDefinition } from "../stdio/tools.js";
import { LAW_DOMAIN_SPEC, type LawDomainClientLike } from "./bridge.js";

const lawName = z.string().min(1).max(100).describe("법령 이름. 예: 소득세법 시행령");
const article = z.string().min(2).max(20).describe("조문 번호. 예: 제19조의2");
const asOf = nullable(text(10)).describe("기준일 YYYY-MM-DD. 비우면 오늘");

export const LAW_TOOL_DEFINITIONS: readonly StdioToolDefinition[] = [
  { name: "get_article_relations", kind: "guide", noDetail: true, live: { title: "조문 관계 조회", openWorldHint: true }, description:
    "법 조문 하나가 어느 시행령, 다른 조문, 예외, 벌칙, 서식과 이어지는지 원문 구절과 함께 볼 때 씁니다. 예: '외부감사법 제4조가 위임한 시행령 조문은 무엇인가요?' 꼭 필요한 입력: 법령 이름과 조문 번호. 국가법령정보센터에 바로 묻습니다. 한 단계만 찾으며, 확인 못 함은 없다는 뜻이 아닙니다.", shape: {
    law_name: lawName, article, as_of: asOf,
    direction: z.enum(["outgoing", "incoming", "both"]).default("both").describe("이 조문이 가리키는 곳, 이 조문을 가리키는 곳, 둘 다"),
    limit: z.number().int().min(1).max(200).default(50), offset: z.number().int().min(0).max(100_000).default(0),
  } },
  { name: "get_article_later_editions", kind: "guide", noDetail: true, live: { title: "조문의 이후 개정 요약", openWorldHint: true }, description:
    "법 조문이 앞으로 시행될 개정에서 바뀌는지 볼 때 씁니다. 예: '근로기준법 제60조가 곧 바뀌나요?' 꼭 필요한 입력: 법령 이름과 조문 번호. 국가법령정보센터에 바로 묻습니다. 시행일마다 바뀌는지만 알려 주고 조문 글은 주지 않습니다. 확인 못 함은 바뀌지 않는다는 뜻이 아닙니다.", shape: {
    law_name: lawName, article, as_of: asOf,
    limit: z.number().int().min(1).max(20).default(10).describe("견줄 개정 수"),
  } },
];

export function registerLawDomainTools(server: McpServer, client: LawDomainClientLike): RegisteredStdioTools {
  return registerStdioDomainTools(server, client, LAW_DOMAIN_SPEC, "law_", LAW_TOOL_DEFINITIONS);
}
