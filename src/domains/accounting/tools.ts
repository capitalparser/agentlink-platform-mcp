/** accounting_* tools: read-only searches forwarded to the accounting and audit domain server. */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { nullable, registerStdioDomainTools, text, type RegisteredStdioTools, type StdioToolDefinition } from "../stdio/tools.js";
import { ACCOUNTING_DOMAIN_SPEC, type AccountingDomainClientLike } from "./bridge.js";

const asOf = nullable(text(10)).describe("기준일 YYYY-MM-DD");
const limit = z.number().int().min(1).max(50).default(10);
const offset = z.number().int().min(0).default(0);

export const ACCOUNTING_TOOL_DEFINITIONS: readonly StdioToolDefinition[] = [
  { name: "search_accounting_standards", kind: "guide", noDetail: true, description:
    "회계와 감사에서 어떤 법령, 고시, 기준서를 따라야 하는지 찾을 때 씁니다. 예: '비상장 회사의 재고자산은 어느 기준서를 보나요?' 꼭 필요한 입력은 없고, query에 낱말을 넣습니다. 발행 기관, 구속력, 시행일, 공식 주소를 줍니다. 기준서 본문은 없으며 0건은 기준이 없다는 뜻이 아닙니다.", shape: {
    query: text(200).default("").describe("문서 이름, 기준서 번호나 제목. 비우면 전체"),
    binding_force: nullable(z.enum(["statute", "delegated_rule", "self_regulation", "guidance"])).describe("법령, 위임 고시, 자율규정, 안내"),
    as_of: asOf, limit, offset,
  } },
  { name: "search_external_audit_rules", kind: "guide", noDetail: true, description:
    "외부감사를 받아야 하는 기준과 감사인 선임, 보고, 지정 규칙을 찾을 때 씁니다. 예: '유한회사도 외부감사를 받아야 하나요?' 꼭 필요한 입력은 없고, query에 질문이나 낱말을 넣습니다. 조문 구절은 accounting_get_external_audit_rule로 봅니다. 회사가 대상인지는 정하지 않습니다.", shape: {
    query: text(200).default("").describe("질문이나 낱말. 비우면 전체"),
    as_of: asOf, limit, offset,
  } },
  { name: "get_external_audit_rule", kind: "guide", noDetail: true, description:
    "외부감사 규칙 하나를 요건, 효과, 예외, 기한, 한도로 나누어 조문 구절과 함께 볼 때 씁니다. 예: '감사인 선임 기한의 근거 조문을 보여 주세요.' 꼭 필요한 입력: rule_id(accounting_search_external_audit_rules 결과의 번호). 회사가 대상인지는 정하지 않습니다.", shape: {
    rule_id: text(200, 1).describe("찾은 규칙의 rule_id"),
    as_of: asOf,
  } },
];

export function registerAccountingDomainTools(server: McpServer, client: AccountingDomainClientLike): RegisteredStdioTools {
  return registerStdioDomainTools(server, client, ACCOUNTING_DOMAIN_SPEC, "accounting_", ACCOUNTING_TOOL_DEFINITIONS);
}
